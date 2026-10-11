# TODO — DFund

Cập nhật: 29/09/2026. Phạm vi demo đã đổi theo yêu cầu: **chạy hoàn toàn cục bộ để trình bày với thầy**. Không cần faucet, ETH thật, Privy app hay triển khai Base Sepolia. Các mục mạng công khai trước đây không còn là điều kiện hoàn thiện đồ án.

## Đã làm

- [x] Đọc codebase ban đầu, viết đặc tả sản phẩm và wireframe tiếng Việt trong `docs/`.
- [x] Xây `TestUSD`, `FundFactory`, `CommunityFund`; quỹ có ngưỡng đa số, đóng góp, đề xuất, một phiếu mỗi người và thực thi chi đúng một lần.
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

- [x] Rà soát toàn bộ và sửa (27/09/2026):
  - Smoke test cho người chưa đồng ý thực thi, trái luật `NotApprover`; nay kiểm tra việc bị chặn, cho người đã đồng ý thực thi và thêm nhánh đề xuất bị bác.
  - Bỏ `MAX_PROPOSALS`: giới hạn trọn đời 500 cho phép một thành viên làm kẹt quỹ. Test mới chứng minh 600 đề xuất spam không chặn được khoản chi sau đó.
  - `pnpm demo` luôn build contract và báo khi contract đã deploy khác mã nguồn (`pnpm demo:reset` để làm sạch). Chờ `/health` và cổng web thay vì `sleep` cố định. Anvil lưu state mỗi giây và được chờ lưu trước khi dừng, tránh mất giao dịch cuối.
  - Thêm `.gitattributes` (LF) để `pnpm check` không đỏ trên Windows; `apps/web` có `typecheck`; `pnpm check` chạy thêm unit test.
  - Ngưỡng phiếu tự nâng lên đa số khi có thêm thành viên (trước đây quỹ từ 4 người không triển khai được nếu không chọn lại ngưỡng).
  - Backend: mã lỗi HTTP đúng (400/401/403/404/429), chặn request khác nguồn, giới hạn tần suất đăng nhập, đồng bộ lịch sử ngay khi xem và lưu thời điểm block.
  - Web: tên thành viên, số tiền từng người góp, chọn người nhận từ danh sách thành viên, phiếu của từng thành viên, lịch sử có người thực hiện/thời gian/bộ lọc, tab Xác minh so danh sách thành viên và thời hạn.
  - `packages/shared` chứa ABI và quy tắc dùng chung; xóa asset thừa từ template.

- [x] Rà soát UI bằng Chrome headless (desktop 1366px, mobile 390px), chạy trọn kịch bản 3 vai trò qua giao diện (27/09/2026):
  - Sửa lỗi lịch sử đôi khi trống: viem cache số block ~4 giây và request có thể chờ nhầm lần đồng bộ cũ.
  - Hộp xác nhận riêng thay `window.confirm`, hiện số tiền/người nhận/tên quỹ/hậu quả trước mọi giao dịch; khung tiến trình 4 bước (kiểm tra → ký → chờ xác nhận → hoàn tất) kèm hash; báo rõ khi người dùng từ chối ký.
  - Tự làm mới dữ liệu quỹ, đề xuất, lịch sử và bản nháp; nút tua thời gian (chỉ Anvil) để demo trạng thái Hết hạn; nút "Mở với vai trò Bình/Chi" cho liên kết mời; ví demo tự ký xác minh khi đổi vai trò.
  - Sao chép có phương án dự phòng (mở demo qua IP LAN), nhãn sao chép gọn, tab và lịch sử không vỡ trên mobile, trang chủ có số dư/đề xuất chờ/tìm kiếm, thanh tiến độ phiếu, thời gian còn lại theo đồng hồ chuỗi.
  - `pnpm demo:stop` dừng phiên demo còn giữ cổng; `demo:reset` tự dừng trước khi xóa dữ liệu.

- [x] 29/09/2026, nâng cấp để dự án là một sản phẩm blockchain rõ ràng hơn một "ví đa chữ ký cho nhóm bạn":
  - Contract: thêm/loại thành viên và đổi ngưỡng bằng đề xuất bỏ phiếu; `leave()` rút phần theo tỷ lệ số đã góp, người bị loại cũng được hoàn tiền; đề xuất cũ chuyển sang "Bị thay thế" khi luật đổi; thêm thành viên tự nâng ngưỡng để luôn là đa số tuyệt đối.
  - Kiểm thử contract: 25 test đơn vị + fuzz, bộ test bất biến ngẫu nhiên (7 bất biến), Slither, báo cáo `contracts/SECURITY_REVIEW.md`. Lỗi ngưỡng khi thêm thành viên do kiểm thử giao diện phát hiện đã được sửa và có test hồi quy.
  - Backend: danh sách thành viên và quyền truy cập luôn đối chiếu với `members()` trên chuỗi; giới hạn đăng nhập nới lỏng ở chế độ demo cục bộ.
  - Kiểm chứng độc lập: `packages/shared/src/audit.ts` (13 test), trang công khai `/audit/<địa chỉ>` không cần đăng nhập, lệnh `pnpm verify:fund`, và `test:local` tự chạy bộ kiểm chứng.
  - Giao diện: chọn loại đề xuất, tab Thành viên có "Rời quỹ", trạng thái "Bị thay thế", lịch sử có sự kiện mới. `pnpm test:ui` chạy trình duyệt thật qua toàn bộ luồng, gồm mobile 390 px.
  - Tài liệu: `docs/THREAT_MODEL.md`, `docs/TESTING.md`, `docs/DEMO_SCRIPT.md`, `docs/FREE_DEPLOY.md`; cập nhật README và đặc tả.

- [x] 01/10/2026: cho phép thành viên tự rời quỹ 2 người để tránh kẹt phần tiền của họ khi ví còn lại không hợp tác; ngưỡng quỹ 1 người là 1/1, có test cho việc chi số dư còn lại và loại thành viên từ quỹ 2 người. Lịch sử có phân trang thay vì chỉ thấy 200 sự kiện mới nhất. Thêm `docs/FEATURES_BLOCKCHAIN.md` và làm rõ giới hạn đa số có thể chi ngay, ví mất khóa không thu hồi được token.

- [x] 01/10/2026, hoàn thiện quản trị theo góp ý "thiết kế cách quỹ đồng ý và duyệt chi" (chi tiết trong [docs/GOVERNANCE_DESIGN.md](docs/prototype/GOVERNANCE_DESIGN.md)):
  - Contract: duyệt theo tầng, hàng chờ + thời gian chờ, phủ quyết, hủy đề xuất, đổi chính sách bằng bỏ phiếu, thay ví thành viên (khôi phục), phiếu ký EIP-712, neo mã băm chứng từ. 66 test + 10 bất biến.
  - Bộ kiểm chứng độc lập `/audit` thêm 5 kiểm tra (hàng chờ/thời gian chờ, phủ quyết, hủy, thay ví, chứng từ) và so chính sách; tổng 17 kiểm tra. Phát hiện lỗi thứ tự sự kiện nhờ UI test và đã sửa.
  - Backend: lưu chính sách trong bản nháp, xác minh khi triển khai, relayer trả gas hộ, kho chứng từ (≤ 2 MB/tệp), danh sách thành viên theo chuỗi.
  - Giao diện: bộ chọn chính sách (3 mẫu), xếp hàng/đếm ngược/phủ quyết/hủy, phiếu không tốn gas, chứng từ, thay ví, hộp "Việc cần làm", tab Báo cáo (biểu đồ + CSV).
  - Chưa làm: phiếu theo tỷ lệ góp, quorum, chi theo đợt, thông báo Telegram/email, ủy quyền phiếu.

## Việc còn lại trước buổi trình bày

- [x] 29/09/2026: cài Foundry 1.8.1 trên máy phát triển, `pnpm check`, 17/17 test contract và `pnpm test:local` đều đạt; đã `pnpm demo:reset` để dữ liệu sạch.
- [ ] Nếu trình bày trên máy khác, chạy `pnpm demo:reset` một lần ở máy đó.
- [ ] Tập dượt luồng bằng thao tác trên trình duyệt với hai hoặc ba thành viên, kiểm tra trên điện thoại hoặc chế độ giả lập mobile và xác nhận nhịp trình bày phù hợp thời gian của nhóm. Kiểm thử tự động đã qua; thao tác trực tiếp của người trình bày cần được thực hiện trên máy sẽ mang đi demo.
- [ ] Nếu mang demo sang máy khác: cài Node.js 24, pnpm 11, Foundry 1.8.1; chạy `pnpm install` và `pnpm demo` trước buổi trình bày để kiểm tra môi trường máy đó.

## Tùy chọn sau này, không cần cho demo cục bộ

- [ ] Nếu nhóm muốn triển khai công khai về sau: cấu hình Privy app, PostgreSQL server, Base Sepolia test ETH và `FACTORY_ADDRESS`; sau đó kiểm thử đầu cuối trên mạng công khai.
