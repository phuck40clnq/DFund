# ADR-001: Kiến trúc tổng thể và công nghệ

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | **DECIDED** (kiểu kiến trúc, theo đầu bài) / **PROPOSED** (công nghệ) |
| Ngày | 2026-09-24 (tạo) · 2026-10-09 (chuyển sang tiếng Việt, cập nhật theo bộ thiết kế) |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [ADR-002](ADR-002-onchain-offchain-boundary.md), [ADR-006](ADR-006-contract-topology.md), [ADR-007](ADR-007-read-model-and-indexing.md), [ADR-012](ADR-012-offchain-architecture.md), [20](../architecture/20-system-architecture.md) |

## 1. Bối cảnh

DFund phải chứng minh kỹ thuật blockchain có ý nghĩa: luật chi tiêu do smart contract thực thi, không phải blockchain trang trí. Đồng thời phải có thiết kế backend và hệ thống tốt, và phải làm được với hai người.

> Làm sao để một nhóm cùng kiểm soát và chi tiêu một quỹ chung mà không trao cho bất kỳ backend trung tâm nào quyền tự ý rút tiền?

## 2. Tiêu chí quyết định

1. **Quyền hạn:** không thành phần off-chain nào do DFund vận hành chuyển được tiền của quỹ.
2. **Năng lực:** hai người phát triển; mỗi thành phần thêm vào là thêm chi phí tích hợp và gỡ lỗi.
3. **Kiểm thử được:** luật tài chính phải test được độc lập, kể cả tình huống đối kháng.
4. **Giải thích được:** ranh giới tin cậy đủ đơn giản để trình bày và bảo vệ.
5. **Công nghệ quen thuộc:** tài liệu tốt, cộng đồng lớn.

## 3. Các phương án

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| A. Modular monolith backend + smart contract + SPA trên trình duyệt | Bề mặt vận hành nhỏ nhất; một lần triển khai; backend có thể bị loại khỏi đường tin cậy hoàn toàn | Ranh giới module dựa vào kỷ luật và review | **Chọn** |
| B. Microservices | — | Ranh giới mạng, nhất quán phân tán, nhiều lần triển khai; không giúp gì cho nhóm 2 người; đầu bài cấm | Loại |
| C. Backend-as-a-service / chỉ dùng subgraph | Ít mã backend | Thêm công nghệ; vẫn cần máy chủ cho lời mời, liên kết ví; ít kỹ thuật backend để thể hiện | Loại (giữ làm phương án tương lai cho index) |
| D. Backend gửi hoặc ký mọi giao dịch | Trải nghiệm đơn giản | Backend nằm trên đường tin cậy; nếu giữ khóa thì có toàn quyền với quỹ | Loại: trái nguyên tắc gốc |
| E. Tự xây mạng ngang hàng / đồng thuận riêng (Raft, PBFT) | — | Raft không chịu lỗi Byzantine; cụm do DFund chạy vẫn tập trung; PBFT cần nhiều tổ chức độc lập, tức tự xây blockchain | Loại ([20](../architecture/20-system-architecture.md) §12) |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Backend là **modular monolith**: một codebase, một CSDL, các module có quy tắc phụ thuộc tường minh | DECIDED | Cao |
| 2 | Không microservices, Kubernetes, message broker, đa chuỗi, chuỗi riêng, tokenomics, khung DAO; **không tự xây mạng ngang hàng hay thuật toán đồng thuận**: đồng thuận lấy từ blockchain công khai | DECIDED | Cao |
| 3 | **Smart contract là thẩm quyền duy nhất với tiền.** Không máy chủ DFund nào giữ khóa có thể cho phép một hành động với quỹ | DECIDED | Cao |
| 4 | Trình duyệt ký và gửi mọi giao dịch quỹ qua ví của người dùng. Backend không ở đường ghi (ADR-002) | PROPOSED | Cao |
| 5 | Backend chạy **ba** tiến trình từ một codebase: `api`, `indexer`, `worker` (Phase 0: hai tiến trình; `worker` thêm ở ADR-012) | PROPOSED | Thấp |
| 6 | Công nghệ theo bảng [20](../architecture/20-system-architecture.md) §7 | PROPOSED | Vừa |

## 5. Hệ quả

- **Dễ hơn:** câu chuyện tin cậy ngắn: "contract quyết định; backend chỉ giúp bạn xem và phối hợp". Một lần triển khai backend, một CSDL. Tắt backend không đặt tiền vào rủi ro.
- **Khó hơn:** ranh giới module cần kỷ luật (kiểm tra bằng `dependency-cruiser`, [41](../offchain/41-backend.md) §2.2). Gửi giao dịch từ client cần trải nghiệm cẩn thận cho các trạng thái ký, chờ, thất bại, đồng bộ. Hai nguồn dữ liệu (chuỗi, CSDL) không được lẫn lộn (ADR-007).

## 6. Kiểm chứng

- Spike SP-01: Google → ví nhúng → giao dịch từ trình duyệt trên testnet → backend kiểm tra token.
- Hai thành viên giải thích được mô hình tin cậy và sơ đồ thành phần mà không cần ghi chú.

## 7. Phương án cho tương lai

- Indexer bằng framework (ADR-007, Q-05).
- Tách indexer thành dịch vụ triển khai riêng: đã có thể vì là tiến trình riêng.

## 8. Thay đổi so với Phase 0

- Quyết định 2 được làm rõ: không tự xây đồng thuận (§3 phương án E).
- Quyết định 5: thêm tiến trình `worker`.
- Prototype dùng PGlite thay PostgreSQL và cookie session; bộ thiết kế quay về PostgreSQL và Bearer token (ADR-010, ADR-012).

## 9. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; thêm phương án E; quyết định 5 thành ba tiến trình.
