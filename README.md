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
- Đăng nhập bằng Google, ví được tạo sẵn khi đăng ký nên người dùng không cần tự cài ví hay quản lý khóa.
- Ví gắn với tài khoản bằng chữ ký xác minh, không ai nhận nhầm địa chỉ của người khác.

**Lập quỹ và mời thành viên**
- Người tạo đặt tên quỹ, chọn loại token, số phiếu tối thiểu cần để duyệt chi (M trên N thành viên) và thời hạn bỏ phiếu.
- Mời bạn bè bằng đường liên kết. Người tạo xem lại danh sách thành viên (tên và địa chỉ đầy đủ) trước khi triển khai quỹ lên blockchain bằng một chữ ký.

**Đóng góp**
- Thành viên góp token vào quỹ. Số dư quỹ và số tiền mỗi người đã góp được đọc trực tiếp từ blockchain.

**Đề xuất chi và bỏ phiếu**
- Bất kỳ thành viên nào cũng có thể đề xuất một khoản chi gồm người nhận, số tiền và mô tả.
- Mỗi thành viên có **một phiếu**, đồng ý hoặc từ chối, không đổi được sau khi bỏ.
- Đề xuất được duyệt ngay khi đủ phiếu đồng ý, và bị bác ngay khi không thể đủ nữa. Quá hạn bỏ phiếu mà chưa đủ thì hết hiệu lực.
- Đề xuất đã duyệt được **thực thi đúng một lần**, tiền chuyển thẳng từ quỹ tới người nhận.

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
                        └── PostgreSQL (hồ sơ, lời mời, bản sao dữ liệu chuỗi để truy vấn nhanh)
```

Điểm mấu chốt: **backend không nằm trên đường đi của giao dịch tiền**. Mọi thao tác đóng góp, đề xuất, bỏ phiếu, thực thi đều do chính thành viên ký và gửi thẳng lên chuỗi. Backend chỉ đọc lại sự kiện để phục vụ danh sách và lịch sử.

## Công nghệ

| Phần | Công nghệ |
|---|---|
| Smart contract | Solidity 0.8.30, [Foundry](https://book.getfoundry.sh/), [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts) v5 |
| Backend | Node.js, TypeScript, [Fastify](https://fastify.dev/) |
| Giao diện | React, Vite, TypeScript |
| Cơ sở dữ liệu | PostgreSQL |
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
│   └── shared/           Mã TypeScript dùng chung giữa backend và web
└── infra/
    └── docker-compose.dev.yml    PostgreSQL cho môi trường phát triển
```

## Cài đặt và chạy thử

**Yêu cầu:** Node.js 24 (xem `.nvmrc`), [pnpm](https://pnpm.io/) 11, [Foundry](https://book.getfoundry.sh/getting-started/installation) 1.8.1, Docker (chỉ cần khi chạy cơ sở dữ liệu).

```bash
# 1. Lấy mã nguồn cùng các thư viện contract (submodule)
git clone --recurse-submodules https://github.com/phuck40clnq/DFund.git
cd DFund

# 2. Cài dependencies cho toàn bộ workspace
pnpm install

# 3. Kiểm tra kiểu TypeScript
pnpm check # Chạy toàn bộ kiểm tra

# 4. Chạy kiểm thử smart contract
pnpm test:contracts

# 5. Chạy backend (http://localhost:3001/health)
pnpm dev:backend

# 6. Chạy giao diện web (http://localhost:5173)
pnpm dev:web

# 7. Khi cần cơ sở dữ liệu
docker compose -f infra/docker-compose.dev.yml up -d
```

Nếu đã clone mà thiếu thư viện contract: `git submodule update --init --recursive`.

## Trạng thái hiện tại

Dự án đang phát triển. Đã có:

| Phần | Đã có |
|---|---|
| Contract | Token thử nghiệm `TestUSD` (6 chữ số thập phân, mint có giới hạn) kèm kiểm thử |
| Backend | Khung Fastify với endpoint `/health` |
| Web | Khung React + Vite |
| Hạ tầng | Docker Compose cho PostgreSQL |

Các contract quỹ và quản trị, tích hợp ví, đồng bộ dữ liệu chuỗi và giao diện đầy đủ là các phần đang được xây dựng theo các tính năng ở trên.

## Quy trình phát triển

Xem [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) về quy trình nhánh, PR và quy tắc commit. Trước khi mở PR, chạy `pnpm check`.

## Ghi chú

Đây là sản phẩm học tập của học phần Công Nghệ Blockchain, chưa qua kiểm toán bảo mật và không dùng cho tiền thật.
