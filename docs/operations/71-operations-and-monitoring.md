# 71 — Vận hành và giám sát

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [21](../architecture/21-trust-and-boundaries.md) §5–6, [41](../offchain/41-backend.md) §8, [43](../offchain/43-indexer.md) §10, [70](70-environments-and-deployment.md) |

Vận hành DFund là vận hành **dịch vụ ứng dụng** quanh một lõi on-chain không cần vận hành. Sự cố của hạ tầng DFund ảnh hưởng tới trải nghiệm và tính sẵn sàng, không ảnh hưởng tới tiền. Ngoại lệ duy nhất cần phản ứng khẩn là lỗ hổng trong contract (RB-05) hoặc giao diện bị chiếm (RB-07).

## 1. Mục tiêu mức dịch vụ (SLO, môi trường `beta`)

| Mã | Chỉ số | Mục tiêu (30 ngày) |
|---|---|---|
| NFR-13 | API khả dụng (`/health` từ bên ngoài, mỗi phút) | ≥ 99,5% |
| NFR-05 | Độ trễ API đọc p95 | < 500 ms |
| NFR-05 | Độ trễ indexer p95 | < 30 giây |
| NFR-14 | Email thông báo được đưa cho nhà cung cấp p95 | < 2 phút sau khi sự kiện được index |
| NFR-06 | Sự kiện bị bỏ sót | 0 |

## 2. Giám sát

| Nguồn | Công cụ | Lưu |
|---|---|---|
| Lỗi frontend và backend | Sentry | 30 ngày |
| Uptime `/health`, trang web | Dịch vụ kiểm tra uptime bên ngoài | 90 ngày |
| Log | Log JSON của nền tảng hosting | 14 ngày |
| Chỉ số | `/metrics` (nội bộ) + dashboard | 30 ngày |

## 3. Cảnh báo

| Cảnh báo | Điều kiện | Mức |
|---|---|---|
| Indexer dừng | `indexer_halted = 1` | **Khẩn** |
| Indexer chậm | lag > 120 giây trong 5 phút | Cao |
| API lỗi | tỷ lệ 5xx > 2% trong 5 phút | Cao |
| `/health` lỗi | 3 lần liên tiếp | Cao |
| Email lỗi | tỷ lệ thất bại > 5% trong 1 giờ | Trung bình |
| Ngân sách gas | 80% (trung bình), 100% (cao) | |
| Kiểm tra chéo indexer lệch | bất kỳ | Cao |
| Sao lưu CSDL thất bại | bất kỳ | Cao |
| Dung lượng CSDL / kho tệp | > 80% | Trung bình |
| Bản build web đang chạy khác mã băm đã công bố | bất kỳ | **Khẩn** (RB-07) |

Cảnh báo "Khẩn" và "Cao" gửi tới cả hai thành viên qua kênh nhắn tin của nhóm và email.

## 4. Runbook

| Mã | Tình huống | Các bước |
|---|---|---|
| RB-01 | Indexer dừng | 1) `indexer status` lấy lý do. 2) Lỗi giải mã: kiểm tra ABI trong `packages/shared` có khớp phiên bản factory. 3) Lỗi nhất quán: so mô hình đọc với chuỗi; tìm lỗi trong phép chiếu, viết test tái hiện, sửa. 4) Reorg sâu: `indexer rebuild`. 5) `indexer resume`. **Không bao giờ** sửa tay bảng `chain_*` hay bỏ qua sự kiện |
| RB-02 | RPC ngừng | Xác nhận tự chuyển sang RPC dự phòng; nếu cả hai lỗi, thêm RPC công khai tạm thời; giao diện hiển thị thông báo mạng |
| RB-03 | Hết ngân sách gas | Giao diện tự chuyển sang "tự trả gas"; xem có lạm dụng không (người dùng/địa chỉ dùng nhiều nhất); tăng ngân sách hoặc siết hạn mức |
| RB-04 | Privy ngừng | Thông báo trên trang trạng thái; tiền an toàn; hướng dẫn người đã xuất khóa thao tác qua explorer nếu có hạn chót gần |
| RB-05 | **Lỗ hổng trong contract** | 1) Xác nhận và đánh giá mức độ (không công khai chi tiết). 2) Đánh dấu factory `deprecated`, chặn tạo quỹ mới. 3) Thông báo cho mọi thành viên của các quỹ bị ảnh hưởng: hành động khuyến nghị (thường là giải thể rồi tạo quỹ mới bằng factory đã sửa, hoặc rời quỹ). 4) Chuẩn bị factory mới, qua quy trình [70](70-environments-and-deployment.md) §4. 5) Công bố báo cáo sau sự cố. Không có cách sửa contract đang chạy (không admin) |
| RB-06 | Lộ khóa hoặc bí mật | Theo bảng K-xx: thu hồi, xoay vòng, kiểm tra log truy cập, đánh giá dữ liệu bị lộ, thông báo người dùng nếu dữ liệu cá nhân bị lộ (theo luật bảo vệ dữ liệu) |
| RB-07 | **Giao diện bị chiếm** | 1) Gỡ bản đang chạy, đưa trang bảo trì tĩnh. 2) Xoay mọi bí mật triển khai. 3) Thông báo người dùng: "Không ký gì trong khoảng thời gian X–Y; kiểm tra các đề xuất đang trong thời gian chờ và phủ quyết/rời quỹ nếu thấy lạ". 4) Build lại từ commit đã kiểm tra, công bố mã băm mới |
| RB-08 | Khôi phục CSDL | Khôi phục bản PITR vào CSDL mới; kiểm tra; chuyển kết nối; chạy `indexer rebuild` nếu mô hình đọc nghi ngờ |
| RB-09 | Domain email bị đánh dấu spam | Kiểm tra DMARC report; tạm ngừng email không bắt buộc; liên hệ nhà cung cấp |
| RB-10 | Người dùng cần đổi ví liên kết | §7 |
| RB-11 | Yêu cầu pháp lý về dữ liệu | Xác minh tính hợp lệ; chỉ cung cấp dữ liệu APP được yêu cầu; ghi nhật ký; dữ liệu trên chuỗi vốn công khai |

## 5. Sao lưu và diễn tập

- Sao lưu hằng ngày + PITR 7 ngày ([42](../offchain/42-data-model.md) §8).
- Mỗi quý: diễn tập RB-08 vào một CSDL tạm và đo thời gian khôi phục.
- Mỗi quý: diễn tập RB-05 trên giấy (ai làm gì, thông báo mẫu).

## 6. Vận hành bảo mật định kỳ

| Việc | Tần suất |
|---|---|
| Rà soát cấu hình Privy: tính năng ký phía máy chủ tắt, origin được phép chỉ là domain chính thức, chính sách tài trợ gas đúng INV-48 | Hằng tháng và sau mỗi thay đổi |
| Rà soát quyền truy cập: hosting, DNS, Privy, kho tệp, email, GitHub (2FA bật, không tài khoản thừa) | Hằng tháng |
| Cập nhật phụ thuộc, xem cảnh báo lỗ hổng | Hằng tuần |
| Xoay vòng bí mật | 90 ngày |
| Xem lại mô hình đe dọa | Theo [50](../security/50-threat-model.md) §8 |

## 7. Quy trình hỗ trợ: đổi ví liên kết

Liên kết ví không đổi được qua API (INV-31). Khi người dùng mất ví nhưng vẫn còn tài khoản đăng nhập:

1. Xác minh danh tính người yêu cầu qua kênh độc lập (ít nhất một thành viên khác của quỹ xác nhận).
2. Một thành viên nhóm chạy lệnh quản trị `admin users:unlink-wallet <userId> --reason "<lý do>"`; lệnh cần thành viên còn lại phê duyệt (mã xác nhận gửi riêng) và ghi vào `admin_audit_log` ([42](../offchain/42-data-model.md) §2.7).
3. Người dùng liên kết ví mới bằng SIWE như bình thường.
4. Với mỗi quỹ, các thành viên khác đề xuất **Thay ví** trên chuỗi (BR-14). Bước 2 chỉ đổi liên kết hiển thị; tư cách thành viên chỉ đổi khi bước 4 được thực thi.
