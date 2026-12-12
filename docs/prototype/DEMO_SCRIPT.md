# DFund — kịch bản trình bày và câu hỏi thường gặp

> **Lỗi thời (ghi khi gộp `demo` vào `main`, 13/12/2026).** Tài liệu này có câu không còn đúng với code hiện tại ([06 Bảng chỗ lệch](../plan-1112/06-gap.md) F22, GAP-23). Giữ lại để tra cứu; KHÔNG dùng để trình bày. Luật và kịch bản hiện hành tới 15/12/2026: [docs/plan-1112/](../plan-1112/README.md). Thiết kế dài hạn: [bộ thiết kế](../README.md).

Thời lượng gợi ý: 10–12 phút. Chuẩn bị: `pnpm demo:reset` rồi `pnpm demo`, chờ dòng `DFund demo is ready`, mở `http://127.0.0.1:5173`. Mở sẵn một tab thứ hai để dùng ở bước 7.

## Mở đầu (1 phút): vì sao cần blockchain

“Năm người bạn lập quỹ đi chơi. Ai giữ tiền? Với tài khoản chung ở ngân hàng, người đứng tên có toàn quyền, cả nhóm chỉ có thể tin. Chúng em đặt **luật chi tiêu vào smart contract**: tiền nằm trong contract, không nằm trong tài khoản của ai, và chỉ ra khỏi quỹ khi đủ phiếu.”

Nhấn mạnh hai câu: *máy chủ của chúng em không giữ khóa nào và không thể chuyển tiền quỹ*; *ai cũng tự kiểm tra được mà không cần tin chúng em* (sẽ chứng minh ở bước 7).

## Kịch bản

1. **Tạo quỹ (2 phút).** Vai trò An: tạo quỹ, tạo hai liên kết mời, dùng nút **Mở với vai trò Bình** và **Chi** để nhận lời mời, quay lại An, xem hộp xác nhận hiện địa chỉ đầy đủ từng thành viên, ký triển khai.
2. **Góp tiền (1 phút).** Mỗi người nhận 100 tUSD thử nghiệm và góp. Chỉ vào khung tiến trình bốn bước (kiểm tra, ký, chờ xác nhận, hoàn tất) và hash giao dịch.
3. **Chi tiêu bằng phiếu (2 phút).** An đề xuất chi 40 tUSD cho Chi. Chỉ ra An không tự có phiếu. Bình đồng ý (chưa đủ), Chi đồng ý (đủ 2/3). Người *đã đồng ý* mới thực thi được; thử bằng người chưa bỏ phiếu để thấy bị chặn. Xem số dư người nhận.
4. **Nhánh không thành công (1 phút).** Tạo đề xuất thứ hai, hai người từ chối: **Bị bác** ngay khi không thể đủ phiếu. Hoặc dùng nút **⏩ Tua tới sau hạn bỏ phiếu** để thấy **Hết hạn**.
5. **Quản trị on-chain (2 phút).** Đề xuất **Thêm thành viên** cho một địa chỉ mới, bỏ phiếu, thực thi. Chỉ ra: thành viên đổi bằng chính cơ chế bỏ phiếu, và các đề xuất khác đang mở chuyển sang **Bị thay thế** vì phiếu cũ được bỏ theo luật cũ.
6. **Quyền rút phần (1 phút).** Ở tab **Thành viên**, khung **Rời quỹ** cho biết người rời nhận bao nhiêu. Bấm rời: không cần ai đồng ý, tiền về ví ngay. Nhấn mạnh: đa số cũng không thể loại ai đó rồi giữ tiền của họ.
7. **Không cần tin máy chủ (2 phút).** Ở tab thứ hai mở `http://127.0.0.1:5173/audit/<địa chỉ quỹ>`: không đăng nhập, chỉ hỏi nút blockchain, dựng lại toàn bộ lịch sử từ sự kiện và báo ✔ cho từng kiểm tra. Nói rằng nếu ai đó sửa cơ sở dữ liệu của chúng em thì trang này vẫn đúng. Có thể chạy `pnpm verify:fund <địa chỉ>` trong terminal để cùng kết quả.

## Kết (30 giây)

Nêu giới hạn trước khi bị hỏi: đa số thông đồng vẫn chi được quỹ ngay khi đủ phiếu; thiểu số chỉ rút kịp nếu `leave()` được xác nhận trước khoản chi. Demo chạy trên mạng cục bộ với token không có giá trị và chưa kiểm toán độc lập. Xem [THREAT_MODEL.md](THREAT_MODEL.md).

## Câu hỏi thường gặp

**Khác gì tài khoản chung hay Zalo ghi sổ?** Luật được máy thực thi chứ không dựa vào lòng tin: không ai, kể cả người tạo quỹ hay nhóm phát triển, chi được khi chưa đủ phiếu. Lịch sử không sửa được và ai cũng kiểm chứng độc lập.

**Khác gì ví đa chữ ký như Safe?** Cùng ý tưởng nền tảng. DFund thêm phần dành riêng cho nhóm bạn: thành viên và ngưỡng đổi bằng chính bỏ phiếu, quyền rút phần công bằng khi rời hoặc bị loại, đề xuất bị thay thế khi luật đổi, và trang kiểm chứng độc lập.

**Nếu đa số thông đồng thì sao?** Họ chi được quỹ ngay khi đủ phiếu. Thiểu số có quyền `leave()` không cần ai cho phép khi quỹ còn ít nhất hai người, nhưng phải thực hiện trước giao dịch chi; hiện chưa có thời gian chờ để bảo đảm họ kịp phản ứng.

**Nếu server bị hack hay bị sửa?** Server không giữ khóa nên không lấy được tiền. Nó chỉ có thể hiển thị sai; giao diện đọc số dư và trạng thái từ contract, và trang `/audit` tự phát hiện sai lệch.

**Nếu mất ví?** Mất quyền của địa chỉ đó. Nhóm có thể bỏ phiếu loại địa chỉ cũ và thêm địa chỉ mới, nhưng phần hoàn về ví cũ vẫn không lấy được nếu khóa đã mất. Trong quỹ 2 người, người còn ví có thể tự rời để lấy phần của mình.

**Tại sao TestUSD, không phải USDC?** Đồ án không xử lý tiền thật. Contract dùng bất kỳ ERC-20 chuẩn không phí, nên đổi sang stablecoin thật chỉ là đổi địa chỉ token khi triển khai factory.

**Có kiểm thử không?** 30 test đơn vị và fuzz, test bất biến ngẫu nhiên, Slither, test đầu cuối ba ví qua backend, test giao diện bằng trình duyệt thật. Xem [TESTING.md](TESTING.md).
