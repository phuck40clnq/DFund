# ADR-009: Mục tiêu production và cổng mainnet

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED (mọi điểm). Phúc nêu hướng đi ngày 2026-10-09; chờ Long xác nhận |
| Ngày | 2026-10-09 |
| Người quyết định | Phúc (đề xuất), Long (chờ) |
| Thay thế | ADR-005#1, ADR-005#2 (khi ADR này được DECIDED) |
| Liên quan | [72 Cổng mainnet](../operations/72-mainnet-gate.md), [70](../operations/70-environments-and-deployment.md), [00](../00-overview.md) §7–8, Q-07, Q-11, Q-12 |

## 1. Bối cảnh

Phase 0 định vị DFund là đồ án chỉ chạy testnet (ADR-005). Prototype `dev/long` sau đó được thu hẹp thành bản demo chạy cục bộ. Ngày 2026-10-09, nhóm đặt mục tiêu mới: DFund phải là **sản phẩm thật, đạt chuẩn production**, và **mainnet với tiền thật là hướng đi mong muốn**.

Hai sự thật làm mainnet không thể là một quyết định thuần kỹ thuật:
- Contract không nâng cấp được: lỗi trên mainnet là mất tiền thật, không sửa tại chỗ.
- Tại Việt Nam, từ 2026 có khung pháp lý cho tài sản mã hóa: giao dịch, lưu ký, thanh toán phải qua nhà cung cấp được cấp phép; có chế tài từ 01/09/2026; có luật bảo vệ dữ liệu cá nhân mới ([72](../operations/72-mainnet-gate.md) §3).

## 2. Tiêu chí

1. An toàn của tiền người dùng (khi tiền là thật).
2. Tuân thủ pháp luật nơi người dùng sống.
3. Giữ được tham vọng sản phẩm (không dừng ở bản demo).
4. Quyết định đảo ngược được cho tới khi có đủ bằng chứng.

## 3. Các phương án

| Phương án | Mô tả | Đánh giá |
|---|---|---|
| A. Giữ "chỉ testnet" (ADR-005 nguyên trạng) | Không bao giờ mainnet | An toàn, nhưng trái mục tiêu của nhóm |
| B. Lên mainnet ngay khi xong tính năng | Ngày cố định | Tiền thật trước khi có kiểm toán, ý kiến pháp lý, bằng chứng vận hành: **loại** |
| C. **Production trên testnet ngay; mainnet là cổng có điều kiện** | Xây mọi thứ như cho tiền thật; mở mainnet chỉ khi đủ bằng chứng | Giữ tham vọng, giữ an toàn: **chọn** |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | DFund được thiết kế, xây dựng và vận hành như một **sản phẩm production** dùng bởi người thật, theo định nghĩa ở [00](../00-overview.md) §7 | PROPOSED | Thấp |
| 2 | **Mainnet là hướng đi mong muốn** và chỉ được mở khi mọi mục của cổng [72](../operations/72-mainnet-gate.md) §2 có bằng chứng, kèm một ADR "Mở mainnet" được cả hai thành viên đồng ý | PROPOSED | Thấp |
| 3 | Cho tới khi qua cổng: chỉ `local` và testnet công khai; không xử lý tiền thật; không triển khai lên mainnet. (Đây là nội dung của ADR-005#1–#2, được giữ nguyên hiệu lực cho tới khi ADR này DECIDED, và sau đó tiếp tục hiệu lực cho tới khi qua cổng) | PROPOSED | — |
| 4 | Trên mainnet chỉ dùng **USDC chính thức**; TestUSD không bao giờ có trong factory mainnet (ADR-008#8) | PROPOSED | Thấp |
| 5 | Mainnet mở theo kiểu **có giới hạn**: trần số dư mỗi quỹ bất biến theo factory, thời gian chờ tối thiểu dài, mời người dùng có chọn lọc ([72](../operations/72-mainnet-gate.md) §2.6). Nới giới hạn chỉ bằng factory phiên bản mới | PROPOSED | Thấp |
| 6 | Không có nạp/rút tiền pháp định, không KYC, không thu phí cho tới khi có ý kiến pháp lý bằng văn bản (Q-12) và quyết định kinh tế (Q-11), mỗi việc một ADR riêng | PROPOSED | Thấp |

## 5. Hệ quả

- **Thiết kế nâng chuẩn ngay:** mọi tài liệu thiết kế viết như thể tiền là thật (P-03): kế toán chứng minh được, bất biến đầy đủ, mô hình đe dọa với tiền thật, vận hành có runbook.
- **Contract có sẵn cơ chế cho mainnet:** `maxBalance`, tham số mạng bất biến theo factory ([30](../onchain/30-contract-spec.md) §2.2).
- **Chi phí mới trước mainnet:** kiểm toán độc lập, bug bounty, luật sư. Không có ước tính trong tài liệu này; thuộc Q-11.
- **Rủi ro:** áp lực "lên mainnet sớm". Biện pháp: cổng là danh sách bằng chứng, không phải cảm nhận; ADR "Mở mainnet" cần cả hai người.

## 6. Kiểm chứng

ADR này đúng nếu: mọi tài liệu thiết kế có thể dùng nguyên cho mainnet chỉ bằng cách đổi tham số mạng và manifest; danh sách cổng [72](../operations/72-mainnet-gate.md) đủ để một người ngoài (kiểm toán viên) đánh giá được sự sẵn sàng.

## 7. Phương án cho tương lai

Mở rộng phạm vi địa lý, thêm tài sản, nạp/rút pháp định: mỗi việc một ADR sau khi có cơ sở pháp lý.

## 8. Nhật ký thay đổi

- 2026-10-09: tạo (PROPOSED).
