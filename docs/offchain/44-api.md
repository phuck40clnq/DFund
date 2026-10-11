# 44 — Hợp đồng API

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [40 Xác thực](40-auth-wallet-gas.md), [42 Dữ liệu](42-data-model.md), [43 Indexer](43-indexer.md), [45 Thông báo](45-notifications.md), [46 Chứng từ](46-evidence-files.md) |

API này là **dịch vụ ứng dụng**, không phải cổng vào tiền. Không endpoint nào tạo đề xuất, bỏ phiếu, góp tiền, thực thi, rút tiền hay chuyển tiếp giao dịch (§7). Schema của mọi request và response được viết bằng zod trong `packages/shared/schemas` và dùng chung cho backend và web.

## 1. Quy ước chung

### 1.1 Cơ bản

| Mục | Quy ước |
|---|---|
| Đường dẫn gốc | `/api/v1` |
| Định dạng | JSON UTF-8. Thân request tối đa 64 KB (tệp tải lên đi thẳng tới kho tệp, §6) |
| Xác thực | `Authorization: Bearer <token>` ([40](40-auth-wallet-gas.md) §3). Endpoint công khai ghi rõ "công khai" |
| Kiểm tra đầu vào | zod, chế độ `strict` (thừa trường là lỗi) |
| Khóa JSON | `camelCase` |
| Phiên bản | Thay đổi phá vỡ tương thích ⇒ `/api/v2`. Thêm trường tùy chọn trong response không tính là phá vỡ |

### 1.2 Kiểu dữ liệu trong JSON

| Kiểu | Biểu diễn | Ví dụ |
|---|---|---|
| Số tiền, đơn vị sở hữu | chuỗi số thập phân, đơn vị gốc, không dấu, không số mũ | `"1500000"` |
| Địa chỉ | Response: EIP-55. Request: chấp nhận mọi kiểu chữ, backend chuẩn hóa | `"0x5B38Da6a…"` |
| Hash giao dịch, digest | chuỗi hex chữ thường có `0x` | |
| Mã đề xuất | chuỗi số thập phân | `"12"` |
| Thời điểm | ISO-8601 UTC | `"2026-10-09T08:30:00Z"` |
| Thời lượng | số nguyên giây | `86400` |
| ID ứng dụng | UUID chuỗi | |
| Số thường (đếm, bps) | số nguyên JSON | `3` |

### 1.3 Phân trang

- Tham số `limit` (1–100, mặc định 20) và `cursor` (chuỗi mờ do server trả).
- Response: `{ "items": [...], "nextCursor": "…" | null }`. Thứ tự cố định theo mỗi endpoint (ghi ở §5).

### 1.4 Tính lũy đẳng

Các `POST` tạo tài nguyên (`/drafts`, `/drafts/{id}/invites`, `/funds/{address}/evidence/uploads`) chấp nhận header `Idempotency-Key` (UUID). Cùng khóa + cùng người dùng trong 24 giờ ⇒ trả lại đúng response lần đầu. Cùng khóa nhưng thân khác ⇒ `409 IDEMPOTENCY_CONFLICT`.

### 1.5 Giới hạn tần suất

| Nhóm | Giới hạn | Khóa đếm |
|---|---|---|
| Mặc định (có xác thực) | 120 request/phút | người dùng |
| Công khai (`/health`, `/config`, `/invites/{token}`) | 60 request/phút | IP |
| Liên kết ví (`/me/wallet*`) | 10 request/giờ | người dùng |
| Tạo lời mời | 30/giờ | người dùng |
| Tải tệp lên | 30/giờ | người dùng |

Vượt giới hạn ⇒ `429 RATE_LIMITED` với header `Retry-After` (giây).

### 1.6 Thông tin đồng bộ

Mọi response có dữ liệu lấy từ bảng `chain_*` PHẢI có trường `sync` theo [43](43-indexer.md) §7. Giao diện hiển thị cảnh báo khi `stale = true` hoặc `halted = true` (BR-94).

### 1.7 Phân quyền theo tài nguyên

| Tài nguyên | Ai được đọc | Ai được ghi |
|---|---|---|
| Hồ sơ của tôi | chính tôi | chính tôi |
| Bản nháp | người tạo, người tham gia | người tạo (cấu hình, lời mời, gỡ người); người tham gia (tự rời) |
| Quỹ (dữ liệu trong API) | thành viên **đang active** theo mô hình đọc | thành viên đang active (hồ sơ quỹ, chứng từ, bình luận) |
| Chứng từ | thành viên đang active | người tải lên (xóa) |

Quyền thành viên dựa trên mô hình đọc nên có thể trễ bằng độ trễ của indexer (vài giây). Điều này chấp nhận được vì chỉ ảnh hưởng tới việc **xem** dữ liệu off-chain, không ảnh hưởng tới tiền.

## 2. Lỗi

### 2.1 Phong bì

```json
{ "error": { "code": "WALLET_IN_USE", "message": "Ví này đã được liên kết với một tài khoản khác.",
             "details": { }, "requestId": "01J…" } }
```

`message` là tiếng Việt, hiển thị được ngay. `details` chỉ có ở lỗi ghi rõ. `requestId` khớp với log.

### 2.2 Danh mục mã lỗi

| Mã | HTTP | Khi |
|---|---|---|
| `AUTH_REQUIRED` | 401 | Thiếu token |
| `AUTH_INVALID` | 401 | Token sai chữ ký, sai `iss`/`aud`, sai định dạng |
| `AUTH_EXPIRED` | 401 | Token hết hạn |
| `ACCOUNT_DELETED` | 403 | Tài khoản đã xóa |
| `FORBIDDEN` | 403 | Không có quyền với tài nguyên |
| `NOT_MEMBER` | 403 | Không phải thành viên đang active của quỹ |
| `WALLET_REQUIRED` | 403 | Thao tác cần ví đã liên kết |
| `NOT_FOUND` | 404 | Tài nguyên không tồn tại (hoặc người gọi không được biết là nó tồn tại) |
| `VALIDATION_FAILED` | 400 | Đầu vào sai; `details.issues[]` gồm `path`, `message` |
| `IDEMPOTENCY_CONFLICT` | 409 | §1.4 |
| `SIWE_MALFORMED`, `SIWE_DOMAIN_MISMATCH`, `SIWE_CHAIN_MISMATCH`, `SIWE_EXPIRED`, `SIWE_NONCE_INVALID`, `SIWE_ADDRESS_MISMATCH`, `SIWE_SIGNATURE_INVALID` | 400 | [40](40-auth-wallet-gas.md) §4.3 |
| `WALLET_IN_USE` | 409 | Ví đã thuộc người dùng khác |
| `WALLET_ALREADY_LINKED` | 409 | Người dùng đã liên kết ví khác |
| `DRAFT_NOT_EDITABLE` | 409 | Bản nháp đã triển khai hoặc đã bỏ |
| `DRAFT_FULL` | 409 | Đã đủ 20 người |
| `DRAFT_NOT_READY` | 409 | Chưa đủ điều kiện triển khai; `details.reasons[]` |
| `INVITE_INVALID` | 410 | Lời mời hết hạn, bị thu hồi hoặc hết lượt |
| `RULES_INVALID` | 400 | Luật không hợp lệ với số người hoặc với mạng; `details.reasons[]` |
| `EVIDENCE_TOO_LARGE` | 413 | Tệp > 10 MB |
| `EVIDENCE_TYPE_NOT_ALLOWED` | 415 | Kiểu tệp không cho phép |
| `EVIDENCE_QUOTA_EXCEEDED` | 409 | Quá 500 MB mỗi quỹ |
| `EVIDENCE_HASH_MISMATCH` | 422 | Tệp tải lên không khớp SHA-256 đã khai |
| `RATE_LIMITED` | 429 | §1.5 |
| `PAYLOAD_TOO_LARGE` | 413 | Thân request > 64 KB |
| `SERVICE_UNAVAILABLE` | 503 | Phụ thuộc (CSDL, RPC) không sẵn sàng |
| `INTERNAL` | 500 | Lỗi không lường trước (không lộ chi tiết) |

## 3. Hệ thống (công khai)

| Endpoint | Response |
|---|---|
| `GET /health` | `{ status: "ok" \| "degraded", db: "ok" \| "down", rpc: "ok" \| "down", indexer: { lagSeconds, halted } }`. Không chứa bí mật hay phiên bản phụ thuộc |
| `GET /config` | `{ env, chainId, explorerUrl, privyAppId, factories: [{ version, address, status }], assets: [{ address, symbol, decimals }], networkParams: { minVotingPeriod, minExecutionWindow, minTimelock, recoveryDelay, maxBalance }, policyPresets: {...}, limits: { maxMembers, maxTransfers, maxDescriptionBytes } }`. Lấy từ manifest; web dùng để không chép cứng cấu hình |

## 4. Người dùng

| Endpoint | Body | Response | Lỗi chính |
|---|---|---|---|
| `GET /me` | | `{ id, displayName, avatarUrl, email, walletAddress, onboardingCompleted }` | |
| `PATCH /me` | `{ displayName?: string(1..50), avatarKey?: string \| null }` | như `GET /me` | `VALIDATION_FAILED` |
| `POST /me/avatar/upload-url` | `{ mimeType: "image/png" \| "image/jpeg" \| "image/webp", sizeBytes: 1..2097152 }` | `{ uploadUrl, avatarKey, expiresAt }` | |
| `POST /me/wallet/challenge` | `{ address }` | `{ message, expiresAt }` | `WALLET_ALREADY_LINKED` |
| `POST /me/wallet` | `{ message, signature }` | `{ walletAddress }` | `SIWE_*`, `WALLET_IN_USE`, `WALLET_ALREADY_LINKED` |
| `DELETE /me` | | `202` | |
| `GET /me/inbox` | | `{ items: InboxItem[], sync }` (§4.1) | |
| `GET /me/notifications` | `?cursor&limit&unreadOnly` | `{ items: Notification[], nextCursor }`, mới nhất trước | |
| `POST /me/notifications/read` | `{ ids: uuid[] } \| { all: true }` | `204` | |
| `GET /me/notification-preferences` | | `{ items: [{ kind, channel, enabled }] }` (đã gộp mặc định) | |
| `PUT /me/notification-preferences` | `{ items: [{ kind, channel, enabled }] }` | như GET | `VALIDATION_FAILED` (không tắt được thông báo bắt buộc, [45](45-notifications.md) §3) |

### 4.1 `InboxItem` (việc cần làm, tính từ mô hình đọc)

| `type` | Khi | Trường kèm |
|---|---|---|
| `VOTE_NEEDED` | Đề xuất `Active` mà tôi chưa bỏ phiếu | `fund`, `proposalId`, `votingDeadline` |
| `IN_TIMELOCK` | Đề xuất `Timelocked`: tôi có thể rời quỹ, phủ quyết (nếu bật) | `fund`, `proposalId`, `executableAt`, `canVeto` |
| `EXECUTABLE` | Đề xuất `Executable` mà tôi là người đề xuất, người nhận hoặc đã đồng ý | `fund`, `proposalId`, `executionDeadline` |
| `REPLACEMENT_TARGETS_ME` | Có đề xuất `ReplaceMember` nhắm vào ví của tôi, chưa kết thúc | `fund`, `proposalId`, `executableAt` (ưu tiên cao nhất) |
| `CLAIM_AVAILABLE` | Quỹ đã giải thể, tôi chưa nhận phần | `fund` |
| `DRAFT_READY` | Bản nháp tôi tạo đủ điều kiện triển khai | `draftId` |

## 5. Bản nháp và lời mời

### 5.1 Kiểu `Rules`

```ts
{ threshold: int(1..20), largeSpendBps: int(0..10000), largeApprovalBps: int(0..10000),
  timelockSeconds: int, vetoBps: int(0..10000), votingPeriodSeconds: int, executionWindowSeconds: int }
```

Kiểm tra theo [30](../onchain/30-contract-spec.md) §3.1 và tham số mạng từ manifest; sai ⇒ `RULES_INVALID` với lý do cụ thể. Riêng điều kiện "ngưỡng là đa số" phụ thuộc số người cuối cùng nên chỉ kiểm tra ở `GET /drafts/{id}/deployment`.

### 5.2 Endpoint

| Endpoint | Quyền | Body / tham số | Response | Lỗi chính |
|---|---|---|---|---|
| `POST /drafts` | có ví | `{ name: string(1..64 byte), description?: string(..2000), purpose?, assetAddress, rules: Rules }` | `Draft` | `WALLET_REQUIRED`, `RULES_INVALID` |
| `GET /drafts` | | `?cursor&limit` | bản nháp tôi tạo hoặc tham gia, mới nhất trước; mỗi mục có `deployedFund: { chainId, address } \| null` | |
| `GET /drafts/{id}` | người tạo, người tham gia | | `Draft` + `participants: [{ userId, displayName, avatarUrl, walletAddress, role, joinedAt }]` | `NOT_FOUND` |
| `PATCH /drafts/{id}` | người tạo | trường của `POST /drafts` (tùy chọn) | `Draft` | `DRAFT_NOT_EDITABLE` |
| `DELETE /drafts/{id}` | người tạo | | `204` (`status = abandoned`) | `DRAFT_NOT_EDITABLE` |
| `DELETE /drafts/{id}/participants/{userId}` | người tạo (gỡ người khác) hoặc chính người đó (tự rời) | | `204` | `DRAFT_NOT_EDITABLE`, `FORBIDDEN` |
| `GET /drafts/{id}/deployment` | người tạo | | §5.3 | `DRAFT_NOT_READY`, `DRAFT_NOT_EDITABLE` |
| `POST /drafts/{id}/invites` | người tạo | `{ maxUses?: 1..19 = 19, expiresInSeconds?: 3600..2592000 = 604800 }` | `{ inviteId, token, url, expiresAt }`. **Mã mời chỉ xuất hiện duy nhất ở response này** | `DRAFT_NOT_EDITABLE` |
| `GET /drafts/{id}/invites` | người tạo | | `[{ id, maxUses, useCount, expiresAt, revokedAt, createdAt }]` (không có mã) | |
| `DELETE /drafts/{id}/invites/{inviteId}` | người tạo | | `204` | |
| `GET /invites/{token}` | **công khai** | | `{ draftName, inviterDisplayName, participantCount, expiresAt, status: "valid" \| "invalid" }` | `NOT_FOUND` |
| `POST /invites/{token}/accept` | có ví | | `{ draftId }`. Đã tham gia rồi thì trả lại `200` như lần đầu | `INVITE_INVALID`, `DRAFT_FULL`, `DRAFT_NOT_EDITABLE`, `WALLET_REQUIRED` |

Mã mời: 128 bit ngẫu nhiên, base32 (26 ký tự). Máy chủ lưu `SHA-256(token)`. Nhận lời mời trong một giao dịch CSDL: khóa dòng bản nháp, kiểm tra số người < 20, tăng `use_count` có điều kiện `use_count < max_uses`.

### 5.3 `GET /drafts/{id}/deployment`

Điều kiện (sai ⇒ `DRAFT_NOT_READY` kèm từng lý do): bản nháp `editing`, chưa liên kết quỹ; 2–20 người tham gia, ai cũng có ví; ví không trùng; `validThreshold(threshold, N)`; luật hợp lệ với mạng; factory `active` tồn tại; tài sản được factory hỗ trợ.

```json
{
  "chainId": 84532,
  "factoryAddress": "0x…",
  "params": {
    "name": "Quỹ Đà Nẵng 2026",
    "externalRef": "0x00000000000000000000000000000000<uuid-hex-32>",
    "asset": "0x…",
    "members": ["0xCreator…", "0x…"],
    "threshold": 3,
    "votingPeriod": 259200,
    "executionWindow": 604800,
    "policy": { "largeSpendBps": 3000, "largeApprovalBps": 6667, "timelock": 86400, "vetoBps": 3334 }
  },
  "participants": [{ "walletAddress": "0x…", "displayName": "An", "role": "creator" }],
  "paramsHash": "0x…"
}
```

- `members` theo thứ tự: người tạo trước, sau đó theo `joined_at`.
- `paramsHash = keccak256(abi.encode(FundParams))`. Giao diện tự mã hóa lại `params` thành calldata, tính lại hash và so với giá trị này trước khi hiển thị màn hình xác nhận.
- Không có endpoint nào nhận "tôi đã triển khai". Bản nháp thành "đã triển khai" khi indexer thấy `FundCreated` khớp (INV-30).

## 6. Quỹ (mô hình đọc), chứng từ

| Endpoint | Quyền | Response (đều có `sync`) | Ghi chú |
|---|---|---|---|
| `GET /funds` | | `[{ chainId, address, name, asset: { address, symbol, decimals }, memberCount, threshold, closed, acceptedInvite, pendingActionCount }]` | Theo `v_user_funds` (INV-49); quỹ có `acceptedInvite = false` được giao diện tách riêng |
| `GET /funds/{address}` | thành viên | `{ address, name, factoryVersion, asset, votingPeriod, executionWindow, threshold, policy, epoch, closed, memberCount, totals: { contributed, donated, paidOut, exitPaid }, totalShares, profile: { description, coverUrl, purpose }, members: [{ address, displayName, avatarUrl, isActive, shares, contributed }] }` | **Không** có số dư hay vốn thành viên: giao diện đọc từ chuỗi |
| `PATCH /funds/{address}/profile` | thành viên | `{ description?, coverKey?, purpose? }` | Ghi `fund_profile_edits` (BR-87) |
| `GET /funds/{address}/proposals` | thành viên | `?status&kind&cursor&limit` → `{ items: ProposalSummary[], nextCursor }`, `id` giảm dần | `status` tính lúc đọc |
| `GET /funds/{address}/proposals/{id}` | thành viên | `ProposalDetail` (§6.1) | |
| `GET /funds/{address}/activity` | thành viên | `{ items: ActivityItem[], nextCursor }`, mới nhất trước | Mỗi mục có `txHash`, `blockTime`, `explorerUrl` |
| `GET /funds/{address}/report` | thành viên | `?from&to` → tổng góp, ủng hộ, chi, rút theo tháng; góp theo thành viên; chi theo người nhận | Từ `chain_ledger` |
| `GET /funds/{address}/report.csv` | thành viên | `text/csv; charset=utf-8` | Cột: thời điểm, loại, địa chỉ, tên, số tiền (đơn vị gốc), số tiền (hiển thị), mã đề xuất, tx hash |
| `POST /funds/{address}/evidence/uploads` | thành viên | `{ sha256, sizeBytes, mimeType, originalName }` → `{ uploadId, uploadUrl, expiresAt }` hoặc `{ alreadyExists: true }` | [46](46-evidence-files.md) §4 |
| `POST /funds/{address}/evidence/uploads/{uploadId}/complete` | người tải lên | `{ sha256, status: "verified" }` | `EVIDENCE_HASH_MISMATCH` |
| `GET /funds/{address}/evidence/{sha256}` | thành viên | `{ downloadUrl, mimeType, sizeBytes, originalName, uploadedBy, uploadedAt }` | URL hết hạn sau 5 phút |
| `DELETE /funds/{address}/evidence/{sha256}` | người tải lên | `204` | Mã băm on-chain vẫn còn |

### 6.1 `ProposalDetail`

```json
{
  "id": "12", "kind": "Spend", "status": "Timelocked",
  "proposer": { "address": "0x…", "displayName": "An" },
  "description": "Hoàn tiền khách sạn cho Bình", "descriptionHash": "0x…",
  "epoch": 3, "required": 3, "approvals": 3, "rejections": 1, "vetoes": 0, "vetoesRequired": 2,
  "createdAt": "…", "votingDeadline": "…", "approvedAt": "…", "executableAt": "…", "executionDeadline": "…",
  "transfers": [{ "recipient": { "address": "0x…", "displayName": "Bình", "isMember": true }, "amount": "2000000000" }],
  "totalAmount": "2000000000",
  "votes": [{ "voter": { "address": "0x…", "displayName": "Bình" }, "support": true, "at": "…", "txHash": "0x…" }],
  "vetoes": [],
  "evidence": [{ "digest": "0x…", "label": "Hóa đơn khách sạn", "by": { "address": "0x…" }, "at": "…",
                 "attachedAfter": "approval", "fileAvailable": true }],
  "execution": null,
  "sync": { }
}
```

`attachedAfter` ∈ `creation` | `firstVote` | `approval` | `execution`: mốc gần nhất đã xảy ra trước khi chứng từ được neo (BR-72).

## 7. Endpoint không tồn tại (có chủ đích)

Không bao giờ thêm các endpoint sau, dưới bất kỳ tên nào:

- Tạo đề xuất, bỏ phiếu, phủ quyết, hủy, thực thi, góp, ủng hộ, rời quỹ, nhận phần.
- "Gửi hộ" một giao dịch hay một chữ ký (relayer).
- "Báo đã triển khai quỹ", "báo đã góp tiền" hay bất kỳ endpoint nào cho phép client khai báo một sự thật của chuỗi.
- Ký thông điệp hay giao dịch thay người dùng.

Kiểm tra CI: tìm trong `apps/backend` mọi lời gọi `writeContract`, `sendTransaction`, `sendRawTransaction`, `signTransaction`. Kết quả hợp lệ duy nhất là faucet testnet (nếu bật, K-11) chỉ gửi ETH.

## 8. Endpoint nội bộ

| Endpoint | Điều kiện | Ghi chú |
|---|---|---|
| `POST /internal/sponsorship/check` | Chỉ tồn tại nếu Q-01 chọn phương án B. Xác thực bằng bí mật chia sẻ với paymaster; không bao giờ gọi từ trình duyệt | Trả `{ sponsor: boolean, reason }` theo [40](40-auth-wallet-gas.md) §6.1 |

## 9. Mở rộng (đã thiết kế chỗ, chưa thuộc lõi)

| Endpoint | Mục đích |
|---|---|
| `GET/POST /funds/{address}/proposals/{id}/comments`, `DELETE …/comments/{commentId}` | Thảo luận dưới đề xuất (F-J05) |
| `GET/POST /funds/{address}/contribution-requests`, `POST …/{id}/close` | Kêu gọi góp (F-D04) |
| `GET/POST/DELETE /me/address-book` | Sổ địa chỉ (F-L07) |
| `POST /me/push-subscriptions` | Web push (F-J04) |
