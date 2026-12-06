# DFund: thống nhất hướng đi

> Tài liệu chung để **Phúc và Long cùng đọc và cùng chốt** hướng đi. Người viết đứng giữa: mô tả ý của cả hai bên, đặt câu hỏi, đưa ra các hướng có thể chọn. Người viết **không quyết thay** hai bạn. Chưa có điều gì ở đây là đã chốt.

| | |
|---|---|
| Hạn | Thứ Sáu 11/12/2026: nộp bản demo, demo trực tiếp, trả lời câu hỏi của thầy |
| Ngày viết | Thứ Bảy 05/12/2026 |
| Thời gian đọc | Khoảng 15 phút |
| Ý của Phúc lấy từ | Bộ thiết kế trong `docs/` trên nhánh `main` |
| Ý của Long lấy từ | Tài liệu và code trên nhánh `demo` (bản ngày 01/12/2026, commit `34547f6`) |

**Ký hiệu.** **(đoán)**: người viết tự suy ra, Long chưa xác nhận. **(chưa kiểm)**: người viết chưa kiểm được trong code hoặc chưa tự chạy. **(ước lượng)**: số ngày ước chừng, chưa đo.

**Ba hình ảnh dùng xuyên suốt**

- **Két sắt = smart contract.** Smart contract là một chương trình nhỏ chạy trên blockchain. Blockchain là một cuốn sổ cái công khai do rất nhiều máy cùng giữ, nên không ai sửa lén được. Két có luật in trên cửa: ai cũng đọc được, và đã đặt xuống thì không ai sửa được.
- **Chìa = khóa ví.** Khóa ví là một dãy số bí mật. Ai cầm chìa thì "ký" được mọi việc thay chủ ví. Ký là cách chứng minh "chính chủ đồng ý đúng việc này".
- **Lễ tân = máy chủ.** Máy chủ của DFund lo đăng nhập, lời mời, danh sách, bình luận. Lễ tân giúp việc, nhưng không phải nơi giữ tiền.

**Ví dụ dùng suốt tài liệu: Quỹ Đà Nẵng.** An, Bình, Chi, Dũng, Em, mỗi người góp 2 triệu, tổng 10 triệu nằm trong két. Bản demo chỉ dùng tiền thử, không có giá trị thật; ở đây tính bằng triệu đồng cho dễ hình dung.

---

## 0. Mục tiêu chung

Đọc tài liệu của cả hai, người viết thấy phần giống nhau lớn hơn phần khác nhau. Cả hai bạn cùng muốn:

1. **Tiền nằm trong két, không nằm trong tài khoản của ai.** Mỗi quỹ là một smart contract riêng.
2. **Muốn chi phải đủ phiếu quá bán.** Người muốn chi tạo một **đề xuất**, tức một yêu cầu chi đặt vào két để mọi người bỏ phiếu. Quá bán là hơn một nửa: quỹ 5 người cần ít nhất 3 phiếu. Không ai chi một mình.
3. **Không có "chìa vạn năng".** Két không có quản trị viên, không có nút rút khẩn cấp, không ai sửa được luật của két. Tài liệu của cả hai đều viết: không một cá nhân hay máy chủ nào được tự ý rút tiền.
4. **Ai cũng tự kiểm lại được.** Trang kiểm chứng `/audit` đọc thẳng từ blockchain, không cần tin máy chủ DFund.
5. **Dễ dùng như app thường.** Người dùng không phải cài ví, không phải hiểu "gas". Gas là khoản phí nhỏ trả cho mạng mỗi khi gửi một lệnh lên blockchain.
6. **Chỉ dùng tiền thử, và nói thật giới hạn.** Không đụng tới tiền thật, không quảng cáo quá khả năng.
7. **Đi xa hơn môn học.** Phúc hướng tới một sản phẩm dùng được với người thật. Long hướng tới bản thử công khai với vài CLB, tổ chức.

Và mục tiêu gần nhất: **ngày 11/12 có bản demo chạy ổn, và cả hai trả lời vững câu hỏi của thầy.**

Hình: ba tầng mà cả hai bản đều có.

```
                 [ Trình duyệt ]  nơi người dùng bấm nút và ký
                   │                                  │
   đăng nhập, lời mời, danh sách          lệnh đã ký: góp, đề xuất, bỏ phiếu, chi
                   ▼                                  ▼
 [ Lễ tân = máy chủ + cơ sở dữ liệu ]      [ Két sắt = contract trên blockchain ]
                                                  TIỀN NẰM Ở ĐÂY
```

Hai bạn khác nhau chủ yếu ở ba chỗ: **quỹ dành cho ai**, **tiền góp vào là của ai**, và **chìa nằm ở đâu**. Các phần sau đi lần lượt qua từng chỗ.

---

## 1. Phúc muốn gì

Nguồn: bộ thiết kế trên `main`, gồm `docs/00-overview.md`, `docs/README.md`, `docs/product/11-features.md`, `docs/product/12-business-rules.md`, `docs/architecture/21-trust-and-boundaries.md`. Phần lớn các quyết định ở đó đang ở trạng thái "chờ hai bạn duyệt". Riêng nguyên tắc gốc và việc máy chủ không giữ chìa được ghi là đã quyết.

**Ý tưởng gốc, 7 dòng**

1. **Dành cho ai:** nhóm người quen biết từ 2 tới 20 người: bạn bè, lớp, CLB, gia đình. Ví dụ: Quỹ Đà Nẵng.
2. **Tiền góp vào là của ai:** vẫn là của người góp. Mỗi người có một "phần" theo số đã góp, giống chứng chỉ quỹ mở. Tiền người ngoài ủng hộ thì vào phần chung.
3. **Ai quyết định chi:** mọi thành viên, mỗi người một phiếu (góp nhiều không được thêm phiếu), cần quá bán. Khoản lớn cần nhiều phiếu hơn.
4. **Thời gian chờ bắt buộc:** đủ phiếu rồi vẫn phải chờ (mặc định 24 giờ) mới được chi. Thời gian chờ là khoảng bắt buộc giữa lúc đủ phiếu và lúc tiền rời két, để người không đồng ý kịp phản ứng.
5. **Ai được rời quỹ, lấy lại bao nhiêu:** mọi thành viên, bất cứ lúc nào, không cần ai đồng ý, và nhận ngay phần của mình. Quỹ Đà Nẵng chưa chi gì: Chi rời quỹ thì nhận 2 triệu. Nếu quỹ đã chi 5 triệu: Chi nhận 1 triệu, vì mỗi khoản chi trừ đều vào phần của mọi người theo tỷ lệ.
6. **Ai giữ chìa:** mỗi người tự giữ chìa của mình qua "ví nhúng" của Privy. Privy là một công ty chuyên giữ ví hộ; ví được tạo khi bạn đăng nhập Google, không phải cài gì thêm. Máy chủ DFund không bao giờ tạo, cất hay nhìn thấy chìa.
7. **Nguyên tắc gốc:** máy chủ DFund không được có quyền tự ý với tiền. Nếu DFund biến mất ngày mai, tiền vẫn nằm trong két và thành viên vẫn tự thao tác được.

**Phần cốt lõi** (người viết tách ra theo 7 "bảo đảm" ở `docs/00-overview.md` §4)

- Không ai, kể cả DFund, chi được tiền khi thiếu phiếu.
- Người thiểu số luôn có thời gian chờ để phản ứng, và luôn có lối ra: rời quỹ, mang phần mình theo.
- Rời quỹ không lấy tiền của ai, và không ai lấy được phần của người khác.
- Mất chìa vẫn khôi phục được, nhưng không ai dùng việc khôi phục để chiếm ghế của người khác.
- Luật không đổi giữa chừng một cuộc bỏ phiếu.
- Máy chủ không cầm chìa.
- Mọi điều trên đều kiểm chứng được mà không cần tin DFund.

**Phần "có thì tốt"** (bộ thiết kế xếp nhiều mục dưới đây vào nhóm "Lõi" của sản phẩm hoàn chỉnh; người viết tách ra vì chúng không quyết định "tiền là của ai, ai giữ chìa")

- Đăng nhập bằng Google hoặc email; DFund trả gas hộ.
- Chạy trên Base Sepolia (một mạng blockchain thử nghiệm công khai), dùng USDC thử. USDC là một đồng tiền số giữ giá bằng 1 đô la.
- Chi cho nhiều người nhận một lúc; giải thể quỹ; nhận ủng hộ từ người ngoài.
- Gắn "vân tay" của hóa đơn lên két (vân tay giải thích ở phần 2); báo cáo, xuất file bảng tính (CSV).
- Thông báo qua email; mẫu quỹ theo mục đích; giám sát, vận hành, và một "cổng" phải qua trước khi dùng tiền thật.

**Cần nói thật:** bộ thiết kế này hiện **chỉ có trên giấy**. Code trên `main` vẫn là bản thử cũ (prototype), chưa được viết lại theo thiết kế.

Phúc bổ sung: …

---

## 2. Long muốn gì

Nguồn: tài liệu và code trên nhánh `demo` (`DFUND_V2_PROPOSAL.md`, `PRODUCT_SPEC.md`, `USER_GUIDE.md`, `CODEBASE.md`, `AUTONOMOUS_QUEUE.md`). Người viết cố hiểu theo hướng tốt nhất cho Long. Câu có **(đoán)** là người viết tự suy ra.

**Bài toán Long đang giải.** Ở CLB, tổ chức sinh viên, nhóm cộng đồng, quỹ thường do **một thủ quỹ** giữ trong tài khoản ngân hàng. Mọi người khó đối chiếu thu chi, và một người có toàn quyền chuyển tiền. Khẩu hiệu của Long: "Shared decisions. Clear spending." (Quyết định chung, chi tiêu rõ ràng.)

**Ý tưởng, theo cùng các câu hỏi như phần 1**

1. **Dành cho ai:** tổ chức và cộng đồng: CLB, nhóm học, nhóm dự án. Một tổ chức có thể có vài chục, vài trăm thành viên và nhiều quỹ theo mục đích.
2. **Tiền góp vào là của ai:** của quỹ. Góp là tài trợ cho mục đích chung, không rút lại được, và không cho quyền bỏ phiếu. Két cho phép bất kỳ ví nào góp, kể cả người ngoài.
3. **Ai quyết định chi:** một **hội đồng duyệt chi** (từ 2 tới 20 "người duyệt") có tên trong két, cần quá bán. Thành viên tổ chức đông hơn nhưng không có phiếu. Khoản lớn có thể cần nhiều phiếu hơn. Quỹ có thể bật thời gian chờ và phủ quyết, qua ba mẫu luật có sẵn: Simple, Balanced, Strict. Phủ quyết là: trong lúc chờ, đủ số người phản đối thì khoản chi bị chặn hẳn.
4. **Trước khi lên két:** thành viên viết **yêu cầu chi** (kế hoạch, số tiền, người nhận). Mọi người bình luận; người duyệt yêu cầu sửa, từ chối, hoặc đánh dấu sẵn sàng. Khi đưa lên két, "vân tay" của đúng bản đã duyệt được ghi kèm. Vân tay (hash SHA-256) là một dãy số ngắn tính ra từ nội dung; sửa một chữ là vân tay đổi hẳn. Sau khi chi, người xin tiền gửi **báo cáo kết quả**.
5. **Rời quỹ:** người duyệt có thể bị gỡ bằng phiếu, nhưng không ai mang tiền ra khỏi két khi rời. Tiền chỉ ra khỏi két qua khoản chi được duyệt.
6. **Ai giữ chìa:** người dùng đăng ký bằng tên đăng nhập và mật khẩu. Máy chủ tạo ví, khóa chìa bằng mật khẩu của người dùng rồi cất vào cơ sở dữ liệu. Khi đăng nhập, máy chủ mở khóa và gửi chìa về trình duyệt. Trình duyệt chỉ giữ chìa trong bộ nhớ của tab đang mở.
7. **Cách chạy demo:** blockchain chạy ngay trên một máy (Anvil), chia sẻ cho người khác qua một đường link. Người dùng nạp tiền thử bằng "thẻ giả lập".

**Ví dụ theo cách của Long: Quỹ CLB Guitar.** CLB có 60 thành viên. 5 bạn trong ban chủ nhiệm là người duyệt, cần 3 phiếu. 40 bạn mỗi bạn góp 250 nghìn, quỹ có 10 triệu. Bạn Hà xin 3 triệu mua dây đàn. Ban chủ nhiệm hỏi lại giá, Hà sửa yêu cầu, rồi một người duyệt đưa yêu cầu lên két. Đủ 3 phiếu thì két chuyển 3 triệu. Hà gửi báo cáo kèm hóa đơn. 55 thành viên còn lại xem được toàn bộ quá trình.

Các bước: Hà viết yêu cầu → bình luận, sửa → sẵn sàng → **lên két, kèm vân tay** → **3 phiếu** → **két chuyển 3 triệu** → báo cáo kết quả. Chữ đậm là bước diễn ra trên két; còn lại diễn ra ở lễ tân.

**Vì sao Long chọn như vậy**

- Cách làm này giống một "ví nhiều chữ ký" (nhiều người cùng giữ, đủ số người ký mới chi được) cộng thêm quy trình xin và duyệt tiền. Long ghi rõ đã tham khảo bốn sản phẩm: Safe, DAOhaus, Aragon, Gardens.
- Không cho rút: tài liệu của Long ghi bài học "không trao quyền rút theo tỷ lệ cho quỹ nhận tài trợ". (đoán) Với tiền tài trợ, cho người góp rút lại sẽ làm vỡ kế hoạch chi của tổ chức. Cách này cũng tránh được bài toán chia phần khi có người rời quỹ, vốn khó làm đúng.
- Tách người xem và người duyệt: (đoán) quỹ tổ chức có nhiều người góp, nhiều người hưởng, nhưng chỉ vài người chịu trách nhiệm ký. Két giới hạn 20 người duyệt, còn tổ chức thì không giới hạn.
- Tên đăng nhập và mật khẩu thay cho Google: tài liệu cũ của Long (29/09) từng chọn Google qua Privy; tài liệu mới ghi không đưa đăng nhập Google trở lại. (đoán) Để demo chạy trọn trên một máy, không phụ thuộc dịch vụ ngoài, và dễ tạo nhiều tài khoản thử.
- Thẻ giả lập, tổ chức, bạn bè, "việc cần làm": (đoán) để buổi demo giống một sản phẩm thật, kể trọn một câu chuyện từ lúc xin tiền tới lúc báo cáo.

**Long cũng ghi rõ giới hạn:** chưa phải bản phát hành công khai; token không có giá trị; báo cáo kết quả là tự khai, blockchain không chứng minh được việc ngoài đời.

Long bổ sung: …

---

## 3. Cái đang có

"Cái đang có" là bản demo trên nhánh `demo`. Nhánh này tách khỏi `main` ngày 01/10/2026, **trước khi** bộ thiết kế của Phúc được đưa lên `main` (11/10/2026). Vì vậy bản demo không được xây dựa trên bộ thiết kế đó. Hai bạn đã làm song song.

### 3.1 Bản demo làm tốt những gì

Người viết đã đọc code để kiểm từng ý dưới đây, trừ chỗ có ghi "(chưa kiểm)".

- **Luật trong két chặt chẽ:** bắt buộc quá bán; mỗi người một phiếu và không đổi phiếu; khi đổi người hay đổi luật, mọi đề xuất đang mở tự hết hiệu lực; khoản lớn cần nhiều phiếu hơn; có thời gian chờ và phủ quyết (tùy chọn); không có quản trị viên hay nút nâng cấp.
- **Thay ví khi mất chìa:** quỹ phải có từ 3 người duyệt; mọi người duyệt khác phải đồng ý; phải chờ ít nhất 3 ngày; chủ ví cũ một mình chặn được nếu thật ra chưa mất ví.
- **Vân tay của yêu cầu chi:** két lưu vân tay của bản đã duyệt. Trước khi ký, trình duyệt tự tính lại vân tay. Nếu máy chủ lén sửa nội dung, hai vân tay lệch nhau và trình duyệt từ chối ký.
- **Bỏ phiếu không tốn gas:** người dùng ký lá phiếu, máy chủ gửi hộ và trả gas. Máy chủ gửi hộ (relayer) không giả được phiếu và không đổi được "đồng ý" thành "phản đối", vì két tự kiểm chữ ký. Nó chỉ có thể không gửi.
- **Nạp tiền thử không bị in trùng:** mỗi mã thanh toán chỉ in tiền thử được một lần, két ghi lại điều đó. Chìa dùng để in tiền thử không rút được tiền trong két.
- **Trang `/audit` có 17 phép kiểm,** ví dụ: mỗi người một phiếu; tiền vào trừ tiền ra bằng số dư; khoản chi nào cũng đủ quá bán; mỗi đề xuất chỉ chi một lần.
- **Một câu chuyện trọn vẹn để demo:** tổ chức → bản nháp quỹ → mời người duyệt → đưa quỹ lên blockchain → nạp tiền thử → góp → yêu cầu chi → duyệt → bỏ phiếu → chi → báo cáo → kiểm chứng. (chưa kiểm: người viết chưa tự chạy demo)
- **Có kiểm thử:** test là đoạn code tự động kiểm tra code khác. Tài liệu của Long ghi 182 test chạy qua, trong đó 73 test cho két. (chưa kiểm: người viết chưa chạy lại)

### 3.2 Khác ý Phúc ở đâu

| Chủ đề | Ý Phúc (thiết kế trên `main`) | Bản demo (code trên `demo`) |
|---|---|---|
| Quỹ dành cho | Nhóm người quen 2–20 người, ai cũng bỏ phiếu | Tổ chức đông người; chỉ 2–20 người duyệt có phiếu |
| Tiền góp vào | Vẫn là của người góp, có "phần" | Là tài trợ, không rút lại được |
| Rời quỹ | Bất cứ lúc nào, mang phần mình theo | Không rời được. Mọi quỹ mới đều là loại "quỹ tổ chức" (trong code gọi là V2) |
| Thời gian chờ | Bắt buộc, tự bắt đầu khi đủ phiếu | Tùy chọn; quỹ mới mặc định **không có**. Khi có, một người đã bầu đồng ý phải bấm "Queue" để bắt đầu đếm |
| Chìa | Privy giữ hộ; máy chủ DFund không bao giờ thấy | Máy chủ tạo chìa, cất bản đã khóa, mở khóa và gửi chìa về mỗi lần đăng nhập |
| Đăng nhập | Google hoặc email | Tên đăng nhập và mật khẩu |
| Mạng | Base Sepolia (mạng thử công khai) | Anvil chạy trên một máy, chia sẻ qua link. Theo tài liệu của Long, chưa triển khai lên Base Sepolia |
| Tình trạng | Thiết kế chi tiết, chưa có code | Đã có code và test (người viết chưa tự chạy) |

Ghi chú: trong code vẫn còn loại két cũ (V1) có chức năng rời quỹ, nhưng đoạn lệnh đưa két lên blockchain (script triển khai) không dùng loại này. Cách tính phần khi rời của loại cũ chưa đúng trong một trường hợp. Ví dụ: A, B, C mỗi người góp 100; quỹ chi 270, còn 30, tức mỗi người thật ra còn 10. Sau đó A góp thêm 300, số dư thành 330. B rời quỹ: két cũ trả B 330 × 100 ÷ 600 = 55, trong khi phần thật của B là 10. Phần trả dư 45 lấy từ tiền của A. Bộ thiết kế của Phúc có cách tính khác ("đơn vị sở hữu") để B nhận đúng 10.

### 3.3 Ba chỗ khác hướng quan trọng nhất, và lý do sâu xa

**a) Người không đồng ý làm được gì?**

Quỹ Đà Nẵng, chưa chi gì. An, Bình, Dũng muốn chi 3 triệu cho một bữa tiệc. Chi và Em không muốn.

- Bản demo, cài đặt mặc định: 3 trên 5 phiếu là đủ, người bỏ phiếu thứ ba bấm chi ngay. Chi và Em không kịp làm gì, và không lấy lại được 2 triệu đã góp.
- Bản demo, nếu quỹ chọn mẫu "Balanced": phải chờ 24 giờ. Trong lúc chờ, Chi và Em (2 người) đủ để phủ quyết.
- Ý Phúc: chờ 24 giờ là bắt buộc. Chi và Em có thể phủ quyết (nếu quỹ bật), hoặc rời quỹ, mỗi người mang về 2 triệu. Khi có người rời, khoản chi đang chờ hết hiệu lực và ba bạn còn lại phải đề xuất lại.

Lý do sâu xa: hai bạn hình dung **hai loại quỹ khác nhau**. Quỹ nhóm bạn giống tiền hùn: tiền vẫn là của mình, nên phải có lối ra. Quỹ tổ chức giống quỹ CLB nhận tài trợ: tiền đã cho thì thuộc về mục đích chung, nên cái cần là người duyệt có trách nhiệm, không phải lối ra. Bộ thiết kế của Phúc cũng đã ghi "quỹ không hoàn vốn cho từ thiện" là một hướng mở rộng về sau. Hai ý này không loại trừ nhau.

**b) Lễ tân có cầm chìa không?**

Hình dung bạn gửi chìa ở quầy lễ tân. Chìa nằm trong một hộp khóa số, mật khẩu của bạn là mã mở hộp. Mỗi lần bạn tới lấy chìa, bạn đọc mã cho lễ tân; lễ tân mở hộp và đưa chìa cho bạn. Đúng lúc đó, lễ tân **có thể đánh thêm một chiếc chìa**. Bản demo đang làm như vậy.

```
Ý Phúc:    Privy giữ chìa → dùng để ký → Trình duyệt      (Lễ tân DFund: không thấy chìa)
Bản demo:  Người dùng → mật khẩu → Lễ tân mở hộp → chìa → Trình duyệt
```

Hệ quả với Quỹ Đà Nẵng (cần 3 phiếu, cài đặt mặc định không chờ): trong một tuần, An, Bình, Chi đều đăng nhập. Nếu người chạy máy chủ có ý xấu, hoặc kẻ gian chiếm được máy chủ, họ có thể chép lại 3 chìa, tự ký 3 phiếu và chuyển 10 triệu đi trong vài phút. Két không phân biệt được, vì chữ ký nào cũng đúng chính chủ.

Vì vậy, câu "quản trị máy chủ không rút được tiền" trong hướng dẫn sử dụng của bản demo **chỉ đúng một phần**: máy chủ không có nút rút tiền, nhưng có lúc cầm chìa của người dùng. Ngoài ra, nếu mất cơ sở dữ liệu thì mất chìa của mọi người: tiền vẫn nằm yên trong két, nhưng không ai ký được nữa. Người viết không tìm thấy chức năng xuất chìa trong giao diện của bản demo.

Ý của Phúc cũng phải tin một bên, là Privy. Nếu Privy bị chiếm thì nguy hiểm tương tự. Khác biệt là bên giữ chìa **tách khỏi** người vận hành DFund, nên người vận hành DFund không tự làm được việc trên.

Lý do sâu xa: (đoán) bản demo ưu tiên **chạy được độc lập, dễ demo**; thiết kế của Phúc ưu tiên **nguyên tắc "máy chủ không có quyền với tiền"**. Đây là đánh đổi giữa tiện lợi và mức bảo đảm.

**c) Thời gian chờ bắt buộc hay tùy chọn?**

Phúc coi thời gian chờ như **chuông báo**: nó cho người thiểu số kịp phủ quyết hoặc rời quỹ. Bản demo coi đó là tùy chọn và mặc định tắt; mẫu "Simple" ghi rõ "chi ngay khi đủ phiếu". (đoán) Với nhóm nhỏ tin nhau, chi nhanh là tiện; và khi đã không có quyền rời quỹ thì thời gian chờ chỉ còn tác dụng cho việc phủ quyết.

Một ghi chú nhỏ: khi chia sẻ demo qua link, trang `/audit` đọc blockchain thông qua chính máy chủ demo (máy chủ chỉ cho phép lệnh đọc). Như vậy kết quả kiểm chứng vẫn dựa vào việc máy chủ đưa dữ liệu đúng.

**Đã kiểm ở đâu** (nhánh `demo`, cho ai muốn mở ra xem):

- Két quỹ tổ chức không cho rút, ai cũng góp được: `contracts/src/CommunityTreasury.sol`.
- Quá bán, chờ, phủ quyết, thay ví, chỉ người đã bầu đồng ý mới bấm chi, cách tính phần của két cũ: `contracts/src/CommunityFund.sol`.
- Máy chủ tạo, cất và gửi chìa: `apps/backend/src/auth.ts`, `apps/backend/src/passwords.ts`.
- Quỹ mới mặc định không chờ: `apps/backend/src/drafts.ts`, `packages/shared/src/format.ts`.
- Script chỉ triển khai loại quỹ tổ chức: `apps/backend/scripts/deploy.ts`, `apps/backend/scripts/deploy-local.ts`.
- 17 phép kiểm: `packages/shared/src/audit.ts`. Trang `/audit` đọc qua máy chủ khi chia sẻ: `scripts/demo.mjs`.

---

## 4. Câu hỏi để đi tới sản phẩm thật

Mỗi câu có: vì sao quan trọng, các lựa chọn, và lựa chọn nào gần bản của ai. "Kết hợp" là lựa chọn người viết ghép từ ý của hai bên.

**Q1. Người dùng chính là ai?**
Vì sao quan trọng: mọi luật khác (ai bỏ phiếu, có được rời quỹ không) đều suy ra từ câu này.
- a) Nhóm người quen 2–20 người, ai cũng bỏ phiếu. → gần Phúc
- b) Tổ chức, CLB đông người, vài người duyệt. → gần Long
- c) Cả hai, mỗi nhóm một loại két. → kết hợp

**Q2. Tiền góp vào còn là của người góp không?**
Vì sao quan trọng: đây là câu "tiền là của ai". Nếu trả lời "còn", két phải tính đúng phần của từng người, phần khó và dễ sai nhất.
- a) Còn: mỗi người có phần, rời quỹ mang theo. → gần Phúc
- b) Không: góp là tài trợ. → gần Long
- c) Hai nút riêng: "Góp" (vẫn là của mình) và "Ủng hộ" (cho luôn). → gần Phúc: bộ thiết kế của Phúc đã có cả hai nút; bao được trường hợp của Long

**Q3. Người không đồng ý thì làm gì?**
Vì sao quan trọng: thầy rất dễ hỏi "đa số làm bậy thì thiểu số được bảo vệ thế nào".
- a) Thời gian chờ bắt buộc, cộng quyền rời quỹ mang phần mình theo (cộng phủ quyết nếu quỹ bật). → gần Phúc
- b) Phủ quyết và ngưỡng cao hơn cho khoản lớn, do mỗi quỹ tự bật. → gần Long (bản hiện tại)
- c) Như (b), nhưng thời gian chờ bắt buộc với mọi quỹ; lối ra tính sau. → kết hợp

**Q4. Ai giữ chìa khóa ví?**
Vì sao quan trọng: chìa là quyền. Ai gom được chìa của đa số thì chi được tiền.
- a) Một công ty ví chuyên biệt (Privy) giữ hộ; máy chủ DFund không bao giờ thấy chìa. → gần Phúc
- b) Máy chủ DFund tạo và cất chìa đã khóa bằng mật khẩu, mở khóa mỗi lần đăng nhập. → gần Long (bản hiện tại)
- c) Giữ cách đăng nhập bằng mật khẩu, nhưng chìa được tạo và khóa ngay trong trình duyệt; máy chủ chỉ cất cái hộp đã khóa và không bao giờ nhận mật khẩu thật. → kết hợp. Giới hạn còn lại: máy chủ vẫn là bên gửi mã trang web cho trình duyệt, nên nếu bị chiếm thì có thể sửa mã để lấy chìa. Đây là giới hạn chung của mọi ví chạy trên web.

**Q5. Máy chủ hỏng hoặc bị hack thì sao?**
Vì sao quan trọng: đây là phép thử "app có blockchain khác app thường ở đâu".
- a) Máy chủ hỏng: tiền vẫn ở két, người dùng vẫn tự thao tác được, vì chìa không phụ thuộc máy chủ. Máy chủ bị hack: chỉ hiển thị sai được, không chuyển được tiền. → gần Phúc (mục tiêu của thiết kế)
- b) Chấp nhận máy chủ là bên được tin trong phạm vi đồ án, và nói rõ giới hạn khi trình bày. → gần Long (bản hiện tại)
- c) Làm (b) cho buổi demo, và ghi (a) là việc bắt buộc trước khi có người dùng thật. → kết hợp

**Q6. Blockchain bảo đảm được điều gì mà app thường không làm được?**
Vì sao quan trọng: nếu câu trả lời là "không gì cả", thì một app thường có cơ sở dữ liệu cũng làm được DFund. Lựa chọn ở đây là: hai bạn đứng ra hứa bảo đảm nào.
- a) "Không ai, kể cả người làm app, chi được tiền khi thiếu phiếu." → cả hai cùng muốn; bản demo chỉ đạt được khi máy chủ không cầm chìa (xem Q4)
- b) "Ai cũng kiểm lại được lịch sử và nội dung đã duyệt." → cả hai đều có (`/audit`, vân tay)
- c) "Người thiểu số luôn có lối ra." → gần Phúc (chỉ có ở ý Phúc)

**Q7. Cần có gì để thầy thấy đây đúng là đồ án blockchain?**
Vì sao quan trọng: hạn là 11/12, và thầy chấm phần blockchain. Dù chọn gì, cả hai cần hiểu phần két đủ để tự giải thích.
- a) Demo trọn luồng trên két, mở `/audit`, giải thích được luật trong két. → cả hai bản đều làm được
- b) Thêm câu trả lời "máy chủ không rút được tiền, vì máy chủ không cầm chìa". → cần Q4 chọn (a) hoặc (c)
- c) Nhấn vào điểm riêng: quy trình duyệt có vân tay (gần Long), hoặc lối ra cho thiểu số (gần Phúc). → mỗi bên một điểm

**Q8. Sau 11/12, lấy gì làm gốc?**
Vì sao quan trọng: nếu không chốt, hai bạn sẽ lại làm hai hướng song song.
- a) Bộ thiết kế trên `main` làm chuẩn; ý hay của bản demo được đưa vào thiết kế. → gần Phúc
- b) Code demo làm gốc; viết lại tài liệu theo hướng quỹ tổ chức. → gần Long
- c) Thiết kế làm "luật nền" (máy chủ không cầm chìa, thời gian chờ, kiểm chứng); code demo làm "thân" (giao diện, tổ chức, yêu cầu chi); có hai loại quỹ. → kết hợp

---

## 5. Các hướng có thể

Mỗi hướng có hai mốc: **tới 11/12**, và **sau đó, hướng tới sản phẩm thật**. Từ nay tới hạn chỉ còn thứ Hai và thứ Ba để sửa code, vì từ thứ Tư 9/12 ngừng sửa code để tập demo. Bộ thiết kế chưa có code và không đủ thời gian viết lại, nên ở cả ba hướng, bản nộp ngày 11/12 đều là bản demo hiện có, có hoặc không sửa thêm. (ước lượng)

### Hướng A: đi tiếp theo bản demo (quỹ tổ chức)

**Tới 11/12**
- Làm: không sửa chức năng. Sửa câu chưa đúng về máy chủ trong hướng dẫn sử dụng. Khi demo, chọn mẫu "Balanced" để thầy thấy thời gian chờ và phủ quyết. Dồn thời gian cho việc hiểu két và tập trả lời.
- Được: ít rủi ro hỏng demo nhất; nhiều thời gian tập.
- Mất: với hai câu "máy chủ có rút được tiền không" và "thiểu số được bảo vệ thế nào", phải trả lời "hiện chưa, đây là hướng sửa".
- Rủi ro: thầy đánh giá phần blockchain yếu đúng ở chỗ máy chủ cầm chìa.

**Sau đó**
- Làm: chạy trên Base Sepolia; thử với vài CLB thật (Long đề xuất 3–5 tổ chức); sửa cách giữ chìa; viết lại bộ thiết kế theo hướng quỹ tổ chức.
- Được: dùng lại gần hết code đã có; bài toán "thủ quỹ CLB" dễ giải thích.
- Mất: phần lớn bộ thiết kế của Phúc (lối ra, phần của từng người) phải bỏ hoặc viết lại.
- Rủi ro: nếu không sửa cách giữ chìa, sản phẩm vẫn phải tin máy chủ, nên khó nói "không ai tự ý rút được tiền".

### Hướng B: giữ bản demo, sửa hai chỗ chạm tới bảo đảm, rồi ghép hai loại quỹ (kết hợp)

**Tới 11/12**
- Làm, theo thứ tự:
  1. Thời gian chờ bắt buộc: két từ chối thời gian chờ bằng 0; mẫu "Simple" đổi thành chờ ngắn (ví dụ 1 phút cho dễ demo); bỏ lựa chọn "0" trên giao diện. (ước lượng: nửa ngày)
  2. Lễ tân không cầm chìa: chìa được tạo và khóa trong trình duyệt; máy chủ chỉ cất cái hộp đã khóa. (ước lượng: 1 tới 1,5 ngày)
  - Luật dừng: hết thứ Ba mà phần nào chưa xong, hoặc test chưa qua hết, thì bỏ phần đó và trả code về như cũ.
- Được: trả lời hai câu hỏi trên tốt hơn; quỹ mới luôn có thời gian chờ.
- Mất: khoảng 2 ngày lẽ ra dùng để học và tập; Long cần đồng ý sửa code của Long.
- Rủi ro: sửa phần đăng nhập sát ngày demo có thể làm hỏng luồng chính; tài khoản và dữ liệu mẫu cũ có thể phải tạo lại (chưa kiểm); két đã tạo thì không đổi được, chỉ két mới theo luật mới.

**Sau đó**
- Làm: lấy các nguyên tắc của bộ thiết kế làm luật nền; thêm loại "quỹ nhóm" có rời quỹ và tính phần đúng, bên cạnh "quỹ tổ chức" của Long; dùng chung luồng yêu cầu chi, vân tay, tổ chức và giao diện của Long.
- Được: giữ được công sức của cả hai; phục vụ cả nhóm bạn lẫn CLB.
- Mất: hai loại két nghĩa là gấp đôi phần phải kiểm thử ở két.
- Rủi ro: phạm vi phình to; cần chốt loại nào làm trước.

### Hướng C: lấy bộ thiết kế của Phúc làm gốc

**Tới 11/12**
- Làm: nộp bản demo hiện có như một bản thử nghiệm, không sửa chức năng. Trình bày bộ thiết kế như đích đến, và nói rõ bản demo khác thiết kế ở đâu (dùng phần 3).
- Được: một câu chuyện nhất quán: "đây là thiết kế đích, đây là bản thử, đây là khoảng cách giữa hai bản".
- Mất: bản demo vẫn mang các điểm khác thiết kế; tốn thời gian chuẩn bị phần trình bày thiết kế.
- Rủi ro: thầy hỏi "vì sao demo không theo thiết kế"; bộ thiết kế chưa được Long đọc và góp ý.

**Sau đó**
- Làm: viết lại két theo đặc tả trên `main`; đăng nhập Google qua Privy, DFund trả gas hộ; chạy trên Base Sepolia; dùng bản demo làm tham khảo cho giao diện và các luồng.
- Được: sản phẩm khớp nguyên tắc gốc; các bảo đảm đã được viết sẵn và kiểm được.
- Mất: phần lớn code của bản demo; luồng tổ chức của Long chỉ quay lại như một phần mở rộng.
- Rủi ro: phạm vi rất lớn (thiết kế nhắm tới mức sản phẩm thật); phụ thuộc Privy và nhiều dịch vụ ngoài; cần nhiều tháng.

**Gợi ý của người viết** (chỉ là gợi ý, hai bạn quyết): trước 11/12, chọn mức sửa code vừa sức (A, hoặc B có luật dừng), vì điều quan trọng hơn là cả hai cùng hiểu két và nói thật giới hạn; sau 11/12, chốt Q1 và Q2 trước khi viết thêm code, vì mọi thứ khác phụ thuộc hai câu này.

---

## 6. Những chỗ cần cùng chốt

Hai bạn tự điền ba cột sau.

| Câu hỏi | Ý Phúc | Ý Long | Chốt |
|---|---|---|---|
| Q1. Người dùng chính là ai? | | | |
| Q2. Tiền góp vào còn là của người góp không? | | | |
| Q3. Người không đồng ý thì làm gì? | | | |
| Q4. Ai giữ chìa khóa ví? | | | |
| Q5. Máy chủ hỏng hoặc bị hack thì sao? | | | |
| Q6. Hai bạn hứa với người dùng bảo đảm nào? | | | |
| Q7. Cần gì để thầy thấy đây là đồ án blockchain? | | | |
| Q8. Sau 11/12, lấy gì làm gốc? | | | |
| Tới 11/12 đi hướng nào: A, B hay C? | | | |
| Tuần này ai làm phần nào? | | | |
| Ngày 11/12 ai trình bày phần nào, ai trả lời câu hỏi nào? | | | |

---

## 7. Các bước dự kiến

> **Chỉ áp dụng sau khi hai bạn chốt hướng.** Thứ Hai 7/12 và thứ Ba 8/12 còn được sửa code. Từ thứ Tư 9/12 ngừng sửa code để tập demo. Hai bạn tự chia việc.

Trước đó, cuối tuần 5–6/12: hai bạn đọc tài liệu này, điền bảng ở phần 6 và chốt hướng.

### Nếu chọn hướng A

| Ngày | Việc |
|---|---|
| Thứ Hai 7/12 | Cả hai tự chạy demo từ đầu tới cuối trên máy mình. Sửa câu chưa đúng về máy chủ trong hướng dẫn sử dụng. Chuẩn bị một quỹ mẫu dùng "Balanced". Đọc các bước chính của két: góp, tạo đề xuất, bỏ phiếu, chờ, phủ quyết, chi. |
| Thứ Ba 8/12 | Chạy lại toàn bộ test, ghi kết quả thật. Viết kịch bản demo 5–7 phút và phần "giới hạn và hướng phát triển". Học: chữ ký, máy chủ gửi hộ phiếu, vân tay, đổi luật giữa chừng. |
| Thứ Tư 9/12 | Ngừng sửa code. Tập demo 2 lần trên đúng máy và mạng sẽ dùng. Chuẩn bị dự phòng: video quay sẵn, ảnh chụp màn hình. |
| Thứ Năm 10/12 | Tập trả lời các câu Q4 tới Q7. Tập demo lần cuối. Kiểm lại link chia sẻ. |
| Thứ Sáu 11/12 | Nộp bản demo, demo trực tiếp, trả lời câu hỏi. |

### Nếu chọn hướng B

| Ngày | Việc |
|---|---|
| Thứ Hai 7/12 | Sửa 1 (thời gian chờ bắt buộc) kèm test. Bắt đầu sửa 2 (chìa tạo trong trình duyệt), phần máy chủ, kèm test. Người còn lại đọc két và viết kịch bản demo. |
| Thứ Ba 8/12 | Xong sửa 2, phần giao diện. Chạy toàn bộ test. Tạo lại dữ liệu demo nếu cần. Chạy demo từ đầu tới cuối. Cuối ngày áp luật dừng. |
| Thứ Tư 9/12 | Ngừng sửa code. Tập demo 2 lần. Viết phần "giới hạn và hướng phát triển", ghi rõ sửa nào xong, sửa nào bỏ. Chuẩn bị dự phòng: video, ảnh chụp. |
| Thứ Năm 10/12 | Tập trả lời các câu Q4 tới Q7. Tập demo lần cuối. Kiểm lại link chia sẻ. |
| Thứ Sáu 11/12 | Nộp bản demo, demo trực tiếp, trả lời câu hỏi. |

### Nếu chọn hướng C

| Ngày | Việc |
|---|---|
| Thứ Hai 7/12 | Cả hai tự chạy demo từ đầu tới cuối. Long đọc phần tóm tắt của bộ thiết kế (`docs/00-overview.md` và `docs/architecture/21-trust-and-boundaries.md` trên `main`). Phúc đọc các bước chính của két trong bản demo. |
| Thứ Ba 8/12 | Chạy lại toàn bộ test, ghi kết quả thật. Chuẩn bị phần trình bày: thiết kế đích, bản demo, khoảng cách giữa hai bản (dùng phần 3). Viết kịch bản demo. |
| Thứ Tư 9/12 | Ngừng sửa code. Tập demo và phần trình bày thiết kế. Chuẩn bị dự phòng: video, ảnh chụp. |
| Thứ Năm 10/12 | Tập trả lời câu hỏi, nhất là "vì sao demo khác thiết kế". Tập lần cuối. Kiểm lại link chia sẻ. |
| Thứ Sáu 11/12 | Nộp bản demo, demo trực tiếp, trả lời câu hỏi. |

---

Tài liệu này không thuộc bộ thiết kế chuẩn. Nó nằm trên nhánh `demo` để hai bạn cùng sửa. Bản xem đẹp: `index.html` cùng thư mục, nội dung giống hệt file này.
