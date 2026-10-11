# 31 — Máy trạng thái on-chain

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-011](../adr/ADR-011-governance-and-accounting.md) |
| Liên quan | [30 Đặc tả contract](30-contract-spec.md), [33 Sự kiện và lỗi](33-events-and-errors.md), [34 Bất biến](34-invariants.md), [43 Indexer](../offchain/43-indexer.md) §7 |

Tài liệu này là nguồn duy nhất cho **trạng thái** của đề xuất, quỹ và thành viên, và cho **thuật toán** suy ra trạng thái. Indexer và giao diện PHẢI cài đặt lại đúng thuật toán ở §2.3 khi cần hiển thị trạng thái mà không gọi chuỗi. Hai cài đặt được kiểm thử chéo với nhau (xem [60 Kiểm thử](../quality/60-testing.md) §4).

## 1. Nguyên tắc

1. **Chỉ lưu những gì không suy ra được.** Contract lưu các mốc (`approvedAt`, `executableAt`, `executionDeadline`), bộ đếm phiếu và ba cờ kết thúc (`executed`, `cancelled`, `vetoed`). Các trạng thái còn lại được suy ra trong `state(id)` từ dữ liệu lưu trữ, `epoch` hiện tại, `N` và `now`.
2. **Hết hạn không có giao dịch.** `Expired` và `Executable` xảy ra chỉ vì thời gian trôi; không có sự kiện nào cho chúng.
3. **Trạng thái kết thúc không bao giờ đổi.** Khi đã ở `Executed`, `Cancelled`, `Vetoed`, `Rejected`, `Expired` hoặc `Superseded`, `state(id)` trả về cùng giá trị mãi mãi (INV-15).
4. **Một epoch, một bộ luật.** Trong một epoch, `N`, `M` và chính sách không đổi. Mọi thay đổi chúng đều tăng epoch, và đề xuất của epoch cũ chuyển sang `Superseded`.

## 2. Đề xuất

### 2.1 Các trạng thái

| Giá trị | Tên | Nghĩa | Kết thúc? |
|---|---|---|---|
| 0 | `Active` | Đang bỏ phiếu | Không |
| 1 | `Rejected` | Không còn khả năng đủ phiếu | Có |
| 2 | `Expired` | Hết thời hạn bỏ phiếu khi chưa được duyệt, **hoặc** hết hạn thực thi khi chưa được thực thi | Có |
| 3 | `Timelocked` | Đã được duyệt, đang trong thời gian chờ | Không |
| 4 | `Executable` | Đã hết thời gian chờ, còn trong hạn thực thi | Không |
| 5 | `Executed` | Đã thực thi | Có |
| 6 | `Cancelled` | Người đề xuất đã hủy | Có |
| 7 | `Vetoed` | Bị phủ quyết | Có |
| 8 | `Superseded` | Luật hoặc thành viên của quỹ đã đổi sau khi tạo, hoặc quỹ đã giải thể | Có |

### 2.2 Dữ liệu lưu cho mỗi đề xuất (liên quan đến trạng thái)

| Trường | Kiểu | Ghi khi |
|---|---|---|
| `epoch` | `uint32` | Tạo: epoch hiện tại |
| `required` | `uint32` | Tạo: theo [30](30-contract-spec.md) §6.3 |
| `createdAt` | `uint64` | Tạo: `now` |
| `votingDeadline` | `uint64` | Tạo: `now + votingPeriod` |
| `approvals`, `rejections` | `uint32` | Mỗi phiếu |
| `approvedAt` | `uint64` | Phiếu làm `approvals = required`: `now`. Mặc định 0 |
| `executableAt` | `uint64` | Cùng lúc với `approvedAt`: `approvedAt + delay(kind)` |
| `executionDeadline` | `uint64` | Cùng lúc với `approvedAt`: `executableAt + executionWindow` |
| `vetoes` | `uint32` | Mỗi lần phủ quyết thường |
| `executed`, `cancelled`, `vetoed` | `bool` | Khi thực thi, hủy, đủ phủ quyết |

`delay(kind) = max(policy.timelock, recoveryDelay)` nếu `kind = ReplaceMember`, ngược lại `policy.timelock`. Chính sách dùng ở đây là chính sách **tại thời điểm được duyệt**, và nó cũng chính là chính sách lúc tạo, vì mọi thay đổi chính sách đều tăng epoch.

### 2.3 Thuật toán `state(id)` (chuẩn)

```
function state(id):
    yêu cầu id < proposalCount, nếu không revert UnknownProposal()
    p ← proposals[id]
    nếu p.executed:            trả Executed
    nếu p.cancelled:           trả Cancelled
    nếu p.vetoed:              trả Vetoed
    nếu p.epoch ≠ epoch:       trả Superseded
    nếu p.approvedAt ≠ 0:
        nếu now < p.executableAt:        trả Timelocked
        nếu now < p.executionDeadline:   trả Executable
        trả Expired
    nếu N − p.rejections < p.required:   trả Rejected
    nếu now ≥ p.votingDeadline:          trả Expired
    trả Active
```

Thứ tự kiểm tra là **một phần của đặc tả**:
- Ba cờ kết thúc đứng trước `Superseded`. Một đề xuất đã thực thi rồi mới tăng epoch (ví dụ `AddMember`) vẫn hiển thị `Executed`.
- `Superseded` đứng trước mọi điều kiện thời gian. Một đề xuất đang chờ mà luật đổi thì không bao giờ thực thi được.
- `Rejected` đứng trước kiểm tra hết thời hạn bỏ phiếu. Một đề xuất đã bị bác mà sau đó hết hạn vẫn hiển thị `Rejected`.
- `N` là số thành viên hiện tại. Vì `N` chỉ đổi khi epoch đổi, nên với đề xuất chưa `Superseded`, `N` bằng số thành viên lúc tạo.

### 2.4 Bảng chuyển trạng thái

| # | Từ | Đến | Tác nhân | Điều kiện (ngoài các điều kiện chung ở 30 §6) | Ghi nhận | Sự kiện |
|---|---|---|---|---|---|---|
| T1 | (không có) | `Active` | Thành viên | Quỹ chưa giải thể; dữ liệu hợp lệ theo loại | tạo bản ghi | `ProposalCreated` |
| T2 | `Active` | `Active` | Thành viên chưa bỏ phiếu | phiếu không quyết định kết quả | `approvals++` hoặc `rejections++` | `VoteCast` |
| T3 | `Active` | `Timelocked` | Thành viên | phiếu Đồng ý làm `approvals = required` | `approvedAt`, `executableAt`, `executionDeadline` | `VoteCast`, `ProposalApproved` |
| T4 | `Active` | `Rejected` | Thành viên | phiếu Từ chối làm `N − rejections < required` | `rejections++` | `VoteCast`, `ProposalRejected` |
| T5 | `Active` | `Expired` | Thời gian | `now ≥ votingDeadline` | — | — |
| T6 | `Timelocked` | `Executable` | Thời gian | `now ≥ executableAt` | — | — |
| T7 | `Executable` | `Expired` | Thời gian | `now ≥ executionDeadline` | — | — |
| T8 | `Executable` | `Executed` | **Bất kỳ ai** | kiểm tra lại theo loại thành công; với `Spend`: `B ≥ totalAmount` | `executed = true` | `ProposalExecuted` và sự kiện tác dụng |
| T9 | `Active`, `Timelocked`, `Executable` | `Cancelled` | Người đề xuất | người gọi là `proposer` | `cancelled = true` | `ProposalCancelled` |
| T10 | `Timelocked` | `Vetoed` | Thành viên | phủ quyết thường làm `vetoes ≥ vetoRequired(N)` | `vetoes++`, `vetoed = true` | `VetoCast`, `ProposalVetoed` |
| T11 | `Timelocked` | `Timelocked` | Thành viên | phủ quyết thường chưa đủ số | `vetoes++` | `VetoCast` |
| T12 | `Active`, `Timelocked` | `Vetoed` | Chủ ví bị thay | `kind = ReplaceMember` và người gọi là `account` | `vetoed = true` | `VetoCast(ownerVeto = true)`, `ProposalVetoed` |
| T13 | mọi trạng thái chưa kết thúc | `Superseded` | Gián tiếp | epoch tăng (thực thi một đề xuất đổi luật hoặc thành viên, `leave`, giải thể) | — | `EpochAdvanced` (của quỹ) |

Không có chuyển trạng thái nào khác. Mọi lời gọi không khớp một dòng ở trên PHẢI revert với lỗi ghi ở [33](33-events-and-errors.md).

Ghi chú về `Executable` và số dư không đủ: thực thi một `Spend` khi `B < totalAmount` revert với `InsufficientBalance()`. Đề xuất vẫn ở `Executable` và có thể thử lại tới `executionDeadline` (G-16).

### 2.5 Sơ đồ

```mermaid
stateDiagram-v2
    [*] --> Active: T1 tạo
    Active --> Active: T2 phiếu không quyết định
    Active --> Timelocked: T3 đủ phiếu đồng ý
    Active --> Rejected: T4 không thể đủ phiếu
    Active --> Expired: T5 hết thời hạn bỏ phiếu
    Active --> Cancelled: T9 người đề xuất hủy
    Active --> Vetoed: T12 chủ ví phủ quyết (ReplaceMember)
    Timelocked --> Executable: T6 hết thời gian chờ
    Timelocked --> Vetoed: T10 đủ phủ quyết / T12
    Timelocked --> Cancelled: T9
    Executable --> Executed: T8 thực thi
    Executable --> Expired: T7 quá hạn thực thi
    Executable --> Cancelled: T9
    Active --> Superseded: T13 epoch đổi
    Timelocked --> Superseded: T13
    Executable --> Superseded: T13
    Executed --> [*]
    Rejected --> [*]
    Expired --> [*]
    Cancelled --> [*]
    Vetoed --> [*]
    Superseded --> [*]
```

### 2.6 Ranh giới thời gian (chuẩn, dùng cho test biên)

Với `t = now`:

| Điều kiện | Trạng thái | Thao tác được phép |
|---|---|---|
| `t < votingDeadline`, chưa duyệt, chưa bác | `Active` | `vote`, `cancel`; chủ ví (Replace) `veto` |
| `t = votingDeadline`, chưa duyệt | `Expired` | không gì |
| `approvedAt ≤ t < executableAt` | `Timelocked` | `veto`, `cancel`, `leave` (của quỹ) |
| `t = executableAt` | `Executable` | `execute`, `cancel`. **Không** còn `veto` |
| `executableAt ≤ t < executionDeadline` | `Executable` | `execute`, `cancel` |
| `t = executionDeadline` | `Expired` | không gì |

Test PHẢI phủ đủ các mốc `deadline − 1`, `deadline`, `deadline + 1` cho cả ba mốc `votingDeadline`, `executableAt`, `executionDeadline`.

Hệ quả: vì `delay ≥ minTimelock > 0`, một đề xuất **không bao giờ** được thực thi trong cùng block nó được duyệt. Mọi thành viên luôn có ít nhất `minTimelock` giây để phản ứng (G-28).

### 2.7 Phiếu và phủ quyết: ai, khi nào

| Hành động | Người được phép | Trạng thái được phép | Mỗi người tối đa |
|---|---|---|---|
| `vote(id, yes/no)` | Thành viên hiện tại | `Active` | 1 lần mỗi đề xuất |
| `veto(id)` thường | Thành viên hiện tại, khi `policy.vetoBps > 0` | `Timelocked` | 1 lần mỗi đề xuất |
| `veto(id)` của chủ ví | `account` của đề xuất `ReplaceMember` | `Active` hoặc `Timelocked` | 1 lần (kết thúc ngay) |
| `cancel(id)` | `proposer` | `Active`, `Timelocked`, `Executable` | — |
| `execute(id)` | Bất kỳ địa chỉ nào | `Executable` | — |

Một thành viên đã bỏ phiếu Đồng ý vẫn được phủ quyết. Phủ quyết là kênh duy nhất để đổi ý sau khi bỏ phiếu, và nó cần đủ số người để có hiệu lực.

`vetoRequired(N) = max(1, ceilDiv(N × vetoBps, BPS))`.

## 3. Quỹ

### 3.1 Trạng thái

| Trạng thái | Điều kiện | Được làm |
|---|---|---|
| `Open` | `closed = false` | Mọi thao tác ở [30](30-contract-spec.md) |
| `Closed` | `closed = true`, `N > 0` | Chỉ `claim()`, `attachEvidence` và hàm đọc |
| `Emptied` | `closed = true`, `N = 0` | Chỉ hàm đọc. Token gửi tới sau đó bị kẹt vĩnh viễn |

```mermaid
stateDiagram-v2
    [*] --> Open: createFund
    Open --> Open: góp, ủng hộ, đề xuất, phiếu, thực thi, rời quỹ
    Open --> Closed: thực thi Dissolve
    Closed --> Closed: claim (còn thành viên)
    Closed --> Emptied: claim của thành viên cuối
    Emptied --> [*]
```

Không có đường quay lại `Open`. Quỹ không thể tự giải thể khi số thành viên về 0 trong lúc `Open`, vì `leave` yêu cầu `N ≥ 2` (thành viên cuối cùng dùng đề xuất `Dissolve` rồi `claim`).

### 3.2 Những thao tác làm tăng epoch

| Thao tác | Thay đổi |
|---|---|
| Thực thi `AddMember` | `N + 1`, có thể đổi `M` |
| Thực thi `RemoveMember` | `N − 1`, có thể đổi `M` |
| Thực thi `ReplaceMember` | đổi một địa chỉ |
| Thực thi `SetThreshold` | đổi `M` |
| Thực thi `SetPolicy` | đổi chính sách |
| Thực thi `Dissolve` | `closed = true` |
| `leave()` | `N − 1`, có thể đổi `M` |

Mỗi dòng tăng epoch đúng 1 và phát `EpochAdvanced(newEpoch)`. Không thao tác nào khác thay đổi epoch, `N`, `M` hay chính sách. Riêng `claim()` (chỉ có khi `Closed`) giảm `N` nhưng không tăng epoch, vì khi đó không còn đề xuất nào có hiệu lực.

### 3.3 Điều chỉnh ngưỡng khi số thành viên đổi

Sau mỗi thao tác làm đổi `N` khi quỹ `Open`: `M ← clamp(M, majority(N), N)`. Nếu `M` thay đổi, phát `ThresholdChanged(old, new)`.

| Trước | Thao tác | Sau |
|---|---|---|
| N=3, M=2 | thêm 1 | N=4, M=3 (vì `majority(4) = 3`) |
| N=5, M=5 | 1 rời | N=4, M=4 |
| N=5, M=3 | 1 rời | N=4, M=3 |
| N=2, M=2 | 1 rời | N=1, M=1 |

## 4. Thành viên

```mermaid
stateDiagram-v2
    [*] --> Member: ban đầu (createFund) / AddMember / là địa chỉ mới của ReplaceMember
    Member --> Exited_Left: leave()
    Member --> Exited_Removed: thực thi RemoveMember
    Member --> Exited_Replaced: là địa chỉ cũ của ReplaceMember
    Member --> Exited_Claimed: claim() sau giải thể
    Exited_Left --> Member: AddMember mới (không có phần cũ)
    Exited_Removed --> Member: AddMember mới
    Exited_Replaced --> Member: AddMember mới
```

- Một địa chỉ đã ra khỏi quỹ có thể được thêm lại bằng `AddMember`. Khi đó nó bắt đầu với 0 đơn vị sở hữu; lịch sử `contributedBy` của nó vẫn giữ để báo cáo (trừ trường hợp đã chuyển đi khi bị thay ví).
- Rời quỹ, bị loại và rút phần giải thể đều trả tiền **trong cùng giao dịch** (không có bước rút sau).

## 5. Ví dụ dòng thời gian

Quỹ 5 người, `M = 3`, `votingPeriod = 3 ngày`, `timelock = 24 giờ`, `executionWindow = 7 ngày`, `vetoBps = 3334` (`vetoRequired(5) = 2`).

| Thời điểm | Sự kiện | `state` |
|---|---|---|
| Ngày 0, 09:00 | An tạo đề xuất hoàn 2.000.000 cho Bình (Bình đã ứng tiền khách sạn) | `Active` |
| Ngày 0, 10:00 | Bình đồng ý (1/3) | `Active` |
| Ngày 0, 12:00 | Chi từ chối (1 từ chối; `5 − 1 = 4 ≥ 3`) | `Active` |
| Ngày 1, 08:00 | An và Dũng đồng ý (3/3) | `Timelocked`, `executableAt = ngày 2, 08:00` |
| Ngày 1, 20:00 | Chi rời quỹ, nhận phần rút của mình | Đề xuất `Superseded` (epoch tăng) |
| Ngày 1, 20:05 | An tạo lại đề xuất cùng nội dung (N=4, M=3) | đề xuất mới `Active` |
| Ngày 1, 21:00 | Bình, Dũng, An đồng ý | `Timelocked` tới ngày 2, 21:00 |
| Ngày 2, 21:00 | Bình (người nhận) tự bấm thực thi | `Executed` |
