# DFund — chạy và triển khai hoàn toàn miễn phí

Nguyên tắc của dự án: **không bước nào bắt buộc phải trả tiền hay nhập thẻ.** Có hai đường; đường A là đường chính thức cho buổi trình bày, đường B chỉ làm khi muốn có đường dẫn công khai.

| | Đường A: chạy cục bộ | Đường B: công khai (tùy chọn) |
| --- | --- | --- |
| Chi phí | 0 đồng, không cần tài khoản | 0 đồng nếu dùng gói miễn phí và faucet, nhưng cần đăng ký một số dịch vụ |
| Blockchain | Anvil (đi kèm Foundry) | Base Sepolia, mạng thử nghiệm |
| Cơ sở dữ liệu | PGlite nhúng, không cài gì | PostgreSQL miễn phí (Neon hoặc Supabase) |
| Đăng nhập | 3 ví demo An/Bình/Chi | Google qua Privy |
| Độ tin cậy cho buổi trình bày | Cao nhất, không phụ thuộc mạng | Phụ thuộc mạng và các dịch vụ miễn phí |
| Đã được kiểm thử tự động | Có (`pnpm check`, `pnpm test:local`) | **Chưa kiểm thử đầu cuối** |

## Đường A: cục bộ (khuyến nghị)

Cài một lần:

1. [Node.js 24](https://nodejs.org/) (xem `.nvmrc`). Miễn phí.
2. [pnpm 11](https://pnpm.io/installation): `corepack enable` (đi kèm Node).
3. [Foundry 1.8.1](https://book.getfoundry.sh/getting-started/installation), cung cấp `forge` và `anvil`. Windows: tải `foundry_v1.8.1_win32_amd64.zip` ở [trang release](https://github.com/foundry-rs/foundry/releases/tag/v1.8.1), giải nén vào một thư mục rồi thêm thư mục đó vào `PATH`. Kiểm tra bằng `forge --version` và `anvil --version`.

Chạy:

```bash
git clone --recurse-submodules https://github.com/phuck40clnq/DFund.git
cd DFund
pnpm install
pnpm check         # kiểm tra toàn bộ mã nguồn
pnpm demo:reset    # đưa dữ liệu demo về trạng thái sạch
pnpm demo          # mở http://127.0.0.1:5173
```

Kịch bản trình bày nằm ở [DEMO_SCRIPT.md](DEMO_SCRIPT.md). Nếu một cổng đang bận: `pnpm demo:stop`.

## Đường B: đưa lên internet miễn phí

Chỉ làm khi cần một đường dẫn công khai. Bốn phần độc lập; **nếu bất kỳ dịch vụ nào đòi thẻ thanh toán, hãy dừng lại và quay về đường A.** Điều kiện của các gói miễn phí do nhà cung cấp quyết định và có thể đổi, nên hãy đọc trang giá hiện hành trước khi đăng ký.

### B1. Ví triển khai và ETH thử nghiệm

```bash
pnpm --filter @dfund/backend create:deployer   # tạo ví mới trong .env.deployer ở thư mục gốc (Git bỏ qua)
```

Lệnh in ra địa chỉ công khai của ví. Lấy Base Sepolia ETH thử nghiệm miễn phí từ một faucet trong [danh sách chính thức của Base](https://docs.base.org/base-chain/tools/network-faucets), gửi vào địa chỉ đó. ETH thử nghiệm không có giá trị tiền thật. Không bao giờ đưa khóa riêng vào Git hay gửi qua chat.

### B2. Triển khai contract

```bash
pnpm test:contracts
pnpm --filter @dfund/backend deploy:testnet
```

Lệnh in `factoryAddress` và lưu vào `deployments/base-sepolia.json`. Ghi lại để dùng ở B4.

Tùy chọn: xác minh mã nguồn trên trình khám phá khối (Basescan) để ai cũng đọc được contract. Cần một API key miễn phí của Etherscan/Basescan và lệnh `forge verify-contract` (xem [tài liệu Foundry](https://book.getfoundry.sh/forge/deploying#verifying-a-pre-existing-contract)); tên tham số có thể đổi theo phiên bản nên hãy làm theo tài liệu hiện hành. Bỏ qua bước này không ảnh hưởng gì tới chức năng, vì trang `/audit` đã cho phép kiểm chứng độc lập.

### B3. PostgreSQL miễn phí

Tạo một project trên [Neon](https://neon.tech) hoặc [Supabase](https://supabase.com), lấy chuỗi kết nối (`postgres://…?sslmode=require`). Không cần chạy migration: backend tự tạo bảng khi khởi động.

### B4. Backend và web

- **Backend** trên [Render](https://render.com): New → Blueprint, chọn repo (đã có sẵn `render.yaml`), điền `DATABASE_URL` (B3), `FACTORY_ADDRESS` (B2) và `WEB_ORIGIN` (URL của web). Gói miễn phí "ngủ" sau một thời gian không dùng, yêu cầu đầu tiên sau đó sẽ chậm vài chục giây.
- **Đăng nhập Google** trên [Privy](https://dashboard.privy.io): tạo app, bật đăng nhập Google, lấy App ID.
- **Web** trên [Vercel](https://vercel.com) (hoặc Cloudflare Pages, Netlify): Root Directory `apps/web`, bật "Include source files outside of the Root Directory", đặt `VITE_PRIVY_APP_ID`, `VITE_API_URL` (URL backend) và tùy chọn `VITE_RPC_URL`.
- Quay lại Render, sửa `WEB_ORIGIN` đúng URL web rồi khởi động lại backend. Thiếu bước này đăng nhập bị chặn bởi CORS.

### B5. Kiểm tra sau khi triển khai

- Mở `<URL web>/audit/<địa chỉ quỹ>`: trang kiểm chứng công khai phải báo ✔ mọi kiểm tra. Trang chỉ cần nút blockchain, không cần backend.
- Từ máy có Node: `pnpm verify:fund <địa chỉ quỹ> --rpc https://sepolia.base.org` (dùng `--from <số block>` nếu RPC công khai từ chối truy vấn trạng thái lịch sử).
- Chạy thử luồng tạo quỹ với hai tài khoản Google thật trước khi giới thiệu cho người khác.

## Nếu chỉ cần nộp bài

Đường A là đủ: toàn bộ tính năng, kiểm thử và tài liệu đều dựa trên đường A, không cần đăng ký bất kỳ dịch vụ nào.
