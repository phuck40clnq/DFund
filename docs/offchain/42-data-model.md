# 42 — Mô hình dữ liệu

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-002](../adr/ADR-002-onchain-offchain-boundary.md), [ADR-007](../adr/ADR-007-read-model-and-indexing.md), [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [21](../architecture/21-trust-and-boundaries.md) §3, [41 Backend](41-backend.md), [43 Indexer](43-indexer.md), [44 API](44-api.md) |

Tài liệu này là **nguồn duy nhất** cho lược đồ PostgreSQL. Migration PHẢI sinh ra đúng lược đồ ở đây. Kiểu dữ liệu ghi theo PostgreSQL ≥ 16.

## 1. Nguyên tắc

| # | Nguyên tắc |
|---|---|
| D-01 | Mỗi bảng thuộc **đúng một** loại: `APP` (sự thật off-chain do DFund có thẩm quyền) hoặc `DERIVED` (bản sao phái sinh từ chuỗi) |
| D-02 | Bảng `DERIVED` có tiền tố `chain_` (cùng `indexer_cursor`), **chỉ** indexer được ghi (INV-24). Ràng buộc bằng quyền CSDL (§6), không chỉ bằng quy ước |
| D-03 | Bảng `APP` KHÔNG ĐƯỢC lưu sự thật của chuỗi (thành viên, số dư, trạng thái, phiếu, "đã triển khai"). Bảng `APP` ĐƯỢC lưu **định danh** chuỗi (địa chỉ quỹ, `proposal_id`, `tx_hash`) như một con trỏ tham chiếu |
| D-04 | Liên kết APP ↔ DERIVED được tính bằng phép nối hoặc view (§5), không bằng cột sao chép |
| D-05 | Bảng `DERIVED` dựng lại được: xóa toàn bộ rồi index lại từ block triển khai của factory cho ra trạng thái tương đương (trừ cột thời điểm ghi) |
| D-06 | Số tiền: `NUMERIC(78,0)` với `CHECK (x >= 0)`. Đơn vị sở hữu cũng vậy (INV-27) |
| D-07 | Địa chỉ: `text` chữ thường, `CHECK (x ~ '^0x[0-9a-f]{40}$')`. Hash giao dịch, hash block, digest: `text` chữ thường, `CHECK (x ~ '^0x[0-9a-f]{64}$')` |
| D-08 | Thời gian: `timestamptz` UTC. Mốc thời gian on-chain (giây) lưu cả `bigint` gốc khi cần so sánh chính xác với chuỗi |
| D-09 | Mọi bảng có khóa chính. Mọi khóa ngoại có index. Migration chỉ tiến |
| D-10 | Dữ liệu cá nhân chỉ nằm ở các cột ghi trong §7 |

Ký hiệu dưới đây: `addr` = `text CHECK (~ '^0x[0-9a-f]{40}$')`, `hash32` = `text CHECK (~ '^0x[0-9a-f]{64}$')`, `amount` = `NUMERIC(78,0) CHECK (>= 0)`.

## 2. Bảng APP

### 2.1 Module `users`

**`users`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK, mặc định `gen_random_uuid()` |
| `privy_did` | `text` | NOT NULL, UNIQUE |
| `email` | `text` | NULL; `CHECK (email = lower(email))`; chỉ từ nguồn Privy đã xác minh |
| `email_verified_at` | `timestamptz` | NULL; NOT NULL khi `email` NOT NULL |
| `display_name` | `text` | NOT NULL, `CHECK (char_length(display_name) BETWEEN 1 AND 50)` |
| `avatar_key` | `text` | NULL; khóa đối tượng trong kho tệp |
| `wallet_address` | `addr` | NULL, UNIQUE |
| `wallet_linked_at` | `timestamptz` | `CHECK ((wallet_address IS NULL) = (wallet_linked_at IS NULL))` |
| `onboarding_completed` | `boolean` | NOT NULL, mặc định `false` |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL |
| `deleted_at` | `timestamptz` | NULL |

**`auth_nonces`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `nonce` | `text` | PK, `CHECK (nonce ~ '^[a-z2-7]{26}$')` |
| `user_id` | `uuid` | NOT NULL, FK `users`, index |
| `purpose` | `text` | NOT NULL, `CHECK (purpose IN ('wallet_link'))` |
| `address` | `addr` | NOT NULL |
| `created_at`, `expires_at` | `timestamptz` | NOT NULL, `CHECK (expires_at > created_at)` |
| `consumed_at` | `timestamptz` | NULL |

### 2.2 Module `funds` (bản nháp, lời mời, hồ sơ quỹ)

**`drafts`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK |
| `external_ref` | `hash32` | `GENERATED ALWAYS AS ('0x' || lpad(replace(id::text, '-', ''), 64, '0')) STORED`, UNIQUE. Giá trị `externalRef` truyền vào `createFund` |
| `creator_user_id` | `uuid` | NOT NULL, FK `users`, index |
| `chain_id` | `integer` | NOT NULL |
| `factory_version` | `smallint` | NOT NULL |
| `name` | `text` | NOT NULL, `CHECK (octet_length(name) BETWEEN 1 AND 64)` |
| `description` | `text` | NOT NULL mặc định `''`, `CHECK (char_length(description) <= 2000)` |
| `purpose` | `text` | NULL, `CHECK (purpose IN ('trip','class','club','family','charity','household','other'))` |
| `cover_key` | `text` | NULL |
| `asset_address` | `addr` | NOT NULL |
| `threshold` | `integer` | NOT NULL, `CHECK (threshold BETWEEN 1 AND 20)` |
| `large_spend_bps` | `integer` | NOT NULL, `CHECK (large_spend_bps BETWEEN 0 AND 10000)` |
| `large_approval_bps` | `integer` | NOT NULL, `CHECK ((large_spend_bps = 0 AND large_approval_bps = 0) OR (large_spend_bps > 0 AND large_approval_bps BETWEEN 5001 AND 10000))` |
| `timelock_seconds` | `integer` | NOT NULL, `CHECK (timelock_seconds BETWEEN 60 AND 1209600)` |
| `veto_bps` | `integer` | NOT NULL, `CHECK (veto_bps BETWEEN 0 AND 10000)` |
| `voting_period_seconds` | `integer` | NOT NULL, `CHECK (voting_period_seconds BETWEEN 60 AND 2592000)` |
| `execution_window_seconds` | `integer` | NOT NULL, `CHECK (execution_window_seconds BETWEEN 60 AND 2592000)` |
| `status` | `text` | NOT NULL mặc định `'editing'`, `CHECK (status IN ('editing','abandoned'))` |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL |

"Đã triển khai" **không** phải một giá trị của `status`: nó được suy ra từ view `v_draft_fund_links` (§5.1). Ràng buộc so với mạng (`timelock_seconds ≥ minTimelock`…) được kiểm tra ở tầng service vì phụ thuộc manifest.

**`draft_participants`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `draft_id` | `uuid` | FK `drafts` ON DELETE CASCADE |
| `user_id` | `uuid` | FK `users` |
| `role` | `text` | NOT NULL, `CHECK (role IN ('creator','member'))` |
| `joined_at` | `timestamptz` | NOT NULL |
| | | PK `(draft_id, user_id)`; UNIQUE partial `(draft_id) WHERE role = 'creator'` |

Giới hạn 20 người mỗi bản nháp được kiểm tra trong giao dịch nhận lời mời (khóa dòng `drafts` bằng `SELECT … FOR UPDATE`).

**`invites`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK |
| `draft_id` | `uuid` | NOT NULL, FK `drafts` ON DELETE CASCADE, index |
| `token_hash` | `bytea` | NOT NULL, UNIQUE, `CHECK (octet_length(token_hash) = 32)` (SHA-256 của mã mời) |
| `created_by` | `uuid` | NOT NULL, FK `users` |
| `max_uses` | `integer` | NOT NULL, `CHECK (max_uses BETWEEN 1 AND 19)` |
| `use_count` | `integer` | NOT NULL mặc định 0, `CHECK (use_count BETWEEN 0 AND max_uses)` |
| `expires_at` | `timestamptz` | NOT NULL |
| `revoked_at` | `timestamptz` | NULL |
| `created_at` | `timestamptz` | NOT NULL |

**`fund_profile_edits`** (lịch sử sửa hồ sơ quỹ sau khi triển khai, BR-87)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `bigint` | PK identity |
| `draft_id` | `uuid` | NOT NULL, FK `drafts`, index |
| `editor_user_id` | `uuid` | NOT NULL, FK `users` |
| `field` | `text` | NOT NULL, `CHECK (field IN ('description','cover_key','purpose'))` |
| `old_value`, `new_value` | `text` | NULL |
| `created_at` | `timestamptz` | NOT NULL |

### 2.3 Module `evidence`

**`evidence_files`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK |
| `chain_id` | `integer` | NOT NULL |
| `fund_address` | `addr` | NOT NULL (con trỏ tham chiếu) |
| `sha256` | `hash32` | NOT NULL |
| `size_bytes` | `integer` | NOT NULL, `CHECK (size_bytes BETWEEN 1 AND 10485760)` |
| `mime_type` | `text` | NOT NULL, `CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp'))` |
| `original_name` | `text` | NOT NULL, `CHECK (char_length(original_name) BETWEEN 1 AND 255)` |
| `storage_key` | `text` | NOT NULL, UNIQUE |
| `uploader_user_id` | `uuid` | NOT NULL, FK `users` |
| `status` | `text` | NOT NULL, `CHECK (status IN ('pending','verified','rejected','deleted'))` |
| `created_at` | `timestamptz` | NOT NULL |
| `verified_at`, `deleted_at` | `timestamptz` | NULL |
| | | UNIQUE `(chain_id, fund_address, sha256)` |

### 2.4 Module `notifications`

**`notifications`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | NOT NULL, FK `users`, index `(user_id, created_at DESC)` |
| `kind` | `text` | NOT NULL, mã `N-NN` ([45](45-notifications.md) §3) |
| `chain_id` | `integer` | NULL |
| `fund_address` | `addr` | NULL |
| `proposal_id` | `bigint` | NULL |
| `source_event_id` | `bigint` | NULL; tham chiếu `chain_events.id` (không FK, vì bảng DERIVED có thể dựng lại) |
| `payload` | `jsonb` | NOT NULL; dữ liệu để hiển thị, không chứa email |
| `dedup_key` | `text` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL |
| `read_at` | `timestamptz` | NULL |
| | | UNIQUE `(user_id, dedup_key)` (INV-51) |

**`notification_preferences`**: `user_id` FK, `kind text`, `channel text CHECK (channel IN ('in_app','email','push'))`, `enabled boolean NOT NULL`; PK `(user_id, kind, channel)`. Không có dòng nghĩa là dùng mặc định của [45](45-notifications.md) §3.

**`email_deliveries`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | PK |
| `notification_id` | `uuid` | NOT NULL, FK `notifications`, UNIQUE |
| `status` | `text` | NOT NULL, `CHECK (status IN ('queued','sent','failed','suppressed'))` |
| `provider_message_id` | `text` | NULL |
| `attempts` | `integer` | NOT NULL mặc định 0 |
| `last_error` | `text` | NULL; không chứa địa chỉ email |
| `created_at`, `sent_at` | `timestamptz` | |

Địa chỉ email **không** được chép vào bảng này; worker đọc `users.email` lúc gửi.

**`notifier_cursor`**: `consumer text PK`, `chain_id integer NOT NULL`, `last_event_id bigint NOT NULL`, `updated_at timestamptz`. Là con trỏ của worker trên `chain_events` (bảng APP vì worker sở hữu nó).

### 2.5 Module `social` (mở rộng)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `comments` | `id`, `chain_id`, `fund_address`, `proposal_id`, `author_user_id`, `body text CHECK (char_length BETWEEN 1 AND 2000)`, `created_at`, `edited_at`, `deleted_at` | Chỉ thành viên hiện tại đọc/viết |
| `contribution_requests` | `id`, `chain_id`, `fund_address`, `created_by`, `amount_per_member amount`, `due_at`, `note`, `created_at`, `closed_at` | "Mỗi người góp X trước ngày Y"; ai đã góp được tính từ `chain_ledger` |
| `address_book` | `id`, `owner_user_id`, `label text (1..50)`, `address addr`, UNIQUE `(owner_user_id, address)` | Sổ địa chỉ cá nhân |

### 2.6 Hàng đợi job

`pg-boss` tự tạo bảng trong schema riêng `pgboss`. Không module nào truy cập trực tiếp schema này ngoài thư viện.

### 2.7 Quản trị và faucet

**`admin_audit_log`** (module `users`; mọi lệnh quản trị off-chain, [71](../operations/71-operations-and-monitoring.md) §7)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `bigint` | PK identity |
| `action` | `text` | NOT NULL, `CHECK (action IN ('unlink_wallet','delete_user','restore_user'))` |
| `target_user_id` | `uuid` | NOT NULL, FK `users` |
| `performed_by`, `approved_by` | `text` | NOT NULL; hai người khác nhau, `CHECK (performed_by <> approved_by)` |
| `reason` | `text` | NOT NULL, `CHECK (char_length(reason) BETWEEN 10 AND 500)` |
| `before`, `after` | `jsonb` | NOT NULL; không chứa email |
| `created_at` | `timestamptz` | NOT NULL |

Bảng chỉ được thêm dòng (không UPDATE/DELETE), bảo đảm bằng quyền CSDL.

**`faucet_grants`** (module `faucet`; chỉ tồn tại khi bật phương án dự phòng trên testnet, [40](40-auth-wallet-gas.md) §6.3): `id`, `user_id` FK, `address addr`, `amount_wei amount`, `tx_hash hash32`, `created_at`; index `(user_id, created_at)`.

## 3. Bảng DERIVED (module `indexer`)

**`indexer_cursor`**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `chain_id` | `integer` | PK |
| `last_block` | `bigint` | NOT NULL |
| `last_block_hash` | `hash32` | NOT NULL |
| `status` | `text` | NOT NULL, `CHECK (status IN ('running','halted'))` |
| `halted_reason` | `text` | NULL; NOT NULL khi `status = 'halted'` |
| `updated_at` | `timestamptz` | NOT NULL |

**`chain_blocks`** (để phát hiện reorg; giữ tối thiểu `REWIND_DEPTH` block gần nhất): `chain_id`, `number bigint`, `hash hash32`, `parent_hash hash32`, `timestamp bigint`; PK `(chain_id, number)`.

**`chain_events`** (sổ cái sự kiện đã giải mã, nguồn của dòng hoạt động và của worker)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `bigint` | PK identity (thứ tự áp dụng) |
| `chain_id` | `integer` | NOT NULL |
| `block_number` | `bigint` | NOT NULL |
| `block_hash` | `hash32` | NOT NULL |
| `block_time` | `bigint` | NOT NULL (giây) |
| `tx_hash` | `hash32` | NOT NULL |
| `log_index` | `integer` | NOT NULL |
| `emitter` | `addr` | NOT NULL |
| `fund_address` | `addr` | NULL với `FundCreated` là địa chỉ quỹ mới; với sự kiện quỹ là `emitter` |
| `event_name` | `text` | NOT NULL |
| `args` | `jsonb` | NOT NULL; số nguyên lưu dạng chuỗi thập phân |
| | | UNIQUE `(chain_id, tx_hash, log_index)` (INV-25); index `(chain_id, fund_address, block_number, log_index)` |

**`chain_funds`**

| Cột | Kiểu | Nguồn |
|---|---|---|
| `chain_id`, `address` | `integer`, `addr` | PK |
| `factory_address`, `factory_version` | `addr`, `smallint` | `FundCreated` |
| `creator`, `external_ref`, `asset`, `name` | | `FundCreated` |
| `voting_period`, `execution_window` | `integer` | `FundCreated` |
| `threshold` | `integer` | `FundCreated`, `ThresholdChanged` |
| `large_spend_bps`, `large_approval_bps`, `timelock`, `veto_bps` | `integer` | `FundCreated`, `PolicyChanged` |
| `epoch` | `integer` | `EpochAdvanced` |
| `member_count` | `integer` | `MemberAdded`, `MemberExited` |
| `closed`, `closed_at_block` | `boolean`, `bigint` | `FundClosed` |
| `total_shares` | `amount` | `Contributed`, `MemberExited`, `SharesReset` |
| `total_contributed`, `total_donated`, `total_paid_out`, `total_exit_paid` | `amount` | sự kiện tiền |
| `created_block`, `created_log_index`, `created_tx`, `created_time` | | `FundCreated` |
| `last_event_block` | `bigint` | |

Số dư `B` và vốn thành viên `MC` **không** có trong mô hình đọc (MC phụ thuộc số dư lúc chi, gồm cả tiền gửi thẳng). Giao diện đọc chúng từ chuỗi.

**`chain_fund_members`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `chain_id`, `fund_address`, `member` | | PK |
| `is_active` | `boolean` | |
| `shares` | `amount` | |
| `contributed` | `amount` | lịch sử góp của địa chỉ này |
| `joined_block` | `bigint` | lần vào gần nhất |
| `exited_block`, `exit_reason`, `exit_payout` | | lần ra gần nhất; `exit_reason IN ('left','removed','claimed','replaced')` |

**`chain_proposals`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `chain_id`, `fund_address`, `proposal_id` | `integer`, `addr`, `bigint` | PK |
| `kind` | `smallint` | `CHECK (kind BETWEEN 0 AND 6)` |
| `proposer`, `epoch`, `required` | | `ProposalCreated` |
| `voting_deadline` | `bigint` | giây |
| `description_hash`, `description` | `hash32`, `text` | |
| `payload` | `jsonb` | đã giải mã theo loại |
| `total_amount` | `amount` | `Spend`, ngược lại 0 |
| `account`, `new_account` | `addr` | NULL nếu không dùng |
| `new_threshold` | `integer` | NULL nếu không dùng |
| `new_policy` | `jsonb` | NULL nếu không dùng |
| `approvals`, `rejections`, `vetoes` | `integer` | từ `VoteCast`, `VetoCast` |
| `approved_time`, `executable_at`, `execution_deadline` | `bigint` | `ProposalApproved` |
| `rejected`, `executed`, `cancelled`, `vetoed` | `boolean` | sự kiện tương ứng |
| `executed_tx`, `executor`, `executed_time` | | `ProposalExecuted` |
| `created_block`, `created_tx`, `created_time` | | |

**`chain_proposal_transfers`**: `chain_id`, `fund_address`, `proposal_id`, `idx smallint (0..9)`, `recipient addr`, `amount amount`; PK `(chain_id, fund_address, proposal_id, idx)`.

**`chain_votes`**: `chain_id`, `fund_address`, `proposal_id`, `voter addr`, `support boolean`, `block_number`, `tx_hash`, `log_index`, `block_time`; PK `(chain_id, fund_address, proposal_id, voter)`.

**`chain_vetoes`**: như `chain_votes`, thay `support` bằng `owner_veto boolean`.

**`chain_evidence`**: `chain_id`, `fund_address`, `proposal_id`, `member addr`, `digest hash32`, `label text`, `block_number`, `tx_hash`, `log_index`, `block_time`; UNIQUE `(chain_id, tx_hash, log_index)`; index `(chain_id, fund_address, proposal_id)`.

**`chain_ledger`** (dòng tiền để báo cáo và xuất CSV)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `chain_id`, `fund_address` | | |
| `entry_type` | `text` | `CHECK (entry_type IN ('contribution','donation','payout','exit'))` |
| `account` | `addr` | người góp, người ủng hộ, người nhận, người rút |
| `amount` | `amount` | |
| `shares_delta` | `numeric(78,0)` | dương khi góp, âm khi rút; NULL nếu không áp dụng |
| `proposal_id` | `bigint` | với `payout` |
| `block_number`, `block_time`, `tx_hash`, `log_index` | | UNIQUE `(chain_id, tx_hash, log_index)` |

## 4. Trạng thái đề xuất trong mô hình đọc

Trạng thái phụ thuộc thời gian **không lưu**. Nó được tính lúc đọc bằng hàm SQL `dfund_proposal_status(p chain_proposals, fund_epoch integer, member_count integer, now_s bigint) RETURNS smallint`, cài đặt đúng thuật toán [31](../onchain/31-state-machines.md) §2.3. Hàm TypeScript tương ứng nằm ở `packages/shared` cho giao diện. Cả hai được kiểm thử vi sai với `state(id)` của contract (INV-52). `now_s` là thời gian máy chủ UTC tính bằng giây.

## 5. View liên kết

### 5.1 `v_draft_fund_links` (INV-30)

```sql
SELECT DISTINCT ON (d.id)
       d.id AS draft_id, f.chain_id, f.address AS fund_address
FROM drafts d
JOIN users u            ON u.id = d.creator_user_id
JOIN chain_funds f      ON f.external_ref = d.external_ref
                       AND f.creator      = u.wallet_address
                       AND f.chain_id     = d.chain_id
ORDER BY d.id, f.created_block, f.created_log_index;   -- quỹ đầu tiên khớp thắng
```

### 5.2 `v_user_funds` (INV-49)

Mỗi dòng `(user_id, chain_id, fund_address, accepted_invite boolean)`: người dùng có `wallet_address` là thành viên `is_active` của quỹ; `accepted_invite` đúng khi người dùng có trong `draft_participants` của bản nháp liên kết với quỹ đó.

## 6. Vai trò CSDL

| Vai trò | APP | DERIVED | Ghi chú |
|---|---|---|---|
| `dfund_api` | đọc/ghi các bảng của module `users`, `funds`, `evidence`, `social`; đọc/ghi `notifications.read_at`, `notification_preferences` | **chỉ đọc** | |
| `dfund_indexer` | **không** truy cập | đọc/ghi | Bảo đảm INV-24 ở mức CSDL |
| `dfund_worker` | đọc `users`; đọc/ghi `notifications`, `email_deliveries`, `notifier_cursor`, `auth_nonces` (dọn dẹp), `pgboss` | chỉ đọc | |
| `dfund_migrator` | sở hữu lược đồ | sở hữu lược đồ | Chỉ dùng khi chạy migration |

## 7. Dữ liệu cá nhân và thời gian lưu

| Dữ liệu | Nơi | Ai thấy | Lưu bao lâu |
|---|---|---|---|
| Email | `users.email` | Chỉ chính người đó | Tới khi xóa tài khoản |
| Tên hiển thị, ảnh đại diện | `users`, kho tệp | Người cùng quỹ hoặc cùng bản nháp | Tới khi xóa tài khoản |
| Địa chỉ ví | `users.wallet_address` | Người cùng quỹ (vốn đã công khai trên chuỗi) | Giữ cả sau khi xóa tài khoản, vì nó đã nằm vĩnh viễn trên chuỗi |
| Tệp chứng từ | kho tệp | Thành viên hiện tại của quỹ | Tới khi người tải lên xóa, hoặc theo yêu cầu pháp lý |
| Bình luận | `comments` | Thành viên hiện tại | Tới khi tác giả xóa |
| Nonce đăng nhập | `auth_nonces` | — | Xóa 1 ngày sau khi hết hạn |
| Lời mời | `invites` | Người tạo bản nháp | Xóa 90 ngày sau khi hết hạn hoặc bị thu hồi |
| Thông báo | `notifications` | Chính người nhận | 180 ngày |

**Xóa tài khoản:** đặt `deleted_at`; đổi `display_name` thành "Người dùng đã xóa"; xóa `email`, `avatar_key` và ảnh trong kho tệp; xóa thông báo và tùy chọn; giữ `wallet_address` và các dòng tham chiếu để toàn vẹn dữ liệu. Không xóa được gì trên chuỗi; giao diện nói rõ điều này trước khi xóa.

## 8. Sao lưu

- Sao lưu toàn bộ hằng ngày; khôi phục theo thời điểm (PITR) trong 7 ngày. RPO của dữ liệu APP ≤ 24 giờ (≤ 5 phút với PITR); RTO ≤ 4 giờ.
- Dữ liệu DERIVED không cần khôi phục từ bản sao lưu: dựng lại bằng index lại (D-05).
- Mỗi quý chạy thử khôi phục một lần ([71](../operations/71-operations-and-monitoring.md) §5).
