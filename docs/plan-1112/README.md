# DFund tới 15/12: trang đầu

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 (người giữ thiết kế). Người giữ code demo xem lại khi đọc PR #3 |
| Nhánh | `docs/plan-1112`, tách từ `origin/demo` tại commit `0b37be7` |
| Đọc trang này | Khoảng 10 phút. Toàn bộ thư mục: 30–45 phút |
| Phạm vi | Code từ Mốc 1 tới Mốc 5 (**Chủ Nhật 13/12/2026, 18:00**, tag `demo-1512-rc`; sửa ngày 12/12 bởi người điều phối, trước là thứ Hai 14/12, 21:00). Demo **thứ Ba 15/12/2026**. Tên thư mục và tên nhánh giữ `plan-1112` |

Bộ tài liệu này là **kế hoạch và chỗ nối** để một người điều phối nhiều session AI code song song tới 15/12 mà không giẫm chân nhau (O10). Nó không thay thế bộ thiết kế dài hạn trên `main` (`main:docs/`, 00–80, ADR-001…012). Mỗi chỗ khác nhau giữa code, kế hoạch tới 15/12 và thiết kế trên `main` đều nằm trong [06 Bảng chỗ lệch](06-gap.md).

**Cách gọi người.** Repo này công khai, nên bộ tài liệu gọi theo vai, không ghi tên riêng:
- **người giữ thiết kế**: thành viên viết bộ thiết kế trên `main`. Sau 15/12 có thể làm tiếp một mình (D9);
- **người giữ code demo**: thành viên viết code trên nhánh `demo`;
- các vai khi làm việc (ví dụ "người giữ két") được giao ở [07 Kế hoạch](07-plan.md).

---

## 1. Tóm tắt một trang

**DFund trong một câu:** quỹ chung mà không ai, kể cả người lập quỹ hay DFund, rút được tiền một mình.

**Tới 15/12, DFund có hai mẫu quỹ trên cùng một két (D4, D11).** Hai mẫu khác nhau ở một câu hỏi: tiền bỏ vào **còn là của người bỏ**, hay **cho hẳn**?

| | Nhóm bạn | CLB |
|---|---|---|
| Tiền bỏ vào | **Góp**: vẫn là của người góp. Rời quỹ thì mang phần mình đi | **Ủng hộ**: cho hẳn, không lấy lại |
| Ai bỏ phiếu | Mọi thành viên, mỗi người 1 phiếu | Ban duyệt (2–20 người) |
| Ví dụ | Quỹ Đà Nẵng: 5 người, mỗi người góp 2 triệu | CLB Guitar: 40 bạn ủng hộ, mỗi bạn 250 nghìn; ban 5 người duyệt chi |

Hai mẫu chỉ là **cài đặt sẵn** trên cùng một két mới tên `SharedFund`. Ngoài mẫu, mỗi quỹ có một **loại quỹ** theo chủ đề (Du lịch, Từ thiện, Môi trường…). Loại quỹ chỉ đổi mục đích và giao diện, không đổi luật tiền (O13). Két có **hai ngăn**: ngăn vốn thành viên (tiền góp) và ngăn chung (tiền ủng hộ). Một quỹ có thể có cả hai loại tiền.

**Thay đổi chính so với code `demo` hôm nay:**

1. **Két mới `SharedFund` và xưởng `SharedFundFactory`, đặt cạnh két cũ.** Mã két cũ (`CommunityFund.sol`, `CommunityTreasury.sol`, `TreasuryFactory.sol`) giữ nguyên từng dòng. Két mới có:
   - rời quỹ với phần rút tính đúng bằng đơn vị sở hữu (K1);
   - ngăn ủng hộ (K2);
   - thời gian chờ bắt buộc, tự bắt đầu khi đủ phiếu (K3);
   - ai cũng thực thi được (K4) và hạn thực thi (K5);
   - giải thể (K6).

   Chi tiết ở [03 Thiết kế két](03-contract.md).
2. **Ví tạo và mở khóa ngay trong trình duyệt (A2).** Máy chủ chỉ cất "hộp chìa" đã khóa; máy chủ không còn nhận mật khẩu hay chìa. Chi tiết ở [04 Ví và đăng nhập](04-wallet-auth.md).
3. **Luồng CLB hiện có giữ nguyên làm phao (D5).** Xem [§4 Chế độ phao](#4-chế-độ-phao).

**Vì sao làm két mới thay vì sửa két cũ (O3, ĐÃ CHỐT).** Két cũ `CommunityTreasury` và xưởng `TreasuryFactory` giữ nguyên, không sửa một dòng, để làm phao (D5). Két mới `SharedFund` đặt cạnh. Mỗi lần làm mới bàn demo (O5), script khởi động triển khai cả ba contract trong cùng một lượt: tUSD, `TreasuryFactory`, `SharedFundFactory` ([05](05-app.md) §2.2). Sửa thẳng két cũ chỉ tốn thêm khoảng 0,5–1 ngày công, nhưng làm mất cái phao chạy song song. Lý lẽ đầy đủ ở [03 §1](03-contract.md#1-két-mới-hay-sửa-két-cũ-o3).

**Điều DFund tới 15/12 vẫn KHÔNG bảo vệ được** (nói thẳng khi demo):
- Một đa số đủ phiếu luôn chi được tiền của quỹ. Thiểu số chỉ có thời gian chờ, quyền rời quỹ mang phần mình đi, và phủ quyết nếu quỹ bật.
- DFund không biết các tài khoản có phải cùng một người hay không (O11).
- Máy chủ DFund là bên gửi mã trang web cho trình duyệt. Máy chủ bị chiếm thì có thể sửa trang để lấy chìa (O9).

---

## 2. Thứ tự đọc

| Thứ tự | File | Đọc để | Thời gian |
|---|---|---|---|
| 1 | README.md (trang này) | Biết phải chốt gì | 10 phút |
| 2 | [03 Thiết kế két](03-contract.md) | **Chỗ nối của két**: hàm, event, lỗi | 10–15 phút |
| 3 | [04 Ví và đăng nhập](04-wallet-auth.md) | **Chỗ nối của ví**: luồng, API | 5–10 phút |
| 4 | [07 Kế hoạch](07-plan.md) | Ai làm gì, ngày nào, phiếu giao việc | 5 phút |
| 5 | [02 Luật nghiệp vụ](02-rules.md) | Luật có mã `R-`, ví dụ số | 5–10 phút |
| 6 | [06 Bảng chỗ lệch](06-gap.md) | Chỗ khác với thiết kế trên `main` | 5 phút |
| 7 | [01 Sản phẩm](01-product.md), [05 App](05-app.md), [08 Demo](08-demo.md) | Luồng người dùng, màn hình, kịch bản | Tùy |

**Mở trang HTML minh họa:** `git fetch origin`, `git switch docs/plan-1112`, rồi mở `docs/plan-1112/index.html` bằng trình duyệt (bấm đúp vào file). Trang chạy không cần mạng. GitHub không hiển thị HTML trong PR. HTML chỉ minh họa lại nội dung Markdown; khi hai bên khác nhau thì Markdown đúng.

---

## 3. Các quyết định đã có (D1–D14)

| Mã | Quyết định | Trạng thái |
|---|---|---|
| D1 | Xây tiếp trên `origin/demo`, không viết lại từ đầu | Đã quyết |
| D2 | Đích 15/12 là **gần production**, chia ba tầng (§6). Đăng nhập bằng tên và mật khẩu (A2) là bắt buộc; MetaMask ở tầng 2; Google ở tầng 3. Chạy cả app trên Base Sepolia (bản công khai): **trước 15/12**, theo ADR-014 (hai thành viên duyệt ngày 13/12/2026, theo người điều phối báo; file ADR nằm trong PR #24), nếu xong trước Mốc 5; trục trặc thì không chặn video, vì video quay trên máy local. Trả gas hộ, tiền thật, mainnet: sau 15/12 | Đã quyết (sửa 8/12; sửa 12/12 bởi người điều phối: thêm bản công khai; 13/12: ADR-014 được duyệt) |
| D3 | Tính năng nào liên quan blockchain thì phải đủ. Ví dụ: đăng nhập xong là có ngay một ví thật, xuất chìa sang MetaMask ra đúng địa chỉ đó | Đã quyết |
| D4 | Một nền két, hai mẫu quỹ: Nhóm bạn và CLB | Đã quyết |
| D5 | Giữ luồng CLB hiện có làm phao, không sửa đè lên nó ([§4](#4-chế-độ-phao)) | Đã quyết |
| D6 | Bộ tài liệu này không chứa code. Người viết code: theo O10 (một người điều phối nhiều session AI song song) | Đã quyết |
| D7 | Tài liệu trước, code sau. Code từ Mốc 1 tới Mốc 5 (Chủ Nhật 13/12, 18:00; sửa ngày 12/12 bởi người điều phối), chia thành 5 luồng nhỏ chạy song song ([07](07-plan.md)) | Đã quyết |
| D8 | Khóa code muộn nhất **Chủ Nhật 13/12, 18:00** (sửa ngày 12/12 bởi người điều phối; trước là thứ Hai 14/12, 21:00), đặt tag `demo-1512-rc` ([07](07-plan.md) Mốc 5). Két khóa sớm hơn, ở Mốc 2 (khi két qua mọi test ở [03](03-contract.md) §11.1–§11.4) | Đã quyết |
| D9 | Sau 15/12 có thể chỉ còn người giữ thiết kế làm tiếp. Tài liệu phải đủ rõ để làm tiếp mà không phải thiết kế lại | Đã quyết |
| D10 | Merge `demo` vào `main` **một lần, ngay sau Mốc 5** (khóa code), trước khi đưa web lên mạng và quay video, bằng merge commit (không squash: giữ từng commit và tác giả, lần gộp sau không xung đột lại), kèm [06 Bảng chỗ lệch](06-gap.md). Bản đưa lên mạng và bản quay video lấy từ `main`; tag `demo-1512-rc` đặt lên commit merge trên `main`. ADR gộp hai bộ luật làm sau 15/12 ([06](06-gap.md) §4) | Đã quyết (người điều phối, 12/12/2026) |
| D11 | Chọn mẫu quỹ theo câu hỏi "tiền bỏ vào còn là của người bỏ, hay cho hẳn?". Hai mẫu là cài đặt sẵn trên cùng một két hai ngăn. Tới 15/12: không chuyển đổi mẫu, không bầu ban; ban tự thêm hoặc bớt người bằng bỏ phiếu. Ủng hộ là cho hẳn; tiền góp vẫn là của người góp, và khoản chi tiêu tiền ủng hộ trước (O15) | Đã quyết |
| D12 | Khoản chi trừ vào phần của từng người **theo tỷ lệ sở hữu**, không chia đều. Ví dụ: A góp 400, B 400, C 200; quỹ chi 900 thì còn A 40, B 40, C 20. Chia đều thì C âm 100, mà két không đòi nợ được. Mẫu Nhóm bạn gợi ý góp bằng nhau. Khi quỹ có tiền ủng hộ, khoản chi trừ ngăn chung trước; ngăn vốn chỉ gánh phần vượt (O15) | Đã quyết |
| D13 | "Rút tiền" gồm hai việc: (a) chi chung từ quỹ, là một đề xuất chi, phải đủ phiếu và qua thời gian chờ; (b) rời quỹ và lấy lại phần của mình (K1). **Không** làm "rút một phần mà vẫn ở lại" tới 15/12 | Đã quyết |
| D14 | Phát triển song song, hướng production. **Không đặt hạn cho từng giai đoạn**: Mốc 1–4 là sự kiện có điều kiện, không có giờ; chỉ Mốc 5 (khóa code trước demo, để tạo dữ liệu demo) có giờ. Nhánh `demo` lúc nào cũng chạy được kịch bản [08](08-demo.md). Session không tự cắt việc; chỉ người điều phối quyết ([07](07-plan.md) §1, §2.1) | Đã quyết |

---

## 4. Chế độ phao

**Phao** là con đường dự phòng để buổi demo vẫn chạy khi phần mới (két `SharedFund` hoặc ví A2) trục trặc. Phao có hai lớp:

1. **Quỹ CLB cũ đã có trên chuỗi luôn dùng được, không cần bật gì.** Sáu quỹ mẫu và các quỹ CLB khác trong ảnh chụp Anvil chạy mã `CommunityTreasury` cũ. Máy chủ và giao diện PHẢI tiếp tục đọc, góp, bỏ phiếu, thực thi trên các quỹ này như hôm nay. Vì vậy máy chủ nhận **hai xưởng**: xưởng mới `SharedFundFactory` và xưởng cũ `TreasuryFactory`.
2. **Tạo quỹ mới theo kiểu cũ chỉ khi bật chế độ phao.** Mặc định, mọi quỹ mới của **cả hai mẫu** tạo bằng `SharedFundFactory` (D11). Khi bật chế độ phao, màn hình tạo quỹ dùng lại xưởng cũ và luồng CLB cũ, đúng như code hôm nay.
   - Cách bật: một biến cấu hình máy chủ. Tên biến, giá trị và cách `/config` trả địa chỉ xưởng: [05 App](05-app.md).
   - Khi nào bật: quyết ở Mốc 5, khóa code Chủ Nhật 13/12, 18:00 (D8, [07](07-plan.md) §1). Nếu kịch bản demo trên `SharedFund` không chạy trọn **hai lần liên tiếp** không lỗi thì bật phao và tập demo bằng luồng CLB cũ. Tiêu chí chi tiết: [07 Kế hoạch](07-plan.md).
   - Trong lúc demo: nếu một bước trên `SharedFund` hỏng, chuyển sang một quỹ CLB cũ đã chuẩn bị sẵn (lớp 1), không cần khởi động lại.

---

## 5. Các điểm đã chốt

Người giữ thiết kế chốt O1–O16 ngày 8/12/2026. Người giữ code demo xem lại khi đọc PR #3; muốn đổi điểm nào thì nêu ngay trong PR. Lý lẽ đầy đủ nằm ở file ghi trong cột cuối.

| Mã | Câu hỏi | ĐÃ CHỐT | Chi tiết |
|---|---|---|---|
| O1 | Thành viên góp 0 đồng có được bỏ phiếu không? | **Có**: là thành viên thì có phiếu. Kèm theo, giao diện hiện ai chưa góp và có nút nhắc (M2). Mẫu CLB cần đúng điều này, vì ban duyệt thường không góp. Mặt trái phải nói thật: ở Nhóm bạn, người góp 0 vẫn bầu chi tiền của người khác. Ba phương án (a), (b), (c) với ưu nhược: R-10 | [02](02-rules.md) R-10 |
| O2 | Giải thể quỹ thì tiền trong ngăn chung (tiền ủng hộ) đi đâu? | **Phương án (a):** đề xuất giải thể **ghi rõ một người nhận ngăn chung**. Mọi người bỏ phiếu trên đúng người nhận đó, và người ủng hộ thấy trước khi tiền đi. Thành viên chỉ nhận lại phần vốn góp. Phương án (b), "chỉ giải thể khi ngăn chung bằng 0", chỉ còn là một mục trong danh sách cắt ([07](07-plan.md) §6.1). Bỏ phương án (c) | [03](03-contract.md) §6 |
| O3 | Làm két mới hay sửa két cũ? | **Két mới `SharedFund`** đặt cạnh két cũ. Sửa két cũ tốn thêm khoảng 0,5–1 ngày công và mất phao | [03](03-contract.md) §1 |
| O4 | Có giữ relayer (máy chủ gửi hộ phiếu bằng khóa riêng) không? | Két mới **không có** `voteBySig`, máy chủ không gửi hộ phiếu cho `SharedFund`. Relayer chỉ còn cho quỹ CLB cũ (phao). Khóa in tiền thử giữ nguyên. Ngoại lệ phải nói thật: ở chế độ chia sẻ demo, máy chủ chuyển tiếp mọi giao dịch đã ký qua `/rpc`, nên giữ lại hoặc làm chậm được giao dịch (R-L7) | [02](02-rules.md) R-74, R-L7; [06](06-gap.md) GAP-19 |
| O5 | Tài khoản và dữ liệu mẫu cũ khi làm A2 | **Làm mới hoàn toàn, không giữ chuỗi và CSDL cũ.** Sao lưu `.demo/` vào `.demo/backups/<ngày-giờ>/` và giữ bản sao lưu tới sau buổi demo 15/12 ([07](07-plan.md) §6), chạy `pnpm demo:reset`, rồi `pnpm demo`. Chuỗi và CSDL luôn reset cùng nhau; không tạo CSDL mới chạy cạnh chuỗi cũ. `SharedFundFactory` triển khai cùng lượt với tUSD và `TreasuryFactory`, nên phao vẫn còn. Không chuyển dữ liệu tài khoản cũ. Sau reset, tài khoản mẫu do script seed tạo; mật khẩu của chúng nằm trong `.demo/seed/` | [05](05-app.md) §2.2; [07](07-plan.md) §2.3; [04](04-wallet-auth.md) §11 |
| O6 | Giá trị thời gian chờ, hạn thực thi, mẫu chính sách | Bỏ lựa chọn "không chờ". Thời gian chờ từ 60 giây tới 14 ngày. Quỹ demo dùng 1–2 phút. Hạn thực thi cố định 7 ngày | [02](02-rules.md) R-40, R-44; [03](03-contract.md) §2 |
| O7 | "Ai cũng thực thi được" là bất kỳ địa chỉ nào, hay chỉ thành viên? | **Bất kỳ địa chỉ nào**, kể cả người nhận tiền (giống BR-54 trên `main`). Không có bot hay job tự thực thi, vì máy chủ không gửi giao dịch tiền (R-74). Khi đề xuất sẵn sàng, ai mở trang cũng thấy nút "Thực thi", kèm thông báo N-04 (O16) | [02](02-rules.md) R-43 |
| O8 | Đổi thành viên khi đang có đề xuất mở | Giữ cách của code hôm nay (khớp BR-16 trên `main`): mọi thay đổi thành viên hoặc luật, **kể cả một người tự rời quỹ** và giải thể, làm mọi đề xuất chưa kết thúc thành "Bị thay thế". Cách "chỉ hủy đề xuất mà người rời đã bỏ phiếu" để sau 15/12 (§6) | [02](02-rules.md) R-12 |
| O9 | Sau A2, máy chủ lưu gì và thấy gì? | Trình duyệt tự trộn mật khẩu bằng scrypt rồi gửi nửa đầu. Máy chủ PHẢI lưu và so **SHA-256 của nửa đầu**, không lưu nguyên. Ghi thật giới hạn: lễ tân xấu vẫn sửa được trang web để lấy chìa | [04](04-wallet-auth.md) §2, §12 |
| O10 | Ai làm phần nào? | **Một người, người giữ thiết kế**, làm cả S1–S5 bằng nhiều session AI song song, mỗi luồng một worktree. Chỉ một session sửa `contracts/` (S1). Nếu người giữ code demo giúp được thì chia lại sau | [07](07-plan.md) §5, §8 |
| O11 | Lừa đảo bằng nick ảo: cả ban duyệt CLB là nick của một người | DFund **không chặn được**. Tới 15/12: hộp xác nhận trước khi ủng hộ (tầng 1); cảnh báo khi người nhận khoản chi là người duyệt (tầng 2); câu trả lời trung thực trong kịch bản demo | [02](02-rules.md) R-72, R-73; [08](08-demo.md) |
| O12 | Có cho tạo tài khoản DFund chỉ bằng MetaMask, không có mật khẩu? | **Không làm trong tầng 1.** Đăng nhập bằng chữ ký (A3) và kết nối MetaMask (A5) ở tầng 2. Tài khoản chỉ dùng MetaMask (A6) cũng ở tầng 2, vì không cần dịch vụ hay khóa mới; làm cuối và bị cắt đầu tiên. Xuất chìa sang MetaMask (A4) ở tầng 1 | [04](04-wallet-auth.md) §8.3; [02](02-rules.md) R-69 |
| O13 | Danh sách **loại quỹ** theo chủ đề (mục đích + giao diện, không đổi luật tiền) | 8 loại. Mẫu Nhóm bạn: Nhóm bạn, Du lịch, Sinh hoạt chung. Mẫu CLB: Cộng đồng/CLB, Từ thiện, Môi trường (giao diện "garden"), Học tập/Học bổng, Sáng kiến/Dự án. Lưu ở máy chủ, không lên chuỗi, không nằm trên đường găng | [01](01-product.md) §4; [02](02-rules.md) R-77, R-78; [05](05-app.md) |
| O14 | Mức chính sách chọn sẵn trên màn hình tạo quỹ | **Sửa ngày 9/12/2026** theo góp ý của người giữ code demo: mẫu Nhóm bạn chọn sẵn **"Đơn giản"**, mẫu CLB chọn sẵn **"Cân bằng"**. Lý do: với "Cân bằng", quỹ Nhóm bạn 3 người chờ 86.400 giây (1 ngày) cho mỗi khoản chi, và 1 người phủ quyết là chặn được. Mức tính theo số thành viên thật của quỹ ([05](05-app.md) SC-02). Người tạo đổi được sang mức khác. Chỉ trên chuỗi cục bộ (chain 31337) có thêm "Demo: chờ 2 phút" = mức của mẫu với thời gian chờ 120 giây. Không đổi két: ba mức chỉ là cài đặt sẵn ở giao diện. Muốn đổi luật sau khi tạo quỹ thì tạo đề xuất đổi chính sách (`SetPolicy`) để mọi người bỏ phiếu | [05](05-app.md) SC-02; [03](03-contract.md) §2.3 |
| O15 | Quỹ có tiền ủng hộ thì khoản chi trừ vào ngăn nào? | **Ngăn chung trước**: ngăn vốn chỉ mất phần vượt quá ngăn chung, chia theo đơn vị sở hữu. Ví dụ Nhóm bạn: A, B, C góp 100; D ủng hộ 300; chi bữa ăn 300: không ai mất tiền góp. Cách này khác BR-23 trên `main` (trừ theo tỷ lệ hai ngăn), ghi ở [06](06-gap.md) GAP-28 | [02](02-rules.md) R-23, §10.1, §10.6; [03](03-contract.md) §5.1 |
| O16 | Thông báo trong app | **Chuông thông báo trong app** cho 4 việc, theo `main:docs/offchain/45-notifications.md` §3: N-01 đề xuất mới, N-03 đủ phiếu và bắt đầu chờ, N-04 sẵn sàng thực thi, N-08 có người rời quỹ. Chỉ trong app: không email, không dịch vụ hay khóa mới. Dùng lại bảng `notifications` của M2. N-04 tính lúc người dùng mở danh sách, không có job hẹn giờ. Đồng hồ đếm ngược và N-04 tính theo giờ thật so với `executableAt` đọc từ két | [02](02-rules.md) R-80…R-82; [05](05-app.md) §3.2, SC-14; [06](06-gap.md) GAP-22 |

**Đã chốt:** thứ Ba 8/12/2026, trước khi bắt đầu code. Không còn nhánh "nếu chốt khác" trong bộ tài liệu. O14 sửa ngày 9/12/2026 (bảng trên). Câu hỏi chưa chốt: §9.

---

## 6. Phạm vi tới 15/12: ba tầng

Hướng: **gần production**. Ước lượng giờ cho từng mục và danh sách cắt có thứ tự: [07](07-plan.md) §4, §6.1. Mã `F-` là mã tính năng trên `main:docs/product/11-features.md`.

| Tầng | Gồm | Xong ở | Ghi chú |
|---|---|---|---|
| **1, bắt buộc** | Két `SharedFund` đạt mức chuẩn production: test đầy đủ ([03](03-contract.md) §11), Slither, `forge lint` (thay Aderyn đã ngừng, [03](03-contract.md) §13). Luồng demo chính ở [08](08-demo.md). Chuông thông báo O16 | Mốc 3: khi mọi mục tầng 1 xong | Luồng demo chính ở 08 KHÔNG ĐƯỢC cắt. "Chuẩn production" là mục tiêu về test và công cụ soi lỗi; két chưa được kiểm toán độc lập |
| **2, làm trong tuần** | `/audit` cho `SharedFund`; MetaMask (A3, A5, A6); B1 Base Sepolia; mọi mục không cần dịch vụ hay khóa mới và không đổi két | Mốc 4: khi mọi mục tầng 2 xong, hoặc người điều phối quyết bỏ | Chỉ người điều phối quyết cắt ([07](07-plan.md) §6.1) |
| **3, hàng đợi** | Theo thứ tự: (1) email thật cho thông báo; (2) đăng nhập Google | Chỉ giữa Mốc 4 và Mốc 5, khi tầng 1 và tầng 2 đã xong | Mỗi mục cần một ADR PROPOSED, và người dùng tự tạo tài khoản dịch vụ trước khi code. Google đụng tới mô hình ví A2: [04](04-wallet-auth.md) §14 chỉ ghi câu hỏi thiết kế |
| **Ngoài tuần này** | Tiền thật, mainnet | — | Chỉ sau khi qua cổng `main:docs/operations/72-mainnet-gate.md` |

**Luật két:** két chỉ được sửa **trước Mốc 2** (khóa ABI: khi két qua mọi test ở [03](03-contract.md) §11.1–§11.4). Mục nào đổi két thì không kéo vào sau Mốc 2.

| Mã | Tính năng | Tầng | Mã trên `main` |
|---|---|---|---|
| K1 | Rời quỹ hoặc bị loại, nhận phần rút tính bằng đơn vị sở hữu | 1 | F-C03, F-C04 |
| K2 | Ủng hộ vào ngăn chung (két hai ngăn) | 1 | F-D06 |
| K3 | Thời gian chờ bắt buộc, tự bắt đầu khi đủ phiếu | 1 | F-F03 |
| K4 | Ai cũng thực thi được | 1 | F-G01 |
| K5 | Hạn thực thi | 1 | F-E06 |
| K6 | Giải thể, rồi mỗi thành viên tự nhận phần | 1 | F-B10 |
| K7 | Chi cho nhiều người nhận một lúc | Không làm tuần này: đổi két | F-E02 |
| A1 | Đăng ký và đăng nhập bằng tên + mật khẩu | Đã có, giữ | — |
| A2 | Ví tạo và mở khóa trong trình duyệt; máy chủ chỉ cất hộp chìa đã khóa | 1 | ADR-004 |
| A3 | Đăng nhập bằng chữ ký ví (MetaMask) | 2 | INV-31 |
| A4 | Xuất chìa, nhập vào MetaMask ra đúng địa chỉ | 1 | — |
| A5 | Kết nối MetaMask có sẵn | 2 | — |
| A6 | Tạo tài khoản chỉ bằng MetaMask, không mật khẩu (O12) | 2, làm cuối; bị cắt đầu tiên | F-A08 |
| A7 | Đăng nhập Google | 3, mục (2); cần ADR | — |
| B1 | Đưa két lên Base Sepolia, tạo một quỹ mẫu, verify mã trên explorer | 2 | ADR-005 |
| B2 | Bảng phí gas cho từng thao tác | 1 | — |
| B3 | Soi lỗi két bằng Slither **và** `forge lint` (thay Aderyn đã ngừng, sửa ngày 10/12/2026, [03](03-contract.md) §13), đo độ phủ test, báo đúng kết quả | 1 | — |
| B4 | Test bất biến cho đơn vị sở hữu | 1 | INV-37…42 |
| B5 | Đọc két trước khi ký: số tiền rời quỹ lấy thẳng từ két | 1 | INV-28 |
| B6 | Kiểm chứng `/audit` cho `SharedFund` (phép kiểm theo INV của `main:docs/onchain/34`) | 2 | — |
| M1 | Mục tiêu góp: số tiền, hạn chót, thanh tiến độ | 2 | F-B08 |
| M2 | Danh sách ai đã góp, ai chưa; nút "Nhắc" tạo thông báo trong app | 2 | F-D04, F-D05 |
| M3 | Chuông thông báo trong app: N-01, N-03, N-04, N-08 (O16) | 1 | `main` 45 §3 |
| M4 | Email thật cho thông báo | 3, mục (1); cần ADR | `main` 45 |
| L1 | Loại quỹ theo chủ đề: tên, mô tả, hình minh họa, bộ màu sáng/tối; dữ liệu mẫu 1–2 quỹ mỗi loại | 1 cho 3 loại dùng trong demo; 2 cho 5 loại còn lại | — |

**Không làm, và giải thích được vì sao:** két không nâng cấp được (có nút nâng cấp nghĩa là có người sửa được luật); không có token riêng; đa chuỗi, oracle, account abstraction thuộc production.

**Để sau 15/12** (đổi két, hoặc cần dịch vụ, khóa hay đối tác mới):
- Đổi két, nên không kéo vào sau Mốc 2: người ủng hộ bầu ban hoặc phủ quyết khoản chi; quỹ có mục tiêu kèm hoàn tiền trên chuỗi; rút một phần mà vẫn ở lại (D13); chi cho nhiều người nhận (K7); rời quỹ chỉ hủy đề xuất mà người rời đã bỏ phiếu (O8). Vì sao chưa làm cách cuối: tiền đổi khi có người rời (4 người góp 100, khoản chi 200 thì mỗi người gánh 50; D rời mang 100 đi, khoản 200 vẫn chạy thì 3 người còn lại mỗi người gánh khoảng 67), và phải code thêm trên luồng gấp nhất (S1).
- Cần đối tác, dịch vụ hoặc khóa mới: xác minh tổ chức (KYC); trả gas hộ. Riêng chạy cả app trên Base Sepolia đã kéo lên trước 15/12 (D2, sửa 12/12).
- Chi tiết: [01 Sản phẩm](01-product.md) §7.

---

## 7. Các loại mã trong bộ này

Mã **không có gạch nối** và mã `R-`, `T-`, `GAP-`, `SC-` thuộc riêng bộ này. Mã **có gạch nối** khác (`BR-23`, `INV-41`, `K-01`, `F-C04`, `ADR-004`) là mã của bộ thiết kế trên `main`. Lưu ý: `K1`…`K7` ở đây là tính năng két, khác `K-01`…`K-11` (khóa, bí mật) trên `main`.

| Mã | Nghĩa | Định nghĩa ở |
|---|---|---|
| D1–D14 | Quyết định đã có | §3 trang này |
| O1–O16 | Điểm đã chốt | §5 trang này |
| O17 | Câu hỏi còn mở | §9 trang này |
| K, A, B, M, L | Tính năng két, ví, blockchain khác, tính năng nhỏ, loại quỹ | §6 trang này |
| F1–F26 | Sự thật đã kiểm trong code `demo` | [06](06-gap.md) |
| R-NN | Luật nghiệp vụ tới 15/12 | [02](02-rules.md) |
| T-NN | Ca kiểm thử của két | [03](03-contract.md) §11 |
| SC-NN | Màn hình | [05](05-app.md) |
| GAP-NN | Một chỗ lệch giữa code, kế hoạch tới 15/12 và `main` | [06](06-gap.md) |
| S1–S5 | Luồng việc và phiếu giao việc | [07](07-plan.md) |
| R-L1–R-L9 | Giới hạn DFund không bảo vệ, phải nói rõ | [02](02-rules.md) §9 |
| V1–V6 | Ví dụ số dùng làm test vector của két | [03](03-contract.md) §5.2 |
| Mốc 0–Mốc 5 | Mốc của kế hoạch tới 15/12 | [07](07-plan.md) §1 |
| QD1–QD4 | Quỹ chuẩn bị sẵn cho buổi demo | [08](08-demo.md) §2 |
| H1–H15 | Câu hỏi chuẩn bị sẵn kèm câu trả lời | [08](08-demo.md) §7 |

---

## 8. Trạng thái các file

| File | Trạng thái |
|---|---|
| Mọi file `.md` | Vòng 1–4 xong ngày 7/12. Cập nhật ngày 8/12 theo O1–O16 ĐÃ CHỐT, ba tầng và lịch tới 15/12. Cập nhật ngày 9/12 theo các quyết định ngày 9/12 (O14 sửa, O17 mở) và phản hồi của người giữ code demo. Cập nhật ngày 10/12: giới hạn đã biết ([03](03-contract.md) §14, R-L8, R-L9), Aderyn thay bằng `forge lint` ([03](03-contract.md) §13). Trạng thái tuần: [07](07-plan.md) §10 |
| `index.html` | Dựng lại tự động từ Markdown ngày 8/12. Sửa Markdown sau ngày này thì HTML có thể cũ |
| `seams.html` | Cập nhật ngày 8/12: O15 chỉ còn phương án (b) |
| [decisions.html](decisions.html) | Mới ngày 8/12: trang để người giữ code demo đọc và trả lời trước Mốc 1 |
| [adr/](adr/ADR-013-google-login.md) | ADR-013 (Google, A7): #1–#6, #8–#9 PROPOSED, #7 OPEN QUESTION. ADR-014 (bản công khai trên Base Sepolia): **DECIDED**, hai thành viên duyệt ngày 13/12/2026, theo người điều phối báo. File ADR nằm trong PR #24, chưa vào `demo`; dòng trạng thái và nhật ký trong file PHẢI sửa trên nhánh của PR #24 |
| `02`, `04`–`08`, README | Cập nhật ngày 13/12/2026 theo code trên `demo` `76c769d` (PR #20–#32) và giờ khóa code mới; trạng thái: [07](07-plan.md) §10.2 |

---

## 9. Câu hỏi còn mở

Câu hỏi ở đây **chưa chốt**. Session AI không tự quyết; người điều phối chốt, rồi chuyển câu hỏi sang §5.

| Mã | Câu hỏi | Phải chốt trước | Các lựa chọn | Chi tiết |
|---|---|---|---|---|
| O17 | Với link chia sẻ demo (`pnpm demo:share`), khán giả **chỉ xem màn chiếu**, hay **được tự đăng ký** trên máy mình? | Mốc 5: Chủ Nhật 13/12/2026, 18:00 ([07](07-plan.md) §1) | (a) Khán giả chỉ xem màn chiếu, không tự đăng ký. (b) Cho tự đăng ký, sau khi đã thử trước bằng vài máy qua cổng chuyển tiếp để biết máy chủ thấy một IP hay nhiều IP. Lý do phải chọn: giới hạn tần suất tính theo IP, 20 lần mỗi 60 giây; qua cổng chuyển tiếp, cả phòng có thể chung một IP, nên chung 20 lần đăng ký, đăng nhập, mở khóa mỗi phút. Lần thứ 21 nhận 429 | [04](04-wallet-auth.md) §12 mục 7; [08](08-demo.md) §1 (buổi chính không dùng chế độ chia sẻ); [02](02-rules.md) R-L7 |
