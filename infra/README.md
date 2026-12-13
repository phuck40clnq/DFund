# Đưa DFund lên mạng thử Base Sepolia: sổ tay từng bước

Tài liệu này dành cho người chạy lệnh, kể cả người mới với blockchain. Mọi lệnh chạy ở **thư mục gốc repo**.
Base Sepolia (mã mạng `84532`) là **mạng thử**: ETH và tUSD ở đây không có giá trị. Script từ chối mọi mạng khác, kể cả mainnet.

| Phần | Làm gì                                                                                                  | Ai làm                                     |
| ---- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| B1   | Đưa két lên Base Sepolia, tạo một quỹ mẫu, công khai mã nguồn trên Basescan                             | Bạn chạy lệnh; session AI chỉ viết script  |
| P    | Đưa cả app lên mạng: trang web trên Cloudflare Pages, máy chủ trên Render, CSDL trên Supabase (ADR-014) | Bạn tạo tài khoản và chạy lệnh; làm sau B1 |

**Luật bí mật.** Khóa riêng (private key) chỉ nằm trong file `.env.deployer` trên máy bạn (Git bỏ qua) hoặc trong ô bí mật của dịch vụ hosting. Không dán khóa vào chat, PR, issue hay ảnh chụp màn hình. Session AI không giữ và không xin khóa nào.

---

## B1. Két lên Base Sepolia

### B1.0 Bạn cần chuẩn bị

| Thứ                            | Để làm gì                                           | Cách có                                                                                                              |
| ------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Foundry (`forge`, `cast`)      | Biên dịch két, verify mã                            | `curl -L https://foundry.paradigm.xyz \| bash`, rồi `foundryup`                                                      |
| Node 24 + pnpm                 | Chạy script                                         | Như khi chạy `pnpm demo`                                                                                             |
| Ví triển khai (K-01)           | Trả gas để triển khai                               | Lệnh ở B1.2 tạo giúp                                                                                                 |
| Địa chỉ ví faucet (K-11)       | Ví thử của máy chủ: phát tUSD thử, nhỏ giọt ETH thử | B1.2. B1 chỉ cần **địa chỉ**; khóa của ví này chỉ dùng khi đưa máy chủ lên mạng                                      |
| Một địa chỉ thành viên thứ hai | Quỹ mẫu cần ít nhất 2 thành viên                    | Địa chỉ MetaMask thử của bạn                                                                                         |
| Khóa API Etherscan V2          | Verify mã trên Basescan                             | Đăng ký miễn phí ở etherscan.io → API Keys. Một khóa dùng cho mọi mạng                                               |
| ETH thử cho ví triển khai      | Trả gas                                             | Faucet của Coinbase Developer Platform (tối đa 0,1 ETH mỗi 24 giờ) hoặc các faucet ở docs.base.org → Network Faucets |

**Cần bao nhiêu ETH thử.** Lượt thử trên bản sao Base Sepolia (ngày 12/12/2026) tốn **12,72 triệu gas** cho ba contract và quỹ mẫu. Giá gas Base Sepolia hôm đó là 0,006 gwei, tức khoảng **0,0001 ETH**. Script đòi số dư ít nhất `15 triệu gas × giá gas lúc chạy × 2`. Xin **0,01 ETH** là dư.

### B1.1 Biên dịch két

```sh
cd contracts && forge build && cd ..
```

### B1.2 Tạo hai ví thử, tách vai

1. Ví triển khai: `pnpm --filter @dfund/backend create:deployer`. Lệnh tạo file `.env.deployer` (quyền 600, Git bỏ qua) và in **địa chỉ**. Khóa không in ra màn hình.
2. Ví faucet của máy chủ: `cast wallet new`. Lệnh in `Address` và `Private key`.
   - Ghi **địa chỉ** vào `.env.deployer` ở bước B1.3.
   - Cất **khóa** vào trình quản lý mật khẩu. Chỉ dán khóa vào ô bí mật của dịch vụ hosting khi đưa máy chủ lên mạng. Không lưu khóa này trong repo.
3. Ví faucet PHẢI khác ví triển khai. Script từ chối nếu trùng.

### B1.3 Điền `.env.deployer`

Mở `.env.deployer`, chép các dòng trong [`infra/base-sepolia/deployer.env.example`](base-sepolia/deployer.env.example) vào **cuối file**, rồi điền `FAUCET_ADDRESS`, `SAMPLE_FUND_MEMBER`, `ETHERSCAN_API_KEY`.

### B1.4 Xin ETH thử cho ví triển khai

Dán **địa chỉ** ví triển khai (dòng `DEPLOYER_ADDRESS` trong `.env.deployer`) vào faucet, xin ETH Base Sepolia. Chờ 1–2 phút.

### B1.5 Kiểm tra trước, không gửi gì

```sh
pnpm --filter @dfund/backend deploy:check --deploy --rpc
```

Mọi dòng phải là `OK` và dòng cuối là `Ready to deploy`. Dòng `MISSING` nói rõ thiếu gì. Ví dụ RPC trỏ nhầm mạng:

```
MISSING RPC network: RPC points to Base mainnet (8453). DFund deploys only to Base Sepolia (84532), never to mainnet; nothing was sent
NOT READY: 1 problem(s). Nothing was deployed.
```

### B1.6 Triển khai

```sh
pnpm --filter @dfund/backend deploy:testnet
```

Script làm đúng thứ tự, mỗi bước xong là ghi ngay vào `deployments/base-sepolia.json`:

1. `TreasuryTestUSD` (tUSD thử), người phát tiền = `FAUCET_ADDRESS`;
2. `TreasuryFactory` (xưởng cũ, làm phao, máy chủ cần địa chỉ này ở `FACTORY_ADDRESS`);
3. `SharedFundFactory` (xưởng mới, `SHARED_FACTORY_ADDRESS`);
4. một quỹ mẫu `SharedFund`: 2 thành viên (ví triển khai + `SAMPLE_FUND_MEMBER`), cần 2/2 phiếu, bỏ phiếu 1 giờ, chờ 120 giây.

Nếu lệnh dừng giữa chừng (mất mạng, hết ETH), chạy lại đúng lệnh đó: bước đã xong được bỏ qua, không triển khai trùng. Khi file đã ghi `"status": "complete"`, script từ chối triển khai bộ thứ hai.

### B1.7 Công khai mã nguồn trên Basescan

```sh
pnpm --filter @dfund/backend exec tsx scripts/verify-contracts.ts
```

Script so mã trên chuỗi với bản build (bỏ qua ô `immutable`), rồi gọi `forge verify-contract` cho 4 contract. Khóa Etherscan chỉ đi qua biến môi trường, không hiện trong danh sách tiến trình. Basescan có thể cần vài phút mới thấy contract mới: nếu báo `FAILED`, chờ 2 phút rồi chạy lại. Xong, mở link in ra: tab **Contract** có dấu tích xanh "Source Code Verified".

Thử trước mà không cần khóa Etherscan: thêm `--dry-run`. Lệnh chỉ đọc chuỗi và dựng dữ liệu nguồn, không gửi gì lên Basescan.

### B1.8 Lưu kết quả

```sh
git add deployments/base-sepolia.json
git commit -m "chore(deploy): record Base Sepolia deployment"
```

File này chỉ có địa chỉ và mã giao dịch công khai, không có khóa. Điền slide giới hạn ([08](../docs/plan-1112/08-demo.md) §6 mục 4) bằng địa chỉ `sharedFactoryAddress` và link Basescan.

### B1.9 Tập trước trên máy (không cần ví thật, không tốn ETH)

Chạy cả B1 trên một bản sao Base Sepolia ở máy, bằng khóa thử công khai của Anvil (khóa này ai cũng biết, không bao giờ giữ tiền thật). Cổng 8645 không đụng cổng 8545 của `pnpm demo`.

```sh
anvil --port 8645 --fork-url https://sepolia.base.org &
export DEPLOY_RPC_URL=http://127.0.0.1:8645 DEPLOYMENT_FILE=/tmp/dfund-rehearsal.json
export DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export FAUCET_ADDRESS=0xa0Ee7A142d267C1f36714E4a8F75612F20a79720 SAMPLE_FUND_MEMBER=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
pnpm --filter @dfund/backend deploy:testnet
pnpm --filter @dfund/backend exec tsx scripts/verify-contracts.ts --dry-run
kill %1; unset DEPLOY_RPC_URL DEPLOYMENT_FILE DEPLOYER_PRIVATE_KEY FAUCET_ADDRESS SAMPLE_FUND_MEMBER
```

Biến trong shell được ưu tiên hơn `.env.deployer`, nên lượt tập không dùng ví thật của bạn. Nhớ `unset` trước khi làm B1.5.

---

## P. Cả app lên mạng (ADR-014)

Làm **sau B1**. Kết quả: một link `https://<tên>.pages.dev` để giáo viên tự mở, đăng ký, nhận ETH thử và tUSD thử, tạo quỹ, bỏ phiếu, và bấm sang Basescan xem giao dịch thật.

```
Trình duyệt ──► Cloudflare Pages (trang web, mở ngay)
   │              └─ Pages Function: mọi lời gọi API ──► Render (máy chủ API + indexer) ──► Supabase (PostgreSQL)
   └─ đọc chuỗi và gửi giao dịch đã ký thẳng tới RPC công khai https://sepolia.base.org (Base Sepolia)
```

Quyết định, mọi khóa, mọi giới hạn và rủi ro: [ADR-014](../docs/plan-1112/adr/ADR-014-public-testnet-deploy.md). Tóm tắt điều phải nói thật khi trình bày:

- Máy chủ Render free **ngủ sau 15 phút** không ai dùng. Lời gọi API đầu tiên sau đó chờ **khoảng 1 phút**. Trang web vẫn mở ngay.
- Máy chủ giữ **đúng một khóa**: ví faucet (ETH thử, tUSD thử). Máy chủ không gửi giao dịch nào tới két (R-74). Relayer gửi hộ phiếu **tắt**.
- Supabase free **tạm dừng sau 7 ngày** không hoạt động: vào Supabase bấm Restore.

### P0. Bạn cần tạo (miễn phí)

| Thứ                     | Ở đâu                             | Ghi chú                                                                                                                                                      |
| ----------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tài khoản Cloudflare    | dash.cloudflare.com               | Bật 2FA. Giữ trang web (K-09)                                                                                                                                |
| Tài khoản Supabase      | supabase.com                      | Bật 2FA. Giữ CSDL (K-06)                                                                                                                                     |
| Tài khoản Render        | render.com, đăng nhập bằng GitHub | Bật 2FA. Cho Render đọc repo DFund                                                                                                                           |
| Ví faucet đã có ETH thử | Ví tạo ở B1.2                     | Xin ít nhất **0,002 ETH** Base Sepolia vào **địa chỉ** ví faucet: máy chủ giữ lại 0,001 ETH, phần dư nhỏ giọt khoảng 10 tài khoản (0,0001 ETH mỗi tài khoản) |

Đã có từ B1: `deployments/base-sepolia.json` (`"status": "complete"`) và khóa ví faucet.

### P1. Chọn tên trang trên Cloudflare Pages

```sh
pnpm dlx wrangler@4 login
pnpm dlx wrangler@4 pages project create dfund --production-branch main
```

Lệnh `login` mở trình duyệt để bạn đồng ý. Lệnh thứ hai in địa chỉ trang, thường là `https://dfund.pages.dev`. Nếu tên `dfund` đã có người dùng, Cloudflare thêm đuôi; dùng đúng địa chỉ được in ra ở mọi bước sau. Ghi lại: đây là **`WEB_ORIGIN`**.

Không dùng `npx wrangler` trong repo này: npm từ chối vì repo yêu cầu pnpm.

### P2. Tạo CSDL Supabase

1. New project. Region: **Southeast Asia (Singapore)**. Đặt mật khẩu CSDL dài, cất vào trình quản lý mật khẩu.
2. Bấm **Connect** → chọn **Session pooler** (cổng 5432; Render chỉ có IPv4 nên không dùng Direct connection).
3. Chép chuỗi kết nối, thay `[YOUR-PASSWORD]` bằng mật khẩu (ký tự đặc biệt như `@ # ? &` phải đổi sang dạng `%40 %23 %3F %26`), rồi thêm vào cuối: `?uselibpqcompat=true&sslmode=require`. Đây là **`DATABASE_URL`**.

Bảng tự tạo khi máy chủ khởi động lần đầu.

### P3. Tạo máy chủ trên Render

1. Render → **New** → **Blueprint** → chọn repo DFund, nhánh `demo` (sau khi PR này đã merge). Render đọc [`render.yaml`](../render.yaml) và tạo dịch vụ `dfund-api` (free, Singapore).
2. Tạo **`PROXY_SECRET`**: mật khẩu chung giữa Cloudflare và Render, để máy chủ chỉ nhận lời gọi đi qua trang (ADR-014 #10). Chạy lệnh sau, chép dòng 43 ký tự in ra vào trình quản lý mật khẩu. Không dán vào chat, PR hay file trong repo:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

3. Render hỏi các biến `sync: false`. Điền theo [`infra/render/server.env.example`](render/server.env.example):

| Biến                     | Giá trị                                                  |
| ------------------------ | -------------------------------------------------------- |
| `DATABASE_URL`           | Chuỗi ở P2                                               |
| `FACTORY_ADDRESS`        | `factoryAddress` trong `deployments/base-sepolia.json`   |
| `SHARED_FACTORY_ADDRESS` | `sharedFactoryAddress` trong cùng file                   |
| `WEB_ORIGIN`             | Địa chỉ ở P1, ví dụ `https://dfund.pages.dev`            |
| `FAUCET_PRIVATE_KEY`     | Khóa ví faucet (B1.2). **Không** dùng khóa ví triển khai |
| `PROXY_SECRET`           | Chuỗi 43 ký tự ở bước 2                                  |

4. Bấm **Apply**, chờ build xong (5–10 phút). Ghi lại địa chỉ dịch vụ, dạng `https://dfund-api-xxxx.onrender.com`. Đây là **`BACKEND_ORIGIN`**.
5. Mở `https://dfund-api-xxxx.onrender.com/health`. Phải thấy `{"status":"ok","service":"dfund-backend"}`. Mở `/config` cũng ở địa chỉ đó thì phải bị từ chối (403): máy chủ chỉ trả lời qua trang Cloudflare.

Không đặt `RELAYER_PRIVATE_KEY`, `DEMO_LOCAL`, `DEMO_SHARE`, `FALLBACK_MODE`, `SERVE_WEB`. `render.yaml` đặt `autoDeployTrigger: commit`: mỗi commit mới trên nhánh tự deploy máy chủ. Trang web trên Cloudflare **không** tự cập nhật: sau mỗi đợt merge có đổi `apps/web`, chạy lại P4 bước 3. Muốn quay lại bản trước: Render → **Rollback** ở deploy cũ.

**Kiểm tra trước khi dán (tùy chọn).** Chép `infra/render/server.env.example` thành `.env.public` ở thư mục gốc, điền giá trị, rồi chạy:

```sh
pnpm --filter @dfund/backend deploy:check --rpc
```

Mọi dòng phải `OK`. Lệnh này **không** đọc `.env.deployer`, và báo lỗi nếu thấy khóa ví triển khai hay khóa relayer. Xong thì xóa `.env.public`.

### P4. Đưa trang web lên Cloudflare Pages

1. Mở [`infra/cloudflare/wrangler.toml`](cloudflare/wrangler.toml), thay `https://replace-me.onrender.com` bằng `BACKEND_ORIGIN` ở P3. Nếu tên dự án ở P1 khác `dfund`, sửa cả dòng `name`. Commit thay đổi này (địa chỉ không phải bí mật).
2. Đặt cùng `PROXY_SECRET` (P3 bước 2) làm bí mật của trang. Lệnh hỏi giá trị, bạn dán vào:

```sh
cd infra/cloudflare && pnpm dlx wrangler@4 pages secret put PROXY_SECRET --project-name dfund && cd ../..
```

3. Chạy:

```sh
node infra/cloudflare/deploy-pages.mjs
```

Script build trang cho Base Sepolia (không có `VITE_DEMO_LOCAL`), ghi `_routes.json` để file tĩnh không tốn lượt gọi Function, rồi chạy `wrangler pages deploy`. Pages Function [`infra/cloudflare/functions/[[path]].ts`](cloudflare/functions/[[path]].ts) chuyển mọi lời gọi API sang Render, nên cookie đăng nhập vẫn thuộc đúng trang `pages.dev`.

### P5. Kiểm tra từ ngoài vào

```sh
pnpm --filter @dfund/backend deploy:verify https://dfund.pages.dev
```

Lệnh chỉ gửi GET. Phải thấy đủ 4 dòng `OK`: máy chủ và CSDL; Base Sepolia, đúng `SharedFundFactory`, phao và relayer tắt; trang và file JavaScript; link sâu `/audit/…`. Máy chủ đang ngủ thì lệnh chờ tối đa 90 giây.

Rồi thử bằng trình duyệt, ở cửa sổ ẩn danh:

1. Đăng ký tài khoản mới.
2. Nạp tUSD thử (màn nạp tiền thử). Ví faucet trả gas cho lệnh này.
3. Tạo quỹ. Ví mới không đủ phí gas, nên trang hiện "Getting test ETH…" và máy chủ nhỏ giọt 0,0001 ETH thử vào ví bạn (một lần cho mỗi tài khoản, tối đa 3 tài khoản mỗi ngày cho một mạng).
4. Bấm link giao dịch: phải mở `sepolia.basescan.org`.

### P6. Trước khi trình bày

- Mở `https://<BACKEND_ORIGIN>/health` trước **2 phút** để đánh thức máy chủ.
- Không muốn máy chủ ngủ: tạo một lịch gọi `/health` mỗi 10 phút (ví dụ cron-job.org, miễn phí). Một dịch vụ chạy cả tháng dùng khoảng 744 trong 750 giờ free; đừng tạo dịch vụ free thứ hai trong cùng workspace.
- Xem số dư ví faucet trên Basescan. Dưới 0,0015 ETH thì xin thêm ở faucet (máy chủ ngừng nhỏ giọt khi ví còn dưới 0,0011 ETH).

### P7. Khi có sự cố

| Thấy                                                     | Nghĩa là                                                               | Làm                                                                                                            |
| -------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `The DFund API is not configured on this site yet` (503) | `BACKEND_ORIGIN` còn là chỗ giữ, hoặc trang chưa có `PROXY_SECRET`     | Làm lại P4 bước 1–3                                                                                            |
| `Open DFund through its website` (403)                   | Gọi thẳng Render, hoặc `PROXY_SECRET` ở Cloudflare và Render khác nhau | Đặt lại cùng một giá trị ở P3 và P4 bước 2, rồi Manual Deploy trên Render và chạy lại P4 bước 3                |
| `This network has had today's test gas` (429)            | Mạng này (cùng IP) đã nhận 3 lần trong 24 giờ                          | Chờ ngày sau, hoặc dùng ETH tự xin ở faucet                                                                    |
| `Request origin is not allowed` (403)                    | `WEB_ORIGIN` trên Render khác địa chỉ đang mở                          | Sửa `WEB_ORIGIN` trên Render. Link xem trước dạng `abc123.dfund.pages.dev` không dùng được; dùng địa chỉ chính |
| `Today's test gas is used up` (429)                      | Đã đủ 50 tài khoản trong 24 giờ                                        | Chờ, hoặc tăng `FAUCET_DAILY_CAP` (tối đa 500)                                                                 |
| `The test gas faucet is empty` (503)                     | Ví faucet hết ETH                                                      | Xin thêm ETH vào **địa chỉ** ví faucet                                                                         |
| Render log: `self-signed certificate`                    | Thiếu đuôi SSL ở `DATABASE_URL`                                        | Thêm `?uselibpqcompat=true&sslmode=require`                                                                    |
| Supabase báo project paused                              | 7 ngày không hoạt động                                                 | Supabase → project → Restore                                                                                   |
| Lời gọi đầu tiên chậm khoảng 1 phút                      | Máy chủ đang thức dậy                                                  | Bình thường với gói free (P6)                                                                                  |

**Nếu nghi lộ khóa ví faucet:** xóa `FAUCET_PRIVATE_KEY` trên Render ngay. Người phát tUSD của contract không đổi được, nên phải làm lại B1 với ví faucet mới (bản ghi cũ đổi tên thành `deployments/base-sepolia-old.json`), rồi cập nhật hai địa chỉ xưởng và khóa mới trên Render.

**Đăng nhập Google hoặc MetaMask (luồng khác):** nếu tính năng đó cần thêm biến môi trường hay danh sách địa chỉ được phép, thêm địa chỉ trang ở P1 vào đó.
