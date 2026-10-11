# ADR-005: Testnet trước và chọn chuỗi

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #1, #2: **DECIDED**, sẽ **SUPERSEDED bởi ADR-009#2–#3** khi ADR-009 được DECIDED · #3, #4: PROPOSED · #5, #6: **SUPERSEDED bởi ADR-008#8** |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [ADR-008](ADR-008-asset-support.md), [ADR-009](ADR-009-production-and-mainnet-gate.md), [70](../operations/70-environments-and-deployment.md) |

## 1. Bối cảnh

Giữ tiền thật kéo theo nghĩa vụ pháp lý, quy định và bảo mật vượt xa phạm vi Phase 0: lưu ký, KYC, kiểm toán, xử lý sự cố. Dự án cần một chuỗi có tiền thử nghiệm miễn phí, explorer, và được nhà cung cấp ví nhúng hỗ trợ.

## 2. Tiêu chí chọn chuỗi

Được nhà cung cấp ví hỗ trợ; có faucet ETH đủ cho khoảng 20 ví; explorer xác minh được contract; RPC miễn phí ổn định; có USDC thử nghiệm; thời gian tạo block ngắn.

## 3. Các phương án

| Chuỗi | Thời gian block | Ưu | Nhược |
|---|---|---|---|
| **Base Sepolia** (chọn) | ~2 giây | Rẻ, nhanh, tương thích EVM, explorer tốt, nhà cung cấp ví hỗ trợ rộng, có USDC thử nghiệm của Circle | Cần hiểu khái niệm finality của L2 |
| Ethereum Sepolia | ~12 giây | Testnet chuẩn | Chậm, faucet hay bị giới hạn |
| Arbitrum Sepolia / OP Sepolia | < 1–2 giây | Tương tự Base Sepolia | Chọn theo hỗ trợ của nhà cung cấp |
| Polygon Amoy | ~2 giây | Được nhiều nhà cung cấp hỗ trợ | Không phải rollup của Ethereum |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | DFund chỉ chạy trên chuỗi local (Anvil) và một testnet EVM công khai; mainnet không thuộc phạm vi | DECIDED → sẽ được ADR-009#2–#3 thay bằng "mainnet chỉ sau cổng" | — |
| 2 | Tài sản không có giá trị tiền tệ; không VND, tiền pháp định, lưu ký stablecoin hay tích hợp ngân hàng | DECIDED → sẽ được ADR-009#3, #6 thay | — |
| 3 | Testnet công khai: **Base Sepolia** | PROPOSED | Thấp (contract không phụ thuộc chuỗi) |
| 4 | **Anvil local** là môi trường hạng nhất: phát triển, CI, E2E, demo dự phòng | PROPOSED | Thấp |
| 5 | Tài sản demo chính: TestUSD | **SUPERSEDED bởi ADR-008#8**: USDC thử nghiệm là chính; TestUSD chỉ ở `local`/`staging` | — |
| 6 | USDC thử nghiệm của Circle làm tài sản thứ hai? (OPEN) | **SUPERSEDED bởi ADR-008#8** | — |

**Quan trọng:** cho tới khi ADR-009 được DECIDED, #1 và #2 vẫn có hiệu lực đầy đủ: không triển khai lên mainnet, không xử lý tiền thật.

## 5. Hệ quả

- Không rủi ro pháp lý từ việc lưu ký trong giai đoạn testnet.
- Rủi ro testnet: faucet cạn, RPC ngừng, testnet bị đặt lại. Biện pháp: môi trường local, nhiều RPC.
- Kinh tế gas trên testnet không thực tế; ưu tiên đúng đắn hơn tối ưu gas.
- Token tự triển khai (TestUSD) không được mang tên hay nhận diện của stablecoin thật.

## 6. Kiểm chứng

Triển khai contract thử lên Base Sepolia, xác minh trên explorer, gửi giao dịch từ ví nhúng (SP-01).

## 7. Phương án cho tương lai

Mainnet: điều kiện ở [72](../operations/72-mainnet-gate.md). Nạp/rút pháp định qua đối tác có giấy phép: [20](../architecture/20-system-architecture.md) §11.

## 8. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; #5, #6 SUPERSEDED bởi ADR-008#8; ghi chú #1, #2 sẽ được ADR-009 thay thế khi ADR-009 DECIDED.
