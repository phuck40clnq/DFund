# DFund

**Quỹ chung mà không ai, kể cả người lập quỹ hay máy chủ DFund, rút được tiền một mình.**

Đồ án môn Công nghệ Blockchain (lớp `2627I_INT3231_1`). Bản công khai: **<https://dfund.pages.dev>**, chạy trên mạng thử Base Sepolia, chỉ có tiền thử. Xưởng tạo két đã verify trên Basescan: [`SharedFundFactory` 0x9CA5…9B2E](https://sepolia.basescan.org/address/0x9CA57939a7503Ddf6b72aBDcc7cb2E35fD7c9B2E#code).

## Nhóm thực hiện

| Họ và tên        | Mã sinh viên |
| ---------------- | ------------ |
| Nguyễn Công Phúc | 24021598     |
| Đỗ Đức Long      | 24021550     |

![Trang quỹ Nhóm bạn "Quỹ cà phê thứ Bảy": cần 2 trên 3 phiếu, số dư $1500 gồm vốn thành viên $1000 và ngăn chung $500, mục tiêu góp đạt 75%](docs/images/readme/fund-page.webp)

## DFund trong 1 phút

Tiền của nhóm nằm trong một smart contract trên blockchain, gọi là **két**, không nằm trong tài khoản của ai. Muốn chi tiền phải đi đủ các bước dưới đây, và két tự kiểm từng bước.

```mermaid
flowchart LR
    A["Góp hoặc ủng hộ tUSD vào két"] --> B["Thành viên tạo đề xuất chi"]
    B --> C{"Đủ phiếu đồng ý trước hạn?"}
    C -->|"đủ"| D["Chờ bắt buộc: 60 giây tới 14 ngày"]
    D -->|"hết giờ chờ"| E["Bất kỳ ai bấm thực thi, trong 7 ngày"]
    E --> F["Két chuyển đúng số tiền cho đúng người nhận"]
    C -->|"không đủ"| X["Đề xuất dừng"]
    D -->|"bị phủ quyết, nếu quỹ bật"| X
    D -.->|"không đồng ý"| L["Rời quỹ, mang phần vốn đi. Mọi đề xuất đang mở bị thay thế"]
```

## Hai mẫu quỹ, một két

Hai mẫu khác nhau ở một câu hỏi: tiền bỏ vào **còn là của người bỏ** (mẫu Nhóm bạn: "góp"), hay **cho hẳn** (mẫu CLB: "ủng hộ")? Cả hai chạy trên cùng một két `SharedFund` có hai ngăn.

```mermaid
flowchart LR
    G["Thành viên góp (mẫu Nhóm bạn)"] -->|"nhận đơn vị sở hữu"| V
    U["Ai cũng ủng hộ được (mẫu CLB)"] -->|"cho hẳn"| P
    subgraph K["Một két SharedFund"]
        V["Ngăn vốn thành viên"]
        P["Ngăn chung"]
    end
    P -->|"chi trước"| S["Khoản chi đã duyệt"]
    V -->|"chỉ khi ngăn chung không đủ"| S
    V -->|"rời quỹ: lấy đúng phần của mình"| R["Người rời quỹ"]
```

## Ai giữ tiền, ai không

```mermaid
flowchart LR
    U["Bạn: ví trong trình duyệt hoặc MetaMask"] -->|"ký mọi giao dịch tiền"| K["Két SharedFund trên chuỗi: giữ tiền và luật"]
    U -->|"tên, lời mời, bản nháp"| S["Máy chủ DFund"]
    S -->|"chỉ đọc sự kiện"| K
    S --> D[("CSDL: tên, thông báo, hộp chìa đã khóa")]
    A["Trang /audit: ai cũng kiểm lại được"] -->|"đọc thẳng chuỗi, 24 phép kiểm"| K
```

Máy chủ **không có endpoint nào** tạo đề xuất, bỏ phiếu, thực thi, góp, ủng hộ, rời quỹ hay nhận phần cho quỹ `SharedFund`. Những việc máy chủ **vẫn** làm được, phải nói rõ:

- **Gửi mã trang web.** Máy chủ bị chiếm thì có thể gửi trang đã sửa để lấy mật khẩu hoặc chìa lúc người dùng gõ.
- **Cất hộp chìa đã khóa** của tài khoản có mật khẩu. Lộ cơ sở dữ liệu thì kẻ xấu phải dò mật khẩu; mật khẩu yếu thì dò được.
- **Giữ khóa phát tiền thử tUSD.** Quỹ CLB kiểu cũ (`CommunityTreasury`) còn dùng relayer: máy chủ gửi hộ phiếu bằng khóa riêng.
- **Chế độ chia sẻ demo** (`pnpm demo:share`): mọi giao dịch đã ký đi qua `/rpc` của máy chủ. Máy chủ không sửa được giao dịch, nhưng giữ lại hoặc làm chậm được.

## Xem tận mắt

| Đề xuất chi: phiếu và thời gian chờ | Hộp xác nhận trước khi ký (cửa sổ của demo_c) |
| --- | --- |
| ![Đề xuất chi $900: đủ 2 phiếu đồng ý cần có (quỹ 3 người, demo_c chưa bỏ phiếu), sẵn sàng thực thi, còn 6 ngày 23 giờ để thực thi](docs/images/readme/proposal.webp) | ![Hộp xác nhận trước khi demo_c rời quỹ: nhận $200, 1 đề xuất đang mở sẽ bị thay thế, tiền ủng hộ ở lại quỹ](docs/images/readme/confirm-dialog.webp) |

![Trang Verify (/audit): qua cả 24 phép kiểm trên 9 sự kiện và 4 lần chuyển token](docs/images/readme/audit.webp)

Ảnh chụp từ bản chạy trên máy (chuỗi Anvil), chỉ dùng tài khoản mẫu. Thời gian chờ 2 phút là mẫu luật chỉ có trên máy; số khối nhỏ (0 tới 58) cũng do chuỗi cục bộ.

## Chạy thử

Cách nhanh nhất: mở <https://dfund.pages.dev> và tạo tài khoản bằng tên và mật khẩu, hoặc bằng MetaMask. Chạy trên máy cần Node.js 24, pnpm 11.20.0 và Foundry:

```sh
git submodule update --init --recursive
pnpm install
pnpm demo   # chờ "DFund demo is ready", rồi mở http://127.0.0.1:5173
```

<details>
<summary><b>Chạy trên máy: chi tiết</b></summary>

- Bấm **Create an account** để tạo tài khoản bằng tên và mật khẩu. Ví trên chuỗi cục bộ được nạp ETH thử tự động. Chữ trên giao diện là tiếng Anh.
- Thư viện của két là Git submodule. `forge` và `anvil` phải có trên `PATH`.
- Dữ liệu chuỗi và cơ sở dữ liệu nằm trong `.demo/` (Git bỏ qua) và được giữ giữa các lần chạy.
- Còn phiên cũ giữ cổng 8545, 3001 hoặc 5173 thì chạy `pnpm demo:stop` trước.
- `pnpm demo:reset` xóa vĩnh viễn dữ liệu demo cục bộ.
- Chia sẻ demo qua link: `pnpm demo:share` (Windows: `share.cmd`), theo [docs/prototype/SHARE_WITH_VSCODE.md](docs/prototype/SHARE_WITH_VSCODE.md).
- Windows báo không tìm thấy `forge`: cài Foundry và thêm vào `PATH`, hoặc đặt `forge.exe`, `anvil.exe` vào `.tools/foundry/`.

</details>

<details>
<summary><b>Tính năng đầy đủ</b></summary>

**Két `SharedFund`** (`contracts/src/shared/`):

- Góp vào ngăn vốn thành viên và nhận đơn vị sở hữu. Ủng hộ vào ngăn chung; ai cũng ủng hộ được, kể cả người ngoài quỹ.
- Đề xuất 7 loại: chi tiền, thêm thành viên, loại thành viên, thay ví, đổi ngưỡng, đổi luật, giải thể. Mỗi thành viên một phiếu; mỗi đề xuất thực thi tối đa một lần.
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

</details>

<details>
<summary><b>Kiến trúc</b></summary>

```mermaid
flowchart LR
    B["Trình duyệt (React SPA): tạo và mở chìa, ký giao dịch"] -->|"giao dịch đã ký"| C["Chuỗi EVM: SharedFundFactory, SharedFund, tUSD thử"]
    M["MetaMask (tùy chọn)"] -->|"ký thay chìa trong tab"| C
    B -->|"REST + cookie phiên"| S["Máy chủ Fastify: API + indexer"]
    S -->|"chỉ đọc sự kiện"| C
    S --> D["PostgreSQL (PGlite khi chạy trên máy)"]
```

Bộ két cũ (`TreasuryFactory`, `CommunityTreasury`) vẫn được triển khai cùng lượt để làm phương án dự phòng. Bản công khai: web trên Cloudflare Pages, máy chủ trên Render, cơ sở dữ liệu trên Supabase ([infra/README.md](infra/README.md)).

| Phần | Thư mục | Công nghệ |
|---|---|---|
| Két | `contracts/` | Solidity 0.8.30, Foundry, OpenZeppelin |
| Máy chủ | `apps/backend/` | Node.js 24, TypeScript, Fastify |
| Giao diện | `apps/web/` | React, Vite, TypeScript, viem |
| Mã dùng chung | `packages/shared/` | ABI, định dạng tiền, bộ kiểm chứng của `/audit` |
| Triển khai | `infra/` | Sổ tay đưa két lên Base Sepolia và đưa bản công khai lên mạng |

</details>

<details>
<summary><b>Kiểm thử</b></summary>

```sh
pnpm check            # kiểu, lint, định dạng, test đơn vị (shared, backend, web), test két, build
pnpm test:ui          # test trình duyệt thật (auth, shared, v2, metamask, google); cần pnpm demo đang chạy
pnpm test:local       # luồng đầu-cuối qua API trên chuỗi cục bộ; tự mở và tắt dịch vụ
pnpm test:contracts   # chỉ test két (forge test)
pnpm lint:contracts   # forge fmt --check
pnpm verify:fund <địa chỉ quỹ>   # kiểm chứng một quỹ từ dòng lệnh, như trang /audit
```

Két `SharedFund` còn được soi bằng Slither và `forge lint`; cách chạy và kết quả ở [docs/plan-1112/03-contract.md](docs/plan-1112/03-contract.md) §13. Hai công cụ này không thay được kiểm toán độc lập.

</details>

<details>
<summary><b>Tài liệu</b></summary>

| Tài liệu | Nội dung |
|---|---|
| [docs/plan-1112/README.md](docs/plan-1112/README.md) | Kế hoạch tới buổi demo 15/12/2026: quyết định, phạm vi, thứ tự đọc |
| [docs/plan-1112/03-contract.md](docs/plan-1112/03-contract.md) | Thiết kế két `SharedFund`: hàm, sự kiện, lỗi, test |
| [docs/plan-1112/04-wallet-auth.md](docs/plan-1112/04-wallet-auth.md) | Ví và đăng nhập: chìa nằm ở đâu, ai thấy gì |
| [docs/plan-1112/06-gap.md](docs/plan-1112/06-gap.md) | Chỗ khác nhau giữa code, kế hoạch và thiết kế dài hạn |
| [docs/plan-1112/08-demo.md](docs/plan-1112/08-demo.md) | Kịch bản demo và câu hỏi chuẩn bị sẵn |
| [docs/README.md](docs/README.md) | Bộ thiết kế dài hạn: kiến trúc, đặc tả két, mô hình đe dọa, ADR |
| [infra/README.md](infra/README.md) | Sổ tay đưa két lên Base Sepolia, verify trên Basescan và đưa bản công khai lên mạng |

Chi tiết về niềm tin: [docs/plan-1112/02-rules.md](docs/plan-1112/02-rules.md) §9 và [docs/plan-1112/04-wallet-auth.md](docs/plan-1112/04-wallet-auth.md) §12.

</details>

## Giới hạn đã biết

- **Chỉ mạng thử, chỉ tiền thử.** tUSD không có giá trị. DFund chưa chạy trên mainnet và không xử lý tiền thật.
- **Két chưa được kiểm toán độc lập.** Đã có test đơn vị, test bất biến, Slither và `forge lint`; các công cụ này không thay được kiểm toán.
- **Một đa số đủ phiếu vẫn chi được tiền của quỹ**, kể cả cho chính họ. DFund cho người không đồng ý thời gian để rời quỹ; DFund không bảo đảm đa số luôn tốt.
- **DFund không biết các tài khoản có phải cùng một người hay không.** Nhãn "Từ thiện" hay "Môi trường" do người lập quỹ tự chọn.
- **Quên mật khẩu là mất ví** nếu chưa xuất chìa sang MetaMask.
- **Mọi thứ trên chuỗi là công khai:** địa chỉ, số tiền, phiếu, mô tả đề xuất.
- **Trang `/audit` trên bản công khai chậm dần theo tuổi quỹ.** Trình duyệt đọc lịch sử quỹ từ RPC công khai `sepolia.base.org`, mỗi lần tối đa 200 khối (giới hạn của RPC này). Ước tính từ số đo ngày 13/12/2026 (khoảng 0,45 giây mỗi 200 khối): khoảng 10 giây với quỹ vài giờ tuổi, vài phút với quỹ vài ngày tuổi; quỹ vài tháng tuổi có thể không chạy xong.
- **Bản công khai chạy trên gói miễn phí.** Máy chủ ngủ sau 15 phút không ai dùng, lần gọi API đầu tiên sau đó chờ khoảng 1 phút; cơ sở dữ liệu tạm dừng sau 7 ngày không hoạt động ([infra/README.md](infra/README.md)).
- Đăng nhập, máy chủ và giao diện là dịch vụ tập trung (mục "Ai giữ tiền, ai không").
