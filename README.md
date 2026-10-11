# DFund — Nền tảng quỹ cộng đồng phi tập trung

> Một nhóm người cùng góp tiền, cùng bàn, cùng bỏ phiếu, và cùng quyết định chi tiêu quỹ. **Không máy chủ, công ty hay cá nhân nào có thể tự ý rút tiền.**

Đồ án môn **Công Nghệ Blockchain** (lớp `2627I_INT3231_1`).

## Nhóm thực hiện

| Họ và tên        | Mã sinh viên |
| ---------------- | ------------ |
| Nguyễn Công Phúc | 24021598     |
| Đỗ Đức Long      | 24021550     |

## Bài toán

Năm người bạn cùng lập quỹ cho một chuyến đi. Ai đó phải giữ tiền, và những câu hỏi quen thuộc xuất hiện: người giữ có dùng đúng mục đích không? Ai chi, chi bao nhiêu, đã ai đồng ý chưa? Với tài khoản chung ở ngân hàng hay ví điện tử, **bên vận hành luôn có toàn quyền** với số tiền, và các thành viên chỉ có thể tin họ.

DFund trả lời câu hỏi sau: _làm sao để một nhóm cùng kiểm soát và chi tiêu một quỹ chung mà không trao cho bất kỳ máy chủ trung tâm nào quyền tự ý rút tiền?_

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

**Quản trị on-chain và quyền rút phần**

- **Thêm thành viên, loại thành viên và đổi ngưỡng duyệt** đều là đề xuất, đi qua đúng luồng bỏ phiếu như khoản chi. Không có quản trị viên.
- **Tự rời quỹ** không cần ai đồng ý khi còn ít nhất hai thành viên: người rời nhận lại số dư quỹ chia theo tỷ lệ số tiền đã góp. Người bị loại cũng nhận phần của mình trong cùng giao dịch. Khi chỉ còn một thành viên, người đó có thể tự duyệt khoản chi để chuyển số dư còn lại.
- Khi luật đổi (thành viên hoặc ngưỡng), các đề xuất đang mở chuyển sang **Bị thay thế** vì đã được bỏ phiếu theo luật khác.

**Duyệt chi hợp lý** (xem [thiết kế quản trị](docs/prototype/GOVERNANCE_DESIGN.md))

- **Duyệt theo tầng:** khoản chi lớn hơn một tỷ lệ số dư quỹ, và mọi thay đổi luật quỹ, cần nhiều phiếu hơn khoản nhỏ.
- **Thời gian chờ và phủ quyết:** đề xuất đủ phiếu phải xếp hàng và chờ (1 phút đến 14 ngày) trước khi chi; trong lúc chờ thành viên có thể rời quỹ hoặc phủ quyết. Người đề xuất hủy được đề xuất của mình.
- **Ba mẫu chính sách** (Đơn giản, Cân bằng, Nghiêm ngặt) chọn lúc tạo quỹ, đổi sau đó bằng bỏ phiếu.
- **Khôi phục ví:** thay ví thành viên mất khóa bằng ví mới; cần mọi người còn lại đồng ý, chờ 3 ngày, và chủ ví cũ phủ quyết được một mình.
- **Bỏ phiếu không tốn gas:** ký phiếu bằng EIP-712, máy chủ gửi hộ; hợp với ví nhúng chưa có ETH.
- **Chứng từ neo mã băm:** hóa đơn, biên lai đính kèm đề xuất; mã SHA-256 nằm trên chuỗi, tải về là tự kiểm tra khớp.
- **Báo cáo và hộp "Việc cần làm":** biểu đồ đóng góp và số dư, xuất CSV, danh sách việc đang chờ bạn.

**Minh bạch và kiểm chứng độc lập**

- Lịch sử đóng góp, đề xuất, phiếu bầu, thay đổi thành viên và các lần chi đều có liên kết tới giao dịch trên blockchain explorer.
- Giao diện có mục "Xác minh trên chuỗi", đối chiếu dữ liệu máy chủ hiển thị với dữ liệu thật trên blockchain.
- **Trang `/audit/<địa chỉ quỹ>` không cần đăng nhập và không hỏi máy chủ DFund.** Nó dựng lại toàn bộ lịch sử từ sự kiện trên chuỗi rồi kiểm tra: chỉ thành viên mới hành động, mỗi người một phiếu, không khoản chi nào thực thi hai lần, mọi khoản chi đủ đa số, số dư khớp với tổng góp trừ tổng chi, số phiếu và số tiền góp khớp với contract. Lệnh tương đương: `pnpm verify:fund <địa chỉ quỹ>`.

## Vì sao cần blockchain

| Cần đảm bảo                                                | Ai bảo đảm                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| Tiền chỉ ra khỏi quỹ khi đủ phiếu duyệt                    | Smart contract                                                              |
| Mỗi thành viên chỉ một phiếu, không sửa được phiếu         | Smart contract                                                              |
| Một khoản chi không thể thực thi hai lần                   | Smart contract                                                              |
| Luật của quỹ chỉ đổi bằng bỏ phiếu, không có quản trị viên | Smart contract (không có vai trò đặc quyền, không nâng cấp được)            |
| Người rời hoặc bị loại luôn nhận lại phần của mình         | Smart contract (`leave()` và loại thành viên trả tiền trong cùng giao dịch) |
| Ai cũng kiểm chứng được lịch sử mà không cần tin máy chủ   | Blockchain (sự kiện công khai) + trang `/audit` và `pnpm verify:fund`       |
| Đăng nhập, hồ sơ, lời mời, danh sách và tìm kiếm nhanh     | Máy chủ backend và cơ sở dữ liệu                                            |

Máy chủ backend **không có khóa nào để ký thay thành viên** và không có đường nào để chuyển tiền quỹ. Nếu backend hay cơ sở dữ liệu bị sửa, sai lệch chỉ nằm ở phần hiển thị và có thể phát hiện bằng cách đối chiếu với blockchain. Tiền và luật nằm trên chuỗi, không nằm ở máy chủ.

## Giới hạn cần biết

DFund là ứng dụng dựa trên blockchain, **không phải hệ thống phi tập trung hoàn toàn**:

- Với chính sách **Đơn giản** (không thời gian chờ), một **đa số** thành viên đủ phiếu có thể chi hết quỹ và thực thi ngay. Bật thời gian chờ (mẫu Cân bằng/Nghiêm ngặt) để người thiểu số có thời gian rời quỹ hoặc phủ quyết; xem [thiết kế quản trị](docs/prototype/GOVERNANCE_DESIGN.md).
- Chưa được kiểm toán độc lập. Đã tự rà soát bằng test ngẫu nhiên và Slither, xem [báo cáo bảo mật](contracts/SECURITY_REVIEW.md) và [mô hình đe dọa](docs/prototype/THREAT_MODEL.md).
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

| Phần             | Công nghệ                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Smart contract   | Solidity 0.8.30, [Foundry](https://book.getfoundry.sh/), [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts) v5 |
| Backend          | Node.js, TypeScript, [Fastify](https://fastify.dev/)                                                                          |
| Giao diện        | React, Vite, TypeScript                                                                                                       |
| Cơ sở dữ liệu    | PGlite trong demo cục bộ; PostgreSQL server là cấu hình tùy chọn                                                              |
| Quản lý mã nguồn | Monorepo dùng [pnpm workspaces](https://pnpm.io/workspaces)                                                                   |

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
│   └── shared/           ABI, định dạng token, quy tắc ngưỡng và bộ kiểm chứng độc lập (audit)
├── docs/                 Đặc tả, wireframe, mô hình đe dọa, kịch bản trình bày, hướng dẫn triển khai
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

### Kịch bản trình bày

Kịch bản đầy đủ theo từng phút, kèm câu hỏi thường gặp, nằm ở [docs/prototype/DEMO_SCRIPT.md](docs/prototype/DEMO_SCRIPT.md). Tóm tắt: tạo quỹ và mời hai bạn (nút **Mở với vai trò Bình/Chi**) → góp tiền → đề xuất chi, hai phiếu đồng ý, thực thi → một đề xuất bị bác hoặc hết hạn (nút **⏩ Tua tới sau hạn bỏ phiếu**) → thêm một thành viên bằng bỏ phiếu → một thành viên rời quỹ và nhận lại phần của mình → mở `/audit/<địa chỉ quỹ>` để chứng minh không cần tin máy chủ.

`pnpm --filter @dfund/backend smoke:local` có thể chạy ở cửa sổ khác khi demo đang mở để tự kiểm tra toàn bộ luồng, gồm cả nhánh bị bác.

Các khóa ví Anvil trong demo là khóa thử nghiệm công khai. Chỉ dùng chế độ này trên máy cá nhân và không chuyển tài sản thật vào các địa chỉ demo.

## Triển khai công khai bằng gói miễn phí

Nếu trình bày bằng đường dẫn công khai, dùng Base Sepolia, PostgreSQL, Privy và một Render web service phục vụ cả giao diện lẫn API. Làm theo [docs/prototype/FREE_DEPLOY.md](docs/prototype/FREE_DEPLOY.md) và kiểm tra toàn bộ luồng trước buổi demo. Bản công khai chưa được kiểm thử đầu cuối vì chưa tạo dịch vụ và triển khai contract; bản cục bộ đã được kiểm thử tự động.

## Kiểm thử và tài liệu

**Mục lục đầy đủ, bản đồ mã nguồn và tham chiếu API: [docs/prototype/README.md](docs/prototype/README.md).**

**Bản demo cục bộ đã hoàn chỉnh** và chạy hoàn toàn miễn phí (Anvil + PGlite, không cần tài khoản hay tiền thật). Chi tiết cách chạy từng lớp kiểm thử và kết quả gần nhất: [docs/prototype/TESTING.md](docs/prototype/TESTING.md).

| Tài liệu                                                     | Nội dung                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| [docs/prototype/PRODUCT_SPEC.md](docs/prototype/PRODUCT_SPEC.md)                 | Quy tắc sản phẩm và luồng người dùng                         |
| [docs/prototype/FEATURES_BLOCKCHAIN.md](docs/prototype/FEATURES_BLOCKCHAIN.md)   | Tính năng, quy tắc on-chain và giá trị blockchain của đồ án  |
| [docs/prototype/UX_WIREFRAMES.md](docs/prototype/UX_WIREFRAMES.md)               | Bố cục các màn hình                                          |
| [docs/prototype/THREAT_MODEL.md](docs/prototype/THREAT_MODEL.md)                 | Ai có thể làm gì sai và điều gì ngăn họ; giới hạn thẳng thắn |
| [contracts/SECURITY_REVIEW.md](contracts/SECURITY_REVIEW.md) | Rà soát bảo mật contract: test bất biến, Slither             |
| [docs/prototype/TESTING.md](docs/prototype/TESTING.md)                           | Các lớp kiểm thử và cách chạy lại                            |
| [docs/prototype/DEMO_SCRIPT.md](docs/prototype/DEMO_SCRIPT.md)                   | Kịch bản trình bày và câu hỏi thường gặp                     |
| [docs/prototype/FREE_DEPLOY.md](docs/prototype/FREE_DEPLOY.md)                   | Chạy cục bộ và triển khai công khai miễn phí                 |
| [TODO.md](TODO.md)                                           | Tiến độ                                                      |
