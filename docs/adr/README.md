# Quyết định kiến trúc (ADR)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Quy trình: PROPOSED · Chỉ mục: cập nhật 2026-10-09 |
| Liên quan | [02 Quy ước](../02-conventions.md) §A5, [README của docs](../README.md) §4–5 |

ADR (Architecture Decision Record) ghi lại **một** quyết định quan trọng: bối cảnh, các phương án đã cân nhắc, lựa chọn, lý do, hệ quả và cách kiểm chứng. ADR là cơ chế **duy nhất** để một quyết định kiến trúc được ghi nhận. Một quyết định không có ADR thì chưa tồn tại, kể cả khi đã có trong mã.

ADR-001…008 được viết ở Phase 0 (2026-09-24, tiếng Anh, lưu nội bộ), chuyển sang tiếng Việt vào thư mục này ngày 2026-10-09, kèm mục "Thay đổi so với Phase 0". ADR-009…012 là quyết định mới của bộ thiết kế.

## 1. Chỉ mục

| ADR | Tiêu đề | Trạng thái tổng | D / P / O / S | Thay thế | Bị thay thế bởi | Cập nhật |
|---|---|---|---|---|---|---|
| [ADR-001](ADR-001-architecture.md) | Kiến trúc tổng thể và công nghệ | Hỗn hợp | 3 / 3 / 0 / 0 | — | — | 2026-10-09 |
| [ADR-002](ADR-002-onchain-offchain-boundary.md) | Ranh giới on-chain / off-chain | Hỗn hợp | 1 / 6 / 0 / 0 | — | — | 2026-10-09 |
| [ADR-003](ADR-003-governance-model.md) | Mô hình quản trị (Phase 0) | Hỗn hợp | 1 / 18 / 0 / 8 | — | G-04, 05, 06, 14, 18, 19, 21, 23: ADR-011 | 2026-10-09 |
| [ADR-004](ADR-004-wallet-model.md) | Mô hình ví và giữ khóa | Hỗn hợp | 2 / 3 / 0 / 2 | — | #5, #6: ADR-010 | 2026-10-09 |
| [ADR-005](ADR-005-testnet-first.md) | Testnet trước và chọn chuỗi | Hỗn hợp | 2 / 2 / 0 / 2 | — | #5, #6: ADR-008#8; #1, #2: ADR-009 (khi DECIDED) | 2026-10-09 |
| [ADR-006](ADR-006-contract-topology.md) | Cấu trúc contract và khả năng nâng cấp | Hỗn hợp | 1 / 4 / 0 / 0 | — | — | 2026-10-09 |
| [ADR-007](ADR-007-read-model-and-indexing.md) | Mô hình đọc và index | PROPOSED | 0 / 11 / 0 / 0 | — | — | 2026-10-09 |
| [ADR-008](ADR-008-asset-support.md) | Tài sản được hỗ trợ | Hỗn hợp | 1 / 8 / 0 / 0 | ADR-005#5, #6 | — | 2026-10-09 |
| [ADR-009](ADR-009-production-and-mainnet-gate.md) | Mục tiêu production và cổng mainnet | PROPOSED | 0 / 6 / 0 / 0 | ADR-005#1, #2 (khi DECIDED) | — | 2026-10-09 |
| [ADR-010](ADR-010-wallet-auth-gas.md) | Ví, đăng nhập và gas | Có OPEN | 0 / 10 / 1 / 0 | ADR-004#5, #6 | — | 2026-10-09 |
| [ADR-011](ADR-011-governance-and-accounting.md) | Quản trị và kế toán | PROPOSED | 0 / 21 / 0 / 0 | ADR-003 (8 điểm) | — | 2026-10-09 |
| [ADR-012](ADR-012-offchain-architecture.md) | Kiến trúc off-chain | Có OPEN | 0 / 9 / 2 / 0 | — | — | 2026-10-09 |

D / P / O / S = số điểm quyết định đang DECIDED / PROPOSED / OPEN QUESTION / SUPERSEDED. "Hỗn hợp" = có nhiều nhãn khác nhau.

## 2. Đơn vị quyết định

- Đơn vị nhỏ nhất là **điểm quyết định**, không phải cả ADR. Mỗi điểm có mã `ADR-NNN#k` (ví dụ `ADR-004#1`) và một nhãn riêng.
- Nhãn tổng của ADR chỉ là tóm tắt. Khi trích dẫn một quyết định, PHẢI trích mã điểm (`ADR-011#3`), không trích "ADR-011" chung chung.
- Riêng quyết định quản trị có thêm mã `G-NN` ổn định (ADR-003 và ADR-011), dùng song song.

## 3. Vòng đời của một điểm quyết định

```mermaid
stateDiagram-v2
    [*] --> OPEN: nêu câu hỏi, chưa đủ bằng chứng
    [*] --> PROPOSED: có phương án khuyến nghị và lý do
    OPEN --> PROPOSED: có bằng chứng (spike, tài liệu) và khuyến nghị
    PROPOSED --> DECIDED: đủ điều kiện §4
    PROPOSED --> REJECTED: hai thành viên bác
    DECIDED --> SUPERSEDED: ADR mới thay thế (§5)
    PROPOSED --> SUPERSEDED: ADR mới thay thế
    REJECTED --> [*]
    SUPERSEDED --> [*]
```

| Trạng thái | Được làm | Không được làm |
|---|---|---|
| `OPEN QUESTION` | Nghiên cứu, spike | Cài đặt bất kỳ thứ gì phụ thuộc vào nó |
| `PROPOSED` | Lập kế hoạch; làm việc dễ đảo ngược | Làm việc khó đảo ngược: triển khai contract lên mạng công khai, đóng băng đặc tả, migration không quay lui được, ký hợp đồng dịch vụ trả phí |
| `DECIDED` | Xây dựng trên nó | Sửa phần "Quyết định"; chỉ được thay thế bằng ADR mới |
| `REJECTED` | Giữ lại làm lịch sử | Viện dẫn như căn cứ |
| `SUPERSEDED` | Giữ lại làm lịch sử, có liên kết tới ADR thay thế | Viện dẫn như căn cứ hiện hành |
| `OUT OF SCOPE` | Nhắc như hướng mở rộng | Cài đặt |

## 4. Điều kiện để nâng PROPOSED thành DECIDED

Một điểm quyết định chỉ được đánh dấu DECIDED khi **tất cả** điều kiện sau đúng, và được ghi trong "Nhật ký thay đổi" của ADR:

1. **Hai thành viên đồng ý**, ghi tên và ngày ("Phúc, Long — 2026-10-15").
2. **Bằng chứng có đủ:** mọi spike mà điểm này phụ thuộc đã có kết luận, có liên kết tới kết quả.
3. **Không còn OPEN QUESTION chặn nó** trong [README của docs](../README.md) §5.
4. **Tài liệu thiết kế khớp:** mọi tài liệu dẫn chiếu điểm này đã phản ánh đúng quyết định.
5. **Hệ quả bảo mật đã xét:** [50](../security/50-threat-model.md) đã cập nhật nếu điểm này thêm hay bỏ một biện pháp, khóa, dịch vụ.
6. Với quyết định chạm tới contract: đặc tả [30](../onchain/30-contract-spec.md)–[34](../onchain/34-invariants.md) đã cập nhật **trước** khi đánh dấu.

Trợ lý AI không bao giờ tự đánh dấu DECIDED.

## 5. Thay thế một quyết định

1. Tạo ADR mới. Trong bảng thuộc tính ghi `Thay thế: ADR-0XX#k[, …]`.
2. Trong ADR cũ: đổi nhãn của từng điểm bị thay thế thành `SUPERSEDED bởi ADR-0NN#j`, thêm một dòng nhật ký. **Không xóa** nội dung cũ.
3. Thay thế một phần: chỉ các điểm được liệt kê đổi trạng thái; các điểm khác giữ nguyên.
4. Cập nhật chỉ mục §1 và mọi tài liệu đang dẫn chiếu điểm cũ trong cùng thay đổi.
5. Không bao giờ dùng lại số ADR.

## 6. Khi nào bắt buộc viết ADR

Một thay đổi PHẢI có ADR (mới hoặc cập nhật) khi nó:

| # | Tiêu chí |
|---|---|
| T-1 | Đổi ai được chuyển tiền, bỏ phiếu, đổi luật, hay thao tác thay người dùng |
| T-2 | Chuyển dữ liệu hoặc logic qua ranh giới on-chain/off-chain |
| T-3 | Thêm thành phần, tiến trình, dịch vụ bên ngoài, khóa, bí mật hoặc công nghệ mới |
| T-4 | Đổi bất kỳ thứ gì trong [30](../onchain/30-contract-spec.md)–[34](../onchain/34-invariants.md) (contract không đổi được sau khi triển khai) |
| T-5 | Đổi hoặc nới lỏng một bất biến |
| T-6 | Đổi một điểm DECIDED, hoặc giải quyết một OPEN QUESTION |
| T-7 | Tốn kém để đảo ngược: migration phá dữ liệu, chọn nhà cung cấp có khóa chặt, cam kết chi phí |

Không viết ADR cho lựa chọn cục bộ: thư viện tiện ích, cách sắp file trong một module, tên biến.

## 7. Mẫu bắt buộc

Mọi ADR mới PHẢI có đủ các mục dưới đây, đúng thứ tự. Mục không áp dụng thì ghi "Không áp dụng" kèm lý do, không bỏ trống.

```markdown
# ADR-0NN: <Tiêu đề>

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | <tóm tắt nhãn> |
| Ngày | <tạo> · <cập nhật gần nhất> |
| Người quyết định | <tên> |
| Thay thế | ADR-0XX#k hoặc — |
| Liên quan | <tài liệu, ADR, Q-, SP-> |

## 1. Bối cảnh            — vấn đề gì, ràng buộc gì, vì sao phải quyết bây giờ
## 2. Tiêu chí quyết định  — danh sách có thứ tự ưu tiên
## 3. Các phương án        — tối thiểu 2; mỗi phương án: mô tả, ưu, nhược, chi phí, kiểu thất bại, đánh giá theo từng tiêu chí
## 4. Quyết định           — bảng: # | Quyết định (một câu, kiểm chứng được) | Nhãn | Chi phí đảo ngược (thấp/vừa/cao)
## 5. Hệ quả              — dễ hơn, khó hơn, rủi ro mới (liên kết TH-), bất biến bị ảnh hưởng (INV-)
## 6. Kiểm chứng          — bằng chứng nào xác nhận quyết định đúng (spike, test, chỉ số) và ngưỡng
## 7. Phương án cho tương lai — điều gì sẽ khiến xem lại quyết định
## 8. Nhật ký thay đổi    — mỗi dòng: ngày, ai, thay đổi gì, điểm nào đổi nhãn
```

## 8. Danh sách kiểm tra chất lượng (người review dùng)

- [ ] Mỗi điểm quyết định là **một câu khẳng định kiểm chứng được** ("Indexer dừng khi gặp sự kiện không giải mã được"), không phải ý định mơ hồ ("Indexer nên đáng tin cậy").
- [ ] Có ít nhất hai phương án thật, có so sánh theo tiêu chí; phương án bị loại có lý do cụ thể.
- [ ] Mỗi điểm có nhãn và chi phí đảo ngược.
- [ ] Rủi ro mới có mã TH- và đã thêm vào [50](../security/50-threat-model.md).
- [ ] Bất biến mới hoặc đổi có mã INV- và đã thêm vào [34](../onchain/34-invariants.md).
- [ ] Mọi tài liệu chịu ảnh hưởng đã cập nhật trong cùng PR ([02](../02-conventions.md) §A12).
- [ ] Không có tuyên bố vượt mức kiến trúc thực sự có ([21](../architecture/21-trust-and-boundaries.md) §7).
- [ ] Nguồn bên ngoài (tài liệu nhà cung cấp, văn bản pháp luật) có liên kết và ngày truy cập.
