# 02 — Luật nghiệp vụ tới 15/12

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Luật đã chốt. O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 ([README](README.md) §5) |
| Liên quan | [03 Thiết kế két](03-contract.md) (công thức và hàm), [04 Ví và đăng nhập](04-wallet-auth.md), [05 App](05-app.md) |
| Nguồn trên `main` | `main:docs/product/12-business-rules.md` (BR-), `main:docs/onchain/32-share-accounting.md` |

Tài liệu này phát biểu **luật của sản phẩm tới 15/12** bằng ngôn ngữ nghiệp vụ. Mỗi luật có mã `R-NN` cố định. Thêm luật mới thì nối tiếp số, không đánh số lại.

- **Tầng** cho biết ai bảo đảm luật:
  - **Két**: smart contract bảo đảm. Không ai vượt qua được, kể cả DFund, **nếu mã két không có lỗi**. Két chưa được kiểm toán độc lập ([03](03-contract.md) §13).
  - **Máy chủ**: máy chủ DFund bảo đảm, chỉ cho dữ liệu ngoài chuỗi.
  - **Giao diện**: giao diện bảo đảm để người dùng không thao tác nhầm. Đây không phải biện pháp an ninh.
- **Tính năng** trỏ tới mã ở [README](README.md) §6.
- Cột **`main`** trỏ tới mã BR- trên `main`. "khác" nghĩa là luật tới 15/12 cố ý khác `main`; mỗi chỗ khác có một dòng trong [06 Bảng chỗ lệch](06-gap.md).
- Công thức chính xác, thứ tự kiểm tra và tên lỗi nằm ở [03](03-contract.md). Khi tài liệu này và 03 khác nhau thì **03 đúng**, và tài liệu này phải sửa.

**Ký hiệu trong công thức:**
- `N`: số thành viên hiện tại.
- `M`: ngưỡng duyệt (số phiếu cần cho đề xuất thường).
- `B`: số dư tUSD của két.
- `MC`: ngăn vốn thành viên (tiền góp còn lại).
- `CP = B − MC`: ngăn chung (tiền ủng hộ, tiền gửi thẳng, phần làm tròn).
- `k`: số đơn vị sở hữu của một thành viên; `S`: tổng đơn vị sở hữu.

Ví dụ tính tay dùng 1 tUSD = 1 đơn vị gốc cho dễ đọc. Thật ra tUSD có 6 chữ số thập phân, nên 1 tUSD = 1.000.000 đơn vị gốc.

## 1. Quỹ và mẫu quỹ

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-01 | Mỗi quỹ `SharedFund` là một két riêng do `SharedFundFactory` tạo. Mỗi két giữ đúng một loại tiền (tUSD thử nghiệm), không bao giờ đổi. Két không có quản trị viên, không có nút tạm dừng, không nâng cấp được. Quỹ mới tạo bằng xưởng nào: R-06 | Két | K1–K6 | BR-01, BR-07 |
| R-02 | Mẫu quỹ (Nhóm bạn, CLB) chỉ là **cài đặt sẵn** ở máy chủ và giao diện. Két không lưu mẫu và đối xử với mọi quỹ như nhau. Không chuyển đổi mẫu sau khi tạo (D11) | Máy chủ, Giao diện | — | — |
| R-03 | Màn hình tạo quỹ chọn mẫu bằng **một câu hỏi**: "Tiền bỏ vào còn là của người bỏ, hay cho hẳn?". "Còn là của mình" thì chọn Nhóm bạn: mọi người là thành viên, nút chính là "Góp". "Cho hẳn" thì chọn CLB: thành viên là ban duyệt, người ngoài bấm "Ủng hộ", có luồng yêu cầu chi và báo cáo | Giao diện | — | — |
| R-04 | Quỹ bắt đầu với 2–20 thành viên, không trùng, không có địa chỉ 0 hay địa chỉ tUSD. Người tạo phải có trong danh sách. Sau khi tạo, người tạo **không có quyền gì hơn** thành viên khác | Két | — | BR-02, BR-03 |
| R-05 | Ngưỡng duyệt luôn là đa số tuyệt đối: `⌊N/2⌋ + 1 ≤ M ≤ N`. Ví dụ: `N = 5` thì `M` là 3, 4 hoặc 5 | Két | — | BR-15 |
| R-06 | **Chế độ phao** ([README](README.md) §4). Máy chủ và giao diện tạo mọi quỹ mới, cả hai mẫu, bằng `SharedFundFactory`, **trừ khi bật chế độ phao**. Khi bật phao, quỹ mới tạo bằng xưởng cũ `TreasuryFactory` và **chỉ có mẫu CLB**: `TreasuryFactory` luôn tạo `CommunityTreasury` (`contracts/src/TreasuryFactory.sol:32`), mà két này không cho rời quỹ (`contracts/src/CommunityTreasury.sol:36–41`). Quỹ CLB cũ đã có trên chuỗi luôn đọc và thao tác được | Máy chủ | — | — |

## 2. Thành viên và phiếu

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-10 | **ĐÃ CHỐT O1.** Một thành viên một phiếu, góp bao nhiêu cũng vậy; thành viên góp 0 vẫn có phiếu. Giao diện hiện ai chưa góp và có nút nhắc (R-71). Lý do không tính phiếu theo tiền: người góp 60% sẽ tự chi được một mình. Không đặt mức góp tối thiểu để được bầu: phải đổi két, và ban CLB thường góp 0 nên sẽ không bầu được. Mặt trái phải nói thật: ở Nhóm bạn, người góp 0 vẫn bầu chi tiền của người khác | Két | — | BR-10 |
| R-11 | Thêm thành viên, loại thành viên và thay ví đều phải qua đề xuất được duyệt. Ban duyệt CLB tự thêm, bớt người theo cách này; không có bầu ban (D11) | Két | — | BR-11 |
| R-12 | **ĐÃ CHỐT O8.** Mọi thay đổi thành viên hoặc luật làm **mọi đề xuất chưa kết thúc** chuyển sang "Bị thay thế". Thay đổi gồm: thực thi đề xuất thêm, loại, thay ví, đổi ngưỡng, đổi chính sách, giải thể; **và một người tự rời quỹ**. Muốn tiếp tục thì tạo lại đề xuất và bỏ phiếu lại. Ví dụ: quỹ 5 người, khoản chi 3 triệu đang trong 2 phút chờ. Chi rời quỹ ở giây thứ 30, nên khoản chi bị thay thế. 4 người còn lại tạo lại đề xuất (giờ cần 3 trên 4 phiếu) và chờ lại từ đầu. Cách "chỉ hủy đề xuất mà người rời đã bỏ phiếu" để sau 15/12: tiền đổi khi có người rời (4 người góp 100, khoản chi 200 thì mỗi người gánh 50; D rời mang 100 đi, khoản 200 vẫn chạy thì 3 người còn lại mỗi người gánh khoảng 67), và phải đổi két | Két | K1 | BR-16 |
| R-13 | Thay ví khi mất chìa: quỹ có ít nhất 3 thành viên; cần `N − 1` phiếu (mọi người trừ chủ ví cũ); chờ ít nhất `max(thời gian chờ của quỹ, 3 ngày)`; chủ ví cũ **một mình** phủ quyết được bất kỳ lúc nào trước khi hết thời gian chờ (lúc đang bỏ phiếu hoặc đang chờ). Ghế, đơn vị sở hữu và lịch sử góp chuyển sang ví mới | Két | — | BR-14 |
| R-14 | Khi `N` đổi trong lúc quỹ mở, ngưỡng tự kéo về khoảng R-05: `M ← min(max(M, ⌊N/2⌋ + 1), N)`. Ví dụ: `N = 3, M = 2`, thêm 1 người thì `N = 4, M = 3`; `N = 5, M = 5`, một người rời thì `N = 4, M = 4` | Két | K1 | BR-15 |
| R-15 | Người vào sau không bỏ phiếu được cho đề xuất tạo trước khi họ vào, vì việc thêm họ đã làm đề xuất cũ bị thay thế (R-12) | Két | — | INV-18 |

## 3. Tiền vào và phần sở hữu

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-20 | **Góp:** chỉ thành viên góp được. Góp `x` thì nhận `s` đơn vị sở hữu theo `main:docs/onchain/32` §4.1: khi `S = 0` thì `s = x × 10⁶`; ngược lại `s = ⌊x × S / MC⌋`. Người góp sau không làm thiệt người góp trước | Két | K1 | BR-20 |
| R-21 | **Ủng hộ:** ai cũng ủng hộ được, kể cả người ngoài và thành viên. Tiền ủng hộ vào ngăn chung: không tạo đơn vị sở hữu, không ai mang đi khi rời quỹ, **không lấy lại được**, chỉ ra khỏi két qua đề xuất chi hoặc giải thể | Két | K2 | BR-21 |
| R-22 | Token chuyển thẳng vào địa chỉ két (không qua nút ủng hộ) thuộc ngăn chung. Két không chặn được việc này | Két | K2 | BR-22 |
| R-23 | **ĐÃ CHỐT O15. Khoản chi trừ ngăn chung trước.** Khoản chi `y`, `CP = B − MC` trước khi chi. Ngăn chung mất `min(y, CP)`. Ngăn vốn mất phần còn lại: `y − CP` nếu `y > CP`, ngược lại 0. Trong ngăn vốn, mỗi người mất cùng một tỷ lệ phần của mình (D12). Ví dụ không có ủng hộ: A góp 400, B 400, C 200; chi 900 thì còn A 40, B 40, C 20. Có ủng hộ: §10.1, §10.6. Công thức, bất biến, test: [03](03-contract.md) §5.1 | Két | K1 | BR-23 (khác: [06](06-gap.md) GAP-28) |
| R-24 | **Phần rút** của thành viên là phần của họ trên ngăn vốn: `⌊k × MC / S⌋`. Người giữ đơn vị sở hữu cuối cùng (`k = S`) nhận hết `MC`. Phần rút **không** gồm ngăn chung. Ví dụ (`main:docs/onchain/32` §7.1): A, B, C mỗi người góp 100; quỹ chi 270; A góp thêm 300 và nhận 3000 × 10⁶ đơn vị. B rời nhận **10**. Két cũ trả 55, trong đó 45 là tiền của A | Két | K1 | BR-24 |
| R-25 | Khi ngăn vốn đã bị chi cạn (`MC = 0`, hoặc `S > MC × 10¹²`), lần góp kế tiếp xóa mọi đơn vị sở hữu cũ rồi mới phát hành mới. Phần vốn sót lại chuyển sang ngăn chung. Ví dụ: `main:docs/onchain/32` §7.3 | Két | K1 | BR-26 |
| R-26 | Ứng dụng chỉ xin quyền dùng token (`approve`) **đúng bằng** số tiền góp hoặc ủng hộ, cho đúng địa chỉ két | Giao diện | K1, K2 | BR-28 |
| R-27 | Mẫu Nhóm bạn gợi ý mọi người góp bằng nhau. Trước lần góp đầu tiên, giao diện giải thích cách khoản chi trừ vào phần góp (R-23). Góp bằng nhau thì trừ theo tỷ lệ và chia đều ra cùng kết quả. Ai muốn bao cả nhóm thì dùng "Ủng hộ": tiền ủng hộ được tiêu trước (R-23) | Giao diện | K1 | — |

## 4. Đề xuất và bỏ phiếu

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-30 | Có 7 loại đề xuất: **Chi tiền** (đúng 1 người nhận), Thêm thành viên, Loại thành viên, Đổi ngưỡng, Đổi chính sách, Thay ví, **Giải thể**. Chi cho nhiều người một lúc (K7) không làm tới 15/12 | Két | K6 | khác BR-30 |
| R-31 | Chỉ thành viên tạo được đề xuất, khi quỹ chưa giải thể. Mô tả dài 1–280 byte (giữ như két cũ, `CommunityFund.sol:253`), công khai vĩnh viễn trên chuỗi, không sửa được | Két | — | BR-31, khác BR-32 (1024 byte) |
| R-32 | Người nhận tiền không được là địa chỉ 0, chính két, hay contract tUSD. Ngoài ra người nhận có thể là bất kỳ ai, kể cả người đề xuất (ví dụ hoàn tiền cho người đã ứng trước) | Két | — | BR-33, BR-34 |
| R-33 | **Số phiếu cần được chốt lúc tạo** đề xuất, không đổi về sau dù số dư đổi. Lý do: ở két cũ, số phiếu cần tính lại theo số dư mỗi lần đọc (`CommunityFund.sol:405–406`); chỉ khi đã vào thời gian chờ mới thôi tính lại (`:213–219`). Ví dụ lỗi: một khoản lớn cần 4 phiếu, đã có 3. Có người ủng hộ thêm làm nó thành khoản nhỏ, chỉ cần 3, nên đề xuất tự đủ phiếu mà không có lượt bỏ phiếu nào. Vì không có lượt bỏ phiếu nào làm đủ số, thời gian chờ ở R-40 không bao giờ bắt đầu. Không chốt thì ai ủng hộ tiền cũng làm đổi được số phiếu cần | Két | K3 | BR-35 |
| R-34 | **Duyệt khoản lớn** (khi quỹ bật, `largeSpendBps > 0`): đề xuất chi có `số tiền × 10000 > B × largeSpendBps` (`B` lúc tạo), và **mọi** đề xuất không phải chi tiền, cần `max(M, min(largeThreshold, N))` phiếu. Ví dụ: quỹ 5 người, `M = 3`, `largeSpendBps = 3000`, `largeThreshold = 4`, `B = 10` triệu. Chi 3 triệu cần 3 phiếu (3 × 10000 = 30000, không lớn hơn 10 × 3000 = 30000); chi 3,5 triệu cần 4 phiếu | Két | — | khác BR-36 (`main` dùng tỷ lệ `largeApprovalBps`) |
| R-35 | Mỗi thành viên bỏ tối đa 1 phiếu Đồng ý hoặc Từ chối cho mỗi đề xuất, không đổi được. Người đề xuất không tự có phiếu; giao diện đề nghị "Đồng ý luôn" bằng một giao dịch thứ hai | Két | — | BR-40, BR-41 |
| R-36 | Đủ số phiếu đồng ý thì **được duyệt ngay**, và thời gian chờ bắt đầu (R-40). Khi `N − số phiếu từ chối < số phiếu cần` thì **bị bác ngay**. Hết hạn bỏ phiếu mà chưa có kết quả thì **hết hạn**. Không bỏ phiếu coi như không đồng ý. Hạn bỏ phiếu chọn lúc tạo quỹ, từ 1 giờ tới 30 ngày (giữ như két cũ, `CommunityFund.sol:69–70`) | Két | K3 | BR-42, BR-43, BR-44 |
| R-37 | Người đề xuất hủy được đề xuất của mình khi nó đang bỏ phiếu, đang chờ hoặc đang chờ thực thi | Két | — | BR-37 |

## 5. Thời gian chờ, phủ quyết, thực thi

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-40 | **ĐÃ CHỐT O6.** **Thời gian chờ bắt buộc.** Mọi quỹ có thời gian chờ từ 60 giây tới 14 ngày; không có lựa chọn "không chờ". Chờ bắt đầu **ngay ở phiếu đồng ý làm đủ số**, không cần ai bấm "xếp hàng". Thay ví chờ ít nhất 3 ngày (R-13). Hệ quả: không khoản chi nào ra khỏi két trong cùng lúc với phiếu cuối | Két | K3 | BR-50, BR-51 |
| R-41 | Trong thời gian chờ, mỗi thành viên có thể: rời quỹ và nhận phần rút (R-50); khi đó đề xuất bị thay thế (R-12). Hoặc phủ quyết, nếu quỹ bật (R-42). Hoặc không làm gì. Người đề xuất có thể hủy | Két | K1, K3 | BR-52 |
| R-42 | **Phủ quyết** chỉ có khi quỹ bật (`vetoThreshold > 0`), và chỉ trong thời gian chờ (trước `executableAt`). Mỗi thành viên phủ quyết tối đa 1 lần; người đã bầu đồng ý vẫn phủ quyết được. Đủ `min(vetoThreshold, N)` phủ quyết thì đề xuất bị chặn **vĩnh viễn**. Ngoại lệ (R-13): chủ ví cũ trong đề xuất thay ví phủ quyết một mình được, kể cả khi quỹ tắt phủ quyết, và kể cả khi đề xuất **đang bỏ phiếu** | Két | K3 | khác BR-53 (`main` dùng tỷ lệ `vetoBps`) |
| R-43 | **ĐÃ CHỐT O7.** Hết thời gian chờ thì **bất kỳ địa chỉ nào** cũng thực thi được, kể cả người nhận tiền và người ngoài quỹ. Người bấm không đổi được nội dung. Hôm nay két cũ chỉ cho thành viên đã bầu đồng ý (`CommunityFund.sol:337`, lỗi `NotApprover` ở `:346`). Không có bot hay job tự thực thi: máy chủ không gửi giao dịch tiền (R-74). Khi đề xuất sẵn sàng, ai mở trang cũng thấy nút "Thực thi", kèm thông báo N-04 (R-80) | Két | K4 | BR-54 |
| R-44 | **ĐÃ CHỐT O6.** **Hạn thực thi:** đề xuất phải được thực thi trong **7 ngày** (604.800 giây) kể từ lúc hết thời gian chờ. Quá hạn thì đề xuất hết hiệu lực | Két | K5 | BR-55 (khác: `main` cho mỗi quỹ chọn) |
| R-45 | Mỗi đề xuất thực thi đúng một lần. Két không giữ trước tiền cho đề xuất. Lúc thực thi mà số dư không đủ thì thực thi bị từ chối; đề xuất vẫn chờ và thử lại được trong hạn | Két | K4 | BR-25, BR-56 |
| R-46 | Máy chủ không tự thực thi thay ai. Giao diện nhắc trong app khi đề xuất sẵn sàng thực thi | Máy chủ, Giao diện | K4 | BR-57 |

## 6. Rời quỹ, bị loại, giải thể

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-50 | **Rời quỹ** bất cứ lúc nào khi quỹ chưa giải thể và còn ít nhất 2 thành viên, không cần ai đồng ý. Người rời nhận ngay phần rút (R-24) trong cùng giao dịch. Thành viên cuối cùng không rời được; họ dùng đề xuất giải thể. Đây là "rút tiền" loại (b) của D13 | Két | K1 | BR-12 |
| R-51 | Thành viên **bị loại** nhận phần rút trong cùng giao dịch thực thi. Đa số không loại được ai để giữ tiền của họ. Ở mẫu CLB, người duyệt góp 0 thì bị loại nhận 0 | Két | K1 | BR-13 |
| R-52 | Không có "rút một phần mà vẫn ở lại" (D13). Muốn lấy tiền ra mà vẫn ở lại thì tạo đề xuất chi cho chính mình. Đó là "rút tiền" loại (a) của D13: phải đủ phiếu và qua thời gian chờ | — | — | — |
| R-53 | **ĐÃ CHỐT O2: phương án (a).** **Giải thể** là một đề xuất, cần số phiếu như đổi luật (khoản lớn nếu bật, R-34) và qua thời gian chờ. Đề xuất giải thể **ghi rõ một người nhận ngăn chung**. Khi thực thi, toàn bộ ngăn chung chuyển cho người đó và quỹ đóng vĩnh viễn. Phương án (b), chỉ cho tạo đề xuất giải thể khi ngăn chung bằng 0, chỉ còn là một mục trong danh sách cắt ([07](07-plan.md) §6.1) và chỉ dùng được trước Mốc 2. Nhược của (b): quỹ CLB phải chi hết ngăn chung trước, và tiền ủng hộ tới trong lúc đang bỏ phiếu hoặc đang chờ giải thể về tay người nhận phần cuối cùng. Bỏ phương án (c) (chia ngăn chung cho thành viên): trái R-21 | Két | K6 | khác BR-60, BR-62 |
| R-54 | Sau giải thể: không góp, không ủng hộ, không tạo đề xuất, không bỏ phiếu, không rời quỹ; mọi đề xuất đang mở bị thay thế. Mỗi thành viên tự bấm **"Nhận phần"** và nhận đúng phần rút (R-24). Người nhận cuối cùng lấy hết số dư còn lại, kể cả phần làm tròn và tiền gửi thẳng tới sau khi đóng. Không có hạn chót để nhận | Két | K6 | BR-61, BR-63 |

## 7. Tài khoản và ví

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-60 | Đăng ký và đăng nhập bằng tên đăng nhập + mật khẩu, giữ nguyên trải nghiệm hôm nay. Tên: 3–30 ký tự `[a-zA-Z0-9_]`, máy chủ và giao diện cùng kiểm. Mật khẩu: 8–128 ký tự ASCII in được (hôm nay máy chủ kiểm: `apps/backend/src/passwords.ts:11`, `:18`; `apps/backend/src/auth.ts:48`). Sau A2 máy chủ không thấy mật khẩu, nên luật mật khẩu **chỉ giao diện** bảo đảm ([04](04-wallet-auth.md) §3) | Máy chủ (tên), Giao diện | A1 | khác (`main`: Google qua Privy) |
| R-61 | Chìa (khóa ví) được tạo, khóa và mở khóa **trong trình duyệt**. Máy chủ chỉ cất hộp chìa đã khóa. Máy chủ KHÔNG ĐƯỢC nhận mật khẩu hay chìa ở bất kỳ endpoint nào. Trước khi gửi đăng ký, trình duyệt PHẢI tự mở lại hộp chìa và kiểm ra đúng địa chỉ | Máy chủ, Giao diện | A2 | ADR-004#1 |
| R-62 | **ĐÃ CHỐT O9.** Máy chủ lưu và so **SHA-256 của nửa đầu** kết quả scrypt (`authKey`), không lưu nguyên. Sau khi làm mới (O5), lệnh chuyển dạng ở [04](04-wallet-auth.md) §2.4 chạy trên 0 dòng. Mọi chỗ ghi `password_hash`, kể cả nhập dữ liệu mẫu, PHẢI ghi dạng băm với `hash_version = 2`. Gặp hàng `hash_version ≠ 2` thì từ chối đăng nhập ([04](04-wallet-auth.md) §2.4) | Máy chủ | A2 | — |
| R-63 | Đăng ký mới phải kèm chữ ký của chìa vừa tạo, ký trên một thông điệp do máy chủ cấp theo dạng SIWE ([04](04-wallet-auth.md) §7.2), mục đích `register`. Chữ ký chứng minh người đăng ký cầm chìa của địa chỉ đó | Máy chủ | A2, A3 | INV-31 |
| R-64 | **Xuất chìa:** phải nhập lại mật khẩu; hiện cảnh báo "Ai có chìa này thì điều khiển được ví của bạn"; chìa chỉ hiện trên màn hình, không gửi đi đâu | Giao diện | A4 | — |
| R-65 | Trước khi ký, hộp xác nhận đọc các giá trị trọng yếu **thẳng từ két**, không lấy từ máy chủ. Hộp "Rời quỹ" lấy số tiền từ hàm `previewExit` của két | Giao diện | B5 | BR-91, INV-28 |
| R-66 | **ĐÃ CHỐT O5.** Bàn demo được làm mới hoàn toàn: sao lưu `.demo/`, `pnpm demo:reset`, rồi `pnpm demo`. Không có tài khoản nào tạo trước A2. Tài khoản mẫu do script seed tạo; máy chủ mở chìa của chúng khi nhập dữ liệu mẫu, và mật khẩu của chúng nằm trong `.demo/seed/`. Giao diện ghi rõ "Máy chủ đã từng thấy chìa của tài khoản này" cho các tài khoản đó ([04](04-wallet-auth.md) §11) | Giao diện | A2 | — |
| R-67 | **Tầng 2 (A3).** **Đăng nhập bằng chữ ký ví:** máy chủ cấp một thông điệp dạng SIWE có domain, chainId, nonce dùng một lần, hết hạn sau 5 phút, mục đích `login`. Ví ký, máy chủ kiểm chữ ký và mục đích rồi mở phiên. Chữ ký cho mục đích `register` không dùng để đăng nhập được, và ngược lại | Máy chủ | A3 | INV-31 |
| R-68 | Máy chủ KHÔNG ĐƯỢC trả hộp chìa chỉ dựa vào cookie phiên. Mở khóa và xuất chìa PHẢI kèm `authKey` đúng. Lý do: kẻ trộm cookie sẽ đem hộp về dò mật khẩu offline | Máy chủ | A2, A4 | — |
| R-69 | **ĐÃ CHỐT O12. Tầng 2 (A3).** Đăng nhập bằng chữ ký ví chỉ mở phiên cho địa chỉ **đã có** tài khoản. Không tạo tài khoản mới, không đổi tên hiển thị, trừ khi chạy test. Tạo tài khoản chỉ bằng MetaMask là việc riêng (A6, tầng 2, làm cuối). **A6 đã làm (PR #25, 12/12/2026), theo đường riêng:** challenge mục đích `wallet-register` (`apps/backend/src/testWalletAuth.ts:78–83`; ví đã có tài khoản thì 409 "This wallet already has a DFund account.", `:93–96`), rồi `POST /auth/register-wallet` (`apps/backend/src/auth.ts:207–227`) tạo tài khoản **không có** tên đăng nhập, hộp chìa, salt hay băm (không ghi hàng `password_accounts`) và mở phiên `'wallet'`. `/auth/verify` vẫn chỉ mở phiên cho địa chỉ đã có tài khoản; chưa có thì 404 "This wallet has no DFund account." (`testWalletAuth.ts:157`) | Máy chủ | A3, A6 | — |
| R-83 | **Tầng 3 (A7; ADR-013 PROPOSED; PR #27).** Đăng nhập Google chỉ **mở phiên**. ID token, `sub` và email KHÔNG ĐƯỢC dùng để khóa hay mở hộp chìa (ADR-013 #1). Tài khoản tạo bằng Google vẫn có tên đăng nhập và **mật khẩu ví** theo R-60; hộp chìa khóa bằng mật khẩu ví như A2, và mở khóa vẫn phải kèm `authKey` (R-68). Máy chủ xác minh ID token trước khi tin trường nào (`apps/backend/src/googleAuth.ts:52–90`) và chỉ nhận token mang nonce do chính máy chủ cấp qua `POST /auth/google/nonce`, sống 10 phút, tiêu một lần (`apps/backend/src/auth.ts:134–145`, `:120–126`). Không đặt `GOOGLE_CLIENT_ID` thì các route Google không tồn tại (404) và giao diện ẩn nút Google (`auth.ts:103–104`, `:132`). Nối Google vào tài khoản có sẵn phải kèm `authKey` đúng và không đổi địa chỉ ví (`auth.ts:292–322`) | Máy chủ, Giao diện | A7 | — |

## 8. Ứng dụng ngoài két

| Mã | Luật | Tầng | Tính năng | `main` |
|---|---|---|---|---|
| R-70 | **Mục tiêu góp:** số tiền mục tiêu và hạn chót lưu ở máy chủ. Tiến độ là tổng tiền đã vào két (góp + ủng hộ), **đọc từ két**. Không đạt mục tiêu thì không có hoàn tiền tự động | Máy chủ, Giao diện | M1 | F-B08 |
| R-71 | **Ai đã góp, ai chưa:** đọc từ két (tổng đã góp của từng thành viên). Nút "Nhắc" tạo một thông báo trong app cho người chưa góp. Chỉ nhắc: **không** tự trừ tiền, **không** gửi email. Mỗi người nhắc một người tối đa 1 lần mỗi 24 giờ trong một quỹ | Máy chủ, Giao diện | M2 | F-D04, F-D05 |
| R-72 | Trước khi ủng hộ, hộp xác nhận ghi: "Ủng hộ là cho hẳn, không lấy lại được. DFund không xác minh người đứng sau quỹ." Người ủng hộ phải đánh dấu đồng ý mới ký được (O11, nên có) | Giao diện | K2 | — |
| R-73 | Khi người nhận của một đề xuất chi là thành viên của quỹ, giao diện ghi nhãn "Người nhận là thành viên duyệt". Đây chỉ là dấu hiệu, không phải bằng chứng (O11, có thì tốt). **Đã làm (PR #26, 12/12/2026).** Chữ giao diện: "The recipient is an approving member." (`apps/web/src/recipientNote.ts:4`). Chỗ hiện: dòng báo trên trang đề xuất và danh sách yêu cầu chi, và dòng "Note" trong hộp xác nhận trước khi bỏ phiếu hoặc thực thi, ở cả quỹ CLB cũ và quỹ `SharedFund` (`apps/web/src/pages/Fund.tsx:422–423`, `:712`; `Requests.tsx:290`, `:400`; `Proposal.tsx:196`, `:216`, `:380`; `SharedProposal.tsx:202–204`, `:226`, `:314`; `SharedFund.tsx:739`, `:841`, `:918`). Trước hộp xác nhận ở trang yêu cầu chi, giao diện đọc danh sách thành viên từ chuỗi; đọc lỗi thì báo "Could not read the fund's members from the blockchain. Nothing was signed." (`Requests.tsx:322–333`) | Giao diện | — | BR-34 |
| R-74 | **ĐÃ CHỐT O4.** Máy chủ KHÔNG ĐƯỢC có endpoint nào tạo đề xuất, bỏ phiếu, phủ quyết, hủy, thực thi, góp, ủng hộ, rời quỹ hay nhận phần **cho quỹ `SharedFund`**, kể cả gửi hộ chữ ký (relayer). **Ngoại lệ của chế độ chia sẻ demo:** `/rpc` chuyển tiếp mọi `eth_sendRawTransaction` (R-L7). Ngoại lệ này trái `main:docs/architecture/21-trust-and-boundaries.md:116` và chỉ được có ở chế độ chia sẻ, không bao giờ ở chế độ khác | Máy chủ | — | `main` 44 §7 |
| R-75 | **Sửa 13/12/2026 theo code (PR #23).** Trang `/audit` gọi `sharedFundVersion()` trước (`apps/web/src/pages/Audit.tsx:111`). Với quỹ `SharedFund`, trang chạy **24 phép kiểm** chỉ đọc chuỗi (24 mã khác nhau: `packages/shared/src/sharedAudit.ts:929–1006`; hàm `auditSharedFund` ở `:1047`) và hiện "All N checks passed across … events and … token transfers" khi qua hết (`apps/web/src/components/SharedAuditReport.tsx:74`). Trang quỹ `SharedFund` có liên kết "Run verification" (`apps/web/src/pages/SharedFund.tsx:399–400`). Quỹ CLB cũ vẫn dùng 17 phép kiểm của két cũ. Script `verify:fund` cũng nhận quỹ `SharedFund` (`apps/backend/scripts/verify-fund.ts:41–59`). Phép kiểm chỉ đọc chuỗi; kết quả "qua" không phải kiểm toán | Giao diện | B6 | — |
| R-76 | Luồng yêu cầu chi và báo cáo của mẫu CLB dùng được với quỹ `SharedFund`, giống quỹ CLB cũ | Máy chủ, Giao diện | — | — |
| R-77 | **Loại quỹ** (Nhóm bạn, Du lịch, Từ thiện, Môi trường…) là **chủ đề**: mục đích và giao diện. Loại quỹ KHÔNG đổi luật tiền, KHÔNG lên chuỗi, két không biết nó. Luật tiền chỉ do mẫu quyết (R-02). Mỗi loại gợi ý sẵn một mẫu; người tạo vẫn chọn mẫu bằng câu hỏi ở R-03. Danh sách loại: **ĐÃ CHỐT O13** ([05](05-app.md)) | Máy chủ, Giao diện | — | — |
| R-78 | Nhãn loại quỹ (ví dụ "Từ thiện", "Môi trường") do người tạo tự chọn. DFund KHÔNG xác minh tổ chức hay mục đích đứng sau nhãn. Mọi quỹ mẫu CLB, dù loại gì, đều có hộp xác nhận trước khi ủng hộ (R-72) | Giao diện | K2 | — |
| R-79 | **Ai đặt mục tiêu góp:** chỉ thành viên của quỹ (máy chủ đọc `isMember` từ két) đặt, đổi hoặc bỏ mục tiêu. Ai đăng nhập cũng xem được mục tiêu. Mục tiêu không phải điều kiện của két và không chặn giao dịch nào. API: [05](05-app.md) §7 | Máy chủ, Giao diện | M1 | F-B08 |
| R-80 | **ĐÃ CHỐT O16. Chuông thông báo trong app** cho 4 việc, mã theo `main:docs/offchain/45-notifications.md` §3: **N-01** có đề xuất mới (người nhận: mọi thành viên trừ người đề xuất); **N-03** đề xuất đủ phiếu, bắt đầu thời gian chờ (mọi thành viên); **N-04** đề xuất sẵn sàng thực thi (mọi thành viên); **N-08** có người rời quỹ hoặc bị loại (mọi thành viên còn lại). Chỉ cho quỹ `SharedFund` | Máy chủ, Giao diện | M3 | khác: [06](06-gap.md) GAP-22 |
| R-81 | **Giờ dùng cho đồng hồ và N-04 là giờ thật.** Đồng hồ đếm ngược tính bằng giờ của máy (`Date.now()`) so với `deadline`, `executableAt`, `executionDeadline` đọc từ két, không theo giờ của khối mới nhất, vì Anvil chỉ sinh khối khi có giao dịch. N-04 không có job hẹn giờ: máy chủ tạo N-04 lúc người dùng mở danh sách thông báo, nếu giờ thật đã qua `executableAt`. Ví dụ: `executableAt` = 10:02:00; lúc 10:02:05 chưa có khối mới nào, giao diện vẫn hiện "Sẵn sàng thực thi", và mở chuông lúc đó thì thấy N-04 | Máy chủ, Giao diện | M3, K3 | — |
| R-82 | Thông báo chỉ trong app: không email, không đẩy thông báo ra ngoài, không thêm dịch vụ, khóa hay bí mật mới. Email là tầng 3, cần ADR ([07](07-plan.md) §4.3) | Máy chủ | M3 | — |

## 9. Những gì DFund tới 15/12 không bảo vệ (phải nói rõ)

| Mã | Giới hạn |
|---|---|
| R-L1 | Một **đa số** đủ phiếu luôn chi được tiền của quỹ, kể cả cho chính họ. Thiểu số được bảo vệ bằng thời gian chờ, quyền rời quỹ mang theo phần mình (chỉ với tiền góp), và phủ quyết nếu quỹ bật. Người ủng hộ (ngăn chung) không có lối ra |
| R-L2 | DFund không biết các tài khoản có phải cùng một người hay không. Một người có thể lập quỹ CLB mà cả ban duyệt là nick của mình (O11). DFund chứng minh **tiền đi đâu**, không chứng minh **người đứng sau là người tốt** |
| R-L3 | Máy chủ DFund là bên gửi mã trang web cho trình duyệt. Máy chủ bị chiếm thì có thể sửa trang để lấy chìa khi người dùng nhập mật khẩu. Đây là giới hạn chung của mọi ví chạy trên web (O9) |
| R-L4 | Một người rời quỹ thì khoản chi đang chờ bị thay thế (R-12). Nhưng người đó phải **rời hẳn** quỹ; nhóm còn lại tạo lại đề xuất và bỏ phiếu lại. Kịch bản demo KHÔNG ĐƯỢC cho ai rời một quỹ đang có đề xuất mở; câu hỏi "thời gian chờ để làm gì?" được trả lời bằng lời ([08](08-demo.md) §7, H4, H5) |
| R-L5 | Mọi thứ trên chuỗi là công khai: địa chỉ, số tiền, phiếu, tên quỹ, mô tả đề xuất |
| R-L6 | Lộ cơ sở dữ liệu thì kẻ xấu có hộp chìa đã khóa, nhưng phải dò mật khẩu bằng scrypt mới mở được. Mật khẩu yếu thì dò được |
| R-L7 | Khi chia sẻ demo qua link, trang web đọc chuỗi và gửi giao dịch **qua máy chủ demo**: web gọi `/rpc` (`scripts/demo.mjs:146`), và máy chủ chuyển tiếp mọi `eth_sendRawTransaction` (`apps/backend/src/demoRpc.ts:58–64`; [06](06-gap.md) F21). Vì vậy cả `/audit` lẫn hộp xác nhận trước khi ký đều dựa vào máy chủ đưa dữ liệu đúng. Máy chủ không sửa được giao dịch đã ký, nhưng **có thể giữ lại hoặc làm chậm** nó, ví dụ giữ lệnh rời quỹ của một người cho tới khi khoản chi đang chờ được thực thi. Đây là ngoại lệ của chế độ chia sẻ, trái `main:docs/architecture/21-trust-and-boundaries.md:116` (R-74). Buổi demo chính chạy trên máy, trình duyệt đọc thẳng chuỗi Anvil |
| R-L8 | Luật duyệt khoản lớn xét **từng đề xuất riêng**, theo số dư lúc tạo đề xuất. Chia một khoản lớn thành nhiều khoản nhỏ thì mỗi khoản chỉ cần ngưỡng thường. Thành viên vẫn thấy mọi đề xuất, vẫn bỏ phiếu, và phủ quyết được nếu quỹ bật phủ quyết. Chi tiết và ví dụ số: [03](03-contract.md) §14.1 |
| R-L9 | Sau khi quỹ giải thể, mỗi thành viên tự nhận phần mình (R-54). Ai mất ví thì phần đó nằm lại trong két, không ai lấy được: quỹ đã đóng thì không tạo được đề xuất nào, kể cả thay ví. Muốn tránh, thay ví bị mất (R-13) **trước** khi đề xuất giải thể. Thay ví cần quỹ có ít nhất 3 thành viên, nên quỹ 2 người không tránh được. Chi tiết: [03](03-contract.md) §14.2 |

## 10. Ví dụ chi tiết

Các ví dụ dùng 1 tUSD = 1 đơn vị cho dễ đọc. Công thức chính xác và test tương ứng: [03](03-contract.md) §5, §11.

### 10.1 Trừ vào phần góp và phần rút (R-23, R-24; ĐÃ CHỐT O15)

Quỹ Nhóm bạn 3 người. A góp 400, B góp 400, C góp 200. Ngăn vốn `MC = 1.000`, ngăn chung `CP = 0`. Sau đó một người ngoài ủng hộ 500, rồi quỹ chi 900, rồi C rời quỹ.

| Bước | Số dư | `MC` | `CP` | Phần rút A / B / C |
|---|---|---|---|---|
| Sau khi góp | 1.000 | 1.000 | 0 | 400 / 400 / 200 |
| Một người ngoài ủng hộ 500 | 1.500 | 1.000 | 500 | 400 / 400 / 200 (ủng hộ không vào phần rút) |
| Chi 900. Ngăn chung gánh hết 500, ngăn vốn gánh `900 − 500 = 400` | 600 | 600 | 0 | 240 / 240 / 120 |
| C rời quỹ, nhận 120 | 480 | 480 | 0 | 240 / 240 / — |

Tiền ủng hộ được tiêu trước. Trong ngăn vốn, mỗi người mất cùng một tỷ lệ phần của mình (40%). So với cách chia đều (D12): chi 900 mà không có ủng hộ thì mỗi người gánh 300, mà C chỉ góp 200, nên C âm 100; két không đòi nợ được.

### 10.2 Rời quỹ làm khoản chi đang chờ bị thay thế (R-12, R-41)

Quỹ 5 người, `M = 3`, thời gian chờ 120 giây.

1. Giây 0: A đề xuất chi 3 triệu cho X.
2. Giây 60: A, B, C đồng ý. Phiếu của C là phiếu thứ 3, đủ số, nên thời gian chờ bắt đầu. Đề xuất sẵn sàng thực thi từ giây 180.
3. Giây 90: D không đồng ý khoản chi. D bấm "Rời quỹ" và nhận ngay phần rút của mình.
4. Rời quỹ làm `epoch` tăng, nên khoản chi chuyển sang "Bị thay thế". Từ giây 180 không ai thực thi được nữa.
5. Bốn người còn lại muốn chi tiếp thì tạo đề xuất mới. Lúc này `N = 4`, `M` vẫn là 3. Họ bỏ phiếu lại và chờ lại 120 giây.

Một người rời quỹ chặn được khoản chi đang chờ, nhưng chỉ khi họ **rời hẳn** (R-L4). Nhóm còn lại vẫn chi được nếu đủ phiếu.

### 10.3 Số phiếu cần chốt lúc tạo (R-33, R-34)

Quỹ 5 người, `M = 3`, `largeSpendBps = 3.000`, `largeThreshold = 4`. Số dư 10 triệu.

1. A đề xuất chi 3,5 triệu. Ta có `3,5 × 10.000 = 35.000 > 10 × 3.000 = 30.000`, nên đây là khoản lớn, cần **4** phiếu. Số này được ghi vào đề xuất.
2. A, B, C đồng ý: 3 phiếu, chưa đủ.
3. Một người ngoài ủng hộ 5 triệu, số dư thành 15 triệu. Theo số dư mới thì 3,5 triệu là khoản nhỏ (`35.000 ≤ 45.000`).
4. Két mới: đề xuất **vẫn cần 4**, vẫn đang bỏ phiếu.
5. Nếu két mới tính lại như két cũ (`CommunityFund.sol:405–406`), số phiếu cần tụt về 3. Đề xuất tự thành "đã duyệt" mà không có lượt bỏ phiếu nào. Thời gian chờ chỉ bắt đầu ở phiếu quyết định (R-40), nên nó không bao giờ bắt đầu. Và ai ủng hộ tiền cũng đổi được số phiếu cần.

### 10.4 Thời gian chờ, phủ quyết, hạn thực thi (R-40…R-44)

Quỹ CLB, ban 5 người, `M = 3`, thời gian chờ 120 giây, `vetoThreshold = 2`. Đặt mốc phiếu quyết định là giây 1.000.

| Thời điểm | Trạng thái | Ai làm được gì |
|---|---|---|
| Giây 1.000 (phiếu thứ 3) | Đang chờ | `executableAt = 1.120`; `executionDeadline = 1.120 + 604.800 = 605.920` |
| Giây 1.050 | Đang chờ | D phủ quyết (1/2). Bất kỳ thành viên nào cũng rời quỹ được |
| Giây 1.100 | Đang chờ | E phủ quyết (2/2): đề xuất **bị chặn vĩnh viễn** |

Nếu không ai phủ quyết:

| Thời điểm | Trạng thái | Ai làm được gì |
|---|---|---|
| Giây 1.119 | Đang chờ | Còn phủ quyết được |
| Giây 1.120 | Sẵn sàng thực thi | **Bất kỳ ai** bấm thực thi được, kể cả người nhận. Không còn phủ quyết được |
| Giây 605.919 | Sẵn sàng thực thi | Lần cuối thực thi được |
| Giây 605.920 | Quá hạn thực thi | Không ai thực thi được |

### 10.5 Giải thể (R-53, R-54; ĐÃ CHỐT O2)

Quỹ CLB, ban 3 người, không ai góp. 40 người ủng hộ, mỗi người 250: ngăn chung 10.000. Ban quyết định đóng quỹ và chuyển phần còn lại cho một quỹ khác, ví dụ địa chỉ X.

1. A đề xuất giải thể, ghi người nhận ngăn chung là X.
2. Đề xuất cần số phiếu như đổi luật (R-34), và qua thời gian chờ.
3. Khi thực thi: X nhận 10.000; quỹ đóng; mọi đề xuất khác bị thay thế.
4. Ba người duyệt bấm "Nhận phần" và nhận 0, vì họ không góp. Người cuối cùng nhận nốt số dư còn lại nếu có (R-54).

Người ủng hộ thấy trước X trên đề xuất. Nếu X là ví của chính một người duyệt, giao diện ghi nhãn R-73. Đây chỉ là dấu hiệu, không phải bằng chứng.

### 10.6 Khoản chi khi có tiền ủng hộ (R-23, R-27; ĐÃ CHỐT O15)

**Quỹ CLB.** Ban 5 người, mỗi người góp 100: `MC = 500`. Người ủng hộ góp tổng 9.500: `CP = 9.500`, số dư 10.000. Quỹ chi 5.000: vì `5.000 ≤ 9.500`, ngăn vốn mất 0. Còn `MC = 500`, `CP = 4.500`. Mỗi người trong ban vẫn có phần rút 100.

**Nhóm bạn.** A, B, C mỗi người góp 100: `MC = 300`. D bao bữa ăn: ủng hộ 300, `CP = 300`, số dư 600. Bữa ăn 300 được chi: vì `300 ≤ 300`, ngăn vốn mất 0. Còn `MC = 300`, `CP = 0`. A, B, C mỗi người vẫn có phần rút 100: D bao thật.

Cách này khác BR-23 trên `main` (trừ theo tỷ lệ hai ngăn). Lý do chọn và số so sánh: [06](06-gap.md) GAP-28.
