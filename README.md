# DFund

**Quỹ chung mà không ai, kể cả người lập quỹ hay máy chủ DFund, rút được tiền một mình.**

Đồ án môn Công nghệ Blockchain (lớp `2627I_INT3231_1`).

| Mục | Giá trị |
|---|---|
| Bản công khai trên Base Sepolia | <https://dfund.pages.dev> |
| Xưởng `SharedFundFactory` đã verify trên Basescan | [0x9CA5…9B2E](https://sepolia.basescan.org/address/0x9CA57939a7503Ddf6b72aBDcc7cb2E35fD7c9B2E#code) |
| Mạng | Chuỗi Anvil chạy trên máy (chain `31337`) và mạng thử Base Sepolia (chain `84532`). Chỉ có tiền thử |

## 1. DFund là gì

DFund là ứng dụng quỹ chung cho một nhóm bạn hoặc một câu lạc bộ. Tiền nằm trong một smart contract (gọi là **két**) trên blockchain, không nằm trong tài khoản của ai. Muốn chi tiền, một thành viên tạo đề xuất; đề xuất phải đủ phiếu rồi chờ hết một thời gian chờ bắt buộc mới thực thi được. Trong lúc chờ, người không đồng ý có thể rời quỹ và mang phần tiền góp của mình đi.

Quỹ có hai mẫu, khác nhau ở một câu hỏi: tiền bỏ vào **còn là của người bỏ** (mẫu Nhóm bạn: "góp"), hay **cho hẳn** (mẫu CLB: "ủng hộ")? Hai mẫu chạy trên cùng một két `SharedFund` có hai ngăn: ngăn vốn thành viên và ngăn chung.

## 2. Tính năng chính

**Két `SharedFund`** (`contracts/src/shared/`):

- Góp vào ngăn vốn thành viên và nhận đơn vị sở hữu. Ủng hộ vào ngăn chung; ai cũng ủng hộ được, kể cả người ngoài quỹ.
- Đề xuất 7 loại: chi tiền, thêm thành viên, loại thành viên, thay ví, đổi ngưỡng, đổi luật, giải thể. Mỗi thành viên một phiếu.
- Thời gian chờ bắt buộc từ 60 giây tới 14 ngày, tự bắt đầu khi đủ phiếu. Có thể bật phủ quyết. Hạn thực thi 7 ngày.
- Hết thời gian chờ thì **bất kỳ ai** cũng bấm thực thi được; người bấm không đổi được số tiền hay người nhận.
- Rời quỹ bất cứ lúc nào và nhận đúng phần vốn của mình, tính theo đơn vị sở hữu. Giải thể quỹ rồi mỗi thành viên tự nhận phần.
- Không có chủ, quản trị viên, nút tạm dừng hay nâng cấp. Luật chỉ đổi bằng đề xuất được bỏ phiếu.

**Tài khoản và ví:**

- Đăng ký bằng tên và mật khẩu. Chìa ví (private key) được tạo, khóa và mở **trong trình duyệt**; máy chủ chỉ cất hộp chìa đã khóa.
- Xuất chìa sang MetaMask, ra đúng địa chỉ ví trong DFund.
- Đăng nhập bằng MetaMask, nối MetaMask có sẵn vào tài khoản, hoặc tạo tài khoản chỉ bằng MetaMask (không mật khẩu; máy chủ không cất gì về chìa).
- Đăng nhập Google: chỉ bật khi máy chủ có biến `GOOGLE_CLIENT_ID`. Google chỉ mở phiên; chìa vẫn mở bằng mật khẩu ví. Thiết kế ở [ADR-013](docs/plan-1112/adr/ADR-013-google-login.md) (PROPOSED).

**Ứng dụng:**

- 8 loại quỹ theo chủ đề (Du lịch, Từ thiện, Môi trường…), có hình và bộ màu riêng. Loại quỹ không đổi luật tiền.
- Cộng đồng gom nhiều quỹ; trang cộng đồng có lưới thẻ quỹ và thanh "việc cần bạn".
- Mục tiêu góp có thanh tiến độ đọc từ két; danh sách ai đã góp và nút "Remind"; chuông thông báo trong app.
- Luồng yêu cầu chi cho mẫu CLB: gửi kế hoạch, thảo luận, sửa, rồi đưa lên chuỗi bỏ phiếu; báo cáo kết quả sau khi chi.
- Hộp xác nhận trước mỗi chữ ký đọc số liệu quan trọng thẳng từ két, ví dụ số tiền nhận khi rời quỹ. Có nhãn cảnh báo khi người nhận khoản chi là thành viên duyệt.
- Trang `/audit` công khai, không cần đăng nhập: trình duyệt tự đọc mọi sự kiện của quỹ trên chuỗi, chơi lại theo luật của két và chạy 24 phép kiểm, không hỏi máy chủ DFund. Lệnh tương đương: `pnpm verify:fund <địa chỉ quỹ>`.

## 3. Niềm tin: két giữ tiền, máy chủ thì không

Két là bên duy nhất chuyển được tiền của quỹ. Máy chủ DFund lưu tên, mô tả, lời mời, thông báo và gửi trang web. Máy chủ **không có endpoint nào** tạo đề xuất, bỏ phiếu, thực thi, góp, ủng hộ, rời quỹ hay nhận phần cho quỹ `SharedFund`. Mọi giao dịch tiền do chính người dùng ký trong trình duyệt hoặc trong MetaMask.

| Cần bảo đảm | Ai bảo đảm |
|---|---|
| Tiền chỉ ra khỏi quỹ khi đề xuất đủ phiếu và qua thời gian chờ | Két |
| Mỗi thành viên một phiếu; một đề xuất thực thi tối đa một lần | Két |
| Người rời quỹ nhận đúng phần vốn của mình | Két |
| Ai cũng kiểm được lịch sử mà không cần tin máy chủ | Sự kiện công khai trên chuỗi + trang `/audit` |
| Tên, lời mời, bản nháp, thông báo, danh sách | Máy chủ và cơ sở dữ liệu |

Những việc máy chủ **vẫn** làm được, phải nói rõ:

- Máy chủ gửi mã trang web. Máy chủ bị chiếm thì có thể gửi trang đã sửa để lấy mật khẩu hoặc chìa lúc người dùng gõ.
- Máy chủ cất hộp chìa đã khóa của tài khoản có mật khẩu. Lộ cơ sở dữ liệu thì kẻ xấu phải dò mật khẩu; mật khẩu yếu thì dò được.
- Máy chủ giữ khóa phát tiền thử tUSD. Quỹ CLB kiểu cũ (`CommunityTreasury`) còn dùng relayer: máy chủ gửi hộ phiếu bằng khóa riêng.
- Ở chế độ chia sẻ demo qua link (`pnpm demo:share`), mọi giao dịch đã ký đi qua `/rpc` của máy chủ. Máy chủ không sửa được giao dịch, nhưng giữ lại hoặc làm chậm được.

Chi tiết: [docs/plan-1112/02-rules.md](docs/plan-1112/02-rules.md) §9 và [docs/plan-1112/04-wallet-auth.md](docs/plan-1112/04-wallet-auth.md) §12.

## 4. Kiến trúc

```mermaid
flowchart LR
    B["Trình duyệt (React SPA): tạo và mở chìa, ký giao dịch"] -->|"giao dịch đã ký"| C["Chuỗi EVM: SharedFundFactory, SharedFund, tUSD thử"]
    M["MetaMask (tùy chọn)"] -->|"ký thay chìa trong tab"| C
    B -->|"REST + cookie phiên"| S["Máy chủ Fastify: API + indexer"]
    S -->|"chỉ đọc sự kiện"| C
    S --> D["PostgreSQL (PGlite khi chạy trên máy)"]
```

Trình duyệt gửi giao dịch tiền thẳng lên chuỗi. Máy chủ chỉ đọc sự kiện để dựng danh sách, lịch sử và thông báo. Bộ két cũ (`TreasuryFactory`, `CommunityTreasury`) vẫn được triển khai cùng lượt để làm phương án dự phòng.

| Phần | Thư mục | Công nghệ |
|---|---|---|
| Két | `contracts/` | Solidity 0.8.30, Foundry, OpenZeppelin |
| Máy chủ | `apps/backend/` | Node.js 24, TypeScript, Fastify |
| Giao diện | `apps/web/` | React, Vite, TypeScript, viem |
| Mã dùng chung | `packages/shared/` | ABI, định dạng tiền, bộ kiểm chứng của `/audit` |
| Triển khai | `infra/` | Sổ tay đưa két lên Base Sepolia |

## 5. Chạy trên máy

Cần: Node.js 24 (`.nvmrc`), pnpm 11.20.0 (khai báo trong `package.json`), Foundry (`forge`, `anvil` trên `PATH`). Thư viện của két là Git submodule.

```sh
git submodule update --init --recursive
pnpm install
pnpm demo
```

Chờ terminal in `DFund demo is ready`, rồi mở **http://127.0.0.1:5173**. Bấm **Create an account** để tạo tài khoản bằng tên và mật khẩu. Ví trên chuỗi cục bộ được nạp ETH thử tự động. Chữ trên giao diện là tiếng Anh.

- Dữ liệu chuỗi và cơ sở dữ liệu nằm trong `.demo/` (Git bỏ qua) và được giữ giữa các lần chạy.
- Còn phiên cũ giữ cổng 8545, 3001 hoặc 5173 thì chạy `pnpm demo:stop` trước.
- `pnpm demo:reset` xóa vĩnh viễn dữ liệu demo cục bộ.
- Chia sẻ demo qua link: `pnpm demo:share` (Windows: `share.cmd`), theo [docs/prototype/SHARE_WITH_VSCODE.md](docs/prototype/SHARE_WITH_VSCODE.md).
- Windows báo không tìm thấy `forge`: cài Foundry và thêm vào `PATH`, hoặc đặt `forge.exe`, `anvil.exe` vào `.tools/foundry/`.

## 6. Kiểm thử

```sh
pnpm check            # kiểu, lint, định dạng, test đơn vị (shared, backend, web), test két, build
pnpm test:ui          # test trình duyệt thật (auth, shared, v2, metamask, google); cần pnpm demo đang chạy
pnpm test:local       # luồng đầu-cuối qua API trên chuỗi cục bộ; tự mở và tắt dịch vụ
pnpm test:contracts   # chỉ test két (forge test)
pnpm lint:contracts   # forge fmt --check
pnpm verify:fund <địa chỉ quỹ>   # kiểm chứng một quỹ từ dòng lệnh, như trang /audit
```

Két `SharedFund` còn được soi bằng Slither và `forge lint`; cách chạy và kết quả ở [docs/plan-1112/03-contract.md](docs/plan-1112/03-contract.md) §13. Hai công cụ này không thay được kiểm toán độc lập.

## 7. Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [docs/plan-1112/README.md](docs/plan-1112/README.md) | Kế hoạch tới buổi demo 15/12/2026: quyết định, phạm vi, thứ tự đọc |
| [docs/plan-1112/03-contract.md](docs/plan-1112/03-contract.md) | Thiết kế két `SharedFund`: hàm, sự kiện, lỗi, test |
| [docs/plan-1112/04-wallet-auth.md](docs/plan-1112/04-wallet-auth.md) | Ví và đăng nhập: chìa nằm ở đâu, ai thấy gì |
| [docs/plan-1112/06-gap.md](docs/plan-1112/06-gap.md) | Chỗ khác nhau giữa code, kế hoạch và thiết kế dài hạn |
| [docs/plan-1112/08-demo.md](docs/plan-1112/08-demo.md) | Kịch bản demo và câu hỏi chuẩn bị sẵn |
| [docs/README.md](docs/README.md) | Trên nhánh `main`: bộ thiết kế dài hạn (kiến trúc, đặc tả két, mô hình đe dọa, ADR) |
| [infra/README.md](infra/README.md) | Sổ tay đưa két lên Base Sepolia và verify trên Basescan |

## 8. Giới hạn đã biết

- **Chỉ mạng thử, chỉ tiền thử.** tUSD không có giá trị. DFund chưa chạy trên mainnet và không xử lý tiền thật.
- **Két chưa được kiểm toán độc lập.** Đã có test đơn vị, test bất biến, Slither và `forge lint`; các công cụ này không thay được kiểm toán.
- **Một đa số đủ phiếu vẫn chi được tiền của quỹ**, kể cả cho chính họ. DFund cho người không đồng ý thời gian để rời quỹ; DFund không bảo đảm đa số luôn tốt.
- **DFund không biết các tài khoản có phải cùng một người hay không.** Nhãn "Từ thiện" hay "Môi trường" do người lập quỹ tự chọn.
- **Quên mật khẩu là mất ví** nếu chưa xuất chìa sang MetaMask.
- **Mọi thứ trên chuỗi là công khai:** địa chỉ, số tiền, phiếu, mô tả đề xuất.
- Đăng nhập, máy chủ và giao diện là dịch vụ tập trung (§3).

## 9. Nhóm thực hiện

| Họ và tên        | Mã sinh viên |
| ---------------- | ------------ |
| Nguyễn Công Phúc | 24021598     |
| Đỗ Đức Long      | 24021550     |
