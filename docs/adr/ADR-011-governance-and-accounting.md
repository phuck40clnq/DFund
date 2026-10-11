# ADR-011: Quản trị và kế toán

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED (mọi điểm). #5, #16, #17 có câu hỏi cần hai thành viên chọn trước khi đóng băng đặc tả (Q-09, Q-14, Q-08) |
| Ngày | 2026-10-09 |
| Người quyết định | Phúc, Long (chờ) |
| Thay thế | ADR-003: G-04, G-05, G-06, G-14, G-18, G-19, G-21, G-23 |
| Liên quan | [30](../onchain/30-contract-spec.md), [31](../onchain/31-state-machines.md), [32](../onchain/32-share-accounting.md), [34](../onchain/34-invariants.md), [12](../product/12-business-rules.md), [50](../security/50-threat-model.md) |

## 1. Bối cảnh

ADR-003 thiết kế quản trị cho MVP với thành viên cố định. Prototype `dev/long` (commit `c4c4af3`, 2026-10-01) mở rộng sang thành viên động, rời quỹ có hoàn tiền, chính sách theo tầng, hàng chờ và phủ quyết, thay ví, chứng từ. Rà soát prototype tìm ra các lỗi thiết kế có thể gây mất tiền:

| # | Lỗi trong prototype | Hậu quả | Mối đe dọa |
|---|---|---|---|
| L-1 | Người rời nhận `số dư × đã góp / tổng đã góp` | Người rời lấy được tiền người khác góp sau khi quỹ đã chi ([32](../onchain/32-share-accounting.md) §1) | TH-46 |
| L-2 | Thời gian chờ mặc định 0 và cần gọi `queue` | Đa số chi ngay trong cùng block; quyền rời quỹ của thiểu số chỉ có trên giấy | TH-49 |
| L-3 | Số phiếu cần cho khoản lớn tính lại theo số dư lúc kiểm tra | Góp thêm tiền để hạ số phiếu cần cho đề xuất của chính mình | TH-48 |
| L-4 | Không có hạn thực thi | Thực thi một quyết định cũ nhiều tháng sau | — |
| L-5 | Tiền gửi thẳng tính chung với vốn | Khi chưa ai có phần, người góp đầu tiên góp 1 đơn vị rồi rời quỹ lấy hết tiền ủng hộ | TH-46 |
| L-6 | Relayer giữ khóa nóng trên backend | Backend ở đường ghi | ADR-002#6 |

ADR này chốt mô hình quản trị và kế toán, đủ để làm nền cho mainnet (ADR-009).

## 2. Tiêu chí (theo thứ tự ưu tiên)

1. **Không ai lấy được tiền của người khác** bằng một thao tác đơn phương (góp, rút, ủng hộ, gửi thẳng).
2. **Thiểu số có thời gian thật để phản ứng** trước mọi khoản chi.
3. **Luật không đổi giữa chừng** một cuộc bỏ phiếu.
4. **Quỹ luôn có lối ra.**
5. **Bề mặt kiểm toán nhỏ:** mỗi cơ chế phải xứng đáng với độ phức tạp nó thêm vào.
6. **Giải thích được** cho người dùng phổ thông.

## 3. Quyết định

| # | G | Quyết định | Nhãn | Chi phí đảo ngược | INV / TH |
|---|---|---|---|---|---|
| 1 | G-27 | Kế toán **hai ngăn**: vốn thành viên (ghi sổ, chia theo đơn vị sở hữu) và phần chung (`số dư − vốn thành viên`). Rời quỹ chỉ rút từ vốn thành viên; giải thể chia cả hai | PROPOSED | Cao | INV-37–42, 45 · TH-46 |
| 2 | G-28 | **Thời gian chờ bắt buộc** cho mọi loại đề xuất, `≥ minTimelock` của mạng, **tự bắt đầu** ở phiếu làm đủ số phiếu cần. Không có bước `queue` | PROPOSED | Cao | INV-33 · TH-49 |
| 3 | G-29 | **Hạn thực thi** `executionDeadline = executableAt + executionWindow`; quá hạn thì `Expired` | PROPOSED | Cao | INV-34 |
| 4 | G-30 | **Số phiếu cần chốt khi tạo** (`required`). Duyệt khoản lớn theo **tỷ lệ** (`largeSpendBps` so với số dư lúc tạo; `largeApprovalBps` theo `N`); mọi đề xuất không phải chi tiền dùng mức khoản lớn khi tính năng bật | PROPOSED | Cao | INV-47 · TH-48 |
| 5 | G-31 | **Phủ quyết thường** trong thời gian chờ, bật/tắt theo chính sách (`vetoBps`), cần `max(1, ⌈N × vetoBps⌉)` người; người đã đồng ý vẫn được phủ quyết (Q-09: giữ hay bỏ) | PROPOSED | Cao | INV-35 · TH-51 |
| 6 | G-32 | **Thay ví**: `N ≥ 3`; cần `N − 1` phiếu; thời gian chờ `≥ max(timelock, recoveryDelay)`; chủ ví bị thay **phủ quyết một mình** được khi đề xuất `Active` hoặc `Timelocked` | PROPOSED | Cao | INV-46 · TH-52 |
| 7 | G-33 | **Giải thể** là một đề xuất; sau đó quỹ đóng vĩnh viễn và mỗi thành viên `claim` phần của mình trên toàn bộ số dư; người cuối nhận hết | PROPOSED | Cao | INV-43, 44 |
| 8 | G-34 | **Ủng hộ có ghi nhận** (`donate`), ai cũng gọi được; tiền vào phần chung, không tạo đơn vị sở hữu | PROPOSED | Cao | INV-45 |
| 9 | G-35 | Đề xuất chi có **1–10 người nhận**, không trùng | PROPOSED | Cao | INV-02 |
| 10 | G-36 | **Chứng từ**: thành viên neo SHA-256 + nhãn vào đề xuất qua sự kiện, ở bất kỳ trạng thái nào | PROPOSED | Cao | INV-50 · TH-56 |
| 11 | G-37 | **Epoch**: mọi thay đổi thành viên, ngưỡng, chính sách, giải thể, **kể cả `leave`**, tăng epoch; mọi đề xuất chưa kết thúc của epoch cũ thành `Superseded` | PROPOSED | Cao | INV-18, 19 · TH-17, TH-50 |
| 12 | G-38 | **Trần số dư** `maxBalance` (tham số bất biến của factory) kiểm tra ở mỗi lần góp và ủng hộ | PROPOSED | Cao | — |
| 13 | G-39 | **Bỏ `voteBySig` và relayer** của prototype | PROPOSED | Vừa | INV-23 |
| 14 | G-40 | **Mô tả** 1–1024 byte, chỉ trong sự kiện; trạng thái lưu `descriptionHash` | PROPOSED | Cao | TH-59 |
| 15 | G-41 | **Một hàm có kiểu cho mỗi loại đề xuất**; nội dung theo loại phát trong `ProposalCreated.payload` | PROPOSED | Cao | — |
| 16 | G-42 | **Người tạo quỹ phải có trong danh sách thành viên** (Q-14) | PROPOSED | Cao | TH-58 |
| 17 | G-15 | **Bất kỳ địa chỉ nào** cũng thực thi được đề xuất `Executable` (Q-08) | PROPOSED | Cao | INV-04 |
| 18 | G-04, G-05 | **Rời quỹ không cần phiếu** khi quỹ mở và `N ≥ 2`; người rời nhận phần rút ngay. **Người bị loại** nhận phần rút trong cùng giao dịch. Sau mỗi thay đổi `N`, `M ← clamp(M, ⌊N/2⌋+1, N)` | PROPOSED | Cao | INV-13, 36, 37 |
| 19 | G-21 | **Người đề xuất hủy được** khi đề xuất `Active`, `Timelocked` hoặc `Executable` | PROPOSED | Cao | INV-16 |
| 20 | G-23 | `N` ban đầu 2–20; khi quỹ mở `N` ∈ [1, 20]; thành viên cuối không rời được mà dùng giải thể | PROPOSED | Cao | INV-17 |
| 21 | G-43 | **Tham số mạng là tham số bất biến của factory**: `minVotingPeriod`, `minExecutionWindow`, `minTimelock`, `recoveryDelay`, `maxBalance`, danh sách tài sản. Testnet dùng giá trị nhỏ để kiểm thử; mainnet dùng giá trị ở [70](../operations/70-environments-and-deployment.md) §3 | PROPOSED | Thấp (factory mới) | — |

Các điểm G-01, G-02, G-03, G-07…G-13, G-16, G-17, G-20, G-22, G-24 (đã giải quyết bằng #8), G-25, G-26 của ADR-003 giữ nguyên.

## 4. Phân tích từng quyết định

### #1 (G-27) Kế toán phần sở hữu

| Phương án | Công bằng khi góp sau chi? | Chặn lấy tiền ủng hộ khi rời? | Chống lạm phát giá? | Độ phức tạp |
|---|---|---|---|---|
| a. Tỷ lệ theo tổng đã góp (prototype) | Không (L-1) | Không (L-5) | — | Thấp |
| b. Chia đều số dư cho thành viên | Không (bỏ qua số tiền góp) | Không | — | Thấp |
| c. Đơn vị sở hữu một ngăn (kiểu ERC-4626, offset ảo) | Có | Không | Có, nhờ offset | Vừa |
| d. **Đơn vị sở hữu hai ngăn** (vốn thành viên ghi sổ + phần chung) | Có | **Có** | **Có, không cần offset** (tiền gửi thẳng không đổi giá) | Vừa |
| e. Không hoàn tiền khi rời | Không áp dụng | Có | — | Thấp, nhưng bỏ quyền rời quỹ: thiểu số mất bảo vệ |

**Chọn d.** Công thức, chứng minh (T1–T7) và test vector ở [32](../onchain/32-share-accounting.md). Chi tiết quan trọng: đặt lại đơn vị sở hữu khi vốn cạn (chặn tràn số), phần vốn sót chuyển vào phần chung; mọi làm tròn có lợi cho quỹ.

### #2, #3 (G-28, G-29) Thời gian chờ và hạn thực thi

| Phương án | Thiểu số kịp phản ứng? | Trải nghiệm | Kết luận |
|---|---|---|---|
| a. Không chờ (Phase 0) | Không | Nhanh nhất | Loại: quyền rời quỹ vô nghĩa |
| b. Chờ tùy chọn, cần `queue` (prototype) | Chỉ khi nhóm tự bật | Thêm một giao dịch | Loại (L-2) |
| c. Chờ chỉ cho khoản lớn, khoản nhỏ chi ngay kèm hạn mức theo ngày | Có với khoản lớn | Nhanh với khoản nhỏ | Loại: thêm sổ hạn mức theo thời gian; nhiều khoản nhỏ vẫn là kẽ hở |
| d. **Chờ bắt buộc cho mọi đề xuất, tự bắt đầu, có tối thiểu theo mạng** | **Luôn có** | Mọi khoản chi chậm ít nhất `minTimelock` | **Chọn** |

Lý do chấp nhận trễ: với nhóm người quen, khoản chi điển hình là hoàn tiền cho người đã ứng (GD-01), nên chờ vài giờ tới một ngày chấp nhận được. Thông báo N-03, N-04 giữ trải nghiệm trơn tru. Hạn thực thi tính từ `executableAt` (không phải từ hạn bỏ phiếu như Phase 0) để cửa sổ thực thi luôn có độ dài cố định sau khi chờ xong.

### #4 (G-30) Số phiếu cần

| Phương án | Kết luận |
|---|---|
| a. Một ngưỡng duy nhất | Đơn giản, nhưng khoản rất lớn và khoản rất nhỏ cùng ngưỡng |
| b. Tính lại theo số dư hiện tại (prototype) | Loại: L-3, và kết quả của đề xuất thay đổi theo thời gian |
| c. **Chốt khi tạo, theo tỷ lệ** | **Chọn**: xác định, kiểm chứng được, không thao túng được bằng góp tiền |

Kẽ hở đã biết: chia một khoản lớn thành nhiều khoản nhỏ tạo cùng lúc. Chấp nhận, vì mỗi khoản nhỏ vẫn cần đa số tuyệt đối và vẫn qua thời gian chờ (#2): thiểu số vẫn rút được phần mình.

### #5 (G-31) Phủ quyết

- **Giữ:** phủ quyết là kênh duy nhất để đổi ý khi có thông tin mới sau khi bỏ phiếu (địa chỉ nhận sai, báo giá khác), và cho thiểu số đủ lớn quyền chặn mà không phải rời quỹ.
- **Bỏ:** giảm bề mặt kiểm toán (một trạng thái, một hàm, một bộ đếm); đổi ý vẫn làm được bằng hủy (của người đề xuất) và rời quỹ.
- **Khuyến nghị: giữ**, nhưng mặc định tắt ở mẫu "Đơn giản". Phủ quyết của chủ ví (#6) giữ trong mọi trường hợp. Rủi ro TH-51 (thiểu số chặn mọi thứ) được chấp nhận vì đây là lựa chọn của nhóm khi tạo quỹ, và rời quỹ luôn còn.

### #6 (G-32) Thay ví

Mất ví là chuyện thường gặp với người dùng phổ thông; không có khôi phục thì phần của họ kẹt vĩnh viễn và ngưỡng có thể không đạt được nữa. Nhưng khôi phục cũng là đường tấn công: `N − 1` người thông đồng "thay ví" một người đang hoạt động để chiếm phần của họ.

| Biện pháp | Chặn được gì |
|---|---|
| Cần **mọi người khác** (`N − 1`) | Một nhóm nhỏ không tự làm được |
| `N ≥ 3` | Một người không thay được người kia |
| Thời gian chờ ≥ `recoveryDelay` (mainnet: 7 ngày) | Chủ ví có thời gian phát hiện |
| Chủ ví phủ quyết một mình, cả khi đang bỏ phiếu | Chủ ví còn giữ ví luôn chặn được |
| Thông báo bắt buộc N-07 | Chủ ví được báo qua email, không chỉ trong ứng dụng |

Rủi ro còn lại (chủ ví không xem thông báo suốt 7 ngày, trong khi mọi người khác thông đồng) được chấp nhận và nói rõ (TH-52).

### #7 (G-33) Giải thể

Không có giải thể thì quỹ chỉ "kết thúc" bằng cách chi hết, và thành viên cuối cùng (không rời được) bị kẹt với phần chung. Giải thể dùng chung công thức đơn vị sở hữu (#1) nên không thêm luật chia mới. Rút kiểu kéo (`claim` từng người) tránh vòng lặp chuyển tiền cho mọi người trong một giao dịch.

### #11 (G-37) Epoch thay cho chốt danh sách theo từng đề xuất

| Phương án | Kết luận |
|---|---|
| a. Chốt `N` và người được bầu theo từng đề xuất (Phase 0 P1) | Cần ghi thời điểm vào quỹ của từng người, tính lại "không thể đủ phiếu" khi người đã bầu rời đi; phức tạp |
| b. **Epoch: mọi thay đổi làm đề xuất mở bị thay thế** | Đơn giản; bất biến rõ (INV-19); cái giá là phải bỏ phiếu lại |

Cái giá được chấp nhận: thay đổi thành viên hiếm; mỗi người chỉ rời được một lần (TH-50); giao diện có "Tạo lại với nội dung cũ" (F-E09). `leave` cũng tăng epoch vì `N` đổi; nếu không, phiếu của người đã rời vẫn được tính trên một tập thành viên đã khác.

### #12 (G-38) Trần số dư

Không tốn gì trên testnet (`2²⁵⁶ − 1`), nhưng là công cụ bắt buộc cho ra mắt mainnet có giới hạn (ADR-009#5). Vì contract không nâng cấp được, cơ chế phải có từ phiên bản 1.

### #16 (G-42) Người tạo là thành viên

- **Bắt buộc (như prototype, khuyến nghị):** người tạo ít nhất cũng là một thành viên; giảm quỹ rác do người ngoài tạo với địa chỉ nạn nhân (TH-58).
- **Không bắt buộc (Phase 0):** cho phép một người lập quỹ thay nhóm. Người tạo không có quyền gì nên không có rủi ro về tiền.
- **Khuyến nghị: bắt buộc**, vì nó khớp luồng bản nháp và chặn một dạng lạm dụng rẻ.

### #17 (G-15) Ai thực thi

- **Bất kỳ ai (khuyến nghị):** người nhận tự nhận tiền; không phụ thuộc một người; sau thời gian chờ, kết quả đã cố định nên người bấm không đổi được gì; mở đường cho tiến trình tự động không có quyền (cần ADR riêng).
- **Chỉ người đã đồng ý (như prototype):** "người phản đối không phải bấm chi". Không thêm an toàn; người nhận ngoài quỹ không tự nhận được.

## 5. Hệ quả

- Máy trạng thái có chín trạng thái ([31](../onchain/31-state-machines.md)), ba cờ lưu trữ, các mốc thời gian lưu một lần.
- Contract lớn hơn Phase 0 nhưng **nhỏ hơn về rủi ro** so với prototype: bỏ `voteBySig`, bỏ chính sách nén trong `uint256`, bỏ `queue`.
- Mọi khoản chi chậm ít nhất `minTimelock`. Đây là đánh đổi có chủ đích.
- Các bất biến mới INV-33…47 và mối đe dọa TH-46…52 được thêm vào [34](../onchain/34-invariants.md) và [50](../security/50-threat-model.md).

## 6. Kiểm chứng

- Test vi sai công thức tiền với mô hình tham chiếu ([60](../quality/60-testing.md) §3.7); test tái hiện L-1 và L-3 ([60](../quality/60-testing.md) §3.8).
- Ma trận chuyển trạng thái 9 × 9 và test biên thời gian.
- Hai thành viên cùng đi qua [31](../onchain/31-state-machines.md) và [32](../onchain/32-share-accounting.md) trước khi đóng băng đặc tả.
- Bằng chứng beta về độ dài thời gian chờ chấp nhận được (GD-02).

## 7. Phương án cho tương lai

Chế độ "không hoàn vốn khi rời" cho quỹ từ thiện; ủy quyền phiếu; chi theo đợt; phiếu đổi được trong lúc đang bỏ phiếu. Mỗi thứ cần factory phiên bản mới.

## 8. Nhật ký thay đổi

- 2026-10-09: tạo (PROPOSED).
