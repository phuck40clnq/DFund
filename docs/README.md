# DFund — Bộ thiết kế

**DFund** là nền tảng quỹ cộng đồng phi tập trung: một nhóm cùng góp tiền vào smart contract, cùng bỏ phiếu để chi, và không máy chủ hay cá nhân nào tự rút được tiền. Bắt đầu từ [00 Tổng quan](00-overview.md).

Đây là **bộ luật và lộ trình** dẫn DFund tới một sản phẩm thật, thông qua các bản thiết kế tỉ mỉ. Nó không phải một phiên bản phát hành; nó là nền mà mọi phiên bản về sau xây lên. Nó là "hợp đồng" giữa mọi thành phần (contract, backend, indexer, giao diện, vận hành) và giữa những người làm ra chúng. Kế hoạch triển khai chi tiết được lập riêng dựa trên bộ này.

- Mã trên `main` từ ngày 13/12/2026 là mã gộp từ nhánh `demo` (PR #38), làm theo luật ở [plan-1112/](plan-1112/README.md); chỗ lệch với bộ thiết kế này ghi ở [plan-1112/06-gap.md](plan-1112/06-gap.md). ADR đưa hai bộ luật về một làm sau 15/12/2026 ([06](plan-1112/06-gap.md) §4 bước 7).
- Mã prototype cũ nằm trên nhánh `dev/long`; tài liệu của nó nằm ở [prototype/](prototype/README.md). Khi prototype và bộ thiết kế khác nhau, bộ thiết kế là hướng đi.
- Quy ước viết tài liệu và viết mã: [02 Quy ước](02-conventions.md). Mọi người (và trợ lý AI) đều tuân theo.

## 1. Bản đồ tài liệu

| Nhóm | Tài liệu | Trả lời câu hỏi |
|---|---|---|
| **Chung** | [00 Tổng quan](00-overview.md) | DFund là gì, bảo đảm gì, nguyên tắc, phạm vi, định hướng dài hạn |
| | [01 Thuật ngữ](01-glossary.md) | Mỗi từ có nghĩa chính xác là gì |
| | [02 Quy ước](02-conventions.md) | Viết tài liệu và mã thế nào cho thống nhất |
| **Sản phẩm** | [10 Người dùng và tình huống](product/10-users-and-use-cases.md) | Ai dùng, để làm gì |
| | [11 Tính năng](product/11-features.md) | Có những tính năng nào, phạm vi, tiêu chí chấp nhận, yêu cầu phi chức năng |
| | [12 Quy tắc nghiệp vụ](product/12-business-rules.md) | Luật của sản phẩm (BR-xx) |
| | [13 Luồng nghiệp vụ](product/13-business-flows.md) | Từng luồng đầu-cuối diễn ra thế nào |
| **Kiến trúc** | [20 Kiến trúc tổng thể](architecture/20-system-architecture.md) | Thành phần, tiến trình, triển khai, công nghệ, đồng thuận, hướng tiến hóa |
| | [21 Tin cậy và ranh giới](architecture/21-trust-and-boundaries.md) | Ai có quyền gì, dữ liệu nằm đâu, khóa nào làm được gì |
| **On-chain** | [30 Đặc tả contract](onchain/30-contract-spec.md) | Từng hàm, thứ tự kiểm tra, lỗi, sự kiện |
| | [31 Máy trạng thái](onchain/31-state-machines.md) | Trạng thái đề xuất, quỹ, thành viên; ranh giới thời gian |
| | [32 Kế toán phần sở hữu](onchain/32-share-accounting.md) | Công thức tiền, chứng minh, ví dụ |
| | [33 Sự kiện và lỗi](onchain/33-events-and-errors.md) | Hợp đồng sự kiện cho indexer; thông điệp lỗi |
| | [34 Bất biến](onchain/34-invariants.md) | Điều gì luôn đúng |
| **Off-chain** | [40 Xác thực, ví, gas](offchain/40-auth-wallet-gas.md) | Đăng nhập, liên kết ví, EIP-7702, tài trợ gas |
| | [41 Backend](offchain/41-backend.md) | Module, tiến trình, job, cấu hình |
| | [42 Mô hình dữ liệu](offchain/42-data-model.md) | Lược đồ PostgreSQL |
| | [43 Indexer](offchain/43-indexer.md) | Thuật toán, phép chiếu, reorg |
| | [44 API](offchain/44-api.md) | Hợp đồng REST |
| | [45 Thông báo](offchain/45-notifications.md) | Loại thông báo, kênh, giao nhận |
| | [46 Chứng từ và tệp](offchain/46-evidence-files.md) | Tải lên, băm, kiểm tra khớp |
| | [47 Frontend](offchain/47-frontend.md) | Lớp dữ liệu, xác nhận trước khi ký, vòng đời giao dịch |
| **Bảo mật** | [50 Mô hình đe dọa](security/50-threat-model.md) | Ai có thể làm gì sai, điều gì ngăn họ |
| **Chất lượng** | [60 Kiểm thử](quality/60-testing.md) | Test gì, đến mức nào |
| **Vận hành** | [70 Môi trường và triển khai](operations/70-environments-and-deployment.md) | Tham số theo mạng, quy trình triển khai |
| | [71 Vận hành và giám sát](operations/71-operations-and-monitoring.md) | SLO, cảnh báo, runbook |
| | [72 Cổng mainnet](operations/72-mainnet-gate.md) | Cần gì trước khi dùng tiền thật |
| **Trải nghiệm** | [80 Trải nghiệm người dùng](ux/80-user-experience.md) | Màn hình, chữ trên giao diện, design system |
| **Quyết định** | [adr/](adr/README.md) | Vì sao chọn như vậy (ADR-001…012) |

## 2. Đọc theo vai trò

| Bạn là… | Đọc theo thứ tự |
|---|---|
| Người mới vào dự án | 00 → 01 → 10 → 13 → 20 → 21 → 12 |
| Người viết contract | 01 → 12 → 30 → 31 → 32 → 33 → 34 → 50 → 60 §3 |
| Người viết backend, indexer | 20 → 21 → 40 → 41 → 42 → 43 → 44 → 45 → 46 → 60 §5–6 |
| Người viết giao diện | 10 → 13 → 80 → 47 → 40 → 44 → 33 §2 → 60 §7 |
| Người review bảo mật | 21 → 34 → 50 → 30 → 40 → 47 §5 |
| Người vận hành | 20 §5–6 → 70 → 71 → 72 |
| Giảng viên, người kiểm chứng | 00 → 21 §7 → 30 → 32 → 34 → 47 §8 |

## 3. Trạng thái tài liệu

Mọi tài liệu trong bộ này đang ở trạng thái **Bản nháp, chờ hai thành viên review** (ngày 2026-10-09). Sau khi review, từng tài liệu chuyển sang "Đã duyệt" theo [02](02-conventions.md) §A13. Riêng [30](onchain/30-contract-spec.md)–[33](onchain/33-events-and-errors.md), khi được duyệt sẽ trở thành **đặc tả đóng băng** của factory phiên bản 1.

## 4. Tổng hợp quyết định

### 4.1 DECIDED (từ Phase 0 và đầu bài)

| Quyết định | Nguồn |
|---|---|
| Nguyên tắc gốc: backend không có quyền đơn phương với tiền; contract là thẩm quyền duy nhất | [00](00-overview.md) §2, ADR-001 |
| Modular monolith; không microservices, Kubernetes, message broker, chuỗi riêng, tokenomics, khung DAO | ADR-001 |
| Quy tắc phân loại on-chain/off-chain | ADR-002, [21](architecture/21-trust-and-boundaries.md) §3.1 |
| Máy chủ DFund không giữ khóa người dùng, không có quyền ký thay; tính năng ký phía máy chủ của nhà cung cấp ví luôn tắt | ADR-004 |
| Không bên nào ngoài thành viên đổi được mã, luật hay tiền của quỹ (không admin, không nâng cấp) | ADR-006 |
| Số tiền là số nguyên đơn vị gốc ở mọi tầng | ADR-008 |
| Tuyên bố trung thực về mức phi tập trung | [21](architecture/21-trust-and-boundaries.md) §7 |
| Giả định tin cậy: một đa số đủ phiếu kiểm soát quỹ | ADR-003 |

### 4.2 Quyết định quy trình (Phúc, 2026-10-09)

- Thiết kế lại toàn bộ trước khi viết mã; bộ tài liệu nằm trong repo công khai tại `docs/`.
- Nội dung tiếng Việt, tên file và định danh tiếng Anh ([02](02-conventions.md) §A1).
- Mã trên nhánh `dev/long` được giữ làm prototype để tham khảo; tài liệu của nó chuyển vào [prototype/](prototype/README.md).

### 4.3 PROPOSED (chờ hai thành viên xác nhận)

| Quyết định | ADR |
|---|---|
| Mục tiêu production; mainnet là cổng, không phải ngày | [ADR-009](adr/ADR-009-production-and-mainnet-gate.md) |
| Privy + ví nhúng EIP-7702 + tài trợ gas; bỏ relayer của prototype; SIWE; Bearer token | [ADR-010](adr/ADR-010-wallet-auth-gas.md) |
| Quản trị và kế toán: đơn vị sở hữu hai ngăn, thời gian chờ bắt buộc, hạn thực thi, ai cũng thực thi được, giải thể, ủng hộ, chi nhiều người nhận… | [ADR-011](adr/ADR-011-governance-and-accounting.md) |
| Kiến trúc off-chain: ba tiến trình, hàng đợi job trên Postgres, email, kho tệp, giám sát, hosting | [ADR-012](adr/ADR-012-offchain-architecture.md) |
| Các lựa chọn công nghệ | [ADR-001](adr/ADR-001-architecture.md), [20](architecture/20-system-architecture.md) §7 |

## 5. Câu hỏi mở và spike

### 5.1 Câu hỏi mở

| Mã | Câu hỏi | Chặn việc gì | Giải quyết bằng |
|---|---|---|---|
| Q-01 | Lọc tài trợ gas theo địa chỉ quỹ được tạo động bằng cách nào | Cấu hình tài trợ gas | SP-01 ([40](offchain/40-auth-wallet-gas.md) §6.2) |
| Q-02 | Bật "TEE execution" của Privy có cho máy chủ DFund khả năng ký nào không | Bật tài trợ gas native | SP-01 |
| Q-03 | Kiểm tra chữ ký SIWE của EOA đã ủy quyền EIP-7702 có đúng không | Liên kết ví | SP-01 |
| Q-04 | Lấy email đã xác minh từ Privy bằng cách nào | Thông báo email | SP-01 |
| Q-05 | Indexer tự viết hay dùng framework (Ponder) | Cài đặt indexer | SP-02 |
| Q-06 | Độ sâu xác nhận trên Base: `latest − N` hay tag `safe` | Cấu hình indexer | SP-02 |
| Q-07 | Tham số mạng cho mainnet | Cổng mainnet | [72](operations/72-mainnet-gate.md) |
| Q-08 | Ai được thực thi: bất kỳ ai (đề xuất) hay chỉ thành viên | Đặc tả `execute` | Hai thành viên quyết trước khi đóng băng đặc tả (G-15) |
| Q-09 | Có giữ phủ quyết thường không | Đặc tả `veto` | Hai thành viên quyết trước khi đóng băng (G-31) |
| Q-10 | Nhà cung cấp cụ thể cho hosting, email, kho tệp, giám sát | Triển khai | ADR-012 |
| Q-11 | Mô hình kinh tế trên mainnet (ai trả gas, có thu phí không) | Cổng mainnet | [72](operations/72-mainnet-gate.md) §2.5 |
| Q-12 | Pháp lý tại Việt Nam cho mainnet | Cổng mainnet | Ý kiến luật sư ([72](operations/72-mainnet-gate.md) §2.2) |
| Q-13 | Ngưỡng đa số tuyệt đối có quá chặt với quỹ 2 người không | Mẫu chính sách | Bằng chứng beta (GD-03, G-09) |
| Q-14 | Có bắt buộc người tạo quỹ là thành viên không | Đặc tả `createFund` | Hai thành viên quyết trước khi đóng băng (G-42) |

### 5.2 Spike

| Mã | Nội dung | Giới hạn thời gian | Trả lời |
|---|---|---|---|
| SP-01 | Privy: đăng nhập Google và email, ví nhúng, ủy quyền EIP-7702, lô lệnh được tài trợ gas trên Base Sepolia, kiểm tra token ở backend, SIWE, danh sách bí mật và quyền của chúng, xuất khóa | 3 ngày | Q-01, Q-02, Q-03, Q-04 |
| SP-02 | Indexer: dựng nguyên mẫu theo [43](offchain/43-indexer.md) bằng mã tự viết và bằng Ponder; đo độ phức tạp, xử lý reorg, factory động | 2 ngày | Q-05, Q-06 |
| SP-03 | USDC testnet của Circle: xác nhận địa chỉ, faucet, `permit`, hành vi khi bị chặn | 1 ngày | Tham số manifest |
| SP-04 | Email: tỷ lệ vào hộp thư chính của Gmail và Outlook với domain mới, cấu hình SPF/DKIM/DMARC | 1 ngày | Q-10 (email) |
| SP-05 | Kho tệp: URL ký sẵn có giới hạn kích thước và kiểu, header bảo mật, chi phí | 1 ngày | Q-10 (kho tệp) |

Kết quả mỗi spike ghi vào ADR liên quan và cập nhật bảng trên.

## 6. Quan hệ với các tài liệu khác

| Nơi | Trạng thái |
|---|---|
| `docs/` (thư mục này) | **Nguồn chuẩn** |
| [prototype/](prototype/README.md) | Mô tả mã prototype hiện có; lưu trữ, chỉ đúng với mã đó |
| `README.md` ở gốc repo | Giới thiệu công khai; sẽ được viết lại theo bộ thiết kế khi có mã mới |
| `contracts/SECURITY_REVIEW.md`, `TODO.md` | Thuộc prototype |
