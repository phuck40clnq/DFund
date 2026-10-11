# 70 — Môi trường và triển khai

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Tham số mainnet là Q-07, chốt ở cổng mainnet |
| Quyết định | [ADR-005](../adr/ADR-005-testnet-first.md), [ADR-009](../adr/ADR-009-production-and-mainnet-gate.md), [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [20](../architecture/20-system-architecture.md) §6 §9, [41](../offchain/41-backend.md) §6, [72 Cổng mainnet](72-mainnet-gate.md) |

Tài liệu này là **nguồn duy nhất** cho tham số theo từng mạng và cho quy trình triển khai.

## 1. Môi trường

| | `local` | `ci` | `staging` | `beta` | `mainnet` |
|---|---|---|---|---|---|
| Mục đích | Phát triển, demo không cần mạng | Test tự động | Kiểm tra bản sắp phát hành | Người dùng thật, tiền thử nghiệm | Tiền thật, **chỉ sau cổng** |
| Chuỗi | Anvil 31337 | Anvil 31337 | Base Sepolia 84532 | Base Sepolia 84532 | Base 8453 |
| Factory | triển khai mỗi lần chạy | mỗi lần chạy | riêng của staging | riêng của beta | riêng |
| Tài sản | TestUSD | TestUSD | USDC testnet (Circle) + TestUSD | USDC testnet (Circle) | USDC |
| Đăng nhập / ký | DevAuth + DevSigner | DevAuth + DevSigner | Privy (app staging) | Privy (app production) | Privy (app production) |
| Gas | Anvil cấp sẵn | Anvil | tài trợ (Privy) | tài trợ (Privy) | tài trợ có giới hạn ([72](72-mainnet-gate.md)) |
| CSDL | Postgres trong Docker | Testcontainers | Postgres có quản lý (riêng) | Postgres có quản lý (riêng) | riêng |
| Kho tệp, email | MinIO, Mailpit (Docker) | bản giả | dịch vụ thật, bucket riêng | dịch vụ thật | dịch vụ thật |
| Domain | `localhost` | — | `staging.<domain>` | `<domain>` | `<domain>` |

Mỗi môi trường có cơ sở dữ liệu, bucket, ứng dụng Privy và khóa riêng. Không môi trường nào dùng chung bí mật với môi trường khác.

## 2. Chạy local

```
pnpm install
pnpm dev        # docker compose (Postgres 16, MinIO, Mailpit) + anvil + triển khai Multicall3, TestUSD, FundFactory
                # + ghi manifest local + migrate + api + indexer + worker + web
pnpm dev:reset  # xóa dữ liệu local (chuỗi Anvil, CSDL, kho tệp) rồi chạy lại
```

- Manifest `local` được sinh tự động và **không** commit.
- DevSigner cung cấp tối đa 10 tài khoản Anvil có tên (An, Bình, Chi, Dũng…); chuyển vai qua menu "Đổi người dùng" chỉ có trong bản build local.

## 3. Tham số factory theo mạng

| Tham số | `local` / `ci` | `staging` / `beta` (testnet) | `mainnet` (PROPOSED, Q-07) |
|---|---|---|---|
| `minVotingPeriod` | 60 giây | 60 giây | 3.600 giây (1 giờ) |
| `minExecutionWindow` | 60 giây | 60 giây | 86.400 giây (1 ngày) |
| `minTimelock` | 60 giây | 60 giây | 86.400 giây (1 ngày) |
| `recoveryDelay` | 120 giây | 3.600 giây (1 giờ) | 604.800 giây (7 ngày) |
| `maxBalance` | `2²⁵⁶ − 1` | `2²⁵⁶ − 1` | `10_000 × 10⁶` (10.000 USDC mỗi quỹ) lúc mở đầu |
| Tài sản | TestUSD | USDC testnet `0x036CbD53842c5426634e7929541eC2318f3dCF7e`; TestUSD chỉ ở staging | USDC chính thức trên Base |

- Tham số testnet nhỏ để demo và test được nhanh. Mẫu chính sách mà người dùng thấy vẫn dùng giá trị thực tế ([12](../product/12-business-rules.md) §11).
- Địa chỉ USDC testnet PHẢI được kiểm tra lại trên trang tài liệu của Circle và on-chain (`symbol`, `decimals = 6`, có `nonces()` và `DOMAIN_SEPARATOR()` cho EIP-2612) trong SP-03 trước khi đưa vào manifest.
- Mainnet: tăng `maxBalance` chỉ bằng factory phiên bản mới (tham số bất biến), sau khi có đủ bằng chứng vận hành.

## 4. Triển khai contract

### 4.1 Điều kiện

| Môi trường | Điều kiện |
|---|---|
| `staging` | Commit trên `main`; CI xanh |
| `beta` | Như trên + đặc tả contract đóng băng + rà soát bằng danh sách kiểm tra contract + danh sách kiểm tra testnet ([60](../quality/60-testing.md) §8.2) trên staging |
| `mainnet` | Toàn bộ [72](72-mainnet-gate.md) |

### 4.2 Quy trình

1. Tạo tag `contracts-vX.Y.Z` trên commit được duyệt.
2. Chạy script Foundry `script/DeployFactory.s.sol` với tham số trong `contracts/deploy/<env>.json`, ký bằng keystore mã hóa của người triển khai (K-01). Không bao giờ dùng khóa trong biến môi trường CI.
3. Xác minh mã nguồn trên BaseScan (`--verify`), đúng phiên bản trình biên dịch và cờ tối ưu.
4. Script ghi địa chỉ, tx hash, block, commit vào một mục manifest mới.
5. Mở PR cập nhật `packages/shared/deployments/manifest.json`. CI kiểm tra mục mới khớp chuỗi: mã on-chain trùng bản build từ tag; `VERSION()`, tham số, danh sách tài sản, `decimals` khớp. Người còn lại review (TH-66).
6. Sau khi merge: đặt factory mới `active`, factory cũ (nếu có) `legacy`. Indexer tự nhận factory mới từ manifest ([43](../offchain/43-indexer.md) §2).

### 4.3 Phiên bản factory

- Đổi bất kỳ thứ gì trong [30](../onchain/30-contract-spec.md)–[33](../onchain/33-events-and-errors.md) sau khi đóng băng ⇒ `VERSION` mới, factory mới. Quỹ cũ giữ nguyên luật cũ mãi mãi.
- Cùng mã, khác tham số mạng (ví dụ testnet và mainnet) ⇒ cùng `VERSION`, khác địa chỉ.
- Factory có lỗ hổng: đánh dấu `deprecated` trong manifest; giao diện chặn tạo quỹ mới bằng nó và hiển thị biểu ngữ hướng dẫn cho quỹ đang dùng ([71](71-operations-and-monitoring.md) RB-05).

## 5. Triển khai ứng dụng

```mermaid
flowchart LR
    PR["PR được merge vào main"] --> B["CI: build web + image backend<br/>(gắn commit SHA)"]
    B --> S["Tự động triển khai staging:<br/>migrate → api, indexer, worker → web"]
    S --> T["Kiểm tra testnet (60 §8.2)"]
    T --> TAG["Tạo tag vX.Y.Z"]
    TAG --> AP["Duyệt thủ công"]
    AP --> BETA["Triển khai beta: cùng image, cùng bundle"]
```

| Quy tắc | Nội dung |
|---|---|
| Bất biến theo phiên bản | Image backend và bundle web được build **một lần**; cùng một bản đi từ staging lên beta |
| Migration | Chạy trước khi khởi động `api` mới. Mỗi migration tương thích ngược với phiên bản ứng dụng ngay trước đó (mẫu mở rộng rồi thu hẹp: thêm cột trước, bỏ cột ở phát hành sau) |
| Quay lui | Triển khai lại image trước đó. Không chạy migration ngược |
| Mã băm bản build | Mỗi phát hành công bố SHA-256 của `index.html` và các bundle trong ghi chú phát hành (TH-31) |
| Cấu hình web | `VITE_*` đóng gói lúc build theo môi trường; không có bí mật trong bundle |

## 6. Bí mật và cấu hình

- Danh sách biến môi trường: [41](../offchain/41-backend.md) §6. Danh sách bí mật và người giữ: [21](../architecture/21-trust-and-boundaries.md) §5.
- Bí mật chỉ nằm trong kho bí mật của nền tảng hosting (và trong trình quản lý mật khẩu dùng chung của nhóm cho tài khoản dashboard). Không trong repo, image, log hay tin nhắn chat.
- Xoay vòng: mỗi 90 ngày cho K-02, K-05, K-06, K-07, K-08; ngay lập tức khi nghi lộ ([71](71-operations-and-monitoring.md) RB-06).
