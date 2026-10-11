# ADR-006: Cấu trúc contract và khả năng nâng cấp

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #3: **DECIDED** · #1, #2, #4, #5: PROPOSED |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [30](../onchain/30-contract-spec.md), [ADR-003](ADR-003-governance-model.md), [ADR-011](ADR-011-governance-and-accounting.md), [ADR-008](ADR-008-asset-support.md) |

## 1. Bối cảnh

Cần quyết định: quỹ ánh xạ tới contract thế nào; contract có nâng cấp được không; tự viết quản trị hay dùng hệ có sẵn (Safe, OpenZeppelin Governor).

## 2. Tiêu chí

Cô lập: mỗi quỹ là một địa chỉ cụ thể, kiểm tra được. **Không quyền ẩn:** khóa nâng cấp hay vai trò admin là quyền đơn phương với tiền. Đơn giản, kiểm thử được. Máy trạng thái là sản phẩm kỹ thuật cốt lõi của dự án.

## 3. Các phương án

### 3.1 Cấu trúc

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| A. Một contract chung giữ tiền mọi quỹ, sổ nội bộ | Một địa chỉ để index; tạo quỹ rẻ | Mọi quỹ chung một kho: lỗi sổ sách chuyển tiền quỹ này sang quỹ khác; `balanceOf` không còn nhận diện được quỹ | Loại |
| B. **Factory + một contract mỗi quỹ (`new`)** | Mỗi quỹ là địa chỉ thật giữ tiền riêng; cô lập sổ sách; constructor đơn giản | Indexer theo dõi tập địa chỉ động; gas triển khai cao hơn (không đáng kể trên L2) | **Chọn** |
| C. Factory + proxy tối thiểu (EIP-1167) | Rẻ | Rủi ro initializer; chỉ tiết kiệm gas | Để sau |

### 3.2 Nâng cấp

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| Proxy nâng cấp được (UUPS/Transparent) có khóa admin | Sửa lỗi tại chỗ | **Ai giữ khóa nâng cấp có thể thay logic và rút hết tiền** | Loại |
| Nâng cấp do quản trị của từng quỹ quyết | Nhất quán với kiểm soát tập thể | Phức tạp, dễ sai | Loại |
| **Không nâng cấp được** | Không quyền ẩn; mã ở một địa chỉ không bao giờ đổi | Không sửa lỗi tại chỗ được; sửa bằng factory mới, thành viên chuyển quỹ | **Chọn** |

### 3.3 Tự viết hay dùng sẵn

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| Safe (multisig) | Lưu ký đã kiểm chứng nhiều năm | Mô hình thu chữ ký off-chain, cần dịch vụ điều phối; không có đề xuất với thời hạn, phiếu on-chain, rời quỹ có phần | Loại; dùng để so sánh trong báo cáo |
| OpenZeppelin Governor + Timelock + NFT thành viên | Đã kiểm toán | Nhiều thành phần; phiếu cần ủy quyền (ai quên tự ủy quyền thì có 0 phiếu); quorum theo phần trăm không khớp "3 trên 5" | Loại |
| **Contract tự viết, tối giản** | Đúng luật cần; nhỏ; giải thích được | Mã tự viết dễ có lỗi → giảm bằng bất biến, fuzz, phân tích tĩnh, kiểm toán | **Chọn** |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | `FundFactory` tạo một `CommunityFund` cho mỗi quỹ bằng `new`, ghi `isFund[address]` để ai cũng kiểm tra được quỹ chính danh | PROPOSED | Cao |
| 2 | Contract **không nâng cấp được**: không proxy, `delegatecall`, `selfdestruct`, lời gọi tùy ý | PROPOSED | Cao |
| 3 | **Không bên nào ngoài thành viên của quỹ đổi được mã, tham số hay tiền của quỹ.** `CommunityFund` không có owner/admin; `FundFactory` không có hàm quản trị; danh sách tài sản bất biến từ constructor | DECIDED | — (không được đảo ngược) |
| 4 | Quản trị tự viết, tối giản, dùng khối nền OpenZeppelin v5 (SafeERC20, ReentrancyGuard, Math) | PROPOSED | Cao |
| 5 | **Phiên bản:** tính năng mới đi kèm factory phiên bản mới; quỹ cũ giữ luật cũ; manifest ghi mọi phiên bản; indexer theo được nhiều factory | PROPOSED | Thấp |

## 5. Hệ quả

- **Phải thiết kế xong trước khi triển khai.** Mọi tính năng on-chain dự kiến (kể cả phạm vi Mở rộng) phải có trong đặc tả contract ([11](../product/11-features.md) §1).
- **Kế hoạch khi có lỗi:** đánh dấu factory `deprecated`, biểu ngữ trên giao diện, thành viên giải thể và tạo quỹ mới ([71](../operations/71-operations-and-monitoring.md) RB-05). Không có cách sửa tại chỗ.
- Indexer tìm quỹ từ `FundCreated` và từ chối địa chỉ không do factory công bố (INV-26).
- Kiểm tra trong constructor phải đầy đủ vì không có "admin sửa sau".

## 6. Kiểm chứng

Slither, Aderyn và rà soát tay xác nhận không có `delegatecall`, `selfdestruct`, lời gọi tùy ý, owner, setter. Test liệt kê mọi selector so với danh sách cho phép ([60](../quality/60-testing.md) §3.4).

## 7. Phương án cho tương lai

Proxy tối thiểu (clone) để tạo quỹ rẻ hơn trên mainnet; một loại đề xuất "chuyển toàn bộ sang quỹ phiên bản mới" trong một bước.

## 8. Thay đổi so với Phase 0

Giữ nguyên. Các tính năng (đơn vị sở hữu, thời gian chờ, giải thể, chi nhiều người nhận, ủng hộ, chứng từ) đều nằm trong factory phiên bản 1 để tránh phải tạo phiên bản 2 sớm.

## 9. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; thêm mục 8.
