# 30 — Đặc tả smart contract

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Sau khi hai thành viên duyệt, tài liệu này trở thành **đặc tả đóng băng** cho `FundFactory` phiên bản 1 |
| Quyết định | [ADR-006](../adr/ADR-006-contract-topology.md), [ADR-008](../adr/ADR-008-asset-support.md), [ADR-011](../adr/ADR-011-governance-and-accounting.md) |
| Liên quan | [31 Máy trạng thái](31-state-machines.md), [32 Kế toán phần sở hữu](32-share-accounting.md), [33 Sự kiện và lỗi](33-events-and-errors.md), [34 Bất biến](34-invariants.md) |

Đặc tả này là **chuẩn** (normative). Code Solidity PHẢI làm đúng và chỉ làm những gì ghi ở đây: cùng hàm, cùng thứ tự kiểm tra, cùng lỗi, cùng sự kiện theo cùng thứ tự. Mọi hàm, biến, sự kiện hay quyền không có trong tài liệu này đều bị cấm. Khi code và tài liệu khác nhau, đó là lỗi, và phải sửa một trong hai trong cùng một thay đổi.

## 1. Phạm vi và nguyên tắc bắt buộc

| # | Quy tắc |
|---|---|
| C-01 | Có ba contract: `FundFactory`, `CommunityFund` (một bản cho mỗi quỹ) và `TestUSD` (tài sản thử nghiệm, chỉ ở `local`/`testnet`) |
| C-02 | **Không có** owner, admin, vai trò, `pause`, hàm rút khẩn cấp, setter cho tham số, proxy, `delegatecall`, `selfdestruct`, lời gọi tùy ý (`call` tới địa chỉ do người dùng truyền vào), `receive` hay `fallback` |
| C-03 | Không contract nào bị thay đổi mã sau khi triển khai. Tính năng mới đi kèm một phiên bản factory mới (`VERSION` mới) |
| C-04 | Mọi chuyển token dùng `SafeERC20`. Mọi hàm có chuyển token có `nonReentrant` và theo thứ tự kiểm tra → ghi trạng thái → gọi ra ngoài |
| C-05 | Mọi lỗi là custom error ([33](33-events-and-errors.md) §2). Không dùng `require` với chuỗi |
| C-06 | Không dùng `tx.origin`. Không dùng `block.number` cho logic thời gian |
| C-07 | Mọi vòng lặp có cận trên bằng hằng số (`MAX_MEMBERS`, `MAX_TRANSFERS`) |
| C-08 | Phép nhân rồi chia dùng `Math.mulDiv` của OpenZeppelin v5. Số học còn lại dùng kiểm tra tràn mặc định của Solidity ≥ 0.8 |
| C-09 | Phiên bản: Solidity `0.8.30` (cố định, không dùng `^`), OpenZeppelin Contracts `v5.x` (ghi commit cụ thể trong `foundry.lock`), EVM version `cancun` |

## 2. Hằng số và tham số

### 2.1 Hằng số của `CommunityFund` (giống nhau ở mọi mạng)

| Tên | Giá trị | Dùng cho |
|---|---|---|
| `MAX_MEMBERS` | 20 | Cận trên của `N` |
| `MIN_INITIAL_MEMBERS` | 2 | Cận dưới của `N` khi tạo quỹ |
| `MAX_TRANSFERS` | 10 | Số người nhận tối đa trong một đề xuất `Spend` |
| `MAX_NAME_BYTES` | 64 | Tên quỹ, tính theo byte UTF-8 |
| `MAX_DESCRIPTION_BYTES` | 1024 | Mô tả đề xuất |
| `MAX_LABEL_BYTES` | 80 | Nhãn chứng từ |
| `MAX_VOTING_PERIOD` | 30 ngày | |
| `MAX_EXECUTION_WINDOW` | 30 ngày | |
| `MAX_TIMELOCK` | 14 ngày | |
| `BPS` | 10_000 | |
| `INITIAL_SHARES_PER_UNIT` | 10⁶ | [32](32-share-accounting.md) §3 |
| `MAX_SHARES_PER_UNIT` | 10¹² | [32](32-share-accounting.md) §3 |

### 2.2 Tham số bất biến của mỗi `FundFactory` (khác nhau theo mạng)

| Tên | Kiểu | Ràng buộc khi tạo factory | Ý nghĩa |
|---|---|---|---|
| `VERSION` | `uint16` hằng | = 1 | Phiên bản đặc tả |
| `minVotingPeriod` | `uint32` | `60 ≤ x ≤ MAX_VOTING_PERIOD` | Thời hạn bỏ phiếu ngắn nhất một quỹ được chọn |
| `minExecutionWindow` | `uint32` | `60 ≤ x ≤ MAX_EXECUTION_WINDOW` | Hạn thực thi ngắn nhất |
| `minTimelock` | `uint32` | `60 ≤ x ≤ MAX_TIMELOCK` | Thời gian chờ ngắn nhất; bảo đảm luôn có thời gian phản ứng |
| `recoveryDelay` | `uint32` | `minTimelock ≤ x ≤ 30 ngày` | Thời gian chờ tối thiểu riêng cho `ReplaceMember` |
| `maxBalance` | `uint256` | `x > 0` | Trần số dư sau mỗi lần góp hoặc ủng hộ |
| tài sản được hỗ trợ | `address[]` | 1–10 phần tử, khác 0, không trùng, có mã (`code.length > 0`), `decimals() ≤ 18` | Danh sách cho phép, bất biến |

Giá trị cụ thể cho từng mạng nằm ở [70 Môi trường và triển khai](../operations/70-environments-and-deployment.md) §3. Tài liệu này chỉ quy định ràng buộc.

## 3. Kiểu dữ liệu

```solidity
enum Kind { Spend, AddMember, RemoveMember, ReplaceMember, SetThreshold, SetPolicy, Dissolve }   // 0..6
enum State { Active, Rejected, Expired, Timelocked, Executable, Executed, Cancelled, Vetoed, Superseded } // 0..8
enum VoteChoice { None, Yes, No }                       // 0..2
enum ExitReason { Left, Removed, Claimed }              // 0..2

struct Policy {
    uint16 largeSpendBps;     // 0 = tắt duyệt khoản lớn
    uint16 largeApprovalBps;  // tỷ lệ phiếu cho khoản lớn và đổi luật; 0 khi tắt
    uint32 timelock;          // giây
    uint16 vetoBps;           // 0 = tắt phủ quyết thường
}

struct Transfer { address recipient; uint256 amount; }

struct FundParams {           // đầu vào của createFund
    string name;
    bytes32 externalRef;      // mã bản nháp off-chain, 0 nếu không có
    address asset;
    address[] members;
    uint32 threshold;
    uint32 votingPeriod;
    uint32 executionWindow;
    Policy policy;
}

struct ProposalView {         // giá trị trả về của getProposal
    Kind kind;
    address proposer;
    uint32 epoch;
    uint32 required;
    uint32 approvals;
    uint32 rejections;
    uint32 vetoes;
    uint64 createdAt;
    uint64 votingDeadline;
    uint64 approvedAt;
    uint64 executableAt;
    uint64 executionDeadline;
    bool executed;
    bool cancelled;
    bool vetoed;
    bytes32 descriptionHash;
    uint256 totalAmount;      // Spend: tổng tiền; loại khác: 0
    address account;          // Add/Remove/Replace: thành viên liên quan; loại khác: 0
    address newAccount;       // Replace: địa chỉ mới; loại khác: 0
    uint32 newThreshold;      // SetThreshold; loại khác: 0
    Policy newPolicy;         // SetPolicy; loại khác: toàn 0
}
```

### 3.1 Tính hợp lệ của chính sách: `validPolicy(p)`

`validPolicy(p)` đúng khi và chỉ khi **tất cả** điều kiện sau đúng:
1. `p.largeSpendBps ≤ BPS`.
2. `p.largeSpendBps = 0` ⇔ `p.largeApprovalBps = 0`.
3. Nếu `p.largeSpendBps > 0` thì `5001 ≤ p.largeApprovalBps ≤ BPS`.
4. `minTimelock ≤ p.timelock ≤ MAX_TIMELOCK`.
5. `p.vetoBps ≤ BPS`.

### 3.2 Hàm phụ (thuần, dùng trong đặc tả)

```
majority(N)        = ⌊N/2⌋ + 1
validThreshold(t,N)= majority(N) ≤ t ≤ N
largeRequired(N)   = clamp(ceilDiv(N × largeApprovalBps, BPS), M, N)
vetoRequired(N)    = max(1, ceilDiv(N × vetoBps, BPS))
delay(kind)        = kind = ReplaceMember ? max(timelock, recoveryDelay) : timelock
validAccount(a)    = a ≠ address(0) ∧ a ≠ address(this) ∧ a ≠ asset
```

## 4. `FundFactory`

### 4.1 Trạng thái lưu trữ

| Biến | Kiểu | Ghi chú |
|---|---|---|
| `isSupportedAsset` | `mapping(address ⇒ bool)` | Ghi trong constructor, không bao giờ đổi |
| `_assets` | `address[]` | Như trên, để liệt kê |
| `isFund` | `mapping(address ⇒ bool)` | Đặt `true` khi tạo quỹ |
| `_funds` | `address[]` | Danh sách quỹ theo thứ tự tạo |
| tham số §2.2 | `immutable` | |

### 4.2 `constructor(uint32 minVotingPeriod, uint32 minExecutionWindow, uint32 minTimelock, uint32 recoveryDelay, uint256 maxBalance, address[] assets)`

Kiểm tra theo §2.2, lỗi `InvalidFactoryConfig()` cho mọi vi phạm. Không phát sự kiện (cấu hình đọc qua hàm view và manifest).

### 4.3 `createFund(FundParams calldata p) external returns (address fund)`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `isSupportedAsset[p.asset]` | `UnsupportedAsset()` |
| 2 | `msg.sender` có trong `p.members` | `CreatorNotMember()` |
| 3 | `fund = new CommunityFund(p, minVotingPeriod, minExecutionWindow, minTimelock, recoveryDelay, maxBalance)`. Constructor của quỹ kiểm tra phần còn lại (§5.1) và lỗi của nó được truyền nguyên ra ngoài | lỗi của §5.1 |
| 4 | `isFund[fund] = true`; thêm vào `_funds` | |
| 5 | Phát `FundCreated(fund, msg.sender, p.externalRef, VERSION, p.asset, p.name, p.members, p.threshold, p.votingPeriod, p.executionWindow, p.policy)` | |

Hàm không có quyền hạn chế: ai cũng tạo được quỹ (G-01). Factory không lưu tham chiếu nào cho phép nó tác động lên quỹ sau khi tạo.

### 4.4 Hàm đọc

`VERSION()`, `minVotingPeriod()`, `minExecutionWindow()`, `minTimelock()`, `recoveryDelay()`, `maxBalance()`, `supportedAssets() returns (address[])`, `isSupportedAsset(address)`, `isFund(address)`, `fundCount()`, `fundAt(uint256 i)` (revert `IndexOutOfRange()` nếu `i ≥ fundCount()`).

## 5. `CommunityFund`

### 5.0 Trạng thái lưu trữ

| Biến | Kiểu | Bất biến? | Ghi chú |
|---|---|---|---|
| `factory` | `address` | immutable | `msg.sender` của constructor |
| `asset` | `IERC20` | immutable | |
| `votingPeriod`, `executionWindow`, `minTimelock`, `recoveryDelay` | `uint32` | immutable | |
| `maxBalance` | `uint256` | immutable | |
| `name` | `string` | không đổi | |
| `threshold` | `uint32` | đổi | `M` |
| `policy` | `Policy` | đổi | |
| `epoch` | `uint32` | đổi | bắt đầu 0 |
| `closed` | `bool` | đổi | |
| `_members` | `address[]` | đổi | thứ tự không có ý nghĩa |
| `isMember` | `mapping(address ⇒ bool)` | đổi | |
| `sharesOf` | `mapping(address ⇒ uint256)` | đổi | |
| `totalShares` | `uint256` | đổi | `S` |
| `memberCapital` | `uint256` | đổi | `MC` |
| `contributedBy` | `mapping(address ⇒ uint256)` | đổi | lịch sử |
| `totalContributed`, `totalDonated`, `totalPaidOut`, `totalExitPaid` | `uint256` | chỉ tăng | sổ đối soát |
| `_proposals` | mảng bản ghi đề xuất | đổi | |
| `_transfers` | `mapping(uint256 ⇒ Transfer[])` | ghi một lần | |
| `voteOf` | `mapping(uint256 ⇒ mapping(address ⇒ VoteChoice))` | đổi | |
| `hasVetoed` | `mapping(uint256 ⇒ mapping(address ⇒ bool))` | đổi | |

### 5.1 `constructor(FundParams p, uint32 minVotingPeriod, uint32 minExecutionWindow, uint32 minTimelock, uint32 recoveryDelay, uint256 maxBalance)`

Kiểm tra theo đúng thứ tự:

| Bước | Điều kiện | Lỗi |
|---|---|---|
| 1 | `1 ≤ bytes(p.name).length ≤ MAX_NAME_BYTES` | `InvalidName()` |
| 2 | `p.asset ≠ address(0)` | `InvalidConfig()` |
| 3 | `MIN_INITIAL_MEMBERS ≤ p.members.length ≤ MAX_MEMBERS` | `InvalidMembers()` |
| 4 | mỗi phần tử khác `address(0)`, khác `p.asset`, không trùng nhau | `InvalidMembers()` |
| 5 | `validThreshold(p.threshold, p.members.length)` | `InvalidThreshold()` |
| 6 | `minVotingPeriod ≤ p.votingPeriod ≤ MAX_VOTING_PERIOD` | `InvalidPeriod()` |
| 7 | `minExecutionWindow ≤ p.executionWindow ≤ MAX_EXECUTION_WINDOW` | `InvalidPeriod()` |
| 8 | `validPolicy(p.policy)` (dùng `minTimelock` được truyền vào) | `InvalidPolicy()` |

Ghi trạng thái: các immutable, `name`, `threshold`, `policy`, `_members`, `isMember`. `epoch = 0`, `closed = false`, mọi bộ đếm bằng 0. Constructor **không** phát sự kiện; `FundCreated` của factory chứa toàn bộ cấu hình ban đầu.

### 5.2 Tiền vào

#### `contribute(uint256 amount) external nonReentrant returns (uint256 shares)`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `!closed` | `Closed()` |
| 2 | `isMember[msg.sender]` | `NotMember()` |
| 3 | `amount > 0` | `InvalidAmount()` |
| 4 | `b0 = asset.balanceOf(this)`; `b0 + amount ≤ maxBalance` | `BalanceCapExceeded()` |
| 5 | Đặt lại nếu cần và tính `shares` theo [32](32-share-accounting.md) §4.1; `shares > 0` | `ZeroShares()` |
| 6 | `sharesOf[sender] += shares`; `totalShares += shares`; `memberCapital += amount`; `contributedBy[sender] += amount`; `totalContributed += amount` | |
| 7 | `asset.safeTransferFrom(sender, this, amount)` | lỗi của token |
| 8 | `asset.balanceOf(this) = b0 + amount` | `TransferMismatch()` |
| 9 | Phát (nếu đặt lại) `SharesReset(oldTotalShares, oldMemberCapital)`, rồi `Contributed(sender, amount, shares)` | |

#### `contributeWithPermit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external nonReentrant returns (uint256 shares)`

Gọi `IERC20Permit(asset).permit(sender, this, amount, deadline, v, r, s)` trong `try/catch` và **bỏ qua** lỗi của `permit` (chống tấn công chặn trước chữ ký permit). Sau đó thực hiện đúng các bước 1–9 của `contribute`. Nếu permit thất bại và allowance không đủ, bước 7 revert.

#### `donate(uint256 amount) external nonReentrant`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `!closed` | `Closed()` |
| 2 | `amount > 0` | `InvalidAmount()` |
| 3 | `b0 = asset.balanceOf(this)`; `b0 + amount ≤ maxBalance` | `BalanceCapExceeded()` |
| 4 | `totalDonated += amount` | |
| 5 | `asset.safeTransferFrom(sender, this, amount)`; kiểm tra số dư tăng đúng `amount` | lỗi token / `TransferMismatch()` |
| 6 | Phát `Donated(sender, amount)` | |

Ai cũng gọi được, kể cả thành viên. Không tạo đơn vị sở hữu (G-34).

### 5.3 Tiền ra ngoài đề xuất

#### `leave() external nonReentrant returns (uint256 payout)`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `!closed` | `Closed()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3 | `N ≥ 2` | `CannotLeave()` |
| 4 | Tính `payout` và cập nhật `sharesOf`, `totalShares`, `memberCapital` theo [32](32-share-accounting.md) §4.2; `totalExitPaid += payout` | |
| 5 | Xóa `sender` khỏi `_members` (đổi chỗ với phần tử cuối rồi bỏ phần tử cuối), `isMember[sender] = false` | |
| 6 | `threshold ← clamp(threshold, majority(N), N)` với `N` mới | |
| 7 | `epoch += 1` | |
| 8 | Phát `MemberExited(sender, Left, sharesBurned, payout)`, rồi `ThresholdChanged(old, new)` nếu đổi, rồi `EpochAdvanced(epoch)` | |
| 9 | Nếu `payout > 0`: `asset.safeTransfer(sender, payout)` | lỗi token |

#### `claim() external nonReentrant returns (uint256 payout)`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `closed` | `NotClosed()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3 | Tính `payout` theo [32](32-share-accounting.md) §4.6, cập nhật sổ; `totalExitPaid += payout` | |
| 4 | Xóa `sender` khỏi `_members`; `isMember[sender] = false` | |
| 5 | Phát `MemberExited(sender, Claimed, sharesBurned, payout)` | |
| 6 | Nếu `payout > 0`: `asset.safeTransfer(sender, payout)` | lỗi token |

Không tăng epoch và không điều chỉnh ngưỡng (quỹ đã đóng).

### 5.4 Tạo đề xuất

Có bảy hàm, mỗi loại một hàm, cùng trả về `uint256 id`:

```solidity
function proposeSpend(Transfer[] calldata transfers, string calldata description) external returns (uint256 id);
function proposeAddMember(address account, string calldata description) external returns (uint256 id);
function proposeRemoveMember(address account, string calldata description) external returns (uint256 id);
function proposeReplaceMember(address account, address newAccount, string calldata description) external returns (uint256 id);
function proposeSetThreshold(uint32 newThreshold, string calldata description) external returns (uint256 id);
function proposeSetPolicy(Policy calldata newPolicy, string calldata description) external returns (uint256 id);
function proposeDissolve(string calldata description) external returns (uint256 id);
```

**Kiểm tra chung (thứ tự):** (1) `!closed` → `Closed()`; (2) `isMember[sender]` → `NotMember()`; (3) `1 ≤ bytes(description).length ≤ MAX_DESCRIPTION_BYTES` → `InvalidDescription()`; (4) kiểm tra theo loại (§5.4.1).

#### 5.4.1 Kiểm tra theo loại

| Loại | Điều kiện theo thứ tự | Lỗi |
|---|---|---|
| `Spend` | `1 ≤ transfers.length ≤ MAX_TRANSFERS` | `InvalidTransfers()` |
| | mỗi `recipient` thỏa `validAccount` | `InvalidRecipient()` |
| | mỗi `amount > 0` | `InvalidAmount()` |
| | các `recipient` đôi một khác nhau | `InvalidTransfers()` |
| | `totalAmount = Σ amount` không tràn | panic tràn số |
| `AddMember` | `validAccount(account)` | `InvalidAccount()` |
| | `!isMember[account]` và `N < MAX_MEMBERS` | `InvalidMemberChange()` |
| `RemoveMember` | `isMember[account]` và `N ≥ 2` | `InvalidMemberChange()` |
| `ReplaceMember` | `N ≥ 3` và `isMember[account]` | `InvalidMemberChange()` |
| | `validAccount(newAccount)` | `InvalidAccount()` |
| | `!isMember[newAccount]` | `InvalidMemberChange()` |
| `SetThreshold` | `validThreshold(newThreshold, N)` | `InvalidThreshold()` |
| | `newThreshold ≠ threshold` | `ThresholdUnchanged()` |
| `SetPolicy` | `validPolicy(newPolicy)` | `InvalidPolicy()` |
| | `newPolicy ≠ policy` (khác ở ít nhất một trường) | `PolicyUnchanged()` |
| `Dissolve` | không có | |

Không kiểm tra số dư khi tạo `Spend` (G-12). Thành viên được tự đề xuất chi cho chính mình; việc đó do bỏ phiếu quyết định (G-17).

#### 5.4.2 Số phiếu cần (`required`), chốt khi tạo

```
nếu kind = ReplaceMember:               required ← N − 1
ngược lại nếu policy.largeSpendBps = 0: required ← M
ngược lại nếu kind ≠ Spend:             required ← largeRequired(N)
ngược lại nếu totalAmount × BPS > B × policy.largeSpendBps:
                                        required ← largeRequired(N)
ngược lại:                              required ← M
```

với `B = asset.balanceOf(this)` tại thời điểm tạo. Khi `B = 0`, mọi khoản chi dương đều là khoản lớn (nếu duyệt khoản lớn đang bật).

#### 5.4.3 Ghi nhận và sự kiện

`id = proposalCount()`. Ghi: `kind`, `proposer = sender`, `epoch`, `required`, `createdAt = now`, `votingDeadline = now + votingPeriod`, `descriptionHash = keccak256(bytes(description))`, và dữ liệu theo loại (`totalAmount` cùng `_transfers[id]`, hoặc `account`, `newAccount`, `newThreshold`, `newPolicy`).

Phát `ProposalCreated(id, kind, sender, epoch, required, votingDeadline, descriptionHash, description, payload)`, trong đó `payload` là:

| Loại | `payload` |
|---|---|
| `Spend` | `abi.encode(Transfer[] transfers)` |
| `AddMember`, `RemoveMember` | `abi.encode(address account)` |
| `ReplaceMember` | `abi.encode(address account, address newAccount)` |
| `SetThreshold` | `abi.encode(uint32 newThreshold)` |
| `SetPolicy` | `abi.encode(Policy newPolicy)` |
| `Dissolve` | chuỗi byte rỗng |

Nội dung mô tả chỉ có trong sự kiện; trạng thái chỉ lưu `descriptionHash` (ADR-002 quyết định 3).

### 5.5 Bỏ phiếu, phủ quyết, hủy

#### `vote(uint256 id, bool support) external`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount()` | `UnknownProposal()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3 | `state(id) = Active` | `NotActive()` |
| 4 | `voteOf[id][sender] = None` | `AlreadyVoted()` |
| 5 | Ghi phiếu; `approvals += 1` hoặc `rejections += 1` | |
| 6 | Nếu `support` và `approvals = required`: `approvedAt = now`; `executableAt = now + delay(kind)`; `executionDeadline = executableAt + executionWindow` | |
| 7 | Phát `VoteCast(id, sender, support, approvals, rejections)` | |
| 8 | Nếu bước 6 xảy ra: phát `ProposalApproved(id, executableAt, executionDeadline)`. Nếu `!support` và `N − rejections < required`: phát `ProposalRejected(id)` | |

#### `veto(uint256 id) external`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount()` | `UnknownProposal()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3a | **Nếu** `kind = ReplaceMember` và `sender = account` (phủ quyết của chủ ví): yêu cầu `state(id) ∈ {Active, Timelocked}`, ngược lại `NotVetoable()`. Ghi `vetoed = true`, `hasVetoed[id][sender] = true`. Phát `VetoCast(id, sender, vetoes, true)` rồi `ProposalVetoed(id)`. Kết thúc | `NotVetoable()` |
| 3b | **Ngược lại:** `policy.vetoBps > 0` | `VetoDisabled()` |
| 4 | `state(id) = Timelocked` | `NotVetoable()` |
| 5 | `!hasVetoed[id][sender]` | `AlreadyVetoed()` |
| 6 | `hasVetoed[id][sender] = true`; `vetoes += 1` | |
| 7 | Phát `VetoCast(id, sender, vetoes, false)` | |
| 8 | Nếu `vetoes ≥ vetoRequired(N)`: `vetoed = true`; phát `ProposalVetoed(id)` | |

#### `cancel(uint256 id) external`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount()` | `UnknownProposal()` |
| 2 | `sender = proposer` | `NotProposer()` |
| 3 | `state(id) ∈ {Active, Timelocked, Executable}` | `NotCancellable()` |
| 4 | `cancelled = true`; phát `ProposalCancelled(id)` | |

### 5.6 `execute(uint256 id) external nonReentrant`

**Ai cũng gọi được** (G-15). Kiểm tra chung: (1) `id < proposalCount()` → `UnknownProposal()`; (2) `state(id) = Executable` → `NotExecutable()`. Sau đó theo loại:

| Loại | Kiểm tra lại (lỗi) | Ghi trạng thái theo thứ tự | Sự kiện theo thứ tự | Gọi ra ngoài |
|---|---|---|---|---|
| `Spend` | `B ≥ totalAmount` (`InsufficientBalance()`) | `executed = true`; giảm `memberCapital` theo [32](32-share-accounting.md) §4.3; `totalPaidOut += totalAmount` | `ProposalExecuted(id, sender)`; với mỗi transfer theo thứ tự: `Payout(id, recipient, amount)` | `safeTransfer` từng người nhận, đúng thứ tự |
| `AddMember` | `!isMember[account]`, `N < MAX_MEMBERS` (`InvalidMemberChange()`) | `executed`; thêm thành viên; điều chỉnh ngưỡng; `epoch += 1` | `ProposalExecuted`; `MemberAdded(account)`; `ThresholdChanged` nếu đổi; `EpochAdvanced(epoch)` | không |
| `RemoveMember` | `isMember[account]`, `N ≥ 2` (`InvalidMemberChange()`) | `executed`; rút phần của `account` theo 32 §4.2; xóa thành viên; điều chỉnh ngưỡng; `epoch += 1`; `totalExitPaid += payout` | `ProposalExecuted`; `MemberExited(account, Removed, sharesBurned, payout)`; `ThresholdChanged` nếu đổi; `EpochAdvanced` | `safeTransfer(account, payout)` nếu `payout > 0` |
| `ReplaceMember` | `N ≥ 3`, `isMember[account]`, `!isMember[newAccount]` (`InvalidMemberChange()`) | `executed`; chuyển `sharesOf` và `contributedBy` (32 §4.5); thay địa chỉ tại đúng vị trí trong `_members`; cập nhật `isMember`; `epoch += 1` | `ProposalExecuted`; `MemberReplaced(account, newAccount)`; `EpochAdvanced` | không |
| `SetThreshold` | `validThreshold(newThreshold, N)` và khác hiện tại (`InvalidThreshold()`) | `executed`; `threshold = newThreshold`; `epoch += 1` | `ProposalExecuted`; `ThresholdChanged(old, new)`; `EpochAdvanced` | không |
| `SetPolicy` | `validPolicy(newPolicy)` và khác hiện tại (`InvalidPolicy()`) | `executed`; `policy = newPolicy`; `epoch += 1` | `ProposalExecuted`; `PolicyChanged(newPolicy)`; `EpochAdvanced` | không |
| `Dissolve` | không | `executed`; `closed = true`; `epoch += 1` | `ProposalExecuted`; `FundClosed(id, B, memberCapital)`; `EpochAdvanced` | không |

Các kiểm tra lại không bao giờ thất bại nếu bất biến INV-19 (`N`, `M`, chính sách chỉ đổi khi epoch đổi) đúng. Chúng tồn tại như một lớp phòng thủ thứ hai, và test PHẢI chứng minh không thể kích hoạt chúng qua đường bình thường.

Nếu một lệnh chuyển token revert (ví dụ người nhận USDC bị Circle chặn), toàn bộ giao dịch revert và đề xuất vẫn `Executable` cho tới `executionDeadline`.

### 5.7 `attachEvidence(uint256 id, bytes32 digest, string calldata label) external`

| Bước | Nội dung | Lỗi |
|---|---|---|
| 1 | `id < proposalCount()` | `UnknownProposal()` |
| 2 | `isMember[sender]` | `NotMember()` |
| 3 | `digest ≠ 0` và `1 ≤ bytes(label).length ≤ MAX_LABEL_BYTES` | `InvalidEvidence()` |
| 4 | Phát `EvidenceAttached(id, sender, digest, label)` | |

Không ghi trạng thái. Được gọi ở bất kỳ trạng thái nào của đề xuất, kể cả sau khi thực thi (hóa đơn thường có sau khi chi) và khi quỹ đã đóng (G-36). `digest` là SHA-256 của nội dung tệp ([46](../offchain/46-evidence-files.md)).

### 5.8 Hàm đọc

| Hàm | Trả về |
|---|---|
| `name()`, `asset()`, `factory()`, `votingPeriod()`, `executionWindow()`, `minTimelock()`, `recoveryDelay()`, `maxBalance()` | cấu hình |
| `threshold()`, `policy()`, `epoch()`, `closed()` | luật hiện tại |
| `members() returns (address[])`, `memberCount()`, `isMember(address)` | thành viên |
| `sharesOf(address)`, `totalShares()`, `memberCapital()`, `commonPool()` | sở hữu |
| `previewContribute(uint256)`, `previewExit(address)`, `previewClaim(address)` | [32](32-share-accounting.md) §5 |
| `contributedBy(address)`, `totalContributed()`, `totalDonated()`, `totalPaidOut()`, `totalExitPaid()` | sổ đối soát |
| `proposalCount()` | số đề xuất |
| `getProposal(uint256) returns (ProposalView)` | revert `UnknownProposal()` nếu không tồn tại |
| `getTransfers(uint256) returns (Transfer[])` | rỗng nếu không phải `Spend` |
| `state(uint256) returns (State)` | [31](31-state-machines.md) §2.3 |
| `voteOf(uint256, address) returns (VoteChoice)`, `hasVetoed(uint256, address)` | |
| `requiredVetoes() returns (uint256)` | `vetoRequired(N)` nếu `vetoBps > 0`, ngược lại 0 |

Mọi hàm đọc là `view`, không revert ngoài các trường hợp ghi rõ.

## 6. Giới hạn gas (để kiểm thử)

| Thao tác | Trường hợp xấu nhất | Mục tiêu |
|---|---|---|
| `createFund` | 20 thành viên, tên 64 byte | < 3.000.000 gas |
| `contribute` có đặt lại | 20 thành viên | < 250.000 gas |
| `proposeSpend` | 10 người nhận, mô tả 1024 byte | < 600.000 gas |
| `execute` `Spend` | 10 người nhận | < 450.000 gas |
| `leave`, `RemoveMember` | 20 thành viên | < 200.000 gas |

Các mục tiêu này được đo bằng `forge snapshot` và giữ trong CI. Vượt mục tiêu là cảnh báo cần xem lại, không phải lỗi đặc tả.

## 7. `TestUSD` (chỉ `local` và `testnet`)

- ERC-20 + ERC-2612 (`ERC20Permit`) của OpenZeppelin. Tên `DFund Test USD`, ký hiệu `tUSD`, `decimals = 6`.
- `mint(address to, uint256 amount)`: ai cũng gọi được, `amount ≤ MINT_CAP = 10_000 × 10⁶`, ngược lại `MintAmountExceedsCap()`.
- Không có owner, không có hàm nào khác ngoài chuẩn ERC-20/2612.
- KHÔNG BAO GIỜ được có trong danh sách tài sản của factory trên `mainnet`. Giao diện không được gọi nó là USD hay stablecoin.

## 8. Interface chuẩn (tóm tắt ABI)

```solidity
interface IFundFactory {
    event FundCreated(address indexed fund, address indexed creator, bytes32 indexed externalRef, uint16 version,
        address asset, string name, address[] members, uint32 threshold, uint32 votingPeriod,
        uint32 executionWindow, Policy policy);
    function createFund(FundParams calldata p) external returns (address fund);
    function isFund(address) external view returns (bool);
    function isSupportedAsset(address) external view returns (bool);
    function supportedAssets() external view returns (address[] memory);
    function fundCount() external view returns (uint256);
    function fundAt(uint256) external view returns (address);
    function VERSION() external view returns (uint16);
    function minVotingPeriod() external view returns (uint32);
    function minExecutionWindow() external view returns (uint32);
    function minTimelock() external view returns (uint32);
    function recoveryDelay() external view returns (uint32);
    function maxBalance() external view returns (uint256);
}

interface ICommunityFund {
    // tiền
    function contribute(uint256 amount) external returns (uint256 shares);
    function contributeWithPermit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external returns (uint256 shares);
    function donate(uint256 amount) external;
    function leave() external returns (uint256 payout);
    function claim() external returns (uint256 payout);
    // đề xuất
    function proposeSpend(Transfer[] calldata transfers, string calldata description) external returns (uint256);
    function proposeAddMember(address account, string calldata description) external returns (uint256);
    function proposeRemoveMember(address account, string calldata description) external returns (uint256);
    function proposeReplaceMember(address account, address newAccount, string calldata description) external returns (uint256);
    function proposeSetThreshold(uint32 newThreshold, string calldata description) external returns (uint256);
    function proposeSetPolicy(Policy calldata newPolicy, string calldata description) external returns (uint256);
    function proposeDissolve(string calldata description) external returns (uint256);
    function vote(uint256 id, bool support) external;
    function veto(uint256 id) external;
    function cancel(uint256 id) external;
    function execute(uint256 id) external;
    function attachEvidence(uint256 id, bytes32 digest, string calldata label) external;
    // đọc: xem §5.8; sự kiện và lỗi: xem 33
}
```

## 9. Khác biệt so với prototype (để chuyển đổi code)

| Chủ đề | Prototype (`dev/long`) | Bộ thiết kế | Lý do |
|---|---|---|---|
| Chia tiền khi rời | `B × contributions / totalContributions` | Đơn vị sở hữu trên vốn thành viên, hai ngăn | Prototype cho phép lấy tiền người khác (32 §1) |
| Thời gian chờ | Tùy chọn, mặc định 0; cần gọi `queue()` | Bắt buộc ≥ `minTimelock`, tự bắt đầu khi đủ phiếu | Quyền rời quỹ chỉ có thật khi luôn có thời gian phản ứng |
| Hạn thực thi | Không có | `executionWindow` | Chặn thực thi một quyết định cũ |
| Người thực thi | Chỉ người đã đồng ý | Bất kỳ ai | Người nhận tự nhận tiền; không phụ thuộc một người |
| Duyệt khoản lớn | Tính lại theo số dư hiện tại; `largeThreshold` tuyệt đối | Chốt khi tạo; `largeApprovalBps` theo tỷ lệ | Prototype cho phép góp thêm để hạ số phiếu cần cho đề xuất của mình |
| Phủ quyết | `vetoThreshold` tuyệt đối | `vetoBps` theo tỷ lệ | Tự co giãn khi số thành viên đổi |
| Bỏ phiếu bằng chữ ký + relayer | `voteBySig` + khóa relayer trên backend | Bỏ | Gas được tài trợ qua EIP-7702 (ADR-010); backend không có khóa nóng |
| Mô tả | Lưu chuỗi trong storage, ≤ 280 byte | Sự kiện + `descriptionHash`, ≤ 1024 byte | Rẻ hơn, chống sửa nội dung |
| Tạo đề xuất | Một hàm `createProposal(kind, target, value)`; chính sách nén trong `uint256` | Bảy hàm có kiểu rõ ràng | Giảm lỗi mã hóa, dễ kiểm toán |
| Ủng hộ | Chỉ gửi thẳng, chia cho người góp | `donate()` có ghi nhận, vào phần chung | |
| Giải thể | Không có | `Dissolve` + `claim` | Quỹ luôn có lối ra |
| Chi nhiều người | Không | Tối đa 10 người nhận | |
| Trần số dư | Không | `maxBalance` | Cho giai đoạn mainnet có giới hạn |
| Sự kiện tạo quỹ | `FundCreated(fund, creator, name)` | Đủ cấu hình + `externalRef` | Indexer liên kết bản nháp mà không tin backend |
| Kiểm tra quỹ chính danh | Không | `isFund` | Chặn quỹ giả |
