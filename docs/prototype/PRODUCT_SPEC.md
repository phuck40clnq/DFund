# DFund — đặc tả sản phẩm và luồng trải nghiệm

> **Lỗi thời (ghi khi gộp `demo` vào `main`, 13/12/2026).** Tài liệu này có câu không còn đúng với code hiện tại ([06 Bảng chỗ lệch](../plan-1112/06-gap.md) F22, GAP-23). Giữ lại để tra cứu; KHÔNG dùng để trình bày. Luật và kịch bản hiện hành tới 15/12/2026: [docs/plan-1112/](../plan-1112/README.md). Thiết kế dài hạn: [bộ thiết kế](../README.md).

Trạng thái: đặc tả nghiệp vụ, cập nhật 29/09/2026. [TODO](../../TODO.md) theo dõi tiến độ thực tế. Theo yêu cầu mới của nhóm, **bản trình bày chính chạy cục bộ trên Anvil với ba ví demo và PGlite**; Base Sepolia/Privy là cấu hình tùy chọn về sau. Các quy tắc quỹ và thao tác trên contract bên dưới áp dụng cho cả hai chế độ.

## Mục tiêu và giới hạn

Một nhóm bạn tạo quỹ chung bằng token thử nghiệm, cùng quyết định chi tiêu bằng phiếu bầu trên blockchain. Người dùng có thể đi trọn luồng từ đăng nhập đến kiểm tra giao dịch mà không phải hiểu thuật ngữ smart contract trước khi dùng. Bản demo chạy trên **Anvil cục bộ**, chỉ dùng `TestUSD` không có giá trị tiền thật.

Backend lưu hồ sơ, lời mời và dữ liệu để tìm kiếm nhanh. Trình duyệt dùng ví của chính người dùng để ký và gửi mọi giao dịch. Contract quyết định tư cách thành viên, phiếu bầu và dòng tiền; dữ liệu backend không được thay thế kết quả trên chuỗi.

## Quy tắc sản phẩm cần giữ nhất quán

| Chủ đề | Quy tắc được chọn cho phiên bản đồ án |
| --- | --- |
| Thành viên | Lúc tạo quỹ có 2 đến 20 người, địa chỉ ví duy nhất và xác nhận tham gia trước khi triển khai. Sau khi triển khai, danh sách chỉ đổi bằng đề xuất được bỏ phiếu (thêm, loại) hoặc khi một người tự rời quỹ; có thể còn 1 người. |
| Ngưỡng duyệt | Người tạo chọn M/N, với `floor(N/2) + 1 ≤ M ≤ N`, để một cá nhân không thể tự chi quỹ. Sau đó ngưỡng chỉ đổi bằng đề xuất; khi có người rời hoặc bị loại, hợp đồng tự kéo ngưỡng về đúng mức đa số của những người còn lại. |
| Quỹ | Một quỹ là một contract, dùng duy nhất `TestUSD`. Không có owner, admin, nâng cấp hay đường rút tiền khẩn cấp. |
| Đề xuất | Bốn loại, cùng một luồng bỏ phiếu: **chi tiền** (người nhận, số token dương), **thêm thành viên**, **loại thành viên**, **đổi ngưỡng duyệt**. Mỗi đề xuất có mô tả 1–280 byte và hạn bỏ phiếu chốt khi tạo. |
| Bỏ phiếu | Mỗi địa chỉ thành viên bỏ đúng một phiếu đồng ý hoặc từ chối cho mỗi đề xuất; không đổi phiếu. Người tạo đề xuất không tự được tính một phiếu. |
| Kết quả | Đủ M phiếu đồng ý thì được duyệt ngay. Nếu số phiếu đồng ý cộng số người chưa bỏ phiếu nhỏ hơn M thì bị bác ngay. Hết hạn mà chưa đủ M thì hết hiệu lực. |
| Thực thi | Đề xuất được duyệt có thể thực thi ngay hoặc sau hạn bỏ phiếu, bởi bất kỳ thành viên nào đã bỏ phiếu đồng ý, đúng một lần. Token đi thẳng từ quỹ tới người nhận. |
| Đổi luật | Khi thành viên hoặc ngưỡng đổi, số “epoch” của quỹ tăng lên. Mọi đề xuất chưa thực thi từ epoch cũ chuyển sang **Bị thay thế** vì đã được bỏ phiếu theo luật khác; muốn tiếp tục phải tạo đề xuất mới. |
| Rời quỹ và hoàn tiền | Thành viên có thể gọi `leave()` không cần ai đồng ý khi quỹ còn ít nhất 2 người. Người rời hoặc bị loại nhận **số dư quỹ hiện tại chia theo tỷ lệ số tiền đã góp**. Quỹ có thể giảm xuống 1 thành viên, ngưỡng tự về 1/1; thành viên cuối có thể đề xuất và tự duyệt khoản chi số dư còn lại, nhưng không thể rời để tạo quỹ 0 thành viên. |
| Số dư | Không khóa trước tiền cho đề xuất. Nếu lúc thực thi quỹ thiếu tiền, giao dịch thất bại nhưng đề xuất vẫn được duyệt và có thể thử lại sau khi quỹ được góp thêm. |

Các trạng thái hiển thị: **Đang bỏ phiếu**, **Đã duyệt, chờ chi**, **Đã thực thi**, **Bị bác**, **Hết hạn**, **Bị thay thế**. Giao diện chỉ báo “Đã thực thi” sau khi giao dịch được xác nhận trên chuỗi. Mọi số tiền hiển thị theo 6 chữ số thập phân của `TestUSD`; không dùng số thực JavaScript để tính lượng token.

## Luồng người dùng và màn hình

| Màn hình | Việc người dùng làm và thông tin phải thấy |
| --- | --- |
| 1. Chào mừng / đăng nhập | Hiểu quỹ hoạt động thế nào, biết đây là token thử nghiệm và hoạt động công khai. Đăng nhập Google, tạo hoặc mở ví nhúng; xác nhận địa chỉ bằng chữ ký. Hiện rõ địa chỉ ví, mạng và trạng thái kết nối. |
| 2. Danh sách quỹ | Xem quỹ mình tham gia, lời mời chờ xử lý và nút tạo quỹ. Trạng thái rỗng có lời dẫn tạo hoặc tham gia quỹ; có tìm kiếm theo tên. |
| 3. Tạo quỹ | Nhập tên, mô tả, ngưỡng M/N, thời hạn bỏ phiếu. Mời bằng liên kết; người được mời đăng nhập và ký xác nhận địa chỉ. Trước khi triển khai, người tạo xem tên và **địa chỉ đầy đủ** của từng thành viên, ngưỡng và thời hạn; ký giao dịch tạo quỹ. Bản nháp không được xem là quỹ đã tồn tại trên chuỗi. |
| 4. Tổng quan quỹ | Hiện số dư on-chain, thành viên, quy tắc M/N, số tiền từng người góp, đề xuất theo trạng thái và các hành động hợp lệ. Có liên kết tới địa chỉ contract trên explorer. |
| 5. Góp tiền | Nhập số tiền, xem số dư ví, số dư gas, bước cấp quyền dùng token nếu cần và bước gửi tiền. Hiện giao dịch đang chờ, thành công hoặc thất bại; số dư cập nhật sau xác nhận. |
| 6. Đề xuất / chi tiết đề xuất | Tạo khoản chi với địa chỉ nhận, số tiền, mô tả; xem lại trước khi ký. Chi tiết cho thấy người tạo, người nhận, số phiếu, hạn, từng phiếu và trạng thái; chỉ hiện nút bỏ phiếu hoặc thực thi khi người dùng đủ điều kiện. |
| 7. Lịch sử / xác minh | Danh sách đóng góp, đề xuất, phiếu bầu, thực thi, thay đổi thành viên và ngưỡng theo thời gian; có nút xem các trang hoạt động cũ hơn và liên kết giao dịch trên explorer. Mục “Xác minh trên chuỗi” đọc lại contract để đối chiếu số dư, thành viên, ngưỡng và trạng thái đề xuất với dữ liệu hiển thị. |
| 8. Kiểm chứng công khai (`/audit/<địa chỉ quỹ>`) | Không cần đăng nhập và không gọi máy chủ DFund. Dựng lại toàn bộ lịch sử quỹ từ sự kiện trên chuỗi rồi đối chiếu với số liệu hiện tại của contract; báo ✔/✖ cho từng kiểm tra. Lệnh tương đương: `pnpm verify:fund <địa chỉ>`. |

Điều hướng chính trên máy tính: **Quỹ của tôi**, **Tạo quỹ**; trong quỹ: **Tổng quan**, **Đề xuất**, **Thành viên**, **Lịch sử**, **Xác minh**. Trên điện thoại, giữ các hành động chính dễ chạm và không che địa chỉ hoặc trạng thái giao dịch.

## Tiêu chuẩn UI/UX áp dụng cho mọi luồng

- Một trạng thái giao dịch có 4 bước rõ ràng: **cần ký**, **đã gửi**, **đang xác nhận**, **hoàn tất/thất bại**. Người dùng luôn thấy giao dịch trên explorer khi đã có hash.
- Có thiết kế cho loading, danh sách rỗng, mất kết nối, từ chối ký, sai mạng, thiếu gas, thiếu token, giao dịch bị revert và dữ liệu backend cập nhật chậm. Không báo thành công chỉ vì API đã nhận yêu cầu.
- Xác nhận trước mọi thao tác on-chain phải hiện số tiền, người nhận, tên quỹ và hậu quả. Phiếu bầu nêu rõ “không thể đổi”. Địa chỉ dài được rút gọn khi đọc nhanh nhưng có thể sao chép và xem đầy đủ.
- Màu sắc không phải dấu hiệu duy nhất của trạng thái; có nhãn chữ và biểu tượng. Giao diện dùng được bằng bàn phím, có nhãn cho form, thông báo lỗi gần trường nhập và bố cục responsive cho điện thoại.
- Các thuật ngữ kỹ thuật như `approve`, gas, transaction hash có giải thích ngắn ngay tại bước cần dùng. Không gọi `TestUSD` là USD thật hay stablecoin.

## Ranh giới dữ liệu và các trường hợp khó

- Lời mời phải gắn với địa chỉ ví mà người nhận đã ký xác nhận. Link mời chỉ giúp tìm lời mời, không tự chứng minh tư cách thành viên. Không triển khai quỹ khi còn người được mời chưa xác nhận.
- Danh sách thành viên trên máy chủ chỉ là bản sao tiện lợi: backend đối chiếu với `members()` trên chuỗi sau mỗi lần đồng bộ và mỗi khi kiểm tra quyền truy cập, nên người được thêm bằng phiếu có quyền xem ngay còn người đã rời mất quyền ngay.
- Backend có thể dùng sự kiện contract để dựng lịch sử và danh sách nhanh, nhưng UI đọc lại dữ liệu trọng yếu từ contract; khi lệch, hiện trạng thái đang đồng bộ và cho phép xác minh trực tiếp.
- Nếu người dùng đổi tài khoản, ví hoặc mạng giữa một luồng, giao diện dừng thao tác và yêu cầu kiểm tra lại trước khi ký.
- Sau khi có giao dịch tạo quỹ, UI chờ xác nhận và lấy địa chỉ quỹ từ sự kiện/receipt; tải lại trang không được tạo thêm quỹ ngoài ý muốn.
- Thao tác thực thi có thể thất bại vì thiếu số dư hoặc vì người khác đã thực thi trước; UI đọc lại trạng thái trước khi cho thử lại.

## Điều kiện coi là hoàn thiện cho đồ án

Trên môi trường demo, người tạo và ít nhất hai thành viên khác đăng nhập bằng các tài khoản riêng, xác nhận lời mời, tạo quỹ, góp `TestUSD`, tạo đề xuất, bỏ phiếu, thực thi và xem lịch sử/explorer. Một đề xuất khác bị bác hoặc hết hạn để chứng minh nhánh không thành công. Tải lại trang vẫn thấy đúng dữ liệu, lỗi giao dịch có thông báo dễ hiểu, và giao diện hoạt động trên điện thoại lẫn máy tính. Quy tắc trên chuỗi có kiểm thử cả đường thành công và các trường hợp bị từ chối.

## Quyết định cần chốt trước khi tích hợp

Đã chọn **Base Sepolia** (chain ID `84532`, RPC công khai `https://sepolia.base.org`) và **Privy** cho đăng nhập Google/ví nhúng. Thông tin mạng theo [Base Docs](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId); Privy hỗ trợ ví nhúng khi đăng nhập social theo [Privy Docs](https://docs.privy.io/guide/react/recipes/misc/lens). Explorer và cách cấp gas thử nghiệm sẽ được cấu hình trong môi trường demo; người dùng cần có ETH thử nghiệm để ký giao dịch. Cần tạo Privy app ID, deploy `TestUSD` và `FundFactory` bằng ví có gas trước khi chạy demo thật.
