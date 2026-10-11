# DFund — wireframe và nguyên tắc giao diện

Bản phác thảo cấu trúc, cập nhật 29/09/2026. Quy tắc nghiệp vụ nằm ở [PRODUCT_SPEC.md](PRODUCT_SPEC.md). Bản demo cục bộ hiện dùng màn hình chọn An/Bình/Chi thay cho đăng nhập Google; ví dụ Base Sepolia/Privy bên dưới mô tả hướng mở rộng tùy chọn.

## Khung giao diện chung

Desktop dùng thanh điều hướng trên cùng: logo DFund, **Quỹ của tôi**, **Lời mời**, tài khoản/ví/mạng. Nội dung rộng vừa đủ đọc, tiêu đề và hành động chính ở đầu mỗi trang. Mobile dùng thanh trên gọn và điều hướng cuối màn hình; hành động quan trọng nằm trong vùng dễ chạm, nhưng không che thông báo giao dịch hay trường nhập. Mọi trang có một khu vực thông báo thống nhất cho sai mạng, lỗi RPC hoặc dữ liệu đang đồng bộ.

Thông tin tiền luôn có đơn vị **tUSD** và nhãn “token thử nghiệm”. Trạng thái đề xuất dùng nhãn chữ, không chỉ màu. Explorer mở trong tab mới và có biểu tượng liên kết ngoài. Ví luôn hiện địa chỉ rút gọn kèm nút sao chép; ở bước xác nhận hiển thị địa chỉ đầy đủ.

## 1. Chào mừng và đăng nhập

**Desktop:** bên trái là thông điệp ngắn “Quỹ chung, quyết định chung” cùng ba bước tạo quỹ → biểu quyết → chi tiền; bên phải là thẻ đăng nhập Google và giải thích ví được tạo như thế nào. **Mobile:** thông điệp, ba bước, rồi nút đăng nhập ở vị trí nhìn thấy không cần cuộn nhiều. Sau đăng nhập hiện địa chỉ ví, mạng đang dùng và bước ký xác minh. Nếu người dùng hủy chữ ký, ở lại màn hình với nút thử lại; không coi tài khoản đã liên kết ví.

## 2. Quỹ của tôi và lời mời

**Desktop:** tiêu đề + nút **Tạo quỹ**; thanh tìm kiếm; hai vùng **Quỹ đang tham gia** và **Lời mời chờ xác nhận**. Mỗi thẻ quỹ cho biết tên, số dư tUSD, M/N, số đề xuất chờ và trạng thái đồng bộ. **Mobile:** một cột thẻ; lời mời đặt trước danh sách quỹ nếu đang chờ xử lý. Khi chưa có quỹ, hiện một màn hình rỗng có hai hành động **Tạo quỹ** và **Nhập liên kết mời**.

## 3. Tạo quỹ và xác nhận thành viên

Luồng ba bước có chỉ báo tiến độ cố định:

```text
Thông tin quỹ  →  Mời thành viên  →  Xem lại và triển khai
```

**Bước thông tin:** tên, mô tả, thời hạn bỏ phiếu, giải thích M/N. **Bước mời:** link mời có nút sao chép; bảng tên, địa chỉ đầy đủ, trạng thái xác nhận; ngưỡng M chỉ chọn được sau khi biết N. Người nhận mở link sẽ thấy tên quỹ, người mời và nút **Đăng nhập để tham gia**; sau chữ ký xác nhận, trạng thái chuyển sang đã xác nhận. **Bước xem lại:** hiển thị toàn bộ thành viên, M/N, hạn và cảnh báo không sửa được sau khi tạo; nút **Ký và tạo quỹ** chỉ bật khi mọi lời mời đã được xác nhận.

**Desktop:** biểu mẫu bên trái, tóm tắt quỹ bên phải. **Mobile:** tóm tắt thành một khối có thể mở, hành động cuối bước nằm sau biểu mẫu. Sau khi gửi giao dịch, thay nút bằng tiến trình xác nhận và liên kết explorer; tải lại trang vẫn thấy giao dịch đang chờ.

## 4. Tổng quan quỹ

```text
Tên quỹ · địa chỉ contract [sao chép] [explorer]       [Góp tiền] [Tạo đề xuất]
Số dư on-chain     Quy tắc M/N     Thành viên     Đề xuất chờ
Đề xuất mới nhất / trạng thái / hạn
Hoạt động gần đây
```

**Desktop:** số dư và hành động ở phần đầu; cột lớn cho đề xuất, cột nhỏ cho thành viên và hoạt động. **Mobile:** số dư → hành động → đề xuất → hoạt động → thành viên. Tab trong quỹ gồm **Tổng quan**, **Đề xuất**, **Thành viên**, **Lịch sử**, **Xác minh**. Nếu dữ liệu backend chậm hơn chuỗi, hiển thị thời điểm đồng bộ và nút **Đọc lại từ blockchain**.

## 5. Góp tiền

Một hộp thao tác có số dư ví, số dư quỹ, số dư gas, ô số tiền tUSD và số dư còn lại dự kiến. Sau xác nhận số tiền, giao diện hướng dẫn tối đa hai giao dịch: **Cấp quyền dùng token** khi allowance chưa đủ, rồi **Góp vào quỹ**. Mỗi giao dịch có trạng thái và hash riêng. **Desktop:** hộp ở giữa trang cạnh phần giải thích. **Mobile:** toàn màn hình, bàn phím số phù hợp, nút xác nhận không che lỗi nhập. Thiếu token hoặc gas được báo trước khi yêu cầu ký.

## 6. Đề xuất, bỏ phiếu và thực thi

**Danh sách:** bộ lọc theo trạng thái; mỗi hàng/thẻ có mô tả ngắn, số tUSD, người nhận rút gọn, tiến độ phiếu `đồng ý / M`, hạn và nhãn trạng thái. Nút **Tạo đề xuất** rõ ràng ở đầu trang.

**Tạo đề xuất:** địa chỉ người nhận, số tiền, mô tả; xem lại tên quỹ, địa chỉ đầy đủ, số tiền và hạn trước khi ký. **Chi tiết:** nội dung và trạng thái ở đầu; tiến độ phiếu và thời gian còn lại ở dưới; danh sách từng thành viên/phiếu; cuối là hành động hợp lệ. Trước khi bỏ phiếu hiển thị xác nhận **Đồng ý** hoặc **Từ chối**, kèm câu “Không thể đổi phiếu sau khi ký”. Khi được duyệt, hiện **Thực thi khoản chi** và xác nhận lại số tiền/người nhận. Nếu quỹ thiếu số dư, nút thực thi bị vô hiệu hóa kèm lý do và gợi ý góp thêm.

**Desktop:** nội dung đề xuất và danh sách phiếu ở hai cột. **Mobile:** nội dung → tiến độ → hành động → danh sách phiếu, mỗi phần đủ khoảng cách để tránh chạm nhầm.

## 7. Lịch sử và xác minh trên chuỗi

**Lịch sử:** dòng thời gian có loại hoạt động, người thực hiện, thời điểm, số tUSD nếu có, trạng thái và liên kết explorer. Bộ lọc cho góp tiền, đề xuất, phiếu bầu, chi tiền. **Xác minh:** thẻ so sánh dữ liệu ứng dụng với dữ liệu đọc trực tiếp từ contract cho địa chỉ quỹ, token, số dư, M/N, thành viên và trạng thái đề xuất; ghi thời điểm đọc gần nhất. Nếu lệch, chỉ rõ trường nào lệch và đưa nút tải lại, không âm thầm ghi đè.

**Desktop:** bảng/dòng thời gian và bộ lọc ngang; **mobile:** thẻ một cột, bộ lọc gọn. Trường hợp chưa có hoạt động có giải thích và đường quay về tổng quan quỹ.

## 8. Quản trị quỹ và rời quỹ

**Tạo đề xuất** có ô chọn loại: chi tiền, thêm thành viên, loại thành viên, đổi ngưỡng duyệt. Ô nhập thay đổi theo loại (người nhận + số tiền; địa chỉ ví; danh sách thành viên; số phiếu mới với khoảng hợp lệ). Với ba loại đổi luật, có dòng cảnh báo cố định: “khi thực thi, mọi đề xuất khác đang mở sẽ bị thay thế”. Hộp xác nhận nêu tên loại và hậu quả.

**Chi tiết đề xuất** với loại đổi luật hiện một câu tóm tắt thay cho số tiền lớn. Trạng thái **Bị thay thế** có thông báo giải thích vì sao phiếu cũ không còn giá trị và gợi ý tạo đề xuất mới.

**Tab Thành viên** hiện từng thành viên (đánh dấu “bạn”), số đã góp, nút tắt **Đề xuất thêm thành viên** / **Đề xuất đổi ngưỡng duyệt**, và một khung **Rời quỹ** viền đỏ nêu rõ số tiền sẽ nhận lại. Khung bị vô hiệu hóa kèm lý do khi quỹ chỉ còn 1 người. Người không còn là thành viên vẫn xem được quỹ nhưng mọi nút thao tác bị khóa.

## 9. Trang kiểm chứng công khai

`/audit/<địa chỉ quỹ>`, không cần đăng nhập, không gọi máy chủ DFund. Đầu trang là một thông báo tổng: xanh khi mọi kiểm tra đạt, đỏ khi có kiểm tra hỏng. Tiếp theo là ba số chính (số dư, M/N, số đề xuất), danh sách kiểm tra với ✔/✖ và giải thích từng dòng, thông tin contract kèm lệnh `pnpm verify:fund`, thành viên, đề xuất và nhật ký sự kiện. **Mobile:** một cột, địa chỉ dài tự xuống dòng, không cuộn ngang.

## Hệ thống thành phần cần thiết khi thiết kế hình ảnh

Nút chính/phụ/nguy hiểm, trường nhập và lỗi, thẻ quỹ, nhãn trạng thái, bảng thành viên, dòng hoạt động, hộp xác nhận giao dịch, tiến trình giao dịch, skeleton loading, empty state, toast và banner lỗi. Thiết kế hình ảnh tiếp theo cần định nghĩa màu, chữ, khoảng cách, tương phản và trạng thái hover/focus/disabled cho các thành phần này trên desktop lẫn mobile.
