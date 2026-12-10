# 03 — Thiết kế két `SharedFund`

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 ([README](README.md) §5). Chỗ nối (§3, §4, §7, §8, §9) khóa ở **Mốc 2** (khóa ABI): mốc theo điều kiện, không có ngày (D14; [07](07-plan.md) §1). Sau Mốc 2, đổi chỗ nối cần cả hai thành viên đồng ý |
| Điểm đã chốt dùng ở đây | O2 (§6), O3 (§1), O4 (§7.8), O6 (§2), O7 (§7.6), O15 (§5.1) |
| Liên quan | [02 Luật nghiệp vụ](02-rules.md) (luật `R-`), [05 App](05-app.md) (máy chủ, giao diện), [06 Bảng chỗ lệch](06-gap.md) §3 (so với `main`), [07 Kế hoạch](07-plan.md) (ai làm) |
| Nguồn trên `main` | `main:docs/onchain/30-contract-spec.md`, `31-state-machines.md`, `32-share-accounting.md`, `33-events-and-errors.md`, `34-invariants.md` |

Tài liệu này mô tả két mới `SharedFund` và xưởng `SharedFundFactory`. Người giữ két (S1) viết mã theo đây. Máy chủ (S3) và màn hình (S4) dựa vào **chỗ nối** (tên hàm, tham số, event, lỗi, mã trạng thái) để code song song mà không phải chờ két xong.

- Luật nghiệp vụ (ai được làm gì, ví dụ đời thường) nằm ở [02](02-rules.md). Ở đây chỉ trỏ mã `R-`.
- Công thức đơn vị sở hữu lấy nguyên từ `main:docs/onchain/32`. Không tự nghĩ lại.
- Những gì két **không** bảo vệ: [02](02-rules.md) §9.
- Không có dòng code nào ở đây. Chữ ký hàm, event, lỗi, công thức và pseudocode là thiết kế.

---

## 1. Két mới hay sửa két cũ (O3)

**ĐÃ CHỐT O3:** **két mới** `SharedFund` đặt cạnh két cũ.

### 1.1 Hai phương án

| | Phương án 1: sửa két cũ | Phương án 2: két mới (đã chốt) |
|---|---|---|
| Làm gì | Sửa `CommunityFund.sol` và các hàm ghi đè trong `CommunityTreasury.sol` (`contribute` `:28`, `shareOf` `:36`, `leave` `:40`, `_removeMember` `:54`, `_replaceMember` `:73`) | Thêm hai file mới `contracts/src/SharedFund.sol`, `contracts/src/SharedFundFactory.sol`. Ba file két cũ giữ nguyên từng dòng |
| tUSD và dữ liệu mẫu | Sau O5 (làm mới hoàn toàn) như nhau ở hai phương án: chuỗi, CSDL và dữ liệu mẫu tạo lại từ đầu | tUSD, `TreasuryFactory`, `SharedFundFactory` triển khai cùng một lượt; dữ liệu mẫu tạo lại bằng script seed ([05](05-app.md) §2.2) |
| Test cũ | Khoảng 27 lệnh `execute` trong test giả định không có thời gian chờ sẽ vỡ (F11): `CommunityFund.t.sol` 22, `CommunityTreasury.t.sol` 3, `TreasuryWorkflow.t.sol` 2, không file nào gọi `queue` | 73 test cũ (8 bộ) giữ nguyên làm cổng hồi quy. Đã chạy ngày 7/12: 73 passed, 0 failed |
| Phao (D5) | Mất lớp 2: không còn cách tạo quỹ CLB kiểu cũ | Giữ cả hai lớp ([README](README.md) §4) |
| Chi phí thêm | Khoảng 0,5–1 ngày công so với phương án 2: viết lại các hàm ghi đè trong `CommunityTreasury` (0,25–0,5 ngày), chỉnh script triển khai và dữ liệu mẫu (vài giờ) | Một ABI thứ hai trong `packages/shared`; máy chủ nhận hai xưởng (§1.3). Ước lượng thô 0,5 ngày, tính trong S3 |

Phần còn lại tốn công như nhau ở hai phương án: công thức đơn vị sở hữu, máy trạng thái mới, test mới.

**Mã đã triển khai không đổi được.** Sửa file `.sol` không làm thay đổi các quỹ đã nằm trên chuỗi. Sáu quỹ mẫu vẫn chạy mã cũ dù chọn phương án nào. Vì vậy, muốn quỹ cũ còn dùng được, app vẫn phải hiểu hai loại két, kể cả ở phương án 1.

### 1.2 Script triển khai và `sourceHash`

1. Hôm nay script triển khai tính `sourceHash` từ bytecode của `TreasuryTestUSD` và `TreasuryFactory` (`apps/backend/scripts/deploy-local.ts:21`). Bytecode của xưởng chứa nguyên bytecode của `CommunityTreasury`, nên chứa cả `CommunityFund` (ghi chú ở `:20`).
2. Nếu `sourceHash` khớp lần trước, script dùng lại xưởng cũ và dừng (`:32–34`).
3. Nếu khác, script triển khai **một tUSD mới** (`:38`) và một xưởng mới (`:50`) **cạnh dữ liệu cũ**, rồi ghi đè `deployments/local.json` (`:59–73`).

Sau ĐÃ CHỐT O5, bước 3 không còn được dùng: chuỗi và CSDL luôn được làm mới cùng nhau. Script PHẢI tính `sourceHash` trên cả ba contract, và khi `sourceHash` khác thì dừng, nhắc sao lưu rồi `pnpm demo:reset` ([05](05-app.md) §2.2). T-73 (§11) kiểm việc này.

### 1.3 Việc kèm theo phương án 2 (A1 trong yêu cầu của người dùng)

- Triển khai `SharedFundFactory` **cùng lượt** với tUSD và `TreasuryFactory`, với `token` = tUSD vừa triển khai. Ghi địa chỉ vào cùng `deployments/local.json`, trường `sharedFactoryAddress` ([05](05-app.md) §2.2).
- Tên biến môi trường và cách `/config` trả hai địa chỉ: [05](05-app.md).
- Máy chủ hôm nay chỉ nhận một xưởng. `factoryAddress()` đọc `FACTORY_ADDRESS` (`apps/backend/src/chain.ts:11–14`). `verifyFundDeployment` từ chối giao dịch không gửi tới đúng xưởng đó (`:32`). `/config` trả một địa chỉ (`apps/backend/src/index.ts:67–72`). S3 PHẢI nhận cả hai xưởng: xưởng mới để tạo quỹ, xưởng cũ để đọc quỹ cũ và cho chế độ phao.
- Chỗ nối phía két giúp việc này rẻ: `SharedFundFactory.createFund` có **cùng chữ ký** với `TreasuryFactory.createFund`, và `FundCreated` có **cùng chữ ký** (§7.1, §8). Các hàm đọc mà `verifyFundDeployment` gọi (`name`, `members`, `threshold`, `votingDuration`, `token`, `policy`; `chain.ts:49–78`) giữ nguyên tên và kiểu trả về.


---

## 2. Tham số quỹ (O6)

**ĐÃ CHỐT O6:** bỏ lựa chọn "không chờ"; thời gian chờ 60 giây–14 ngày; hạn thực thi cố định 7 ngày; quỹ demo chờ 1–2 phút.

### 2.1 Tham số khi tạo quỹ (`createFund`)

| Tham số | Kiểu | Miền hợp lệ | Lỗi khi sai | Đổi sau được không |
|---|---|---|---|---|
| `name` | `string` | 1–80 byte UTF-8 (giữ như két cũ, `CommunityFund.sol:152`) | `InvalidName()` | Không |
| `members` | `address[]` | 2–20 phần tử; khác `address(0)`; khác địa chỉ tUSD; không trùng; có người tạo | `InvalidMembers()`, `CreatorNotMember()` | Qua đề xuất |
| `threshold` (`M`) | `uint256` | `⌊N/2⌋ + 1 ≤ M ≤ N` (R-05) | `InvalidThreshold()` | Qua đề xuất `SetThreshold` |
| `votingDuration` | `uint256` (giây) | 3.600–2.592.000 (1 giờ–30 ngày, R-36) | `InvalidPeriod()` | Không |
| `policy.largeSpendBps` | `uint32` | 0–10.000; 0 = tắt duyệt khoản lớn | `InvalidPolicy()` | Qua `SetPolicy` |
| `policy.largeThreshold` | `uint32` | 0–20; bằng 0 **khi và chỉ khi** `largeSpendBps = 0` | `InvalidPolicy()` | Qua `SetPolicy` |
| `policy.timelock` | `uint32` (giây) | 60–1.209.600 (60 giây–14 ngày). **Không** cho 0 (R-40) | `InvalidPolicy()` | Qua `SetPolicy` |
| `policy.vetoThreshold` | `uint32` | 0–20; 0 = tắt phủ quyết thường | `InvalidPolicy()` | Qua `SetPolicy` |

`validPolicy(p)` đúng khi cả 5 điều kiện trên của `policy` đúng. `Policy` giữ đúng dạng struct của két cũ (`CommunityFund.sol:45–50`), nên hàm `packPolicy` và cách đọc `policy()` của máy chủ dùng lại được.

### 2.2 Hằng số

| Tên | Giá trị | Dùng cho |
|---|---|---|
| `MAX_MEMBERS` | 20 | Cận trên `N` |
| `MIN_MEMBERS` | 2 | Cận dưới `N` lúc tạo |
| `MIN_VOTING_DURATION` | 3.600 | |
| `MAX_VOTING_DURATION` | 2.592.000 | |
| `MIN_TIMELOCK` | 60 | R-40 |
| `MAX_TIMELOCK` | 1.209.600 | R-40 |
| `EXECUTION_WINDOW` | 604.800 | Hạn thực thi, R-44 |
| `RECOVERY_DELAY` | 259.200 | Thay ví chờ ít nhất 3 ngày, R-13 |
| `BPS` | 10.000 | |
| `MAX_NAME_BYTES` | 80 | |
| `MAX_DESCRIPTION_BYTES` | 280 | R-31 |
| `MAX_LABEL_BYTES` | 80 | Nhãn chứng từ |
| `INITIAL_SHARES_PER_UNIT` | 1.000.000 | `main:docs/onchain/32` §3 |
| `MAX_SHARES_PER_UNIT` | 1.000.000.000.000 | `main:docs/onchain/32` §3 |

`sharedFundVersion()` trả `1`. App dùng hàm này để nhận ra két mới (§7.8).

### 2.3 Chính sách gợi ý

Ba mức, tính theo số thành viên `N`. Thời gian chờ khớp `main:docs/product/12-business-rules.md` §11 (1 giờ, 24 giờ, 72 giờ).

| Mức | `largeSpendBps` | `largeThreshold` | `timelock` | `vetoThreshold` |
|---|---|---|---|---|
| Đơn giản | 0 | 0 | 3.600 | 0 |
| Cân bằng | 3.000 | `min(N, max(⌊N/2⌋+1, ⌈2N/3⌉))` | 86.400 | `max(1, ⌈N/3⌉)` |
| Chặt | 1.000 | `N` | 259.200 | `max(1, ⌈N/3⌉)` |
| **Quỹ demo** | như mức của mẫu | như mức của mẫu | **120** | như mức của mẫu |

Khác hôm nay: mức "Đơn giản" của code cũ là không chờ (`packages/shared/src/format.ts:187` trả `NO_POLICY`, `timelock: 0` ở `:102`). Bản nháp tạo quỹ mặc định `timelock = 0` (`apps/backend/src/drafts.ts:51`). Với `SharedFund`, cả hai PHẢI đổi, vì két từ chối `timelock < 60`. Mẫu Nhóm bạn và CLB gợi ý mức nào: [05](05-app.md).


---

## 3. Dữ liệu lưu trong két

| Biến | Kiểu | Đổi khi | Ghi chú |
|---|---|---|---|
| `token` | `IERC20`, immutable | — | tUSD |
| `votingDuration` | `uint256`, immutable | — | |
| `name` | `string` | — | |
| `threshold` | `uint256` | `SetThreshold`; điều chỉnh khi `N` đổi (R-14) | `M` |
| `policy` | `Policy` | `SetPolicy` | |
| `epoch` | `uint32` | +1 ở mọi thao tác ghi ở §4.4 | Bắt đầu 0 |
| `closed` | `bool` | `false → true` khi thực thi `Dissolve` | Không quay lại |
| `_members` | `address[]` | thêm, loại, thay ví, rời, nhận phần | Thứ tự không có nghĩa |
| `isMember` | `mapping(address ⇒ bool)` | như trên | |
| `sharesOf` | `mapping(address ⇒ uint256)` | góp, rời, bị loại, nhận phần, thay ví, đặt lại | `k` |
| `totalShares` | `uint256` | như trên | `S` |
| `memberCapital` | `uint256` | góp, chi, rời, bị loại, nhận phần, đặt lại | `MC`, ghi sổ, không suy ra từ số dư |
| `contributedBy` | `mapping(address ⇒ uint256)` | góp; thay ví chuyển sang ví mới | Lịch sử, chỉ tăng; dùng cho R-71 |
| `totalContributed`, `totalDonated`, `totalPaidOut`, `totalExitPaid` | `uint256` | chỉ tăng | Sổ đối soát (INV-20) |
| `_proposals` | `Proposal[]` | tạo, phiếu, phủ quyết, hủy, thực thi | |
| `votes` | `mapping(uint256 ⇒ mapping(address ⇒ uint8))` | `vote` | 0 = chưa, 1 = đồng ý, 2 = từ chối (như két cũ, `CommunityFund.sol:93`) |
| `vetoed` | `mapping(uint256 ⇒ mapping(address ⇒ bool))` | `veto` | Ai đã phủ quyết (như két cũ, `:94`) |
| `requestHash` | `mapping(uint256 ⇒ bytes32)` | `createRequestProposal` | Luồng yêu cầu chi CLB, R-76 |

`CP` (ngăn chung) **không** được lưu. Luôn tính `CP = token.balanceOf(this) − memberCapital`. Vì vậy tiền gửi thẳng tự vào ngăn chung (R-22).

### 3.1 Bản ghi đề xuất (`Proposal`, cũng là kiểu trả về của `getProposal`)

13 trường đầu giữ **đúng thứ tự và kiểu** của két cũ (`CommunityFund.sol:52–66`, ABI ở `packages/shared/src/abi.ts:48`). 4 trường cuối là mới.

| # | Trường | Kiểu | Ghi khi | Nghĩa |
|---|---|---|---|---|
| 1 | `proposer` | `address` | tạo | |
| 2 | `recipient` | `address` | tạo | `target` của đề xuất, nghĩa theo loại (§7.5) |
| 3 | `amount` | `uint256` | tạo; `Dissolve` ghi lại số ngăn chung đã chuyển khi thực thi | `value` của đề xuất, nghĩa theo loại (§7.5) |
| 4 | `deadline` | `uint64` | tạo | `createdAt + votingDuration` |
| 5 | `approvals` | `uint32` | mỗi phiếu đồng ý | |
| 6 | `rejections` | `uint32` | mỗi phiếu từ chối | |
| 7 | `executed` | `bool` | thực thi | |
| 8 | `kind` | `Kind` | tạo | §7.5 |
| 9 | `epoch` | `uint32` | tạo | |
| 10 | `executableAt` | `uint64` | phiếu quyết định | `approvedAt + delay(kind)`; 0 khi chưa duyệt |
| 11 | `vetoes` | `uint32` | mỗi phủ quyết thường | |
| 12 | `cancelled` | `bool` | hủy | |
| 13 | `description` | `string` | tạo | 1–280 byte |
| 14 | `required` | `uint32` | tạo | Số phiếu cần, **chốt lúc tạo** (R-33) |
| 15 | `approvedAt` | `uint64` | phiếu quyết định | 0 khi chưa duyệt |
| 16 | `executionDeadline` | `uint64` | phiếu quyết định | `executableAt + EXECUTION_WINDOW` |
| 17 | `isVetoed` | `bool` | đủ phủ quyết, hoặc chủ ví cũ phủ quyết | |

Vì có thêm 4 trường, ABI của `getProposal` khác két cũ. `packages/shared` PHẢI có ABI riêng cho `SharedFund`.

---

## 4. Máy trạng thái của đề xuất

### 4.1 Các trạng thái (`enum State`)

Thứ tự số theo `main:docs/onchain/31` §2.1. **Khác** két cũ (`CommunityFund.sol:24–34`); giao diện PHẢI dịch mã trạng thái theo loại két.

| Mã | Tên | Nhãn trên giao diện | Kết thúc? |
|---|---|---|---|
| 0 | `Active` | Đang bỏ phiếu | Không |
| 1 | `Rejected` | Bị bác | Có; chỉ có thể thành `Superseded` (§4.2) |
| 2 | `Expired` | Hết hạn bỏ phiếu (khi `approvedAt = 0`) **hoặc** Quá hạn thực thi (khi `approvedAt ≠ 0`) | Có; chỉ có thể thành `Superseded` (§4.2) |
| 3 | `Timelocked` | Đang chờ | Không |
| 4 | `Executable` | Sẵn sàng thực thi | Không |
| 5 | `Executed` | Đã thực thi | Có |
| 6 | `Cancelled` | Đã hủy | Có |
| 7 | `Vetoed` | Bị phủ quyết | Có |
| 8 | `Superseded` | Bị thay thế | Có |

Không có `Approved` hay `Queued` như két cũ. Không có hàm `queue`: thời gian chờ tự bắt đầu ở phiếu quyết định (R-40).

### 4.2 Thuật toán `state(id)`

Theo `main:docs/onchain/31` §2.3. Thứ tự kiểm tra là một phần của chỗ nối.

```
function state(id):
    nếu id ≥ proposalCount: revert UnknownProposal()
    p ← _proposals[id]
    nếu p.executed:                       trả Executed
    nếu p.cancelled:                      trả Cancelled
    nếu p.isVetoed:                       trả Vetoed
    nếu p.epoch ≠ epoch:                  trả Superseded
    nếu p.approvedAt ≠ 0:
        nếu now < p.executableAt:         trả Timelocked
        nếu now < p.executionDeadline:    trả Executable
        trả Expired
    nếu N − p.rejections < p.required:    trả Rejected
    nếu now ≥ p.deadline:                 trả Expired
    trả Active
```

- `N` là số thành viên hiện tại. `N` chỉ đổi khi `epoch` đổi, nên với đề xuất chưa bị thay thế, `N` bằng số thành viên lúc tạo.
- Một đề xuất đã thực thi rồi mới tăng `epoch` (ví dụ `AddMember`) vẫn là `Executed`.
- Sau khi thực thi `Dissolve`, `epoch` tăng, nên mọi đề xuất còn mở thành `Superseded` (R-54).
- `epoch` được kiểm **trước** `Rejected` và `Expired`. Vì vậy một đề xuất `Rejected` hoặc `Expired` thành `Superseded` khi `epoch` tăng. Ví dụ: đề xuất #2 bị bác, `state(2) = 1`; sau đó một người rời quỹ, `epoch` tăng, và `state(2) = 8`. `Executed`, `Cancelled`, `Vetoed` được kiểm trước `epoch`, nên không đổi; `Superseded` giữ nguyên vì `epoch` chỉ tăng (INV-15, §10).

### 4.3 Mốc thời gian (dùng cho test biên)

Với `t = block.timestamp`:

| Điều kiện | Trạng thái | Thao tác được |
|---|---|---|
| `t < deadline`, chưa duyệt, chưa bác | `Active` | `vote`, `cancel`; chủ ví cũ `veto` (thay ví) |
| `t = deadline`, chưa duyệt | `Expired` | không gì |
| `approvedAt ≤ t < executableAt` | `Timelocked` | `veto`, `cancel`; ai cũng `leave` được (của quỹ) |
| `t = executableAt` | `Executable` | `execute`, `cancel`. **Không** còn `veto` |
| `executableAt ≤ t < executionDeadline` | `Executable` | `execute`, `cancel` |
| `t = executionDeadline` | `Expired` | không gì |

Vì `delay ≥ 60`, không đề xuất nào thực thi được trong cùng block với phiếu quyết định.

Ví dụ: quỹ demo chờ 120 giây. Phiếu quyết định ở `t = 1.000`. Khi đó `executableAt = 1.120` và `executionDeadline = 1.120 + 604.800 = 605.920`. Phủ quyết được ở `t = 1.119`, không được ở `t = 1.120`. Thực thi được từ `t = 1.120` tới `t = 605.919`.

### 4.4 Thao tác làm tăng `epoch`

Mỗi dòng tăng `epoch` đúng 1 và phát `EpochAdvanced(epoch)`: thực thi `AddMember`, `RemoveMember`, `ReplaceMember`, `SetThreshold`, `SetPolicy`, `Dissolve`; và `leave()` (R-12, O8). `claim()` không tăng `epoch` (quỹ đã đóng).

### 4.5 Sơ đồ

```mermaid
stateDiagram-v2
    [*] --> Active: createProposal
    Active --> Timelocked: phiếu đồng ý làm approvals = required
    Active --> Rejected: N − rejections < required
    Active --> Expired: t ≥ deadline
    Active --> Cancelled: người đề xuất hủy
    Active --> Vetoed: chủ ví cũ phủ quyết (ReplaceMember)
    Timelocked --> Executable: t ≥ executableAt
    Timelocked --> Vetoed: đủ phủ quyết / chủ ví cũ
    Timelocked --> Cancelled: người đề xuất hủy
    Executable --> Executed: bất kỳ ai gọi execute
    Executable --> Expired: t ≥ executionDeadline
    Executable --> Cancelled: người đề xuất hủy
    Active --> Superseded: epoch tăng
    Timelocked --> Superseded: epoch tăng
    Executable --> Superseded: epoch tăng
    Rejected --> Superseded: epoch tăng
    Expired --> Superseded: epoch tăng
```

---

## 5. Đơn vị sở hữu và hai ngăn

Lấy từ `main:docs/onchain/32` §2–§4. Ký hiệu trước thao tác: `B` = `token.balanceOf(this)`, `MC` = `memberCapital`, `S` = `totalShares`, `k` = `sharesOf[m]`. Mọi phép nhân rồi chia dùng `Math.mulDiv` của OpenZeppelin.

### 5.1 Các phép toán và hướng làm tròn

| Thao tác | Công thức | Làm tròn |
|---|---|---|
| **Đặt lại** (đầu `contribute`, R-25) | Nếu `S > 0` và (`MC = 0` hoặc `S > MC × MAX_SHARES_PER_UNIT`): mọi `sharesOf[m] ← 0`, `S ← 0`, `MC ← 0`; phát `SharesReset(S cũ, MC cũ)`. Vòng lặp tối đa 20 thành viên | — |
| **Góp** `x` (R-20) | `s = x × INITIAL_SHARES_PER_UNIT` nếu `S = 0`; ngược lại `s = mulDiv(x, S, MC)`. Yêu cầu `s > 0`. Rồi `sharesOf[m] += s`, `S += s`, `MC += x` | **Xuống**: người góp không nhận dư |
| **Ủng hộ** `x` (R-21) | Không đổi `MC`, `S`, `k` của ai. `totalDonated += x` | — |
| **Chi** `y` (R-23, ĐÃ CHỐT O15: ngăn chung trước), yêu cầu `y ≤ B`; `CP = B − MC` trước khi chi | `mp = (y > CP) ? y − CP : 0`; vì `y ≤ B = MC + CP` nên luôn có `mp ≤ MC`. Rồi `MC −= mp` | Không làm tròn: phép trừ đúng |
| **Rời / bị loại** (R-24, R-50, R-51) | `p = (k = S) ? MC : mulDiv(k, MC, S)`; `sharesOf[m] ← 0`; `S −= k`; `MC −= p` | **Xuống**. Người giữ cuối cùng (`k = S`) nhận hết `MC` |
| **Thay ví** (R-13) | `sharesOf[mới] ← sharesOf[cũ]` (ví mới chưa là thành viên nên có `sharesOf = 0`, INV-40), `contributedBy[mới] += contributedBy[cũ]` (cộng dồn, không gán: ví mới có thể từng là thành viên và đã góp; giữ INV-21), rồi đặt hai số của ví cũ về 0. `S`, `MC` không đổi. Ví dụ: ví mới từng góp 40, ví cũ góp 100 → `contributedBy[mới] = 140`. Sửa ngày 10/12/2026 cho khớp két | — |
| **Nhận phần sau giải thể** (R-54, phương án (a) ở §6) | Nếu `N = 1`: `p = B`. Ngược lại: `p = (k = S) ? MC : mulDiv(k, MC, S)`. Rồi `sharesOf[m] ← 0`, `S −= k`, `MC −= min(p, MC)` | **Xuống**. Người nhận cuối cùng lấy hết số dư còn lại, kể cả tiền gửi thẳng tới sau khi đóng |

Mọi phần làm tròn đều có lợi cho quỹ. Phần dư nằm lại và người cuối cùng nhận hết (`main:docs/onchain/32` §6 T7).

Khi không có tiền ủng hộ (`CP = 0`), `mp = y`: mọi khoản chi trừ hết vào ngăn vốn (V1, V4). Cách này khác BR-23 của `main` ([06](06-gap.md) GAP-28). Ví dụ: [02](02-rules.md) §10.6.

### 5.2 Ví dụ đối chiếu (test vector)

Các ví dụ dùng tài sản 0 chữ số thập phân cho dễ tính. Test thật PHẢI chạy cả với 6 chữ số thập phân (nhân số tiền với 10⁶).

**V1. Sửa lỗi két cũ** (`main:docs/onchain/32` §7.1; lỗi F4 ở `CommunityFund.sol:229–233`):

| Bước | B | MC | k(A) | k(B) | k(C) | S |
|---|---|---|---|---|---|---|
| A, B, C mỗi người góp 100 | 300 | 300 | 100·10⁶ | 100·10⁶ | 100·10⁶ | 300·10⁶ |
| Chi 270: `mp = 270 − 0 = 270` | 30 | 30 | 100·10⁶ | 100·10⁶ | 100·10⁶ | 300·10⁶ |
| A góp 300: `s = ⌊300·300·10⁶/30⌋ = 3000·10⁶` | 330 | 330 | 3100·10⁶ | 100·10⁶ | 100·10⁶ | 3300·10⁶ |
| B rời: `p = ⌊100·10⁶·330/3300·10⁶⌋ = 10` | 320 | 320 | 3100·10⁶ | 0 | 100·10⁶ | 3200·10⁶ |

B nhận 10. Két cũ trả `330 × 100 / 600 = 55`.

**V2. Ủng hộ không bị mang đi** (`main:docs/onchain/32` §7.2): A, B mỗi người góp 50 (`B = 100`, `MC = 100`). Người ngoài ủng hộ 900 (`B = 1000`, `MC = 100`, `CP = 900`). A rời nhận `p = ⌊50·10⁶·100/100·10⁶⌋ = 50`, còn `B = 950`, `MC = 50`, `CP = 900`. Quỹ chi 475: `475 ≤ 900` nên `mp = 0`, còn `MC = 50`, `CP = 425`.

**V3. Đặt lại** (`main:docs/onchain/32` §7.3): A góp 100. Quỹ chi hết 100 (`mp = 100`, `MC = 0`). B góp 50: vì `MC = 0` nên đặt lại, phát `SharesReset`, B nhận `50·10⁶`. A rời: `k = 0 < S`, nên `p = 0`.

**V4. Trừ theo tỷ lệ, không có ủng hộ** (D12, R-23; `CP = 0` nên `mp = y`): A góp 400, B 400, C 200 (`MC = B = 1000`, `S = 1000·10⁶`). Chi 900: `mp = 900 − 0 = 900`, còn `MC = 100`. Phần rút: A `⌊400·10⁶·100/1000·10⁶⌋ = 40`, B 40, C 20.

**V5. Quỹ CLB chỉ có ủng hộ:** 3 người duyệt, không ai góp (`S = 0`, `MC = 0`). 40 người ủng hộ, mỗi người 250 (`B = CP = 10.000`). Chi 3.000: `3.000 ≤ 10.000` nên `mp = 0`, toàn bộ trừ vào ngăn chung. Một người duyệt bị loại nhận `p = MC = 0` (R-51).

**V6. Giải thể, phương án (a):** `B = 100`, `MC = 40` (A có `300·10⁶`, B có `100·10⁶`), `CP = 60`. Đề xuất giải thể ghi người nhận ngăn chung là X. Khi thực thi: X nhận 60, quỹ đóng, còn `B = 40`. A nhận phần: `N = 2`, `p = ⌊300·10⁶·40/400·10⁶⌋ = 30`. B nhận phần: `N = 1`, `p = B = 10`.

### 5.3 Hàm xem trước

| Hàm | Trả về |
|---|---|
| `previewContribute(x)` | `s` mà `contribute(x)` sẽ phát hành ngay lúc này, gồm cả trường hợp đặt lại |
| `previewExit(m)` | `p` của dòng "Rời / bị loại" ở §5.1; `0` nếu `m` không phải thành viên |
| `previewClaim(m)` | `p` của dòng "Nhận phần" nếu `closed`; ngược lại `0` |
| `memberCapital()` | `MC` |
| `commonPool()` | `B − MC` |

Giao diện PHẢI lấy số "Phần của bạn nếu rời quỹ" từ `previewExit` đọc thẳng từ két, không tự tính (R-65, B5).

---

## 6. Giải thể (O2)

**ĐÃ CHỐT O2: phương án (a).** Khi giải thể, tiền trong ngăn chung (tiền ủng hộ) chuyển cho **một người nhận ghi sẵn trong đề xuất**. Phương án (b) chỉ còn là một mục trong danh sách cắt ([07](07-plan.md) §6.1).

| | (a) Đề xuất ghi người nhận ngăn chung (**đã chốt**) | (b) Chỉ giải thể khi ngăn chung bằng 0 (**chỉ khi cắt**) |
|---|---|---|
| Tạo đề xuất | `target` = người nhận ngăn chung, hợp lệ theo `validAccount` | `target = address(0)`; yêu cầu `B − MC = 0` lúc tạo, sai thì `CommonPoolNotEmpty()` |
| Thực thi | Chuyển `CP = B − MC` cho `target`, rồi đóng | Đóng. Ngăn chung xuất hiện sau đó (ví dụ tiền gửi thẳng) về tay người nhận phần cuối cùng |
| Nhận phần | Mỗi người nhận phần vốn (§5.1) | Như (a) |
| Ưu | Người ủng hộ thấy trước tiền đi đâu; mọi người bỏ phiếu trên đúng người nhận đó; thành viên không chia được tiền ủng hộ | Ít mã nhất |
| Nhược | Thêm một tham số; người nhận có thể là chính thành viên (R-73 cảnh báo, R-L1) | Quỹ CLB phải chi hết ngăn chung bằng đề xuất chi trước khi giải thể. Tiền ủng hộ tới trong lúc đề xuất giải thể đang bỏ phiếu hoặc đang chờ thì không ai chặn được, và sau khi đóng nó về tay người nhận phần cuối cùng |

Đã bỏ phương án (c), chia ngăn chung cho thành viên (`main:docs/onchain/32` §4.6): ở mẫu CLB, ban duyệt góp 0 nên `S = 0`, và ngăn chung sẽ chia đều cho ban duyệt. Trái R-21: tiền ủng hộ không ai mang đi.

Phương án (b) chỉ kiểm `CP = 0` **lúc tạo**, không kiểm lúc thực thi. Lý do: ai cũng gửi thẳng được 1 đơn vị tUSD vào két, làm `CP > 0` đúng lúc thực thi và chặn giải thể mãi mãi.

**Chỗ nối dưới đây viết theo (a).** Nếu phải cắt sang (b), việc đó chỉ được làm **trước Mốc 2** (khóa ABI): `target` của `Dissolve` PHẢI bằng 0, thêm lỗi `CommonPoolNotEmpty()`, `FundClosed` có `commonPoolRecipient = 0` và `commonPoolPaid = 0`.

---

## 7. Chỗ nối: hàm

Quy ước chung (lấy từ `main:docs/onchain/30` §1, C-02…C-09):
- Solidity `0.8.30` cố định; OpenZeppelin v5 (`SafeERC20`, `ReentrancyGuard`, `Math.mulDiv`); EVM `cancun`. Giữ `contracts/foundry.toml` như hiện tại.
- KHÔNG ĐƯỢC có owner, admin, vai trò, `pause`, nâng cấp, proxy, setter, `receive`, `fallback`, `delegatecall`, `selfdestruct`, lời gọi tới địa chỉ do người dùng truyền vào, `tx.origin`.
- Mọi hàm có chuyển token có `nonReentrant` và theo thứ tự: kiểm tra → ghi trạng thái → phát event → gọi ra ngoài.
- Mọi lỗi là custom error (§9), không dùng `require` với chuỗi.
- Mọi vòng lặp có cận trên `MAX_MEMBERS = 20`.

Hàm phụ dùng trong bảng:

```
majority(N)          = ⌊N/2⌋ + 1
validThreshold(t, N) = majority(N) ≤ t ≤ N
validAccount(a)      = a ≠ address(0) ∧ a ≠ address(this) ∧ a ≠ address(token)
largeRequired(N)     = max(M, min(policy.largeThreshold, N))
vetoRequired(N)      = min(policy.vetoThreshold, N)
delay(kind)          = kind = ReplaceMember ? max(policy.timelock, RECOVERY_DELAY) : policy.timelock
clampThreshold(N)    = M ← min(max(M, majority(N)), N)       // R-14; phát ThresholdChanged nếu M đổi
```

### 7.1 `SharedFundFactory`

| Hàm | Ai gọi | Kiểm tra theo thứ tự → lỗi | Tác dụng | Event |
|---|---|---|---|---|
| `constructor(IERC20 fundToken)` | người triển khai | `fundToken ≠ 0` → `InvalidConfig()` | `token = fundToken` (immutable) | — |
| `createFund(string name, address[] members, uint256 threshold, uint256 votingDuration, Policy policy) returns (address fund)` | bất kỳ ai | (1) `msg.sender` có trong `members` → `CreatorNotMember()`; (2) các kiểm tra của constructor `SharedFund` (§7.2) | Triển khai một `SharedFund` mới với `token` của xưởng; lưu vào danh sách | `FundCreated(fund, msg.sender, name)` |
| `token() view returns (address)` | | | | |
| `VERSION() pure returns (uint16)` | | | trả `1` | |
| `fundCount() view returns (uint256)` | | | | |
| `fundAt(uint256 i) view returns (address)` | | `i < fundCount()` → `IndexOutOfRange()` | | |

Chữ ký `createFund` và `FundCreated` giống hệt `TreasuryFactory` (`contracts/src/TreasuryFactory.sol:13`, `:20–26`). Khác duy nhất: két cũ báo lỗi bằng `require` có chuỗi (`:16`, `:31`); xưởng mới dùng custom error.

### 7.2 `SharedFund`: constructor

`constructor(string name, IERC20 token, address[] members, uint256 threshold, uint256 votingDuration, Policy policy)`. Chỉ xưởng gọi. Kiểm tra theo thứ tự:

| Bước | Điều kiện | Lỗi |
|---|---|---|
| 1 | `1 ≤ bytes(name).length ≤ 80` | `InvalidName()` |
| 2 | `token ≠ address(0)` | `InvalidConfig()` |
| 3 | `2 ≤ members.length ≤ 20` | `InvalidMembers()` |
| 4 | mỗi phần tử ≠ `address(0)`, ≠ `token`, không trùng | `InvalidMembers()` |
| 5 | `validThreshold(threshold, members.length)` | `InvalidThreshold()` |
| 6 | `3.600 ≤ votingDuration ≤ 2.592.000` | `InvalidPeriod()` |
| 7 | `validPolicy(policy)` (§2.1) | `InvalidPolicy()` |

Ghi: `name`, `token`, `threshold`, `votingDuration`, `policy`, `_members`, `isMember`. `epoch = 0`, `closed = false`, mọi bộ đếm bằng 0. Phát `PolicyChanged(...)` như két cũ (`CommunityFund.sol:169–174`), để indexer khởi tạo chính sách giống quỹ cũ.

### 7.3 Tiền vào

| Hàm | Ai gọi | Kiểm tra theo thứ tự → lỗi | Ghi trạng thái | Event (theo thứ tự) | Gọi ra ngoài |
|---|---|---|---|---|---|
| `contribute(uint256 amount) returns (uint256 shares)` | thành viên | (1) `!closed` → `Closed()`; (2) `isMember[sender]` → `NotMember()`; (3) `amount > 0` → `InvalidAmount()`; (4) đặt lại nếu cần, tính `shares` (§5.1); `shares > 0` → `ZeroShares()` | `sharesOf`, `totalShares`, `memberCapital`, `contributedBy[sender] += amount`, `totalContributed += amount` | `SharesReset` (nếu đặt lại), `Contributed(sender, amount, shares)` | `safeTransferFrom(sender, this, amount)` |
| `donate(uint256 amount)` | **bất kỳ ai** (R-21) | (1) `!closed` → `Closed()`; (2) `amount > 0` → `InvalidAmount()` | `totalDonated += amount` | `Donated(sender, amount)` | `safeTransferFrom(sender, this, amount)` |

Cả hai có `nonReentrant`. Ứng dụng xin `approve` đúng bằng `amount` cho đúng địa chỉ két (R-26).

### 7.4 Tiền ra ngoài đề xuất

| Hàm | Ai gọi | Kiểm tra theo thứ tự → lỗi | Ghi trạng thái | Event (theo thứ tự) | Gọi ra ngoài |
|---|---|---|---|---|---|
| `leave() returns (uint256 payout)` | thành viên (R-50) | (1) `!closed` → `Closed()`; (2) `isMember[sender]` → `NotMember()`; (3) `N ≥ 2` → `CannotLeave()` | Rút phần (§5.1); `totalExitPaid += payout`; xóa khỏi `_members` (đổi chỗ với phần tử cuối rồi bỏ); `isMember = false`; `clampThreshold`; `epoch += 1` | `MemberExited(sender, 0, k, payout)`, `ThresholdChanged` (nếu đổi), `EpochAdvanced(epoch)` | `safeTransfer(sender, payout)` nếu `payout > 0` |
| `claim() returns (uint256 payout)` | thành viên, khi đã giải thể (R-54) | (1) `closed` → `NotClosed()`; (2) `isMember[sender]` → `NotMember()` | Nhận phần (§5.1); `totalExitPaid += payout`; xóa khỏi `_members`; `isMember = false`. **Không** tăng `epoch`, không chỉnh ngưỡng | `MemberExited(sender, 2, k, payout)` | `safeTransfer(sender, payout)` nếu `payout > 0` |

`leave` không bao giờ bị chặn bởi trạng thái của đề xuất nào (INV-36). Rời quỹ làm mọi đề xuất đang mở thành `Superseded` (R-12).

### 7.5 Tạo đề xuất

**Giữ giao diện của két cũ** (`CommunityFund.sol:248`), để màn hình tạo đề xuất dùng lại được:

`createProposal(uint8 kind, address target, uint256 value, string description) returns (uint256 id)`

`enum Kind` giữ thứ tự cũ (`CommunityFund.sol:36–43`) và thêm `Dissolve` ở cuối:

| `kind` | Tên | `target` | `value` | Kiểm tra theo loại (theo thứ tự) → lỗi |
|---|---|---|---|---|
| 0 | `Spend` | người nhận | số tiền | `validAccount(target)` → `InvalidRecipient()`; `value > 0` → `InvalidAmount()` |
| 1 | `AddMember` | người được thêm | PHẢI 0 | `value = 0` → `InvalidPayload()`; `validAccount(target)` → `InvalidAccount()`; `!isMember[target]` và `N < 20` → `InvalidMemberChange()` |
| 2 | `RemoveMember` | người bị loại | PHẢI 0 | `value = 0` → `InvalidPayload()`; `isMember[target]` và `N ≥ 2` → `InvalidMemberChange()` |
| 3 | `SetThreshold` | PHẢI 0 | ngưỡng mới | `target = 0` → `InvalidPayload()`; `validThreshold(value, N)` → `InvalidThreshold()`; `value ≠ threshold` → `ThresholdUnchanged()` |
| 4 | `SetPolicy` | PHẢI 0 | chính sách đã gói bằng `packPolicy` | `target = 0` → `InvalidPayload()`; `value >> 128 = 0` và `validPolicy(unpack(value))` → `InvalidPolicy()`; khác chính sách hiện tại → `PolicyUnchanged()` |
| 5 | `ReplaceMember` | ví cũ | `uint160(ví mới)` | `N ≥ 3` và `isMember[target]` → `InvalidMemberChange()`; `value >> 160 = 0` và `validAccount(address(value))` → `InvalidAccount()`; `!isMember[address(value)]` → `InvalidMemberChange()` |
| 6 | `Dissolve` | người nhận ngăn chung (§6 (a)) | PHẢI 0 | `value = 0` → `InvalidPayload()`; `validAccount(target)` → `InvalidRecipient()` |

Một `kind` ngoài 0–6 bị bộ giải mã ABI từ chối (revert không có dữ liệu).

**Kiểm tra chung, trước kiểm tra theo loại:** (1) `!closed` → `Closed()`; (2) `isMember[sender]` → `NotMember()`; (3) `1 ≤ bytes(description).length ≤ 280` → `InvalidDescription()`.

**Số phiếu cần, chốt lúc tạo** (R-33, R-34; `main:docs/onchain/30` §5.4.2). `B` là `token.balanceOf(this)` **lúc tạo**:

```
nếu kind = ReplaceMember:                      required ← N − 1
ngược lại nếu policy.largeSpendBps = 0:        required ← M
ngược lại nếu kind ≠ Spend:                    required ← largeRequired(N)
ngược lại nếu value × 10.000 > B × policy.largeSpendBps:
                                               required ← largeRequired(N)
ngược lại:                                     required ← M
```

Không kiểm tra số dư khi tạo đề xuất chi (R-45). Khi `B = 0` và duyệt khoản lớn đang bật, mọi khoản chi dương đều là khoản lớn.

**Ghi và event:** `id = proposalCount()`. Ghi 13 trường cũ cùng `required`; `deadline = now + votingDuration`. Phát `ProposalCreated(id, sender, target, value, deadline, kind, description)`, cùng chữ ký với két cũ.

**Hai hàm phụ giữ từ két cũ** (luồng yêu cầu chi CLB, R-76; máy chủ đọc `requestHash` ở `apps/backend/src/requests.ts:229–234`, web ở `apps/web/src/pages/Proposal.tsx:99–106`):

| Hàm | Kiểm tra theo thứ tự → lỗi | Tác dụng | Event |
|---|---|---|---|
| `createRequestProposal(address recipient, uint256 amount, string description, bytes32 digest) returns (uint256 id)` | (1) `digest ≠ 0` → `InvalidEvidence()`; (2) như `createProposal(Spend, recipient, amount, description)` | `requestHash[id] = digest` | `ProposalCreated`, rồi `EvidenceAttached(id, sender, digest, "Request details")` (giống `CommunityTreasury.sol:44–52`) |
| `attachEvidence(uint256 id, bytes32 digest, string label)` | (1) `id < proposalCount` → `UnknownProposal()`; (2) `isMember[sender]` → `NotMember()`; (3) `digest ≠ 0` và `1 ≤ bytes(label).length ≤ 80` → `InvalidEvidence()` | không ghi | `EvidenceAttached(id, sender, digest, label)` |

`attachEvidence` được gọi ở mọi trạng thái của đề xuất, kể cả khi quỹ đã đóng (hóa đơn thường có sau khi chi).

### 7.6 Bỏ phiếu, phủ quyết, hủy, thực thi

**`vote(uint256 id, bool approve)`**, thành viên:

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount` | `UnknownProposal()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3 | `state(id) = Active` | `NotActive()` |
| 4 | `votes[id][sender] = 0` | `AlreadyVoted()` |
| 5 | Ghi `votes[id][sender] = approve ? 1 : 2`; tăng `approvals` hoặc `rejections` | |
| 6 | Nếu `approve` và `approvals = required`: `approvedAt = now`; `executableAt = now + delay(kind)`; `executionDeadline = executableAt + EXECUTION_WINDOW` | |
| 7 | Phát `VoteCast(id, sender, approve)` | |
| 8 | Nếu bước 6 xảy ra: phát `ProposalApproved(id, executableAt, executionDeadline)`. Nếu `!approve` và `N − rejections < required`: phát `ProposalRejected(id)` | |

**`veto(uint256 id)`**, thành viên (R-42, R-13):

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount` | `UnknownProposal()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3a | **Nếu** `kind = ReplaceMember` và `sender = recipient` (chủ ví cũ): yêu cầu `state(id) ∈ {Active, Timelocked}`. Ghi `vetoed[id][sender] = true`, `isVetoed = true`. Phát `VetoCast(id, sender, vetoes)` rồi `ProposalVetoed(id)`. Kết thúc | `NotVetoable()` |
| 3b | **Ngược lại:** `policy.vetoThreshold > 0` | `VetoDisabled()` |
| 4 | `state(id) = Timelocked` | `NotVetoable()` |
| 5 | `!vetoed[id][sender]` | `AlreadyVetoed()` |
| 6 | `vetoed[id][sender] = true`; `vetoes += 1` | |
| 7 | Phát `VetoCast(id, sender, vetoes)` | |
| 8 | Nếu `vetoes ≥ vetoRequired(N)`: `isVetoed = true`; phát `ProposalVetoed(id)` | |

Người đã bỏ phiếu đồng ý vẫn phủ quyết được.

**`cancel(uint256 id)`**, người đề xuất (R-37): (1) `id < proposalCount` → `UnknownProposal()`; (2) `sender = proposer` → `NotProposer()`; (3) `state(id) ∈ {Active, Timelocked, Executable}` → `NotCancellable()`. Ghi `cancelled = true`. Phát `ProposalCancelled(id, sender)`.

**`execute(uint256 id)`**, **bất kỳ địa chỉ nào** (R-43, ĐÃ CHỐT O7), `nonReentrant`. Kiểm tra chung: (1) `id < proposalCount` → `UnknownProposal()`; (2) `state(id) = Executable` → `NotExecutable()`. Sau đó theo loại:

| Loại | Kiểm tra lại → lỗi | Ghi trạng thái (theo thứ tự) | Event (theo thứ tự) | Gọi ra ngoài |
|---|---|---|---|---|
| `Spend` | `B ≥ amount` → `InsufficientBalance()` | `executed = true`; trừ `memberCapital` theo §5.1; `totalPaidOut += amount` | `ProposalExecuted(id, sender, recipient, amount)` | `safeTransfer(recipient, amount)` |
| `AddMember` | `!isMember[recipient]`, `N < 20` → `InvalidMemberChange()` | `executed`; thêm thành viên; `clampThreshold`; `epoch += 1` | `ProposalExecuted`, `MemberAdded(recipient)`, `ThresholdChanged` (nếu đổi), `EpochAdvanced` | — |
| `RemoveMember` | `isMember[recipient]`, `N ≥ 2` → `InvalidMemberChange()` | `executed`; rút phần (§5.1), `totalExitPaid += payout`; xóa thành viên; `clampThreshold`; `epoch += 1` | `ProposalExecuted`, `MemberExited(recipient, 1, k, payout)`, `ThresholdChanged` (nếu đổi), `EpochAdvanced` | `safeTransfer(recipient, payout)` nếu `payout > 0` |
| `ReplaceMember` | `N ≥ 3`, `isMember[recipient]`, `!isMember[mới]` → `InvalidMemberChange()` | `executed`; chuyển `sharesOf`, `contributedBy`; thay địa chỉ tại đúng vị trí trong `_members`; `isMember`; `epoch += 1` | `ProposalExecuted`, `MemberReplaced(cũ, mới)`, `EpochAdvanced` | — |
| `SetThreshold` | `validThreshold(amount, N)` và khác hiện tại → `InvalidThreshold()` | `executed`; `threshold = amount`; `epoch += 1` | `ProposalExecuted`, `ThresholdChanged(amount)`, `EpochAdvanced` | — |
| `SetPolicy` | `validPolicy` và khác hiện tại → `InvalidPolicy()` | `executed`; `policy = unpack(amount)`; `epoch += 1` | `ProposalExecuted`, `PolicyChanged(...)`, `EpochAdvanced` | — |
| `Dissolve` | — | `executed`; `cp = B − MC`; `amount = cp`; `totalPaidOut += cp`; `closed = true`; `epoch += 1` | `ProposalExecuted(id, sender, recipient, cp)`, `FundClosed(id, B, MC, recipient, cp)`, `EpochAdvanced` | `safeTransfer(recipient, cp)` nếu `cp > 0` |

- Các "kiểm tra lại" không bao giờ thất bại khi bất biến INV-19 đúng (`N`, `M`, chính sách chỉ đổi khi `epoch` đổi). Chúng là lớp phòng thủ thứ hai.
- Chuyển token thất bại thì cả giao dịch revert. Đề xuất vẫn `Executable` và thử lại được tới `executionDeadline` (R-45).


### 7.7 Hàm đọc

| Hàm | Trả về | Giống két cũ? |
|---|---|---|
| `name()`, `token()`, `votingDuration()` | cấu hình | Có |
| `threshold()`, `policy()`, `epoch()` | luật hiện tại | Có |
| `closed()` | quỹ đã giải thể chưa | Mới |
| `members() returns (address[])`, `isMember(address)` | thành viên | Có |
| `memberCount()` | `N` | Mới |
| `sharesOf(address)`, `totalShares()`, `memberCapital()`, `commonPool()` | phần sở hữu | Mới |
| `previewContribute(uint256)`, `previewExit(address)`, `previewClaim(address)` | §5.3 | Mới; thay `shareOf` của két cũ |
| `contributedBy(address)`, `totalContributed()`, `totalDonated()`, `totalPaidOut()`, `totalExitPaid()` | sổ đối soát | Mới; thay `contributions`, `totalContributions` |
| `proposalCount()` | | Có |
| `getProposal(uint256) returns (Proposal)` | §3.1; `UnknownProposal()` nếu không có | Có tên, khác kiểu trả về |
| `state(uint256) returns (uint8)` | §4 | Có tên, khác nghĩa mã |
| `requiredApprovals(uint256)` | `required` đã chốt lúc tạo | Có tên; két cũ tính lại mỗi lần đọc |
| `votes(uint256, address) returns (uint8)`, `vetoed(uint256, address) returns (bool)` | | Có |
| `requestHash(uint256) returns (bytes32)` | | Có (như `CommunityTreasury`) |
| `packPolicy(Policy) pure returns (uint256)` | | Có |
| `sharedFundVersion() pure returns (uint256)` | `1` | Mới |
| Các hằng số ở §2.2 | | |

**Nhận ra loại két.** Hôm nay web và máy chủ coi một quỹ là CLB khi `treasuryVersion()` trả `2`. Gọi hàm này lỗi thì coi là quỹ thường (`apps/web/src/chain.ts:244–247`, `apps/backend/src/requests.ts:84–90`). `SharedFund` **không** có `treasuryVersion`. Nếu không sửa, code cũ sẽ coi `SharedFund` là `CommunityFund` cũ. S3 và S4 PHẢI gọi `sharedFundVersion()` trước tiên. Máy chủ còn biết loại két qua xưởng đã tạo ra nó.

### 7.8 Những gì `SharedFund` không có

- `voteBySig` và EIP-712 (O4, **ĐÃ CHỐT**): máy chủ không gửi hộ phiếu cho quỹ `SharedFund` (R-74). Relayer chỉ còn cho quỹ CLB cũ.
- `queue`: chờ tự bắt đầu (§4).
- Chi cho nhiều người nhận một lúc (K7): không làm tuần này, vì đổi két ([07](07-plan.md) §4.4).
- `contributeWithPermit`, trần số dư `maxBalance`, kiểm `TransferMismatch`, danh sách nhiều tài sản: có trên `main`, không cần cho tUSD thử nghiệm. Ghi ở [06](06-gap.md) §3.
- `shareOf`, `contributions`, `totalContributions`: thay bằng hàm ở §7.7.

---

## 8. Chỗ nối: event

**In đậm** = `indexed`. Cột "Nguồn" cho biết chữ ký lấy từ đâu: "cũ" = giống hệt két cũ (`packages/shared/src/abi.ts:16–30`), nên indexer giải mã chung được; "main" = theo `main:docs/onchain/33` §1.

| Event | Tham số | Phát bởi | Nguồn |
|---|---|---|---|
| `FundCreated` (xưởng) | **`address fund`**, **`address creator`**, `string name` | `createFund` | cũ |
| `Contributed` | **`address member`**, `uint256 amount`, `uint256 shares` | `contribute` | main |
| `SharesReset` | `uint256 previousTotalShares`, `uint256 previousMemberCapital` | `contribute` (trước `Contributed`) | main |
| `Donated` | **`address donor`**, `uint256 amount` | `donate` | main |
| `MemberExited` | **`address member`**, `uint8 reason`, `uint256 sharesBurned`, `uint256 payout` | `leave` (0), `execute` `RemoveMember` (1), `claim` (2) | main |
| `ProposalCreated` | **`uint256 id`**, **`address proposer`**, **`address recipient`**, `uint256 amount`, `uint64 deadline`, `uint8 kind`, `string description` | `createProposal`, `createRequestProposal` | cũ |
| `VoteCast` | **`uint256 id`**, **`address member`**, `bool approve` | `vote` | cũ |
| `ProposalApproved` | **`uint256 id`**, `uint64 executableAt`, `uint64 executionDeadline` | `vote` (phiếu quyết định) | main |
| `ProposalRejected` | **`uint256 id`** | `vote` | main |
| `VetoCast` | **`uint256 id`**, **`address member`**, `uint256 vetoes` | `veto` | cũ |
| `ProposalVetoed` | **`uint256 id`** | `veto` | main |
| `ProposalCancelled` | **`uint256 id`**, **`address proposer`** | `cancel` | cũ |
| `ProposalExecuted` | **`uint256 id`**, **`address executor`**, **`address recipient`**, `uint256 amount` | `execute` | cũ |
| `MemberAdded` | **`address member`** | `execute` `AddMember` | cũ |
| `MemberReplaced` | **`address oldMember`**, **`address newMember`** | `execute` `ReplaceMember` | cũ |
| `ThresholdChanged` | `uint256 threshold` | `execute` `SetThreshold`; khi `N` đổi làm `M` đổi | cũ |
| `PolicyChanged` | `uint32 largeSpendBps`, `uint32 largeThreshold`, `uint32 timelock`, `uint32 vetoThreshold` | constructor; `execute` `SetPolicy` | cũ |
| `EvidenceAttached` | **`uint256 id`**, **`address member`**, `bytes32 digest`, `string label` | `attachEvidence`, `createRequestProposal` | cũ |
| `EpochAdvanced` | `uint32 epoch` | mọi thao tác ở §4.4 | main |
| `FundClosed` | **`uint256 proposalId`**, `uint256 balance`, `uint256 memberCapital`, `address commonPoolRecipient`, `uint256 commonPoolPaid` | `execute` `Dissolve` | main, thêm 2 trường cho §6 (a) |

Két cũ phát `Contribution` và `MemberRemoved`, còn `SharedFund` không phát hai event này. Thay vào đó là `Contributed` và `MemberExited`.

Không có event khi đề xuất chuyển sang `Expired`, `Executable` hay `Superseded`. Off-chain tự suy ra theo §4.2; `Superseded` suy ra từ `EpochAdvanced`.

---

## 9. Chỗ nối: lỗi

Tên lỗi theo `main:docs/onchain/33` §2, trừ `InvalidPayload` là mới. Thông điệp là chữ giao diện hiển thị.

| Lỗi | Khi | Thông điệp |
|---|---|---|
| `InvalidConfig()` | Token bằng địa chỉ 0 (xưởng hoặc két) | Cấu hình quỹ không hợp lệ. |
| `CreatorNotMember()` | Người tạo không có trong danh sách | Bạn phải là một thành viên của quỹ bạn tạo. |
| `IndexOutOfRange()` | `fundAt(i)` với `i` quá lớn | (lỗi nội bộ) |
| `InvalidName()` | Tên rỗng hoặc dài quá 80 byte | Tên quỹ phải dài từ 1 tới 80 byte. |
| `InvalidMembers()` | Số thành viên ngoài 2–20, có địa chỉ 0, địa chỉ tUSD, hoặc trùng | Danh sách thành viên không hợp lệ (2–20 người, không trùng). |
| `InvalidThreshold()` | Ngưỡng không phải đa số hoặc lớn hơn số thành viên | Ngưỡng duyệt phải là đa số và không vượt số thành viên. |
| `InvalidPeriod()` | Hạn bỏ phiếu ngoài 1 giờ–30 ngày | Thời hạn bỏ phiếu phải từ 1 giờ tới 30 ngày. |
| `InvalidPolicy()` | Chính sách sai §2.1 | Chính sách duyệt chi không hợp lệ. |
| `Closed()` | Thao tác cần quỹ mở nhưng quỹ đã giải thể | Quỹ đã giải thể. Bạn chỉ có thể nhận phần của mình. |
| `NotClosed()` | `claim()` khi quỹ chưa giải thể | Quỹ chưa giải thể. Hãy dùng "Rời quỹ". |
| `NotMember()` | Người gọi không phải thành viên | Bạn không phải thành viên của quỹ này. |
| `InvalidAmount()` | Số tiền bằng 0 | Số tiền phải lớn hơn 0. |
| `ZeroShares()` | Số tiền góp quá nhỏ để tạo đơn vị sở hữu | Số tiền góp quá nhỏ. |
| `CannotLeave()` | Rời quỹ khi chỉ còn 1 thành viên | Bạn là thành viên cuối cùng. Hãy đề xuất giải thể quỹ để nhận lại tiền. |
| `UnknownProposal()` | `id` không tồn tại | Không tìm thấy đề xuất. |
| `InvalidDescription()` | Mô tả rỗng hoặc dài quá 280 byte | Mô tả phải dài từ 1 tới 280 byte. |
| `InvalidRecipient()` | Người nhận là địa chỉ 0, chính quỹ hoặc tUSD | Địa chỉ người nhận không hợp lệ. |
| `InvalidAccount()` | Địa chỉ thành viên mới không hợp lệ | Địa chỉ ví không hợp lệ. |
| `InvalidPayload()` | Tham số không dùng của loại đề xuất khác 0 (§7.5) | Dữ liệu đề xuất không hợp lệ. |
| `InvalidMemberChange()` | Thêm, loại, thay ví không hợp lệ với tập hiện tại | Thay đổi thành viên không hợp lệ. |
| `ThresholdUnchanged()` | Ngưỡng đề xuất bằng ngưỡng hiện tại | Ngưỡng mới phải khác ngưỡng hiện tại. |
| `PolicyUnchanged()` | Chính sách đề xuất giống hiện tại | Chính sách mới phải khác chính sách hiện tại. |
| `NotActive()` | Bỏ phiếu khi đề xuất không còn `Active` | Đề xuất không còn nhận phiếu. |
| `AlreadyVoted()` | Bỏ phiếu lần hai | Bạn đã bỏ phiếu cho đề xuất này. |
| `VetoDisabled()` | Phủ quyết thường khi quỹ tắt phủ quyết | Quỹ này không bật phủ quyết. |
| `NotVetoable()` | Phủ quyết ngoài thời gian được phép | Chỉ phủ quyết được trong thời gian chờ. |
| `AlreadyVetoed()` | Phủ quyết lần hai | Bạn đã phủ quyết đề xuất này. |
| `NotProposer()` | Hủy đề xuất của người khác | Chỉ người tạo đề xuất mới hủy được. |
| `NotCancellable()` | Hủy đề xuất đã kết thúc | Đề xuất đã kết thúc, không hủy được nữa. |
| `NotExecutable()` | Thực thi khi không ở `Executable` | Đề xuất chưa hết thời gian chờ, hoặc đã hết hạn thực thi. |
| `InsufficientBalance()` | Thực thi chi khi số dư nhỏ hơn số tiền | Quỹ chưa đủ tiền cho khoản chi này. Có thể thử lại khi quỹ có thêm tiền. |
| `InvalidEvidence()` | Mã băm bằng 0 hoặc nhãn sai độ dài | Chứng từ không hợp lệ. |
| `CommonPoolNotEmpty()` | Chỉ khi chốt O2 = (b): tạo đề xuất giải thể khi ngăn chung > 0 | Hãy chi hết tiền ủng hộ trước khi giải thể. |

Lỗi của thư viện (`ERC20InsufficientBalance`, `ERC20InsufficientAllowance`, `SafeERC20FailedOperation`, `ReentrancyGuardReentrantCall`) và thông điệp của chúng: `main:docs/onchain/33` §2.5. Mọi lỗi trên PHẢI có trong ABI lỗi chung ở `packages/shared` (hôm nay là `contractErrorAbi`, `packages/shared/src/abi.ts:68`).

---

## 10. Bất biến (B4)

Viết theo `main:docs/onchain/34`, đổi tên biến cho khớp `SharedFund`. Cột "Kiểm bằng": **H** = test bất biến có handler (`forge` invariant); **U** = test đơn vị; **B** = test biên thời gian.

| Mã `main` | Phát biểu cho `SharedFund` | Kiểm bằng |
|---|---|---|
| INV-01 | Token chỉ ra khỏi két qua: thực thi `Spend`, ngăn chung khi thực thi `Dissolve`, `leave`, thực thi `RemoveMember`, `claim`. Tổng token đã ra `= totalPaidOut + totalExitPaid` | H |
| INV-03 | Mỗi đề xuất có `executed = true` tối đa một lần | H |
| INV-04 | `execute(id)` chỉ thành công khi `state(id) = Executable` | H, B |
| INV-05 | Thực thi `Spend` khi `B < amount` revert và không đổi trạng thái | U |
| INV-08 | Ma trận quyền: `contribute`, `createProposal`, `vote`, `veto`, `leave`, `claim`, `attachEvidence` chỉ thành viên; `cancel` chỉ người đề xuất; `execute`, `donate` mở cho mọi người | U |
| INV-09 | `votes[id][m]` đổi từ 0 sang 1 hoặc 2 tối đa một lần | H |
| INV-10 | `approvals`, `rejections` bằng số phiếu 1 và 2 đã ghi; `approvals + rejections ≤ N` lúc tạo | H |
| INV-13 | Khi mở: `2 ≤ N ≤ 20` lúc tạo, `1 ≤ N ≤ 20` sau đó, và `majority(N) ≤ M ≤ N`. Mọi đề xuất: `majority(N_p) ≤ required ≤ N_p` (thay ví: `required = N_p − 1`) | H |
| INV-15 | `Executed`, `Cancelled`, `Vetoed`, `Superseded` không bao giờ đổi. `Rejected` và `Expired` chỉ có thể thành `Superseded` (§4.2). Không trạng thái kết thúc nào quay lại `Active`, `Timelocked`, `Executable`. Câu chữ sửa ngày 10/12/2026 cho khớp §4.2; két giữ nguyên | H |
| INV-17 | `_members` không trùng, không có địa chỉ 0; khớp `isMember` | H |
| INV-18 | Người vào sau không bỏ phiếu được cho đề xuất cũ | U |
| INV-19 | `N`, `M`, chính sách hoặc `closed` đổi thì `epoch` tăng đúng 1 trong cùng giao dịch (trừ `claim`) | H |
| INV-20 | `B ≥ totalContributed + totalDonated − totalPaidOut − totalExitPaid`; bằng nhau khi không có tiền gửi thẳng | H |
| INV-21 | `Σ contributedBy = totalContributed` | H |
| INV-40 | `Σ sharesOf[thành viên] = totalShares`; người không phải thành viên có `sharesOf = 0` | H |
| INV-41 | `memberCapital ≤ B` | H |
| INV-42 | `totalShares = 0 ⇒ memberCapital = 0` | H |
| INV-37 | Mỗi lần rời hoặc bị loại: `payout ≤ k × MC / S` (trước khi rút); giá trị mỗi đơn vị của người ở lại không giảm | H |
| INV-38 | Sau `contribute` không đặt lại: giá trị phần của người khác không giảm | H |
| INV-39 | Thực thi `Spend` `y` (ĐÃ CHỐT O15; `B`, `MC`, `CP = B − MC` lấy trước khi chi): `memberCapital` giảm đúng `y − CP` nếu `y > CP`, ngược lại 0. Khác INV-39 của `main` ([06](06-gap.md) GAP-28) | U, H |
| INV-45 | `leave` và `RemoveMember` không làm giảm `B − memberCapital` | H |
| INV-44 | Sau `claim` của thành viên cuối cùng: `B = 0` | U |
| INV-33 | Mọi đề xuất đã thực thi: thời điểm thực thi `≥ approvedAt + 60`; thay ví `≥ approvedAt + 259.200` | B, H |
| INV-34 | Không thực thi nào khi `now ≥ executionDeadline` | B |
| INV-35 | Đề xuất `isVetoed` không bao giờ thực thi; mỗi người phủ quyết thường tối đa 1 lần | H |
| INV-36 | Khi mở và `N ≥ 2`, `leave()` chỉ revert nếu chuyển token thất bại | H |
| INV-43 | Khi `closed`: `contribute`, `donate`, `createProposal`, `leave` revert; `epoch` không đổi nữa | U, H |
| INV-46 | Đề xuất thay ví nhắm vào X không thực thi nếu X đã phủ quyết trước `executableAt` | U |
| INV-47 | `required` bằng đúng công thức §7.5 tính với `B`, `N`, `M`, chính sách lúc tạo | U |

**Thiết kế test bất biến có handler.**
- Người đóng vai: 5 thành viên ban đầu và 1 người ngoài.
- Hàm handler: `contribute`, `donate`, gửi thẳng token, tạo đề xuất (mọi loại), `vote`, `veto`, `cancel`, `execute`, `leave`, `claim`, tua thời gian (`vm.warp`, 0–8 ngày).
- Biến ma: tổng tiền vào theo từng đường, tổng tiền ra, trạng thái kết thúc đầu tiên của mỗi đề xuất, giá trị mỗi đơn vị trước và sau mỗi thao tác.
- Cấu hình: dùng `[invariant]` hiện có trong `contracts/foundry.toml` (`runs = 128`, `depth = 64`). Giữ `fail_on_revert = false`.

---

## 11. Kế hoạch test

Viết test **trước** mã két. Ca lỗi viết trước ca đúng. Mỗi lỗi ở §9 có ít nhất một ca. File đề xuất: `contracts/test/SharedFund.t.sol` (đơn vị), `SharedFund.time.t.sol` (biên thời gian), `SharedFund.invariant.t.sol` (bất biến), `SharedFundFactory.t.sol`.

### 11.1 Ca lỗi

| Mã | Ca | Kỳ vọng | Luật |
|---|---|---|---|
| T-01 | Xưởng: triển khai với token = 0 | `InvalidConfig()` | — |
| T-02 | `createFund` mà người gọi không có trong `members` | `CreatorNotMember()` | R-04 |
| T-03 | Tên rỗng; tên 81 byte | `InvalidName()` | — |
| T-04 | 1 thành viên; 21 thành viên; có địa chỉ 0; có địa chỉ tUSD; trùng địa chỉ | `InvalidMembers()` | R-04 |
| T-05 | `N = 4`: `M = 2`; `M = 5` | `InvalidThreshold()` | R-05 |
| T-06 | `votingDuration` = 3.599; = 2.592.001 | `InvalidPeriod()` | R-36 |
| T-07 | `timelock` = 0; = 59; = 1.209.601; `largeSpendBps = 10.001`; `largeSpendBps > 0` mà `largeThreshold = 0`; `largeThreshold = 21`; `vetoThreshold = 21` | `InvalidPolicy()` | R-40 |
| T-08 | `fundAt(fundCount())` | `IndexOutOfRange()` | — |
| T-09 | Người ngoài `contribute` | `NotMember()` | R-20 |
| T-10 | `contribute(0)`; `donate(0)` | `InvalidAmount()` | — |
| T-11 | Fuzz: mọi lần góp `x ≥ 1` đều cho `s ≥ 1`. Lý do: `S/MC` bắt đầu ở 10⁶ và chỉ giảm dưới 1 đơn vị mỗi lần làm tròn, nên `ZeroShares()` không có đường bình thường để xảy ra; nó là lớp phòng thủ như các "kiểm tra lại" ở §7.6 | Không lần nào revert `ZeroShares()` | R-20 |
| T-12 | `contribute`, `donate`, `createProposal`, `leave` sau giải thể | `Closed()` | R-54 |
| T-13 | `claim` khi quỹ còn mở | `NotClosed()` | R-54 |
| T-14 | Người ngoài `claim` sau giải thể | `NotMember()` | — |
| T-15 | Thành viên cuối cùng `leave` | `CannotLeave()` | R-50 |
| T-16 | Người ngoài `leave` | `NotMember()` | — |
| T-17 | Người ngoài `createProposal` | `NotMember()` | R-31 |
| T-18 | Mô tả rỗng; 281 byte | `InvalidDescription()` | R-31 |
| T-19 | `Spend` tới địa chỉ 0, chính két, tUSD | `InvalidRecipient()` | R-32 |
| T-20 | `Spend` số tiền 0 | `InvalidAmount()` | — |
| T-21 | `AddMember` với `value ≠ 0`; `SetThreshold` với `target ≠ 0`; `Dissolve` với `value ≠ 0` | `InvalidPayload()` | — |
| T-22 | `AddMember` địa chỉ 0 / tUSD; `ReplaceMember` ví mới là địa chỉ 0, hoặc `value >> 160 ≠ 0` | `InvalidAccount()` | — |
| T-23 | `AddMember` người đã là thành viên; khi `N = 20`. `RemoveMember` người ngoài. `ReplaceMember` khi `N = 2`; ví mới đã là thành viên | `InvalidMemberChange()` | R-11, R-13 |
| T-24 | `SetThreshold` ngoài khoảng đa số | `InvalidThreshold()` | R-05 |
| T-25 | `SetThreshold` bằng ngưỡng hiện tại | `ThresholdUnchanged()` | — |
| T-26 | `SetPolicy` sai §2.1; `value >> 128 ≠ 0` | `InvalidPolicy()` | — |
| T-27 | `SetPolicy` giống hiện tại | `PolicyUnchanged()` | — |
| T-28 | `Dissolve` với người nhận ngăn chung là địa chỉ 0 | `InvalidRecipient()` | R-53 |
| T-29 | `vote`, `veto`, `cancel`, `execute`, `attachEvidence`, `getProposal`, `state` với `id` không tồn tại | `UnknownProposal()` | — |
| T-30 | Người ngoài `vote`, `veto`, `attachEvidence` | `NotMember()` | — |
| T-31 | Bỏ phiếu khi đề xuất đang `Timelocked`; đã `Rejected`; đã `Superseded` | `NotActive()` | R-35 |
| T-32 | Bỏ phiếu lần hai (cả đổi ý) | `AlreadyVoted()` | R-35 |
| T-33 | Phủ quyết thường khi `vetoThreshold = 0` | `VetoDisabled()` | R-42 |
| T-34 | Phủ quyết thường khi `Active`; khi `t = executableAt`; chủ ví cũ phủ quyết khi `Executable` | `NotVetoable()` | R-42 |
| T-35 | Phủ quyết lần hai | `AlreadyVetoed()` | R-42 |
| T-36 | Người khác hủy | `NotProposer()` | R-37 |
| T-37 | Hủy đề xuất đã `Executed`, `Expired`, `Superseded` | `NotCancellable()` | R-37 |
| T-38 | Thực thi khi `Active`; khi `Timelocked` (`t = executableAt − 1`); khi `t = executionDeadline`; khi `Vetoed`; khi `Superseded`; lần thứ hai | `NotExecutable()` | R-40, R-44, R-45 |
| T-39 | Thực thi `Spend` 500 khi két còn 400 | `InsufficientBalance()`; trạng thái không đổi; nạp thêm 100 rồi thực thi lại thành công | R-45 |
| T-40 | `createRequestProposal` với `digest = 0`; `attachEvidence` với `digest = 0`, nhãn rỗng, nhãn 81 byte | `InvalidEvidence()` | R-76 |
| T-41 | Góp mà chưa `approve` đủ | `ERC20InsufficientAllowance` | R-26 |

### 11.2 Luồng đúng

| Mã | Ca | Kỳ vọng | Luật |
|---|---|---|---|
| T-42 | `createFund` hợp lệ | `FundCreated(fund, creator, name)`; các hàm đọc trả đúng tham số; `sharedFundVersion() = 1`; `PolicyChanged` phát trong constructor | R-01 |
| T-43 | Người ngoài và thành viên `donate` | `Donated`; `MC`, `S` không đổi; `commonPool` tăng | R-21 |
| T-44 | Chuyển thẳng tUSD vào két | `commonPool` tăng; `MC` không đổi | R-22 |
| T-45 | Phiếu đồng ý thứ `required` | `ProposalApproved` với `executableAt = now + timelock`, `executionDeadline = executableAt + 604.800`; trạng thái `Timelocked` | R-36, R-40 |
| T-46 | Phiếu từ chối làm `N − rejections < required` | `ProposalRejected`; trạng thái `Rejected` | R-36 |
| T-47 | Người ngoài quỹ thực thi sau thời gian chờ | Thành công; `ProposalExecuted(executor = người ngoài)` | R-43 |
| T-48 | Người nhận tiền tự thực thi | Thành công | R-43 |
| T-49 | Đủ `vetoThreshold` phủ quyết, có cả người đã bầu đồng ý | `ProposalVetoed`; trạng thái `Vetoed`; thực thi revert | R-42 |
| T-50 | Thay ví: chủ ví cũ phủ quyết một mình khi quỹ tắt phủ quyết, ở `Active` và ở `Timelocked` | `Vetoed` | R-13, R-42 |
| T-51 | Thay ví đủ `N − 1` phiếu, chờ `max(timelock, 259.200)` | `sharesOf`, `contributedBy`, vị trí trong `members()` chuyển sang ví mới | R-13 |
| T-52 | `leave` khi có đề xuất `Timelocked` | Người rời nhận `previewExit` đọc ngay trước đó; đề xuất thành `Superseded`; `EpochAdvanced` | R-12, R-41, R-50 |
| T-53 | `RemoveMember` thực thi | Người bị loại nhận `previewExit`; `MemberExited(reason = 1)` | R-51 |
| T-54 | Điều chỉnh ngưỡng: `N = 3, M = 2` thêm 1 → `M = 3`; `N = 5, M = 5` một người rời → `M = 4` | `ThresholdChanged` | R-14 |
| T-55 | Thành viên thêm sau khi đề xuất được tạo cố bỏ phiếu cho đề xuất đó | `NotActive()` (đề xuất đã `Superseded`) | R-15 |
| T-56 | Đề xuất lớn cần 4 phiếu, có 3. Người ngoài ủng hộ làm nó thành khoản nhỏ theo số dư mới | `requiredApprovals` vẫn là 4; trạng thái vẫn `Active` | R-33 |
| T-57 | Duyệt khoản lớn: `N = 5, M = 3, largeSpendBps = 3.000, largeThreshold = 4, B = 10.000.000`. Chi 3.000.000 cần 3; chi 3.500.000 cần 4; `SetThreshold` cần 4 | `requiredApprovals` đúng | R-34 |
| T-58 | `createRequestProposal` hợp lệ | `requestHash(id) = digest`; `EvidenceAttached(label = "Request details")` | R-76 |
| T-59 | Giải thể (a): thực thi, rồi từng người `claim` | `FundClosed`; người nhận ngăn chung nhận đúng `CP`; đề xuất khác thành `Superseded`; người cuối nhận hết; `B = 0` | R-53, R-54 |

### 11.3 Ví dụ số (§5.2)

| Mã | Ca | Kỳ vọng |
|---|---|---|
| T-60 | V1 (sửa lỗi két cũ), 0 và 6 chữ số thập phân | B nhận đúng 10 (hoặc 10·10⁶) |
| T-61 | V2 (ủng hộ không bị mang đi) | A nhận 50. Sau khi chi 475: `MC = 50`, `CP = 425` |
| T-62 | V3 (đặt lại) | `SharesReset` phát; A rời nhận 0 |
| T-63 | V4 (D12: 400/400/200 chi 900) | `previewExit`: 40, 40, 20 |
| T-64 | V5 (quỹ chỉ có ủng hộ) | Chi trừ toàn bộ vào ngăn chung; người bị loại nhận 0 |
| T-65 | V6 (giải thể có hai ngăn) | X nhận 60, A nhận 30, B nhận 10 |
| T-75 | Ví dụ [02](02-rules.md) §10.1, cũng là quỹ QD1 của [08](08-demo.md): A, B, C góp 400, 400, 200; người ngoài ủng hộ 500; chi 900; rồi C rời | Sau khi chi: `MC = 600`, `CP = 0`, `previewExit` 240, 240, 120. C rời nhận 120; còn `MC = 480`, `CP = 0` |
| T-76 | Ví dụ CLB ở [02](02-rules.md) §10.6: 5 người góp 100; ủng hộ 9.500; chi 5.000 | `MC = 500`, `CP = 4.500`, `previewExit` mỗi người 100 |
| T-77 | Ví dụ Nhóm bạn ở [02](02-rules.md) §10.6: A, B, C góp 100; D ủng hộ 300; chi 300 | `MC = 300`, `CP = 0`, `previewExit` mỗi người 100 |

### 11.4 Biên thời gian

| Mã | Ca | Kỳ vọng |
|---|---|---|
| T-66 | `deadline − 1`, `deadline`, `deadline + 1` khi chưa duyệt | `Active`, `Expired`, `Expired` |
| T-67 | `executableAt − 1`, `executableAt`, `executableAt + 1` | `Timelocked`, `Executable`, `Executable`; phủ quyết được chỉ ở mốc đầu |
| T-68 | `executionDeadline − 1`, `executionDeadline`, `executionDeadline + 1` | `Executable`, `Expired`, `Expired`; thực thi được chỉ ở mốc đầu |
| T-69 | Phiếu quyết định và `execute` trong cùng block | `NotExecutable()` |

### 11.5 Bất biến, fuzz, hồi quy, triển khai

| Mã | Ca | Kỳ vọng |
|---|---|---|
| T-70 | Test bất biến có handler cho mọi dòng **H** ở §10 | Không vi phạm sau 128 lượt × độ sâu 64 |
| T-71 | Fuzz `contribute` / `leave` / chi với số tiền `1 … 10¹²` × 10⁶ | INV-37, INV-38, INV-41 đúng |
| T-72 | `forge test` toàn bộ | 73 test cũ vẫn qua, cộng mọi test mới |
| T-73 | Sau `pnpm demo:reset`, chạy `pnpm demo` hai lần (việc của S3, [05](05-app.md) §2.2) | Lần 1: `deployments/local.json` có `tokenAddress`, `factoryAddress`, `sharedFactoryAddress`; cả ba địa chỉ có mã trên chuỗi; `token()` của `SharedFundFactory` bằng `tokenAddress`. Lần 2: in "Using existing factories", không triển khai lại |
| T-74 | Đo kích thước mã chạy của `SharedFundFactory`: lần đầu trên khung két trong giờ đầu tiên, rồi sau mỗi nhóm hàm và trước Mốc 2 | ≤ 24.576 byte (giới hạn EIP-170), xem §12.2 |

---

## 12. Gas (B2)

### 12.1 Két cũ (đã đo)

Đo ngày 7/12/2026: `forge test --gas-report`, Foundry 1.8.1, solc 0.8.30, optimizer 200 lượt, EVM `cancun`. Số liệu gồm cả lượt gọi trong test fuzz và bất biến, nên số trung bình bị lệch; dùng trung vị và lớn nhất.

| Thao tác (`CommunityFund`) | Trung vị (gas) | Lớn nhất (gas) |
|---|---|---|
| `contribute` | 66.810 | 107.397 |
| `createProposal` | 151.393 | 175.486 |
| `vote` | 69.081 | 76.786 |
| `queue` | 43.166 | 58.224 |
| `veto` | 23.767 | 83.493 |
| `cancel` | 23.700 | 72.462 |
| `execute` | 43.158 | 133.492 |
| `leave` | 23.527 | 96.388 |
| `TreasuryFactory.createFund` | 3.200.188 | 3.200.188 |
| `FundFactory.createFund` | 3.318.158 | 3.384.197 |

Gas là đơn vị công việc trên chuỗi, chưa phải tiền. Đổi ra phí trên Base Sepolia cần giá gas lúc đo: **chưa kiểm**.

### 12.2 Kích thước mã (rủi ro)

Đo từ `contracts/out/` ngày 7/12/2026:

| Contract | Mã chạy (byte) | Mã khởi tạo (byte) |
|---|---|---|
| `CommunityFund` | 14.631 | 17.183 |
| `CommunityTreasury` | 14.503 | 17.053 |
| `TreasuryFactory` | 18.479 | 18.688 |

Một contract trên chuỗi tối đa **24.576 byte** mã chạy (EIP-170). Mã chạy của xưởng chứa trọn mã khởi tạo của két nó tạo ra. Vậy mã khởi tạo của `SharedFund` NÊN dưới khoảng **23.000 byte**.
- `SharedFund` bỏ `voteBySig` và EIP-712 nên nhỏ đi.
- Nhưng két thêm phần sở hữu, giải thể, nhận phần và các hàm xem trước nên lớn lên.
- Chưa biết kết quả cuối, và két **có thể vượt** 24.576 byte.

Vì vậy, trong **giờ đầu tiên** của S1, người giữ két NÊN dựng khung két: mọi biến trạng thái, mọi hàm với thân rỗng, mọi event, mọi lỗi; rồi `forge build` và đo T-74 ngay. Khung chưa có thân hàm, nên con số đo được là mức sàn. Nếu mã khởi tạo của khung đã lớn hơn của `CommunityFund` (17.183 byte), báo người giữ thiết kế ngay, trước khi viết thân hàm. Đo lại sau mỗi nhóm hàm (§7.3–§7.6) và trước Mốc 2.

Nếu vượt, xử lý theo thứ tự:
1. Bỏ bớt hàm đọc không bắt buộc (`previewContribute`, `totalPaidOut`, `totalExitPaid`).
2. Rút gọn thông báo, gộp kiểm tra lặp.
3. Bàn lại với người giữ thiết kế.

KHÔNG ĐƯỢC đổi `optimizer_runs` hay `via_ir` trong `contracts/foundry.toml`. Đổi thì bytecode của két cũ đổi: phao không còn là đúng mã đã qua 73 test cũ, và số gas ở §12.1 không còn đúng.

Anvil có cờ tắt giới hạn kích thước. Dùng cờ đó chỉ che lỗi ở máy, và B1 (Base Sepolia) sẽ hỏng. Không dùng.

### 12.3 Đo cho két mới

Đo bằng `forge test --gas-report` và `forge snapshot` trên các ca:

| Thao tác | Ca xấu nhất cần đo | Mục tiêu (`main:docs/onchain/30` §6) |
|---|---|---|
| `createFund` | 20 thành viên, tên 80 byte | < 3.000.000 |
| `contribute` có đặt lại | 20 thành viên | < 250.000 |
| `donate` | | đo |
| `createProposal` `Spend` | mô tả 280 byte | đo |
| `vote` (phiếu quyết định) | | đo |
| `veto`, `cancel` | | đo |
| `execute` `Spend`, `RemoveMember`, `Dissolve` | 20 thành viên | < 450.000 (`Spend`), < 200.000 (`RemoveMember`) |
| `leave` | 20 thành viên | < 200.000 |
| `claim` | | đo |

**Luật so sánh** (quyết định của người điều phối ngày 10/12/2026):
- So với mục tiêu bằng số gas **sau khi trừ phần hoàn**. EVM hoàn lại một phần gas, ví dụ khi đưa một ô nhớ về 0; phần hoàn tối đa bằng 1/5 số gas trước khi hoàn (EIP-3529).
- Bảng B2 và tài liệu PHẢI ghi cả số **trước khi hoàn** bên cạnh số sau hoàn.
- Vượt mục tiêu là cảnh báo cần xem lại, không phải lỗi.

Kết quả ghi vào bảng B2 (giao diện hoặc slide demo, xem [08](08-demo.md)), kèm ngày đo và phiên bản công cụ. Cách đo từng con số: xem PR #8. Đo ngày 10/12/2026: `createFund` vượt mục tiêu; số đo và quyết định ở §14.4.

---

## 13. Soi lỗi bằng Slither và `forge lint` (B3)

**Hôm nay (7/12/2026):** máy làm tài liệu **không có** `slither` và `aderyn` (`which` không tìm thấy). Có `forge` 1.8.1.

**Kế hoạch:**
1. Cài Slither. Cài công cụ lên máy cần người dùng đồng ý trước. Slither đã nằm trong lệnh kiểm chuẩn của dự án, nên không phải công nghệ mới.
2. Chạy Slither trong `contracts/` trên `SharedFund.sol` và `SharedFundFactory.sol`, bỏ qua `lib/`.
3. Đo độ phủ bằng `forge coverage --report summary`. Mục tiêu: `SharedFund.sol` NÊN phủ ≥ 90% dòng và 100% hàm `external`. Lệnh này chạy được trên dự án không: **chưa kiểm**.
4. **Không dùng Aderyn (sửa ngày 10/12/2026).** Aderyn đã ngừng: kho `Cyfrin/aderyn` trên GitHub ở trạng thái `archived` (lần đẩy cuối 17/11/2026); README của kho ghi "Aderyn is retired and no longer maintained", và các bản cài qua Homebrew, npm cùng bản tải trên GitHub đều đã rút. Người điều phối quyết dùng `forge lint` thay. `forge lint` có sẵn trong Foundry 1.8.1, không cần cài, nên không phải công nghệ mới. Chạy `forge lint` trên `SharedFund.sol` và `SharedFundFactory.sol`. Tầng 1 yêu cầu két đạt mức chuẩn production, nên PHẢI có kết quả của **cả hai** công cụ: Slither và `forge lint`. "Chuẩn production" ở đây là mục tiêu về test và công cụ soi lỗi; két vẫn chưa được kiểm toán độc lập, và KHÔNG ĐƯỢC nói khác.

**Cách báo kết quả (bắt buộc trung thực):**
- Ghi phiên bản Slither, ngày chạy, tổng số cảnh báo theo mức (High, Medium, Low, Informational).
- Mỗi cảnh báo High hoặc Medium: đã sửa (ghi commit), hoặc chấp nhận kèm lý do một câu.
- Với `forge lint`: ghi phiên bản Foundry, ngày chạy, tổng số mục theo mức của `--severity` (`high`, `med`, `low`, `info`, `gas`). Mỗi mục `high` hoặc `med`: đã sửa (ghi commit), hoặc chấp nhận kèm lý do một câu.
- KHÔNG ĐƯỢC viết rằng két đã qua kiểm toán, không có lỗi, hay an toàn tuyệt đối. Viết: "Slither X.Y báo N cảnh báo; đã sửa M; chấp nhận K, lý do ở bảng".
- Slither và `forge lint` không thay được một đợt audit thật. Câu này PHẢI có trong slide giới hạn ([08](08-demo.md) §6 mục 3).

---

## 14. Giới hạn đã biết

Ghi ngày 10/12/2026. §14.1–§14.3 là hành vi của két trên nhánh `docs/plan-1112` (`contracts/src/shared/SharedFund.sol`); §14.4 là gas; §14.5 là công cụ soi lỗi. Người điều phối quyết ngày 10/12/2026 ghi năm điểm này là giới hạn đã biết; tuần này két KHÔNG sửa điểm nào. Lời giải thích cho người dùng của §14.1 và §14.2 nằm ở [02](02-rules.md) R-L8, R-L9. Số tiền trong ví dụ viết theo tUSD cho gọn; tính theo đơn vị gốc (6 chữ số thập phân) cho cùng kết quả.

### 14.1 Chia nhỏ một khoản chi lớn để né luật duyệt khoản lớn (R-L8)

`required` tính riêng cho từng đề xuất, lúc tạo, theo số dư `B` lúc đó: khoản lớn khi `value × 10.000 > B × largeSpendBps` (§7.5; `SharedFund.sol:581`). Két không cộng các đề xuất chi đang mở. Vì vậy một khoản lớn chia thành nhiều đề xuất, mỗi đề xuất có `value × 10.000 ≤ B × largeSpendBps`, thì mỗi đề xuất chỉ cần `M` phiếu thay vì `largeRequired(N)`.

Ví dụ: mức Cân bằng, `largeSpendBps = 3.000`, `B = 1.000`.
- Một đề xuất chi 600: `600 × 10.000 = 6.000.000 > 1.000 × 3.000 = 3.000.000`, nên cần `largeRequired(N)` phiếu.
- Hai đề xuất chi 300, tạo khi `B` còn 1.000: mỗi đề xuất có `300 × 10.000 = 3.000.000 ≤ 3.000.000`, nên mỗi đề xuất chỉ cần `M` phiếu. Thực thi cả hai thì chi tổng cộng 600.

Điều vẫn giữ: mỗi đề xuất vẫn phải đủ `M` phiếu và qua thời gian khóa (`timelock`). Khi `vetoThreshold > 0`, thành viên phủ quyết được đề xuất đang ở `Timelocked` (`SharedFund.sol:423–425`).

### 14.2 Mất ví sau khi giải thể làm kẹt tiền (R-L9)

Sau `Dissolve`, mỗi thành viên tự gọi `claim()` để nhận phần (§6 phương án (a), §7.4). Khi `closed`, `_create` trả `Closed()` (`SharedFund.sol:525`), nên không tạo được đề xuất thay ví (R-13) hay bất kỳ đề xuất nào. Chỉ người `claim` khi quỹ còn đúng 1 thành viên mới nhận toàn bộ số dư (`SharedFund.sol:608`; §5.1).

Một thành viên mất ví thì không bao giờ `claim`. Hệ quả:
1. Phần của người đó nằm lại trong két, không ai lấy được.
2. Không ai còn là người nhận cuối cùng, nên phần dư làm tròn và tiền gửi thẳng vào két sau khi đóng cũng nằm lại.

Ví dụ: 3 thành viên, mỗi người góp 100, ngăn chung bằng 0, quỹ giải thể. A `claim` nhận 100, B `claim` nhận 100. C mất ví: 100 nằm lại trong két.

Cách tránh: thay ví bị mất (R-13) **trước** khi đề xuất giải thể. Thay ví cần quỹ có ít nhất 3 thành viên (`SharedFund.sol:483`) và chờ `max(timelock, 3 ngày)` (`SharedFund.sol:588–589`). Quỹ 2 thành viên không có cách tránh này.

### 14.3 Số tiền chi quá lớn làm revert `Panic(0x11)` thay vì lỗi có tên

Khi tạo đề xuất `Spend`, `_validate` chỉ kiểm `value ≠ 0` (`SharedFund.sol:549`), không kiểm cận trên. Khi `largeSpendBps > 0`, `_required` tính `value × BPS` với `BPS = 10.000` (`SharedFund.sol:76`, `:581`). Nếu `value > ⌊(2²⁵⁶ − 1) / 10.000⌋` thì phép nhân tràn số, giao dịch revert với `Panic(0x11)`, không phải một lỗi ở §9.

Hệ quả: chỉ giao dịch tạo đề xuất đó thất bại; trạng thái két không đổi, không mất tiền. Khi `largeSpendBps = 0`, `_required` trả `M` trước phép nhân (`SharedFund.sol:580`), nên đề xuất được tạo; lúc thực thi, két trả `InsufficientBalance()` vì `balance < value` (`SharedFund.sol:457`).

### 14.4 `createFund` tốn gas hơn mục tiêu

Đo ngày 10/12/2026, ca xấu nhất: `createFund` với 20 thành viên, tên 80 byte, trên một xưởng chưa tạo quỹ nào, người tạo đứng cuối danh sách.

| Sau hoàn | Hoàn | Trước hoàn | Mục tiêu (so bằng số sau hoàn, §12.3) |
|---|---|---|---|
| **4.537.346** | 0 | 4.537.346 | < 3.000.000: vượt 1.537.346 |

- Nguồn: PR #8, test `test_gas_createFund_twentyMembersLongName` trong `contracts/test/shared/SharedFund.gas.t.sol`. Cách đo và con số gồm những phần phí nào: xem PR #8; mục này không chép lại. PR #8 đổi số đo thì PHẢI sửa mục này theo.
- Công cụ: Foundry 1.8.1, solc 0.8.30, optimizer 200 lượt, EVM `cancun`.
- File `contracts/test/shared/SharedFund.gas-snapshot` ghi 4.619.718 cho test này. Đó là gas của cả test, gồm phần dựng trạng thái, nên không dùng làm số đo.
- Lý do, theo PR #8: mỗi lần tạo quỹ, xưởng triển khai nguyên mã két, cộng phí ghi 20 thành viên.

Quyết định của người điều phối ngày 10/12/2026: chấp nhận, ghi là giới hạn đã biết, tuần này không sửa két. Không giảm gas bằng proxy hay clone: cả hai cần `delegatecall`, mà quy ước chung ở §7 cấm cả proxy lẫn `delegatecall`.

### 14.5 Không có kết quả Aderyn

Aderyn đã ngừng; két được soi bằng Slither và `forge lint` thay cho Slither và Aderyn (§13 bước 4). Hai công cụ này không thay được kiểm toán độc lập (§13).
