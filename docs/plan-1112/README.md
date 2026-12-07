# DFund tới 11/12: trang đầu

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Bản nháp, chờ hai thành viên đọc. Mọi điểm O1–O15 đang **CHỜ CHỐT** |
| Nhánh | `docs/plan-1112`, tách từ `origin/demo` tại commit `0b37be7` |
| Đọc trang này | Khoảng 10 phút. Toàn bộ thư mục: 30–45 phút |
| Phạm vi | Từ thứ Hai 7/12 tới thứ Năm 10/12/2026 (4 ngày code, khóa code tối thứ Năm). Thứ Sáu 11/12 demo |

Bộ tài liệu này là **kế hoạch và chỗ nối** để hai thành viên cùng các AI hỗ trợ code song song trong 4 ngày mà không giẫm chân nhau. Nó không thay thế bộ thiết kế dài hạn trên `main` (`main:docs/`, 00–80, ADR-001…012). Mỗi chỗ khác nhau giữa code, kế hoạch 11/12 và thiết kế trên `main` đều nằm trong [06 Bảng chỗ lệch](06-gap.md).

**Cách gọi người.** Repo này công khai, nên bộ tài liệu gọi theo vai, không ghi tên riêng:
- **người giữ thiết kế**: thành viên viết bộ thiết kế trên `main`. Sau 11/12 có thể làm tiếp một mình (D9);
- **người giữ code demo**: thành viên viết code trên nhánh `demo`;
- các vai khi làm việc (ví dụ "người giữ két") được giao ở [07 Kế hoạch](07-plan.md).

---

## 1. Tóm tắt một trang

**DFund trong một câu:** quỹ chung mà không ai, kể cả người lập quỹ hay DFund, rút được tiền một mình.

**Tới 11/12, DFund có hai mẫu quỹ trên cùng một két (D4, D11).** Hai mẫu khác nhau ở một câu hỏi: tiền bỏ vào **còn là của người bỏ**, hay **cho hẳn**?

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

**Vì sao làm két mới thay vì sửa két cũ (O3, CHỜ CHỐT).** Sửa `CommunityFund.sol` làm đổi `sourceHash`, tức dấu vân tay mã két mà script khởi động dùng (`apps/backend/scripts/deploy-local.ts:20–21`). Khi vân tay đổi, script triển khai **một đồng tUSD mới** cùng xưởng mới và ghi đè `deployments/local.json` (`deploy-local.ts:22–73`). Kết quả: cả app chuyển sang tUSD mới, trong khi tiền thử của các tài khoản mẫu vẫn nằm ở tUSD cũ. Sửa thẳng két cũ chỉ tốn thêm khoảng 0,5–1 ngày công, nhưng làm mất cái phao chạy song song. Lý lẽ đầy đủ ở [03 §1](03-contract.md#1-két-mới-hay-sửa-két-cũ-o3).

**Điều DFund tới 11/12 vẫn KHÔNG bảo vệ được** (nói thẳng khi demo):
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

## 3. Các quyết định đã có (D1–D13)

| Mã | Quyết định | Trạng thái |
|---|---|---|
| D1 | Xây tiếp trên `origin/demo`, không viết lại từ đầu | Đã quyết |
| D2 | Đích 11/12 là **đủ tính năng, chưa phải production**. Đăng nhập bằng tên và mật khẩu là đủ. Google, Privy, kết nối ví ngoài, trả gas hộ, chạy cả app trên Base Sepolia: sau 11/12 | Đã quyết |
| D3 | Tính năng nào liên quan blockchain thì phải đủ. Ví dụ: đăng nhập xong là có ngay một ví thật, xuất chìa sang MetaMask ra đúng địa chỉ đó | Đã quyết |
| D4 | Một nền két, hai mẫu quỹ: Nhóm bạn và CLB | Đã quyết |
| D5 | Giữ luồng CLB hiện có làm phao, không sửa đè lên nó ([§4](#4-chế-độ-phao)) | Đã quyết |
| D6 | Hai thành viên viết code, có AI hỗ trợ. Bộ tài liệu này không chứa code | Đã quyết |
| D7 | Tài liệu trước, code sau. Từ thứ Hai tới thứ Năm code song song, chia thành nhiều phần nhỏ | Đã quyết |
| D8 | Khóa code muộn nhất tối thứ Năm 10/12. Đề xuất khóa từ trưa thứ Năm để còn tập trên đúng bản sẽ demo | Đã quyết (giờ khóa: CHỜ CHỐT, xem [07](07-plan.md)) |
| D9 | Sau 11/12 có thể chỉ còn người giữ thiết kế làm tiếp. Tài liệu phải đủ rõ để làm tiếp mà không phải thiết kế lại | Đã quyết |
| D10 | Merge `demo` vào `main` **một lần, sau 11/12**, bằng merge commit (không squash), kèm [06 Bảng chỗ lệch](06-gap.md). Đặt git tag lên `demo` trước khi code | Đề xuất, chưa xác nhận |
| D11 | Chọn mẫu quỹ theo câu hỏi "tiền bỏ vào còn là của người bỏ, hay cho hẳn?". Hai mẫu là cài đặt sẵn trên cùng một két hai ngăn. Tới 11/12: không chuyển đổi mẫu, không bầu ban; ban tự thêm hoặc bớt người bằng bỏ phiếu. Câu "ủng hộ là cho hẳn, tiền góp vẫn là của người góp" chỉ đúng trọn vẹn nếu O15 chốt (b): với (a), mỗi khoản chi vẫn trừ một phần tiền góp dù ngăn chung còn đủ ([02](02-rules.md) §10.6) | Đã quyết |
| D12 | Khoản chi trừ vào phần của từng người **theo tỷ lệ sở hữu**, không chia đều. Ví dụ: A góp 400, B 400, C 200; quỹ chi 900 thì còn A 40, B 40, C 20. Chia đều thì C âm 100, mà két không đòi nợ được. Mẫu Nhóm bạn gợi ý góp bằng nhau. Khi quỹ có tiền ủng hộ, khoản chi trừ vào ngăn nào trước: CHỜ CHỐT O15 | Đã quyết |
| D13 | "Rút tiền" gồm hai việc: (a) chi chung từ quỹ, là một đề xuất chi, phải đủ phiếu và qua thời gian chờ; (b) rời quỹ và lấy lại phần của mình (K1). **Không** làm "rút một phần mà vẫn ở lại" tới 11/12 | Đã quyết |

---

## 4. Chế độ phao

**Phao** là con đường dự phòng để buổi demo vẫn chạy khi phần mới (két `SharedFund` hoặc ví A2) trục trặc. Phao có hai lớp:

1. **Quỹ CLB cũ đã có trên chuỗi luôn dùng được, không cần bật gì.** Sáu quỹ mẫu và các quỹ CLB khác trong ảnh chụp Anvil chạy mã `CommunityTreasury` cũ. Máy chủ và giao diện PHẢI tiếp tục đọc, góp, bỏ phiếu, thực thi trên các quỹ này như hôm nay. Vì vậy máy chủ nhận **hai xưởng**: xưởng mới `SharedFundFactory` và xưởng cũ `TreasuryFactory`.
2. **Tạo quỹ mới theo kiểu cũ chỉ khi bật chế độ phao.** Mặc định, mọi quỹ mới của **cả hai mẫu** tạo bằng `SharedFundFactory` (D11). Khi bật chế độ phao, màn hình tạo quỹ dùng lại xưởng cũ và luồng CLB cũ, đúng như code hôm nay.
   - Cách bật: một biến cấu hình máy chủ. Tên biến, giá trị và cách `/config` trả địa chỉ xưởng: [05 App](05-app.md).
   - Khi nào bật: mốc khóa code tối thứ Năm. Nếu kịch bản demo trên `SharedFund` không chạy trọn **hai lần liên tiếp** không lỗi thì bật phao và tập demo bằng luồng CLB cũ. Tiêu chí chi tiết: [07 Kế hoạch](07-plan.md).
   - Trong lúc demo: nếu một bước trên `SharedFund` hỏng, chuyển sang một quỹ CLB cũ đã chuẩn bị sẵn (lớp 1), không cần khởi động lại.

---

## 5. CHỜ CHỐT: hai thành viên cần chốt trước khi code

Mỗi điểm có đề xuất của người viết. Lý lẽ đầy đủ nằm ở file ghi trong cột cuối. Khi hai thành viên chốt, người viết đổi nhãn thành **ĐÃ CHỐT** và cập nhật các file liên quan.

| Mã | Câu hỏi | Đề xuất | Chi tiết |
|---|---|---|---|
| O1 | Thành viên góp 0 đồng có được bỏ phiếu không? | **Có**: là thành viên thì có phiếu. Kèm theo, giao diện hiện ai chưa góp và có nút nhắc (M2). Mẫu CLB cần đúng điều này, vì ban duyệt thường không góp. Mặt trái phải nói thật: ở Nhóm bạn, người góp 0 vẫn bầu chi tiền của người khác. Ba phương án (a), (b), (c) với ưu nhược: R-10 | [02](02-rules.md) R-10 |
| O2 | Giải thể quỹ thì tiền trong ngăn chung (tiền ủng hộ) đi đâu? | Đề xuất giải thể **ghi rõ một người nhận ngăn chung**. Mọi người bỏ phiếu trên đúng người nhận đó, và người ủng hộ thấy trước khi tiền đi. Thành viên chỉ nhận lại phần vốn góp. Dự phòng đơn giản nhất: không cho giải thể khi ngăn chung còn tiền | [03](03-contract.md) §6 |
| O3 | Làm két mới hay sửa két cũ? | **Két mới `SharedFund`** đặt cạnh két cũ. Sửa két cũ tốn thêm khoảng 0,5–1 ngày công và mất phao | [03](03-contract.md) §1 |
| O4 | Có giữ relayer (máy chủ gửi hộ phiếu bằng khóa riêng) không? | Két mới **không có** `voteBySig`, máy chủ không gửi hộ phiếu cho `SharedFund`. Relayer chỉ còn cho quỹ CLB cũ (phao). Khóa in tiền thử giữ nguyên. Ngoại lệ phải nói thật: ở chế độ chia sẻ demo, máy chủ chuyển tiếp mọi giao dịch đã ký qua `/rpc`, nên giữ lại hoặc làm chậm được giao dịch (R-L7) | [02](02-rules.md) R-74, R-L7; [06](06-gap.md) GAP-19 |
| O5 | Tài khoản và dữ liệu mẫu cũ khi làm A2 | **Không xóa chuỗi.** Triển khai thêm `SharedFundFactory` lên chuỗi hiện có, dùng lại tUSD cũ. Tài khoản cũ vẫn đăng nhập được nhưng được ghi rõ "máy chủ đã từng thấy chìa". Demo dùng tài khoản tạo sau A2 | [04](04-wallet-auth.md) §11, [05](05-app.md) |
| O6 | Giá trị thời gian chờ, hạn thực thi, mẫu chính sách | Bỏ lựa chọn "không chờ". Thời gian chờ từ 60 giây tới 14 ngày. Quỹ demo dùng 1–2 phút. Hạn thực thi cố định 7 ngày | [02](02-rules.md) R-40, R-44; [03](03-contract.md) §2 |
| O7 | "Ai cũng thực thi được" là bất kỳ địa chỉ nào, hay chỉ thành viên? | **Bất kỳ địa chỉ nào**, kể cả người nhận tiền (giống BR-54 trên `main`) | [02](02-rules.md) R-43 |
| O8 | Đổi thành viên khi đang có đề xuất mở | Giữ cách của code hôm nay (khớp BR-16 trên `main`): mọi thay đổi thành viên hoặc luật, **kể cả một người tự rời quỹ** và giải thể, làm mọi đề xuất chưa kết thúc thành "Bị thay thế" | [02](02-rules.md) R-12 |
| O9 | Sau A2, máy chủ lưu gì và thấy gì? | Trình duyệt tự trộn mật khẩu bằng scrypt rồi gửi nửa đầu. Máy chủ PHẢI lưu và so **SHA-256 của nửa đầu**, không lưu nguyên. Ghi thật giới hạn: lễ tân xấu vẫn sửa được trang web để lấy chìa | [04](04-wallet-auth.md) §2, §12 |
| O10 | Ai làm phần nào? | Mỗi luồng S1–S5 một session, một worktree. **Chỉ một session sửa `contracts/`**, gồm cả test lẫn mã két (S1). Đề xuất: người giữ code demo làm S1 và S5; người giữ thiết kế làm S2, S3, S4 và đọc đối chiếu test của S1 với đặc tả | [07](07-plan.md) §5 |
| O11 | Lừa đảo bằng nick ảo: cả ban duyệt CLB là nick của một người | DFund **không chặn được**. Tới 11/12: hộp xác nhận trước khi ủng hộ (nên có); cảnh báo khi người nhận khoản chi là người duyệt (có thì tốt); câu trả lời trung thực trong kịch bản demo | [02](02-rules.md) R-72, R-73; [08](08-demo.md) |
| O12 | Có cho tạo tài khoản DFund chỉ bằng MetaMask, không có mật khẩu? | **Không**, tới 11/12. Tài khoản như vậy không có hộp chìa, nên mọi luồng đăng ký, đăng nhập, mở khóa, xuất chìa phải thêm một nhánh. Đăng nhập bằng MetaMask (A3) và kết nối MetaMask (A5) cũng để sau 11/12 theo D2, trừ khi hai thành viên chốt khác | [04](04-wallet-auth.md) §8.3; [02](02-rules.md) R-69 |
| O13 | Danh sách **loại quỹ** theo chủ đề (mục đích + giao diện, không đổi luật tiền) | 8 loại. Mẫu Nhóm bạn: Nhóm bạn, Du lịch, Sinh hoạt chung. Mẫu CLB: Cộng đồng/CLB, Từ thiện, Môi trường (giao diện "garden"), Học tập/Học bổng, Sáng kiến/Dự án. Lưu ở máy chủ, không lên chuỗi, không nằm trên đường găng | [01](01-product.md) §4; [02](02-rules.md) R-77, R-78; [05](05-app.md) |
| O14 | Mức chính sách chọn sẵn trên màn hình tạo quỹ | Cả hai mẫu chọn sẵn **"Cân bằng"**; người tạo đổi được sang "Đơn giản" hoặc "Chặt". Chỉ trên chuỗi cục bộ (chain 31337) có thêm "Demo: chờ 2 phút" = mức của mẫu với thời gian chờ 120 giây. Không đổi két: ba mức chỉ là cài đặt sẵn ở giao diện | [05](05-app.md) SC-02; [03](03-contract.md) §2.3 |
| O15 | Quỹ có tiền ủng hộ thì khoản chi trừ vào ngăn nào? | **(b) Ngăn chung trước**: ngăn vốn chỉ mất phần vượt quá ngăn chung, chia theo đơn vị sở hữu. (a) là trừ theo tỷ lệ hai ngăn như BR-23 trên `main`. Ví dụ Nhóm bạn: A, B, C góp 100; D ủng hộ 300; chi bữa ăn 300. Với (a) mỗi người mất 50; với (b) không ai mất. (b) khác BR-23 nên phải ghi ở [06](06-gap.md) GAP-28. PHẢI chốt trước Mốc 2 | [02](02-rules.md) R-23, §10.1, §10.6; [03](03-contract.md) §5.1 |

**Hạn trả lời:** trước khi bắt đầu code luồng S1 (két). O1, O2, O3, O4, O6, O7, O8 chặn chỗ nối của két. O9 chặn chỗ nối của ví. O15 đổi công thức chi và kết quả mong đợi của test; muộn nhất trước Mốc 2 (khóa ABI, tối thứ Ba 8/12, [07](07-plan.md) §1).

---

## 6. Phạm vi tới 11/12

Mức: **Phải có** > **Nên có** > **Có thì tốt**. Luật cắt: làm từ trên xuống; tới mốc mà mục nào chưa xong thì bỏ mục đó. Ước lượng là ước lượng thô, chưa đo. Mã `F-` là mã tính năng trên `main:docs/product/11-features.md`.

| Mã | Tính năng | Mức | Mã trên `main` |
|---|---|---|---|
| K1 | Rời quỹ hoặc bị loại, nhận phần rút tính bằng đơn vị sở hữu | Phải có | F-C03, F-C04 |
| K2 | Ủng hộ vào ngăn chung (két hai ngăn) | Phải có | F-D06 |
| K3 | Thời gian chờ bắt buộc, tự bắt đầu khi đủ phiếu | Phải có | F-F03 |
| K4 | Ai cũng thực thi được | Phải có | F-G01 |
| K5 | Hạn thực thi | Nên có | F-E06 |
| K6 | Giải thể, rồi mỗi thành viên tự nhận phần | Nên có | F-B10 |
| K7 | Chi cho nhiều người nhận một lúc | **Cắt, để sau 11/12** (làm đổi cách lưu đề xuất; lịch đã kín) | F-E02 |
| A1 | Đăng ký và đăng nhập bằng tên + mật khẩu | Đã có, giữ trải nghiệm | — |
| A2 | Ví tạo và mở khóa trong trình duyệt; máy chủ chỉ cất hộp chìa đã khóa | Phải có | ADR-004 |
| A3 | Đăng nhập bằng chữ ký ví (MetaMask) | **Để sau 11/12** (D2), trừ khi hai thành viên chốt khác | INV-31 |
| A4 | Xuất chìa, nhập vào MetaMask ra đúng địa chỉ | Nên có | — |
| A5 | Kết nối MetaMask có sẵn | **Để sau 11/12** (D2), trừ khi hai thành viên chốt khác | — |
| B1 | Đưa két lên Base Sepolia, tạo một quỹ mẫu, verify mã trên explorer | Nên có | ADR-005 |
| B2 | Bảng phí gas cho từng thao tác | Phải có | — |
| B3 | Soi lỗi két bằng Slither, đo độ phủ test, báo đúng kết quả | Phải có | — |
| B4 | Test bất biến cho đơn vị sở hữu | Phải có | INV-37…42 |
| B5 | Đọc két trước khi ký: số tiền rời quỹ lấy thẳng từ két | Phải có | INV-28 |
| M1 | Mục tiêu góp: số tiền, hạn chót, thanh tiến độ | Có thì tốt | F-B08 |
| M2 | Danh sách ai đã góp, ai chưa; nút "Nhắc" tạo thông báo trong app | Có thì tốt (lên Nên có nếu chốt O1 như đề xuất) | F-D04, F-D05 |
| L1 | Loại quỹ theo chủ đề: tên, mô tả, hình minh họa, bộ màu sáng/tối; dữ liệu mẫu 1–2 quỹ mỗi loại | Nên có (cắt được xuống 3 loại dùng trong demo) | — |

**Không làm, và giải thích được vì sao:** két không nâng cấp được (có nút nâng cấp nghĩa là có người sửa được luật); không có token riêng; đa chuỗi, oracle, account abstraction thuộc production.

**Để sau 11/12:** người ủng hộ bầu ban hoặc phủ quyết khoản chi; quỹ có mục tiêu kèm hoàn tiền trên chuỗi; xác minh tổ chức (KYC); rút một phần mà vẫn ở lại; email nhắc góp; chi cho nhiều người nhận (K7); đăng nhập và ký bằng MetaMask (A3, A5). Chi tiết: [01 Sản phẩm](01-product.md).

---

## 7. Các loại mã trong bộ này

Mã **không có gạch nối** và mã `R-`, `T-`, `GAP-`, `SC-` thuộc riêng bộ này. Mã **có gạch nối** khác (`BR-23`, `INV-41`, `K-01`, `F-C04`, `ADR-004`) là mã của bộ thiết kế trên `main`. Lưu ý: `K1`…`K7` ở đây là tính năng két, khác `K-01`…`K-11` (khóa, bí mật) trên `main`.

| Mã | Nghĩa | Định nghĩa ở |
|---|---|---|
| D1–D13 | Quyết định đã có | §3 trang này |
| O1–O15 | Điểm CHỜ CHỐT | §5 trang này |
| K, A, B, M, L | Tính năng két, ví, blockchain khác, tính năng nhỏ, loại quỹ | §6 trang này |
| F1–F26 | Sự thật đã kiểm trong code `demo` | [06](06-gap.md) |
| R-NN | Luật nghiệp vụ cho 11/12 | [02](02-rules.md) |
| T-NN | Ca kiểm thử của két | [03](03-contract.md) §11 |
| SC-NN | Màn hình | [05](05-app.md) |
| GAP-NN | Một chỗ lệch giữa code, kế hoạch 11/12 và `main` | [06](06-gap.md) |
| S1–S5 | Luồng việc và phiếu giao việc | [07](07-plan.md) |
| R-L1–R-L7 | Giới hạn DFund không bảo vệ, phải nói rõ | [02](02-rules.md) §9 |
| V1–V6 | Ví dụ số dùng làm test vector của két | [03](03-contract.md) §5.2 |
| Mốc 0–Mốc 5 | Mốc của kế hoạch 4 ngày | [07](07-plan.md) §1 |
| QD1–QD4 | Quỹ chuẩn bị sẵn cho buổi demo | [08](08-demo.md) §2 |
| H1–H15 | Câu hỏi chuẩn bị sẵn kèm câu trả lời | [08](08-demo.md) §7 |

---

## 8. Trạng thái các file

| File | Trạng thái |
|---|---|
| README.md | Vòng 1, xong |
| [02 Luật nghiệp vụ](02-rules.md) | Vòng 1 và 3, xong |
| [03 Thiết kế két](03-contract.md), [04 Ví và đăng nhập](04-wallet-auth.md), [06 Bảng chỗ lệch](06-gap.md) | Vòng 2, xong |
| [01 Sản phẩm](01-product.md), [05 App](05-app.md), [07 Kế hoạch](07-plan.md) | Vòng 3, xong |
| [08 Demo](08-demo.md), `index.html`, `seams.html` | Vòng 4, xong. Các bảng trong `index.html` chép tự động từ Markdown ngày 7/12; sửa Markdown sau ngày này thì HTML có thể cũ |
