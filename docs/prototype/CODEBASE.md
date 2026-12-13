# DFund — Tài liệu mô tả mã nguồn (Codebase Documentation)

Tài liệu này mô tả chi tiết kiến trúc, cấu trúc thư mục, smart contracts, cơ sở dữ liệu, API backend, giao diện frontend và các script vận hành/kiểm thử của dự án **DFund** (phiên bản hiện tại hỗ trợ **V2 Organization Treasury** cùng tương thích ngược với **V1 Community Fund**).

---

## 1. Tổng quan kiến trúc & Công nghệ

**DFund** là một ứng dụng quản trị quỹ minh bạch theo mô hình lai (hybrid on-chain / off-chain):

- **On-chain (EVM / Solidity 0.8.30):** Lưu giữ tiền quỹ (`tUSD`), danh sách người duyệt chi (`approvers`), quy tắc bỏ phiếu (ngưỡng duyệt, duyệt theo tầng, thời gian chờ timelock, phủ quyết veto, thay ví khôi phục), lịch sử đề xuất, mã băm chứng từ / mã băm yêu cầu chi (`requestHash`) và thực thi giải ngân.
- **Off-chain (Fastify API + PostgreSQL/PGlite):** Quản lý tài khoản đăng nhập bằng username/password kèm ví mã hóa, tổ chức (`organizations`), bạn bè (`friendships`), lời mời, bản nháp quỹ trước khi triển khai (`drafts`), quy trình thảo luận & duyệt yêu cầu chi (`funding_requests`, `request_comments`), lưu trữ tệp chứng từ (`evidence`), mô phỏng nạp token thử nghiệm (`test_payments`), và chỉ mục sự kiện blockchain (`fund_events`).

```mermaid
flowchart LR
  subgraph Client["apps/web (React 19 + Vite + Viem)"]
    UI["Workspace & Pages"]
    Wallet["In-Memory Wallet<br/>(accountWallet.ts)"]
    AuditUI["/audit (Độc lập)"]
  end

  subgraph Shared["packages/shared"]
    ABI["ABIs & EIP-712"]
    Format["Format & Policy Helpers"]
    Digest["Request Digest (SHA-256)"]
    AuditLib["Independent Audit (17 checks)"]
  end

  subgraph Backend["apps/backend (Fastify 5 + TypeScript)"]
    API["REST Routes<br/>Auth / Org / Draft / Request / Friends"]
    Indexer["Event Indexer &<br/>Member Reconciler"]
    Relayer["Gasless Vote Relayer &<br/>TestUSD Issuer"]
    DB[("PostgreSQL (prod)<br/>PGlite (local demo)")]
  end

  subgraph Chain["Blockchain (Anvil 31337 / Base Sepolia 84532)"]
    Factory["TreasuryFactory (V2)<br/>FundFactory (V1)"]
    Treasury["CommunityTreasury (V2)<br/>CommunityFund (V1)"]
    Token["TreasuryTestUSD (V2)<br/>TestUSD (V1)"]
  end

  UI -->|"Cookie Session (HTTP)"| API
  Wallet -->|"Ký giao dịch / EIP-712"| Chain
  Wallet -->|"Chữ ký vote"| Relayer
  AuditUI -->|"Đọc trực tiếp JSON-RPC"| Chain
  API --> DB
  Indexer -->|"getLogs / readContract"| Chain
  Indexer --> DB
  Relayer -->|"voteBySig() / credit()"| Chain
  UI -.-> Shared
  API -.-> Shared
```

### Ngăn xếp công nghệ (Tech Stack)

| Thành phần | Công nghệ chính |
| --- | --- |
| Monorepo & Quản lý gói | `pnpm` workspace (`pnpm@11.20.0`), Node.js `>=24`, TypeScript `~6.0.3` |
| Smart Contracts | Solidity `0.8.30` (EVM Cancun), Foundry (`forge`, `anvil`), OpenZeppelin Contracts |
| Thư viện Web3 | `viem` `^2.56.9` (dùng chung cho `shared`, `backend`, `web`) |
| Backend | `fastify` `^5.12.5`, `@fastify/cookie`, `@fastify/cors`, `@fastify/static`, `pg`, `@electric-sql/pglite` |
| Frontend | React `19`, React Router `v7`, Vite `v8`, CSS thuần (phong cách Gardens) |
| Kiểm thử & Chất lượng | `forge test` (unit/fuzz/invariant), `node --test` (`tsx --test`), `puppeteer-core` E2E, ESLint, Prettier, Husky, Commitlint |

---

## 2. Cấu trúc thư mục Monorepo

```text
DFund/
├── contracts/                      # Smart contracts Solidity (Foundry)
│   ├── foundry.toml                # Cấu hình biên dịch solc 0.8.30, remappings, invariant
│   ├── SECURITY_REVIEW.md          # Báo cáo rà soát bảo mật contract
│   ├── src/
│   │   ├── CommunityFund.sol       # Hợp đồng quỹ lõi (V1 & lớp cha của V2)
│   │   ├── CommunityTreasury.sol   # Hợp đồng quỹ tổ chức V2 (kế thừa CommunityFund)
│   │   ├── FundFactory.sol         # Factory triển khai CommunityFund (V1)
│   │   ├── TreasuryFactory.sol     # Factory triển khai CommunityTreasury (V2)
│   │   ├── TestUSD.sol             # Token ERC-20 thử nghiệm V1 (ai cũng mint được)
│   │   └── TreasuryTestUSD.sol     # Token ERC-20 thử nghiệm V2 (chỉ issuer credit theo paymentId)
│   └── test/                       # Bộ kiểm thử unit, policy, extras, workflow và invariant
│
├── packages/shared/                # Package @dfund/shared dùng chung backend & web
│   └── src/
│       ├── index.ts                # Re-export toàn bộ module
│       ├── abi.ts                  # ABI cho Factory, Fund, Token, Errors và EIP-712 voteTypedData
│       ├── treasury.ts             # ABI mở rộng riêng cho V2 (treasuryVersion, requestHash, createRequestProposal)
│       ├── format.ts               # Định dạng tUSD, tính ngưỡng, đóng gói/giải nén Policy, presets
│       ├── requests.ts             # Tạo SHA-256 digest chuẩn hóa cho FundingRequest
│       ├── audit.ts                # Bộ kiểm chứng quỹ độc lập (replay event log + 17 kiểm tra)
│       └── *.test.ts               # Unit test cho format, requests, audit
│
├── apps/backend/                   # Package @dfund/backend (Fastify API)
│   ├── src/
│   │   ├── bootstrap.ts            # Nạp .env rồi khởi chạy index.ts
│   │   ├── index.ts                # Khởi tạo Fastify, middleware, route, static web, cron sync
│   │   ├── db.ts                   # Wrapper PostgreSQL / PGlite và khởi tạo toàn bộ schema SQL
│   │   ├── chain.ts                # Viem publicClient và hàm verifyFundDeployment()
│   │   ├── auth.ts                 # Đăng ký/đăng nhập/mở khóa ví/đăng xuất/cấp gas local
│   │   ├── passwords.ts            # Scrypt KDF + mã hóa AES-256-GCM khóa riêng ví
│   │   ├── organizations.ts        # CRUD tổ chức và lời mời tổ chức
│   │   ├── friendships.ts          # Tìm kiếm người dùng, kết bạn, chấp nhận/từ chối/hủy
│   │   ├── fundFriendInvites.ts    # Mời bạn bè làm approver (draft) hoặc member (active fund)
│   │   ├── drafts.ts               # Quản lý bản nháp, lời mời, khóa kích hoạt, xác nhận deploy, danh sách quỹ
│   │   ├── membership.ts           # SQL tính tổng thành viên quỹ & đồng bộ roster từ on-chain
│   │   ├── requests.ts             # Quy trình Funding Request (tạo, sửa, bình luận, duyệt, link on-chain, báo cáo kết quả)
│   │   ├── testFunding.ts          # Mô phỏng thanh toán thẻ & gọi TreasuryTestUSD.credit()
│   │   ├── indexer.ts              # Đọc sự kiện on-chain theo block, xử lý reorg, API lịch sử phân trang
│   │   ├── evidence.ts             # Lưu trữ/tải xuống chứng từ (tối đa 2MB/file, 20MB/quỹ) gắn SHA-256
│   │   ├── relayer.ts              # Gửi giao dịch voteBySig() trả gas hộ người dùng
│   │   ├── origin.ts               # Bảo vệ CSRF/Origin (hỗ trợ cả VS Code Dev Tunnels)
│   │   ├── demoRpc.ts              # Proxy JSON-RPC có whitelist method khi chạy chế độ share
│   │   ├── webNavigation.ts        # Phân tách HTML navigation vs JSON API cho route trùng đường dẫn
│   │   ├── helpers.ts              # Xác thực session cookie & kiểm tra quyền thành viên quỹ (requireFundMember)
│   │   ├── validation.ts           # ClientError, validate input, rate limiter in-memory
│   │   ├── demoSeed*.ts            # Nạp bộ dữ liệu demo tự động & xuất dữ liệu
│   │   ├── seedTransaction.ts      # Gửi giao dịch seed idempotent có checkpoint trong DB
│   │   ├── testWalletAuth.ts       # Auth fixture chỉ bật trong NODE_ENV=test & DEMO_LOCAL=1
│   │   └── *.test.ts               # Unit & integration test (chạy trên PGlite)
│   └── scripts/                    # Script deploy, preflight, smoke test, verify-fund, demo seed
│
├── apps/web/                       # Package @dfund/web (React + Vite)
│   ├── src/
│   │   ├── main.tsx                # Entry point (BrowserRouter + App)
│   │   ├── App.tsx                 # Màn hình đăng nhập/đăng ký, khôi phục phiên, mở khóa ví
│   │   ├── Workspace.tsx           # Định tuyến toàn bộ trang bên trong sau khi đăng nhập
│   │   ├── AuditGate.tsx           # Cổng truy cập trang /audit công khai không cần đăng nhập
│   │   ├── accountWallet.ts        # Đối tượng ví giữ private key trong RAM phiên hiện tại
│   │   ├── api.ts                  # Fetch wrapper (credentials: include), fetchConfig, fetchMemberNames
│   │   ├── chain.ts                # Viem client, gửi giao dịch (simulate -> sign -> confirm), EIP-712 signVote
│   │   ├── pages/                  # Các màn hình chính (Home, Draft, Fund, Proposal, Requests, Organizations, Tasks, Friends, Audit)
│   │   ├── components/             # Các component tái sử dụng (Layout, Inbox, PolicyEditor, Evidence, Report, TestFunding, ...)
│   │   └── *.ts                    # Helpers (proposalData, proposalText, friendships, confirm, hooks, credentialValidation, ...)
│   ├── tests/                      # Unit test frontend (accountWallet, credentialValidation)
│   └── e2e/                        # Kiểm thử trình duyệt thật bằng Puppeteer
│
├── scripts/                        # Script điều phối ở gốc repo (demo, share, check, ui-test, anvil-state, forge)
├── infra/docker-compose.dev.yml    # Container PostgreSQL 17 cho phát triển local
├── render.yaml                     # Cấu hình triển khai một dịch vụ (API + static web) lên Render
└── .github/workflows/ci.yml        # Pipeline CI (job check + job ui E2E)
```

---

## 3. Smart Contracts (`contracts/`)

Tất cả hợp đồng được viết bằng **Solidity `0.8.30`** với thư viện **OpenZeppelin** (`IERC20`, `SafeERC20`, `ReentrancyGuard`, `EIP712`, `SignatureChecker`, `ERC20`).

### 3.1. Phân tầng V1 và V2

| Hợp đồng | Phiên bản | Vai trò |
| --- | --- | --- |
| `CommunityFund.sol` | V1 (lớp cơ sở) | Quỹ cộng đồng đa số: chỉ thành viên mới được góp tiền, có `shareOf()` và quyền tự rút `leave()` theo tỷ lệ góp. |
| `FundFactory.sol` | V1 | Triển khai `CommunityFund` bất biến, lưu danh sách quỹ, không nắm quyền quản trị quỹ sau khi tạo. |
| `TestUSD.sol` | V1 | ERC-20 (6 số thập phân), có `ERC20Permit`, ai cũng có thể gọi `mint()` tối đa `1,000 tUSD`/lần. |
| `CommunityTreasury.sol` | **V2 (mặc định mới)** | Kế thừa `CommunityFund` cho quỹ tổ chức: ai cũng có thể quyên góp (`contribute`), không chia cổ phần (`shareOf = 0`), khóa rút tiền (`leave()` revert `NoWithdrawalRights`), bổ sung `createRequestProposal()` neo mã băm yêu cầu chi `requestHash[id]`. |
| `TreasuryFactory.sol` | **V2 (mặc định mới)** | Triển khai `CommunityTreasury` gắn với `TreasuryTestUSD`. Yêu cầu `msg.sender` nằm trong danh sách `members` ban đầu. |
| `TreasuryTestUSD.sol` | **V2 (mặc định mới)** | ERC-20 (`tUSD`, 6 decimals). Chỉ `issuer` bất biến mới gọi được `credit(paymentId, recipient, amount)` (tối đa `1,000 tUSD`), chống cấp trùng bằng `mapping(bytes32 => bool) credited`. |

### 3.2. Chi tiết quản trị trong `CommunityFund` & `CommunityTreasury`

- **Hằng số cấu hình:**
  - `MAX_MEMBERS = 20` (tối thiểu 2 người duyệt khi khởi tạo).
  - `MIN_VOTING_DURATION = 1 hours`, `MAX_VOTING_DURATION = 30 days`.
  - `MIN_TIMELOCK = 1 minutes`, `MAX_TIMELOCK = 14 days`.
  - `RECOVERY_DELAY = 3 days` (thời gian chờ tối thiểu bắt buộc cho thay ví `ReplaceMember`).
  - `BPS = 10_000` (basis points cho tỷ lệ chi lớn).
- **6 loại đề xuất (`enum Kind`):**
  1. `Spend (0)`: Chi tiền từ quỹ đến `recipient` với số lượng `amount` (kiểm tra số dư tại thời điểm `execute`, không giữ chỗ trước).
  2. `AddMember (1)`: Thêm người duyệt chi mới; nếu `threshold <= count / 2`, tự nâng ngưỡng lên quá bán tuyệt đối.
  3. `RemoveMember (2)`: Gỡ người duyệt chi; ở V1 hoàn lại `shareOf`, ở V2 (`CommunityTreasury`) không hoàn tiền (`refund = 0`).
  4. `SetThreshold (3)`: Thay đổi ngưỡng số phiếu tối thiểu (luôn phải là quá bán: `> members.length / 2` và `<= members.length`).
  5. `SetPolicy (4)`: Cập nhật chính sách duyệt chi `Policy` được đóng gói bit (`packPolicy` / `_unpack`).
  6. `ReplaceMember (5)`: Thay ví bị mất cho một thành viên (cần `members.length - 1` phiếu đồng ý, tối thiểu 3 thành viên, luôn phải qua hàng chờ tối thiểu `3 ngày` và chính chủ ví cũ có quyền tự `veto` để chặn).
- **9 trạng thái đề xuất (`enum State`):**
  `Active (0)` → `Approved (1)` / `Rejected (2)` / `Expired (3)` / `Cancelled (7)` / `Superseded (5)`. Khi có timelock: `Approved` → `Queued (6)` → `Executed (4)` hoặc `Vetoed (8)`.
- **Cơ chế `epoch`:** Mỗi khi danh sách thành viên, ngưỡng phiếu hoặc chính sách thay đổi, `epoch` tăng lên `1`. Các đề xuất chưa thực thi thuộc `epoch` cũ tự chuyển sang `Superseded` để tránh thực thi dưới quy tắc đã lỗi thời.
- **Chính sách duyệt chi (`struct Policy`):**
  - `largeSpendBps` & `largeThreshold`: Duyệt theo tầng. Khoản chi lớn hơn `largeSpendBps / 10000` số dư hiện tại (và mọi đề xuất đổi quy tắc) đòi hỏi `largeThreshold` phiếu.
  - `timelock`: Thời gian chờ sau khi `queue(id)` trước khi được gọi `execute(id)`.
  - `vetoThreshold`: Số phiếu phủ quyết đủ để chặn vĩnh viễn đề xuất đang ở trạng thái `Queued`.
- **Bỏ phiếu không tốn gas (`voteBySig`):** Dùng chuẩn **EIP-712** (`domain: "DFund Community Fund", version: "1"`, `VOTE_TYPEHASH = keccak256("Vote(uint256 id,bool approve,address voter)")`) kết hợp `SignatureChecker.isValidSignatureNow` (hỗ trợ cả EOA và EIP-1271).
- **Neo chứng từ & Yêu cầu chi:**
  - `attachEvidence(id, digest, label)`: Ghi nhận sự kiện `EvidenceAttached` chứa mã băm SHA-256 lên chuỗi.
  - `createRequestProposal(recipient, amount, description, digest)` (V2): Tạo đề xuất `Spend`, lưu `requestHash[id] = digest` và phát sự kiện `EvidenceAttached` với nhãn `"Request details"`.

### 3.3. Bộ kiểm thử Smart Contract (`contracts/test/`)

- `CommunityFund.t.sol`: Quy trình cốt lõi (góp quỹ, tạo đề xuất, bỏ phiếu, thực thi, thêm/xóa thành viên, rời quỹ).
- `CommunityFund.policy.t.sol`: Duyệt theo tầng, hàng chờ timelock, phủ quyết veto, hủy đề xuất, đổi chính sách.
- `CommunityFund.extras.t.sol`: Bỏ phiếu EIP-712 `voteBySig`, gắn chứng từ `attachEvidence`, thay ví khôi phục `ReplaceMember`.
- `CommunityFund.invariant.t.sol`: Fuzzing bất biến (`128 runs × 64 depth`) kiểm tra 10 tính chất bất biến sau chuỗi thao tác ngẫu nhiên.
- `CommunityTreasury.t.sol` & `TreasuryWorkflow.t.sol`: Kiểm tra quy tắc quyên góp V2, khóa `leave()`, `requestHash` và luồng V2 đầu-cuối.
- `TestUSD.t.sol` & `TreasuryTestUSD.t.sol`: Kiểm tra giới hạn mint và chống `credit` lặp lại theo `paymentId`.

---

## 4. Thư viện dùng chung (`packages/shared/`)

Package `@dfund/shared` đảm bảo backend và frontend dùng chung một nguồn sự thật về ABI, quy tắc định dạng, mã băm và kiểm chứng:

| Tệp | Chức năng chính |
| --- | --- |
| `abi.ts` | Định nghĩa `factoryAbi`, `tokenAbi`, `fundEventAbi`, `fundAbi`, `contractErrorAbi` (giải mã custom error khi simulate) và `voteTypedData()` cho EIP-712. |
| `treasury.ts` | Định nghĩa `treasuryAbi` cho các hàm/lỗi mở rộng của V2 (`treasuryVersion`, `requestHash`, `createRequestProposal`, `NoWithdrawalRights`). |
| `format.ts` | Hằng số (`TOKEN_DECIMALS = 6`, `MAX_MEMBERS = 20`, `RECOVERY_DELAY`), `formatToken` / `parseTokenAmount` (không dùng số thực dấu phẩy động), `minThreshold` / `isValidThreshold` / `clampThreshold`, `packPolicy` / `unpackPolicy` / `policyError` / `fitPolicy` / `describePolicy`, và 3 bộ cấu hình mẫu (`simple`, `balanced`, `strict`). |
| `requests.ts` | Hàm `fundingRequestDigest(row)` tính SHA-256 trên JSON chuẩn hóa của `{id, fund, creator, title, details, recipient, amount, version}`. Dùng ở backend khi lưu/link và ở frontend để người dùng tự kiểm chứng khớp với `requestHash` on-chain. |
| `audit.ts` | Bộ kiểm toán độc lập gồm `auditFund(client, fund)` (tìm block deploy bằng tìm kiếm nhị phân `firstBlockWithCode`, quét toàn bộ log sự kiện và đọc snapshot hiện tại trực tiếp từ JSON-RPC) và `checkFund(snapshot, events)` (chạy **17 quy tắc kiểm tra** độc lập với backend: quyền người thao tác, mỗi người 1 phiếu, cân đối dòng tiền, khớp tổng đóng góp, số lượng đề xuất, tổng phiếu, thực thi tối đa 1 lần, quá bán khi thực thi, timelock/queue, veto, recovery, chứng từ, hủy đề xuất, danh sách approver, ngưỡng quá bán, khớp policy & threshold log). |

---

## 5. Backend API (`apps/backend/`)

### 5.1. Khởi tạo & Chế độ vận hành (`bootstrap.ts`, `index.ts`, `chain.ts`)

- `bootstrap.ts`: Tự động tải `.env` nếu tồn tại rồi gọi `index.ts`.
- `index.ts`: Khởi tạo Fastify (giới hạn body mặc định `32 KB`), cấu hình CORS (`credentials: true`), cookie parser, khởi tạo DB (`initializeDatabase()`), bảo vệ Origin (`registerOriginGuard`), đăng ký các nhóm route và chạy vòng lặp đồng bộ sự kiện (`syncAllFunds` mỗi `3s` ở local hoặc `30s` ở mạng công khai).
- **Ba chế độ chạy chính:**
  1. **Local Demo (`DEMO_LOCAL=1`):** Dùng PGlite lưu tại `.demo/pgdata`, kết nối Anvil (`127.0.0.1:8545`, chain `31337`), relayer & issuer mặc định dùng tài khoản Anvil index #9, bật `/wallet/local-gas` cấp ETH test tự động và chạy `applyPendingDemoSeed()` nếu có file yêu cầu seed.
  2. **Shared Local Demo (`DEMO_SHARE=1`):** Bắt buộc đi kèm `DEMO_LOCAL=1`, `SERVE_WEB=1`, `NODE_ENV=production`. Phục vụ luôn bản build tĩnh `apps/web/dist`, bật proxy `/rpc` (`demoRpc.ts`) chỉ mở các hàm đọc và `eth_sendRawTransaction` (yêu cầu đăng nhập), và mở rộng kiểm tra Origin cho VS Code Dev Tunnels (`*.devtunnels.ms`).
  3. **Production / Base Sepolia (`DEMO_LOCAL` không bật):** Kết nối PostgreSQL qua `DATABASE_URL`, mạng Base Sepolia (`84532`), bắt buộc có `FACTORY_ADDRESS`. Khi `SERVE_WEB=1` (như trên Render), Fastify phục vụ cả API lẫn SPA frontend cùng origin (`webNavigation.ts` phân biệt `Accept: text/html` cho đường dẫn trùng giữa trang React và API JSON như `/organizations/:id`, `/requests/:id`).

### 5.2. Lược đồ Cơ sở dữ liệu (`db.ts`)

`db.ts` cung cấp giao diện truy vấn thống nhất (`db.query`, `transaction`) chạy được trên cả **PGlite** và **PostgreSQL Pool**. Các bảng chính:

| Bảng | Mục đích |
| --- | --- |
| `users` | Lưu ánh xạ `address` (PK) ↔ `display_name`, `id` (UUID). |
| `password_accounts` | Tài khoản mật khẩu: `username` (PK), `address` (UNIQUE), `salt`, `password_hash`, `wallet_cipher`, `wallet_iv`, `wallet_tag`. |
| `sessions` | Phiên đăng nhập: `token_hash` (SHA-256 của cookie `dfund_session`), `address`, `expires_at` (7 ngày), `auth_provider`. |
| `challenges` | Bảng nonce cũ dùng cho xác thực chữ ký ví trong môi trường test fixture (`testWalletAuth.ts`). |
| `friendships` | Quan hệ bạn bè giữa `sender` và `recipient`, `accepted_at` (NULL = đang chờ), unique index theo cặp không phân biệt thứ tự. |
| `organizations` | Tổ chức: `id`, `name`, `description`, `created_at`. |
| `organization_members` | Thành viên tổ chức và vai trò `role` (`admin` hoặc `member`). |
| `organization_invites` | Link mời vào tổ chức dùng một lần (`token`, hạn 7 ngày, `accepted_by`). |
| `drafts` | Bản nháp quỹ và metadata của quỹ đã triển khai: `owner_address`, `name`, `description`, `threshold`, `voting_duration`, các trường `Policy`, `organization_id`, `activation_token_hash` (khóa chống race condition khi deploy), `fund_address`, `transaction_hash`. |
| `draft_members` | Danh sách người duyệt chi (`approvers`) của quỹ (từ lúc nháp bằng `invite_token` đến sau khi triển khai được đồng bộ liên tục với on-chain). |
| `fund_community_members` | Bạn bè được mời tham gia quỹ hoạt động với tư cách thành viên cộng đồng (không có quyền bỏ phiếu on-chain). |
| `fund_friend_invites` | Lời mời trực tiếp từ bạn bè vào bản nháp (`role='approver'`) hoặc quỹ đang hoạt động (`role='member'`), hạn 7 ngày. |
| `funding_requests` | Yêu cầu xin cấp kinh phí off-chain: `fund_address`, `creator`, `title`, `details`, `amount`, `recipient`, `version`, `digest` (SHA-256), `status` (`submitted`, `changes_requested`, `ready`, `declined`, `linked`), `review_note`, `proposal_id`, `result` (báo cáo kết quả). |
| `request_comments` | Bình luận thảo luận trên từng `funding_requests`. |
| `test_payments` | Lịch sử nạp thử nghiệm tUSD: `payment_key` (idempotency key), `address`, `amount` (1–1000), `scenario` (`success`/`declined`/`pending`), `status`. |
| `fund_events` & `fund_event_cursor` | Chỉ mục sự kiện on-chain (`block_number`, `block_hash`, `block_time`, `transaction_hash`, `log_index`, `event_name`, `args` JSONB) và con trỏ block đã quét. |
| `evidence` | Kho tệp chứng từ nhị phân (`bytea`) khóa chính `(fund_address, digest)` kèm `file_name`, `mime_type`, `size`, `uploaded_by`. |

### 5.3. Xác thực & Bảo vệ ví (`auth.ts`, `passwords.ts`, `helpers.ts`)

- Khi người dùng đăng ký (`/auth/register`), server sinh một khóa riêng EVM mới (`generatePrivateKey()`), dẫn xuất khóa 64 byte từ mật khẩu bằng **`scrypt` (`N=32768, r=8, p=3`)**:
  - 32 byte đầu lưu làm `password_hash` (so sánh hằng thời gian `timingSafeEqual`, luôn chạy `scrypt` kể cả khi username không tồn tại để chống timing oracle).
  - 32 byte sau làm khóa **AES-256-GCM** mã hóa `privateKey` với `AAD = address.toLowerCase()`.
- Đăng nhập (`/auth/login`) và mở khóa sau reload (`/auth/unlock`) giải mã và trả `privateKey` về trình duyệt kèm header `Cache-Control: no-store`. Server tạo cookie `dfund_session` dạng `HttpOnly`, hạn 7 ngày.
- Hàm `requireFundMember()` kiểm tra quyền truy cập quỹ theo 3 lớp: thành viên tổ chức (`organization_members`), thành viên cộng đồng (`fund_community_members`), hoặc người duyệt on-chain (`isMember` trực tiếp trên contract, tự gọi `reconcileMembers` nếu lệch với DB).

### 5.4. Danh mục API Endpoints

| Nhóm | Method & Route | Mô tả | Module |
| --- | --- | --- | --- |
| **Hệ thống** | `GET /health` | Kiểm tra kết nối DB | `index.ts` |
| | `GET /config` | Trả về `chainId`, `factoryAddress`, `explorer`, `relayer` | `index.ts` |
| **Xác thực** | `POST /auth/register` | Tạo tài khoản, sinh ví mã hóa, cấp session cookie | `auth.ts` |
| | `POST /auth/login` | Xác thực mật khẩu, giải mã ví, cấp session cookie | `auth.ts` |
| | `POST /auth/unlock` | Mở khóa lại ví sau khi tải lại trang | `auth.ts` |
| | `POST /auth/logout` | Xóa session trong DB & cookie | `auth.ts` |
| | `GET /me` | Lấy thông tin người dùng hiện tại | `auth.ts` |
| | `POST /wallet/local-gas` | Cấp ETH gas tự động qua `anvil_setBalance` (chỉ local demo) | `auth.ts` |
| **Tổ chức** | `GET /organizations`, `POST /organizations` | Liệt kê / tạo tổ chức (người tạo là `admin`) | `organizations.ts` |
| | `GET /organizations/:id` | Chi tiết tổ chức, thành viên, các quỹ trực thuộc | `organizations.ts` |
| | `POST /organizations/:id/invites` | Admin tạo link mời tổ chức (dùng 1 lần, hạn 7 ngày) | `organizations.ts` |
| | `POST /organization-invites/:token/accept` | Tham gia tổ chức với vai trò `member` | `organizations.ts` |
| **Bạn bè** | `GET /friendships` | Danh sách bạn bè, lời mời đến và lời mời đi | `friendships.ts` |
| | `GET /friendships/search?username=` | Tìm người dùng chính xác theo username | `friendships.ts` |
| | `POST /friendships` | Gửi lời mời kết bạn | `friendships.ts` |
| | `PATCH /friendships/:id` | Xử lý `accept`, `decline`, `cancel`, `remove` | `friendships.ts` |
| **Mời bạn vào quỹ** | `GET/POST /funds/:address/friend-invites` | Xem danh sách bạn đủ điều kiện & mời làm thành viên quỹ hoạt động | `fundFriendInvites.ts` |
| | `GET/POST /drafts/:id/friend-invites` | Xem danh sách bạn & mời làm approver cho bản nháp | `fundFriendInvites.ts` |
| | `DELETE /drafts/:id/friend-invites/:inviteId` | Hủy lời mời approver đang chờ | `fundFriendInvites.ts` |
| | `GET /fund-friend-invites` | Hộp thư lời mời vào quỹ của người dùng | `fundFriendInvites.ts` |
| | `PATCH /fund-friend-invites/:id` | Chấp nhận (`accept`) hoặc từ chối (`decline`) lời mời | `fundFriendInvites.ts` |
| **Bản nháp & Quỹ** | `POST /drafts`, `GET /drafts`, `GET /drafts/:id` | Tạo, liệt kê, xem chi tiết bản nháp & trạng thái sẵn sàng kích hoạt | `drafts.ts` |
| | `POST /drafts/:id/invites`, `DELETE /drafts/:id/invites/:token` | Tạo / hủy link mời approver | `drafts.ts` |
| | `GET /invites/:token`, `POST /invites/:token/accept` | Xem và chấp nhận lời mời approver | `drafts.ts` |
| | `PATCH /drafts/:id/threshold`, `PATCH /drafts/:id/policy` | Cập nhật ngưỡng duyệt & chính sách | `drafts.ts` |
| | `POST/DELETE /drafts/:id/activation` | Khóa/mở khóa bản nháp bằng `activationToken` trước khi gửi tx deploy | `drafts.ts` |
| | `POST /drafts/:id/deployed` | Xác minh giao dịch deploy on-chain (`verifyFundDeployment`) và kích hoạt quỹ | `drafts.ts` |
| | `GET /funds`, `GET /funds/:address/members` | Liệt kê các quỹ người dùng tham gia & danh sách approver đã đồng bộ | `drafts.ts` |
| **Yêu cầu chi (V2)** | `GET /funds/:address/recipients` | Danh sách thành viên gợi ý làm người nhận tiền | `requests.ts` |
| | `GET/POST /funds/:address/requests` | Liệt kê / tạo yêu cầu chi mới (chỉ cho quỹ V2) | `requests.ts` |
| | `GET /funds/:address/proposals/:proposalId/request` | Tra cứu request gốc gắn với một `proposalId` on-chain | `requests.ts` |
| | `GET /requests/:id`, `PATCH /requests/:id` | Xem chi tiết & chỉnh sửa nội dung (tăng `version`, tính lại `digest`) | `requests.ts` |
| | `POST /requests/:id/comments` | Thêm bình luận thảo luận | `requests.ts` |
| | `POST /requests/:id/review` | Approver đánh dấu `ready`, `changes_requested` hoặc `declined` | `requests.ts` |
| | `POST /requests/:id/link` | Xác minh `proposal` & `requestHash` on-chain rồi liên kết (`status='linked'`) | `requests.ts` |
| | `POST /requests/:id/result` | Tác giả gửi báo cáo kết quả sau khi đề xuất đã `Executed` (`state == 4`) | `requests.ts` |
| **Nạp tUSD thử nghiệm** | `POST /test-funding` | Mô phỏng thanh toán thẻ (`success`/`declined`/`pending`), giới hạn 10 lần/giờ/user, gọi `TreasuryTestUSD.credit()` chống trùng on-chain | `testFunding.ts` |
| **Lịch sử & Chứng từ** | `GET /funds/:address/history?before=block:logIndex` | Đồng bộ nhanh (timeout 4s) và trả lịch sử sự kiện phân trang (200 mục/trang) | `indexer.ts` |
| | `POST /funds/:address/evidence` | Approver tải lên file (PDF/PNG/JPEG/WebP/TXT, <=2MB, tổng quỹ <=20MB), trả về SHA-256 | `evidence.ts` |
| | `GET /funds/:address/evidence?proposal=` | Danh sách chứng từ đã neo on-chain ghép với metadata file đã lưu | `evidence.ts` |
| | `GET /funds/:address/evidence/:digest` | Tải tệp chứng từ (header `Content-Disposition: attachment` + `CSP: sandbox`) | `evidence.ts` |
| **Relayer & RPC** | `POST /relay/vote` | Gửi `voteBySig()` lên chuỗi bằng ví sponsor (có rate limit & simulate trước) | `relayer.ts` |
| | `POST /rpc` | Proxy JSON-RPC an toàn cho chế độ `DEMO_SHARE=1` | `demoRpc.ts` |

### 5.5. Cơ chế đồng bộ & Scripts Backend (`apps/backend/scripts/`)

- **Event Indexer (`indexer.ts`):** Quét theo lô `1,000 blocks`, đọc lại `12 blocks` gần nhất để xử lý reorg nông, khử trùng lặp đồng bộ song song (`running` / `queued` map) và gọi `reconcileMembers()` sau mỗi lượt sync.
- **Demo Seed (`demoSeed.ts`, `demoSeedPlan.ts`, `seedTransaction.ts`, `demoSeedExport.ts`, `demoSeedRevision.ts`):** Tự động tạo tài khoản, tổ chức, bạn bè, quỹ, quyên góp và đề xuất mẫu có checkpoint (`demo_seed_operations`) để không gửi trùng giao dịch khi khởi động lại.
- **Các script CLI (`apps/backend/scripts/`):**
  - `deploy-local.ts` / `deploy.ts` / `deploy-config.ts` / `create-deployer.ts`: Triển khai `TreasuryTestUSD` và `TreasuryFactory` lên Anvil hoặc Base Sepolia.
  - `preflight.ts` / `public-check.ts` / `verify-public.ts`: Kiểm tra điều kiện cấu hình trước và sau khi deploy public.
  - `verify-fund.ts`: CLI kiểm chứng độc lập một địa chỉ quỹ (`pnpm verify:fund <address>`).
  - `smoke-v2.ts` / `smoke-local.ts`: Smoke test đầu-cuối qua API + chuỗi Anvil thật.
  - `prepare-demo-seed.ts` / `enrich-demo-seed.ts` / `verify-demo-seed.ts`: Chuẩn bị và kiểm tra bộ dữ liệu demo.

---

## 6. Frontend Web (`apps/web/`)

### 6.1. Kiến trúc phiên, ví & giao tiếp chuỗi

- **Xác thực & Ví trong RAM (`App.tsx`, `accountWallet.ts`, `components/UnlockWallet.tsx`):**
  - Khóa riêng (`privateKey`) **không bao giờ** lưu vào `localStorage` hay `sessionStorage`; nó chỉ tồn tại trong closure của `accountWallet()`.
  - Khi tải lại trang, `App.tsx` gọi `GET /me` để khôi phục phiên từ cookie; ở lần ký giao dịch hoặc ký EIP-712 đầu tiên sau reload, `accountWallet` mở hộp thoại `UnlockWallet` yêu cầu nhập lại mật khẩu để gọi `POST /auth/unlock`.
- **Gửi giao dịch an toàn (`chain.ts`):**
  - Hàm `send()` thực hiện tuần tự 4 bước (`TxStage`): (ở local demo tự gọi `/wallet/local-gas`) → `checking` (`simulateContract` kết hợp `contractErrorAbi` để dịch lỗi custom error thành thông điệp tiếng Anh dễ hiểu) → `signing` (ký và gửi qua `createWalletClient`) → `confirming` (`waitForTransactionReceipt`) → `done` / `failed`.
  - Hàm `signVote()` ký thông điệp EIP-712 cho tính năng bỏ phiếu không tốn gas qua `/relay/vote`.

### 6.2. Định tuyến & Các màn hình (`Workspace.tsx`, `pages/`)

| Đường dẫn | Component | Chức năng |
| --- | --- | --- |
| `/audit/:address?` (chưa đăng nhập) | `AuditGate.tsx` → `pages/Audit.tsx` | Trang kiểm toán công khai, nhập địa chỉ quỹ để chạy `auditFund()` trực tiếp qua RPC. |
| `/` | `pages/Home.tsx` (`Home`) | Danh sách quỹ hoạt động & bản nháp, lọc theo trạng thái/tổ chức, đọc số dư và số đề xuất mở từ on-chain. |
| `/create` | `pages/Home.tsx` (`CreateDraft`) | Tạo bản nháp quỹ mới (gắn tổ chức nếu là admin). |
| `/tasks` | `pages/Tasks.tsx` + `components/Inbox.tsx` | Tổng hợp công việc cần xử lý trên mọi quỹ: yêu cầu chờ duyệt/cần sửa, đề xuất chờ bỏ phiếu, đề xuất chờ thực thi, báo cáo kết quả còn thiếu. |
| `/friends` | `pages/Friends.tsx` | Tìm kiếm theo username, quản lý bạn bè và hộp thư lời mời vào quỹ (`FundInvitations`). |
| `/organizations` | `pages/Organizations.tsx` | Danh sách tổ chức và tạo tổ chức mới. |
| `/organizations/:id` | `pages/Organizations.tsx` (`OrganizationPage`) | Quản lý thành viên tổ chức, tạo link mời và xem các quỹ thuộc tổ chức. |
| `/organization-invites/:token` | `pages/Organizations.tsx` (`OrganizationInvite`) | Chấp nhận lời mời vào tổ chức. |
| `/draft/:id` | `pages/Draft.tsx` (`DraftPage`) | Thiết lập quỹ nháp: mời approver (qua link hoặc bạn bè), chọn ngưỡng duyệt, chỉnh `PolicyEditor`, khóa & triển khai `TreasuryFactory.createFund()`. |
| `/invite/:token` | `pages/Draft.tsx` (`InvitePage`) | Chấp nhận lời mời làm approver của bản nháp. |
| `/fund/:address` | `pages/Fund.tsx` (`FundPage`) | Trang trung tâm của quỹ: tổng quan số dư, nạp tUSD (`TestFunding`), quyên góp (`contribute`), tab `Requests`, tab `Activity` (lịch sử + biểu đồ `Report` + xuất CSV), quản trị approver/ngưỡng/chính sách, mời bạn làm thành viên, xác minh quỹ. |
| `/fund/:address/proposal/:id` | `pages/Proposal.tsx` (`ProposalPage`) | Chi tiết đề xuất on-chain: kiểm chứng `requestHash` khớp với request gốc, bỏ phiếu (trực tiếp hoặc qua relayer), `queue`, `veto`, `cancel`, `execute`, và quản lý chứng từ (`EvidencePanel`). |
| `/requests/:id` | `pages/Requests.tsx` (`RequestPage`) | Chi tiết yêu cầu chi: xem/sửa nội dung, bình luận, duyệt (`ready`/`changes_requested`/`declined`), đưa lên on-chain bằng `createRequestProposal` + `/requests/:id/link`, và gửi báo cáo kết quả sau giải ngân. |

### 6.3. Các Component & Tiện ích chính (`apps/web/src/`)

- **Components (`components/`):** `Layout.tsx` (khung điều hướng + tài khoản), `PolicyEditor.tsx` (chọn preset hoặc tùy chỉnh policy), `Evidence.tsx` (tải lên/neo hash/kiểm chứng tệp chứng từ), `Report.tsx` (biểu đồ đóng góp/số dư & xuất CSV), `TestFunding.tsx` (mô phỏng thẻ demo nạp tUSD), `Inbox.tsx` (danh sách tác vụ), `FundMemberList.tsx`, `FundFriendInvites.tsx`, `FundInvitations.tsx`, `AuditFundPicker.tsx`, `UnlockWallet.tsx`, `PasswordInput.tsx`, `Breadcrumbs.tsx`, `FieldError.tsx`, `BrandMark.tsx`, `FundArt.tsx`, `WorkspaceIcon.tsx`, `MemberCount.tsx`.
- **Tiện ích (`src/`):** `ui.tsx` (`Notice`, `TxProgress`, `CopyButton`, `ExplorerLink`, `AddressDetails`, `ConfirmHost`), `confirm.ts` (hộp thoại xác nhận bất đồng bộ), `hooks.ts` (`useAutoRefresh`), `proposalData.ts` (đọc hàng loạt đề xuất theo trang), `proposalText.ts` (mô tả đề xuất dễ hiểu), `friendships.ts` (hook & API bạn bè), `credentialValidation.ts`, `fundDisplayName.ts`, `clipboard.ts`.

---

## 7. Luồng nghiệp vụ cốt lõi (End-to-End Flows)

### 7.1. Luồng Tạo và Kích hoạt quỹ V2

```mermaid
sequenceDiagram
  actor Owner as Người tạo quỹ
  actor Approver as Người duyệt #2
  participant Web as Frontend (DraftPage)
  participant API as Backend (drafts.ts)
  participant Chain as TreasuryFactory

  Owner->>API: POST /drafts (tên, mô tả, thời hạn phiếu, policy)
  Owner->>API: POST /drafts/:id/invites (hoặc /friend-invites)
  Approver->>API: POST /invites/:token/accept (hoặc PATCH /fund-friend-invites/:id)
  Owner->>API: PATCH /drafts/:id/threshold & /policy
  Owner->>Web: Nhấn "Activate fund"
  Web->>API: POST /drafts/:id/activation (khóa bản nháp, nhận activationToken)
  Web->>Chain: createFund(name, members, threshold, votingDuration, policy)
  Chain-->>Web: Receipt + Event FundCreated(fundAddress)
  Web->>API: POST /drafts/:id/deployed (fundAddress, txHash, activationToken)
  API->>Chain: verifyFundDeployment() kiểm tra receipt & thông số contract
  API-->>Web: status: "active" (quỹ chuyển sang hoạt động)
```

### 7.2. Luồng Yêu cầu chi → Phê duyệt On-chain → Giải ngân & Báo cáo

```mermaid
sequenceDiagram
  actor Member as Thành viên quỹ
  actor Approver as Người duyệt chi
  participant API as Backend (requests.ts)
  participant Chain as CommunityTreasury

  Member->>API: POST /funds/:address/requests (tính SHA-256 digest v1)
  Note over Member,Approver: Thảo luận (POST /comments), yêu cầu sửa (changes_requested) & cập nhật (PATCH -> digest v2)
  Approver->>API: POST /requests/:id/review (status: "ready")
  Approver->>Chain: createRequestProposal(recipient, amount, title, digest)
  Chain-->>Approver: ProposalCreated(id) + requestHash[id] = digest
  Approver->>API: POST /requests/:id/link (xác minh khớp on-chain -> status: "linked")
  Note over Approver,Chain: Các Approver bỏ phiếu (vote hoặc voteBySig qua Relayer)
  Approver->>Chain: queue(id) (nếu có timelock) -> chờ hết hạn -> execute(id)
  Chain-->>Member: Chuyển tUSD tới recipient (ProposalExecuted)
  Member->>API: POST /requests/:id/result (báo cáo kết quả sau khi state == Executed)
```

---

## 8. Scripts vận hành, Kiểm thử & Triển khai

### 8.1. Các lệnh thường dùng

| Lệnh | Script chạy | Mục đích |
| --- | --- | --- |
| `pnpm demo` | `scripts/demo.mjs` | Khởi động Anvil (giữ state qua `anvil-state.mjs`), build & deploy V2 contracts nếu có thay đổi, chạy Backend (`3001`) + Vite Web (`5173`). |
| `pnpm demo:share` / `share.cmd` | `scripts/share.mjs` | Chạy demo cục bộ ở chế độ `DEMO_SHARE=1` qua VS Code Port Forwarding (port `3001`) để chia sẻ link HTTPS. |
| `pnpm demo:stop` | `scripts/demo-stop.mjs` | Dừng các tiến trình demo đang giữ cổng. |
| `pnpm demo:reset` | `scripts/demo-reset.mjs` | Xóa sạch dữ liệu demo cục bộ (`.demo/`). |
| `pnpm check` / `check.cmd` | `scripts/check.mjs` | Chạy toàn bộ pipeline kiểm tra cục bộ: build shared → typecheck (shared/backend/web) → ESLint → `forge fmt --check` → Prettier → tests (shared, backend, web, anvil-state, contracts) → build backend & web. |
| `pnpm test:contracts` | `scripts/forge.mjs test` | Chạy toàn bộ test Foundry (tự phát hiện `forge`/`solc` trong `.tools/` trên Windows). |
| `pnpm test:local` | `scripts/demo.mjs --smoke` | Chạy smoke test V2 đầu-cuối trên chuỗi Anvil cục bộ. |
| `pnpm test:ui` | `scripts/ui-test.mjs` | Chạy kiểm thử trình duyệt thật (`apps/web/e2e/auth.test.mjs` & `v2.test.mjs`) trên demo đang chạy, lưu ảnh chụp màn hình tại `.demo/screens-v2/`. |
| `pnpm verify:fund <addr>` | `apps/backend/scripts/verify-fund.ts` | Kiểm chứng độc lập một địa chỉ quỹ trực tiếp từ RPC. |

### 8.2. Biến môi trường chính

- **Backend (`apps/backend/.env`):**
  - `DEMO_LOCAL=1`: Bật chế độ local demo (PGlite + Anvil).
  - `DEMO_SHARE=1`: Bật chế độ chia sẻ qua VS Code Dev Tunnels (đi kèm `SERVE_WEB=1` & `NODE_ENV=production`).
  - `SERVE_WEB=1`: Phục vụ luôn frontend đã build (`apps/web/dist`) trên cùng origin với API.
  - `DATABASE_URL`: Chuỗi kết nối PostgreSQL (bắt buộc khi không chạy `DEMO_LOCAL=1`).
  - `RPC_URL`: URL JSON-RPC (mặc định `http://127.0.0.1:8545` ở local hoặc `https://sepolia.base.org`).
  - `FACTORY_ADDRESS`: Địa chỉ `TreasuryFactory` đã triển khai.
  - `WEB_ORIGIN`: Origin frontend được phép cho CORS & CSRF guard.
  - `RELAYER_PRIVATE_KEY`: Khóa riêng ví sponsor trả gas cho `voteBySig()` và cấp `tUSD` qua `TreasuryTestUSD.credit()` (bắt buộc khớp `TreasuryTestUSD.issuer()` trên testnet).
- **Frontend (`apps/web/.env`):**
  - `VITE_RPC_URL`: URL JSON-RPC dùng trên trình duyệt (ở chế độ share trỏ về `/rpc` cùng origin).
  - `VITE_API_URL`: URL backend (bỏ trống khi chạy cùng origin với `SERVE_WEB=1`).
  - `VITE_DEMO_LOCAL=1`: Báo cho frontend dùng mạng Anvil (`31337`), polling nhanh `300ms` và tự động gọi `/wallet/local-gas`.

### 8.3. CI/CD & Hạ tầng

- **GitHub Actions (`.github/workflows/ci.yml`):** Gồm 2 job chạy trên push `main` và pull request:
  1. `check`: Cài Foundry `v1.8.1`, Node theo `.nvmrc`, chạy `pnpm check` và `pnpm test:local`.
  2. `ui`: Khởi động `pnpm demo`, chờ sẵn sàng (`scripts/wait-for-demo.mjs`), chạy `pnpm test:ui` với Chrome và tải ảnh chụp màn hình lên artifact.
- **Triển khai công khai (`render.yaml`):** Chạy một dịch vụ Node duy nhất (`SERVE_WEB=1`) phục vụ cả API và SPA frontend cùng origin để giữ session cookie hoạt động ổn định, kết nối PostgreSQL ngoài và Base Sepolia.
- **Database cục bộ (`infra/docker-compose.dev.yml`):** Cung cấp PostgreSQL 17 Alpine tại `127.0.0.1:5432` cho phát triển ngoài chế độ PGlite.
