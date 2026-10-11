# 34 — Bất biến

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [30](30-contract-spec.md), [31](31-state-machines.md), [32](32-share-accounting.md), [50 Mô hình đe dọa](../security/50-threat-model.md), [60 Kiểm thử](../quality/60-testing.md) |

Bất biến là tính chất **luôn đúng**, với mọi chuỗi thao tác, mọi người gọi và mọi thời điểm. Đây là định nghĩa "đúng" của DFund: một thay đổi làm sai bất kỳ bất biến nào là lỗi, dù mọi test khác vẫn qua.

- **Số hiệu ổn định.** INV-01…INV-32 giữ nguyên số của bộ thiết kế Phase 0; một số được cập nhật nghĩa (ghi rõ ở cột cuối). INV-33 trở đi là bất biến mới. Không đánh số lại.
- **Nơi bảo đảm:** `C` contract · `I` indexer · `B` backend · `D` ràng buộc CSDL · `F` frontend · `R` rà soát mã/cấu hình.
- **Loại test:** `U` đơn vị · `S` ma trận chuyển trạng thái · `Z` fuzz · `V` bất biến có handler (stateful fuzz) · `A` đối kháng · `D` vi sai (so với mô hình tham chiếu) · `IT` tích hợp · `E2E` đầu cuối · `M` rà soát thủ công/công cụ tĩnh.

## 1. Giữ tiền

| ID | Phát biểu chính xác | Bảo đảm | Test | Thay đổi so với Phase 0 |
|---|---|---|---|---|
| INV-01 | **Chỉ ra theo luật.** Tài sản rời quỹ chỉ qua: (a) `Payout` khi thực thi `Spend`; (b) `MemberExited` khi `leave`, thực thi `RemoveMember` hoặc `claim`. Tổng token rời quỹ = `totalPaidOut + totalExitPaid` | C, R | V (sổ ma), M (không có lời gọi `transfer` nào khác) | Thêm đường (b) |
| INV-02 | **Chi đúng nội dung.** Thực thi `Spend` chuyển đúng các cặp `(recipient, amount)` đã lưu khi tạo, theo đúng thứ tự, không hơn không kém | C | U, V | Nhiều người nhận |
| INV-03 | **Thực thi một lần.** Mỗi đề xuất có `executed = true` tối đa một lần và không bao giờ trở về `false` | C | S, V, A | |
| INV-04 | **Phải đủ điều kiện.** `execute(id)` chỉ thành công khi `state(id) = Executable` trong block đó | C | S, V | `Executable` thay cho `Approved` |
| INV-05 | **Đủ số dư.** Thực thi `Spend` khi `B < totalAmount` revert và không đổi trạng thái nào | C | U, S | |
| INV-06 | **Không có quyền đặc biệt.** Không địa chỉ nào (người triển khai, factory, người tạo quỹ, backend) có quyền vượt bảng quyền ở [21](../architecture/21-trust-and-boundaries.md) §2 | C, R | M (liệt kê hàm), A | |
| INV-07 | **Mã không đổi.** Không proxy, `delegatecall`, `selfdestruct`, lời gọi tùy ý, `receive`/`fallback` | C, R | M, Slither, Aderyn | Thêm `receive`/`fallback` |

## 2. Quản trị

| ID | Phát biểu chính xác | Bảo đảm | Test | Thay đổi |
|---|---|---|---|---|
| INV-08 | **Chỉ thành viên.** `contribute*`, `propose*`, `vote`, `veto`, `leave`, `claim`, `attachEvidence` chỉ thành công khi người gọi là thành viên; `cancel` chỉ khi người gọi là `proposer`; `execute` và `donate` mở cho mọi người | C | U, S, A | Ma trận mới |
| INV-09 | **Một phiếu, không đổi.** Với mỗi `(id, member)`, `voteOf` chuyển từ `None` sang `Yes` hoặc `No` tối đa một lần và không đổi nữa | C | U, V, A | |
| INV-10 | **Đếm phiếu khớp.** `approvals` và `rejections` của mỗi đề xuất bằng số bản ghi `Yes` và `No` của nó, và `approvals + rejections ≤ N` của epoch tạo đề xuất | C | V | |
| INV-11 | **Đề xuất không sửa được.** `kind`, `proposer`, dữ liệu theo loại, `descriptionHash`, `epoch`, `required`, `createdAt`, `votingDeadline` không bao giờ đổi sau khi tạo; `approvedAt`, `executableAt`, `executionDeadline` được ghi tối đa một lần | C | V (so với ảnh chụp lúc tạo) | Thêm các mốc |
| INV-12 | **Luật không đổi ngầm.** `M`, chính sách và tập thành viên chỉ đổi qua: thực thi đề xuất đúng loại, `leave`, hoặc `claim` (khi đã đóng); và mọi thay đổi như vậy làm các đề xuất đang mở thành `Superseded` (INV-19) | C | V, U | Có đổi luật bằng phiếu |
| INV-13 | **Ngưỡng hợp lệ.** Khi quỹ mở: `1 ≤ N ≤ 20` và `majority(N) ≤ M ≤ N`. Với mọi đề xuất: `majority(N_p) ≤ required ≤ N_p`, trong đó `N_p` là `N` lúc tạo (`ReplaceMember`: `required = N_p − 1`, `N_p ≥ 3`) | C | Z, V | Thêm `required` |
| INV-14 | **Cửa sổ bỏ phiếu.** Phiếu chỉ được ghi khi `state = Active` | C | S (bảng biên 31 §2.6) | |
| INV-15 | **Trạng thái kết thúc là vĩnh viễn.** Khi `state(id)` ∈ {`Executed`, `Rejected`, `Expired`, `Cancelled`, `Vetoed`, `Superseded`}, nó không bao giờ đổi | C | V (ghi trạng thái kết thúc đầu tiên và kiểm tra mãi) | Thêm 2 trạng thái |
| INV-16 | **Hủy có giới hạn.** `cancel` chỉ thành công khi người gọi là `proposer` và `state ∈ {Active, Timelocked, Executable}` | C | S | Mở rộng từ "chỉ khi PENDING" (G-21) |
| INV-17 | **Tập thành viên đúng dạng.** Không trùng, không có địa chỉ 0; `members()` và `isMember` khớp nhau; `N ∈ [1, 20]` khi mở, `N ∈ [0, 20]` khi đã đóng | C | Z, V | |
| INV-18 | **Người vào sau không bầu đề xuất cũ.** Thành viên được thêm sau khi đề xuất `p` được tạo không bao giờ ghi được phiếu cho `p` | C | S, V | Bảo đảm qua epoch |
| INV-19 | **Kỷ luật epoch.** Trong cùng một giao dịch, nếu `N`, `M`, chính sách hoặc `closed` (từ `false` sang `true`) đổi thì `epoch` tăng đúng 1 (ngoại lệ: `claim` khi đã đóng). Một đề xuất chỉ thực thi được khi `p.epoch = epoch` | C | V | Thay "membership version" |

## 3. Kế toán

| ID | Phát biểu chính xác | Bảo đảm | Test | Thay đổi |
|---|---|---|---|---|
| INV-20 | **Phủ số dư.** `B ≥ totalContributed + totalDonated − totalPaidOut − totalExitPaid`; dấu bằng khi không có tiền gửi thẳng | C | V | Thêm ủng hộ, rút |
| INV-21 | **Tổng góp khớp.** `Σ contributedBy[a]` trên mọi địa chỉ `= totalContributed` | C | V (tổng ma) | |
| INV-22 | **Nhận đúng số tiền.** Mỗi `contribute*`/`donate` thành công làm `B` tăng đúng `amount` | C | U, A (token thu phí trong test) | |
| INV-40 | **Tổng đơn vị sở hữu.** `Σ sharesOf[m]` trên thành viên hiện tại `= totalShares`; địa chỉ không phải thành viên có `sharesOf = 0` | C | V | Mới |
| INV-41 | **Vốn thành viên không vượt số dư.** `memberCapital ≤ B` | C | V, D | Mới |
| INV-42 | **Không đơn vị thì không vốn.** `totalShares = 0 ⇒ memberCapital = 0` | C | V | Mới |
| INV-37 | **Rút công bằng.** Với mọi lần `MemberExited` có lý do `Left` hoặc `Removed`: `payout ≤ k × MC / S` (giá trị trước khi rút), và giá trị mỗi đơn vị sở hữu của người ở lại không giảm | C | V, D | Mới |
| INV-38 | **Góp không làm thiệt người khác.** Sau `contribute` (không đặt lại), giá trị phần của mọi thành viên khác không giảm | C | V, D | Mới |
| INV-39 | **Chi theo tỷ lệ.** Khi thực thi `Spend` tổng `y` từ số dư `B`, `memberCapital` giảm đúng `min(MC, ⌈y × MC / B⌉)` | C | U, D | Mới |
| INV-45 | **Bảo vệ phần chung.** `leave` và thực thi `RemoveMember` không làm giảm `B − memberCapital` | C | V | Mới |
| INV-44 | **Giải thể chia hết.** Sau khi thành viên cuối cùng `claim`, `B = 0` (trừ khi có tiền gửi thẳng tới sau đó) | C | V, U | Mới |

## 4. Thời gian và bảo vệ thiểu số

| ID | Phát biểu chính xác | Bảo đảm | Test | Thay đổi |
|---|---|---|---|---|
| INV-33 | **Luôn có thời gian phản ứng.** Với mọi đề xuất đã thực thi: `block.timestamp lúc thực thi ≥ approvedAt + minTimelock`, và với `ReplaceMember`: `≥ approvedAt + recoveryDelay` | C | S, V | Mới |
| INV-34 | **Hạn thực thi là thật.** Không thực thi nào xảy ra khi `now ≥ executionDeadline` | C | S | Mới |
| INV-35 | **Phủ quyết là thật.** Một đề xuất có `vetoed = true` không bao giờ thực thi; mỗi thành viên phủ quyết thường tối đa một lần; `vetoes ≤ N` | C | S, V | Mới |
| INV-36 | **Lối ra luôn mở.** Khi quỹ mở và `N ≥ 2`, `leave()` của một thành viên chỉ revert nếu việc chuyển token của chính tài sản thất bại; không trạng thái đề xuất nào chặn được nó | C | V (handler gọi `leave` ở mọi trạng thái) | Mới |
| INV-43 | **Đóng là vĩnh viễn.** Khi `closed = true`: mọi `contribute*`, `donate`, `propose*`, `leave` revert; `vote`/`veto`/`execute` không thành công (đề xuất đều `Superseded`); `epoch` không đổi nữa | C | S, V | Mới |
| INV-46 | **Khôi phục không cướp được ví đang hoạt động.** Một đề xuất `ReplaceMember` nhắm vào `X` không bao giờ thực thi nếu `X` đã gọi `veto` trước `executableAt` | C | S, A | Mới |
| INV-47 | **Số phiếu cần đúng công thức.** `required` của mỗi đề xuất bằng đúng kết quả [30](30-contract-spec.md) §5.4.2 tính với `B`, `N`, `M` và chính sách lúc tạo | C | U, D | Mới |

## 5. Off-chain

| ID | Phát biểu chính xác | Bảo đảm | Test | Thay đổi |
|---|---|---|---|---|
| INV-23 | **Backend không có khóa quyền lực.** Không máy chủ DFund nào giữ khóa riêng có thể ký cho một thành viên hoặc là thành viên của một quỹ; tính năng ký phía máy chủ của nhà cung cấp ví tắt; không mã backend nào gọi hàm ghi của `FundFactory` hay `CommunityFund`. Khóa duy nhất được phép là khóa faucet testnet (nếu dùng), chỉ gửi ETH | R, B | M (danh sách khóa ở 21 §5), kiểm tra CI | Bỏ relayer của prototype |
| INV-24 | **Mô hình đọc là bản phái sinh.** Chỉ indexer ghi bảng `chain_*`; xóa rồi dựng lại cho kết quả tương đương | I, R | IT (dựng lại và so sánh) | |
| INV-25 | **Index đúng một lần.** Mỗi log `(chain_id, tx_hash, log_index)` được áp dụng tối đa một lần; con trỏ tiến cùng giao dịch CSDL với các phép chiếu | D, I | IT (chạy lại một khoảng; dừng giữa lô) | |
| INV-26 | **Nguồn sự kiện chính danh.** Indexer chỉ nhận sự kiện từ factory có trong manifest, và sự kiện quỹ chỉ từ địa chỉ mà factory đó đã công bố qua `FundCreated` | I | IT (contract giả phát sự kiện giống hệt) | |
| INV-27 | **Không số thực cho tiền.** `uint256` / `NUMERIC(78,0)` / chuỗi số thập phân / `bigint`; chỉ đổi sang đơn vị hiển thị ở rìa giao diện | B, D, F, R | U, luật lint | |
| INV-28 | **Xác nhận trước khi ký.** Màn hình xin chữ ký hiển thị các giá trị liệt kê ở [47](../offchain/47-frontend.md) §5, đọc trực tiếp từ chuỗi | F | Test thành phần với backend giả trả dữ liệu sai | Danh sách theo từng thao tác |
| INV-29 | **Cấp quyền đúng số tiền.** Ứng dụng chỉ xin `approve`/`permit` đúng bằng số tiền góp, cho đúng địa chỉ quỹ | F | U, E2E | Thêm permit |
| INV-30 | **Liên kết bản nháp xác thực.** Một bản nháp chỉ liên kết với một quỹ khi `FundCreated.externalRef = mã bản nháp` và `FundCreated.creator = ví đã liên kết của người tạo bản nháp`; nếu nhiều quỹ khớp, quỹ đầu tiên (theo block, log index) thắng | B, I | IT | |
| INV-31 | **Bằng chứng sở hữu ví.** Một ví chỉ được liên kết với người dùng qua chữ ký SIWE hợp lệ trên nonce dùng một lần, chưa hết hạn, gắn với domain và chain của DFund. Liên kết không đổi được qua API | B, D | U, IT (phát lại, hết hạn, sai domain) | |
| INV-32 | **DevSigner cách ly.** Mã DevSigner không có trong bản build triển khai, và từ chối ký nếu `chainId ≠ 31337` | F, R | Kiểm tra build trong CI, U | |
| INV-48 | **Phạm vi tài trợ gas.** Chính sách tài trợ chỉ trả gas cho lời gọi tới: factory trong manifest; địa chỉ có `isFund = true`; `approve`/`permit` của tài sản được hỗ trợ với `spender` là một quỹ chính danh | R, B | IT, kiểm tra cấu hình | Mới |
| INV-49 | **Danh sách quỹ trung thực.** Ứng dụng chỉ đưa một quỹ vào "Quỹ của tôi" khi quỹ chính danh và ví của người dùng là thành viên hiện tại theo mô hình đọc. Quỹ không liên kết với bản nháp nào mà người dùng đã nhận lời mời được gắn nhãn "Quỹ bạn chưa xác nhận tham gia" | B, F | IT | Mới |
| INV-50 | **Chứng từ khớp mới báo khớp.** Giao diện chỉ hiển thị "Khớp" khi SHA-256 tính trong trình duyệt bằng một `digest` của `EvidenceAttached` cho đúng đề xuất đó | F | U, E2E (tệp bị tráo) | Mới |
| INV-51 | **Thông báo đúng sự thật.** Thông báo về sự kiện chuỗi chỉ được tạo từ sự kiện đã được indexer xác nhận, và không trùng: khóa duy nhất `(user, loại, chain_id, tx_hash, log_index)` | B, D | IT | Mới |
| INV-52 | **Suy ra trạng thái đồng nhất.** Hàm tính trạng thái off-chain cho cùng kết quả với `state(id)` trên mọi đầu vào | I, F | D (so sánh vi sai với contract trên Anvil) | Mới |
| INV-53 | **Không tự đưa dữ liệu cá nhân lên chuỗi.** Ứng dụng không tự chèn tên hiển thị, email hay dữ liệu hồ sơ vào giao dịch hoặc sự kiện. Văn bản do người dùng nhập (tên quỹ, mô tả) đi kèm cảnh báo rằng nó công khai vĩnh viễn | F, R | M, E2E | Mới |

## 6. Ánh xạ tới các bảo đảm sản phẩm

| Bảo đảm (xem [00](../00-overview.md) §4) | Bất biến |
|---|---|
| Không ai chi tiền nếu không đủ phiếu theo luật quỹ | INV-01, 03, 04, 06, 07, 08, 13, 19 |
| Thiểu số luôn có thời gian rút phần trước khi bị chi | INV-33, 36, 37 |
| Rút phần không lấy của ai, không bị ai lấy | INV-37, 38, 39, 40, 41, 42, 45 |
| Mất ví vẫn khôi phục được, nhưng không bị cướp ghế | INV-46, 33 |
| Luật không đổi giữa chừng một cuộc bỏ phiếu | INV-11, 12, 18, 19 |
| Quỹ luôn có lối ra | INV-36, 43, 44 |
| Backend không có quyền với tiền | INV-23, 28, 48 |
| Mọi thứ kiểm chứng được từ chuỗi | INV-24, 26, 30, 50, 52 |

## 7. Thay đổi một bất biến

Bất biến chỉ đổi qua ADR, vì nó định nghĩa "đúng". Thêm bất biến mới luôn được khuyến khích. Nới lỏng một bất biến cần cả hai thành viên đồng ý và ghi vào [ADR](../adr/README.md) liên quan.
