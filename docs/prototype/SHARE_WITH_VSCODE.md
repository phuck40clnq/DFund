# Chia sẻ DFund bằng VS Code Ports

Máy hiện tại chạy giao diện, API, database PGlite và blockchain Anvil.
VS Code cung cấp link HTTPS cho người dùng trên máy khác. Không cần Render,
Neon, database public, ví Base Sepolia hay test ETH bên ngoài.

## Chạy nhanh trên máy này

Trong terminal VS Code ở thư mục dự án, chỉ cần chạy:

```powershell
.\share.cmd
```

Cũng có thể mở `share.cmd` trực tiếp từ File Explorer. Lần đầu, terminal sẽ hướng
dẫn forward cổng **3001**, chọn **Public**, rồi hỏi link HTTPS để bạn dán vào.
Chương trình tự lưu link trong `.demo/share.json` và dùng lại ở những lần chạy sau.
Không cần tự sửa `.env` hay mở riêng từng dịch vụ.

Nếu link VS Code thay đổi, chạy:

```powershell
node scripts/share.mjs --change
```

Trên các hệ điều hành khác, chạy `node scripts/share.mjs`; hoặc dùng
`pnpm demo:share` khi pnpm hoạt động bình thường. Các lệnh có URL bên dưới vẫn
được hỗ trợ khi bạn muốn cung cấp link trực tiếp thay vì nhập tương tác.

## 1. Dừng bản demo cũ

Mở thư mục `D:\Repositories\DFund` trong VS Code. Nếu đang chạy `pnpm demo`,
nhấn Ctrl+C trong terminal đó và chờ các dịch vụ dừng. Không chạy hai bản demo
cùng lúc vì chúng dùng chung database và cổng. Không dùng `demo:reset`.

## 2. Tạo link trong VS Code

1. Mở tab **Ports** ở panel phía dưới. Nếu không thấy, nhấn Ctrl+Shift+P,
   tìm **Ports: Focus on Ports View**.
2. Chọn **Forward a Port**, nhập **3001**, nhấn Enter.
3. Đăng nhập GitHub nếu VS Code yêu cầu. Việc đăng nhập này diễn ra trong VS Code.
4. Nhấp chuột phải dòng cổng 3001, chọn **Port Visibility → Public**.
5. Copy giá trị **Forwarded Address**, thường có dạng
   `https://TEN-LINK-3001.devtunnels.ms`.

Giữ giao thức dịch vụ local là HTTP nếu có mục Port Protocol; HTTPS đã được
cung cấp ở link bên ngoài. Public nghĩa là người có link có thể mở trang đăng
nhập DFund mà không cần đăng nhập GitHub.

Chưa chạy ứng dụng nên mở link lúc này có thể báo không kết nối được. Đó là
trạng thái chờ ở bước này. Chỉ forward cổng 3001; không forward 8545 hay cổng database.

## 3. Chạy chế độ chia sẻ

Mở terminal PowerShell trong VS Code tại thư mục dự án:

```powershell
cd D:\Repositories\DFund
node scripts/demo.mjs --share "https://TEN-LINK-3001.devtunnels.ms"
```

Thay URL ví dụ bằng đúng **Forwarded Address** vừa copy, chỉ giữ phần
`https://hostname` (không kèm đường dẫn, query hay dấu #).

Nếu pnpm đang hoạt động bình thường, có thể dùng lệnh tương đương:

```powershell
pnpm demo:share "https://TEN-LINK-3001.devtunnels.ms"
```

Lệnh tự build giao diện, chạy Anvil, tái sử dụng hoặc deploy hợp đồng local theo
phiên bản source, rồi chạy backend phục vụ cả web và API trên 3001. Cần Node 24,
các dependencies đã cài và Foundry như chế độ demo local. Không cần chạy thêm
`pnpm dev:web` hay `pnpm dev:backend`.

Đợi thông báo **DFund shared demo is ready** rồi mở link HTTPS. Nếu đổi link
tunnel, nhấn Ctrl+C và chạy lại lệnh với URL mới để cập nhật origin cho API.

## 4. Kiểm tra trước khi gửi link

1. Mở link HTTPS trên chính máy này; tạo tài khoản hoặc đăng nhập tài khoản cũ.
2. Reload trang, kiểm tra tài khoản vẫn đăng nhập.
3. Dùng điện thoại qua 4G/5G hoặc máy khác mở cùng link; tạo tài khoản thứ hai.
4. Tạo tổ chức/quỹ nháp, thử link mời người thứ hai và kích hoạt khi đủ approver.
5. Thử thêm test token, đóng góp, tạo yêu cầu, biểu quyết, thanh toán và Verify.

Người dùng không cần cài Node, Anvil hay ví trình duyệt. Họ dùng tài khoản DFund
riêng; tất cả dùng chung database và blockchain đang chạy trên máy chủ này.
Giao dịch dùng token thử trên Anvil, không phải tiền thật hoặc Base Sepolia.

## 5. Giữ ứng dụng hoạt động và dừng

Giữ máy bật, có Internet, không sleep; giữ VS Code và terminal chạy demo.
Khi xong, nhấn Ctrl+C, chờ dịch vụ dừng; ở Ports, nhấp phải cổng 3001 và chọn
**Stop Forwarding Port**. Database và trạng thái blockchain vẫn được lưu trong
`.demo` giữa các lần chạy; không xóa thư mục đó và không chạy `demo:reset`.

## Xử lý lỗi thường gặp

| Hiện tượng                           | Cách xử lý                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Link yêu cầu đăng nhập GitHub        | Chuyển Port Visibility của cổng 3001 sang Public.                                                     |
| Link báo 502 hoặc connection refused | Kiểm tra terminal còn chạy và đã có thông báo ready, cổng forward đúng 3001.                          |
| Request origin is not allowed        | Dừng demo, chạy lại với đúng origin HTTPS đang mở.                                                    |
| Đăng nhập không giữ phiên            | Mở bằng link HTTPS tunnel; không dùng localhost HTTP cho chế độ share.                                |
| Port already in use                  | Dừng bản demo cũ bằng Ctrl+C. Nếu bản cũ đã treo, xem các tiến trình trước khi dùng `pnpm demo:stop`. |
| Too many attempts                    | Chờ một phút rồi thử lại; nhiều người qua tunnel có thể dùng chung giới hạn IP.                       |
| Giao dịch báo blockchain unavailable | Kiểm tra log Anvil trong terminal, không mở thêm cổng 8545 để chữa lỗi.                               |

## Kiểm tra bản cập nhật

Giữ cách chạy bằng `share.cmd`. Sau khi cập nhật mã nguồn, nhấn Ctrl+C trong
terminal cũ, chờ dừng rồi chạy lại `share.cmd`; link đã lưu được dùng lại và dữ
liệu hiện có được giữ nguyên. Không chạy `demo:reset`.

Có thể kiểm tra mã nguồn bằng `check.cmd` hoặc:

```powershell
node scripts/check.mjs --share
```

Lệnh này không cần khởi động pnpm, không thay bundle đang được phục vụ và không
đụng vào dữ liệu người dùng. Cần các dependencies đã cài và Foundry.

Để kiểm tra giao diện qua chính link HTTPS đã lưu, giữ `share.cmd` chạy và mở
terminal thứ hai:

```powershell
node scripts/ui-test.mjs --share
```

Bộ kiểm tra tạo thêm năm tài khoản thử trong hai kịch bản, tổ chức và quỹ riêng;
không xóa dữ liệu cũ. Kịch bản đầy đủ kiểm tra góp token, yêu cầu và sửa kế hoạch,
hai phiếu duyệt, một lần thanh toán, báo cáo kết quả và Verify. Các ảnh desktop,
tablet và mobile nằm trong `.demo/screens-v2/<lần-chạy>/`. Nếu máy hoặc môi
trường chặn Chrome/Edge, cần chạy lệnh trên từ terminal Windows thông thường.

## Cách hoạt động

- Bộ dữ liệu bổ sung activity-v2 có 697 lượt góp dự kiến (gồm 201 lượt cũ và
  496 lượt mới). Một người có thể góp nhiều lần vào cùng quỹ, mỗi lượt có số tiền
  và transaction riêng. Không cần tạo lại tài khoản hoặc quỹ; khởi động lại sẽ
  nạp phần bổ sung đang chờ và tiếp tục từ giao dịch đã ghi nhận nếu bị gián đoạn.
- Khi có `.demo/seed/request.json`, backend local tự nạp bộ dữ liệu demo trong
  nền sau khi khởi động. Chờ terminal báo **Demo dataset: complete** rồi dùng tài
  khoản trong `.demo/seed/DFund_demo_accounts.csv`. Có 100 tài khoản và 6 quỹ;
  `demo26_001` quản lý cả 6 tổ chức. Có thể theo dõi `.demo/seed/status.json`.
  Tên đăng nhập bị trùng sẽ dừng nạp, không thay tài khoản đang có. Giao dịch
  được ghi lại trước khi gửi để khởi động lại có thể tiếp tục cùng transaction.
- VS Code Dev Tunnels có thể đổi Origin thành localhost. Bản hiện tại nhận diện
  trường hợp này ở cả API và RPC khi request đến từ loopback, forwarded host khớp
  đúng tunnel HTTPS đã lưu và browser xác nhận same-origin (hoặc Referer khớp khi
  không có Fetch Metadata). Sau khi cập nhật code, dừng và chạy lại `share.cmd`.
- Web build dùng API cùng origin và RPC tại `/rpc`, không gọi localhost trên máy người xem.
- Backend chỉ đăng ký RPC gateway trong chế độ DEMO_SHARE local, với cookie Secure/HttpOnly.
- RPC gateway cho phép đọc blockchain phục vụ Verify. Gửi giao dịch đã ký yêu cầu đăng nhập.
- Không chuyển tiếp các lệnh quản trị Anvil, gọi ví mở khóa hoặc thay đổi trạng thái qua RPC admin.
- Giao diện Verify của bản demo đọc blockchain qua gateway trên máy chủ;
  đây không phải một public blockchain node độc lập.

Tài liệu VS Code: https://code.visualstudio.com/docs/debugtest/port-forwarding
