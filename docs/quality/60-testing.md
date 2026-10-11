# 60 — Chiến lược kiểm thử

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [34 Bất biến](../onchain/34-invariants.md), [50 Mô hình đe dọa](../security/50-threat-model.md), [02 Quy ước](../02-conventions.md) §B8 |

## 1. Nguyên tắc

1. **Test là bằng chứng của đặc tả.** Mỗi quy tắc chuẩn (C-, BR-, INV-, TH- loại MUST) có ít nhất một test, ghi ID trong tên hoặc chú thích của test.
2. **Trường hợp bị từ chối trước, thành công sau.** Mỗi lỗi trong [33](../onchain/33-events-and-errors.md) có một test kích hoạt nó và kiểm tra đúng selector lỗi.
3. **Không nói "test qua" khi chưa có kết quả chạy.** Báo cáo luôn kèm đầu ra của lệnh.
4. **Lỗi đã sửa có test tái hiện.** Bắt đầu với các lỗi của prototype (TH-46, TH-48).
5. **Không tắt hay xóa test đang đỏ để CI xanh.**

## 2. Các tầng

| Tầng | Công cụ | Chạy ở | Thời gian mục tiêu |
|---|---|---|---|
| Contract: unit, trạng thái, quyền, fuzz | forge | mỗi PR | < 3 phút |
| Contract: bất biến (stateful fuzz) | forge invariant | mỗi PR (nhanh), hằng đêm (sâu) | 5 phút / 60 phút |
| Contract: phân tích tĩnh | Slither, Aderyn | mỗi PR chạm `contracts/` | < 2 phút |
| Contract: mutation | công cụ mutation cho Solidity | hằng tuần, trước khi đóng băng | — |
| TypeScript: unit | Vitest | mỗi PR | < 1 phút |
| Backend: tích hợp | Vitest + Testcontainers (Postgres) + Anvil | mỗi PR | < 5 phút |
| Indexer: tích hợp | như trên | mỗi PR | < 5 phút |
| Vi sai off-chain ↔ contract | Vitest + Anvil | mỗi PR | < 2 phút |
| Frontend: component | Vitest + Testing Library | mỗi PR | < 2 phút |
| Đầu cuối (E2E) | Playwright + Anvil + DevAuth + DevSigner | mỗi PR (bộ chính), hằng đêm (đủ bộ) | < 10 phút |
| Testnet thủ công | danh sách kiểm tra §8 | trước mỗi phát hành | — |

## 3. Contract

### 3.1 Ma trận lỗi

Với mỗi hàm ở [30](../onchain/30-contract-spec.md), mỗi bước kiểm tra có một test làm bước đó thất bại **trong khi mọi bước trước nó đều thỏa**, và kiểm tra đúng lỗi. Ví dụ với `contribute`: quỹ đã đóng → `Closed`; người ngoài → `NotMember`; `0` → `InvalidAmount`; vượt trần → `BalanceCapExceeded`; số quá nhỏ sau khi giá đơn vị cao → `ZeroShares`; token thu phí (chỉ trong test) → `TransferMismatch`.

### 3.2 Ma trận chuyển trạng thái

Với mỗi trạng thái của đề xuất ([31](../onchain/31-state-machines.md) §2.1) và mỗi thao tác (`vote` đồng ý, `vote` từ chối, `veto` thường, `veto` của chủ ví, `cancel`, `execute`, `leave` của quỹ, thực thi đề xuất khác làm tăng epoch, `warp` qua từng mốc), có một test khẳng định kết quả: chuyển đúng sang trạng thái ở bảng T1–T13, hoặc revert đúng lỗi. Bảng 9 trạng thái × 9 thao tác = 81 ô, mỗi ô một test (bảng tham số hóa).

### 3.3 Biên thời gian

Với `votingDeadline`, `executableAt`, `executionDeadline`: test ở `t − 1`, `t`, `t + 1` cho mọi thao tác được phép hoặc bị cấm quanh mốc đó ([31](../onchain/31-state-machines.md) §2.6).

### 3.4 Ma trận quyền

Mọi hàm `external` × mọi loại người gọi (thành viên, người đề xuất, chủ ví bị thay, người ngoài, factory, người tạo quỹ, chính contract quỹ, địa chỉ 0 qua `prank`) → được phép hay lỗi gì, đúng theo [21](../architecture/21-trust-and-boundaries.md) §2. Thêm một test liệt kê mọi selector của ABI và so với danh sách được phép, để phát hiện hàm lạ (INV-06).

### 3.5 Fuzz

| Đối tượng | Miền giá trị |
|---|---|
| `createFund` | N ∈ [0, 25], ngưỡng ∈ [0, 25], mọi chính sách, mọi thời lượng |
| Số tiền góp, chi, ủng hộ | [1, 10³⁰] |
| Thứ tự góp/chi/rút | chuỗi ngẫu nhiên |
| Chính sách và `required` | kiểm tra công thức [30](../onchain/30-contract-spec.md) §5.4.2 (INV-47) |

### 3.6 Bất biến (handler)

Handler gọi ngẫu nhiên: `contribute`, `contributeWithPermit`, `donate`, chuyển thẳng token, mọi loại `propose*`, `vote`, `veto`, `cancel`, `execute`, `leave`, `claim`, `attachEvidence`, `warp` thời gian (0–30 ngày). Có từ 2 tới 20 tác nhân. Biến "ma" theo dõi: tổng vào, tổng ra, trạng thái kết thúc đầu tiên của từng đề xuất, giá trị phần của từng thành viên trước/sau mỗi thao tác.

Mỗi bất biến ở [34](../onchain/34-invariants.md) §1–4 là một hàm `invariant_INVxx_*`. Cấu hình: PR `runs = 128, depth = 128`; hằng đêm `runs = 1000, depth = 256`.

### 3.7 Vi sai cho công thức tiền

Một **mô hình tham chiếu** viết bằng TypeScript (`packages/shared/test-support/share-model.ts`) cài đặt [32](../onchain/32-share-accounting.md) bằng số hữu tỉ chính xác (tử/mẫu `bigint`), rồi áp dụng đúng quy tắc làm tròn. Test vi sai (forge `ffi` hoặc Vitest chạy trên Anvil) sinh chuỗi thao tác ngẫu nhiên, chạy trên contract và trên mô hình, so `sharesOf`, `totalShares`, `memberCapital`, mọi `payout` **bằng nhau tuyệt đối**. Các ví dụ ở [32](../onchain/32-share-accounting.md) §7 là test vector cố định.

### 3.8 Đối kháng

- Token có hook gọi lại `execute`/`leave` (chỉ trong test) → không reentrancy.
- Token thu phí → `TransferMismatch`.
- Tái hiện lỗi của prototype: kịch bản [32](../onchain/32-share-accounting.md) §7.1 (TH-46) và "góp để hạ số phiếu cần" (TH-48).
- Phủ quyết trùng, phiếu trùng, thực thi hai lần trong cùng block.
- Chặn trước `permit` (TH-64).
- 1000 đề xuất rác không ảnh hưởng đề xuất sau (TH-14).
- Đề xuất `ReplaceMember` bị chủ ví phủ quyết ở `Active` và ở `Timelocked` (INV-46).

### 3.9 Chất lượng

| Chỉ số | Ngưỡng |
|---|---|
| Phủ dòng và nhánh trên `contracts/src` | 100% |
| Mutation score trên `CommunityFund` | ≥ 85% (mỗi đột biến sống sót được phân tích và ghi lại) |
| Slither, Aderyn | 0 phát hiện chưa phân loại; mọi phát hiện được giải thích trong `contracts/SECURITY_REVIEW.md` |
| Gas | `forge snapshot` trong CI; vượt mục tiêu [30](../onchain/30-contract-spec.md) §6 thì cảnh báo |

## 4. `packages/shared`

| Đối tượng | Test |
|---|---|
| `parseAmount`/`formatAmount` | Số chữ số thập phân tối đa, quá số chữ số (từ chối), dấu phẩy và dấu chấm, số rất lớn (10³⁰), 0, chuỗi rác |
| `proposalStatus` (TS) và `dfund_proposal_status` (SQL) | **Vi sai với `state(id)`** trên Anvil cho các chuỗi thao tác ngẫu nhiên, tại các thời điểm biên (INV-52) |
| Mã hóa/giải mã `payload` theo loại | Khứ hồi với ABI |
| `audit` (bộ kiểm chứng độc lập) | Lịch sử thật qua mọi kiểm tra; mỗi loại sai lệch (thiếu sự kiện, phiếu thừa, chi thiếu phiếu, chi trước hết thời gian chờ, mô tả sai hash…) bị phát hiện |
| `paramsHash` | Khớp giữa backend và frontend cho cùng `FundParams` |

## 5. Backend

| Nhóm | Ca test bắt buộc |
|---|---|
| Xác thực | Thiếu token; sai chữ ký; sai `iss`; sai `aud`; hết hạn; `kid` lạ; DevAuth bị từ chối ở môi trường không phải local/ci |
| SIWE | Phát lại nonce; nonce hết hạn; nonce của người khác; sai domain; sai chain; sai địa chỉ; chữ ký sai; ví của người khác (`WALLET_IN_USE`); đã có ví khác (`WALLET_ALREADY_LINKED`); gọi lại cùng ví (lũy đẳng) |
| Bản nháp, lời mời | Hết hạn; thu hồi; hết lượt; 20 người nhận đồng thời khi chỉ còn 1 chỗ (chỉ 1 thành công); nhận hai lần; gỡ người; tự rời; sửa sau khi đã triển khai (`DRAFT_NOT_EDITABLE`) |
| Tham số triển khai | Đủ điều kiện; từng lý do `DRAFT_NOT_READY`; thứ tự thành viên; `paramsHash` |
| Phân quyền | Mọi endpoint của §6 trong [44](../offchain/44-api.md) với người không phải thành viên → `NOT_MEMBER`; thành viên đã rời → mất quyền sau khi index |
| Chứng từ | Hash sai; magic bytes sai; quá cỡ; hết hạn mức; đã tồn tại; người khác xóa |
| Thông báo | Không trùng khi xử lý lại; người nhận đúng theo bảng [45](../offchain/45-notifications.md) §3; loại bắt buộc không tắt được; giới hạn email mỗi ngày |
| Kiểm tra kiến trúc | `dependency-cruiser` (M-01, M-04, M-06); tìm lời gọi ghi chuỗi (INV-23); vai trò CSDL: `dfund_api` không ghi được `chain_*` |

## 6. Indexer

| Ca | Kỳ vọng |
|---|---|
| Chạy lại cùng một khoảng block | Không trùng dòng; kết quả không đổi |
| Dừng tiến trình giữa một lô | Sau khi chạy lại: không thiếu, không trùng |
| Reorg (Anvil `snapshot`/`revert` rồi đào nhánh khác) | Mô hình đọc khớp nhánh mới |
| Reorg sâu hơn `REWIND_DEPTH` | Dừng với lý do đúng |
| Contract giả phát sự kiện giống hệt | Bị bỏ qua (INV-26) |
| Log không giải mã được từ quỹ thật | Dừng; không tiến con trỏ |
| `refold` và `rebuild` sau kịch bản dài | Bảng giống hệt bản gốc |
| Nhiều phiên bản factory | Giải mã đúng theo phiên bản |
| Kiểm tra chéo phát hiện lệch | Cảnh báo |

## 7. Frontend

| Nhóm | Ca test |
|---|---|
| Xác nhận trước khi ký (INV-28) | Với mỗi dòng ở [47](../offchain/47-frontend.md) §5: API giả trả người nhận/số tiền/trạng thái sai, hộp xác nhận vẫn hiển thị giá trị từ chuỗi giả lập |
| Mô tả | Hash không khớp → cảnh báo, không hiển thị là "đã xác minh" (W-05) |
| Chứng từ | Tệp bị tráo → "Không khớp" (INV-50) |
| Vòng đời giao dịch | Mọi chuyển trạng thái của [47](../offchain/47-frontend.md) §6, gồm từ chối ký, revert, chờ lâu, tải lại trang |
| Nhập tiền | Như §4 |
| Bản build | Bản build công khai không chứa mã DevSigner (tìm chuỗi đặc trưng trong bundle) (INV-32); có CSP |

## 8. Đầu cuối (E2E) và testnet

### 8.1 Kịch bản E2E (Anvil)

| Mã | Kịch bản |
|---|---|
| E2E-01 | Đăng ký, đặt tên, liên kết ví |
| E2E-02 | Tạo bản nháp, mời 2 người, cả hai nhận, triển khai, bản nháp tự liên kết |
| E2E-03 | Ba người góp tiền; đơn vị sở hữu đúng |
| E2E-04 | Đề xuất chi → đủ phiếu → tua qua thời gian chờ → người nhận thực thi → số dư đúng |
| E2E-05 | Đề xuất bị bác |
| E2E-06 | Đề xuất hết hạn bỏ phiếu và hết hạn thực thi |
| E2E-07 | Rời quỹ trong thời gian chờ → đề xuất bị thay thế → tạo lại |
| E2E-08 | Phủ quyết đủ số |
| E2E-09 | Thay ví: lần 1 bị chủ ví phủ quyết; lần 2 thành công |
| E2E-10 | Giải thể; mọi người nhận phần; số dư về 0 |
| E2E-11 | Chứng từ: tải lên, neo, kiểm tra khớp; tráo tệp ở kho → "Không khớp" |
| E2E-12 | `/audit` không đăng nhập, mọi kiểm tra ✓ |
| E2E-13 | Toàn bộ E2E-04 ở chiều rộng 390 px, không tràn ngang |
| E2E-14 | Thông báo N-01, N-03, N-05 được tạo đúng người |

### 8.2 Danh sách kiểm tra testnet (trước mỗi phát hành lên `beta`)

Đăng nhập Google và email thật; ví nhúng; ủy quyền EIP-7702; góp tiền được tài trợ gas; chính sách tài trợ từ chối lời gọi ngoài phạm vi (INV-48); email thật tới Gmail và Outlook (không vào thư rác); faucet USDC của Circle; một vòng E2E-04 với thời gian chờ ngắn trên quỹ thử; `/audit` với RPC công khai.

## 9. Ma trận truy vết

Tệp `docs/quality/traceability.csv` (sinh bán tự động từ tên test) ánh xạ `ID → test`. CI kiểm tra: mọi INV và mọi TH loại MUST có ít nhất một test. Mẫu:

| ID | Test |
|---|---|
| INV-33 | `invariant_INV33_minimumReactionTime`, `test_execute_revertsWhen_timelockActive`, E2E-04 |
| INV-37 | `invariant_INV37_fairExit`, vi sai §3.7, `test_leave_v0DilutionScenario` |
| INV-46 | `test_veto_ownerBlocksReplacementWhileActive`, `test_veto_ownerBlocksReplacementWhileTimelocked`, E2E-09 |
| INV-28 | test component §7 cho từng thao tác |
| TH-46 | §3.7, §3.8 |
| TH-59 | test component "mô tả không khớp hash" |

## 10. Cổng CI

Một PR chỉ được merge khi: mọi job của tầng "mỗi PR" xanh; ma trận truy vết đủ; không có phát hiện mới chưa phân loại của Slither/Aderyn; kiểm tra bí mật (gitleaks) sạch; kiểm tra lỗ hổng phụ thuộc không có mức cao mới.
