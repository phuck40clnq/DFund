# ADR-004: Mô hình ví và giữ khóa

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #1, #7: **DECIDED** · #2–#4: PROPOSED · #5, #6: **SUPERSEDED bởi ADR-010** |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [ADR-010](ADR-010-wallet-auth-gas.md), [40](../offchain/40-auth-wallet-gas.md), [21](../architecture/21-trust-and-boundaries.md) §5 |

## 1. Bối cảnh

Người dùng mục tiêu là người bình thường: luồng chính không được đòi cài MetaMask, giữ seed phrase hay hiểu gas. Đồng thời câu hỏi trung tâm loại bỏ mọi thiết kế cho phép máy chủ DFund ký thay thành viên.

**Vì sao việc giữ khóa là một phần của mô hình tin cậy.** Tiền của quỹ chuyển đi khi đủ thành viên đồng ý. Nếu một bên giữ khóa của đủ số thành viên, bên đó kiểm soát quỹ, bất kể contract viết gì.

## 2. Tiêu chí

1. Backend DFund không thể ký thay bất kỳ thành viên nào (nguyên tắc gốc).
2. Đăng nhập kiểu Web2: Google, không seed phrase, không tự lo gas.
3. Tuyên bố trung thực: không nói "phi tập trung hoàn toàn" khi có bên thứ ba ký được.
4. Lối thoát: thành viên vẫn tới được tiền nếu DFund biến mất.
5. Làm được trong spike và trong gói miễn phí.

## 3. Các phương án

| Phương án | Backend ký được? | Trải nghiệm | Kết luận |
|---|---|---|---|
| 1. Chỉ ví ngoài tự giữ khóa (MetaMask…) | Không | Kém với người dùng mục tiêu | Contract hỗ trợ; giao diện hỗ trợ ở phạm vi Mở rộng (F-A08) |
| 2. **Backend giữ khóa người dùng** | **Có** | Rất tốt | **Loại (DECIDED):** backend bỏ phiếu như mọi thành viên, có toàn quyền với mọi quỹ |
| 3. Ví nhúng của bên thứ ba (Google → khóa do hạ tầng nhà cung cấp bảo vệ) | Không, nếu cấu hình đúng | Tốt | **Chọn cho luồng chính** |
| 4. Smart account (ERC-4337) + paymaster | Không | Rất tốt | Phase 0: để sau. Hiện tại: dùng EIP-7702 qua nhà cung cấp (ADR-010) |
| 5. Kết hợp 3 + 1 | Không | Tốt | Trạng thái đích lâu dài |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | **Máy chủ DFund không bao giờ giữ, tạo, lưu hay dựng lại khóa riêng của người dùng, và không bao giờ có quyền ký thay hay ký phía máy chủ cho ví người dùng.** Khóa duy nhất máy chủ được giữ là khóa faucet testnet (nếu dùng), không là thành viên của quỹ nào (INV-23) | DECIDED | — (không được đảo ngược) |
| 2 | Luồng chính dùng **ví nhúng của nhà cung cấp bên thứ ba**, đăng nhập Google | PROPOSED | Cao (địa chỉ thành viên nằm trong quỹ) |
| 3 | Contract **không phụ thuộc loại ví**: thành viên là một địa chỉ, và đó phải là địa chỉ sẽ là `msg.sender` | PROPOSED | Cao |
| 4 | **Mọi** hành động với quỹ do chính người dùng ký trong phiên của họ, theo một thao tác tường minh | PROPOSED | Cao |
| 5 | Gas testnet: faucet của backend gửi ETH thử nghiệm cho ví mới | **SUPERSEDED bởi ADR-010#4, #7** (tài trợ gas là chính, faucet chỉ dự phòng) | — |
| 6 | Chọn nhà cung cấp nào | **SUPERSEDED bởi ADR-010#1** (Privy, chờ SP-01) | — |
| 7 | Tính năng ký phía máy chủ / ủy quyền của nhà cung cấp ("session signers", "server wallets", "delegated actions") luôn **tắt** | DECIDED (hệ quả của #1) | — |

### Tiêu chí chọn nhà cung cấp

| Tiêu chí | Bắt buộc / Nên |
|---|---|
| Đăng nhập Google | Bắt buộc |
| Backend DFund không ký được thay người dùng với cấu hình đang dùng (kiểm tra tài liệu **và** danh sách bí mật backend nhận) | Bắt buộc |
| Chạy trong SPA React với viem/wagmi | Bắt buộc |
| Hỗ trợ chuỗi đã chọn | Bắt buộc |
| Backend kiểm tra được token phiên (JWT + JWKS) | Bắt buộc |
| Gói miễn phí đủ cho dự án (≥ 50 người dùng/tháng) | Bắt buộc |
| Người dùng xuất được khóa (lối thoát) | Nên (rất cần) |
| Có quy trình khôi phục khi mất tài khoản Google | Nên |
| Tài trợ gas | Nên (hiện tại: bắt buộc cho trải nghiệm, ADR-010) |

## 5. Tuyên bố về giữ khóa (bắt buộc dùng)

> Ví của bạn được tạo khi đăng nhập và được Privy bảo vệ. **Máy chủ DFund không ký được giao dịch thay bạn và không chuyển được tiền của quỹ.** Bạn đang tin vào bảo mật của Privy và tài khoản đăng nhập của chính bạn. DFund **không giữ tiền của bạn**, nhưng không phải "không cần tin ai".

## 6. Hệ quả

- **Tốt:** backend hoàn toàn đứng ngoài việc giữ khóa; backend bị chiếm cũng không chuyển được tiền (TH-25).
- **Bên thứ ba mới được tin:** nhà cung cấp ví. Nếu bị chiếm, có thể ký thay nhiều người, đủ đa số (TH-34). Chấp nhận và ghi rõ là điểm tập trung chính.
- **Tài khoản Google = quyền với ví:** chiếm tài khoản Google là có một phiếu (TH-33); vì `M > N/2`, một người bị chiếm không rút được quỹ.
- **Mất truy cập:** phụ thuộc khôi phục của nhà cung cấp; thiết kế hiện tại có thay ví (ADR-011#6).
- **Khóa chặt nhà cung cấp:** vừa phải; đổi nhà cung cấp cần xuất khóa hoặc thay ví.
- **Kiểm thử:** dùng DevSigner chỉ trên chain 31337 (INV-32).

## 7. Kiểm chứng

Spike SP-01 ([README](../README.md) §5.2), gồm danh sách mọi bí mật backend nhận từ nhà cung cấp và xác nhận không bí mật nào cho quyền ký.

## 8. Phương án cho tương lai

Ví ngoài (F-A08); passkey (F-A07); khôi phục xã hội; giảm phụ thuộc nhà cung cấp ([20](../architecture/20-system-architecture.md) §12.3).

## 9. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; #5, #6 SUPERSEDED bởi ADR-010.
