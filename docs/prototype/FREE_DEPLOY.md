# DFund — triển khai bản demo công khai

Bản demo công khai chạy trên Base Sepolia. Người khác có thể mở đường dẫn Render và tự thử bằng tài khoản Google, ví nhúng Privy và ETH thử nghiệm. Chỉ sử dụng các gói miễn phí và kiểm tra điều kiện hiện hành của nhà cung cấp trước khi đăng ký.

**Có thể triển khai với chi phí $0 cho quy mô môn học**, nếu chọn đúng gói Free và ở trong hạn mức. Đây không phải cam kết dịch vụ sẽ luôn miễn phí hoặc luôn hoạt động. Trước khi tạo dịch vụ:

| Thành phần | Gói dùng cho demo | Giới hạn cần biết |
| --- | --- | --- |
| Web và API | [Render Free](https://render.com/docs/free) | Ngủ sau 15 phút không truy cập; có hạn mức giờ chạy, băng thông và thời gian build. Nếu đã thêm phương thức thanh toán, Render có thể tính phí khi vượt một số hạn mức; không thêm phương thức thanh toán thì dịch vụ/build có thể bị tạm dừng khi hết hạn mức. |
| PostgreSQL | [Neon Free](https://neon.com/pricing) | Có hạn mức compute, dung lượng và truyền dữ liệu. Dùng Neon thay cho Render Postgres Free nếu cần giữ dữ liệu lâu hơn 30 ngày; [Render Postgres Free hết hạn sau 30 ngày](https://render.com/docs/free). |
| Đăng nhập và ví nhúng | [Privy Developer Free](https://www.privy.io/pricing) | Trang giá hiện nêu miễn phí cho dưới 500 người dùng hoạt động mỗi tháng; vượt ngưỡng cần xem lại gói. |
| Blockchain | [Base Sepolia](https://docs.base.org/get-started/get-funds) | ETH thử nghiệm lấy từ faucet để trả gas; faucet có thể giới hạn cấp phát. Không dùng Base mainnet hoặc ETH thật. |

Nên chọn **Render Free + Neon Free + Privy Developer Free**, không thêm thẻ hay bật nâng cấp tự động cho tài khoản demo. Kiểm tra trang giá tại thời điểm tạo tài khoản vì chính sách có thể thay đổi.

| | Đường A: chạy cục bộ | Đường B: demo công khai |
| --- | --- | --- |
| Chi phí | 0 đồng, không cần tài khoản | 0 đồng nếu dùng gói miễn phí và faucet, nhưng cần đăng ký một số dịch vụ |
| Blockchain | Anvil (đi kèm Foundry) | Base Sepolia, mạng thử nghiệm |
| Cơ sở dữ liệu | PGlite nhúng, không cài gì | PostgreSQL miễn phí (Neon hoặc Supabase) |
| Đăng nhập | 3 ví demo An/Bình/Chi | Google qua Privy |
| Độ tin cậy cho buổi trình bày | Không phụ thuộc mạng ngoài | Phụ thuộc mạng và các dịch vụ miễn phí |
| Đã được kiểm thử tự động | Có (`pnpm check`, `pnpm test:local`) | **Chưa kiểm thử đầu cuối** |

## Đường A: cục bộ (dự phòng và phát triển)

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

Thực hiện B1–B5 theo thứ tự. Cần tài khoản tại nơi lưu PostgreSQL, [Privy](https://dashboard.privy.io) và [Render](https://render.com). Nếu dịch vụ yêu cầu thanh toán, kiểm tra lại gói đã chọn trước khi tiếp tục. Không gửi khóa riêng, chuỗi kết nối database hay mật khẩu qua chat.

### B1. Ví triển khai và ETH thử nghiệm

```bash
pnpm --filter @dfund/backend create:deployer   # tạo ví mới trong .env.deployer ở thư mục gốc (Git bỏ qua)
```

Lệnh in ra địa chỉ công khai của ví. Lấy Base Sepolia ETH thử nghiệm miễn phí từ một faucet trong [danh sách chính thức của Base](https://docs.base.org/base-chain/tools/network-faucets), gửi vào địa chỉ đó. ETH thử nghiệm không có giá trị tiền thật. Không bao giờ đưa khóa riêng vào Git hay gửi qua chat.
Nếu `.env.deployer` đã tồn tại, lệnh sẽ từ chối ghi đè; dùng lại ví đó hoặc tự quản lý bản sao lưu an toàn trước khi tạo ví khác.

### B2. Triển khai contract

```bash
pnpm test:contracts
pnpm --filter @dfund/backend deploy:testnet
```

Lệnh in `factoryAddress` và lưu vào `deployments/base-sepolia.json`. Ghi lại để dùng ở B4.

Tùy chọn: xác minh mã nguồn trên trình khám phá khối (Basescan) để ai cũng đọc được contract. Cần một API key miễn phí của Etherscan/Basescan và lệnh `forge verify-contract` (xem [tài liệu Foundry](https://book.getfoundry.sh/forge/deploying#verifying-a-pre-existing-contract)); tên tham số có thể đổi theo phiên bản nên hãy làm theo tài liệu hiện hành. Bỏ qua bước này không ảnh hưởng gì tới chức năng, vì trang `/audit` đã cho phép kiểm chứng độc lập.

### B3. PostgreSQL miễn phí

Tạo một project trên [Neon](https://neon.tech) hoặc [Supabase](https://supabase.com), lấy chuỗi kết nối (`postgres://…?sslmode=require`). Không cần chạy migration: backend tự tạo bảng khi khởi động.

### B4. Privy và Render

1. Tạo app tại [Privy](https://dashboard.privy.io), bật đăng nhập Google và ví nhúng. Ghi lại **App ID** công khai.
2. Trên Render, tạo **Blueprint** từ repo/nhánh chứa `render.yaml`. Blueprint tạo một web service `dfund`, build cả giao diện và backend từ thư mục gốc. Điền ba biến được hỏi: `DATABASE_URL` (B3), `FACTORY_ADDRESS` (B2), `VITE_PRIVY_APP_ID` (B4.1). `VITE_PRIVY_APP_ID` phải có trước lúc build. Không đặt `Root Directory` thành `apps/backend`.
3. Sau khi Render cấp URL dạng `https://…onrender.com`, thêm URL này vào danh sách domain được phép của app Privy. Cấu hình URL chính xác theo dashboard Privy, gồm custom domain nếu dùng. `WEB_ORIGIN` không cần đặt với URL Render mặc định vì backend đọc `RENDER_EXTERNAL_URL`; nếu dùng custom domain, đặt `WEB_ORIGIN` bằng URL đó và triển khai lại.
4. Mở URL Render. Giao diện và API dùng cùng một domain để phiên đăng nhập hoạt động trong trình duyệt. Nếu chỉnh `VITE_PRIVY_APP_ID`, cần build/deploy lại vì Vite nhúng giá trị này vào giao diện khi build.

Render gói Free có thể tạm dừng service khi không có truy cập; mở URL vài phút trước khi trình bày và chờ `/health` trả lời. Gói Free, chính sách ngủ và giá có thể thay đổi; xem [Render Free](https://render.com/docs/free) trước khi tạo dịch vụ.

### B5. Kiểm tra trước khi gửi link cho người khác

1. Mở `<URL Render>/health`: cần nhận JSON với `status: "ok"`. Mở `<URL Render>/config`: cần thấy `chainId: 84532` và `factoryAddress` đúng B2. Mở `<URL Render>/` và tải lại trực tiếp một đường dẫn con, ví dụ `/audit/0x…`, để kiểm tra trang web không trả 404.
2. Thử đăng nhập bằng **hai hoặc ba tài khoản Google khác nhau**, mỗi tài khoản có ví nhúng Privy. Cấp cho mỗi ví một ít Base Sepolia ETH từ [faucet của Base](https://docs.base.org/base-chain/tools/network-faucets) để trả gas; người dùng thử chức năng ghi blockchain cũng cần ETH thử nghiệm. Không gửi tài sản thật.
3. Tạo quỹ với hai thành viên, chấp nhận lời mời, triển khai quỹ, mint TestUSD thử nghiệm, nạp tiền, tạo đề xuất, bỏ phiếu và thực thi. Đăng xuất/đăng nhập lại và tải lại trang để xác nhận dữ liệu còn. Thử từ trình duyệt khác hoặc cửa sổ riêng tư như người ngoài sẽ dùng.
4. Mở `<URL Render>/audit/<địa chỉ quỹ>`: trang kiểm chứng công khai phải báo đạt các kiểm tra. Từ máy có Node, có thể đối chiếu bằng `pnpm verify:fund <địa chỉ quỹ> --rpc https://sepolia.base.org` (thêm `--from <số block>` nếu RPC công khai từ chối truy vấn lịch sử).
5. Gửi URL Render và hướng dẫn cấp ETH thử nghiệm cho người thử. Trước buổi demo, mở URL để service khởi động, kiểm tra `/health`, đăng nhập và thử một giao dịch nhỏ.

**Trạng thái hiện tại:** chưa có dịch vụ, App ID hay contract Base Sepolia được tạo trong phiên làm việc này, nên chưa thể xác nhận B5 trên môi trường thật. Bản cục bộ đã qua kiểm thử tự động.

## Khi môi trường công khai gặp sự cố

Kiểm tra `/health` trước để phân biệt service đang ngủ, lỗi database và lỗi giao diện. Nếu `/health` ổn nhưng đăng nhập lỗi, kiểm tra domain Privy và `VITE_PRIVY_APP_ID`. Nếu đọc được quỹ nhưng không gửi giao dịch, kiểm tra mạng Base Sepolia và ETH thử nghiệm trong ví đang đăng nhập. Giữ bản cục bộ (đường A) làm bản dự phòng cho buổi trình bày.
