# 10 — Người dùng và tình huống sử dụng

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Các con số về quy mô là giả định, được kiểm chứng trong giai đoạn `beta` (§7) |
| Liên quan | [00 Tổng quan](../00-overview.md), [11 Tính năng](11-features.md), [12 Quy tắc nghiệp vụ](12-business-rules.md), [13 Luồng nghiệp vụ](13-business-flows.md) |

Tài liệu này mô tả **ai dùng DFund, để làm gì, trong hoàn cảnh nào**. Mọi quyết định về tính năng, luật mặc định và giao diện phải truy ngược được về một persona và một tình huống ở đây.

## 1. Bài toán từ phía người dùng

Ở Việt Nam, việc góp tiền chung diễn ra liên tục: quỹ lớp, quỹ chuyến đi, quỹ CLB, quỹ hiếu hỉ trong họ hàng, tiền điện nước phòng trọ, quyên góp từ thiện nhỏ. Cách làm phổ biến có chung một cấu trúc: **một người giữ tiền và quyết định chi**, những người còn lại tin vào người đó.

| Cách làm hiện tại | Ai giữ tiền | Ai quyết định chi | Mọi người kiểm tra thế nào | Khi một người muốn rút phần mình | Rủi ro chính |
|---|---|---|---|---|---|
| Thủ quỹ giữ tiền mặt hoặc nhận chuyển khoản vào tài khoản cá nhân | Thủ quỹ | Thủ quỹ (có thể hỏi nhóm qua chat) | Ảnh chụp sao kê, file Excel do thủ quỹ làm | Thủ quỹ quyết định | Nhầm lẫn, tiêu lẫn với tiền riêng, mất lòng tin; thủ quỹ chịu áp lực giải trình |
| Tài khoản ngân hàng đứng tên một người | Người đứng tên (và ngân hàng) | Người đứng tên | Người đứng tên chia sẻ sao kê | Người đứng tên quyết định | Như trên; ràng buộc pháp lý vào một người |
| Ví điện tử có tính năng quỹ nhóm | Nhà cung cấp ví | Thường là người tạo quỹ | Lịch sử trong ứng dụng | Theo luật của nhà cung cấp | Nhà cung cấp và người tạo có toàn quyền |
| Ứng dụng chia tiền (kiểu Splitwise) hoặc bảng tính | Không ai (chỉ ghi sổ) | Không có cơ chế | Sổ ghi do người dùng nhập | Không áp dụng | Không có tiền thật trong hệ thống; vẫn cần tin nhau để trả |
| Ví đa chữ ký (multisig) | Smart contract | M trên N chủ ví ký | Explorer | Không có cơ chế rút phần | Khó dùng với người không biết crypto |
| **DFund** | **Smart contract của quỹ** | **Đa số thành viên bỏ phiếu**, qua thời gian chờ | Lịch sử trên chuỗi, `/audit` không cần tin DFund | **Tự rút phần của mình bất cứ lúc nào** | Đa số thông đồng; phụ thuộc nhà cung cấp ví; xem [12](12-business-rules.md) §12 |

DFund không thay thế sự tin tưởng giữa bạn bè. Nó **bỏ đi nhu cầu phải tin một người giữ tiền**, và cho người không đồng ý một lối ra rõ ràng.

## 2. Phạm vi người dùng mà bộ thiết kế nhắm tới

| Thuộc tính | Giá trị |
|---|---|
| Quy mô nhóm | 2–20 người (giới hạn của contract); điển hình 3–15 |
| Quan hệ | Quen biết ngoài đời (bạn bè, lớp, CLB, gia đình) |
| Số tiền mỗi quỹ | Từ vài trăm nghìn tới vài chục triệu đồng quy đổi (trên testnet: tiền thử nghiệm) |
| Thời gian sống của quỹ | Vài ngày (chuyến đi) tới vài năm (quỹ lớp, CLB) |
| Thiết bị | Chủ yếu điện thoại Android/iOS, trình duyệt di động; một phần dùng máy tính |
| Hiểu biết crypto | Đa số chưa từng dùng; không có ví, không biết gas |
| Kênh giao tiếp của nhóm | Zalo, Messenger: lời mời DFund được chia sẻ qua đây |

**Không phải người dùng mục tiêu** (thiết kế không tối ưu cho họ, và không nhận yêu cầu tính năng vì họ):

| Nhóm | Lý do |
|---|---|
| Quỹ đầu tư nhóm cần phiếu theo tỷ lệ vốn | Mô hình một người một phiếu là có chủ đích (G-08) |
| DAO hàng trăm, hàng nghìn thành viên | Giới hạn 20 thành viên; không có ủy quyền phiếu |
| Doanh nghiệp cần phân quyền nhiều cấp, hóa đơn điện tử, kế toán chuẩn mực | Ngoài phạm vi sản phẩm |
| Người cần tiền pháp định (VND) vào ra trực tiếp | Cần đối tác có giấy phép và ý kiến pháp lý (tương lai) |

## 3. Persona

Mỗi persona có mã `PS-NN` để dẫn chiếu.

### PS-01. An, người khởi xướng

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Người đứng ra lập quỹ; thường trước đây là "thủ quỹ bất đắc dĩ" |
| Hồ sơ | 20–35 tuổi, sinh viên năm cuối hoặc người đi làm; lớp trưởng, trưởng nhóm, người hay tổ chức |
| Thiết bị | Điện thoại là chính; dùng máy tính khi lập quỹ hoặc làm báo cáo |
| Công nghệ | Thành thạo ứng dụng ngân hàng, ví điện tử; nghe nói về crypto nhưng chưa dùng |
| Mục tiêu | Lập quỹ trong vài phút; mời mọi người bằng một liên kết; không phải giữ tiền và giải trình; khép quỹ gọn gàng |
| Nỗi đau hiện tại | Phải nhắc từng người đóng tiền; phải chụp sao kê; bị nghi ngờ dù làm đúng; tiền quỹ lẫn vào tài khoản riêng |
| Cần thấy để tin DFund | Bản thân An cũng không tự rút được tiền; mọi người thấy cùng một con số; tạo quỹ không tốn phí |
| Điều khiến bỏ đi | Mời mọi người quá phức tạp; người khác phải cài ví; thuật ngữ khó giải thích |
| Câu nói tiêu biểu | "Mình chỉ muốn không ai phải giữ tiền của ai nữa." |
| Tình huống | UC-01, UC-02, UC-03 |

### PS-02. Bình, thành viên phổ thông

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Thành viên được mời, góp tiền và bỏ phiếu |
| Hồ sơ | 18–50 tuổi, mọi ngành nghề |
| Thiết bị | Điện thoại, thường mở liên kết từ Zalo |
| Công nghệ | Dùng ứng dụng phổ biến; chưa từng dùng crypto |
| Mục tiêu | Tham gia nhanh; góp đúng số tiền; hiểu mình đang đồng ý cái gì; biết tiền đã đi đâu |
| Nỗi đau hiện tại | Không biết thủ quỹ chi gì; ngại hỏi |
| Cần thấy để tin DFund | Đăng nhập bằng Google như mọi ứng dụng; số tiền và người nhận rõ ràng trước khi bấm; thông báo khi có việc cần làm |
| Điều khiến bỏ đi | Phải cài thêm ứng dụng ví; bị hỏi seed phrase; thấy chữ "gas", "hash"; sợ bấm nhầm mất tiền |
| Câu nói tiêu biểu | "Cái này mình đồng ý là đồng ý chi bao nhiêu, cho ai?" |
| Tình huống | Mọi UC |

### PS-03. Chi, thành viên cẩn trọng

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Thành viên muốn tự kiểm tra, sẵn sàng phản đối |
| Hồ sơ | Thường là người từng gặp chuyện quỹ chung không minh bạch |
| Công nghệ | Khá; sẵn lòng đọc chi tiết |
| Mục tiêu | Xem chứng từ; xem ai đồng ý gì; phản đối kịp thời; rút phần của mình nếu không đồng ý với hướng đi của nhóm |
| Nỗi đau hiện tại | Ý kiến thiểu số bị bỏ qua; không có cách lấy lại tiền đã góp |
| Cần thấy để tin DFund | Thời gian chờ trước khi chi; quyền rời quỹ không cần ai cho phép; con số "phần của bạn" chính xác; trang kiểm chứng độc lập |
| Điều khiến bỏ đi | Đa số chi tiền ngay mà không kịp phản ứng; số liệu chỉ do DFund cung cấp |
| Câu nói tiêu biểu | "Nếu tôi không đồng ý thì tôi lấy lại phần của tôi được không?" |
| Tình huống | UC-02, UC-03, UC-05 |

### PS-04. Dũng, thành viên mất ví

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Thành viên mất quyền truy cập ví (đổi điện thoại, mất tài khoản Google) |
| Mục tiêu | Lấy lại ghế và phần của mình |
| Cần thấy để tin DFund | Có quy trình khôi phục rõ ràng; người khác không thể lợi dụng khôi phục để chiếm phần của mình khi mình vẫn còn ví |
| Điều khiến bỏ đi | Bị kẹt vĩnh viễn; quy trình phụ thuộc "admin" |
| Tình huống | LN-10, mọi UC dài hạn |

### PS-05. Người nhận

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Người được quỹ trả tiền. Theo giả định của thiết kế, **phần lớn là thành viên đã ứng tiền trước** (hoàn tiền); số ít là người ngoài có ví |
| Mục tiêu | Nhận đúng số tiền; chủ động nhận khi tới hạn |
| Cần thấy | Trạng thái "sẵn sàng thực thi" và nút tự thực thi |

### PS-06. Người ủng hộ

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Phụ huynh, nhà tài trợ CLB, người quyên góp; không phải thành viên |
| Mục tiêu | Góp mà không cần tham gia quản trị; thấy tiền được dùng thế nào |
| Lo ngại | Thành viên rời quỹ mang theo tiền ủng hộ (thiết kế chặn điều này, BR-21) |
| Tình huống | UC-03, UC-05 |

### PS-07. Người kiểm chứng

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Giảng viên, kiểm toán viên, nhà báo, người hoài nghi |
| Mục tiêu | Kiểm tra độc lập rằng luật được tuân thủ mà không cần tài khoản và không cần tin máy chủ DFund |
| Cần thấy | Trang `/audit`, lệnh `verify:fund`, mã nguồn contract đã xác minh trên explorer |

### PS-08. Nhóm vận hành DFund

| Thuộc tính | Mô tả |
|---|---|
| Vai trò | Hai thành viên dự án vận hành hạ tầng |
| Mục tiêu | Vận hành ổn định; hỗ trợ người dùng; **không bao giờ có khả năng chạm vào tiền** |
| Ràng buộc | Mọi lệnh quản trị off-chain cần hai người, có nhật ký ([71](../operations/71-operations-and-monitoring.md) §7) |

## 4. Tình huống sử dụng

Mỗi tình huống theo cùng một mẫu. Tính năng ghi bằng mã `F-` của [11](11-features.md); quy tắc bằng mã `BR-` của [12](12-business-rules.md); luồng bằng mã `LN-` của [13](13-business-flows.md).

### UC-01. Quỹ chuyến đi của nhóm bạn

| Mục | Nội dung |
|---|---|
| Mục tiêu | Gom tiền cho một chuyến đi ngắn; hoàn tiền cho người ứng trước; chia phần còn lại khi kết thúc |
| Tác nhân | PS-01 (khởi xướng), PS-02 (thành viên), PS-05 (thành viên ứng tiền) |
| Quy mô điển hình | 4–8 người; 1–3 triệu đồng mỗi người; quỹ sống 1–4 tuần; 5–20 khoản chi |
| Điều kiện trước | Nhóm đã thống nhất đi; có nhóm chat |
| Kích hoạt | An tạo quỹ và gửi liên kết vào nhóm chat |
| Luật gợi ý | Mẫu **Cân bằng**, có thể rút thời gian chờ xuống 2–6 giờ để kịp chi trong chuyến đi; thời hạn bỏ phiếu 1 ngày |

**Luồng chính:**
1. An tạo bản nháp "Quỹ Đà Nẵng 2026", gửi liên kết mời (LN-02, F-B01, F-B03).
2. Các bạn đăng nhập bằng Google, nhận lời mời (LN-01, LN-03, F-A01, F-A04).
3. An xem lại tên và địa chỉ từng người rồi triển khai quỹ (LN-04, F-B05, F-B06, BR-85).
4. Mỗi người góp 2.000.000 (LN-05, F-D01).
5. Bình đặt khách sạn bằng tiền của mình, đề xuất hoàn 2.400.000 kèm ảnh hóa đơn (LN-06, LN-12, F-E01, F-I05).
6. Ba người đồng ý; sau thời gian chờ, Bình tự bấm thực thi và nhận tiền (F-G01, BR-54).
7. Lặp lại bước 5–6 cho các khoản khác; một khoản ăn uống chia cho 3 người đã trả (F-E02).
8. Kết thúc chuyến đi: đề xuất giải thể; mỗi người nhận phần còn lại (LN-11, F-B10).

**Luồng thay thế:** quỹ chưa đủ tiền lúc thực thi → góp thêm rồi thực thi lại (BR-25, F-G02). Một người không đi nữa trước chuyến đi → rời quỹ, nhận lại phần của mình (F-C04).
**Ngoại lệ:** đề xuất ghi sai số tiền → người đề xuất hủy và tạo lại (BR-37). Không đủ người bỏ phiếu trước hạn → hết hạn, nhắc nhở và tạo lại (F-J03).
**Kết quả:** mọi khoản chi có phiếu và chứng từ; số dư về 0 sau giải thể.
**Chỉ số thành công:** thời gian từ tạo quỹ tới lần góp đầu tiên < 30 phút; ≥ 80% khoản chi có chứng từ; không ai phải hỏi "tiền đi đâu".
**Giới hạn:** thời gian chờ làm khoản chi không tức thời; nhà hàng, khách sạn thường không nhận USDC, nên mô hình chủ đạo là **hoàn tiền cho người đã ứng**.

### UC-02. Quỹ lớp

| Mục | Nội dung |
|---|---|
| Mục tiêu | Thu quỹ theo kỳ; chi cho hoạt động lớp; công khai với cả lớp |
| Tác nhân | PS-01 (lớp trưởng), PS-02, PS-03 |
| Quy mô điển hình | 15–20 người (giới hạn 20 của contract); 100.000–500.000 mỗi người mỗi kỳ; quỹ sống 1–4 năm; 2–10 khoản chi mỗi tháng |
| Luật gợi ý | **Cân bằng**: chi ≤ 30% số dư cần đa số; chi lớn hơn và đổi luật cần 2/3; phủ quyết 1/3; thời gian chờ 24 giờ |

**Luồng chính:**
1. Lớp trưởng tạo quỹ, mời cả lớp (F-B01, F-B03).
2. Đầu kỳ: kêu gọi góp "200.000 trước ngày 15", ứng dụng nhắc và hiển thị ai đã góp (F-D04, F-D05).
3. Đề xuất chi in tài liệu, liên hoan, quà, kèm chứng từ (F-E01, F-I05).
4. Cuối tháng: xuất báo cáo CSV đăng lên nhóm lớp (F-K01, F-K02).
5. Một bạn chuyển trường: rời quỹ nhận phần vốn của mình (F-C04); bạn mới vào: đề xuất thêm thành viên (F-C02).

**Luồng thay thế:** một khoản chi lớn gây tranh cãi → 1/3 lớp phủ quyết trong thời gian chờ (F-F04).
**Ngoại lệ:** lớp lớn hơn 20 người → tách thành nhiều quỹ hoặc chờ factory có giới hạn lớn hơn ([20](../architecture/20-system-architecture.md) §11).
**Kết quả:** sổ quỹ công khai, ai cũng đối chiếu được.
**Chỉ số thành công:** ≥ 90% thành viên góp đúng hạn sau nhắc; tỷ lệ đề xuất hết hạn vì thiếu phiếu < 10%.
**Giới hạn:** thành viên rời đi mang theo phần vốn của mình làm quỹ nhỏ lại; điều này được nói rõ khi tham gia.

### UC-03. Quỹ câu lạc bộ, đội nhóm

| Mục | Nội dung |
|---|---|
| Mục tiêu | Quản lý ngân sách CLB gồm hội phí và tài trợ |
| Tác nhân | PS-01, PS-02, PS-03, PS-06 (nhà tài trợ) |
| Quy mô điển hình | 8–20 người; số dư vài triệu tới vài chục triệu; quỹ sống nhiều năm |
| Luật gợi ý | **Nghiêm ngặt** cho số dư lớn: chi > 10% số dư cần tất cả; thời gian chờ 72 giờ; phủ quyết 1/3 |

**Luồng chính:**
1. Thành viên đóng hội phí (F-D01). Nhà tài trợ ủng hộ qua `donate` (LN-13, F-D06); tiền vào phần chung.
2. Chi thuê sân, mua dụng cụ qua đề xuất kèm báo giá (F-E01, F-I05).
3. Thành viên đổi điện thoại mất ví → thay ví (LN-10, F-C05).
4. Hằng tháng xuất báo cáo cho nhà tài trợ (F-K01).

**Ngoại lệ:** thành viên rời CLB không mang theo tiền tài trợ (BR-21).
**Chỉ số thành công:** nhà tài trợ xem được báo cáo và `/audit` mà không cần tài khoản.
**Giới hạn:** ban chủ nhiệm không có quyền gì đặc biệt trên chuỗi; nếu CLB muốn "trưởng ban duyệt chi" thì DFund không phù hợp với mô hình đó.

### UC-04. Quỹ gia đình, hiếu hỉ

| Mục | Nội dung |
|---|---|
| Mục tiêu | Anh chị em góp chăm sóc bố mẹ hoặc góp cho một sự kiện gia đình |
| Tác nhân | PS-01, PS-02 |
| Quy mô điển hình | 3–8 người; góp định kỳ hằng tháng; quỹ sống nhiều năm |
| Luật gợi ý | **Đơn giản**: ngưỡng đa số, thời gian chờ 1 giờ, không phủ quyết |

**Luồng chính:** góp định kỳ có nhắc (F-D05); đề xuất chi viện phí, thuốc men kèm hóa đơn; báo cáo hằng năm.
**Chỉ số thành công:** mọi người góp đều đặn mà không ai phải nhắc bằng tin nhắn riêng.
**Giới hạn:** người lớn tuổi ít dùng công nghệ cần một thành viên trẻ hướng dẫn.

### UC-05. Quỹ từ thiện nhỏ công khai

| Mục | Nội dung |
|---|---|
| Mục tiêu | Nhóm tình nguyện nhận ủng hộ cộng đồng và chi minh bạch cho một hoàn cảnh |
| Tác nhân | PS-01, PS-03, PS-06 (nhiều người ủng hộ), PS-07 |
| Quy mô điển hình | 3–7 thành viên quản lý; hàng chục tới hàng trăm người ủng hộ |
| Luật gợi ý | **Nghiêm ngặt**; chứng từ cho mọi khoản chi |

**Luồng chính:** công bố trang quỹ công khai (F-B11) → người ủng hộ `donate` (F-D06) → đề xuất chi kèm chứng từ (F-I05) → công khai `/audit` (F-I04).
**Giới hạn của phạm vi Lõi:** thành viên có góp vốn thì rời quỹ mang theo phần vốn của mình (không mang tiền ủng hộ). Một chế độ "quỹ không hoàn vốn" chuyên cho từ thiện cần factory phiên bản mới ([20](../architecture/20-system-architecture.md) §11). Quy định pháp luật về vận động quyên góp không thuộc phạm vi đánh giá của tài liệu này.

### UC-06. Chi phí chung phòng trọ

| Mục | Nội dung |
|---|---|
| Mục tiêu | 3–4 người ở chung trả tiền điện, nước, internet hằng tháng |
| Quy mô điển hình | 2–4 người; vài trăm nghìn mỗi người mỗi tháng |
| Luật gợi ý | **Đơn giản** |

**Luồng chính:** kêu gọi góp hằng tháng (F-D04); đề xuất chi lặp lại bằng "Tạo lại từ đề xuất cũ" (F-E09); một người chuyển đi thì rời quỹ.
**Giới hạn:** với 2 người, ngưỡng đa số tuyệt đối là 2/2 (cả hai phải đồng ý) (G-09).

## 5. Hành trình của Bình (người dùng phổ thông)

| Giai đoạn | Bình làm gì | Điểm chạm | Bình cảm thấy | Rủi ro bỏ cuộc | Thiết kế đáp ứng |
|---|---|---|---|---|---|
| Biết tới | Nhận liên kết trong nhóm Zalo | Trang xem lời mời (MH-10) | Tò mò, hơi nghi ngờ | Nghĩ là lừa đảo | Trang mời ghi rõ ai mời, quỹ gì, không yêu cầu tiền ngay; domain chính thức |
| Tham gia | Đăng nhập Google, đặt tên, ký liên kết ví | MH-02 | Ngại khi thấy "ký" | Thấy thuật ngữ crypto | Giải thích "chữ ký không tốn phí, không chuyển tiền"; không seed phrase |
| Góp tiền | Nhập số tiền, xác nhận | MH-12 | Lo bấm nhầm | Thiếu token, không hiểu "cấp quyền" | Một lô lệnh duy nhất; hộp xác nhận rõ số tiền; hướng dẫn lấy token |
| Bỏ phiếu | Mở thông báo, xem đề xuất, đồng ý | Email N-01, MH-15 | Muốn chắc chắn | Không hiểu mình đồng ý gì | Người nhận, số tiền, chứng từ, "phiếu không đổi được" |
| Theo dõi | Xem tiền đã đi đâu | MH-11, MH-17 | An tâm | Số liệu khó hiểu | "Phần của bạn" bằng tiền, lịch sử bằng lời |
| Phản đối (nếu có) | Phủ quyết hoặc rời quỹ | MH-15, MH-21 | Căng thẳng | Sợ mất tiền khi rời | Số tiền nhận được hiển thị trước khi xác nhận |
| Kết thúc | Nhận phần khi quỹ giải thể | MH-22 | Hài lòng | Quên nhận | Thông báo N-10 nhắc 3 lần |

## 6. Việc người dùng cần làm xong (jobs to be done)

| Khi… | …tôi muốn… | …để… | Tính năng |
|---|---|---|---|
| nhóm cần gom tiền cho một mục đích chung | tạo quỹ và mời mọi người trong 2 phút | không ai phải giữ tiền của người khác | F-B01, F-B03, F-B06 |
| tôi đã ứng tiền cho nhóm | đề xuất hoàn tiền kèm hóa đơn | được trả lại mà không phải đòi | F-E01, F-I05 |
| có đề xuất chi | hiểu ngay ai nhận, bao nhiêu, vì sao, ai đã đồng ý | quyết định nhanh và đúng | F-I02, F-E03 |
| tôi không đồng ý với một khoản chi đã được duyệt | phản đối hoặc rút phần của mình trước khi tiền đi | không bị mất tiền vì quyết định của người khác | F-F03, F-F04, F-C04 |
| tôi mất điện thoại | lấy lại ghế trong quỹ | không mất phần của mình | F-C05 |
| nhóm giải tán | chia phần còn lại công bằng | khép lại sổ sách gọn gàng | F-B10 |
| có người nghi ngờ | đưa họ một đường link kiểm chứng | không phải tranh cãi | F-I04 |

## 7. Giả định cần kiểm chứng ở giai đoạn `beta`

| Mã | Giả định | Cách đo | Ảnh hưởng nếu sai |
|---|---|---|---|
| GD-01 | Phần lớn khoản chi là hoàn tiền cho thành viên | Tỷ lệ `Payout` tới địa chỉ thành viên | Nếu sai: cần ưu tiên nạp/rút pháp định qua đối tác |
| GD-02 | Thời gian chờ 24 giờ là chấp nhận được với nhóm bạn | Phỏng vấn; tỷ lệ chỉnh mẫu chính sách | Đổi mẫu mặc định |
| GD-03 | Ngưỡng đa số tuyệt đối không quá chặt với nhóm 2 người | Số quỹ 2 người, phản hồi | Xem lại G-09 |
| GD-04 | Người dùng hiểu "phần của bạn" và "tiền ủng hộ chung" | Kiểm tra khả dụng: giải thích lại bằng lời của họ | Đổi từ ngữ ở [80](../ux/80-user-experience.md) §6.3 |
| GD-05 | Thông báo bắt buộc không gây phiền | Tỷ lệ hủy đăng ký email loại không bắt buộc, phản hồi | Gộp thông báo |
| GD-06 | Người dùng tự hoàn thành "tham gia → góp → bỏ phiếu" | ≥ 80% không cần trợ giúp | Sửa onboarding |
