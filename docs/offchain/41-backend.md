# 41 — Backend

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Modular monolith là **DECIDED**; chi tiết module là PROPOSED |
| Quyết định | [ADR-001](../adr/ADR-001-architecture.md), [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [20](../architecture/20-system-architecture.md) §3, [42 Dữ liệu](42-data-model.md), [44 API](44-api.md), [02 Quy ước](../02-conventions.md) §B6 |

## 1. Vai trò

Backend cung cấp dịch vụ ứng dụng: danh tính, bản nháp và lời mời, mô hình đọc, thông báo, tệp. Nó **không** nằm trên đường ghi của tiền và **không** giữ khóa có quyền với quỹ (INV-23). Nếu một yêu cầu tính năng cần backend ký hay gửi giao dịch quỹ, yêu cầu đó sai về kiến trúc và phải qua ADR (gần như chắc chắn bị từ chối).

## 2. Module

### 2.1 Danh sách và bảng sở hữu

| Module | Trách nhiệm | Bảng sở hữu | Chạy trong |
|---|---|---|---|
| `config` | Đọc và kiểm tra biến môi trường; nạp manifest | — | mọi tiến trình |
| `db` | Kết nối, transaction, migration | — | mọi tiến trình |
| `chain` | Client viem chỉ-đọc (RPC chính + dự phòng, multicall); ABI và manifest từ `packages/shared`. **Module duy nhất import viem để gọi RPC** | — | mọi tiến trình |
| `auth` | Kiểm tra access token Privy, DevAuth, gắn người dùng vào request | — | api |
| `users` | Hồ sơ, liên kết ví SIWE, nonce, xóa tài khoản, inbox | `users`, `auth_nonces` | api |
| `drafts` | Bản nháp, người tham gia, lời mời, tham số triển khai | `drafts`, `draft_participants`, `invites`, `fund_profile_edits` | api |
| `funds` | API đọc quỹ, đề xuất, hoạt động, báo cáo trên mô hình đọc; sửa hồ sơ quỹ (qua `drafts`) | — (chỉ đọc DERIVED) | api |
| `evidence` | URL ký sẵn, xác minh SHA-256, tải xuống | `evidence_files` | api |
| `storage` | Bộ chuyển đổi kho tệp S3 | — | api, worker |
| `notifications` | Danh mục thông báo, notifier, scheduler, tùy chọn, API trong app | `notifications`, `notification_preferences`, `email_deliveries`, `notifier_cursor` | api, worker |
| `email` | Bộ chuyển đổi nhà cung cấp email, mẫu email | — | worker |
| `jobs` | Khởi tạo pg-boss, đăng ký job | schema `pgboss` | worker (api chỉ gửi job) |
| `indexer` | [43](43-indexer.md) | `chain_*`, `indexer_cursor` | indexer |
| `sponsorship` | Webhook chính sách tài trợ gas (chỉ khi Q-01 chọn B) | — | api |
| `faucet` | Faucet testnet (chỉ phương án dự phòng, K-11) | `faucet_grants` (tạo khi bật) | api |
| `social` | (mở rộng) bình luận, kêu gọi góp, sổ địa chỉ | `comments`, `contribution_requests`, `address_book` | api |

### 2.2 Quy tắc phụ thuộc

```mermaid
flowchart TB
    subgraph Core["Hạ tầng"]
        config; db; chain; storage; email; jobs
    end
    auth --> config
    users --> auth
    users --> chain
    drafts --> users
    drafts --> chain
    funds --> drafts
    funds --> users
    evidence --> storage
    evidence --> funds
    notifications --> users
    notifications --> email
    notifications --> jobs
    indexer --> chain
    sponsorship --> chain
```

| # | Quy tắc |
|---|---|
| M-01 | Module chỉ import từ `index.ts` của module khác, không import file bên trong |
| M-02 | Module chỉ ghi bảng mình sở hữu. Đọc bảng của module khác qua hàm công khai của module đó. Riêng bảng DERIVED được mọi module đọc trực tiếp (chỉ đọc) |
| M-03 | Chỉ `indexer` ghi `chain_*` (còn được bảo đảm bằng vai trò CSDL, [42](42-data-model.md) §6) |
| M-04 | Chỉ `chain` import `viem` để tạo client. Module khác chỉ được import kiểu và hàm thuần của viem (ví dụ `getAddress`, `keccak256`) |
| M-05 | Module `chain` không có hàm ghi tới `FundFactory`, `CommunityFund` hay tài sản. Hàm ghi duy nhất được phép là `faucet.sendEth` khi bật faucet testnet |
| M-06 | Không có phụ thuộc vòng |

Các quy tắc M-01, M-04, M-06 được kiểm tra trong CI bằng `dependency-cruiser`. M-05 được kiểm tra bằng tìm kiếm ở [44](44-api.md) §7.

## 3. Tiến trình và entrypoint

| Entrypoint | File | Làm gì khi khởi động | Khi nhận SIGTERM |
|---|---|---|---|
| `api` | `src/entrypoints/api.ts` | Kiểm tra cấu hình; kiểm tra kết nối CSDL; kiểm tra phiên bản migration khớp mã; mở cổng HTTP | Ngừng nhận kết nối mới; chờ request đang chạy tối đa 15 giây; đóng CSDL |
| `indexer` | `src/entrypoints/indexer.ts` | Kiểm tra cấu hình; lấy khóa advisory; chạy vòng lặp [43](43-indexer.md) §4 | Hoàn tất giao dịch CSDL đang chạy rồi thoát (không bỏ dở lô giữa chừng) |
| `worker` | `src/entrypoints/worker.ts` | Kiểm tra cấu hình; khởi động pg-boss; đăng ký job §4 | Ngừng nhận job mới; chờ job đang chạy tối đa 30 giây |
| `migrate` | `src/entrypoints/migrate.ts` | Chạy migration bằng vai trò `dfund_migrator` | — |

## 4. Job (worker)

| Job | Lịch | Module | Tính lũy đẳng |
|---|---|---|---|
| `notifier.consume` | liên tục, mỗi 2 giây | notifications | Con trỏ + UNIQUE `dedup_key` |
| `notifier.schedule` | mỗi 60 giây | notifications | UNIQUE `dedup_key` |
| `email.send` | theo hàng đợi | notifications/email | Một `email_deliveries` mỗi thông báo; khóa lũy đẳng gửi cho nhà cung cấp |
| `cleanup.nonces` | mỗi giờ | users | Xóa nonce hết hạn quá 1 ngày |
| `cleanup.invites` | hằng ngày | drafts | Xóa lời mời hết hạn quá 90 ngày |
| `cleanup.uploads` | mỗi giờ | evidence | Xóa tệp `pending` quá 1 giờ, cả đối tượng trong kho |
| `cleanup.notifications` | hằng ngày | notifications | Xóa thông báo quá 180 ngày |
| `drafts.abandon` | hằng ngày | drafts | Chuyển bản nháp không triển khai quá 90 ngày sang `abandoned` |
| `consistency.check` | mỗi 10 phút | funds | [43](43-indexer.md) §5, chỉ cảnh báo |
| `sponsorship.budget` | mỗi 5 phút | sponsorship | Đọc mức tiêu ngân sách gas, cảnh báo ở 80% |

## 5. Xử lý request

1. Gán `requestId` (ULID), đưa vào mọi dòng log và header `X-Request-Id` của response.
2. Giới hạn kích thước thân (64 KB), giới hạn tần suất ([44](44-api.md) §1.5).
3. Xác thực ([40](40-auth-wallet-gas.md) §3), trừ endpoint công khai.
4. Kiểm tra đầu vào bằng zod `strict`.
5. Kiểm tra quyền theo tài nguyên ([44](44-api.md) §1.7) trong service, không trong route.
6. Thực thi nghiệp vụ trong giao dịch CSDL khi có nhiều thao tác ghi.
7. Lỗi nghiệp vụ là `AppError(code, status, details?)`. Lỗi khác bị bắt ở một chỗ duy nhất, ghi log mức `error` kèm stack, trả `500 INTERNAL` không có chi tiết.

## 6. Hợp đồng cấu hình (biến môi trường)

Mọi biến được kiểm tra bằng zod khi khởi động; thiếu hoặc sai ⇒ tiến trình thoát với mã khác 0 và liệt kê đủ các biến sai.

| Biến | Kiểu | api | indexer | worker | Ghi chú |
|---|---|---|---|---|---|
| `DFUND_ENV` | `local\|ci\|staging\|beta\|mainnet` | ✓ | ✓ | ✓ | |
| `DATABASE_URL` | URL | ✓ | ✓ | ✓ | Mỗi tiến trình dùng vai trò CSDL riêng |
| `CHAIN_ID` | số nguyên | ✓ | ✓ | ✓ | Phải có trong manifest |
| `RPC_URLS` | danh sách URL, phân tách bằng dấu phẩy | ✓ | ✓ | ✓ | Thứ tự là thứ tự ưu tiên |
| `APP_ORIGIN` | URL | ✓ | | ✓ | Dùng cho CORS, SIWE, liên kết email |
| `APP_DOMAIN` | host | ✓ | | | SIWE |
| `PRIVY_APP_ID` | chuỗi | ✓ | | | |
| `PRIVY_APP_SECRET` | bí mật | ✓ | | ✓ | K-02; chỉ khi Q-04 cần |
| `PRIVY_JWKS_URL` | URL | ✓ | | | |
| `DEV_AUTH` | `0\|1` | ✓ | | | Chỉ được `1` khi `DFUND_ENV ∈ {local, ci}` |
| `S3_ENDPOINT`, `S3_BUCKET_PRIVATE`, `S3_BUCKET_PUBLIC`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | | ✓ | | ✓ | K-07 |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | | | | ✓ | K-08 |
| `SPONSORSHIP_WEBHOOK_SECRET` | bí mật | khi Q-01 = B | | | |
| `FAUCET_PRIVATE_KEY` | bí mật | khi bật faucet | | | K-11; bị từ chối nếu `DFUND_ENV = mainnet` |
| `SENTRY_DSN` | URL | ✓ | ✓ | ✓ | |
| `LOG_LEVEL` | `debug\|info\|warn\|error` | ✓ | ✓ | ✓ | mặc định `info` |
| `INDEXER_CONFIRMATIONS`, `INDEXER_BATCH_BLOCKS`, `INDEXER_POLL_INTERVAL_MS` | số nguyên | | ✓ | | [43](43-indexer.md) §2 |

## 7. Bảo mật

| Mục | Quy định |
|---|---|
| CORS | Chỉ `APP_ORIGIN`; không gửi credentials (không cần, vì dùng Bearer) |
| Header | `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` cho response có xác thực |
| SQL | Chỉ truy vấn có tham số (Drizzle). Cấm nối chuỗi SQL |
| SSRF | Backend không bao giờ tải một URL do người dùng cung cấp. Chỉ truy cập RPC, Privy, kho tệp và email đã cấu hình |
| Log | Bộ lọc pino ẩn các trường: `authorization`, `token`, `signature`, `message` (SIWE), `email`, `privy_did`, `*secret*`, `*key*` |
| Phụ thuộc | Khóa phiên bản (`pnpm-lock.yaml`); kiểm tra lỗ hổng phụ thuộc trong CI; Renovate/Dependabot hằng tuần |
| Bí mật | Chỉ qua biến môi trường của nền tảng hosting. Không có trong image, repo hay log |

## 8. Quan sát

- Log JSON (pino) ra stdout; mức `info` cho mỗi request (`method`, `route`, `status`, `durationMs`, `requestId`, `userId` dạng UUID).
- Lỗi chưa xử lý và lỗi 5xx gửi Sentry kèm `requestId` (không gửi thân request).
- Chỉ số (định dạng Prometheus, endpoint `/metrics` chỉ mở trong mạng nội bộ): độ trễ và số request theo route và mã trạng thái, chỉ số indexer ([43](43-indexer.md) §10), độ sâu hàng đợi job, số email gửi/lỗi.

## 9. Khả năng kiểm thử

Mọi phụ thuộc bên ngoài đi qua một bộ chuyển đổi có interface: đồng hồ (`Clock`), RPC (`ChainReader`), kho tệp (`ObjectStore`), email (`EmailSender`), xác minh token (`TokenVerifier`). Test tích hợp chạy với PostgreSQL thật (Testcontainers) và Anvil thật; email và kho tệp dùng bản giả trong bộ nhớ hoặc MinIO ([60](../quality/60-testing.md) §5).
