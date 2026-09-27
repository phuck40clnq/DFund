# TODO — DFund

Cập nhật: 27/09/2026. Phạm vi demo đã đổi theo yêu cầu: **chạy hoàn toàn cục bộ để trình bày với thầy**. Không cần faucet, ETH thật, Privy app hay triển khai Base Sepolia. Các mục mạng công khai trước đây không còn là điều kiện hoàn thiện đồ án.

## Đã làm

- [x] Đọc codebase ban đầu, viết đặc tả sản phẩm và wireframe tiếng Việt trong `docs/`.
- [x] Xây `TestUSD`, `FundFactory`, `CommunityFund`; quỹ có thành viên cố định, ngưỡng đa số, đóng góp, đề xuất, một phiếu mỗi người và thực thi chi đúng một lần.
- [x] Kiểm thử Foundry cho các luồng và tình huống biên: 15/15 test qua, kiểm thử fuzz 256 mẫu.
- [x] Xây backend xác minh chữ ký ví, phiên đăng nhập, bản nháp, tạo/nhận/hủy lời mời, xác thực giao dịch triển khai và đồng bộ sự kiện blockchain.
- [x] Xây giao diện responsive cho đăng nhập, tạo quỹ, lời mời, mint/góp token, đề xuất, bỏ phiếu, thực thi, lịch sử và xác minh dữ liệu trên chuỗi.
- [x] Bổ sung chế độ demo Anvil với ba ví thử nghiệm có ETH sẵn; hỗ trợ đổi thành viên ngay trong giao diện, không cần Privy hoặc extension ví.
- [x] Dùng PGlite để lưu dữ liệu backend cục bộ, không cần Docker/PostgreSQL server; giữ chế độ PostgreSQL cho cấu hình mạng công khai nếu cần sau này.
- [x] Tạo lệnh `pnpm demo` để khởi động Anvil, build/triển khai contract cục bộ, backend và web. Trạng thái Anvil và PGlite được giữ trong `.demo/` và bỏ qua bởi Git. Đã xác nhận web trả HTTP 200 và backend trả `status: ok`.
- [x] Chặn khởi động trùng cổng 8545/3001/5173 và yêu cầu Vite dùng đúng cổng 5173, tránh thông báo demo sẵn sàng khi dịch vụ cũ đang chạy.
- [x] Kiểm thử đầu cuối bằng ba ví qua `pnpm test:local`: ký đăng nhập, tạo quỹ, nhận lời mời, deploy, mint, góp tiền, đề xuất, hai phiếu duyệt, chi tiền, xác nhận số dư người nhận và lịch sử đã đồng bộ. Lệnh đã chạy thành công ngày 27/09/2026 và được đưa vào CI.
- [x] Kiểm tra build, typecheck, lint; chụp giao diện desktop và kiểm tra breakpoint hẹp bằng Chrome headless, bổ sung ràng buộc chiều rộng cho bố cục mobile.
- [x] Cập nhật README với lệnh chạy và kịch bản trình bày cục bộ.
- [x] Siết chặt độ hoàn thiện contract sau khi tự rà soát bảo mật: giới hạn `MAX_PROPOSALS` chống spam đề xuất, `execute()` chỉ cho phép thành viên đã bỏ phiếu đồng ý gọi (trước đây bất kỳ thành viên nào cũng gọi được dù không tham gia bỏ phiếu). Cập nhật test Foundry (17/17 qua) và UI (`Proposal.tsx`) khớp luật mới.
- [x] Tách `App.tsx` (316 dòng, gộp nhiều màn hình) thành các module theo domain: `components/Layout.tsx`, `components/VerifyWallet.tsx`, `Workspace.tsx` (điều hướng), `DemoApp.tsx` (luồng demo Anvil). `App.tsx` giờ chỉ còn màn hình Welcome và luồng đăng nhập Privy.
- [x] Tối ưu UI/UX bản demo cục bộ theo phản hồi: bỏ màn hình "chọn vai trò" to đập vào mắt mỗi lần mở app — giờ vào thẳng như thành viên An (nhớ lựa chọn qua `localStorage`), đổi vai trò qua nút gọn "Đổi vai trò ▾" ở header. Cắt bớt các dòng chú thích lặp lại/thừa ("không có giá trị tiền thật", "chỉ dùng tUSD thử nghiệm" lặp ở nhiều nơi). Đã chụp ảnh kiểm tra bằng Chrome headless qua CDP, xác nhận luồng vào ví → workspace → đổi vai trò → xem quỹ hiển thị đúng.
- [x] Sửa lỗi thông báo giao dịch on-chain hiển thị dump kỹ thuật thô (vd `custom error 0x9c8d2cd2`, "Request Arguments", "Version: viem@...") thay vì tiếng Việt dễ hiểu. `send()` trong `chain.ts` giờ gọi `simulateContract` trước khi ký thật, bắt các custom error của contract (kể cả lỗi ERC20 lồng bên trong như thiếu allowance/số dư) và dịch sang thông báo tiếng Việt ngắn gọn qua bảng `errorMessages`. Đã kiểm chứng bằng kịch bản CDP tái hiện đúng lỗi người dùng gặp (chọn nhầm địa chỉ quỹ làm người nhận đề xuất) — thông báo hiển thị đúng, không có giao dịch nào bị gửi lên chuỗi khi mô phỏng thất bại.

## Việc còn lại trước buổi trình bày

- [ ] Tập dượt luồng bằng thao tác trên trình duyệt với hai hoặc ba thành viên, kiểm tra trên điện thoại hoặc chế độ giả lập mobile và xác nhận nhịp trình bày phù hợp thời gian của nhóm. Kiểm thử tự động đã qua; thao tác trực tiếp của người trình bày cần được thực hiện trên máy sẽ mang đi demo.
- [ ] Nếu mang demo sang máy khác: cài Node.js 24, pnpm 11, Foundry 1.8.1; chạy `pnpm install` và `pnpm demo` trước buổi trình bày để kiểm tra môi trường máy đó.

## Tùy chọn sau này, không cần cho demo cục bộ

- [ ] Nếu nhóm muốn triển khai công khai về sau: cấu hình Privy app, PostgreSQL server, Base Sepolia test ETH và `FACTORY_ADDRESS`; sau đó kiểm thử đầu cuối trên mạng công khai.
