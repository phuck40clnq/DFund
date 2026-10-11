# 12 — Quy tắc nghiệp vụ

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-003](../adr/ADR-003-governance-model.md), [ADR-011](../adr/ADR-011-governance-and-accounting.md) |
| Liên quan | [01 Thuật ngữ](../01-glossary.md), [13 Luồng nghiệp vụ](13-business-flows.md), [30](../onchain/30-contract-spec.md)–[34](../onchain/34-invariants.md) |

Tài liệu này phát biểu **luật của sản phẩm** bằng ngôn ngữ nghiệp vụ. Mỗi quy tắc có mã `BR-xx` ổn định, ghi rõ tầng nào bảo đảm nó:

- **Chuỗi:** contract bảo đảm. Không ai, kể cả DFund, vượt qua được.
- **Backend:** máy chủ DFund bảo đảm. Chỉ áp dụng cho dữ liệu off-chain (bản nháp, lời mời, hồ sơ).
- **Giao diện:** giao diện bảo đảm, để người dùng không thao tác nhầm. Không phải biện pháp an ninh.

Con số và công thức chính xác nằm ở các tài liệu on-chain được dẫn. Khi tài liệu này và đặc tả contract khác nhau, **đặc tả contract đúng**, và tài liệu này phải được sửa.

## 1. Quỹ

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-01 | Mỗi quỹ là một contract riêng giữ **đúng một** loại tài sản, chọn lúc tạo, không bao giờ đổi. Tài sản phải nằm trong danh sách cho phép của factory | Chuỗi | ADR-008 |
| BR-02 | Ai cũng tạo được quỹ, nhưng người tạo phải là một trong các thành viên ban đầu. Sau khi triển khai, người tạo **không có quyền gì hơn** thành viên khác | Chuỗi | G-01, G-07, G-42 |
| BR-03 | Quỹ bắt đầu với 2–20 thành viên. Trong suốt vòng đời, quỹ đang mở có 1–20 thành viên | Chuỗi | G-23 |
| BR-04 | Tên quỹ 1–64 byte, công khai vĩnh viễn trên chuỗi, không đổi được. Mô tả dài, ảnh bìa là hồ sơ off-chain, sửa được | Chuỗi / Backend | ADR-002 |
| BR-05 | Tham số không đổi suốt đời quỹ: tài sản, tên, thời hạn bỏ phiếu, hạn thực thi. Tham số đổi được **chỉ bằng đề xuất**: thành viên, ngưỡng, chính sách | Chuỗi | G-19 |
| BR-06 | Quỹ có ba trạng thái: **Đang mở** → **Đã giải thể** (chỉ còn nhận phần) → **Đã chia hết** (không còn thành viên). Không có đường quay lại | Chuỗi | 31 §3 |
| BR-07 | Không có quản trị viên, không có nút tạm dừng, không có đường rút khẩn cấp, không ai nâng cấp được mã của quỹ. Nếu phát hiện lỗi trong contract, cách xử lý là thành viên giải thể quỹ rồi tạo quỹ mới bằng factory phiên bản mới | Chuỗi | ADR-006 |
| BR-08 | Ứng dụng chỉ coi là quỹ DFund những contract do factory trong manifest tạo ra (`isFund`). Contract khác dù giống hệt cũng bị từ chối | Backend / Giao diện | INV-26 |

## 2. Thành viên

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-10 | Thành viên là một địa chỉ ví. Một địa chỉ một ghế, một phiếu. Số tiền góp không làm tăng số phiếu | Chuỗi | G-08 |
| BR-11 | Thêm thành viên, loại thành viên và thay ví đều phải qua đề xuất được bỏ phiếu | Chuỗi | G-05 |
| BR-12 | Thành viên được **rời quỹ bất cứ lúc nào** khi quỹ đang mở và còn ít nhất 2 người, không cần ai đồng ý. Người rời nhận ngay **phần rút** của mình (BR-24). Thành viên cuối cùng không rời được; họ dùng đề xuất giải thể (một mình duyệt, vẫn qua thời gian chờ) | Chuỗi | G-04, INV-36 |
| BR-13 | Người bị loại nhận phần rút của mình **trong cùng giao dịch**. Đa số không thể loại một người để giữ tiền của họ | Chuỗi | G-05 |
| BR-14 | **Thay ví** dùng khi một thành viên mất ví. Điều kiện: quỹ có ít nhất 3 người; **mọi thành viên khác** đồng ý (`N − 1` phiếu); thời gian chờ ít nhất bằng `recoveryDelay` của mạng; **chủ ví cũ phủ quyết một mình được** ở bất kỳ lúc nào trước khi hết thời gian chờ. Ghế, đơn vị sở hữu và lịch sử góp chuyển sang ví mới | Chuỗi | G-32, INV-46 |
| BR-15 | Ngưỡng duyệt luôn là đa số tuyệt đối: `⌊N/2⌋ + 1 ≤ M ≤ N`. Khi số thành viên đổi, ngưỡng tự kéo về khoảng này (tăng nếu quá thấp, giảm nếu vượt `N`), và giao diện báo rõ ngưỡng mới | Chuỗi | 31 §3.3 |
| BR-16 | Mọi thay đổi thành viên hoặc luật (kể cả một người tự rời) làm **mọi đề xuất chưa kết thúc chuyển sang "Bị thay thế"**. Muốn tiếp tục thì tạo lại đề xuất; giao diện có nút "Tạo lại với nội dung cũ" | Chuỗi / Giao diện | G-37, INV-19 |
| BR-17 | Một địa chỉ đã rời quỹ có thể được thêm lại bằng đề xuất, và bắt đầu lại từ 0 đơn vị sở hữu | Chuỗi | 31 §4 |

## 3. Tiền vào và quyền sở hữu

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-20 | Chỉ thành viên **góp** được. Mỗi lần góp tạo đơn vị sở hữu theo giá trị quỹ lúc đó, nên người góp sau không bị thiệt và không lấy được phần của người góp trước | Chuỗi | G-27, [32](../onchain/32-share-accounting.md) |
| BR-21 | Ai cũng **ủng hộ** được (kể cả người ngoài). Tiền ủng hộ vào **phần chung**: không tạo đơn vị sở hữu, không ai mang đi khi rời quỹ, chỉ ra khỏi quỹ bằng đề xuất chi hoặc khi giải thể | Chuỗi | G-34 |
| BR-22 | Token ai đó chuyển thẳng vào địa chỉ quỹ cũng thuộc phần chung. DFund không chặn được việc này | Chuỗi | ADR-008 |
| BR-23 | Mỗi khoản chi được trừ vào vốn thành viên và phần chung **theo đúng tỷ lệ** của chúng trong số dư. Mọi thành viên cùng chịu theo tỷ lệ sở hữu | Chuỗi | INV-39 |
| BR-24 | **Phần rút** khi rời quỹ hoặc bị loại = phần của người đó trên **vốn thành viên** (không gồm phần chung). Người giữ đơn vị sở hữu cuối cùng nhận toàn bộ vốn thành viên còn lại | Chuỗi | 32 §4.2 |
| BR-25 | Không giữ trước tiền cho đề xuất. Số dư chỉ được kiểm tra lúc thực thi; thiếu thì thử lại khi quỹ được góp thêm, trong hạn thực thi | Chuỗi | G-12, G-13 |
| BR-26 | Khi tiền vốn thành viên bị chi gần cạn, đơn vị sở hữu cũ được xóa ở lần góp kế tiếp, vì chúng không còn giá trị. Phần vốn sót lại (cực nhỏ) chuyển vào phần chung | Chuỗi | 32 §4.1 |
| BR-27 | Mỗi lần góp hoặc ủng hộ không được làm số dư vượt **trần số dư** của mạng. Trên testnet trần là vô hạn | Chuỗi | G-38 |
| BR-28 | Ứng dụng chỉ xin cấp quyền dùng token đúng bằng số tiền góp, cho đúng địa chỉ quỹ. Không bao giờ xin quyền không giới hạn | Giao diện | INV-29 |

## 4. Đề xuất

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-30 | Có bảy loại đề xuất: **Chi tiền** (1–10 người nhận), **Thêm thành viên**, **Loại thành viên**, **Thay ví**, **Đổi ngưỡng**, **Đổi chính sách**, **Giải thể** | Chuỗi | [30](../onchain/30-contract-spec.md) §5.4 |
| BR-31 | Chỉ thành viên tạo được đề xuất, khi quỹ đang mở | Chuỗi | INV-08 |
| BR-32 | Mỗi đề xuất có mô tả 1–1024 byte. Nội dung mô tả công khai vĩnh viễn và **không sửa được**; nhập sai thì hủy và tạo lại | Chuỗi | G-22, G-40 |
| BR-33 | Người nhận không được là địa chỉ 0, chính quỹ, hay contract của tài sản. Các người nhận trong một đề xuất không được trùng nhau | Chuỗi | 30 §5.4.1 |
| BR-34 | Người nhận có thể là bất kỳ ai, kể cả người đề xuất (hoàn tiền cho người đã ứng). Giao diện ghi rõ khi người nhận là thành viên, là chính người đề xuất, hoặc là một contract | Chuỗi / Giao diện | G-17 |
| BR-35 | **Số phiếu cần được chốt lúc tạo** và không đổi về sau, kể cả khi số dư thay đổi | Chuỗi | G-30, INV-47 |
| BR-36 | Khi bật duyệt khoản lớn: khoản chi có tổng lớn hơn `largeSpendBps` của số dư lúc tạo, và **mọi** đề xuất không phải chi tiền, cần `⌈N × largeApprovalBps⌉` phiếu (không thấp hơn `M`, không cao hơn `N`) | Chuỗi | G-30 |
| BR-37 | Người đề xuất **hủy được** đề xuất của mình bất cứ lúc nào trước khi nó được thực thi | Chuỗi | G-21, INV-16 |

## 5. Bỏ phiếu

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-40 | Mỗi thành viên bỏ tối đa một phiếu **Đồng ý** hoặc **Từ chối** cho mỗi đề xuất. Phiếu không đổi được | Chuỗi | G-20 |
| BR-41 | Người đề xuất không tự động có phiếu. Ngay sau khi đề xuất được ghi nhận, giao diện đề nghị "Đồng ý luôn". Đây là một **giao dịch thứ hai**, dùng `id` đọc từ sự kiện `ProposalCreated` của giao dịch thứ nhất. KHÔNG ĐƯỢC gộp hai lời gọi vào một lô, vì `id` chưa biết trước và phiếu có thể rơi vào đề xuất của người khác | Chuỗi / Giao diện | G-10 |
| BR-42 | Đề xuất **được duyệt ngay** khi đủ phiếu đồng ý, và **bị bác ngay** khi số phiếu đồng ý tối đa còn có thể đạt nhỏ hơn số phiếu cần. Hết thời hạn bỏ phiếu mà chưa có kết quả thì **hết hạn** | Chuỗi | G-09 |
| BR-43 | Khi đã có kết quả, không ai bỏ phiếu thêm được | Chuỗi | G-26 |
| BR-44 | Không bỏ phiếu được coi như không đồng ý | Chuỗi | G-11 |

## 6. Thời gian chờ, phủ quyết và thực thi

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-50 | Đề xuất được duyệt **luôn phải qua thời gian chờ** trước khi thực thi. Thời gian chờ bắt đầu ngay lúc đủ phiếu, không cần ai bấm "xếp hàng" | Chuỗi | G-28, INV-33 |
| BR-51 | Thời gian chờ của quỹ không được ngắn hơn **mức tối thiểu của mạng** (`minTimelock`) và không dài quá 14 ngày | Chuỗi | 30 §3.1 |
| BR-52 | Trong thời gian chờ, mỗi thành viên có thể: **rời quỹ** và nhận phần rút (đề xuất khi đó bị thay thế), **phủ quyết** (nếu quỹ bật), hoặc không làm gì. Người đề xuất có thể hủy | Chuỗi | G-31 |
| BR-53 | Phủ quyết thường cần `⌈N × vetoBps⌉` thành viên (ít nhất 1). Đủ số thì đề xuất bị chặn vĩnh viễn. Thành viên đã bỏ phiếu đồng ý vẫn được phủ quyết | Chuỗi | G-31, INV-35 |
| BR-54 | Hết thời gian chờ, **bất kỳ ai** cũng thực thi được đề xuất, kể cả người nhận tiền. Kết quả của thực thi đã cố định từ lúc tạo, người bấm không đổi được gì | Chuỗi | G-15 |
| BR-55 | Đề xuất phải được thực thi trong **hạn thực thi** tính từ lúc hết thời gian chờ. Quá hạn thì hết hiệu lực | Chuỗi | G-29, INV-34 |
| BR-56 | Mỗi đề xuất thực thi đúng một lần. Nếu một khoản chuyển thất bại (ví dụ người nhận bị nhà phát hành token chặn), toàn bộ thực thi bị hủy và có thể thử lại trong hạn | Chuỗi | INV-03 |
| BR-57 | Giao diện **nhắc** người liên quan khi đề xuất sẵn sàng thực thi và khi sắp hết hạn thực thi. Không có máy chủ nào tự thực thi thay người dùng | Giao diện / Backend | ADR-002 |

## 7. Giải thể

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-60 | Giải thể là một đề xuất, cần số phiếu như mọi đổi luật (khoản lớn nếu bật duyệt khoản lớn) và qua thời gian chờ | Chuỗi | G-33 |
| BR-61 | Sau khi giải thể: không góp, không ủng hộ, không đề xuất, không rời quỹ; mọi đề xuất đang mở bị thay thế | Chuỗi | INV-43 |
| BR-62 | Mỗi thành viên tự bấm **Nhận phần**. Phần giải thể = phần của người đó trên **toàn bộ số dư** (vốn thành viên + phần chung) theo đơn vị sở hữu. Nếu không còn ai có đơn vị sở hữu, phần chung chia đều. Người nhận cuối cùng nhận hết phần còn lại | Chuỗi | [32](../onchain/32-share-accounting.md) §4.6 |
| BR-63 | Không có hạn chót để nhận phần. Tiền của người chưa nhận nằm yên trong quỹ | Chuỗi | |

## 8. Chứng từ

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-70 | Thành viên đính kèm được chứng từ (hóa đơn, biên lai, báo giá) vào bất kỳ đề xuất nào, ở bất kỳ thời điểm nào, kể cả sau khi chi | Chuỗi | G-36 |
| BR-71 | Tệp lưu ở máy chủ DFund; **mã băm SHA-256 của tệp được neo trên chuỗi**. Giao diện tự băm lại tệp khi mở và chỉ báo "Khớp" khi mã trùng với mã trên chuỗi | Chuỗi / Giao diện | INV-50 |
| BR-72 | Giao diện luôn hiển thị **thời điểm** đính kèm so với các phiếu ("đính kèm sau khi đề xuất đã được duyệt"), để không ai dùng chứng từ đến muộn làm như thể nó có từ trước | Giao diện | |
| BR-73 | Chỉ thành viên hiện tại của quỹ xem được tệp chứng từ. Mã băm và nhãn thì công khai | Backend | [46](../offchain/46-evidence-files.md) |
| BR-74 | Giới hạn: tệp ≤ 10 MB; PDF, PNG, JPEG, WebP; tổng ≤ 500 MB mỗi quỹ | Backend | 46 §3 |

## 9. Bản nháp và lời mời (off-chain)

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-80 | Người dùng phải đăng nhập và đã liên kết ví mới tạo được bản nháp | Backend | |
| BR-81 | Bản nháp gồm: tên, mô tả, tài sản, ngưỡng, chính sách, thời hạn bỏ phiếu, hạn thực thi. Giá trị mặc định lấy từ mẫu chính sách (§11) | Backend | |
| BR-82 | Người tạo bản nháp tạo được nhiều **lời mời**. Mỗi lời mời là một liên kết bí mật, mặc định hết hạn sau 7 ngày và dùng được tối đa 19 lần; người tạo thu hồi được bất cứ lúc nào. Máy chủ chỉ lưu mã băm của mã mời | Backend | G-03 |
| BR-83 | Nhận lời mời yêu cầu đăng nhập và đã liên kết ví. Nhận hai lần không có thêm tác dụng. Bản nháp không vượt quá 20 người | Backend | |
| BR-84 | Người tạo bản nháp gỡ được người tham gia trước khi triển khai. Người tham gia tự rút khỏi bản nháp được | Backend | |
| BR-85 | Trước khi ký triển khai, người tạo PHẢI thấy danh sách thành viên với **tên và địa chỉ đầy đủ**, ngưỡng và chính sách, cùng câu nhắc "Đa số thành viên luôn có thể chi tiền của quỹ" | Giao diện | G-02 |
| BR-86 | Bản nháp chỉ được coi là đã triển khai khi indexer thấy `FundCreated` có `externalRef` bằng mã bản nháp và `creator` bằng ví của người tạo bản nháp. Không có API nào để báo "đã triển khai" | Backend / Chuỗi | INV-30 |
| BR-87 | Sau khi triển khai, cấu hình của bản nháp bị khóa. Mô tả và ảnh bìa trở thành hồ sơ của quỹ, mọi thành viên hiện tại đều sửa được, có lưu lịch sử ai sửa | Backend | |
| BR-88 | Bản nháp không triển khai trong 90 ngày tự chuyển sang "Đã bỏ" | Backend | |

## 10. Danh sách quỹ và hiển thị

| Mã | Quy tắc | Tầng | Nguồn |
|---|---|---|---|
| BR-90 | "Quỹ của tôi" gồm các quỹ chính danh mà ví của người dùng đang là thành viên. Quỹ không gắn với bản nháp nào mà người dùng đã nhận lời mời được hiển thị riêng với nhãn "Quỹ bạn chưa xác nhận tham gia" (người khác có thể đưa địa chỉ của bạn vào quỹ của họ) | Backend / Giao diện | INV-49 |
| BR-91 | Số dư, trạng thái đề xuất, thành viên và phiếu trên màn hình xin chữ ký phải đọc trực tiếp từ chuỗi | Giao diện | INV-28 |
| BR-92 | Số tiền hiển thị theo số chữ số thập phân của tài sản; không làm tròn sai, không dùng số thực | Giao diện | INV-27 |
| BR-93 | Giao diện không gọi token thử nghiệm là tiền thật, USD hay stablecoin, và luôn ghi rõ mạng đang dùng là mạng thử nghiệm | Giao diện | |
| BR-94 | Dữ liệu từ backend luôn kèm thông tin "đồng bộ tới block nào, lúc nào"; khi chậm quá 2 phút, giao diện cảnh báo | Backend / Giao diện | [44](../offchain/44-api.md) §1.6 |

## 11. Mẫu chính sách

Giao diện đề nghị ba mẫu. Người tạo có thể chỉnh từng tham số trong giới hạn của [30](../onchain/30-contract-spec.md) §3.1. Mọi thời lượng dưới đây được nâng lên mức tối thiểu của mạng nếu thấp hơn.

| Tham số | Đơn giản | **Cân bằng** (mặc định) | Nghiêm ngặt |
|---|---|---|---|
| Ngưỡng `M` | `⌊N/2⌋ + 1` | `⌊N/2⌋ + 1` | `⌊N/2⌋ + 1` |
| Duyệt khoản lớn | tắt | khoản > 30% số dư (`3000`) | khoản > 10% số dư (`1000`) |
| Phiếu cho khoản lớn và đổi luật | — | ⌈2/3⌉ thành viên (`6667`) | tất cả thành viên (`10000`) |
| Thời gian chờ | 1 giờ | 24 giờ | 72 giờ |
| Phủ quyết | tắt | ⌈1/3⌉ thành viên (`3334`) | ⌈1/3⌉ thành viên (`3334`) |
| Thời hạn bỏ phiếu | 3 ngày | 3 ngày | 7 ngày |
| Hạn thực thi | 7 ngày | 7 ngày | 7 ngày |
| Phù hợp | Nhóm bạn thân, khoản nhỏ | Quỹ chuyến đi, quỹ lớp, CLB | Quỹ có số dư lớn |

Ví dụ với quỹ 5 người mẫu Cân bằng: chi ≤ 30% số dư cần 3 phiếu; chi > 30% hoặc đổi luật cần `⌈5 × 0,6667⌉ = 4` phiếu; phủ quyết cần `⌈5 × 0,3334⌉ = 2` người.

## 12. Những gì DFund **không** bảo vệ (phải nói rõ với người dùng)

| Mã | Giới hạn |
|---|---|
| BR-L1 | Một **đa số** đủ phiếu luôn có thể chi tiền của quỹ, kể cả cho chính họ. Thiểu số được bảo vệ bằng thời gian chờ, quyền rời quỹ mang theo phần của mình, và phủ quyết (nếu bật), chứ không phải bằng việc chặn được đa số |
| BR-L2 | Nếu quá nhiều thành viên mất ví hoặc bỏ đi mà không ai thay, quỹ có thể không duyệt được gì nữa. Lối thoát: từng người còn lại rời quỹ, hoặc giải thể nếu còn đủ phiếu |
| BR-L3 | Ví nhúng do nhà cung cấp Privy bảo vệ khóa. Người dùng tin vào Privy và vào tài khoản Google/email của chính mình |
| BR-L4 | Mọi thứ trên chuỗi là công khai: địa chỉ, số tiền, phiếu, tên quỹ, mô tả đề xuất |
| BR-L5 | Tài sản như USDC do một công ty phát hành; công ty đó có thể chặn một địa chỉ. Khi đó khoản chi tới địa chỉ đó sẽ thất bại |
