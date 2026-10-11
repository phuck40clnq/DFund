# 20 — Kiến trúc tổng thể

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Kiểu kiến trúc (modular monolith + contract làm thẩm quyền) là **DECIDED**; công nghệ cụ thể là PROPOSED |
| Quyết định | [ADR-001](../adr/ADR-001-architecture.md), [ADR-002](../adr/ADR-002-onchain-offchain-boundary.md), [ADR-006](../adr/ADR-006-contract-topology.md), [ADR-007](../adr/ADR-007-read-model-and-indexing.md), [ADR-010](../adr/ADR-010-wallet-auth-gas.md), [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [21 Tin cậy và ranh giới](21-trust-and-boundaries.md), [41 Backend](../offchain/41-backend.md), [47 Frontend](../offchain/47-frontend.md), [70 Môi trường](../operations/70-environments-and-deployment.md) |

## 1. Ngữ cảnh hệ thống (C4 mức 1)

```mermaid
flowchart LR
    U["Người dùng<br/>(thành viên, người tạo quỹ)"]
    O["Người ngoài<br/>(người ủng hộ, người kiểm chứng)"]
    DF["Hệ thống DFund<br/>(web app + backend)"]
    CH[("Chuỗi EVM: Base<br/>FundFactory, CommunityFund")]
    PV["Privy<br/>đăng nhập + ví nhúng"]
    PM["Hạ tầng tài trợ gas<br/>(paymaster, bundler)"]
    AS["Nhà phát hành tài sản<br/>(Circle: USDC)"]
    EM["Dịch vụ email"]
    EX["Block explorer<br/>(BaseScan)"]

    U -- "dùng qua trình duyệt" --> DF
    U -- "đăng nhập, ký" --> PV
    PV -- "giao dịch đã ký" --> PM
    PM -- "gửi lên chuỗi" --> CH
    DF -- "đọc trạng thái, sự kiện" --> CH
    DF -- "gửi thông báo" --> EM
    EM -- "email" --> U
    O -- "kiểm chứng độc lập" --> EX
    O -- "trang /audit (không cần đăng nhập)" --> DF
    EX -- "đọc" --> CH
    AS -. "phát hành token, có thể chặn địa chỉ" .-> CH
```

Điểm mấu chốt: mũi tên duy nhất **ghi** vào chuỗi đi từ ví của người dùng (qua Privy và hạ tầng tài trợ gas). Hệ thống DFund chỉ **đọc** chuỗi.

## 2. Các container (C4 mức 2)

```mermaid
flowchart TB
    subgraph Browser["Trình duyệt của người dùng"]
        WEB["Web app (SPA)<br/>React + Vite<br/>đọc chuỗi trực tiếp, xin chữ ký"]
        SDK["Privy SDK<br/>ví nhúng EIP-7702"]
    end

    subgraph Server["Hạ tầng DFund (tập trung, KHÔNG có quyền với tiền)"]
        API["api<br/>HTTP JSON /api/v1"]
        IDX["indexer<br/>chuỗi → bảng chain_*"]
        WRK["worker<br/>thông báo, email, nhắc việc, dọn dẹp"]
        DB[("PostgreSQL<br/>APP + DERIVED")]
        OBJ[("Kho tệp S3/R2<br/>chứng từ, ảnh")]
    end

    subgraph Chain["Chuỗi (thẩm quyền duy nhất với tiền)"]
        FAC["FundFactory"]
        FUND["CommunityFund (mỗi quỹ một bản)"]
        TOK["Tài sản ERC-20<br/>USDC / TestUSD"]
    end

    RPC["Nhà cung cấp RPC<br/>(chính + dự phòng)"]

    WEB -- "REST + Bearer token" --> API
    WEB -- "eth_call, multicall" --> RPC
    WEB -- "yêu cầu ký" --> SDK
    SDK -- "giao dịch đã ký" --> RPC
    API --> DB
    API -- "URL ký sẵn" --> OBJ
    IDX -- "getLogs, getBlock" --> RPC
    IDX --> DB
    WRK --> DB
    WRK -- "email" --> EMAIL["Dịch vụ email"]
    RPC --> Chain
    FAC -- "new" --> FUND
    FUND -- "SafeERC20" --> TOK
```

| Container | Trách nhiệm | KHÔNG chịu trách nhiệm | Mức tin cậy |
|---|---|---|---|
| `FundFactory` | Kiểm tra tài sản và người tạo; tạo quỹ; ghi `isFund`; phát `FundCreated` | Bất kỳ quyền nào với quỹ đã tạo | Thẩm quyền |
| `CommunityFund` | Giữ tiền; thành viên; đơn vị sở hữu; đề xuất; phiếu; thời gian chờ; thực thi; rời quỹ; giải thể | Tên người, hồ sơ, lời mời, thông báo | Thẩm quyền |
| Web app | Giao diện; xây giao dịch; mô phỏng; xác nhận trước khi ký bằng dữ liệu chuỗi; theo dõi giao dịch; kiểm tra chứng từ; trang `/audit` | Quyết định bất cứ điều gì về tiền | Người dùng tin để **hiển thị** (TH-31) |
| Privy SDK | Đăng nhập; tạo và bảo vệ khóa; ký; gửi qua hạ tầng tài trợ | | Bên thứ ba được tin |
| `api` | Xác thực token; người dùng; liên kết ví; bản nháp; lời mời; API đọc trên mô hình đọc; hồ sơ; chứng từ (URL ký sẵn); thông báo trong app | Tạo đề xuất, bỏ phiếu, góp, thực thi; giữ khóa thành viên | Không tin với tiền; tin với dữ liệu off-chain |
| `indexer` | Đọc sự kiện từ factory và quỹ chính danh; chiếu vào `chain_*`; phát hiện reorg; dừng khi gặp lỗi | Là nguồn sự thật | Chỉ dữ liệu phái sinh |
| `worker` | Biến sự kiện đã index thành thông báo; gửi email; nhắc hạn; dọn dữ liệu hết hạn | Thao tác thay người dùng | Không tin với tiền |
| PostgreSQL | Dữ liệu APP (thẩm quyền cho sự thật off-chain) + DERIVED | Sự thật về tiền | Xem [42](../offchain/42-data-model.md) |
| Kho tệp | Tệp chứng từ (riêng tư), ảnh đại diện và ảnh bìa | | Toàn vẹn kiểm bằng mã băm on-chain |

## 3. Ba tiến trình, một codebase

Backend là **modular monolith** (DECIDED): một codebase TypeScript, một CSDL, ba entrypoint chạy thành ba tiến trình riêng.

| Tiến trình | Số bản chạy | Ghi vào | Đọc từ | Ghi chú |
|---|---|---|---|---|
| `api` | 1..n (không trạng thái) | bảng APP | APP + DERIVED | Mở rộng ngang được |
| `indexer` | **đúng 1** (khóa advisory của Postgres) | chỉ bảng DERIVED | chuỗi + DERIVED | Hai bản cùng chạy sẽ chờ khóa, không ghi đè nhau |
| `worker` | 1..n (hàng đợi job đảm bảo một job một người chạy) | bảng APP (thông báo, outbox) | APP + DERIVED | Hàng đợi job dựa trên Postgres (ADR-012) |

Quy tắc phụ thuộc giữa các module bên trong nằm ở [41 Backend](../offchain/41-backend.md) §2.

## 4. Luồng chính

### 4.1 Ghi: bỏ phiếu (backend không tham gia)

```mermaid
sequenceDiagram
    autonumber
    actor M as Thành viên
    participant W as Web app
    participant R as RPC
    participant P as Privy (ví nhúng)
    participant G as Tài trợ gas
    participant C as CommunityFund
    participant I as Indexer
    participant A as api

    M->>W: Bấm "Đồng ý"
    W->>R: đọc getProposal(id), state(id), voteOf(id, me), isMember(me)
    R-->>W: dữ liệu chuỗi
    W->>M: Hộp xác nhận (dữ liệu từ chuỗi)
    M->>W: Xác nhận
    W->>R: mô phỏng vote(id, true)
    W->>P: yêu cầu ký vote(id, true)
    P->>M: xác nhận của Privy
    P->>G: lời gọi đã ký (EIP-7702, sponsor)
    G->>C: gửi giao dịch
    C-->>C: kiểm tra lại mọi luật, ghi phiếu, phát VoteCast
    W->>R: chờ biên nhận
    W->>M: "Đã ghi phiếu. Đang đồng bộ…"
    I->>R: getLogs (lô kế tiếp)
    I->>I: chiếu VoteCast vào chain_votes
    W->>A: GET đề xuất (đọc lại tới khi syncedBlock ≥ block của giao dịch)
    A-->>W: dữ liệu đã đồng bộ
```

### 4.2 Đọc

- **Danh sách, lịch sử, tên, báo cáo, việc cần làm:** web → `api` → PostgreSQL. Mỗi phản hồi về dữ liệu chuỗi có khối `sync` ([44](../offchain/44-api.md) §1.6).
- **Giá trị trọng yếu** (số dư, trạng thái đề xuất trước khi thao tác, màn hình xác nhận, tab "Xác minh", trang `/audit`): web → RPC trực tiếp.

### 4.3 Tạo quỹ (bản nháp → triển khai → liên kết)

1. Người tạo `POST /drafts`, `POST /drafts/{id}/invites`, chia sẻ liên kết.
2. Người được mời `POST /invites/{token}/accept` (cần đã liên kết ví).
3. Người tạo `GET /drafts/{id}/deployment` để lấy **tham số chuẩn** của `createFund` (gồm `externalRef = mã bản nháp`).
4. Giao diện hiển thị thành viên (tên + địa chỉ đầy đủ) và luật; người tạo ký `createFund`.
5. Indexer thấy `FundCreated` → ghi `chain_funds`.
6. Liên kết bản nháp ↔ quỹ là **phái sinh**: phép nối `drafts.external_ref = chain_funds.external_ref` và người tạo khớp (INV-30). Không có API "báo đã triển khai".

Chi tiết từng luồng nghiệp vụ: [13 Luồng nghiệp vụ](../product/13-business-flows.md).

## 5. Triển khai (deployment view)

```mermaid
flowchart LR
    subgraph CDN["CDN tĩnh"]
        SPA["Web app đã build<br/>(HTML/JS/CSS bất biến theo bản)"]
    end
    subgraph Host["Nền tảng container"]
        A1["api"]
        I1["indexer"]
        W1["worker"]
    end
    PG[("Postgres có quản lý<br/>sao lưu, PITR")]
    S3[("Kho tệp S3/R2")]
    MON["Giám sát<br/>lỗi, uptime, log"]

    SPA -->|"HTTPS"| A1
    A1 --> PG
    I1 --> PG
    W1 --> PG
    A1 --> S3
    A1 --> MON
    I1 --> MON
    W1 --> MON
```

| Thành phần | Yêu cầu | Lựa chọn đề xuất (PROPOSED, ADR-012) |
|---|---|---|
| Web | Tĩnh, HTTPS, header bảo mật (CSP), phiên bản bất biến | Cloudflare Pages hoặc Vercel |
| Backend | Container, 3 tiến trình, biến môi trường bí mật, health check | Fly.io / Render / Railway |
| CSDL | PostgreSQL ≥ 16, sao lưu hằng ngày, khôi phục theo thời điểm 7 ngày | Neon / Supabase / dịch vụ Postgres của nền tảng |
| Kho tệp | API S3, bucket riêng tư, URL ký sẵn | Cloudflare R2 |
| Email | API giao dịch, SPF/DKIM/DMARC | Resend hoặc Postmark |
| RPC | Có khóa, giới hạn theo origin cho frontend, một nhà cung cấp dự phòng | Alchemy + RPC công khai của Base làm dự phòng |
| Giám sát | Theo dõi lỗi frontend/backend, uptime, log có cấu trúc | Sentry + một dịch vụ uptime |

Web và API có thể cùng hoặc khác origin. Vì xác thực dùng Bearer token chứ không dùng cookie ([40](../offchain/40-auth-wallet-gas.md) §3), cả hai cách đều không cần chống CSRF; CORS chỉ cho phép origin của web.

## 6. Môi trường

| Môi trường | Chuỗi | Dùng cho | Tài sản | Đăng nhập/ký |
|---|---|---|---|---|
| `local` | Anvil 31337 | Phát triển, demo không cần mạng | TestUSD | DevAuth + DevSigner |
| `ci` | Anvil 31337 | Test tự động, E2E | TestUSD | DevAuth + DevSigner |
| `staging` | Base Sepolia 84532 | Kiểm tra trước khi phát hành | USDC testnet + TestUSD | Privy (app staging) |
| `beta` | Base Sepolia 84532 | Người dùng thật, tiền thử nghiệm | USDC testnet | Privy (app production) |
| `mainnet` | Base 8453 | **Chỉ sau cổng mainnet** ([72](../operations/72-mainnet-gate.md)) | USDC | Privy |

Chi tiết cấu hình, tham số factory theo mạng và quy trình triển khai: [70](../operations/70-environments-and-deployment.md).

## 7. Công nghệ (PROPOSED)

| Phần | Lựa chọn | Lý do chính |
|---|---|---|
| Contract | Solidity 0.8.30, OpenZeppelin v5, Foundry (forge, anvil, cast) | Chuẩn EVM; fuzz và invariant test sẵn có |
| Phân tích tĩnh | Slither + Aderyn | Hai bộ phân tích bổ sung nhau |
| Thư viện chuỗi | viem (backend và web), wagmi (React) | ABI có kiểu; dùng chung hai phía |
| Backend | Node.js LTS, TypeScript strict, Fastify, zod | Một ngôn ngữ toàn stack; kiểm tra đầu vào chặt |
| CSDL | PostgreSQL ≥ 16, Drizzle ORM + drizzle-kit (migration tiến) | SQL minh bạch; `NUMERIC(78,0)` cho `uint256` |
| Hàng đợi job | pg-boss (trên Postgres) | Không thêm Redis hay message broker |
| Frontend | React, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS + shadcn/ui | SPA phía sau đăng nhập, không cần SSR |
| Ví và đăng nhập | Privy (Google, email; ví nhúng EIP-7702; tài trợ gas) | ADR-010 |
| Test | forge, Vitest, Testcontainers (Postgres), Playwright | [60](../quality/60-testing.md) |
| Monorepo | pnpm workspaces | Chia sẻ ABI, manifest, kiểu |
| CI | GitHub Actions | |

## 8. Cấu trúc repo đích

```
/
├── contracts/               Foundry: src/, test/ (unit, state, invariant, adversarial), script/
├── apps/
│   ├── backend/             src/modules/<module>/, src/entrypoints/{api,indexer,worker}.ts, migrations/
│   └── web/                 src/app/, src/features/<feature>/, src/chain/, src/ui/
├── packages/
│   └── shared/              abi/ (sinh từ build contract), deployments/ (manifest), chain/, schemas/ (zod dùng chung), money/
├── docs/                    bộ tài liệu này
└── infra/                   docker-compose cho local (Postgres, MinIO), cấu hình triển khai
```

`packages/shared` là nơi **duy nhất** chứa ABI và địa chỉ contract. Không ai được chép tay địa chỉ hay ABI vào code ứng dụng.

## 9. Manifest triển khai và phiên bản

```json
{
  "chains": {
    "84532": {
      "name": "base-sepolia",
      "explorer": "https://sepolia.basescan.org",
      "factories": [
        {
          "version": 1,
          "address": "0x…",
          "deployBlock": 0,
          "deployTx": "0x…",
          "gitCommit": "…",
          "params": { "minVotingPeriod": 60, "minExecutionWindow": 60, "minTimelock": 60, "recoveryDelay": 3600, "maxBalance": "115792…" },
          "assets": [{ "address": "0x…", "symbol": "USDC", "decimals": 6 }],
          "status": "active"
        }
      ]
    }
  }
}
```

- Mỗi mạng có thể có nhiều factory (nhiều `version`). Chỉ một factory ở trạng thái `active` (dùng để tạo quỹ mới); các factory cũ ở `legacy` vẫn được index.
- Manifest có JSON Schema trong `packages/shared` và được kiểm tra trong CI: `assets[].decimals` phải khớp `decimals()` on-chain; `params` phải khớp hàm đọc của factory.
- Phiên bản ứng dụng (web, backend) dùng semver; phiên bản factory là số nguyên tăng dần. Ứng dụng phiên bản X phải đọc được mọi phiên bản factory có trong manifest.

## 10. Vấn đề xuyên suốt

| Vấn đề | Cách làm |
|---|---|
| Cấu hình | Biến môi trường, kiểm tra bằng zod khi khởi động; thiếu là dừng ngay ([41](../offchain/41-backend.md) §6) |
| Bí mật | Không bao giờ vào repo. Danh sách ở [21](21-trust-and-boundaries.md) §5 |
| Log | JSON có cấu trúc (pino), mỗi dòng có `requestId`. Không ghi token, chữ ký, email, nội dung tệp |
| Lỗi | Mã lỗi có kiểu xuyên suốt ([44](../offchain/44-api.md) §2); lỗi contract dịch sang thông điệp ([33](../onchain/33-events-and-errors.md) §2) |
| Thời gian | Thời gian chuỗi cho trạng thái đề xuất; đồng hồ máy chủ chỉ cho thứ off-chain (lời mời, nonce, nhắc việc) |
| Tiền | Số nguyên đơn vị gốc ở mọi tầng (INV-27) |
| Địa chỉ | Chữ thường trong CSDL; EIP-55 trong API và giao diện |
| Ngôn ngữ | Giao diện tiếng Việt (tiếng Anh ở bản mở rộng); mã, định danh, log bằng tiếng Anh |

## 11. Định hướng tiến hóa (dài hạn, sơ bộ)

Kiến trúc này cố ý để sẵn các điểm mở rộng sau, để đi xa mà không phải thiết kế lại phần lõi:

| Hướng | Điểm mở rộng đã có | Điều kiện trước khi làm |
|---|---|---|
| **Mainnet với USDC thật** | Factory có tham số theo mạng, trần số dư, manifest đa chuỗi | Qua toàn bộ cổng mainnet [72](../operations/72-mainnet-gate.md) |
| **Thêm tài sản** (ví dụ EURC) | Danh sách tài sản trong factory; manifest | Factory phiên bản mới; tài sản đạt tiêu chí ADR-008 |
| **Nạp/rút tiền pháp định** (VND ↔ stablecoin) | Đặt ở **rìa**: đối tác có giấy phép giao token vào ví thành viên; khoản chi trả tới địa chỉ nạp của đối tác. Contract không đổi | Ý kiến pháp lý; đối tác có giấy phép; mainnet |
| **Ví ngoài** (MetaMask, WalletConnect) | Contract không phụ thuộc loại ví; bộ chuyển đổi ký ở frontend | Không cần đổi contract |
| **Quỹ từ thiện công khai** | Phần chung tách khỏi vốn thành viên; `donate()`; trang quỹ công khai | Chế độ "không hoàn khi rời" cần factory phiên bản mới |
| **Ứng dụng di động** | API ổn định, PWA trước | Đánh giá nhu cầu sau khi có người dùng |
| **Thông báo đa kênh** (Zalo, Telegram, web push) | Worker + bảng thông báo theo kênh | Không cần đổi lõi |
| **Quỹ của tổ chức** (CLB lớn, hội nhóm) | Chính sách nhiều tầng; tối đa 20 thành viên mỗi quỹ | Nâng `MAX_MEMBERS` cần factory mới và đánh giá gas |
| **Tự động thực thi** (keeper không có quyền) | `execute` mở cho mọi người, kết quả đã cố định | Cần ADR riêng, vì nó đưa một tiến trình vào đường ghi (dù không có quyền) |
| **Bộ SDK / giao thức mở** | Đặc tả sự kiện ổn định, `/audit` độc lập | Sau khi đặc tả contract đóng băng và được kiểm toán |
| **Indexer bằng framework** (Ponder…) | Đặc tả phép chiếu độc lập với cài đặt ([43](../offchain/43-indexer.md)) | Nếu số phiên bản factory và loại sự kiện tăng nhiều |

Ngoài phạm vi trong mọi giai đoạn đang thấy trước: phát hành token riêng, DeFi (cho vay, sinh lãi), cầu nối đa chuỗi, NFT, tự vận hành hạ tầng account abstraction, microservices. Lý do ở [00 Tổng quan](../00-overview.md) §6.

## 12. Đồng thuận và mức độ phi tập trung

### 12.1 DFund "ngang hàng" ở đâu

| Khía cạnh | DFund | Ghi chú |
|---|---|---|
| **Quyền với tiền** | Ngang hàng: thành viên kiểm soát tiền trực tiếp với nhau qua contract; không có người giữ tiền trung gian | Đây là mục tiêu của sản phẩm |
| **Trạng thái dùng chung và đồng thuận** | Do blockchain công khai cung cấp: Base (rollup OP Stack) sắp xếp giao dịch và đăng dữ liệu lên Ethereum; Ethereum đạt đồng thuận bằng Proof of Stake, chịu được node gian lận (lỗi Byzantine) | DFund **không** tự làm đồng thuận |
| **Mạng** | Không ngang hàng: trình duyệt nói chuyện với RPC và backend qua HTTPS; DFund không chạy node, không có giao thức gossip | |
| **Dịch vụ ứng dụng** | Tập trung, có chủ đích, và không có quyền với tiền ([21](21-trust-and-boundaries.md)) | |

### 12.2 Vì sao không tự xây mạng ngang hàng hay thuật toán đồng thuận (Raft, PBFT) (DECIDED)

1. **Raft giải bài toán khác.** Raft chịu được node *dừng* (crash fault), không chịu được node *nói dối* (Byzantine fault). Nó dành cho các máy cùng một chủ, tin nhau (ví dụ etcd). Bài toán của DFund là **những người không cần tin nhau** cùng giữ một quỹ.
2. **Cụm do DFund vận hành vẫn là tập trung.** Nếu nhóm DFund chạy mọi node, ai kiểm soát đa số node sẽ kiểm soát tiền. Đó chính là "backend có quyền với tiền", trái với nguyên tắc gốc.
3. **Chống gian lận thật cần nhiều bên độc lập.** Muốn chịu lỗi Byzantine phải dùng PBFT/Tendermint với nhiều tổ chức độc lập chạy node, tức là tự xây một blockchain. Việc này bị loại khỏi phạm vi từ đầu (ADR-001, quyết định 2) và kém an toàn hơn nhiều so với việc dùng Ethereum.
4. **Nhu cầu sẵn sàng của backend không cần đồng thuận phân tán.**
   - `api` không giữ trạng thái nên chạy nhiều bản được.
   - `indexer` chạy đúng một bản nhờ khóa advisory của PostgreSQL (một dạng bầu leader đơn giản).
   - Dữ liệu được PostgreSQL có quản lý nhân bản và sao lưu.
   - Mất toàn bộ backend không ảnh hưởng tới tiền.

### 12.3 Cách giảm phụ thuộc vào DFund có ý nghĩa thật

| Bước | Giảm rủi ro nào | Mức |
|---|---|---|
| Trang `/audit` và `verify:fund` chạy chỉ với RPC, cho phép người dùng chọn RPC của riêng mình | Backend nói dối (TH-24) | Lõi |
| Mã nguồn mở cho indexer và web; ai cũng tự chạy được | Phụ thuộc hạ tầng DFund | Mở rộng |
| Đưa web lên IPFS và công bố mã băm của mỗi bản phát hành | Hosting giao diện bị chiếm (TH-31) | Mở rộng |
| Hỗ trợ ví ngoài (MetaMask, WalletConnect) | Phụ thuộc Privy (TH-34) | Mở rộng |
| Người dùng kiểm chứng bằng light client hoặc node riêng | Phụ thuộc nhà cung cấp RPC | Tương lai |
