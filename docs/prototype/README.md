# DFund — mục lục tài liệu prototype

> **Lưu trữ.** Thư mục này mô tả **prototype**, tức mã nguồn trên nhánh `dev/long` (contract, backend, web, chế độ demo Anvil). Từ ngày 13/12/2026, mã trên `main` là mã gộp từ `demo`, làm theo [plan-1112](../plan-1112/README.md), không còn là prototype. Luật và lộ trình dẫn tới sản phẩm nằm ở [bộ thiết kế](../README.md). Khi hai bên khác nhau, bộ thiết kế là hướng đi; thư mục này chỉ đúng với mã prototype. Thư mục được giữ cho tới khi mã xây theo bộ thiết kế thay thế hoàn toàn prototype.

Đây là bản đồ của prototype. Mỗi mục dẫn tới đúng file chứa nội dung chi tiết, nên không phải đọc một file dài. Tổng quan ngắn và cách chạy nhanh nằm ở [README gốc](../../README.md).

**DFund** là nền tảng quỹ cộng đồng phi tập trung: một nhóm cùng góp tiền vào một smart contract, cùng bỏ phiếu để chi, và không máy chủ hay cá nhân nào tự rút được tiền. Đồ án môn Công Nghệ Blockchain (lớp `2627I_INT3231_1`).

## Đọc gì trước, tùy mục đích

| Bạn muốn…                                     | Đọc                                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Hiểu dự án trong 5 phút                       | [README gốc](../../README.md)                                                                |
| Hiểu phần mềm, các tính năng & cách sử dụng   | [USER_GUIDE.md](USER_GUIDE.md)                                                            |
| Hiểu kiến trúc & mô tả chi tiết toàn bộ code  | [CODEBASE.md](CODEBASE.md)                                                                |
| Biết vì sao quỹ đồng ý và duyệt chi như vậy   | [GOVERNANCE_DESIGN.md](GOVERNANCE_DESIGN.md)                                              |
| Chạy demo và trình bày với thầy               | [DEMO_SCRIPT.md](DEMO_SCRIPT.md), mục "Chạy nhanh" bên dưới                               |
| Biết hệ thống an toàn tới đâu, giới hạn ở đâu | [THREAT_MODEL.md](THREAT_MODEL.md), [SECURITY_REVIEW.md](../../contracts/SECURITY_REVIEW.md) |
| Chạy lại các bài kiểm thử                     | [TESTING.md](TESTING.md)                                                                  |
| Đưa bản demo lên mạng công khai miễn phí      | [FREE_DEPLOY.md](FREE_DEPLOY.md)                                                          |
| Đóng góp mã nguồn                             | [CONTRIBUTING.md](../../.github/CONTRIBUTING.md)                                             |
| Xem tiến độ và việc còn lại                   | [TODO.md](../../TODO.md)                                                                     |

## Tài liệu theo chủ đề

### Sản phẩm và thiết kế

| File                                             | Nội dung                                                                                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md)               | Mục tiêu, người dùng, quy tắc sản phẩm, luồng trải nghiệm. Viết trước khi có chính sách duyệt chi nâng cao; phần nâng cao xem [GOVERNANCE_DESIGN.md](GOVERNANCE_DESIGN.md)            |
| [GOVERNANCE_DESIGN.md](GOVERNANCE_DESIGN.md)     | Thiết kế quản trị: phiếu và ngưỡng, duyệt theo tầng, thời gian chờ và phủ quyết, ba mẫu chính sách, khôi phục ví, bỏ phiếu không tốn gas, chứng từ neo mã băm, báo cáo, hướng mở rộng |
| [UX_WIREFRAMES.md](UX_WIREFRAMES.md)             | Bố cục các màn hình và nguyên tắc giao diện                                                                                                                                           |
| [FEATURES_BLOCKCHAIN.md](FEATURES_BLOCKCHAIN.md) | Phần nào do smart contract bảo đảm, phần nào do máy chủ, giá trị blockchain của đồ án                                                                                                 |

### An toàn và kiểm chứng

| File                                                  | Nội dung                                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [THREAT_MODEL.md](THREAT_MODEL.md)                    | Ai có thể tấn công, điều gì ngăn họ, những giới hạn thẳng thắn                                      |
| [SECURITY_REVIEW.md](../../contracts/SECURITY_REVIEW.md) | Rà soát contract: 10 bất biến ngẫu nhiên, Slither, phân tích thủ công, giả định                     |
| [TESTING.md](TESTING.md)                              | 7 lớp kiểm thử, cách chạy, và cách kiểm chứng độc lập một quỹ bất kỳ (`/audit`, `pnpm verify:fund`) |

### Vận hành

| File                             | Nội dung                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------ |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | Kịch bản trình bày theo từng phút và câu hỏi thường gặp                        |
| [FREE_DEPLOY.md](FREE_DEPLOY.md) | Chạy cục bộ, triển khai Base Sepolia + Render + Neon + Privy bằng gói miễn phí |

### Tài liệu thêm từ nhánh `demo` (gộp vào `main` ngày 13/12/2026)

Các file dưới đây được viết trên nhánh `demo` và nằm ở `docs/` của nhánh đó. Khi gộp vào `main`, chúng được chuyển vào thư mục này để `docs/` chỉ còn bộ thiết kế. Chúng mô tả code `demo` trước két `SharedFund`; kế hoạch và luật hiện hành tới 15/12/2026 nằm ở [docs/plan-1112/](../plan-1112/README.md).

| File | Nội dung |
| --- | --- |
| [USER_GUIDE.md](USER_GUIDE.md) | Hướng dẫn dùng phần mềm |
| [CODEBASE.md](CODEBASE.md) | Mô tả mã nguồn nhánh `demo` |
| [DFUND_V2_PROPOSAL.md](DFUND_V2_PROPOSAL.md) | Phạm vi và trạng thái bản V2 (`CommunityTreasury`) |
| [DEPLOYMENT_STATUS.md](DEPLOYMENT_STATUS.md) | Trạng thái triển khai và kết quả chạy thử tới 17/11/2026 |
| [SHARE_WITH_VSCODE.md](SHARE_WITH_VSCODE.md) | Chia sẻ demo qua cổng chuyển tiếp của VS Code (`pnpm demo:share`) |
| [AUTONOMOUS_QUEUE.md](AUTONOMOUS_QUEUE.md) | Hàng đợi việc của các session tự động trên `demo` |

## Chạy nhanh

Cần Node.js 24, pnpm 11, Foundry 1.8.1. Chi tiết từng bước ở [README gốc](../../README.md#cài-đặt-và-chạy-thử).

| Lệnh                                 | Việc làm                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `pnpm install`                       | Cài dependencies cho cả workspace                                        |
| `pnpm demo`                          | Khởi động Anvil, deploy contract, backend, web tại http://127.0.0.1:5173 |
| `pnpm demo:stop` / `pnpm demo:reset` | Dừng các dịch vụ giữ cổng / xóa dữ liệu demo                             |
| `pnpm check`                         | Kiểu, lint, định dạng, test TypeScript, test contract, build             |
| `pnpm test:contracts`                | Test Foundry: đơn vị, fuzz, bất biến                                     |
| `pnpm test:local`                    | Đầu cuối qua API và chuỗi, kết thúc bằng kiểm chứng độc lập              |
| `pnpm test:ui`                       | Đầu cuối bằng trình duyệt thật (cần Chrome/Edge)                         |
| `pnpm verify:fund <địa chỉ>`         | Kiểm chứng độc lập một quỹ từ sự kiện trên chuỗi                         |

## Bản đồ mã nguồn

```
DFund/
├── contracts/                     Smart contract (Foundry)
│   ├── src/CommunityFund.sol        Quỹ: đóng góp, đề xuất, phiếu, chính sách, thay ví, chứng từ
│   ├── src/FundFactory.sol          Tạo quỹ; không có quyền gì với quỹ đã tạo
│   ├── src/TestUSD.sol              Token thử nghiệm
│   ├── test/CommunityFund.t.sol         Test lõi: phiếu, thực thi, thành viên, rời quỹ
│   ├── test/CommunityFund.policy.t.sol  Test duyệt theo tầng, hàng chờ, phủ quyết, hủy, đổi chính sách
│   ├── test/CommunityFund.extras.t.sol  Test chữ ký phiếu, chứng từ, thay ví
│   ├── test/CommunityFund.invariant.t.sol  10 bất biến sau chuỗi thao tác ngẫu nhiên
│   └── SECURITY_REVIEW.md           Báo cáo rà soát bảo mật
├── packages/shared/src/           Mã dùng chung cho backend và web
│   ├── abi.ts                       ABI, lỗi contract, dữ liệu ký EIP-712 (`voteTypedData`)
│   ├── format.ts                    Token, ngưỡng, chính sách, mẫu chính sách, thời gian chờ
│   ├── audit.ts                     Bộ kiểm chứng độc lập: dựng lại lịch sử từ sự kiện, 17 kiểm tra
│   └── *.test.ts                    Test cho ba file trên
├── apps/backend/src/              API Fastify
│   ├── index.ts                     Khởi động, `/health`, `/config`, đăng ký route
│   ├── auth.ts                      Đăng nhập bằng chữ ký ví, phiên
│   ├── drafts.ts                    Bản nháp quỹ, lời mời, ngưỡng, chính sách, xác nhận triển khai, danh sách quỹ và thành viên
│   ├── chain.ts                     Kết nối RPC, xác minh giao dịch tạo quỹ
│   ├── indexer.ts                   Đọc sự kiện chuỗi vào cơ sở dữ liệu, lịch sử phân trang
│   ├── membership.ts                Giữ danh sách thành viên theo đúng chuỗi
│   ├── relayer.ts                   Gửi phiếu đã ký hộ và trả gas
│   ├── evidence.ts                  Kho chứng từ (tải lên, liệt kê, tải về)
│   ├── db.ts, helpers.ts, validation.ts  Lược đồ dữ liệu, kiểm tra đầu vào, giới hạn tần suất
│   └── scripts/                     Deploy local/Base Sepolia, smoke test, `verify-fund`
├── apps/web/src/                  Giao diện React + Vite
│   ├── pages/Home.tsx               Danh sách quỹ, tạo quỹ, "Việc cần làm"
│   ├── pages/Draft.tsx              Mời thành viên, chọn ngưỡng và chính sách, triển khai
│   ├── pages/Fund.tsx               Tổng quan, đề xuất, thành viên, lịch sử, báo cáo, xác minh
│   ├── pages/Proposal.tsx           Bỏ phiếu, xếp hàng, phủ quyết, hủy, thực thi, chứng từ
│   ├── pages/Audit.tsx              Trang kiểm chứng công khai, không cần đăng nhập
│   ├── components/                  PolicyEditor, Evidence, Inbox, Report, Layout, VerifyWallet
│   ├── chain.ts, api.ts, proposalText.ts  Đọc/ghi chuỗi, gọi API, mô tả đề xuất
│   └── e2e/ui.test.mjs              Kiểm thử trình duyệt thật
├── scripts/                       demo, demo:stop, demo:reset, ui-test
├── docs/                          Tài liệu (thư mục này)
└── .github/                       CI, hướng dẫn đóng góp, mẫu pull request
```

## Tham chiếu nhanh

### Smart contract `CommunityFund`

| Nhóm                  | Hàm hoặc khái niệm                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tiền                  | `contribute`, `shareOf`, `leave`                                                                                                                                                                                                |
| Đề xuất               | `createProposal(kind, target, value, description)`, `vote`, `voteBySig`, `cancel`                                                                                                                                               |
| Loại đề xuất (`Kind`) | `Spend`, `AddMember`, `RemoveMember`, `SetThreshold`, `SetPolicy`, `ReplaceMember`                                                                                                                                              |
| Trạng thái (`State`)  | `Active`, `Approved`, `Rejected`, `Expired`, `Executed`, `Superseded`, `Queued`, `Cancelled`, `Vetoed`                                                                                                                          |
| Thực thi              | `queue` (khi có thời gian chờ), `veto`, `execute` (chỉ người đã đồng ý)                                                                                                                                                         |
| Chính sách            | `policy()` gồm `largeSpendBps`, `largeThreshold`, `timelock`, `vetoThreshold`; `requiredApprovals(id)`                                                                                                                          |
| Chứng từ              | `attachEvidence(id, digest, label)`                                                                                                                                                                                             |
| Sự kiện               | `Contribution`, `ProposalCreated`, `VoteCast`, `ProposalQueued`, `VetoCast`, `ProposalCancelled`, `ProposalExecuted`, `MemberAdded`, `MemberRemoved`, `MemberReplaced`, `ThresholdChanged`, `PolicyChanged`, `EvidenceAttached` |

Giải thích vì sao thiết kế như vậy: [GOVERNANCE_DESIGN.md](GOVERNANCE_DESIGN.md).

### API backend

| Nhóm                | Route                                                                                                                                                        | File          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| Hệ thống            | `GET /health`, `GET /config`                                                                                                                                 | `index.ts`    |
| Đăng nhập           | `POST /auth/challenge`, `POST /auth/verify`, `POST /auth/logout`, `GET /me`                                                                                  | `auth.ts`     |
| Bản nháp và lời mời | `POST/GET /drafts`, `GET /drafts/:id`, `POST /drafts/:id/invites`, `DELETE /drafts/:id/invites/:token`, `GET /invites/:token`, `POST /invites/:token/accept` | `drafts.ts`   |
| Cấu hình quỹ nháp   | `PATCH /drafts/:id/threshold`, `PATCH /drafts/:id/policy`, `POST /drafts/:id/deployed`                                                                       | `drafts.ts`   |
| Quỹ                 | `GET /funds`, `GET /funds/:address/members`                                                                                                                  | `drafts.ts`   |
| Lịch sử             | `GET /funds/:address/history`                                                                                                                                | `indexer.ts`  |
| Chứng từ            | `POST/GET /funds/:address/evidence`, `GET /funds/:address/evidence/:digest`                                                                                  | `evidence.ts` |
| Phiếu không tốn gas | `POST /relay/vote`                                                                                                                                           | `relayer.ts`  |

### Biến môi trường (backend)

| Biến                         | Ý nghĩa                                                       |
| ---------------------------- | ------------------------------------------------------------- |
| `DEMO_LOCAL=1`               | Chế độ demo cục bộ: Anvil, PGlite, relayer dùng ví Anvil số 9 |
| `DATABASE_URL`               | PostgreSQL (chỉ khi không chạy demo cục bộ)                   |
| `RPC_URL`, `FACTORY_ADDRESS` | Mạng và địa chỉ factory khi triển khai công khai              |
| `WEB_ORIGIN`, `SERVE_WEB`    | Origin được phép / phục vụ luôn giao diện đã build            |
| `RELAYER_PRIVATE_KEY`        | Tùy chọn: ví trả gas hộ phiếu ký; bỏ trống thì tắt            |
| `VITE_PRIVY_APP_ID` (web)    | Đăng nhập Google/ví nhúng khi triển khai công khai            |

## Trạng thái các tài liệu

Các tài liệu viết ở giai đoạn đầu ([PRODUCT_SPEC.md](PRODUCT_SPEC.md), [UX_WIREFRAMES.md](UX_WIREFRAMES.md), [FEATURES_BLOCKCHAIN.md](FEATURES_BLOCKCHAIN.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md)) mô tả luồng cốt lõi và chưa kể hết các tính năng quản trị mới (thời gian chờ, phủ quyết, khôi phục ví, phiếu không tốn gas, chứng từ, báo cáo). Phần đó nằm trọn trong [GOVERNANCE_DESIGN.md](GOVERNANCE_DESIGN.md); [TODO.md](../../TODO.md) ghi lại những gì đã làm và chưa làm.
