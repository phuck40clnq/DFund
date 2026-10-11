# ADR-012: Kiến trúc off-chain

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #5, #8: chọn nhà cung cấp cụ thể là **OPEN QUESTION** (Q-10) · còn lại PROPOSED |
| Ngày | 2026-10-09 |
| Người quyết định | Phúc, Long (chờ) |
| Thay thế | — (bổ sung ADR-001#5) |
| Liên quan | [20](../architecture/20-system-architecture.md), [41](../offchain/41-backend.md), [42](../offchain/42-data-model.md), [45](../offchain/45-notifications.md), [46](../offchain/46-evidence-files.md), [70](../operations/70-environments-and-deployment.md), [71](../operations/71-operations-and-monitoring.md) |

## 1. Bối cảnh

Mục tiêu production (ADR-009) đòi thêm các thứ prototype không có: thông báo email, lưu tệp chứng từ đúng chỗ, giám sát, môi trường tách biệt, sao lưu, quy trình hỗ trợ. Prototype dùng PGlite (PostgreSQL nhúng) để demo không cần Docker, lưu tệp chứng từ trong CSDL, và chạy một tiến trình backend kiêm luôn việc phục vụ web.

Mỗi dịch vụ bên ngoài mới là một bí mật mới, một điểm lỗi mới và một bên thứ ba mới. Vì vậy ADR này gom mọi lựa chọn off-chain vào một chỗ để đánh giá cùng nhau.

## 2. Tiêu chí

1. Không thêm quyền nào với tiền (INV-23).
2. Ít thành phần nhất đáp ứng được NFR-05, NFR-13, NFR-14 ([11](../product/11-features.md) §14).
3. Công nghệ quen thuộc, có gói miễn phí hoặc rẻ cho giai đoạn beta.
4. Dễ thay nhà cung cấp (mọi dịch vụ đi qua một bộ chuyển đổi có interface, [41](../offchain/41-backend.md) §9).
5. Môi trường local giống production nhất có thể.

## 3. Các phương án chính

| Chủ đề | Phương án | Đánh giá |
|---|---|---|
| Hàng đợi job | a. **pg-boss trên PostgreSQL** · b. Redis + BullMQ · c. message broker | a: không thêm hạ tầng, giao dịch cùng CSDL. b, c: thêm thành phần; c bị cấm (ADR-001#2). **Chọn a** |
| Thông báo từ sự kiện chuỗi | a. Indexer ghi thông báo · b. **Worker đọc `chain_events` bằng con trỏ riêng** · c. Webhook từ nhà cung cấp RPC | a vi phạm "indexer chỉ ghi bảng DERIVED". c thêm phụ thuộc và nguồn chưa xác nhận. **Chọn b** |
| Lưu tệp | a. Trong PostgreSQL (prototype) · b. **Kho tệp tương thích S3, bucket riêng tư, URL ký sẵn** · c. IPFS | a làm phình CSDL, sao lưu nặng. c công khai vĩnh viễn, không xóa được dữ liệu cá nhân. **Chọn b** |
| CSDL local | a. PGlite (prototype) · b. **PostgreSQL trong Docker** | b giống production (vai trò CSDL, extension, khóa advisory); test tích hợp vốn đã cần Docker. **Chọn b**; demo không Docker không còn là mục tiêu |
| Phục vụ web | a. Backend phục vụ luôn web (prototype) · b. **Web tĩnh trên CDN** | b tách vòng đời, bản build bất biến, kiểm chứng mã băm được (TH-31). **Chọn b** |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Backend chạy **ba tiến trình** từ một codebase: `api` (không trạng thái, nhiều bản), `indexer` (đúng một bản), `worker` (nhiều bản, hàng đợi bảo đảm một job một người chạy) | PROPOSED | Thấp |
| 2 | **Một PostgreSQL ≥ 16** chứa cả bảng APP và DERIVED, tách quyền bằng vai trò CSDL ([42](../offchain/42-data-model.md) §6) | PROPOSED | Vừa |
| 3 | Hàng đợi job là **pg-boss** trên chính PostgreSQL; không Redis, không message broker | PROPOSED | Thấp |
| 4 | Thông báo: worker đọc `chain_events` theo con trỏ riêng, tạo thông báo có khóa chống trùng, gửi email qua job; có ba loại bắt buộc (N-03, N-07, N-10) ([45](../offchain/45-notifications.md)) | PROPOSED | Thấp |
| 5 | Email giao dịch qua một nhà cung cấp có API, SPF/DKIM/DMARC, khóa lũy đẳng. Ứng viên: Resend, Postmark | **OPEN** (Q-10, SP-04) | Thấp |
| 6 | Tệp chứng từ và ảnh ở **kho tệp tương thích S3**: bucket riêng tư cho chứng từ, bucket công khai cho ảnh; chỉ cấp URL ký sẵn ngắn hạn. Ứng viên: Cloudflare R2 | PROPOSED (SP-05) | Vừa |
| 7 | Giám sát: log JSON có cấu trúc, Sentry cho lỗi, dịch vụ uptime bên ngoài, chỉ số dạng Prometheus nội bộ, cảnh báo theo [71](../operations/71-operations-and-monitoring.md) §3 | PROPOSED | Thấp |
| 8 | Hosting: web tĩnh trên CDN; backend trên nền tảng container; PostgreSQL có quản lý với PITR 7 ngày. Ứng viên: Cloudflare Pages/Vercel; Fly.io/Render/Railway; Neon/Supabase | **OPEN** (Q-10) | Vừa |
| 9 | Môi trường local bằng Docker Compose (PostgreSQL, MinIO, Mailpit) + Anvil; bỏ PGlite của prototype | PROPOSED | Thấp |
| 10 | Lệnh quản trị off-chain cần **hai người** phê duyệt và ghi vào nhật ký chỉ-thêm `admin_audit_log` | PROPOSED | Thấp |
| 11 | RPC: một nhà cung cấp có khóa (khóa riêng cho frontend, giới hạn theo origin) cộng một RPC dự phòng | PROPOSED | Thấp |

## 5. Hệ quả

- **Bí mật mới:** K-07 (kho tệp), K-08 (email); tài khoản hosting, DNS (K-09). Đã thêm vào [21](../architecture/21-trust-and-boundaries.md) §5.
- **Rủi ro mới:** email lừa đảo mạo danh (TH-55), tệp độc hại (TH-57), hosting giao diện bị chiếm (TH-31, nặng hơn khi có người dùng thật).
- **Chi phí vận hành** ở giai đoạn beta dự kiến nằm trong gói miễn phí hoặc gói thấp nhất của các nhà cung cấp; con số cụ thể ghi sau khi chọn ở Q-10.
- **Không thành phần nào ở đây chạm được tiền:** mất hoặc lộ bất kỳ thứ gì trong ADR này chỉ ảnh hưởng tới hiển thị, dữ liệu cá nhân và tính sẵn sàng.

## 6. Kiểm chứng

| Bằng chứng | Ngưỡng |
|---|---|
| SP-04: email từ domain mới tới Gmail và Outlook | ≥ 9/10 email vào hộp thư chính |
| SP-05: tải lên qua URL ký sẵn có giới hạn kích thước và kiểu; tải xuống có header bảo mật | Đúng [46](../offchain/46-evidence-files.md) §4–5 |
| Test tích hợp với Testcontainers và MinIO | Chạy trong CI < 5 phút |
| Diễn tập khôi phục CSDL | RTO ≤ 4 giờ |

## 7. Phương án cho tương lai

Web push, bot Telegram/Zalo ([45](../offchain/45-notifications.md) §7); web trên IPFS ([20](../architecture/20-system-architecture.md) §12.3); tách `worker` thành nhiều hàng đợi riêng khi tải tăng.

## 8. Nhật ký thay đổi

- 2026-10-09: tạo (PROPOSED).
