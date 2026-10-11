# ADR-003: Mô hình quản trị (Phase 0)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Giả định tin cậy cơ bản: **DECIDED**. Các điểm G-01…G-26: PROPOSED, nhiều điểm **SUPERSEDED bởi ADR-011** (xem cột "Trạng thái hiện tại") |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [ADR-011](ADR-011-governance-and-accounting.md), [12](../product/12-business-rules.md), [31](../onchain/31-state-machines.md) |

## 1. Bối cảnh

Mô hình quản trị quyết định ai được chuyển tiền và trong điều kiện nào. Mọi luật ở đây do contract thực thi, và vì contract không nâng cấp được, một luật đã triển khai cho một quỹ không bao giờ đổi được với quỹ đó. Vì vậy mỗi câu hỏi được phân tích tường minh thay vì để mã tự quyết.

Phase 0 thiết kế cho một MVP 15 tuần với thành viên cố định. Bộ thiết kế hiện tại hướng tới production, nên nhiều điểm được mở rộng hoặc thay thế ở [ADR-011](ADR-011-governance-and-accounting.md). Tài liệu này giữ nguyên lập luận gốc để làm lịch sử và để hiểu vì sao thiết kế hiện tại khác.

## 2. Giả định tin cậy cơ bản (DECIDED, còn hiệu lực)

> **Một đa số đủ phiếu kiểm soát quỹ.** DFund bảo vệ quỹ trước người ngoài, trước một thiểu số thành viên, trước backend và CSDL của DFund. DFund **không** bảo vệ quỹ trước một đa số thông đồng, vốn có thể duyệt chuyển toàn bộ tiền cho chính họ.

Giả định này phải được nói rõ ở giao diện (màn hình tạo quỹ, tham gia quỹ) và trong báo cáo. Trong thiết kế hiện tại, thiểu số có thêm thời gian chờ bắt buộc và quyền rời quỹ mang theo phần vốn (ADR-011), nhưng giả định không đổi.

## 3. Các điểm quyết định

Cột "Trạng thái hiện tại": **Giữ** = vẫn PROPOSED như Phase 0; **Thay thế** = SUPERSEDED bởi điểm ghi kèm của ADR-011; **Đã giải quyết** = câu hỏi mở của Phase 0 đã có khuyến nghị ở ADR-011.

| G | Câu hỏi | Lựa chọn Phase 0 | Lý do chính | Trạng thái hiện tại |
|---|---|---|---|---|
| G-01 | Ai được tạo quỹ? | Bất kỳ ai, qua factory không cần phép | Allowlist hay tạo qua backend đều tạo quyền đặc biệt (INV-06); quỹ rác chỉ tốn gas của người tạo | Giữ |
| G-02 | Thành viên ban đầu là ai? | Người tạo truyền toàn bộ danh sách vào constructor, lấy từ lời mời đã nhận | Một giao dịch, không có cửa sổ đặc quyền; người tạo xem tên + địa chỉ trước khi ký | Giữ; thêm yêu cầu người tạo là thành viên: Thay thế bởi ADR-011#16 (G-42) |
| G-03 | Lời mời thế nào? | Liên kết bí mật off-chain, có hạn, giới hạn lượt, thu hồi được | Phù hợp cách nhóm bạn phối hợp; đưa lên chuỗi không thêm an toàn | Giữ |
| G-04 | Thành viên có được rời quỹ? | P0: không; P1: tự loại bằng đề xuất; hoàn tiền là câu hỏi mở | `leave()` đơn phương làm ngưỡng không hợp lệ, cần tự điều chỉnh | **Thay thế bởi ADR-011#18**: rời quỹ không cần phiếu, nhận phần rút, ngưỡng tự kéo về đa số |
| G-05 | Thành viên có bị loại? | P0: không; P1: bằng đề xuất | Đa số đã chi được mọi thứ, nên loại bằng đa số không thêm rủi ro | **Thay thế bởi ADR-011#18**: có trong thiết kế hiện tại, người bị loại nhận phần rút cùng giao dịch |
| G-06 | Thành viên đổi sau khi có đề xuất? | P1: chốt N và M theo từng đề xuất; đề xuất đổi thành viên kiểm tra phiên bản thành viên | Chặn vào/ra có chiến thuật (TH-17) | **Thay thế bởi ADR-011#11** (G-37): epoch làm mọi đề xuất mở bị thay thế |
| G-07 | Người tạo có quyền đặc biệt? | Không | Vai trò đặc biệt là điểm kiểm soát duy nhất | Giữ |
| G-08 | Trọng số phiếu? | Một thành viên một phiếu | Phiếu theo vốn cho phép mua quyền, giống quỹ đầu tư; token quản trị bị loại | Giữ |
| G-09 | Ngưỡng và quorum? | M trên N, `⌊N/2⌋+1 ≤ M ≤ N`; duyệt sớm khi đủ, bác sớm khi không thể đủ | Dễ giải thích, không làm tròn, kết quả xác định; ngưỡng thấp hơn đa số cho phép hai nhóm rời nhau cùng duyệt hai việc mâu thuẫn | Giữ; câu hỏi cho quỹ 2 người: Q-13 |
| G-10 | Người đề xuất tự có phiếu? | Không; giao diện mời "Đồng ý luôn" | Mỗi hàm một mục đích; nhật ký rõ ràng | Giữ; ghi rõ là giao dịch thứ hai (BR-41) |
| G-11 | Không bỏ phiếu thì sao? | Tính như không đồng ý | Hệ quả: có thể kẹt quỹ (TH-22) | Giữ; thiết kế hiện tại thêm lối ra: rời quỹ, thay ví, giải thể |
| G-12 | Số dư đổi trong lúc bỏ phiếu? | Không kiểm tra hay giữ trước lúc tạo; kiểm tra lúc thực thi | Tiền thường được góp sau khi có đề xuất | Giữ |
| G-13 | Nhiều đề xuất dùng chung số dư? | Cho phép; thực thi trước thì được trước | Giữ trước tiền cần sổ phức tạp, hết hạn không có giao dịch để giải phóng | Giữ |
| G-14 | Hết hạn thế nào? | Hạn bỏ phiếu; hạn thực thi = hạn bỏ phiếu + cửa sổ thực thi; suy ra từ thời gian | Chặn thực thi quyết định cũ | **Thay thế bởi ADR-011#2, #3**: thời gian chờ bắt buộc; hạn thực thi tính từ lúc hết thời gian chờ |
| G-15 | Ai được gọi `execute`? | Bất kỳ ai (câu hỏi mở nhỏ: hay chỉ thành viên) | Kết quả đã cố định; không phụ thuộc một người | Đã giải quyết: ADR-011#17, vẫn bất kỳ ai (Q-08) |
| G-16 | Thực thi thất bại? | Nguyên tử; đề xuất vẫn được duyệt, thử lại được tới hạn | Không lưu trạng thái "thất bại" | Giữ |
| G-17 | Người nhận là contract? | Cho phép; cấm địa chỉ 0, chính quỹ, contract tài sản; thành viên và người đề xuất được nhận | Hoàn tiền cho thành viên là tình huống chính | Giữ |
| G-18 | Đóng quỹ? | P0: không; P2: chia theo tỷ lệ đã góp, rút kiểu kéo | Không cần cho câu hỏi trung tâm | **Thay thế bởi ADR-011#7** (G-33): có giải thể, chia theo đơn vị sở hữu |
| G-19 | Ai đổi được luật? | Không ai (P0); P1 chỉ M đổi cùng đề xuất thành viên | Luật không đổi ngầm | **Thay thế bởi ADR-011#11**: đổi ngưỡng và chính sách bằng đề xuất, kèm epoch |
| G-20 | Phiếu đổi được không? | Không | Bất biến đơn giản; kết quả sớm không bị lật | Giữ |
| G-21 | Ai hủy được đề xuất? | Người đề xuất, chỉ khi đang bỏ phiếu | Hủy sau khi duyệt là phủ quyết một người | **Thay thế bởi ADR-011#19**: hủy được tới trước khi thực thi |
| G-22 | Sửa đề xuất? | Không bao giờ | Phiếu cho bản này không được tính cho bản khác | Giữ |
| G-23 | Số thành viên? | 1–20 | Giới hạn vòng lặp; hợp nhóm bạn | **Thay thế bởi ADR-011#20**: ban đầu 2–20, trong đời 1–20 |
| G-24 | Ai được góp? | Chỉ thành viên; tiền gửi thẳng là ủng hộ không ghi nhận (câu hỏi mở: cho phép ủng hộ có ghi nhận?) | Ghi nhận góp có ý nghĩa cho hoàn tiền | Đã giải quyết: ADR-011#8 (G-34), có `donate()` vào phần chung |
| G-25 | Spam đề xuất? | Không giới hạn on-chain | Đếm "đang mở" cần giao dịch khi hết hạn | Giữ |
| G-26 | Bỏ phiếu sau khi đã có kết quả? | Không; bỏ phiếu chỉ khi đang mở | Không có "phiếu không tính" | Giữ |

## 4. Hệ quả (Phase 0)

- Máy trạng thái nhỏ: sáu trạng thái. (thiết kế hiện tại có chín, [31](../onchain/31-state-machines.md).)
- Mọi luật kiểm thử được với thời gian giả lập.
- Giới hạn phải nói rõ: đa số kiểm soát; kẹt quỹ khi thành viên không hoạt động; không có hoàn tiền hay đóng quỹ trong P0.

## 5. Kiểm chứng

Ma trận chuyển trạng thái đầy đủ; phản hồi thử nghiệm về G-09 và G-10; hai thành viên cùng đi qua máy trạng thái trước khi đóng băng ABI. (Hiện tại: [60](../quality/60-testing.md) §3.)

## 6. Phương án cho tương lai (ghi ở Phase 0)

- Thời gian chờ giữa duyệt và thực thi, "ít giá trị nếu không có lối ra". → thiết kế hiện tại có cả hai (ADR-011#2, #18).
- Phiếu đổi được, phiếu theo trọng số, ủy quyền: ngoài phạm vi.
- Dùng Governor hay Safe thay quản trị tự viết: xem ADR-006.

## 7. Nhật ký thay đổi

- 2026-09-24: tạo (tiếng Anh, nội bộ).
- 2026-10-09: chuyển sang tiếng Việt, rút gọn lập luận vào bảng; đánh dấu các điểm bị ADR-011 thay thế. Các điểm "Giữ" không đổi nội dung.
