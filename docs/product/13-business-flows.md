# 13 — Luồng nghiệp vụ

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [12 Quy tắc nghiệp vụ](12-business-rules.md), [30 Contract](../onchain/30-contract-spec.md), [44 API](../offchain/44-api.md), [47 Frontend](../offchain/47-frontend.md), [80 Trải nghiệm](../ux/80-user-experience.md) |

Mỗi luồng mô tả **ai làm gì, theo thứ tự nào, qua thành phần nào**. Sơ đồ chỉ minh họa; quy tắc chuẩn nằm ở các tài liệu được dẫn. Trong sơ đồ, "Chuỗi" là contract quỹ hoặc factory; "API" là backend DFund; mọi giao dịch đều do ví của người dùng ký (qua Privy, gas được tài trợ).

| Mã | Luồng |
|---|---|
| LN-01 | Đăng ký và liên kết ví |
| LN-02 | Tạo bản nháp và mời thành viên |
| LN-03 | Nhận lời mời |
| LN-04 | Triển khai quỹ |
| LN-05 | Góp tiền |
| LN-06 | Chi tiền: đề xuất → bỏ phiếu → thời gian chờ → thực thi |
| LN-07 | Đề xuất không thành (bác, hết hạn, hủy, phủ quyết, bị thay thế) |
| LN-08 | Thiểu số rời quỹ trong thời gian chờ |
| LN-09 | Thêm, loại thành viên; đổi luật |
| LN-10 | Khôi phục ví (thay ví) |
| LN-11 | Giải thể và nhận phần |
| LN-12 | Chứng từ |
| LN-13 | Ủng hộ từ người ngoài |
| LN-14 | Kiểm chứng độc lập |
| LN-15 | Nhận thông báo và xử lý việc cần làm |

## LN-01. Đăng ký và liên kết ví

**Điều kiện trước:** người dùng có tài khoản Google hoặc email. **Kết quả:** có tài khoản DFund, có ví nhúng, ví đã liên kết bằng chữ ký (INV-31).

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant W as Web
    participant P as Privy
    participant A as API
    U->>W: "Tiếp tục với Google"
    W->>P: đăng nhập
    P-->>W: phiên + ví nhúng (tạo nếu chưa có)
    W->>A: GET /me (Bearer)
    A-->>W: người dùng mới, chưa có tên, chưa có ví
    W->>U: màn hình onboarding: nhập tên hiển thị
    W->>A: PATCH /me {displayName}
    W->>A: POST /me/wallet/challenge {address}
    A-->>W: thông điệp SIWE
    W->>U: giải thích "ký để chứng minh ví này là của bạn, không tốn phí"
    U->>P: ký thông điệp
    W->>A: POST /me/wallet {message, signature}
    A-->>W: walletAddress
    W->>U: bảng điều khiển
```

**Ngoại lệ:** từ chối ký → ở lại onboarding, không dùng được tính năng cần ví. `WALLET_IN_USE` → hướng dẫn liên hệ hỗ trợ. Mất mạng → thử lại; nonce hết hạn sau 10 phút thì xin thông điệp mới.

## LN-02. Tạo bản nháp và mời thành viên

**Điều kiện trước:** LN-01 xong. **Kết quả:** bản nháp `editing` và một liên kết mời.

1. Người tạo mở `/funds/new`, nhập tên, mô tả, mục đích; chọn tài sản (mặc định USDC); chọn mẫu chính sách (mặc định Cân bằng, [12](12-business-rules.md) §11) và có thể chỉnh từng tham số. Giao diện giải thích từng luật bằng lời.
2. `POST /drafts` → bản nháp. Người tạo tự động là người tham gia vai trò `creator`.
3. `POST /drafts/{id}/invites` → liên kết `https://{APP_DOMAIN}/invite/{token}` hiển thị **một lần**, kèm mã QR và nút chia sẻ.
4. Người tạo gửi liên kết qua Zalo/Messenger (ngoài DFund).

**Ngoại lệ:** luật sai với mạng → `RULES_INVALID` hiển thị ngay ở trường sai. Mất liên kết mời → tạo liên kết mới (liên kết cũ có thể thu hồi).

## LN-03. Nhận lời mời

```mermaid
sequenceDiagram
    autonumber
    actor B as Bình
    participant W as Web
    participant A as API
    B->>W: mở /invite/{token}
    W->>A: GET /invites/{token} (công khai)
    A-->>W: tên bản nháp, người mời, số người, hạn
    W->>B: "An mời bạn tham gia Quỹ Đà Nẵng 2026"
    alt chưa đăng nhập hoặc chưa có ví
        W->>B: LN-01, rồi quay lại trang mời
    end
    B->>W: "Tham gia"
    W->>A: POST /invites/{token}/accept
    A-->>W: {draftId}
    A-)A: thông báo N-12 cho người tạo
    W->>B: trang bản nháp: chờ người tạo triển khai
```

**Ngoại lệ:** lời mời hết hạn, bị thu hồi hoặc hết lượt → `INVITE_INVALID`, giao diện đề nghị xin liên kết mới. Bản nháp đủ 20 người → `DRAFT_FULL`. Đã tham gia → mở thẳng trang bản nháp.

## LN-04. Triển khai quỹ

**Điều kiện trước:** bản nháp đủ điều kiện ([44](../offchain/44-api.md) §5.3). **Kết quả:** quỹ trên chuỗi, bản nháp tự liên kết (BR-86).

```mermaid
sequenceDiagram
    autonumber
    actor C as Người tạo
    participant W as Web
    participant A as API
    participant F as FundFactory
    participant I as Indexer
    C->>W: "Triển khai quỹ"
    W->>A: GET /drafts/{id}/deployment
    A-->>W: params + paramsHash + tên thành viên
    W->>W: mã hóa lại params, kiểm tra paramsHash
    W->>F: đọc isSupportedAsset, tham số mạng
    W->>C: hộp xác nhận: mọi thành viên (tên + địa chỉ đầy đủ), luật, cảnh báo "đa số luôn chi được"
    C->>W: xác nhận
    W->>F: mô phỏng rồi ký createFund(params)
    F-->>W: biên nhận + FundCreated(fund, creator, externalRef, …)
    W->>C: "Quỹ đã được tạo" + địa chỉ + explorer
    I->>F: thấy FundCreated
    I->>I: chain_funds, chain_fund_members
    W->>A: GET /drafts/{id} (đợi tới khi deployedFund ≠ null)
    A-)A: thông báo N-13 cho người tham gia
```

**Ngoại lệ:** người tham gia đổi trong lúc người tạo đang xem → `paramsHash` đổi, giao diện tải lại và yêu cầu xem lại. Giao dịch thất bại → không có quỹ, thử lại. Tải lại trang sau khi đã gửi giao dịch → theo dõi tiếp hash trong `sessionStorage`, không gửi lại.

## LN-05. Góp tiền

**Điều kiện trước:** là thành viên, quỹ đang mở, ví có token. **Kết quả:** `Contributed`, đơn vị sở hữu tăng ([32](../onchain/32-share-accounting.md) §4.1).

1. Thành viên nhập số tiền. Giao diện đọc từ chuỗi theo [47](../offchain/47-frontend.md) §5 và hiển thị số đơn vị sở hữu sẽ nhận.
2. Hộp xác nhận → mô phỏng → ký một lô `approve(fund, amount)` + `contribute(amount)` (gas được tài trợ, [40](../offchain/40-auth-wallet-gas.md) §5.1).
3. Biên nhận → cập nhật số dư (đọc chuỗi) → chờ indexer → lịch sử.

**Ngoại lệ:** ví thiếu token → hiển thị số còn thiếu, trên testnet có nút "Nhận USDC thử nghiệm" dẫn tới faucet của Circle. Vượt trần → `BalanceCapExceeded`. Ví không hỗ trợ gộp lệnh → `contributeWithPermit` hoặc hai giao dịch.

## LN-06. Chi tiền

Ví dụ: quỹ 5 người, mẫu Cân bằng, Bình đã ứng 2.000 USDC trả khách sạn và xin hoàn.

```mermaid
sequenceDiagram
    autonumber
    actor B as Bình (người đề xuất, người nhận)
    actor M as Các thành viên khác
    participant W as Web
    participant Q as CommunityFund
    participant N as Thông báo
    B->>W: "Đề xuất chi": người nhận = chính mình, 2.000 USDC, mô tả, đính kèm hóa đơn (LN-12)
    W->>Q: proposeSpend([{Bình, 2000}], mô tả)
    Q-->>W: ProposalCreated(id=12, required=3)
    W->>B: "Đồng ý luôn?" (giao dịch thứ hai)
    B->>Q: vote(12, true)
    N-->>M: N-01 "Đề xuất mới cần phiếu của bạn"
    M->>Q: vote(12, true) ×2
    Q-->>Q: approvals = 3 = required ⇒ ProposalApproved(executableAt = +24 giờ)
    N-->>M: N-03 "Đã duyệt, sẽ chi sau 24 giờ; bạn có thể phủ quyết hoặc rời quỹ"
    Note over Q: Thời gian chờ 24 giờ (Timelocked)
    N-->>B: N-04 "Sẵn sàng thực thi"
    B->>Q: execute(12)
    Q-->>B: Payout(12, Bình, 2000) + ProposalExecuted
    N-->>M: N-05 "Đã chi"
```

**Kết quả:** Bình nhận 2.000 USDC; vốn thành viên và phần chung giảm theo tỷ lệ (BR-23).
**Ngoại lệ:** số dư không đủ lúc thực thi → `InsufficientBalance`, đề xuất vẫn `Executable`; thành viên góp thêm rồi thử lại trong hạn thực thi. Người nhận bị nhà phát hành token chặn → thực thi thất bại; nhóm tạo đề xuất mới với người nhận khác.

## LN-07. Đề xuất không thành

| Trường hợp | Cách xảy ra | Người dùng thấy | Thông báo |
|---|---|---|---|
| Bị bác | Đủ phiếu từ chối để không thể đạt `required` (BR-42) | "Bị bác: 3 người từ chối" | N-06 cho người đề xuất |
| Hết hạn bỏ phiếu | Tới `votingDeadline` mà chưa đủ phiếu | "Hết hạn bỏ phiếu" | N-06 |
| Hết hạn thực thi | Được duyệt nhưng không ai thực thi trước `executionDeadline` | "Hết hạn thực thi" | N-14 trước 24 giờ, N-06 khi hết |
| Bị hủy | Người đề xuất hủy (BR-37) | "Đã hủy bởi người đề xuất" | N-06 cho người đã bỏ phiếu |
| Bị phủ quyết | Đủ số phủ quyết trong thời gian chờ (BR-53) | "Bị phủ quyết bởi 2 thành viên" | N-06 |
| Bị thay thế | Thành viên hoặc luật đổi (BR-16) | "Bị thay thế vì luật quỹ đã đổi" + nút "Tạo lại với nội dung cũ" | N-06 |

## LN-08. Thiểu số rời quỹ trong thời gian chờ

Ví dụ: Chi không đồng ý một khoản chi lớn đã được duyệt.

1. Chi nhận N-03, mở đề xuất (trạng thái `Timelocked`, còn 20 giờ).
2. Nếu quỹ bật phủ quyết, Chi có thể phủ quyết. Chưa đủ người cùng phủ quyết, Chi chọn "Rời quỹ".
3. Hộp xác nhận ([47](../offchain/47-frontend.md) §5): số tiền nhận (`previewExit`), "phần chung không đi theo bạn", "1 đề xuất đang mở sẽ bị thay thế", ngưỡng mới.
4. Chi ký `leave()` → nhận tiền ngay trong giao dịch; `epoch` tăng; khoản chi kia thành `Superseded`.
5. Các thành viên còn lại nhận N-08 và N-06; muốn chi thì tạo lại đề xuất và bỏ phiếu lại theo luật mới (với số tiền đã giảm phần của Chi).

**Bảo đảm:** Chi luôn có ít nhất `minTimelock` giây để làm việc này (INV-33), và không ai chặn được (INV-36).

## LN-09. Thêm, loại thành viên; đổi luật

- **Thêm:** một thành viên đề xuất `AddMember(địa chỉ)` (thường là địa chỉ ví của người được mời vào sau, lấy từ trang "Yêu cầu tham gia" hoặc dán địa chỉ) → bỏ phiếu (số phiếu khoản lớn nếu bật) → thời gian chờ → thực thi. Ngưỡng tự nâng nếu cần (BR-15).
- **Loại:** `RemoveMember(địa chỉ)` → như trên → khi thực thi, người bị loại nhận phần rút trong cùng giao dịch (BR-13).
- **Đổi ngưỡng / chính sách:** `SetThreshold` / `SetPolicy` → như trên.
- Mọi lần thực thi tăng `epoch` → các đề xuất đang mở khác bị thay thế (BR-16). Giao diện cảnh báo điều này ngay khi tạo đề xuất đổi luật.

## LN-10. Khôi phục ví

Ví dụ: Dũng mất tài khoản Google, tạo tài khoản mới với ví mới `0xNEW`.

```mermaid
sequenceDiagram
    autonumber
    actor D as Dũng (ví mới)
    actor M as Thành viên khác
    actor O as Ví cũ của Dũng (nếu ai đó đang giữ)
    participant Q as CommunityFund
    D->>M: gửi địa chỉ ví mới qua kênh ngoài (gặp mặt, gọi điện)
    M->>Q: proposeReplaceMember(0xOLD, 0xNEW)
    Note over Q: required = N − 1 (mọi người trừ Dũng)
    Q-->>O: N-07 tới tài khoản gắn với 0xOLD (nếu còn)
    M->>Q: vote ×(N − 1)
    Q-->>Q: ProposalApproved, executableAt = now + max(timelock, recoveryDelay)
    alt 0xOLD vẫn do Dũng thật giữ và đây là kẻ mạo danh
        O->>Q: veto(id) ⇒ Vetoed
    else 0xOLD thật sự đã mất
        M->>Q: execute(id) sau thời gian chờ
        Q-->>Q: MemberReplaced(0xOLD, 0xNEW): ghế + đơn vị sở hữu chuyển sang 0xNEW
    end
```

**Bảo đảm:** khôi phục chỉ thành công khi **mọi** người khác đồng ý **và** chủ ví cũ không phủ quyết trong suốt thời gian chờ (INV-46). Giao diện yêu cầu xác minh danh tính người xin khôi phục qua kênh ngoài trước khi đồng ý, và nói rõ điều này.

## LN-11. Giải thể và nhận phần

1. Một thành viên đề xuất `Dissolve` với mô tả lý do.
2. Bỏ phiếu (số phiếu khoản lớn nếu bật) → thời gian chờ → thực thi → `FundClosed`; mọi đề xuất khác thành `Superseded`.
3. N-10 tới mọi thành viên. Mỗi người bấm "Nhận phần" → `claim()` → nhận phần giải thể (BR-62).
4. Người cuối cùng nhận hết phần còn lại; quỹ thành "Đã chia hết".

## LN-12. Chứng từ

1. Thành viên chọn tệp trong trang đề xuất. Giao diện tính SHA-256, tải lên ([46](../offchain/46-evidence-files.md) §4); máy chủ xác minh.
2. Thành viên nhập nhãn công khai và ký `attachEvidence(id, digest, label)`.
3. Người khác mở chứng từ → giao diện tải về, băm lại, so với digest trên chuỗi → "Khớp" hoặc cảnh báo đỏ.
4. Danh sách chứng từ ghi rõ thời điểm neo so với các phiếu (BR-72).

## LN-13. Ủng hộ từ người ngoài

1. Người ngoài nhận liên kết "Ủng hộ quỹ" (trang công khai của quỹ là tính năng mở rộng; ở lõi, họ dùng địa chỉ quỹ).
2. Đăng nhập DFund (để có ví) → nhập số tiền → ký lô `approve` + `donate`.
3. Thành viên nhận N-11. Tiền vào phần chung, chỉ chi được bằng đề xuất (BR-21).

## LN-14. Kiểm chứng độc lập

1. Bất kỳ ai mở `/audit/{chainId}/{địa chỉ quỹ}`, không cần đăng nhập.
2. Trang đọc sự kiện từ RPC (có thể dùng RPC tự chọn), dựng lại lịch sử, chạy các kiểm tra ([47](../offchain/47-frontend.md) §8) và hiển thị ✓/✖.
3. Lệnh tương đương: `pnpm verify:fund <địa chỉ> --rpc <url>`.

## LN-15. Thông báo và việc cần làm

1. Sự kiện trên chuỗi được index → worker tạo thông báo theo [45](../offchain/45-notifications.md) §3 → email (nếu bật) với liên kết về trang chính thức.
2. Người dùng mở ứng dụng → hộp "Việc cần làm" (`GET /me/inbox`) liệt kê: đề xuất cần bỏ phiếu, đề xuất đang trong thời gian chờ, đề xuất có thể thực thi, **ví của bạn đang bị đề xuất thay** (ưu tiên cao nhất), phần giải thể chưa nhận.
3. Mỗi mục mở thẳng trang liên quan; mọi thao tác ký đi qua hộp xác nhận đọc từ chuỗi.
