# Rà soát bảo mật smart contract

Phạm vi: `src/CommunityFund.sol`, `src/FundFactory.sol`, `src/TestUSD.sol`. Toàn bộ công cụ dưới đây miễn phí, chạy cục bộ.

## Đã kiểm tra những gì

| Cách kiểm tra | Kết quả |
|---|---|
| Test đơn vị Foundry (`test/CommunityFund.t.sol`, `.policy.t.sol`, `.extras.t.sol`, `TestUSD.t.sol`): 66 test, gồm fuzz 256 mẫu | Đạt |
| Test bất biến Foundry (`test/CommunityFund.invariant.t.sol`): 128 lượt × 64 bước ngẫu nhiên (đã thử thêm 1500 lượt × 120 bước), 6 địa chỉ, 6 loại đề xuất, tùy ý vote/queue/veto/cancel/execute/leave/đổi chính sách/thay ví/tua thời gian | Đạt cả 10 bất biến |
| Slither 0.11.6 (phân tích tĩnh, 102 detector) | 3 kết quả, đều đã phân loại bên dưới |
| Rà soát thủ công: reentrancy, làm tròn, DoS vòng lặp, kẹp ngưỡng, epoch, giả định về token | Không có lỗi thật ở thời điểm rà soát đầu; lỗi ngưỡng khi thêm thành viên được tìm ra sau đó, xem bên dưới |

### 10 bất biến được kiểm tra sau mỗi chuỗi thao tác ngẫu nhiên

1. Số thành viên luôn trong khoảng [1, `MAX_MEMBERS`] sau triển khai.
2. Ngưỡng duyệt luôn là đa số tuyệt đối của số thành viên hiện tại và không vượt quá số thành viên.
3. `isMember` khớp đúng với `members()`: không trùng lặp, không sót.
4. `totalContributions` bằng tổng `contributions` của các thành viên hiện tại; người đã rời có `contributions = 0`.
5. Tổng `shareOf` của mọi thành viên không vượt quá số dư token của quỹ.
6. Không đề xuất nào được thực thi hai lần, và đề xuất đã thực thi luôn ở trạng thái `Executed`.
7. `epoch` không bao giờ giảm.
8. Chính sách luôn hợp lệ (tỷ lệ ≤ 100%, cặp tỷ lệ/số phiếu nhất quán, thời gian chờ trong khoảng, phủ quyết cần có thời gian chờ).
9. Số phiếu yêu cầu của mọi đề xuất còn hiệu lực luôn là đa số tuyệt đối và không vượt số thành viên.
10. Không lần thực thi nào bỏ qua hoặc cắt ngắn thời gian chờ.

### Phần mở rộng quản trị (xếp hàng, phủ quyết, chữ ký, thay ví)

- `queue` chỉ nhận đề xuất đã `Approved` từ người đã đồng ý; sau khi xếp hàng kết quả được chốt (`executableAt` đã đặt), chỉ phủ quyết/hủy/đổi luật chặn được. `execute` yêu cầu đã xếp hàng và hết giờ chờ khi quỹ có thời gian chờ.
- `voteBySig` dùng EIP-712 với miền gồm tên, phiên bản, chainId và địa chỉ quỹ; cấu trúc ký gồm `id`, `approve`, `voter`. Xác thực bằng `SignatureChecker` (hỗ trợ cả ví hợp đồng ERC-1271). Chống phát lại nhờ `AlreadyVoted`; không cần nonce vì mỗi thành viên chỉ một phiếu mỗi đề xuất. Người gửi không cần là thành viên nhưng `voter` phải là thành viên.
- `ReplaceMember` bắt buộc `N − 1` phiếu, `N ≥ 3`, chờ ≥ `RECOVERY_DELAY` (3 ngày) và chủ ví cũ phủ quyết được một mình; chuyển `contributions` sang ví mới, `totalContributions` và số dư không đổi (có test). Phần này chủ đích tạo ra một **giả định tin cậy** được nêu trong mô hình đe dọa.
- `attachEvidence` chỉ phát sự kiện (không lưu trạng thái): nhãn ≤ 80 byte, mã băm khác 0, đề xuất phải tồn tại.
- Factory chứa mã tạo quỹ nên kích thước runtime là khoảng 18,6 KB, dưới giới hạn 24.576 byte (EIP-170); kiểm tra bằng `forge build --sizes`.

## Cách chạy lại (miễn phí)

```bash
# Test đơn vị + bất biến (cần Foundry 1.8.1)
cd contracts
forge test

# Chỉ bất biến, xem số lần gọi từng hàm
forge test --match-contract Invariant -vv

# Slither
python -m pip install slither-analyzer solc-select
python -m solc_select install 0.8.30
python -m solc_select use 0.8.30
python -m slither . --filter-paths "lib|test" --exclude-dependencies
```

Số lượt và độ sâu của test bất biến chỉnh ở mục `[invariant]` trong `foundry.toml`. Muốn quét kỹ hơn, chạy `FOUNDRY_INVARIANT_RUNS=1000 forge test --match-contract Invariant`.

## Kết quả và cách xử lý

**Lỗi thật được tìm thấy sau đó và đã sửa:** thêm thành viên bằng bỏ phiếu không nâng ngưỡng, nên quỹ 2/3 thêm một người thành 2/4 (50%, không còn là đa số tuyệt đối: hai nhóm rời nhau có thể cùng duyệt hai đề xuất mâu thuẫn). Lỗi lộ ra khi chạy thử giao diện bằng trình duyệt và bị bài kiểm chứng độc lập (`majority-exec`) báo. `execute` cho `AddMember` giờ tự nâng ngưỡng lên `count/2 + 1` khi cần và phát `ThresholdChanged`. Có test hồi quy (`test_JoiningKeepsAStrictMajority`); handler của test bất biến được bổ sung bước `governanceRound` để chạy trọn một đề xuất đổi luật, và đã xác nhận bất biến 2 hỏng khi bỏ bản sửa. Các phát hiện của Slither:

| Phát hiện | Đánh giá | Xử lý |
|---|---|---|
| `uninitialized-local`: `creatorIncluded` trong `FundFactory.createFund` | Vô hại, biến bool mặc định `false` | Đã khởi tạo tường minh `= false` cho rõ ràng |
| `timestamp`: `CommunityFund.state()` so sánh `block.timestamp >= deadline` | Chấp nhận. Hạn bỏ phiếu tính bằng giờ đến ngày (tối thiểu 1 giờ), nên validator chỉnh vài giây không ảnh hưởng kết quả | Giữ nguyên |
| `timestamp`: `getProposal` so sánh `id >= _proposals.length` | Báo nhầm, đây là so sánh chỉ mục, không phụ thuộc thời gian | Giữ nguyên |

## Phân tích thủ công

- **Reentrancy:** `contribute`, `execute`, `leave` đều có `nonReentrant`. Trong `execute` cờ `executed = true` và mọi thay đổi trạng thái được ghi trước khi chuyển token; trong `_removeMember`, `isMember`, `contributions`, `totalContributions` và danh sách thành viên được cập nhật trước `safeTransfer`. Token chuẩn ERC-20 không có hook nên cũng không có đường gọi lại.
- **Làm tròn `shareOf`:** phép chia số nguyên làm tròn xuống, nên tổng phần của mọi người không bao giờ vượt số dư (bất biến 5). Phần lẻ (tối đa vài đơn vị nhỏ nhất của token) ở lại quỹ, có lợi cho quỹ, không có lợi cho người rời.
- **Chống chiếm tiền khi loại thành viên:** người bị loại hoặc tự rời luôn nhận đúng `shareOf` trong cùng giao dịch, nên đa số không thể loại một người để giữ tiền của họ. Đây là chủ ý thiết kế.
- **DoS vòng lặp:** chỉ có vòng lặp trên `_members`, tối đa 20 phần tử (`MAX_MEMBERS`), gas cố định nhỏ. Danh sách đề xuất không bị duyệt qua vòng lặp nào (chỉ truy cập theo chỉ mục), nên spam đề xuất không làm kẹt quỹ (đã có test riêng với 600 đề xuất).
- **Kẹp ngưỡng:** sau khi thành viên rời, ngưỡng được kéo về `[count/2 + 1, count]`, nên luôn là đa số tuyệt đối và không bao giờ vượt số thành viên, quỹ không bị khóa vĩnh viễn (bất biến 2).
- **Epoch và trạng thái "Bị thay thế":** mọi thay đổi thành viên hoặc ngưỡng tăng `epoch`; đề xuất tạo ở epoch cũ chuyển sang `Superseded`, không bỏ phiếu hay thực thi được. Nhờ vậy phiếu bầu theo luật cũ không bị dùng cho luật mới, và thành viên mới hay đã rời không thể bị tính nhầm vào phiếu cũ.
- **Kiểm tra lại lúc thực thi:** `execute` gọi lại `_validate`, nên đề xuất thêm/loại thành viên hoặc đổi ngưỡng luôn hợp lệ với trạng thái hiện tại.
- **Không có vai trò đặc quyền:** không có owner, không nâng cấp được, factory không có quyền gì với quỹ đã tạo.

## Giả định và giới hạn

- **Chỉ hỗ trợ token ERC-20 chuẩn không phí chuyển, không rebase** như `TestUSD`. Token có phí khi chuyển, rebase hoặc có hook (ERC-777) làm sổ sách `contributions` lệch với số dư thật và có thể phá bất biến 5; không dùng với `CommunityFund`.
- **Đa số thông đồng chi được toàn bộ quỹ ngay khi đủ phiếu** (trừ phần của những người đã rời trước đó). Thiểu số có `leave()` khi còn ít nhất hai thành viên, nhưng không có thời gian chờ bảo đảm họ rời kịp trước giao dịch chi.
- **`leave()` dùng được khi còn ít nhất 2 thành viên.** Một người có thể tự rời khỏi quỹ 2 người để lấy phần của mình; người còn lại có ngưỡng 1/1 và có thể tự chi số dư. Người cuối không thể rời để tạo quỹ 0 thành viên.
- **Người rời quỹ nhận phần theo tỷ lệ số tiền đã góp trên số dư hiện tại**, không phải số tiền gốc đã góp. Nếu quỹ đã chi bớt, phần nhận lại nhỏ hơn số đã góp.
- **Khoản chi đã duyệt có thể bị thay thế** nếu luật quỹ đổi trước khi được thực thi, và phải bỏ phiếu lại.
- **Chưa có kiểm toán độc lập.** Báo cáo này là tự rà soát bằng công cụ miễn phí, không thay thế kiểm toán chuyên nghiệp. TestUSD chỉ là token thử nghiệm, ai cũng mint được.
