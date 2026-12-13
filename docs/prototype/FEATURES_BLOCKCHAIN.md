# DFund — tính năng và giá trị blockchain

> **Lỗi thời (ghi khi gộp `demo` vào `main`, 13/12/2026).** Tài liệu này có câu không còn đúng với code hiện tại ([06 Bảng chỗ lệch](../plan-1112/06-gap.md) F22, GAP-23). Giữ lại để tra cứu; KHÔNG dùng để trình bày. Luật và kịch bản hiện hành tới 15/12/2026: [docs/plan-1112/](../plan-1112/README.md). Thiết kế dài hạn: [bộ thiết kế](../README.md).

Tài liệu này tóm tắt phần **được bảo đảm bằng smart contract** của đồ án Công Nghệ Blockchain. Bản demo dùng mạng Anvil cục bộ và token `TestUSD` không có giá trị tiền thật. Mã contract cũng có thể triển khai trên mạng EVM thử nghiệm khi cấu hình ví, RPC và dịch vụ đăng nhập riêng.

## Bài toán và ý tưởng

Một nhóm cần góp tiền chung nhưng không muốn giao toàn quyền giữ và chi tiền cho một cá nhân hay máy chủ. DFund đặt tiền trong contract của từng quỹ và đặt luật chi tiêu vào chính contract: thành viên ký giao dịch, contract kiểm tra quyền và số phiếu, rồi mới chuyển token. Backend chỉ hỗ trợ đăng nhập, lời mời và lập chỉ mục lịch sử; backend không giữ khóa của thành viên và không có hàm rút tiền quỹ.

## Những tính năng cốt lõi trên blockchain

| Tính năng | Quy tắc do contract thực thi | Bằng chứng có thể kiểm tra |
| --- | --- | --- |
| Tạo quỹ | `FundFactory` triển khai một `CommunityFund` riêng cho từng nhóm. Người tạo phải nằm trong danh sách 2–20 thành viên ban đầu; ngưỡng duyệt phải là đa số tuyệt đối. | Sự kiện `FundCreated`, địa chỉ contract mới, mã nguồn `FundFactory.sol`. |
| Góp token | Chỉ thành viên được góp `TestUSD`; contract nhận token trực tiếp và ghi số đã góp theo địa chỉ. | Sự kiện `Contribution`, `contributions(address)`, `totalContributions`, số dư token của quỹ. |
| Đề xuất chi | Thành viên tạo đề xuất gồm người nhận, số token, mô tả và hạn bỏ phiếu. Tạo đề xuất không tự tính một phiếu. | Sự kiện `ProposalCreated`, `getProposal(id)`. |
| Bỏ phiếu | Mỗi địa chỉ thành viên bỏ một phiếu đồng ý hoặc từ chối cho từng đề xuất và không đổi được sau đó. Đủ ngưỡng thì được duyệt; không thể đạt ngưỡng thì bị bác; quá hạn mà chưa đủ thì hết hiệu lực. | Sự kiện `VoteCast`, `votes(id, address)`, `state(id)`. |
| Giải ngân | Chỉ thành viên đã bỏ phiếu đồng ý được thực thi đề xuất đã duyệt. Contract kiểm tra số dư rồi chuyển token thẳng tới người nhận; mỗi đề xuất chỉ thực thi một lần. | Sự kiện `ProposalExecuted`, trạng thái `Executed`, giao dịch ERC-20. |
| Quản trị quỹ | Thêm hoặc loại thành viên và đổi ngưỡng đều phải qua đề xuất, bỏ phiếu và thực thi. Không có owner hay admin đặc quyền. Ngưỡng luôn là đa số của số thành viên hiện tại. | `MemberAdded`, `MemberRemoved`, `ThresholdChanged`, `members()`, `threshold()`. |
| Rời quỹ | Khi còn ít nhất hai thành viên, một người được tự rời mà không cần phiếu. Họ nhận phần của **số dư hiện tại** theo tỷ lệ số token đã góp. Người bị loại cũng nhận phần trong cùng giao dịch. Nếu còn một người, ngưỡng là 1/1 và người đó có thể tự duyệt khoản chi số dư còn lại. | `MemberRemoved`, biến `contributions`, `shareOf(address)`, chuyển token cùng giao dịch. |
| Đổi luật an toàn | Mỗi lần thành viên hoặc ngưỡng đổi, `epoch` tăng. Đề xuất chưa thực thi của epoch cũ chuyển sang `Superseded`, tránh dùng phiếu được bỏ theo luật cũ. | `epoch()`, `getProposal(id)`, `state(id)`. |

Contract chỉ dùng một token ERC-20 chuẩn cho mỗi quỹ. Trong đồ án, token đó là `TestUSD` có 6 chữ số thập phân. Contract không có cơ chế nâng cấp, khóa quản trị viên hay đường rút tiền khẩn cấp.

## Phần nào dùng blockchain, phần nào dùng máy chủ?

| Trên blockchain, quyết định cuối cùng | Ngoài blockchain, phục vụ trải nghiệm |
| --- | --- |
| Danh sách thành viên, ngưỡng phiếu, thời hạn, số dư quỹ và số đã góp. | Tên hiển thị, đăng nhập, phiên sử dụng và liên kết mời. |
| Đề xuất, phiếu bầu, kết quả, giải ngân và hoàn phần khi rời hoặc bị loại. | Bản nháp quỹ, danh sách quỹ và lịch sử được lập chỉ mục để mở nhanh. |
| Các sự kiện công khai cho phép dựng lại lịch sử. | Giao diện giải thích trạng thái, lỗi giao dịch và liên kết kiểm chứng. |

Trình duyệt gửi giao dịch do chính ví thành viên ký trực tiếp lên nút EVM. Backend không đứng giữa giao dịch chuyển tiền. Dữ liệu máy chủ có thể chậm hoặc sai; quyền và trạng thái quan trọng được đọc lại từ contract.

## Kiểm chứng tính minh bạch

- Tab **Xác minh** đối chiếu dữ liệu hiển thị với contract.
- Trang công khai `/audit/<địa chỉ quỹ>` không cần đăng nhập hay hỏi backend: nó đọc sự kiện từ blockchain, dựng lại lịch sử và so với trạng thái hiện tại.
- Lệnh `pnpm verify:fund <địa chỉ quỹ>` chạy cùng phép kiểm chứng ngoài trình duyệt.
- Bộ kiểm chứng kiểm tra tư cách thành viên tại thời điểm hành động, một người một phiếu, ngưỡng đa số, không chi hai lần, số dư và số đã góp.

Đây là lý do blockchain có vai trò thực chất trong đồ án: luật và tiền vẫn có thể được kiểm chứng ngay cả khi người vận hành giao diện hoặc cơ sở dữ liệu đưa ra thông tin sai.

## Luồng minh họa ngắn

1. An tạo quỹ ba người với ngưỡng 2/3. Factory triển khai contract mới.
2. Các thành viên nhận và góp `TestUSD` vào địa chỉ contract quỹ.
3. An tạo đề xuất chi 40 tUSD. Bình và Chi bỏ phiếu đồng ý; một người đã đồng ý thực thi. Contract chuyển đúng 40 tUSD một lần.
4. Nhóm tạo đề xuất thêm thành viên. Sau khi đủ phiếu và thực thi, danh sách cùng ngưỡng được cập nhật; đề xuất cũ chưa thực thi bị thay thế.
5. Một thành viên rời quỹ, nhận phần của số dư hiện tại ngay trong giao dịch. Mở `/audit/<địa chỉ>` để kiểm tra toàn bộ chuỗi sự kiện.

## Giới hạn cần trình bày trung thực

- Đa số có thể thông đồng và thực thi khoản chi ngay khi đủ phiếu. Người thiểu số chỉ giữ được phần của mình nếu giao dịch rời được xác nhận **trước** giao dịch chi; hiện không có thời gian chờ thực thi.
- Mất khóa ví đồng nghĩa không truy cập được token hoàn về địa chỉ đó. Bỏ phiếu thay địa chỉ thành viên không khôi phục được khóa hay token cũ.
- Người cuối cùng không thể `leave()` để tạo quỹ không còn thành viên; họ có thể tự duyệt khoản chi số dư vì ngưỡng là 1/1.
- Bản demo Anvil dùng khóa thử nghiệm công khai và token không có giá trị. Nhánh đăng nhập bằng ví riêng trên mạng thử nghiệm công khai chưa được kiểm thử đầu cuối; không dùng bản demo cục bộ với tài sản thật.
- Contract chưa được kiểm toán độc lập. Dự án có test đơn vị, fuzz, bất biến, kiểm thử luồng đầu cuối và tự rà soát bằng Slither.

## Mã nguồn và tài liệu liên quan

- [`FundFactory.sol`](../../contracts/src/FundFactory.sol), [`CommunityFund.sol`](../../contracts/src/CommunityFund.sol), [`TestUSD.sol`](../../contracts/src/TestUSD.sol): luật on-chain.
- [`audit.ts`](../../packages/shared/src/audit.ts): bộ kiểm chứng độc lập từ sự kiện.
- [`THREAT_MODEL.md`](THREAT_MODEL.md), [`TESTING.md`](TESTING.md), [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md): giới hạn, kiểm thử và kịch bản trình bày.
