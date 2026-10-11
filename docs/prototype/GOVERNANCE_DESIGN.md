# DFund — thiết kế quản trị: quỹ "đồng ý" thế nào, và duyệt chi ra sao cho hợp lý

Tài liệu này trả lời hai câu hỏi thiết kế cốt lõi: **một quỹ nên đồng ý một quyết định như thế nào**, và **một khoản chi nên được duyệt như thế nào trước khi tiền rời quỹ**. Mỗi quy tắc bên dưới nêu rõ _vấn đề nó giải quyết_, _vì sao chọn như vậy_ và _cái giá phải trả_.

## Nguyên tắc nền

1. **Không có quản trị viên.** Mọi luật (thành viên, ngưỡng, chính sách duyệt chi) chỉ đổi bằng đề xuất được bỏ phiếu. Contract không có owner, không nâng cấp được.
2. **Đa số tuyệt đối.** Ngưỡng luôn lớn hơn một nửa số thành viên, nên hai nhóm rời nhau không thể cùng duyệt hai đề xuất mâu thuẫn.
3. **Không ai mất tiền của mình vì bị đa số chèn ép.** Người rời hoặc bị loại luôn nhận phần của mình trong cùng giao dịch.
4. **Luật không đổi giữa chừng một cuộc bỏ phiếu.** Mọi thay đổi luật tăng `epoch`; đề xuất cũ chuyển sang "Bị thay thế".
5. **Mọi thứ kiểm chứng được mà không tin máy chủ.** Mỗi luật mới đều có sự kiện trên chuỗi và một kiểm tra trong trang `/audit`.

## 1. Phiếu: một người một phiếu, ngưỡng M trên N

| Quyết định                                                             | Lý do                                                                                                       | Cái giá                                                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Một thành viên một phiếu, không đổi được sau khi bỏ                    | Quỹ nhóm bạn bè/lớp học không muốn người góp nhiều có quyền lớn hơn; phiếu cố định chặn mua chuộc phút chót | Người góp nhiều không có thêm tiếng nói. Quỹ đầu tư nhóm cần phiếu theo tỷ lệ góp, đây là hướng mở rộng (xem cuối tài liệu) |
| Đề xuất được duyệt ngay khi đủ phiếu, bị bác ngay khi không thể đủ nữa | Người dùng không phải chờ hết hạn mới biết kết quả                                                          | —                                                                                                                           |
| Có hạn bỏ phiếu (1 giờ – 30 ngày)                                      | Đề xuất bỏ quên không treo vĩnh viễn                                                                        | Thành viên vắng mặt có thể bị bỏ qua nếu đã đủ phiếu                                                                        |
| Chỉ người đã đồng ý mới được thực thi                                  | Người phản đối không bị buộc là người bấm chi                                                               | —                                                                                                                           |

## 2. Duyệt chi theo tầng (ngưỡng phụ thuộc số tiền)

**Vấn đề.** Cùng một ngưỡng cho khoản 5 tUSD tiền nước và khoản 90% quỹ là không hợp lý: khoản nhỏ không đáng làm phiền mọi người, khoản lớn cần đồng thuận rộng hơn.

**Quy tắc.** Khi bật, khoản chi lớn hơn `X%` số dư quỹ, và _mọi thay đổi luật quỹ_, cần `largeThreshold` phiếu thay vì `threshold`. Số phiếu yêu cầu được tính **tại thời điểm cần**: nếu các khoản chi khác làm số dư giảm, một đề xuất đang mở có thể chuyển sang tầng lớn. Việc này chỉ khiến luật chặt hơn, không bao giờ lỏng hơn một cách bất ngờ.

**Vì sao so với số dư mà không phải số tiền tuyệt đối.** Quỹ 100 tUSD và quỹ 10.000 tUSD cần cùng một cảm giác "khoản này lớn". Tỷ lệ tự co giãn.

**Giới hạn đã biết.** Nhiều khoản nhỏ liên tiếp vẫn có thể cộng lại thành lớn. Đó là lý do tồn tại thời gian chờ và phủ quyết (mục 3).

## 3. Thời gian chờ và phủ quyết

**Vấn đề.** Trước đây một đa số đủ phiếu có thể chi hết quỹ ngay lập tức; người thiểu số chỉ cứu được phần của mình nếu giao dịch `leave()` của họ chạy trước. Không có khoảng thời gian dành riêng cho họ phản ứng.

**Quy tắc.** Khi quỹ đặt `timelock`:

1. Đề xuất đủ phiếu → một người đã đồng ý bấm **xếp hàng** (`queue`).
2. Kết quả bỏ phiếu được **chốt** tại thời điểm này. Đề xuất chỉ có thể thực thi sau `timelock` giây.
3. Trong lúc chờ, thành viên có ba lựa chọn: **rời quỹ** và nhận phần của mình (đề xuất sẽ thành "Bị thay thế"), **phủ quyết** nếu quỹ bật `vetoThreshold` (đủ số phiếu phủ quyết thì đề xuất bị chặn vĩnh viễn), hoặc chấp nhận.
4. **Người đề xuất có thể hủy** đề xuất của mình bất cứ lúc nào trước khi thực thi.

**Vì sao chốt kết quả khi xếp hàng.** Nếu số phiếu tính lại mỗi lần, một thay đổi số dư giữa lúc chờ có thể đẩy đề xuất đã chờ xong quay lại trạng thái đang bỏ phiếu. Chốt giúp người dùng biết chắc: sau khi xếp hàng, chỉ ba thứ chặn được đề xuất (phủ quyết, hủy, đổi luật quỹ), không có tác động vô tình.

**Vì sao phủ quyết cho cả người đã đồng ý.** Thông tin mới xuất hiện sau khi bỏ phiếu (địa chỉ nhận sai, báo giá khác) là lý do chính đáng để đổi ý. Phiếu bỏ phiếu thì không đổi được để giữ tính chung cuộc; phủ quyết là kênh đổi ý duy nhất, và cần đủ ngưỡng nên một người không thể phá quỹ.

**Cái giá.** Chi chậm hơn. Quỹ chọn mức chờ phù hợp (1 phút để thử nghiệm đến 14 ngày), hoặc không chờ.

## 4. Ba mẫu chính sách dựng sẵn

| Mẫu                    | Khoản lớn                      | Thời gian chờ | Phủ quyết        | Hợp với                  |
| ---------------------- | ------------------------------ | ------------- | ---------------- | ------------------------ |
| Đơn giản               | không phân tầng                | không         | không            | Nhóm bạn thân, khoản nhỏ |
| Cân bằng (khuyến nghị) | trên 30% số dư cần ⌈2/3⌉ phiếu | 24 giờ        | ⌈1/3⌉ thành viên | Quỹ chuyến đi, quỹ lớp   |
| Nghiêm ngặt            | trên 10% số dư cần tất cả      | 3 ngày        | ⌈1/3⌉ thành viên | Quỹ có số dư lớn         |

Chính sách được chọn lúc tạo quỹ và đổi sau đó bằng đề xuất "Đổi chính sách duyệt chi" (tự thuộc tầng lớn nếu quỹ đã bật phân tầng).

## 5. Khôi phục ví thành viên

**Vấn đề.** Mất khóa ví nghĩa là mất phần góp của người đó, và nếu ngưỡng cần mọi người, quỹ kẹt luôn.

**Quy tắc.** Đề xuất "Thay ví thành viên" chuyển ghế và số tiền đã góp từ ví cũ sang ví mới. Số dư quỹ không đổi. Để một đa số không thể dùng nó như cách _lấy phần của người khác_:

- cần **mọi thành viên còn lại** đồng ý (`N − 1` phiếu, chủ ví cũ có thể vắng mặt), và quỹ phải có ít nhất 3 thành viên để không một người nào thay được người kia một mình;
- **luôn chờ ít nhất 3 ngày** (hoặc thời gian chờ của quỹ nếu dài hơn);
- **chủ ví cũ phủ quyết một mình** là chặn được, bất kể quỹ có bật phủ quyết hay không; họ cũng có thể `leave()` để rút phần của mình.

Nghĩa là: nếu bạn còn giữ khóa và theo dõi quỹ, không ai lấy được phần của bạn bằng cách này. Nếu bạn đã mất khóa thật, nhóm khôi phục được sau 3 ngày. Hộp **Việc cần làm** báo ngay cho chủ ví khi ví của họ bị đề xuất thay. Rủi ro còn lại là một thành viên _vắng mặt thật lâu nhưng vẫn giữ khóa_ cùng lúc mọi người còn lại thông đồng; đó là giả định tin cậy của quỹ nhóm nhỏ, ghi trong [mô hình đe dọa](THREAT_MODEL.md).

## 6. Bỏ phiếu không tốn gas

**Vấn đề.** Người dùng ví nhúng (đăng nhập Google) không có ETH để trả gas; phải đi xin ở faucet mới bỏ phiếu được là rào cản thật sự.

**Cách làm.** Thành viên ký phiếu bằng chữ ký chuẩn EIP-712 (không tốn gas). Máy chủ chuyển chữ ký lên contract bằng một ví "relayer" và trả gas. Hàm `voteBySig` kiểm tra chữ ký, thành viên và đề xuất đang mở; chữ ký gắn với đề xuất, lựa chọn và chính contract quỹ đó nên không dùng lại được; mỗi thành viên chỉ một phiếu nên cũng không phát lại được. Relayer không giữ quyền gì: nó chỉ gửi những phiếu mà chủ ví đã ký. Nếu relayer ngừng hoạt động, thành viên vẫn bỏ phiếu thẳng bằng ví của mình.

Relayer chỉ có sẵn trong demo cục bộ hoặc khi đặt `RELAYER_PRIVATE_KEY` (cần ETH thử nghiệm miễn phí cho ví này), giới hạn số lượt theo người dùng, và chỉ trả gas cho phiếu hợp lệ (mô phỏng trước khi gửi).

## 7. Chứng từ neo bằng mã băm

Hóa đơn, báo giá, biên lai lưu ở máy chủ (≤ 2 MB mỗi tệp, ≤ 20 MB mỗi quỹ), nhưng **mã SHA-256 được ghi lên chuỗi** qua `attachEvidence`. Khi tải về, trình duyệt tự băm lại tệp và so với mã trên chuỗi. Nhờ vậy máy chủ không thể âm thầm tráo một hóa đơn sau khi mọi người đã bỏ phiếu: tệp tráo sẽ báo "KHÔNG khớp". Chứng từ chỉ thành viên xem được; tệp luôn được trả về dạng tải xuống, không hiển thị trong trang để tránh tấn công qua nội dung tệp.

## 8. Báo cáo, xuất CSV, hộp "Việc cần làm"

Các tính năng hoàn toàn đọc dữ liệu: tab **Báo cáo** (tổng góp/chi, đóng góp từng người, số dư theo thời gian, xuất CSV để nộp quyết toán), và **Việc cần làm** trên trang chủ (đề xuất đang chờ phiếu của bạn, chờ xếp hàng, hết thời gian chờ, có thể phủ quyết, ví đang bị đề xuất thay), đọc trực tiếp từ contract.

## Mỗi luật đều kiểm chứng được

Trang `/audit` và `pnpm verify:fund` dựng lại lịch sử từ sự kiện và kiểm tra thêm: khoản chờ phải được xếp hàng đủ phiếu và chỉ thực thi sau thời gian chờ (so với đồng hồ khối), không thực thi khi đã đủ phiếu phủ quyết hoặc đã bị hủy, thay ví phải đủ phiếu của mọi người còn lại + qua hàng chờ + không bị chủ ví phủ quyết, chứng từ chỉ từ thành viên cho đề xuất có thật, chính sách hiện tại khớp sự kiện `PolicyChanged` gần nhất.

## Chưa làm (hướng mở rộng)

- **Phiếu theo tỷ lệ đóng góp** (quỹ đầu tư nhóm) và **quorum** tách khỏi tỷ lệ đồng ý.
- **Chi theo đợt** (một khoản chia nhiều lần giải ngân, mỗi lần duyệt riêng).
- **Thông báo ngoài ứng dụng** (Telegram, email): hộp "Việc cần làm" hiện chỉ có trong ứng dụng.
- **Ủy quyền phiếu** khi vắng mặt.
