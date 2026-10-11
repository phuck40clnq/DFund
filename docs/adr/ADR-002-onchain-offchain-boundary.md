# ADR-002: Ranh giới on-chain / off-chain

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | **DECIDED** (quy tắc ranh giới) / **PROPOSED** (vị trí từng dữ liệu, đường ghi) |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [21](../architecture/21-trust-and-boundaries.md) §3 (bảng đặt dữ liệu đầy đủ), [ADR-007](ADR-007-read-model-and-indexing.md) |

## 1. Bối cảnh

DFund phải dùng blockchain ở nơi nó tạo ra bảo đảm thật, và không ở nơi nào khác. Hai lỗi cần tránh:
1. **Blockchain trang trí:** backend và CSDL giữ thẩm quyền thật, chuỗi chỉ lưu mã băm hoặc nhật ký.
2. **Mọi thứ lên chuỗi:** hồ sơ, lời mời, mô tả vào storage của contract: tốn kém, lộ dữ liệu cá nhân vĩnh viễn, không thêm an toàn.

## 2. Tiêu chí

- Có máy chủ nào của DFund chuyển được tiền hay đổi được luật không? (Không được phép.)
- Thành viên có kiểm chứng được thứ mình bỏ phiếu mà không tin DFund không?
- Quyền riêng tư: dữ liệu cá nhân không được công khai vĩnh viễn.
- Chi phí và độ phức tạp của lưu trữ on-chain.

## 3. Quy tắc ranh giới (DECIDED)

Áp dụng theo thứ tự cho mọi dữ liệu và logic:
1. **Kiểm tra thực thi:** contract cần giá trị này để quyết định tiền có được chuyển, ai được bỏ phiếu, luật có thỏa? → **trạng thái on-chain**.
2. **Kiểm tra kiểm chứng:** thành viên cần kiểm chứng nó mà không tin DFund, dù contract không đọc? → **dữ liệu sự kiện on-chain**, có thể kèm mã băm trong trạng thái.
3. Còn lại → **off-chain** (PostgreSQL của DFund, hoặc nhà cung cấp danh tính/ví).

Hệ quả: **backend DFund không bao giờ là nơi duy nhất giữ một sự thật quyết định tiền đi đâu.**

## 4. Các phương án cho hình dạng tổng thể

| Phương án | Kết luận |
|---|---|
| A. Backend có thẩm quyền, chuỗi làm nhật ký | Loại: backend vẫn kiểm soát tiền |
| B. Mọi thứ lên chuỗi | Loại: tốn kém, lộ dữ liệu cá nhân, không thêm an toàn |
| C. **Contract có thẩm quyền với tiền và luật; CSDL cho danh tính, phối hợp và mô hình đọc phái sinh** | **Chọn** |

## 5. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Quy tắc ranh giới ở §3 | DECIDED | Cao |
| 2 | **Trạng thái on-chain:** tham số quỹ, tài sản, tập thành viên, đơn vị sở hữu, vốn thành viên, sổ đối soát, nội dung đề xuất cần cho thực thi, phiếu, phủ quyết, cờ kết thúc | PROPOSED | Cao (lưu trữ contract) |
| 3 | **Chỉ trong sự kiện:** `externalRef`, toàn văn mô tả đề xuất (trạng thái lưu `descriptionHash`), nhãn và mã băm chứng từ | PROPOSED | Cao (sự kiện contract) |
| 4 | **Off-chain:** hồ sơ, email, liên kết người dùng ↔ ví, bản nháp, lời mời, thông báo, bình luận, tệp chứng từ, tùy chọn | PROPOSED | Vừa |
| 5 | CSDL có **mô hình đọc phái sinh** (`chain_*`), dựng lại được, không bao giờ có thẩm quyền (ADR-007) | PROPOSED | Vừa |
| 6 | **Backend không ở đường ghi.** Không API nào tạo đề xuất, bỏ phiếu, góp, thực thi hay chuyển tiếp giao dịch. Hạ tầng tài trợ gas của bên thứ ba có thể ở đường ghi nhưng không sửa được nội dung đã ký | PROPOSED | Cao |
| 7 | **Xác nhận trước khi ký:** màn hình xin chữ ký đọc giá trị trọng yếu trực tiếp từ chuỗi | PROPOSED | Thấp |

### Vì sao mô tả đề xuất nằm trong sự kiện chứ không chỉ trong CSDL?

Thành viên đồng ý dựa trên nội dung đề xuất. Nếu mô tả chỉ nằm trong CSDL, một backend bị chiếm có thể đổi "Hoàn tiền khách sạn" thành nội dung khác sau khi đã có phiếu. Người nhận và số tiền vẫn an toàn, nhưng lý do có thể bị làm giả. Phát mô tả trong sự kiện và lưu mã băm giúp phát hiện mọi sửa đổi, và cho phép dựng lại CSDL hoàn toàn từ chuỗi. Đây **không** phải "mã băm lên chuỗi để có blockchain": mã băm bảo vệ một sự thật mà thành viên dựa vào khi bỏ phiếu. Chứng từ (hóa đơn) theo cùng lý lẽ.

## 6. Hệ quả

- CSDL có thể xóa và dựng lại cho mọi thứ phái sinh từ chuỗi; chỉ mất dữ liệu APP, tiền không bao giờ bị ảnh hưởng.
- Backend bị chiếm có thể nói dối ở phần hiển thị, nhưng không đổi được thứ contract thực thi; xác nhận trước khi ký và tab "Xác minh" giới hạn việc nói dối.
- Mọi dữ liệu on-chain là công khai; giao diện phải nói rõ (NFR-07).
- Mô tả đề xuất có giới hạn 1024 byte.

## 7. Kiểm chứng

- Test dựng lại: xóa bảng `chain_*`, index lại, kết quả tương đương.
- Test vi phạm: sửa CSDL, hành vi contract không đổi; tab "Xác minh" phát hiện.
- Kiểm tra mã: không đường nào trong backend gọi hàm ghi của contract (INV-23).

## 8. Thay đổi so với Phase 0

- Thêm: đơn vị sở hữu và vốn thành viên là trạng thái on-chain (ADR-011); mã băm chứng từ trong sự kiện.
- Chứng từ chuyển từ "ngoài phạm vi" sang lõi, đúng theo phương án tương lai đã ghi ở Phase 0.
- Quyết định 6 làm rõ vị trí của hạ tầng tài trợ gas (ADR-010).

## 9. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; cập nhật quyết định 2, 3, 6.
