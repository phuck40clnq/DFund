# DFund — trạng thái hiện tại

> **Gộp tay khi đưa `demo` vào `main` (13/12/2026).** Trạng thái và kế hoạch hiện hành tới buổi demo 15/12/2026 nằm ở [docs/plan-1112/07-plan.md](docs/plan-1112/07-plan.md) §10. Phần dưới là trạng thái của nhánh `demo` ngày 17/11/2026, trước két `SharedFund`, giữ nguyên để tra cứu. Danh sách việc cũ của prototype `dev/long` (cập nhật tới 01/10/2026) có trong lịch sử Git của file này.

Cập nhật: 17/11/2026. Cách chạy đã chọn: **`share.cmd` + VS Code Ports**, dùng
PGlite và Anvil trên máy hiện tại. Không cần chuyển sang hosting hay Base Sepolia.

## Đã triển khai

- [x] Tài khoản username/password, lỗi nhập liệu ngay tại trường và khôi phục phiên khi reload.
- [x] Chỉ mở khóa ví bằng mật khẩu khi cần ký; không lưu khóa thô vào browser storage.
- [x] Tổ chức, lời mời, quỹ nháp, mời approver và kích hoạt quỹ sau.
- [x] Góp test token, yêu cầu tài trợ, thảo luận, yêu cầu sửa, hai bước duyệt và thanh toán.
- [x] Luật đa số, chính sách khoản chi lớn, thời gian chờ, phủ quyết, hủy và khôi phục ví.
- [x] Báo cáo kết quả, lịch sử, CSV và xác minh blockchain độc lập.
- [x] Chia sẻ web/API/RPC qua một cổng 3001 với cookie HTTPS và kiểm tra origin.
- [x] Khóa đặt chỗ hạn mức nạp token theo tài khoản trong transaction; retry không chiếm thêm lượt.
- [x] Kiểm thử hồi quy cho nạp đồng thời và dùng lại mã thanh toán với nội dung khác.
- [x] Hộp xác nhận hiển thị trên thanh đầu trang, kể cả khi hộp cao trên mobile.
- [x] Bộ kiểm thử giao diện V2 dùng ba tài khoản riêng, thay cơ chế đổi vai demo cũ.
- [x] Kiểm tra bố cục Funds, Account, Wallet, hộp xác nhận tại desktop/tablet/mobile.
- [x] `check.cmd` / `node scripts/check.mjs --share` chạy trực tiếp các công cụ đã cài.

Các mục kiểm thử giao diện ở trên là **mã kiểm thử đã viết**, không chứng minh
đã chạy qua trên trình duyệt. Kết quả thực tế xem `docs/prototype/DEPLOYMENT_STATUS.md`.

## Việc còn phải xác nhận trên môi trường chạy được trình duyệt

- [ ] Dừng phiên cũ bằng Ctrl+C và chạy lại `share.cmd` để nạp bản cập nhật.
- [ ] Chạy `node scripts/ui-test.mjs --share` khi link HTTPS và Chrome/Edge hoạt động.
- [ ] Xem ảnh tại `.demo/screens-v2/<lần-chạy>/`, nhất là Funds và Wallet ở 390/320 px.
- [ ] Mở link bằng điện thoại qua mạng khác, kiểm tra giữ phiên và ký giao dịch.
- [ ] Tập dượt trình bày bằng tài khoản thật của nhóm, xác nhận đúng thời lượng.

Giữ máy và VS Code hoạt động khi chia sẻ. Không reset hoặc xóa `.demo`.

## Ngoài phạm vi bản trình bày

Hosting hoạt động khi tắt máy chủ, đa ví cho một tài khoản, phục hồi mật khẩu,
thông báo email, quản lý/xóa thành viên tổ chức và vận hành với tiền thật.
