# ADR-008: Tài sản được hỗ trợ và biểu diễn số tiền

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #5: **DECIDED** · còn lại PROPOSED |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | ADR-005#5, ADR-005#6 (bằng #8) |
| Liên quan | [30](../onchain/30-contract-spec.md) §2.2, [70](../operations/70-environments-and-deployment.md) §3, [ADR-009](ADR-009-production-and-mainnet-gate.md) |

## 1. Bối cảnh

Chọn tài sản ảnh hưởng tới độ phức tạp của contract, rủi ro reentrancy, trải nghiệm (bước cấp quyền), và việc số tiền có ý nghĩa ("hoàn 2.000.000" chứ không phải "0,04 ETH").

## 2. Các phương án

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| A. Chỉ ETH | Không cần cấp quyền | Chuyển ETH gọi mã của người nhận (reentrancy, phá gas); giá biến động làm số tiền mất ý nghĩa; 18 chữ số thập phân | Loại |
| B. **Một ERC-20 mỗi quỹ, chọn từ danh sách cho phép của factory** | Số tiền ổn định (stablecoin 6 chữ số); `transfer` chuẩn không chạy mã người nhận | Cần cấp quyền (giải bằng gộp lệnh EIP-7702 hoặc EIP-2612); phải loại token không chuẩn | **Chọn** |
| C. Mọi ERC-20, nhiều tài sản mỗi quỹ | Linh hoạt | Sổ theo từng tài sản; token thu phí, rebasing, có hook phá sổ hoặc gây reentrancy | Loại |
| D. ETH + ERC-20 | Linh hoạt | Gộp nhược điểm của A và C | Loại |

## 3. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Mỗi quỹ giữ đúng **một tài sản ERC-20**, chọn lúc tạo, không đổi | PROPOSED | Cao |
| 2 | Tài sản phải nằm trong **danh sách cho phép** của factory, đặt trong constructor, không có setter. Chỉ token chuẩn: không thu phí, không rebasing, không hook chuyển; `decimals() ≤ 18`. Hỗ trợ tài sản mới = factory mới | PROPOSED | Thấp (factory mới) |
| 3 | **Không hỗ trợ ETH** làm tài sản quỹ. `CommunityFund` không có `receive`/`fallback`. ETH bị ép gửi tới (không chặn được) bị bỏ qua và không lấy lại được | PROPOSED | Cao |
| 4 | Mọi chuyển token dùng `SafeERC20` | PROPOSED | Thấp |
| 5 | **Số tiền là số nguyên đơn vị gốc ở mọi tầng:** `uint256` on-chain, `NUMERIC(78,0)` trong PostgreSQL, chuỗi số thập phân trong JSON, `bigint` trong TypeScript. Không bao giờ dùng số thực cho tiền (INV-27). Đổi đơn vị hiển thị chỉ ở rìa giao diện | DECIDED | — |
| 6 | `decimals` lấy từ manifest và được đối chiếu với `decimals()` on-chain khi sinh manifest | PROPOSED | Thấp |
| 7 | Giao diện chỉ xin cấp quyền **đúng** số tiền (INV-29). Có `contributeWithPermit` (EIP-2612) cho ví không gộp lệnh được; `permit` được gọi trong `try/catch` | PROPOSED | Cao (hàm contract) |
| 8 | **Tài sản theo môi trường:** USDC chính thức của Circle là tài sản chính (testnet: USDC thử nghiệm của Circle trên Base Sepolia; mainnet: USDC trên Base). TestUSD chỉ dùng ở `local`, `ci`, `staging`, và **không bao giờ** có trong factory mainnet | PROPOSED | Thấp |
| 9 | (mới) Mỗi lần góp hoặc ủng hộ kiểm tra **số dư tăng đúng bằng số tiền** (`TransferMismatch`), phòng thủ lớp hai trước token thu phí lọt vào danh sách | PROPOSED | Cao (hàm contract) |

## 4. Các trường hợp biên

| Trường hợp | Hành vi |
|---|---|
| Gửi thẳng token vào quỹ | Tăng phần chung, không tạo đơn vị sở hữu ([32](../onchain/32-share-accounting.md) §4.4) |
| Số tiền nhiều chữ số thập phân hơn tài sản cho phép | Giao diện từ chối; chuỗi chỉ thấy số nguyên |
| Số tiền 0 | `InvalidAmount` |
| Token revert khi chuyển (tạm dừng, chặn địa chỉ) | Cả giao dịch revert; đề xuất chi vẫn `Executable` trong hạn (TH-47) |
| Gửi nhầm một ERC-20 **khác** tài sản của quỹ | Không lấy lại được (không có hàm cứu theo thiết kế, ADR-006). Giao diện luôn hiển thị tài sản của quỹ cạnh địa chỉ |

## 5. Hệ quả

- USDC do một công ty phát hành, có thể chặn địa chỉ hoặc tạm dừng, và là contract nâng cấp được. Đây là bên thứ ba được tin cho giá trị của tài sản (TH-47), nói rõ với người dùng (BR-L5).
- Thêm tài sản cần factory mới; quỹ cũ giữ tài sản cũ.
- Không có đường reentrancy qua người nhận với token chuẩn; `nonReentrant` vẫn được dùng.

## 6. Kiểm chứng

- Test đối kháng: token có hook và token thu phí (chỉ trong test) không phá được bất biến (INV-22).
- SP-03: xác nhận địa chỉ USDC thử nghiệm, `decimals = 6`, hỗ trợ EIP-2612, hành vi khi bị chặn.
- Test đơn vị cho bộ đọc và định dạng số tiền.

## 7. Phương án cho tương lai

EURC hoặc stablecoin khác qua factory mới; loại đề xuất "cứu token gửi nhầm" (cần đặc tả cẩn thận để không mở đường rút tài sản chính).

## 8. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; #7 thêm EIP-2612; #8 thay thế ADR-005#5–#6; thêm #9.
