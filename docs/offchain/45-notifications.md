# 45 — Thông báo

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [42 Dữ liệu](42-data-model.md) §2.4, [43 Indexer](43-indexer.md), [44 API](44-api.md) §4 |

Với một quỹ quản trị bằng phiếu, thông báo không phải tính năng phụ. Không ai biết có đề xuất thì không ai bỏ phiếu, và đề xuất hết hạn. Không ai biết khoản chi đang trong thời gian chờ thì quyền rời quỹ của thiểu số vô nghĩa. Không ai biết ví mình đang bị đề xuất thay thì phủ quyết của chủ ví vô nghĩa. Vì vậy một số thông báo là **bắt buộc**.

Tuy nhiên thông báo **không bao giờ có thẩm quyền**: nó chỉ dẫn người dùng tới ứng dụng, nơi mọi giá trị trọng yếu được đọc lại từ chuỗi.

## 1. Nguyên tắc

| # | Nguyên tắc |
|---|---|
| NT-01 | Thông báo về sự kiện chuỗi chỉ được tạo từ sự kiện **đã được indexer xác nhận** (đã qua `CONFIRMATIONS`) (INV-51) |
| NT-02 | Mỗi thông báo có khóa chống trùng; cùng sự kiện không tạo hai thông báo cho cùng người (UNIQUE `(user_id, dedup_key)`) |
| NT-03 | Thông báo và email không chứa nút hay liên kết làm phát sinh chữ ký ngay. Liên kết chỉ mở trang trong domain chính thức |
| NT-04 | Email không chứa dữ liệu cá nhân của người khác ngoài tên hiển thị; không chứa email của ai |
| NT-05 | Người nhận được xác định bằng `users.wallet_address` của tài khoản chưa xóa. Địa chỉ không gắn với người dùng DFund thì không nhận thông báo |
| NT-06 | Không có thông báo nào yêu cầu người dùng cung cấp mã khôi phục, khóa, hay đăng nhập qua liên kết lạ |

## 2. Đường đi

```mermaid
flowchart LR
    CE["chain_events<br/>(đã xác nhận)"] --> C["worker: notifier<br/>(con trỏ notifier_cursor)"]
    SCH["worker: scheduler<br/>(mỗi phút)"] --> R
    APPEV["sự kiện ứng dụng<br/>(nhận lời mời…)"] --> R
    C --> R["xác định người nhận + loại"]
    R --> N[("notifications<br/>ON CONFLICT DO NOTHING")]
    N --> P{"tùy chọn kênh"}
    P -->|"email"| J["job email (pg-boss)"]
    J --> E["dịch vụ email<br/>idempotency key = notification id"]
    E --> D[("email_deliveries")]
    N -->|"in-app"| UI["GET /me/notifications"]
```

1. **notifier** đọc `chain_events` có `id > notifier_cursor.last_event_id` theo thứ tự `id`, xử lý từng sự kiện, rồi tiến con trỏ **trong cùng giao dịch** với các dòng `notifications` tạo ra.
2. **scheduler** chạy mỗi 60 giây, tìm mốc thời gian (§3, nguồn "Thời gian") bằng `chain_proposals` và `dfund_proposal_status`.
3. **email** là job của pg-boss, thử lại tối đa 5 lần với độ trễ tăng dần. Mỗi thông báo có tối đa một dòng `email_deliveries`; khóa lũy đẳng gửi cho nhà cung cấp email là `notification.id`.

Nếu một sự kiện bị reorg loại bỏ sau khi đã thông báo (rất hiếm vì NT-01), thông báo không bị thu hồi. Trang đích luôn đọc lại dữ liệu, nên người dùng thấy trạng thái đúng.

## 3. Danh mục thông báo

Kênh: `A` = trong ứng dụng, `E` = email. "Bắt buộc" = người dùng không tắt được.

| Mã | Tên | Nguồn kích hoạt | Người nhận | Kênh mặc định | Bắt buộc | Khóa chống trùng |
|---|---|---|---|---|---|---|
| N-01 | Đề xuất mới cần phiếu của bạn | `ProposalCreated` | Thành viên đang active, trừ người đề xuất | A, E | Không | `N01:{chain}:{fund}:{id}` |
| N-02 | Nhắc bỏ phiếu | Thời gian: còn 24 giờ và còn 1 giờ tới `votingDeadline`, đề xuất `Active`, người nhận chưa bỏ phiếu | Như N-01, trừ người đã bỏ phiếu | A, E (mốc 24 giờ); A (mốc 1 giờ) | Không | `N02:{chain}:{fund}:{id}:{24h\|1h}` |
| N-03 | Đề xuất được duyệt, bắt đầu thời gian chờ | `ProposalApproved` | Mọi thành viên đang active | A, E | **Có** | `N03:{chain}:{fund}:{id}` |
| N-04 | Sẵn sàng thực thi | Thời gian: `now ≥ executableAt`, đề xuất `Executable` | Người đề xuất, người đã đồng ý, người nhận là người dùng | A, E | Không | `N04:{chain}:{fund}:{id}` |
| N-05 | Đã thực thi | `ProposalExecuted` | Mọi thành viên đang active; người nhận là người dùng | A; E cho người nhận | Không | `N05:{chain}:{fund}:{id}` |
| N-06 | Đề xuất của bạn kết thúc không thành | `ProposalRejected`, `ProposalVetoed`, `ProposalCancelled`; thời gian (`Expired`); `EpochAdvanced` (các đề xuất chưa kết thúc thành `Superseded`) | Người đề xuất | A | Không | `N06:{chain}:{fund}:{id}:{trạng thái}` |
| N-07 | Ví của bạn đang bị đề xuất thay | `ProposalCreated` với `kind = ReplaceMember`, `account` = ví người nhận; nhắc lại khi `ProposalApproved` và khi còn 24 giờ tới `executableAt` | Chủ ví bị nhắm tới | A, E, mức ưu tiên cao | **Có** | `N07:{chain}:{fund}:{id}:{created\|approved\|24h}` |
| N-08 | Thành viên thay đổi | `MemberAdded`, `MemberExited`, `MemberReplaced` | Mọi thành viên đang active (trừ người vừa ra) | A | Không | `N08:{chain}:{txHash}:{logIndex}` |
| N-09 | Luật của quỹ thay đổi | `ThresholdChanged`, `PolicyChanged` | Mọi thành viên đang active | A, E | Không | `N09:{chain}:{txHash}:{logIndex}` |
| N-10 | Quỹ đã giải thể, hãy nhận phần của bạn | `FundClosed`; nhắc lại sau 7 và 30 ngày nếu chưa nhận | Mọi thành viên còn trong quỹ | A, E | **Có** | `N10:{chain}:{fund}:{0\|7d\|30d}` |
| N-11 | Có người góp hoặc ủng hộ | `Contributed`, `Donated` | Mọi thành viên đang active, trừ người góp | A | Không | `N11:{chain}:{txHash}:{logIndex}` |
| N-12 | Có người nhận lời mời | Sự kiện ứng dụng | Người tạo bản nháp | A | Không | `N12:{draftId}:{userId}` |
| N-13 | Quỹ đã được triển khai | `FundCreated` liên kết với bản nháp (INV-30) | Người tham gia bản nháp | A, E | Không | `N13:{chain}:{fund}` |
| N-14 | Hạn thực thi sắp hết | Thời gian: còn 24 giờ tới `executionDeadline`, đề xuất `Executable` | Người đề xuất, người đã đồng ý, người nhận là người dùng | A, E | Không | `N14:{chain}:{fund}:{id}` |
| N-15 | Quỹ bạn chưa xác nhận tham gia | `FundCreated` hoặc `MemberAdded` đưa ví của người dùng vào một quỹ không liên kết với bản nháp nào họ đã nhận lời mời | Người dùng đó | A | Không | `N15:{chain}:{fund}` |

Thông báo bắt buộc (N-03, N-07, N-10) vẫn tôn trọng giới hạn §5 về số email mỗi ngày bằng cách gộp, nhưng không bao giờ bị bỏ.

## 4. Nội dung

- Tiêu đề và nội dung tiếng Việt, theo mẫu trong `apps/backend/src/modules/notifications/templates/`. Mỗi mẫu có bản text và HTML.
- Biến được phép: tên quỹ, tên hiển thị của thành viên liên quan, loại đề xuất, số tiền đã định dạng kèm ký hiệu tài sản, mốc thời gian (giờ Việt Nam, ghi rõ "GMT+7"), liên kết.
- Liên kết có dạng `https://{APP_DOMAIN}/f/{fundAddress}/p/{proposalId}`. Không dùng dịch vụ rút gọn liên kết.
- Ví dụ N-03:

> **Tiêu đề:** [Quỹ Đà Nẵng 2026] Khoản chi 2.000 USDC đã được duyệt, sẽ thực hiện sau 24 giờ
>
> Đề xuất "Hoàn tiền khách sạn cho Bình" đã đủ 3/5 phiếu đồng ý. Tiền sẽ được chi sớm nhất lúc 21:00 ngày 10/10/2026 (GMT+7).
> Trước thời điểm đó, nếu không đồng ý, bạn có thể phủ quyết hoặc rời quỹ và nhận lại phần của mình.
> Xem chi tiết: https://dfund.app/f/0x…/p/12
>
> DFund không bao giờ yêu cầu bạn gửi mã khôi phục hay khóa ví.

- Email ở loại không bắt buộc có liên kết hủy nhận loại đó (một cú bấm, không cần đăng nhập, mã ký HMAC).

## 5. Giới hạn và chất lượng giao nhận

| Mục | Giá trị |
|---|---|
| Độ trễ mục tiêu | ≤ 2 phút từ khi sự kiện được index tới khi email được đưa cho nhà cung cấp (NFR-14) |
| Số email tối đa | 20 email mỗi người mỗi ngày; vượt thì gộp thành một email tóm tắt mỗi giờ |
| Thử lại | 5 lần: 1, 5, 15, 60, 240 phút; sau đó `failed` và cảnh báo nếu tỷ lệ lỗi > 5% trong 1 giờ |
| Email bị trả về hoặc báo spam | Đánh dấu email của người dùng là không gửi được (`suppressed`); giao diện nhắc người dùng kiểm tra |
| Xác thực tên miền | SPF, DKIM, DMARC (`p=quarantine` trở lên) bắt buộc trước khi gửi email thật |

## 6. Trong ứng dụng

- Danh sách và số chưa đọc lấy qua `GET /me/notifications`; giao diện hỏi lại mỗi 30 giây khi tab đang mở (phạm vi Lõi không dùng WebSocket).
- Hộp "Việc cần làm" (`GET /me/inbox`) **không** phải thông báo: nó được tính trực tiếp từ mô hình đọc ở mỗi lần gọi, nên luôn phản ánh trạng thái hiện tại.

## 7. Mở rộng

| Kênh | Điểm mở rộng |
|---|---|
| Web push (PWA) | Thêm `channel = 'push'`, bảng đăng ký push; cùng danh mục §3 |
| Telegram/Zalo | Thêm kênh và liên kết tài khoản; không đổi nguồn kích hoạt |
