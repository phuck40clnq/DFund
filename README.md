# DFund — Nền tảng quỹ cộng đồng phi tập trung

> Một nhóm người cùng góp tiền, cùng bàn, cùng bỏ phiếu, và cùng quyết định chi tiêu quỹ. **Không máy chủ, công ty hay cá nhân nào có thể tự ý rút tiền.**

Đồ án môn **Công Nghệ Blockchain** (lớp `2627I_INT3231_1`).

## Nhóm thực hiện

| Họ và tên | Mã sinh viên |
|---|---|
| Nguyễn Công Phúc | 24021598 |
| Đỗ Đức Long | 24021550 |

## Bài toán

Năm người bạn cùng lập quỹ cho một chuyến đi. Ai đó phải giữ tiền, và những câu hỏi quen thuộc xuất hiện: người giữ có dùng đúng mục đích không? Ai chi, chi bao nhiêu, đã ai đồng ý chưa? Với tài khoản chung ở ngân hàng hay ví điện tử, **bên vận hành luôn có toàn quyền** với số tiền, và các thành viên chỉ có thể tin họ.

DFund trả lời câu hỏi sau: *làm sao để một nhóm cùng kiểm soát và chi tiêu một quỹ chung mà không trao cho bất kỳ máy chủ trung tâm nào quyền tự ý rút tiền?*

Cách giải quyết là đặt **luật chi tiêu vào smart contract**. Quỹ là một địa chỉ trên blockchain, tiền nằm trong contract chứ không nằm trong tài khoản của ai. Contract chỉ chuyển tiền khi đề xuất chi đã đủ số phiếu đồng ý của các thành viên.

## Tính năng

**Tài khoản và ví**
- Bản demo cục bộ có ba vai trò An/Bình/Chi với ví Anvil được cấp ETH thử nghiệm sẵn; không cần cài ví hoặc tạo tài khoản dịch vụ.
- Chế độ triển khai mạng công khai có thể dùng Google/Privy nếu được cấu hình riêng.
- Ví gắn với tài khoản bằng chữ ký xác minh, không ai nhận nhầm địa chỉ của người khác.

**Lập quỹ và mời thành viên**
- Người tạo đặt tên quỹ, chọn số phiếu tối thiểu cần để duyệt chi (M trên N thành viên) và thời hạn bỏ phiếu. Phiên bản đồ án chỉ dùng token thử nghiệm `TestUSD`.
- Mời bạn bè bằng đường liên kết. Người tạo xem lại danh sách thành viên (tên và địa chỉ đầy đủ) trước khi triển khai quỹ lên blockchain bằng một chữ ký.

**Đóng góp**
- Thành viên góp token vào quỹ. Số dư quỹ và số tiền mỗi người đã góp được đọc trực tiếp từ blockchain.

**Đề xuất chi và bỏ phiếu**
- Bất kỳ thành viên nào cũng có thể đề xuất một khoản chi gồm người nhận, số tiền và mô tả.
- Mỗi thành viên có **một phiếu**, đồng ý hoặc từ chối, không đổi được sau khi bỏ.
- Đề xuất được duyệt ngay khi đủ phiếu đồng ý, và bị bác ngay khi không thể đủ nữa. Quá hạn bỏ phiếu mà chưa đủ thì hết hiệu lực.
- Đề xuất đã duyệt được **thực thi đúng một lần** bởi một thành viên đã bỏ phiếu đồng ý; tiền chuyển thẳng từ quỹ tới người nhận.

**Minh bạch**
- Lịch sử đóng góp, đề xuất, phiếu bầu và các lần chi đều có liên kết tới giao dịch trên blockchain explorer.
- Giao diện có mục "Xác minh trên chuỗi", đối chiếu dữ liệu máy chủ hiển thị với dữ liệu thật trên blockchain.

## Vì sao cần blockchain

| Cần đảm bảo | Ai bảo đảm |
|---|---|
| Tiền chỉ ra khỏi quỹ khi đủ phiếu duyệt | Smart contract |
| Mỗi thành viên chỉ một phiếu, không sửa được phiếu | Smart contract |
| Một khoản chi không thể thực thi hai lần | Smart contract |
| Luật của quỹ không đổi sau khi lập, không có quản trị viên | Smart contract (không có vai trò đặc quyền, không nâng cấp được) |
| Đăng nhập, hồ sơ, lời mời, danh sách và tìm kiếm nhanh | Máy chủ backend và cơ sở dữ liệu |

Máy chủ backend **không có khóa nào để ký thay thành viên** và không có đường nào để chuyển tiền quỹ. Nếu backend hay cơ sở dữ liệu bị sửa, sai lệch chỉ nằm ở phần hiển thị và có thể phát hiện bằng cách đối chiếu với blockchain. Tiền và luật thì không đổi.

## Giới hạn cần biết

DFund là ứng dụng dựa trên blockchain, **không phải hệ thống phi tập trung hoàn toàn**:

- Một **đa số** thành viên đủ phiếu luôn có thể chi hết quỹ. Hệ thống bảo vệ trước người ngoài, thiểu số và bên vận hành nền tảng, không bảo vệ trước sự thông đồng của đa số.
- Ví nhúng do một **nhà cung cấp ví bên thứ ba** quản lý khóa. Người dùng tin vào nhà cung cấp đó và tài khoản Google của mình.
- Đăng nhập, backend và giao diện là các dịch vụ tập trung.
- Toàn bộ hoạt động trên blockchain là công khai.
- Dự án chỉ chạy trên **mạng thử nghiệm** với token không có giá trị. Không xử lý tiền thật, không tích hợp ngân hàng.

## Kiến trúc

```
Trình duyệt (React)  ──ký & gửi giao dịch trực tiếp──►  Mạng EVM: FundFactory ─► CommunityFund (mỗi quỹ một contract)
      │                                                          ▲
      └── REST ──►  Backend (Node.js) ──đọc sự kiện──────────────┘
                        └── PGlite cục bộ / PostgreSQL server (hồ sơ, lời mời, bản sao dữ liệu chuỗi)
```

Điểm mấu chốt: **backend không nằm trên đường đi của giao dịch tiền**. Mọi thao tác đóng góp, đề xuất, bỏ phiếu, thực thi đều do chính thành viên ký và gửi thẳng lên chuỗi. Backend chỉ đọc lại sự kiện để phục vụ danh sách và lịch sử.

## Công nghệ

| Phần | Công nghệ |
|---|---|
| Smart contract | Solidity 0.8.30, [Foundry](https://book.getfoundry.sh/), [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts) v5 |
| Backend | Node.js, TypeScript, [Fastify](https://fastify.dev/) |
| Giao diện | React, Vite, TypeScript |
| Cơ sở dữ liệu | PGlite trong demo cục bộ; PostgreSQL server là cấu hình tùy chọn |
| Quản lý mã nguồn | Monorepo dùng [pnpm workspaces](https://pnpm.io/workspaces) |

## Cấu trúc thư mục

```
DFund/
├── contracts/            Smart contract (project Foundry)
│   ├── src/              Mã nguồn contract
│   └── test/             Kiểm thử contract
├── apps/
│   ├── backend/          API (Fastify)
│   └── web/              Ứng dụng web (React + Vite)
├── packages/
│   └── shared/           ABI, định dạng token và quy tắc ngưỡng dùng chung giữa backend và web
└── infra/
    └── docker-compose.dev.yml    PostgreSQL cho môi trường phát triển
```

## Cài đặt và chạy thử

**Yêu cầu để demo cục bộ:** Node.js 24 (xem `.nvmrc`), [pnpm](https://pnpm.io/) 11 và [Foundry](https://book.getfoundry.sh/getting-started/installation) 1.8.1 (`anvil`, `forge` trên PATH). Không cần Docker, tài khoản Privy, faucet hoặc ETH thật.

```bash
# 1. Lấy mã nguồn cùng các thư viện contract (submodule)
git clone --recurse-submodules https://github.com/phuck40clnq/DFund.git
cd DFund

# 2. Cài dependencies cho toàn bộ workspace
pnpm install

# 3. Kiểm tra toàn bộ mã nguồn (cần forge trên PATH)
pnpm check

# 4. Khởi động toàn bộ demo
pnpm demo
```

Mở **http://127.0.0.1:5173**. Ứng dụng vào thẳng vai trò **An**; đổi sang Bình hoặc Chi bằng nút **Đổi vai trò ▾** trên thanh đầu trang. Lần đầu dùng mỗi vai trò, ký xác minh ví demo bằng nút trên trang. Các tài khoản có sẵn ETH trên Anvil; quỹ và phiếu bầu vẫn là giao dịch trên blockchain cục bộ. Dữ liệu backend nằm trong `.demo/pgdata`, trạng thái blockchain nằm trong `.demo/anvil-state.json`; cả hai được Git bỏ qua và được nạp lại khi mở demo lần sau. Để dừng các dịch vụ, nhấn `Ctrl+C` trong cửa sổ đang chạy `pnpm demo`.

Chờ đến khi terminal hiện `DFund demo is ready`. Nếu lệnh báo cổng 8545, 3001 hoặc 5173 đang được sử dụng (thường do một phiên demo cũ vẫn chạy ở cửa sổ khác hoặc chưa tắt hẳn), chạy `pnpm demo:stop` rồi `pnpm demo` lại. `demo:stop` chỉ dừng tiến trình anvil/node đang giữ các cổng đó. Không mở cổng RPC 8545 trong trình duyệt; trang web nằm ở cổng 5173.

Chạy `pnpm test:local` khi muốn tự động kiểm thử luồng ba thành viên từ đăng nhập đến giải ngân; lệnh sẽ tự mở và dừng các dịch vụ cần thiết.

Nếu đã clone mà thiếu thư viện contract: `git submodule update --init --recursive`. Mỗi lần chạy, script demo build lại contract (tăng dần, gần như tức thì khi không đổi gì), triển khai ở lần đầu, sau đó dùng lại địa chỉ đã lưu trong `deployments/local.json`.

**Khi sửa contract:** các quỹ đã tạo trên Anvil vẫn chạy luật cũ. `pnpm demo` sẽ phát hiện điều này và dừng lại kèm hướng dẫn; chạy `pnpm demo:reset` để xóa dữ liệu demo cục bộ (chuỗi Anvil, PGlite, địa chỉ contract) rồi `pnpm demo` lại. Nên reset một lần trước buổi trình bày để bắt đầu từ trạng thái sạch.

### Kịch bản trình bày ngắn

1. Ở vai trò **An**, tạo quỹ, bấm **Tạo liên kết mời** hai lần (mỗi người được mời cần một liên kết riêng).
2. Bên cạnh liên kết đầu, bấm **Mở với vai trò Bình** rồi **Xác nhận tham gia**, sau đó **Quay lại vai trò An**. Làm tương tự với **Chi** ở liên kết thứ hai. (Trên máy thật, người được mời chỉ cần mở liên kết.)
3. Ở trang bản nháp, danh sách tự cập nhật; kiểm tra ngưỡng đa số rồi **Ký và triển khai quỹ**. Hộp xác nhận hiện đầy đủ địa chỉ từng thành viên.
4. Vào quỹ, nhận 100 tUSD thử nghiệm, góp tiền (theo dõi 2 giao dịch approve → góp trong khung tiến trình), tạo đề xuất chi. **Đổi vai trò ▾** để bỏ phiếu; trang đề xuất tự cập nhật phiếu của người khác. Chỉ người đã bỏ phiếu đồng ý mới thực thi được. Xem **Lịch sử** và **Xác minh**.
5. Nhánh không thành công: tạo đề xuất thứ hai và cho hai người từ chối (**Bị bác**), hoặc bấm **⏩ Tua tới sau hạn bỏ phiếu** ở trang đề xuất để thấy trạng thái **Hết hạn** ngay (công cụ này chỉ có trên Anvil cục bộ).

`pnpm --filter @dfund/backend smoke:local` có thể chạy ở cửa sổ khác khi demo đang mở để tự kiểm tra toàn bộ luồng, gồm cả nhánh bị bác.

Các khóa ví Anvil trong demo là khóa thử nghiệm công khai. Chỉ dùng chế độ này trên máy cá nhân và không chuyển tài sản thật vào các địa chỉ demo.

### Triển khai contract demo

Sau khi có Base Sepolia test ETH trong ví triển khai, chạy `pnpm --filter @dfund/backend create:deployer` để tạo ví trong `.env.deployer` (file này được Git bỏ qua), hoặc tự cung cấp `DEPLOYER_PRIVATE_KEY` trong file đó. Địa chỉ ví công khai dùng để nhận test ETH sẽ được in ra màn hình. Tiếp đó chạy `pnpm test:contracts` rồi `pnpm --filter @dfund/backend deploy:testnet`. Script triển khai `TestUSD` và `FundFactory`, lưu địa chỉ trong `deployments/base-sepolia.json`. Chép `factoryAddress` vào `FACTORY_ADDRESS` của backend rồi khởi động lại backend.

Tài khoản Google cần có ví nhúng và một ít Base Sepolia test ETH để trả phí giao dịch. Trong trang quỹ, thành viên có thể tự mint 100 tUSD thử nghiệm mỗi lần (có phí gas). Các nguồn faucet được [Base liệt kê](https://docs.base.org/base-chain/tools/network-faucets). Không đưa private key vào Git hoặc gửi qua chat.

## Triển khai lên internet (miễn phí)

Bản demo cục bộ (`pnpm demo`) không đổi — mục này chỉ dành cho khi bạn muốn có một link public để người khác truy cập (ví dụ để nộp bài/demo cho giảng viên) thay vì chạy trên máy mình. Toàn bộ có thể làm **miễn phí**, gồm 4 phần triển khai riêng biệt: contract (Base Sepolia), cơ sở dữ liệu (Postgres), backend (Fastify) và web (React). Vì backend/web dùng gói free nên có thể "ngủ" sau ~15 phút không ai truy cập; yêu cầu đầu tiên sau đó sẽ chậm vài chục giây trong lúc khởi động lại — bình thường, không phải lỗi.

### 1. Triển khai contract lên Base Sepolia

Làm theo mục [Triển khai contract demo](#triển-khai-contract-demo) ở trên: `create:deployer` → nạp test ETH → `pnpm test:contracts` → `pnpm --filter @dfund/backend deploy:testnet`. Ghi lại `factoryAddress` in ra cuối cùng (cũng được lưu trong `deployments/base-sepolia.json`), sẽ dùng ở bước 3.

### 2. Tạo Postgres miễn phí (Neon hoặc Supabase)

Backend chỉ dùng PGlite (nhúng, không cần cài gì) khi chạy ở chế độ demo cục bộ; khi triển khai thật cần một Postgres thật qua biến `DATABASE_URL`. Tạo một project miễn phí trên [Neon](https://neon.tech) hoặc [Supabase](https://supabase.com), lấy connection string (dạng `postgres://user:password@host/db?sslmode=require`). Không cần chạy migration thủ công — backend tự tạo bảng khi khởi động (`initializeDatabase()` trong `apps/backend/src/db.ts`).

### 3. Triển khai backend lên Render

Repo có sẵn `render.yaml` ở thư mục gốc (Render Blueprint). Trên [render.com](https://render.com): **New → Blueprint** → chọn repo này → Render tự đọc `render.yaml` và tạo một Web Service free tên `dfund-backend` (build: `pnpm --filter @dfund/backend build`, chạy: `pnpm start:prod`, health check: `/health`). Sau khi tạo xong, vào tab **Environment** điền các biến bị đánh dấu "cần nhập":

| Biến | Giá trị |
|---|---|
| `DATABASE_URL` | Connection string lấy ở bước 2 |
| `FACTORY_ADDRESS` | `factoryAddress` lấy ở bước 1 |
| `WEB_ORIGIN` | URL frontend sẽ deploy ở bước 4 (điền tạm rồi sửa lại sau khi có URL thật) |

`RPC_URL`, `HOST`, `NODE_ENV` đã được đặt sẵn trong blueprint. Không có Blueprint, bạn vẫn tạo Web Service thủ công với cùng cấu hình build/start/health check ở trên và tự thêm các biến trong bảng.

Không dùng Render, các lựa chọn free tương đương: [Fly.io](https://fly.io), [Railway](https://railway.com) — cùng cần build `pnpm --filter @dfund/backend build` rồi chạy `pnpm --filter @dfund/backend start:prod`.

### 4. Triển khai web lên Vercel

Trên [vercel.com](https://vercel.com): **Add New → Project** → chọn repo này. Vì đây là monorepo pnpm, trong **Project Settings**:

- **Root Directory**: `apps/web`
- Bật **Include source files outside of the Root Directory** (cần vì `apps/web` nằm trong pnpm workspace, phải cài đặt từ gốc repo)
- Framework Preset: Vite (Vercel tự nhận diện)

Thêm biến môi trường trong **Settings → Environment Variables** (xem thêm `apps/web/.env.example`):

| Biến | Giá trị |
|---|---|
| `VITE_PRIVY_APP_ID` | App ID tạo tại [dashboard.privy.io](https://dashboard.privy.io) (bật đăng nhập Google) |
| `VITE_API_URL` | URL backend Render ở bước 3, ví dụ `https://dfund-backend.onrender.com` |
| `VITE_RPC_URL` | `https://sepolia.base.org` (có thể bỏ trống, đây là giá trị mặc định) |

Deploy xong, quay lại Render (bước 3) cập nhật `WEB_ORIGIN` thành đúng URL Vercel vừa có, rồi khởi động lại backend — thiếu bước này thì đăng nhập sẽ bị chặn bởi CORS.

Không dùng Vercel, [Cloudflare Pages](https://pages.cloudflare.com) và [Netlify](https://netlify.com) đều free và cấu hình tương tự (root directory `apps/web`, build command `pnpm --filter @dfund/web build`, output `dist`).

## Trạng thái hiện tại

**Bản demo cục bộ đã hoàn chỉnh** và chạy hoàn toàn miễn phí (Anvil + PGlite, không cần tài khoản hay tiền thật). Kết quả kiểm tra gần nhất (29/09/2026, Foundry 1.8.1):

- `pnpm check` (typecheck, lint, định dạng, unit test, build): đạt.
- Test contract Foundry: 17/17 đạt, gồm fuzz và kịch bản spam đề xuất.
- `pnpm test:local` (đầu cuối ba ví: đăng nhập → tạo quỹ → góp → đề xuất → bỏ phiếu → chi tiền → đồng bộ lịch sử): đạt.

Phần triển khai công khai (Base Sepolia, Render, Vercel, Neon, Privy) chỉ là tùy chọn và **chưa được kiểm thử đầu cuối**.

Xem [đặc tả sản phẩm](docs/PRODUCT_SPEC.md) và [wireframe](docs/UX_WIREFRAMES.md) để biết luồng, quy tắc và bố cục dự kiến; [TODO](TODO.md) ghi tiến độ triển khai.

Dự án đã có các phần sau trong mã nguồn:

| Phần | Đã có |
|---|---|
| Contract | `TestUSD`, `FundFactory`, `CommunityFund`; kiểm thử đóng góp, bỏ phiếu, chi tiền và tình huống biên |
| Backend | Xác minh chữ ký ví, phiên đăng nhập, bản nháp, lời mời, xác thực giao dịch triển khai và đồng bộ sự kiện |
| Web | Đổi vai trò demo, tạo quỹ, góp token, số tiền từng người góp, đề xuất, phiếu của từng thành viên, thực thi, lịch sử có bộ lọc và đối chiếu trên chuỗi |
| Dùng chung | `packages/shared`: ABI contract, định dạng tUSD, quy tắc ngưỡng đa số (có unit test) |
| Hạ tầng | Anvil + PGlite cục bộ, PostgreSQL Docker Compose tùy chọn, CI kiểm tra chất lượng mã và contract |

**Demo cục bộ đã được kiểm thử đầu cuối** bằng ba ví Anvil: đăng nhập ký ví, tạo quỹ và nhận mời, triển khai quỹ, mint/góp token, đề xuất, hai phiếu duyệt, chặn người chưa đồng ý thực thi, thực thi một lần, một đề xuất bị bác, đối chiếu số dư người nhận và lịch sử sự kiện đã đồng bộ. Chế độ Base Sepolia/Privy vẫn là cấu hình tùy chọn, chưa được kiểm thử trên mạng thật.

## Quy trình phát triển

Xem [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) về quy trình nhánh, PR và quy tắc commit. Trước khi mở PR, chạy `pnpm check`.

## Ghi chú

Đây là sản phẩm học tập của học phần Công Nghệ Blockchain, chưa qua kiểm toán bảo mật và không dùng cho tiền thật.
