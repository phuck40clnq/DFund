# 33 — Danh mục sự kiện và lỗi

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Đóng băng cùng [30](30-contract-spec.md) |
| Liên quan | [30 Đặc tả contract](30-contract-spec.md), [43 Indexer](../offchain/43-indexer.md), [47 Frontend](../offchain/47-frontend.md) §7 |

**Sự kiện là hợp đồng giữa contract và mọi thứ off-chain.** Indexer, trang `/audit` và lệnh `verify:fund` chỉ dựa vào sự kiện và hàm đọc để dựng lại lịch sử. Vì vậy:

- Sau khi đặc tả contract được đóng băng, **không được** thêm, bớt, đổi tên, đổi thứ tự tham số hay đổi `indexed` của bất kỳ sự kiện nào. Mọi thay đổi như vậy cần một `VERSION` factory mới.
- Mỗi thay đổi trạng thái on-chain mà off-chain cần biết PHẢI có đúng một sự kiện mô tả nó. Ngoại lệ duy nhất là các chuyển trạng thái do thời gian (`Expired`, `Executable`), vốn không có giao dịch.
- Sự kiện chỉ chứa dữ liệu đã có tính công khai. KHÔNG ĐƯỢC đưa tên người, email hay bất kỳ dữ liệu cá nhân nào vào sự kiện.

## 1. Sự kiện

Cột "Phát bởi" chỉ hàm phát sự kiện. Thứ tự giữa các sự kiện trong cùng một lệnh gọi theo đúng [30](30-contract-spec.md).

### 1.1 `FundFactory`

| Sự kiện | Tham số (`indexed` in đậm) | Phát bởi | Nghĩa |
|---|---|---|---|
| `FundCreated` | **`address fund`**, **`address creator`**, **`bytes32 externalRef`**, `uint16 version`, `address asset`, `string name`, `address[] members`, `uint32 threshold`, `uint32 votingPeriod`, `uint32 executionWindow`, `Policy policy` | `createFund` | Quỹ mới, với toàn bộ cấu hình ban đầu. Là cách **duy nhất** để off-chain biết một quỹ tồn tại |

### 1.2 `CommunityFund`: tiền

| Sự kiện | Tham số | Phát bởi | Nghĩa |
|---|---|---|---|
| `Contributed` | **`address member`**, `uint256 amount`, `uint256 shares` | `contribute`, `contributeWithPermit` | Thành viên góp `amount`, nhận `shares` đơn vị sở hữu |
| `SharesReset` | `uint256 previousTotalShares`, `uint256 previousMemberCapital` | `contribute*` (trước `Contributed`) | Mọi đơn vị sở hữu cũ bị xóa; vốn còn sót chuyển sang phần chung ([32](32-share-accounting.md) §4.1) |
| `Donated` | **`address donor`**, `uint256 amount` | `donate` | Ủng hộ vào phần chung |
| `Payout` | **`uint256 proposalId`**, **`address recipient`**, `uint256 amount` | `execute` (`Spend`) | Một khoản chuyển của đề xuất chi |
| `MemberExited` | **`address member`**, `uint8 reason`, `uint256 sharesBurned`, `uint256 payout` | `leave`, `claim`, `execute` (`RemoveMember`) | Thành viên ra khỏi quỹ và nhận `payout`. `reason`: 0 = `Left`, 1 = `Removed`, 2 = `Claimed` |

### 1.3 `CommunityFund`: đề xuất

| Sự kiện | Tham số | Phát bởi | Nghĩa |
|---|---|---|---|
| `ProposalCreated` | **`uint256 id`**, **`uint8 kind`**, **`address proposer`**, `uint32 epoch`, `uint32 required`, `uint64 votingDeadline`, `bytes32 descriptionHash`, `string description`, `bytes payload` | `propose*` | Đề xuất mới. `payload` mã hóa theo [30](30-contract-spec.md) §5.4.3 |
| `VoteCast` | **`uint256 id`**, **`address voter`**, `bool support`, `uint32 approvals`, `uint32 rejections` | `vote` | Một phiếu, kèm bộ đếm **sau** phiếu này |
| `ProposalApproved` | **`uint256 id`**, `uint64 executableAt`, `uint64 executionDeadline` | `vote` | Đủ phiếu; thời gian chờ bắt đầu |
| `ProposalRejected` | **`uint256 id`** | `vote` | Không thể đủ phiếu nữa |
| `VetoCast` | **`uint256 id`**, **`address member`**, `uint32 vetoes`, `bool ownerVeto` | `veto` | Một phủ quyết; `vetoes` là bộ đếm phủ quyết thường sau lần này |
| `ProposalVetoed` | **`uint256 id`** | `veto` | Đề xuất bị chặn vĩnh viễn |
| `ProposalCancelled` | **`uint256 id`** | `cancel` | Người đề xuất hủy |
| `ProposalExecuted` | **`uint256 id`**, **`address executor`** | `execute` | Đề xuất đã có hiệu lực; sự kiện tác dụng đi ngay sau |
| `EvidenceAttached` | **`uint256 id`**, **`address member`**, **`bytes32 digest`**, `string label` | `attachEvidence` | Neo SHA-256 của một tệp vào đề xuất |

### 1.4 `CommunityFund`: luật và thành viên

| Sự kiện | Tham số | Phát bởi | Nghĩa |
|---|---|---|---|
| `MemberAdded` | **`address member`** | `execute` (`AddMember`) | Thành viên mới |
| `MemberReplaced` | **`address oldMember`**, **`address newMember`** | `execute` (`ReplaceMember`) | Ghế, đơn vị sở hữu và lịch sử góp chuyển sang địa chỉ mới |
| `ThresholdChanged` | `uint32 oldThreshold`, `uint32 newThreshold` | `execute` (`SetThreshold`), và mọi thao tác làm `N` đổi khi `M` bị điều chỉnh | Ngưỡng mới |
| `PolicyChanged` | `Policy policy` | `execute` (`SetPolicy`) | Chính sách mới |
| `EpochAdvanced` | `uint32 epoch` | Mọi thao tác ở [31](31-state-machines.md) §3.2 | Epoch mới; mọi đề xuất chưa kết thúc của epoch cũ bị thay thế |
| `FundClosed` | **`uint256 proposalId`**, `uint256 balance`, `uint256 memberCapital` | `execute` (`Dissolve`) | Quỹ đóng vĩnh viễn; số dư lúc đóng |

### 1.5 Không có sự kiện cho

- Đề xuất chuyển sang `Expired` hoặc `Executable` (thời gian). Off-chain tự suy ra theo [31](31-state-machines.md) §2.3.
- Đề xuất chuyển sang `Superseded`. Off-chain suy ra từ `EpochAdvanced`.
- Tiền gửi thẳng vào quỹ (ERC-20 `Transfer`). Muốn hiển thị, indexer phải đọc sự kiện `Transfer` của tài sản (tính năng F-I08, [11](../product/11-features.md)).

### 1.6 Chữ ký (topic0) để kiểm tra

Topic0 của từng sự kiện được sinh tự động từ ABI vào `packages/shared` và kiểm tra trong CI: test so sánh danh sách topic0 sinh ra với một tệp ảnh chụp đã đóng băng. Đổi chữ ký sự kiện làm test này đỏ (ngăn đổi ngầm).

## 2. Lỗi

Thông điệp ở cột cuối là chữ hiển thị mặc định cho người dùng. Giao diện PHẢI hiển thị thông điệp này, không hiển thị tên lỗi thô hoặc dữ liệu kỹ thuật ([47](../offchain/47-frontend.md) §7).

### 2.1 `FundFactory`

| Lỗi | Khi | Thông điệp |
|---|---|---|
| `InvalidFactoryConfig()` | Constructor của factory nhận tham số sai | (chỉ người triển khai thấy) |
| `UnsupportedAsset()` | Tài sản không nằm trong danh sách cho phép | Loại tiền này không được hỗ trợ. |
| `CreatorNotMember()` | Người tạo không có trong danh sách thành viên | Bạn phải là một thành viên của quỹ bạn tạo. |
| `IndexOutOfRange()` | `fundAt(i)` với `i` quá lớn | (lỗi nội bộ) |

### 2.2 `CommunityFund`: cấu hình (từ constructor)

| Lỗi | Khi | Thông điệp |
|---|---|---|
| `InvalidName()` | Tên rỗng hoặc dài quá 64 byte | Tên quỹ phải dài từ 1 tới 64 byte. |
| `InvalidConfig()` | Tài sản bằng địa chỉ 0 | Cấu hình quỹ không hợp lệ. |
| `InvalidMembers()` | Số thành viên ngoài 2–20, có địa chỉ 0, địa chỉ tài sản hoặc trùng lặp | Danh sách thành viên không hợp lệ (2–20 người, không trùng). |
| `InvalidThreshold()` | Ngưỡng không phải đa số tuyệt đối hoặc lớn hơn số thành viên | Ngưỡng duyệt phải là đa số và không vượt số thành viên. |
| `InvalidPeriod()` | Thời hạn bỏ phiếu hoặc hạn thực thi ngoài khoảng cho phép | Thời hạn nằm ngoài khoảng cho phép. |
| `InvalidPolicy()` | Chính sách vi phạm [30](30-contract-spec.md) §3.1 | Chính sách duyệt chi không hợp lệ. |

### 2.3 `CommunityFund`: thao tác

| Lỗi | Khi | Thông điệp |
|---|---|---|
| `Closed()` | Thao tác cần quỹ đang mở nhưng quỹ đã giải thể | Quỹ đã giải thể. Bạn chỉ có thể nhận phần của mình. |
| `NotClosed()` | `claim()` khi quỹ chưa giải thể | Quỹ chưa giải thể. Hãy dùng "Rời quỹ". |
| `NotMember()` | Người gọi không phải thành viên | Bạn không phải thành viên của quỹ này. |
| `InvalidAmount()` | Số tiền bằng 0 | Số tiền phải lớn hơn 0. |
| `BalanceCapExceeded()` | Góp hoặc ủng hộ làm số dư vượt `maxBalance` | Quỹ đã chạm giới hạn số dư cho phép. |
| `ZeroShares()` | Số tiền góp quá nhỏ để tạo đơn vị sở hữu | Số tiền góp quá nhỏ. |
| `TransferMismatch()` | Số dư tăng khác số tiền chuyển vào | Token chuyển vào không khớp. Giao dịch đã bị hủy. |
| `CannotLeave()` | Rời quỹ khi chỉ còn 1 thành viên | Bạn là thành viên cuối cùng. Hãy đề xuất giải thể quỹ để nhận lại tiền. |
| `UnknownProposal()` | `id` không tồn tại | Không tìm thấy đề xuất. |
| `InvalidDescription()` | Mô tả rỗng hoặc dài quá 1024 byte | Mô tả phải dài từ 1 tới 1024 byte. |
| `InvalidTransfers()` | Số người nhận ngoài 1–10, hoặc có người nhận trùng | Danh sách người nhận không hợp lệ (1–10 người, không trùng). |
| `InvalidRecipient()` | Người nhận là địa chỉ 0, chính quỹ hoặc contract tài sản | Địa chỉ người nhận không hợp lệ. |
| `InvalidAccount()` | Địa chỉ thành viên mới là địa chỉ 0, chính quỹ hoặc contract tài sản | Địa chỉ ví không hợp lệ. |
| `InvalidMemberChange()` | Thay đổi thành viên không hợp lệ với tập hiện tại | Thay đổi thành viên không hợp lệ (đã là thành viên, không phải thành viên, hoặc vượt giới hạn số người). |
| `ThresholdUnchanged()` | Đề xuất ngưỡng bằng ngưỡng hiện tại | Ngưỡng mới phải khác ngưỡng hiện tại. |
| `PolicyUnchanged()` | Đề xuất chính sách giống chính sách hiện tại | Chính sách mới phải khác chính sách hiện tại. |
| `NotActive()` | Bỏ phiếu khi đề xuất không còn `Active` | Đề xuất không còn nhận phiếu. |
| `AlreadyVoted()` | Bỏ phiếu lần hai | Bạn đã bỏ phiếu cho đề xuất này. |
| `VetoDisabled()` | Phủ quyết thường khi quỹ tắt phủ quyết | Quỹ này không bật phủ quyết. |
| `NotVetoable()` | Phủ quyết ngoài thời gian được phép | Chỉ phủ quyết được trong thời gian chờ. |
| `AlreadyVetoed()` | Phủ quyết lần hai | Bạn đã phủ quyết đề xuất này. |
| `NotProposer()` | Hủy đề xuất của người khác | Chỉ người tạo đề xuất mới hủy được. |
| `NotCancellable()` | Hủy đề xuất đã kết thúc | Đề xuất đã kết thúc, không hủy được nữa. |
| `NotExecutable()` | Thực thi khi đề xuất không ở `Executable` | Đề xuất chưa sẵn sàng hoặc đã hết hạn thực thi. |
| `InsufficientBalance()` | Thực thi `Spend` khi số dư nhỏ hơn tổng tiền | Quỹ chưa đủ tiền cho khoản chi này. Có thể thử lại khi quỹ được góp thêm. |
| `InvalidEvidence()` | Mã băm bằng 0 hoặc nhãn sai độ dài | Chứng từ không hợp lệ. |

### 2.4 `TestUSD`

| Lỗi | Khi | Thông điệp |
|---|---|---|
| `MintAmountExceedsCap()` | Mint quá `MINT_CAP` một lần | Mỗi lần chỉ nhận tối đa 10.000 tUSD thử nghiệm. |

### 2.5 Lỗi từ thư viện và token

| Nguồn | Lỗi | Thông điệp |
|---|---|---|
| OpenZeppelin `ERC20` | `ERC20InsufficientBalance` | Số dư trong ví của bạn không đủ. |
| OpenZeppelin `ERC20` | `ERC20InsufficientAllowance` | Chưa cấp đủ quyền dùng token cho quỹ. |
| OpenZeppelin `SafeERC20` | `SafeERC20FailedOperation` | Chuyển token thất bại. Người nhận có thể bị nhà phát hành token chặn. |
| OpenZeppelin `ReentrancyGuard` | `ReentrancyGuardReentrantCall` | (lỗi nội bộ; không xảy ra khi dùng bình thường) |
| USDC | revert với chuỗi `Blacklistable: account is blacklisted` | Địa chỉ này bị nhà phát hành USDC chặn. |
| Solidity | `Panic(0x11)` (tràn số) | Số tiền quá lớn. |
| Không rõ | bất kỳ | Giao dịch bị từ chối. Vui lòng thử lại hoặc liên hệ hỗ trợ (kèm mã giao dịch). |

ABI của mọi lỗi trên (kể cả lỗi thư viện) được gộp vào `packages/shared` để giao diện giải mã được revert khi mô phỏng giao dịch.
