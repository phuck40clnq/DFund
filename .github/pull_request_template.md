## Mô tả

<!-- Thay đổi gì và vì sao? Liên kết issue nếu có. -->

## Loại thay đổi

- [ ] `feat`: tính năng mới
- [ ] `fix`: sửa lỗi
- [ ] `refactor` / `test` / `docs` / `chore` / `ci` / `build`

## Phạm vi

- [ ] contracts
- [ ] backend
- [ ] web
- [ ] shared
- [ ] infra

## Đã kiểm tra

- [ ] `pnpm check` xanh trên máy
- [ ] Có test cho **trường hợp bị từ chối hoặc lỗi**, không chỉ trường hợp thành công
- [ ] Đã cập nhật README nếu thay đổi cách cài đặt hoặc chạy

## An toàn (bắt buộc đọc khi đụng contracts hoặc backend)

- [ ] Không thêm quyền đặc biệt (owner, admin, nâng cấp được) vào contract
- [ ] Không thêm đường nào để backend giữ khóa hoặc chuyển tiền của quỹ
- [ ] Không có secret, private key hay file `.env` trong commit
