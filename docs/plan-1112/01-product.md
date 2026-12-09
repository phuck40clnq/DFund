# 01 — Sản phẩm DFund tới 15/12

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 ([README](README.md) §5) |
| Đọc | 5–8 phút |
| Liên quan | [README](README.md) (quyết định, phạm vi), [02 Luật](02-rules.md) (mã `R-`), [03 Két](03-contract.md), [04 Ví](04-wallet-auth.md), [05 App](05-app.md) (màn hình, bộ màu, dữ liệu mẫu) |
| Nguồn trên `main` | `main:docs/product/11-features.md` (mã `F-`), `main:docs/product/12-business-rules.md` (mã `BR-`) |

Tài liệu này kể DFund bằng lời của người dùng. Luật chính xác nằm ở [02](02-rules.md). Ở đây chỉ trỏ mã.

Ba từ dùng xuyên suốt:
- **Két** = smart contract: một chương trình nằm trên blockchain, giữ tiền và tự chạy đúng luật đã viết. Không ai sửa được két sau khi tạo.
- **Chìa** = private key: chuỗi bí mật điều khiển một ví. Ai có chìa thì ký được giao dịch của ví đó.
- **Lễ tân** = máy chủ DFund: lưu tên, mô tả, lời mời, thông báo; gửi trang web cho trình duyệt. Lễ tân **không** mở được két.

Số tiền trong ví dụ là VNĐ cho dễ hình dung. Buổi demo dùng **tUSD**, một đồng tiền thử không có giá trị thật, trên chuỗi chạy trên máy.

---

## 1. DFund trong một câu

**Quỹ chung mà không ai, kể cả người lập quỹ hay DFund, rút được tiền một mình.**

Tiền nằm trong két, không nằm trong tài khoản của ai. Muốn chi phải có đủ phiếu, rồi chờ một khoảng thời gian bắt buộc. Trong lúc chờ, người không đồng ý có thể rời quỹ và mang phần mình đi.

Nói thật giới hạn: **một đa số đủ phiếu vẫn chi được tiền của quỹ**, kể cả cho chính họ (R-L1). DFund bảo đảm mọi người thấy trước và có thời gian phản ứng. DFund không bảo đảm đa số luôn tốt. Danh sách đầy đủ những gì DFund không bảo vệ: [02](02-rules.md) §9.

## 2. Khác gì quỹ nhóm trong ví điện tử

Quỹ nhóm trong ví điện tử (ví dụ MoMo): theo mô tả của nhóm, **chỉ chủ quỹ được rút** tiền. Thông tin này **chưa kiểm lại trên ứng dụng**.

| | Quỹ nhóm trong ví điện tử (theo mô tả, chưa kiểm lại) | DFund |
|---|---|---|
| Ai rút được | Chủ quỹ | Không ai một mình. Phải có đề xuất, đủ phiếu, qua thời gian chờ (R-36, R-40) |
| Người góp muốn lấy lại phần mình | Phải nhờ chủ quỹ | Tự rời quỹ, két trả ngay phần của mình (R-50) |
| Ai giữ tiền | Công ty ví | Két trên blockchain. DFund không có nút rút hộ (R-74) |
| Xem lịch sử | Trong ứng dụng | Trên chuỗi, ai cũng kiểm được (R-L5: vì vậy mọi thứ là công khai) |

## 3. Hai mẫu quỹ

Hai mẫu khác nhau ở **một câu hỏi** (D11, R-03): tiền bỏ vào **còn là của người bỏ**, hay **cho hẳn**?

| | Nhóm bạn | CLB |
|---|---|---|
| Tiền bỏ vào | **Góp**: vẫn là của người góp. Rời quỹ thì mang phần mình đi (R-20, R-24) | **Ủng hộ**: cho hẳn, không lấy lại (R-21) |
| Ai bỏ phiếu | Mọi thành viên, mỗi người 1 phiếu (R-10) | Ban duyệt, 2–20 người (R-04) |
| Nút chính | "Góp" | "Ủng hộ", cho cả người ngoài |
| Ví dụ | **Quỹ Đà Nẵng**: 5 người, mỗi người góp 2 triệu, tổng 10 triệu | **CLB Guitar**: 40 bạn ủng hộ, mỗi bạn 250 nghìn, tổng 10 triệu; ban 5 người duyệt chi |

Hai mẫu chỉ là **cài đặt sẵn** trên cùng một két `SharedFund` (R-02). Két có hai ngăn: ngăn vốn thành viên (tiền góp) và ngăn chung (tiền ủng hộ). Một quỹ có thể có cả hai loại tiền. Ví dụ, Quỹ Đà Nẵng nhận thêm 500 nghìn ủng hộ từ một người bạn không đi: 500 nghìn đó vào ngăn chung, không ai mang đi khi rời quỹ.

Tới 15/12 không chuyển đổi mẫu sau khi tạo, và không bầu ban. Ban duyệt tự thêm hoặc bớt người bằng đề xuất (R-11). Muốn đổi luật sau khi tạo quỹ (mức chính sách, thời gian chờ, phủ quyết) thì tạo đề xuất **đổi chính sách** (`SetPolicy`) để mọi người bỏ phiếu (O14). Không ai đổi luật một mình được.

## 4. Loại quỹ theo chủ đề

**ĐÃ CHỐT O13:** 8 loại như dưới đây.

**Loại quỹ là chủ đề**: mục đích của quỹ cộng với giao diện (tên, mô tả một câu, hình minh họa, bộ màu). Loại quỹ:
- **KHÔNG** đổi luật tiền. Luật vẫn chỉ do mẫu (Nhóm bạn hoặc CLB) quyết.
- **KHÔNG** đụng tới két. Loại quỹ lưu ở máy chủ, chọn khi tạo quỹ, không lên chuỗi. Vì vậy loại quỹ không đổi chỗ nối của két ([03](03-contract.md)) và không nằm trên đường găng của lịch.

Danh sách đề xuất, tối đa 8 loại. Mỗi loại gợi ý sẵn một mẫu:

| Loại quỹ | Mẫu gợi ý | Ví dụ |
|---|---|---|
| Nhóm bạn | Nhóm bạn | Quỹ ăn chơi cuối tuần của 6 người bạn |
| Du lịch | Nhóm bạn | Quỹ Đà Nẵng, 5 người × 2 triệu |
| Sinh hoạt chung | Nhóm bạn | Tiền điện nước phòng trọ 4 người |
| Cộng đồng/CLB | CLB | CLB Guitar, 40 bạn ủng hộ |
| Từ thiện | CLB | Quỹ áo ấm mùa đông |
| Môi trường (giao diện "garden") | CLB | Quỹ trồng cây ở một khu phố |
| Học tập/Học bổng | CLB | Quỹ học bổng của một lớp |
| Sáng kiến/Dự án | CLB | Quỹ làm một ứng dụng mã nguồn mở |

**Cách chọn khi tạo quỹ:**
1. Người tạo chọn **loại quỹ**.
2. App gợi ý **mẫu** theo bảng trên.
3. Người tạo vẫn trả lời câu hỏi chọn mẫu ở §3 và CÓ THỂ đổi mẫu gợi ý. Ví dụ: một quỹ "Du lịch" mà mọi người muốn góp cho hẳn thì chọn mẫu CLB.
4. Sau khi tạo, loại quỹ chỉ đổi giao diện. Mẫu thì không đổi được (R-02).

**Nói thật về nhãn.** Nhãn "Từ thiện" hay "Môi trường" là **do người tạo tự chọn**. DFund không xác minh tổ chức hay con người đứng sau quỹ (R-L2). Vì vậy:
- mọi quỹ mẫu CLB, bất kể loại nào, PHẢI có hộp xác nhận trước khi ủng hộ (R-72): "Ủng hộ là cho hẳn, không lấy lại được. DFund không xác minh người đứng sau quỹ.";
- giao diện KHÔNG ĐƯỢC hiện huy hiệu kiểu "đã xác minh" cho bất kỳ loại nào.

Bộ màu sáng và tối, hình minh họa, dữ liệu mẫu cho từng loại: [05](05-app.md).

---

## 5. Các luồng chính

Mỗi luồng ghi mã tính năng (K, A, M ở [README](README.md) §6) và mã luật. Thời gian chờ trong ví dụ là **2 phút**, giá trị dùng cho quỹ demo ([03](03-contract.md) §2.3). Quỹ thật ở mức "Đơn giản" chờ 1 giờ; thấp nhất két cho phép là 60 giây.

**Lưu ý:** hôm nay app chỉ tạo được quỹ CLB, tức quỹ không cho rời ([06](06-gap.md) F26). Vì vậy "rời quỹ mang phần mình đi" (K1) là **tính năng mới** với người dùng, không phải sửa lỗi họ đã gặp.

### 5.1 Đăng ký và có ví ngay (A1, A2)

1. Người dùng nhập tên đăng nhập (3–30 ký tự) và mật khẩu (8–128 ký tự) (R-60).
2. Trình duyệt tự tạo chìa và khóa chìa bằng mật khẩu, ngay trên máy người dùng (R-61).
3. Lễ tân chỉ cất **hộp chìa đã khóa**. Lễ tân không nhận mật khẩu, không nhận chìa (R-61, R-62).
4. Người dùng thấy ngay địa chỉ ví của mình, ví dụ `0x3f…a9`.
5. Lần sau đăng nhập, trình duyệt mở hộp và ra **đúng** địa chỉ đó.

Quên mật khẩu mà chưa xuất chìa thì mất ví; không có cách khôi phục ([04](04-wallet-auth.md) §12). Tài khoản tạo trước A2 vẫn dùng được, nhưng có nhãn "Máy chủ đã từng thấy chìa của tài khoản này" (R-66).

### 5.2 Tạo quỹ Nhóm bạn và góp tiền (K1)

1. Người lập quỹ tạo quỹ loại "Du lịch", mẫu Nhóm bạn, mời 4 bạn. Ngưỡng duyệt là 3 trên 5 (đa số tuyệt đối, R-05).
2. Két mới được tạo. Người lập quỹ không có quyền gì hơn 4 người còn lại (R-04).
3. Mỗi người bấm "Góp" 2 triệu. App xin quyền dùng **đúng 2 triệu**, không hơn (R-26).
4. Két ghi phần sở hữu của từng người (R-20). Trước lần góp đầu, app giải thích khoản chi trừ vào phần góp thế nào (R-27; câu chữ theo O15, [05](05-app.md) SC-04).
5. Màn hình quỹ hiện ai đã góp, ai chưa, đọc từ két (R-71).

### 5.3 Ủng hộ một quỹ CLB (K2)

1. Một bạn ngoài CLB Guitar mở trang quỹ, bấm "Ủng hộ" 250 nghìn.
2. Hộp xác nhận hiện: "Ủng hộ là cho hẳn, không lấy lại được. DFund không xác minh người đứng sau quỹ." Bạn đó đánh dấu đồng ý rồi mới ký được (R-72).
3. Tiền vào **ngăn chung** (R-21). Không ai trong ban duyệt mang được tiền này đi khi rời quỹ.

### 5.4 Đề xuất chi → bỏ phiếu → chờ → thực thi (K3, K4, K5)

Ví dụ: Quỹ Đà Nẵng có 10 triệu, đề xuất chi 3 triệu tiền khách sạn.

1. Một thành viên tạo đề xuất: người nhận, số tiền, mô tả (1–280 byte, công khai vĩnh viễn) (R-30, R-31).
2. Số phiếu cần được **chốt ngay lúc tạo**: 3 trên 5 (R-33). Người đề xuất không tự có phiếu; app gợi ý "Đồng ý luôn" (R-35).
3. Phiếu đồng ý thứ 3 tới: đề xuất **được duyệt ngay** và thời gian chờ 2 phút **tự bắt đầu** (R-36, R-40). Không ai phải bấm "xếp hàng".
4. Trong 2 phút chờ, ai không đồng ý có thể rời quỹ (§5.6) hoặc phủ quyết (§5.5).
5. Hết 2 phút: **bất kỳ ai** bấm "Thực thi" được, kể cả người nhận tiền (R-43, ĐÃ CHỐT O7). Không có bot tự thực thi: ai mở trang cũng thấy nút, và chuông báo "sẵn sàng thực thi" (N-04, R-80). Két chuyển 3 triệu cho khách sạn.
6. Không ai bấm thực thi trong **7 ngày** thì đề xuất hết hiệu lực (R-44).

Vì sao phải chờ: để không khoản chi nào ra khỏi két ngay lúc phiếu cuối tới. Người không đồng ý luôn có thời gian phản ứng.

### 5.5 Phủ quyết (K3)

1. Quỹ CLB Guitar bật phủ quyết: 2 người phủ quyết là đủ chặn.
2. Một khoản chi 4 triệu đã đủ phiếu và đang trong 2 phút chờ.
3. Hai thành viên bấm "Phủ quyết", kể cả người lúc nãy đã bầu đồng ý. Đề xuất bị chặn **vĩnh viễn** (R-42).
4. Phủ quyết chỉ có trong thời gian chờ. Hết chờ thì không phủ quyết được nữa.

### 5.6 Rời quỹ và mang phần mình đi (K1)

Ví dụ trừ theo tỷ lệ (D12, R-23): A góp 400 nghìn, B 400 nghìn, C 200 nghìn. Quỹ chi 900 nghìn.

1. Khoản chi trừ vào phần của từng người **theo tỷ lệ phần góp**: A còn 40, B còn 40, C còn 20 (nghìn).
2. C bấm "Rời quỹ". Hộp xác nhận đọc số tiền **thẳng từ két** (`previewExit`), không lấy từ lễ tân (R-65): "Bạn sẽ nhận 20 nghìn."
3. C ký. Két trả 20 nghìn cho C **ngay trong cùng giao dịch**. Không cần ai đồng ý (R-50).
4. Tiền ủng hộ trong ngăn chung ở lại quỹ (R-24).

Ví dụ trên không có tiền ủng hộ. Khi quỹ có tiền ủng hộ, khoản chi trừ tiền ủng hộ trước (**ĐÃ CHỐT O15**, R-23). Ví dụ A, B, C mỗi người góp 100 nghìn, D bao bữa ăn bằng cách ủng hộ 300 nghìn, bữa ăn 300 nghìn: không ai mất tiền góp ([02](02-rules.md) §10.6).

**Lưu ý quan trọng:** rời quỹ làm **mọi đề xuất chưa kết thúc** chuyển sang "Bị thay thế" (R-12, **ĐÃ CHỐT O8**). Ví dụ: khoản chi 3 triệu đang trong 2 phút chờ. Một người rời quỹ ở giây thứ 30, nên khoản chi bị thay thế. 4 người còn lại phải tạo lại đề xuất và bỏ phiếu lại (giờ cần 3 trên 4).

Đó cũng là câu trả lời cho câu hỏi "một người rời quỹ là chặn được khoản chi à?". Đúng, nhưng người đó phải **rời hẳn** quỹ, và nhóm còn lại vẫn tạo lại được (R-L4).

Không có "rút một phần mà vẫn ở lại" (D13, R-52). Muốn lấy tiền ra mà vẫn ở lại thì tạo một đề xuất chi cho chính mình.

### 5.7 Giải thể và nhận phần (K6)

**ĐÃ CHỐT O2**, phương án (a) ở [03](03-contract.md) §6:

1. Một thành viên tạo đề xuất "Giải thể", **ghi rõ một người nhận** tiền ngăn chung. Ví dụ: CLB Guitar giải thể, ghi người nhận là một quỹ từ thiện.
2. Đề xuất cần số phiếu như đổi luật, và cũng qua thời gian chờ (R-53).
3. Khi thực thi: toàn bộ ngăn chung chuyển cho người nhận đã ghi; quỹ đóng vĩnh viễn; mọi đề xuất khác bị thay thế (R-54).
4. Mỗi thành viên tự bấm "Nhận phần" để lấy lại phần vốn góp của mình. Không có hạn chót. Người nhận cuối cùng lấy hết số dư còn lại (R-54).

### 5.8 Yêu cầu chi và báo cáo của CLB (R-76)

1. Một người trong cộng đồng của CLB (không cần là người duyệt) gửi yêu cầu chi: "Mua 2 dây đàn, 300 nghìn", kèm chi tiết. Hôm nay lễ tân cho thành viên tổ chức hoặc cộng đồng của quỹ gửi yêu cầu (`apps/backend/src/helpers.ts:30–40`).
2. Ban duyệt xem yêu cầu, rồi biến nó thành một đề xuất chi. Két giữ dấu vân tay (mã băm) của yêu cầu, nên nội dung yêu cầu không sửa lén được sau khi bỏ phiếu.
3. Sau khi chi, ban đăng báo cáo kèm hóa đơn.

Luồng này đã chạy với quỹ CLB hôm nay. Tới 15/12, nó phải chạy được cả với két `SharedFund`.

### 5.9 Mục tiêu góp và nhắc góp (M1, M2)

1. Quỹ Đà Nẵng đặt mục tiêu 10 triệu, hạn 20/12 (R-70). Mục tiêu và hạn lưu ở lễ tân. Thanh tiến độ đọc **tổng tiền đã vào két** (góp + ủng hộ).
2. Màn hình quỹ hiện: "4/5 người đã góp". Danh sách đọc từ két (R-71).
3. Một thành viên bấm "Nhắc" bên cạnh người chưa góp. Người đó nhận một **thông báo trong app**. Không trừ tiền tự động, không gửi email. Mỗi người nhắc một người tối đa 1 lần mỗi 24 giờ trong một quỹ (R-71).
4. Không đạt mục tiêu thì không có hoàn tiền tự động (R-70).

### 5.10 Xuất chìa sang MetaMask (A4)

1. Người dùng vào màn tài khoản, bấm "Xuất chìa".
2. Cảnh báo: "Ai có chìa này thì điều khiển được ví của bạn." Người dùng đánh dấu "Tôi hiểu" và nhập lại mật khẩu (R-64).
3. Chìa hiện trên màn hình, không gửi đi đâu.
4. Người dùng nhập chìa vào MetaMask. Địa chỉ trong MetaMask PHẢI trùng địa chỉ trong DFund (D3). Các bước chi tiết: [04](04-wallet-auth.md) §6.

---

## 6. DFund không bảo vệ được gì

Nói thẳng khi demo. Danh sách đầy đủ ở [02](02-rules.md) §9.

1. **Đa số đủ phiếu luôn chi được tiền**, kể cả cho chính họ (R-L1). Thiểu số chỉ có thời gian chờ, quyền rời quỹ mang theo phần vốn góp, và phủ quyết nếu quỹ bật. Người ủng hộ thì không có lối ra.
2. **Nick ảo (O11).** DFund không biết các tài khoản có phải cùng một người hay không. Một người có thể lập quỹ CLB "Từ thiện" mà cả ban duyệt là nick của mình (R-L2). DFund chứng minh được **tiền đi đâu**, không chứng minh được **người đứng sau là người tốt**. Tới 15/12 có hộp xác nhận trước khi ủng hộ (R-72) và cảnh báo khi người nhận là người duyệt (R-73), chỉ là dấu hiệu.
3. **Lễ tân gửi trang web.** Lễ tân bị chiếm thì có thể sửa trang để lấy chìa khi người dùng gõ mật khẩu (R-L3). Mọi ví chạy trên web đều có giới hạn này.
4. **Mọi thứ trên chuỗi là công khai**: địa chỉ, số tiền, phiếu, mô tả (R-L5).
5. **Mật khẩu yếu thì dò được** nếu cơ sở dữ liệu bị lộ (R-L6).

DFund chưa được audit. Không dùng với tiền thật tới khi qua cổng kiểm tra trên `main` (`main:docs/operations/72-mainnet-gate.md`).

---

## 7. Ngoài phạm vi tới 15/12

Theo [README](README.md) §6. Mỗi mục một câu vì sao.

**Không làm** (và giải thích được):

| Mục | Vì sao |
|---|---|
| Két nâng cấp được | Có nút nâng cấp nghĩa là có người sửa được luật sau khi mọi người đã bỏ tiền vào |
| Token riêng của DFund | Quỹ chung không cần một đồng tiền mới; thêm token là thêm rủi ro và câu hỏi pháp lý |
| Đa chuỗi, oracle, account abstraction | Thuộc giai đoạn production, không cần để chứng minh ý tưởng |

**Tầng 2** (làm trong tuần, sau khi tầng 1 xong): đăng nhập bằng MetaMask (A3), dùng tài khoản DFund trong MetaMask (A5), tạo tài khoản chỉ bằng MetaMask (A6), két trên Base Sepolia (B1), mục tiêu góp (M1), danh sách ai đã góp và nút "Nhắc" (M2). Danh sách đủ và số giờ: [07](07-plan.md) §4.

**Tầng 3** (chỉ làm nếu dư giờ, giữa Mốc 4 và Mốc 5, theo thứ tự):

| Mục | Điều kiện trước khi code |
|---|---|
| (1) Email thật cho thông báo (M4) | Một ADR PROPOSED; người dùng tự tạo tài khoản dịch vụ gửi email; có cách quản lý đồng ý nhận thư |
| (2) Đăng nhập Google (A7) | Một ADR PROPOSED; người dùng tự tạo tài khoản dịch vụ; ADR trả lời các câu hỏi về ví ở [04](04-wallet-auth.md) §14 |

**Để sau 15/12:**

| Mục | Vì sao chưa làm |
|---|---|
| Người ủng hộ bầu ban hoặc phủ quyết khoản chi | Cần một kiểu phiếu thứ hai cho người không phải thành viên; đổi két |
| Quỹ có mục tiêu kèm hoàn tiền trên chuỗi | Cần luật hoàn tiền trong két; tới 15/12 mục tiêu chỉ lưu ở lễ tân (M1) |
| Rút một phần mà vẫn ở lại | Đổi cách tính phần sở hữu trong két; D13 đã chọn không làm |
| Chi cho nhiều người nhận một lúc (K7) | Đổi cách lưu đề xuất trong két |
| Rời quỹ chỉ hủy đề xuất mà người rời đã bỏ phiếu (O8) | Tiền đổi khi có người rời: 4 người góp 100, khoản chi 200 thì mỗi người gánh 50. D rời mang 100 đi; khoản 200 vẫn chạy thì 3 người còn lại mỗi người gánh khoảng 67. Phải đổi két, trên luồng gấp nhất |
| Đề xuất thay ví không bị thay thế bởi thay đổi khác (O8) | Thay ví chờ ít nhất 3 ngày (R-13). Trong 3 ngày đó, chỉ cần một người rời quỹ, hoặc một thay đổi thành viên hay luật khác được thực thi, là đề xuất thay ví bị thay thế (R-12) và phải làm lại từ đầu. Ở quỹ có nhiều thay đổi, người mất chìa có thể khó lấy lại ghế. Góp ý của người giữ code demo ngày 8/12. Phải đổi két |
| Xác minh tổ chức (KYC) | Cần quy trình và đối tác bên ngoài |
| Chạy cả app trên Base Sepolia, trả gas hộ | Cần khóa phát tiền thử, máy chủ công khai và dịch vụ trả gas. Tới 15/12 chỉ đưa két lên Base Sepolia và tạo một quỹ mẫu (B1, tầng 2) |
| Tiền thật, mainnet | Chỉ sau khi qua cổng `main:docs/operations/72-mainnet-gate.md` |

Mục đổi két chỉ làm được trước Mốc 2 (khóa ABI). Tuần này không kéo mục nào trong số đó vào ([07](07-plan.md) §4.4).