# DFund — mô hình đe dọa

Tài liệu này trả lời câu hỏi: *ai có thể làm gì sai với một quỹ DFund, và cái gì ngăn họ?* Chi tiết kỹ thuật của contract nằm ở [contracts/SECURITY_REVIEW.md](../contracts/SECURITY_REVIEW.md).

## Tài sản cần bảo vệ

1. **Token trong contract quỹ.**
2. **Luật của quỹ**: ai là thành viên, cần bao nhiêu phiếu, ai được chi bao nhiêu.
3. **Tính đúng đắn của lịch sử** mà người dùng nhìn thấy.

## Ai có thể tấn công và điều gì ngăn họ

| Bên | Muốn làm | Vì sao không được |
| --- | --- | --- |
| Người ngoài | Rút tiền, bỏ phiếu, tự thêm mình vào quỹ | Mọi hàm ghi đều `onlyMember`; thêm thành viên phải qua bỏ phiếu đa số. Không có hàm nào chuyển tiền ngoài `execute` và `leave`. |
| Thiểu số thành viên | Chi tiền khi không đủ phiếu, bỏ phiếu hai lần, thực thi hai lần | Ngưỡng luôn là đa số tuyệt đối (bất biến được kiểm tra bằng test ngẫu nhiên); mỗi địa chỉ một phiếu không đổi; cờ `executed` đặt trước khi chuyển token. |
| Thiểu số bị đa số chèn ép | Không muốn ở lại khi đa số muốn chi hết quỹ | `leave()` không cần ai đồng ý khi còn ít nhất hai người và trả phần của họ theo số dư hiện tại. Đa số cũng không thể *loại* ai đó để giữ phần đó: người bị loại nhận tiền trong cùng giao dịch. Quyền rời chỉ có tác dụng nếu giao dịch được xác nhận trước khi đa số thực thi khoản chi. |
| Kẻ spam đề xuất | Làm kẹt quỹ bằng hàng loạt đề xuất | Đề xuất truy cập theo chỉ mục, không có vòng lặp trên danh sách; test chứng minh 600 đề xuất spam không chặn được khoản chi sau đó. |
| Bên vận hành DFund (máy chủ) | Lấy tiền quỹ, ký thay thành viên | Máy chủ không giữ khóa nào và không nằm trên đường đi của giao dịch. Factory không có quyền gì với quỹ đã tạo, contract không có owner hay cơ chế nâng cấp. |
| Bên vận hành DFund | Hiển thị dữ liệu sai (số dư, phiếu, lịch sử) | Giao diện đọc số dư, thành viên và trạng thái đề xuất trực tiếp từ contract; tab **Xác minh** và trang **/audit** dựng lại lịch sử từ sự kiện trên chuỗi mà không hỏi máy chủ, báo ✖ nếu có sai lệch. Lệnh `pnpm verify:fund` làm điều tương tự ngoài trình duyệt. |
| Kẻ chiếm máy chủ hoặc cơ sở dữ liệu | Đọc quỹ của người khác hoặc giữ quyền truy cập sau khi rời quỹ | Quyền xem lịch sử được kiểm tra lại với `isMember` trên chuỗi ở mỗi yêu cầu: người đã rời mất quyền ngay, người mới được thêm bằng phiếu có quyền ngay. Dữ liệu trên chuỗi vốn công khai nên không có bí mật nào để lộ. |
| Kẻ giả mạo địa chỉ ví | Nhận lời mời hộ người khác | Ví gắn với tài khoản bằng chữ ký xác minh; lời mời chỉ có hiệu lực với địa chỉ đã ký. |
| Kẻ gửi yêu cầu chéo trang | Lợi dụng cookie đăng nhập | Từ chối yêu cầu ghi có `Origin` khác ứng dụng; giới hạn tần suất đăng nhập. |

## Những điều hệ thống **không** bảo vệ (giới hạn thẳng thắn)

- **Đa số thông đồng** chi được toàn bộ quỹ ngay khi đủ phiếu. Không có thời gian chờ thực thi; thiểu số chỉ giữ được phần của mình nếu `leave()` được xác nhận trước giao dịch chi.
- **Mất khóa ví** là mất quyền kiểm soát địa chỉ và token tại địa chỉ đó. Không có khôi phục tập trung; nhóm có thể bỏ phiếu loại địa chỉ cũ và thêm địa chỉ mới, nhưng phần của địa chỉ cũ được hoàn về chính địa chỉ cũ và vẫn không truy cập được nếu khóa đã mất. Với quỹ 2 người, người còn giữ ví có thể tự rời và nhận phần của mình; phần của ví mất khóa vẫn không thể thu hồi.
- **Ví nhúng của bên thứ ba** (chế độ công khai qua Privy) giữ khóa thay người dùng; đó là sự đánh đổi tiện lợi.
- **Mọi thứ trên chuỗi đều công khai**: địa chỉ, số tiền, phiếu bầu.
- **Token chỉ hỗ trợ ERC-20 chuẩn, không phí chuyển** (`TestUSD`). Không dùng với token có phí hay rebase.
- **Chưa kiểm toán độc lập.** Đã tự rà soát bằng Slither, test bất biến và đọc thủ công.
- **Bản demo chạy trên Anvil cục bộ** với khóa ví demo công khai; không dùng tiền thật.

## Cách tự kiểm chứng các khẳng định trên

```bash
pnpm test:contracts      # 24 test đơn vị (gồm fuzz) + bất biến ngẫu nhiên
pnpm test:local          # luồng đầu cuối ba ví, kết thúc bằng bài kiểm chứng độc lập
pnpm verify:fund <địa chỉ quỹ>   # đối chiếu độc lập một quỹ bất kỳ
```

Mở `http://127.0.0.1:5173/audit/<địa chỉ quỹ>` để làm điều tương tự trên trình duyệt mà không cần đăng nhập.
