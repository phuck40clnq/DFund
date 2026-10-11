# 01 — Thuật ngữ và định nghĩa chuẩn

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED (chờ hai thành viên duyệt) |
| Phạm vi | Toàn bộ tài liệu trong `docs/` |
| Liên quan | [README](README.md) (quy ước), [12 Quy tắc nghiệp vụ](product/12-business-rules.md), [30 Đặc tả contract](onchain/30-contract-spec.md) |

Tài liệu này là **nguồn duy nhất** cho nghĩa của các thuật ngữ. Khi một tài liệu khác dùng một thuật ngữ in đậm hoặc một định danh trong `code`, nghĩa của nó là nghĩa ghi ở đây. Nếu cần một nghĩa khác, phải sửa tài liệu này trước.

## 1. Quy ước ký hiệu dùng trong toàn bộ đặc tả

| Ký hiệu | Nghĩa |
|---|---|
| `now` | `block.timestamp` của block đang thực thi (on-chain). Ở off-chain, xem §6 |
| `N` | Số thành viên hiện tại của quỹ (`memberCount()`) |
| `M` | Ngưỡng duyệt cơ bản hiện tại (`threshold()`) |
| `B` | Số dư tài sản của quỹ: `asset.balanceOf(fund)` |
| `MC` | Vốn thành viên (`memberCapital()`), xem §3 |
| `CP` | Phần chung: `CP = B − MC` |
| `S` | Tổng đơn vị sở hữu (`totalShares()`) |
| `k` | Số đơn vị sở hữu của một thành viên (`sharesOf(member)`) |
| `BPS` | Hằng số `10_000`; một giá trị "bps" `b` biểu diễn tỷ lệ `b / 10_000` |
| `⌊x⌋`, `⌈x⌉` | Làm tròn xuống, làm tròn lên (số nguyên) |
| `mulDiv(a, b, c)` | `⌊a·b / c⌋` tính với độ chính xác 512-bit (OpenZeppelin `Math.mulDiv`), revert nếu kết quả vượt `uint256` hoặc `c = 0` |
| `ceilDiv(a, b)` | `⌈a / b⌉` với `b > 0` |
| `clamp(x, lo, hi)` | `lo` nếu `x < lo`; `hi` nếu `x > hi`; ngược lại `x` (yêu cầu `lo ≤ hi`) |
| `majority(N)` | `⌊N/2⌋ + 1`, số phiếu nhỏ nhất vẫn là đa số tuyệt đối của `N` |

Mọi số tiền là **số nguyên theo đơn vị gốc** của tài sản (ví dụ USDC có 6 chữ số thập phân, nên `1 USDC = 1_000_000`). Không có số thực ở bất kỳ tầng nào (INV-27).

## 2. Thực thể chính

| Thuật ngữ | Định danh | Định nghĩa |
|---|---|---|
| **Quỹ** | `CommunityFund` | Một contract riêng do `FundFactory` triển khai, giữ đúng một tài sản ERC-20, có tập thành viên, luật và đề xuất riêng. Địa chỉ contract chính là định danh của quỹ |
| **Quỹ chính danh** | `FundFactory.isFund(addr)` | Quỹ do một factory DFund đã đăng ký trong manifest tạo ra. Mọi thành phần off-chain PHẢI từ chối dữ liệu từ địa chỉ không chính danh |
| **Factory** | `FundFactory` | Contract tạo quỹ. Không có chủ sở hữu, không có hàm quản trị. Mỗi phiên bản factory có `VERSION` và các tham số mạng bất biến |
| **Tài sản** | `asset()` | Token ERC-20 duy nhất của quỹ, chọn khi tạo, không đổi. Phải nằm trong danh sách cho phép của factory |
| **Thành viên** | `isMember(addr)` | Một địa chỉ ví nằm trong tập thành viên on-chain của quỹ. Một người có đúng một ghế cho mỗi địa chỉ |
| **Người dùng** | bảng `users` | Tài khoản ứng dụng DFund: danh tính đăng nhập (Privy) cộng với tối đa một ví đã liên kết. Người dùng ≠ thành viên: chỉ chuỗi quyết định ai là thành viên |
| **Người tạo** | `creator` | Người gửi giao dịch `createFund`. Sau khi triển khai, người tạo là thành viên bình thường, không có quyền gì thêm |
| **Bản nháp quỹ** | bảng `drafts` | Quỹ đang chuẩn bị ở off-chain (mời thành viên, chọn luật) trước khi triển khai. Bản nháp không phải là quỹ |
| **Lời mời** | bảng `invites` | Liên kết bí mật để người dùng tham gia một bản nháp. Không có giá trị gì on-chain |
| **Đề xuất** | `Proposal`, `id` | Một yêu cầu hành động được thành viên bỏ phiếu. `id` là số thứ tự bắt đầu từ 0 trong từng quỹ |
| **Loại đề xuất** | `Kind` | Một trong: `Spend`, `AddMember`, `RemoveMember`, `ReplaceMember`, `SetThreshold`, `SetPolicy`, `Dissolve` |
| **Người đề xuất** | `proposer` | Thành viên đã tạo đề xuất |
| **Người nhận** | `recipient` | Địa chỉ nhận tiền trong một đề xuất `Spend`. Không cần là thành viên hay người dùng DFund |

## 3. Tiền và quyền sở hữu

| Thuật ngữ | Định danh | Định nghĩa |
|---|---|---|
| **Số dư quỹ** (`B`) | `asset.balanceOf(fund)` | Toàn bộ token quỹ đang giữ, gồm cả tiền gửi thẳng không qua hàm nào |
| **Góp tiền** | `contribute` | Thành viên chuyển token vào quỹ qua hàm `contribute`/`contributeWithPermit`. Tạo ra đơn vị sở hữu và làm tăng vốn thành viên |
| **Ủng hộ** | `donate` | Bất kỳ ai chuyển token vào quỹ qua `donate`. Có ghi nhận on-chain nhưng **không** tạo đơn vị sở hữu; tiền vào phần chung |
| **Tiền gửi thẳng** | — | Token chuyển vào địa chỉ quỹ bằng `transfer` của ERC-20, không qua hàm của quỹ. Không thể chặn. Được tính vào phần chung |
| **Vốn thành viên** (`MC`) | `memberCapital()` | Phần số dư thuộc về các thành viên theo đơn vị sở hữu. Tăng khi góp, giảm khi chi (theo tỷ lệ) và khi thành viên rút phần |
| **Phần chung** (`CP`) | `B − memberCapital()` | Phần số dư không gắn với đơn vị sở hữu: tiền ủng hộ, tiền gửi thẳng và phần làm tròn. Chỉ ra khỏi quỹ bằng đề xuất được duyệt hoặc khi giải thể |
| **Đơn vị sở hữu** (`k`, `S`) | `sharesOf`, `totalShares` | Số nguyên ghi phần sở hữu tương đối của một thành viên trên vốn thành viên. Công thức ở [32 Kế toán phần sở hữu](onchain/32-share-accounting.md) |
| **Phần rút** | `previewExit(member)` | Số token thành viên nhận được nếu rời quỹ hoặc bị loại ngay lúc này: phần của họ trên **vốn thành viên** |
| **Phần giải thể** | `previewClaim(member)` | Số token thành viên nhận khi rút sau giải thể: phần của họ trên **toàn bộ số dư** (vốn thành viên + phần chung) |
| **Đã góp (lịch sử)** | `contributedBy(member)` | Tổng token một địa chỉ từng góp. Chỉ để báo cáo, không quyết định quyền rút |
| **Đặt lại đơn vị sở hữu** | sự kiện `SharesReset` | Khi vốn thành viên cạn (xem 32 §4), mọi đơn vị sở hữu cũ bị xóa vì không còn giá trị |
| **Trần số dư** | `maxBalance()` | Giới hạn trên của số dư sau một lần góp hoặc ủng hộ. Dùng cho giai đoạn mainnet có giới hạn; trên testnet bằng `type(uint256).max` |

## 4. Quản trị

| Thuật ngữ | Định danh | Định nghĩa |
|---|---|---|
| **Ngưỡng duyệt** (`M`) | `threshold()` | Số phiếu đồng ý tối thiểu cho một đề xuất thường. Luôn thỏa `majority(N) ≤ M ≤ N` |
| **Chính sách** | `Policy` | Bộ tham số `largeSpendBps`, `largeApprovalBps`, `timelock`, `vetoBps`. Chỉ đổi bằng đề xuất `SetPolicy` |
| **Duyệt khoản lớn** | `largeSpendBps`, `largeApprovalBps` | Khi bật, đề xuất đổi luật và khoản chi lớn hơn một tỷ lệ số dư cần nhiều phiếu hơn `M` |
| **Số phiếu cần** | `Proposal.required` | Số phiếu đồng ý cần cho một đề xuất, **chốt khi tạo** và không đổi về sau |
| **Phiếu** | `Vote` | `None`, `Yes`, `No`. Mỗi thành viên tối đa một phiếu cho mỗi đề xuất, không đổi được |
| **Được duyệt** | `approvedAt ≠ 0` | Số phiếu đồng ý đạt `required`. Thời điểm đó bắt đầu thời gian chờ |
| **Bị bác** | trạng thái `Rejected` | Số phiếu đồng ý tối đa còn có thể đạt nhỏ hơn `required`: `N − rejections < required` |
| **Thời hạn bỏ phiếu** | `votingPeriod`, `votingDeadline` | Khoảng thời gian, tính từ lúc tạo, mà thành viên được bỏ phiếu |
| **Thời gian chờ** | `timelock`, `executableAt` | Khoảng thời gian bắt buộc giữa lúc được duyệt và lúc được thực thi. Trong khoảng này thành viên có thể rời quỹ hoặc phủ quyết |
| **Hạn thực thi** | `executionWindow`, `executionDeadline` | Khoảng thời gian, tính từ `executableAt`, mà đề xuất có thể được thực thi. Quá hạn thì đề xuất hết hiệu lực |
| **Phủ quyết** | `veto`, `vetoBps` | Thành viên chặn một đề xuất đang trong thời gian chờ. Đủ số phủ quyết thì đề xuất bị chặn vĩnh viễn |
| **Phủ quyết của chủ ví** | `ownerVeto` | Với đề xuất `ReplaceMember`, chính thành viên bị đề xuất thay ví có thể phủ quyết một mình, bất kể chính sách |
| **Thực thi** | `execute` | Gọi hàm làm cho đề xuất có hiệu lực (chuyển tiền, đổi thành viên, đổi luật). Bất kỳ ai cũng gọi được khi đề xuất ở trạng thái `Executable` |
| **Phiên luật** (epoch) | `epoch()` | Bộ đếm tăng mỗi khi tập thành viên, ngưỡng, chính sách hoặc trạng thái giải thể thay đổi. Đề xuất tạo ở epoch cũ bị **thay thế** |
| **Bị thay thế** | trạng thái `Superseded` | Đề xuất chưa kết thúc mà epoch của quỹ đã khác epoch lúc tạo |
| **Rời quỹ** | `leave` | Thành viên tự rút phần rút của mình và ra khỏi quỹ, không cần phiếu |
| **Loại thành viên** | `RemoveMember` | Đề xuất đưa một thành viên ra khỏi quỹ; người bị loại nhận phần rút trong cùng giao dịch |
| **Thay ví** | `ReplaceMember` | Đề xuất chuyển ghế, đơn vị sở hữu và lịch sử góp của một thành viên sang địa chỉ mới (dùng khi mất ví) |
| **Giải thể** | `Dissolve`, `closed()` | Đề xuất đóng quỹ vĩnh viễn. Sau đó chỉ còn thao tác rút phần giải thể (`claim`) |
| **Chứng từ** | `attachEvidence` | Mã băm SHA-256 của một tệp (hóa đơn, biên lai) được neo vào một đề xuất. Tệp lưu ở off-chain |

## 5. Hệ thống

| Thuật ngữ | Định nghĩa |
|---|---|
| **Thẩm quyền** (authoritative) | Nguồn quyết định sự thật khi hai nguồn mâu thuẫn. Với tiền và luật: **chuỗi**, luôn luôn |
| **Mô hình đọc** (read model) | Các bảng `chain_*` trong PostgreSQL, sao chép và chiếu từ sự kiện chuỗi. Không bao giờ có thẩm quyền; dựng lại được từ chuỗi |
| **Indexer** | Tiến trình duy nhất được ghi vào bảng `chain_*` |
| **Đường ghi** | Chuỗi bước làm thay đổi trạng thái on-chain: trình duyệt → ví của người dùng → chuỗi. Backend không nằm trên đường ghi |
| **Xác nhận trước khi ký** (verify-before-sign) | Màn hình xin chữ ký phải hiển thị các giá trị trọng yếu đọc thẳng từ chuỗi, không lấy từ backend (INV-28) |
| **Tài trợ gas** (sponsorship) | Bên thứ ba (paymaster) trả phí gas thay người dùng. Bên tài trợ chỉ quyết định có trả gas hay không, không ký và không có quyền với quỹ |
| **Ví nhúng** | Ví EOA do Privy tạo và bảo vệ khóa khi người dùng đăng nhập. DFund không giữ khóa |
| **EIP-7702** | Chuẩn cho phép một EOA ủy quyền mã của smart account mà vẫn giữ nguyên địa chỉ. Dùng để gộp lệnh và được tài trợ gas |
| **DevSigner** | Bộ ký thử nghiệm dùng khóa công khai của Anvil, chỉ tồn tại trong bản build local/test và chỉ ký trên chain 31337 (INV-32) |
| **Manifest triển khai** | Tệp JSON trong `packages/shared` liệt kê từng chain, factory, phiên bản, block triển khai và tài sản được hỗ trợ. Nguồn duy nhất của địa chỉ contract |
| **Mạng** | `local` (Anvil 31337), `testnet` (Base Sepolia 84532), `mainnet` (Base 8453, chỉ sau cổng mainnet) |

## 6. Thời gian

- **On-chain:** mọi điều kiện thời gian dùng `block.timestamp` (giây, `uint64`). Các so sánh dùng đúng dạng ghi trong [31 Máy trạng thái](onchain/31-state-machines.md); dạng `<` và `≥` là có chủ đích.
- **Off-chain:** backend tính trạng thái phụ thuộc thời gian bằng đồng hồ UTC của máy chủ (đồng bộ NTP). Kết quả này chỉ để hiển thị. Trước mọi thao tác ký, giao diện PHẢI đọc `state(id)` trên chuỗi.
- **Định dạng:** thời điểm trong API dùng ISO-8601 UTC (`2026-10-09T08:30:00Z`). Thời lượng tính bằng giây nguyên.

## 7. Từ ngữ hiển thị cho người dùng

Bảng ánh xạ thuật ngữ sang chữ trên giao diện (ví dụ `Executable` → "Sẵn sàng chi") nằm ở [80 Trải nghiệm](ux/80-user-experience.md) §6. Giao diện KHÔNG ĐƯỢC dùng các từ "gas", "nonce", "RPC", "chain ID", "ký giao dịch" trong luồng chính.
