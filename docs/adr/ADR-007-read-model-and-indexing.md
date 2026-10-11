# ADR-007: Mô hình đọc và index

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED (mọi điểm). #10 liên quan Q-05 (SP-02) |
| Ngày | 2026-09-24 · cập nhật 2026-10-09 |
| Người quyết định | Phúc, Long |
| Thay thế | — |
| Liên quan | [43](../offchain/43-indexer.md), [42](../offchain/42-data-model.md), [ADR-002](ADR-002-onchain-offchain-boundary.md) |

## 1. Bối cảnh

Giao diện cần danh sách, lịch sử, số đếm và tên ("đề xuất chờ phiếu của tôi ở mọi quỹ", "dòng hoạt động"). Hỏi chuỗi cho mỗi lần xem trang thì chậm và không ghép được với hồ sơ người dùng. Vì vậy backend cần một bản sao dữ liệu chuỗi trong CSDL, và có rủi ro bản sao bị nhầm là sự thật.

## 2. Tiêu chí

CSDL không bao giờ có thẩm quyền với điều chuỗi quyết định. Đúng khi gặp trùng lặp, khởi động lại, lỗi RPC, reorg. Đơn giản: một PostgreSQL, không thêm hạ tầng.

## 3. Các phương án

| Phương án | Ưu | Nhược |
|---|---|---|
| A. Không indexer, mọi lần đọc hỏi chuỗi | Không có vấn đề đồng bộ | Không ghép được với hồ sơ; chậm; giới hạn RPC |
| B. **Indexer tự viết, hỏi định kỳ** (`eth_getLogs` theo khoảng block → PostgreSQL) | Nhỏ; toàn quyền; cùng CSDL và triển khai | Tự chịu trách nhiệm đúng đắn của reorg và tính lũy đẳng |
| C. WebSocket | Độ trễ thấp | Kết nối rơi im lặng, vẫn cần hỏi định kỳ để bù |
| D. Framework index (Ponder…) | Có sẵn factory động, reorg, backfill | Thêm framework và quy ước để học |
| E. Subgraph lưu trữ ngoài (The Graph) | Không vận hành indexer | Ngôn ngữ khác; phụ thuộc bên ngoài |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | CSDL giữ **mô hình đọc phái sinh** trong bảng `chain_*` (và `indexer_cursor`); **chỉ** indexer được ghi, bảo đảm bằng vai trò CSDL | PROPOSED | Vừa |
| 2 | Bảng phái sinh **dựng lại được**: xóa và index lại từ block triển khai factory cho kết quả tương đương (INV-24) | PROPOSED | Vừa |
| 3 | **Bảng APP không lưu sự thật của chuỗi**; liên kết APP ↔ chuỗi tính bằng phép nối hoặc view | PROPOSED | Vừa |
| 4 | Indexer là **tiến trình riêng**, chạy đúng một bản (khóa advisory) | PROPOSED | Thấp |
| 5 | Chỉ xử lý tới `latest − CONFIRMATIONS`; phát hiện reorg bằng hash của block đã xử lý; tìm tổ tiên chung trong `REWIND_DEPTH`, xóa và tính lại | PROPOSED | Thấp |
| 6 | Mỗi log áp dụng tối đa một lần: duy nhất theo `(chain_id, tx_hash, log_index)`; con trỏ tiến cùng giao dịch CSDL với phép chiếu (INV-25) | PROPOSED | Thấp |
| 7 | Chỉ nhận sự kiện từ factory trong manifest và quỹ do factory công bố (INV-26) | PROPOSED | Thấp |
| 8 | Sự kiện không giải mã hay không áp dụng được: indexer **dừng và báo động**, không bao giờ bỏ qua | PROPOSED | Thấp |
| 9 | Trạng thái phụ thuộc thời gian tính **lúc đọc** | PROPOSED | Thấp |
| 10 | Cách cài đặt: tự viết (B) hoặc framework (D), chọn sau SP-02 (Q-05). Phương án nào cũng phải tạo đúng bảng và bảo đảm ở [43](../offchain/43-indexer.md) | PROPOSED | Vừa |
| 11 | (mới) **Phép chiếu là hàm thuần của `chain_events`**: mọi sự kiện được lưu nguyên vào sổ cái trước, phép chiếu được tính từ sổ cái; xử lý reorg = xóa sự kiện sau tổ tiên chung rồi tính lại các quỹ bị ảnh hưởng | PROPOSED | Thấp |

## 5. Hệ quả

- Giao diện có hai đường dữ liệu: danh sách và lịch sử từ backend; giá trị trọng yếu trước khi ký từ chuỗi.
- Giao diện hiển thị trạng thái đồng bộ; sau khi giao dịch có biên nhận, giao diện đợi indexer bắt kịp.
- Bức tranh của backend có thể cũ, nhưng không bao giờ mâu thuẫn khi đã bắt kịp; độ cũ được hiển thị, không bị giấu.

## 6. Kiểm chứng

Test tích hợp với Anvil: chạy lại cùng khoảng (không trùng), dừng giữa lô (không thiếu), reorg (mô hình đọc đúng nhánh mới), dựng lại (tương đương). Đo độ trễ trên testnet: mục tiêu p95 < 30 giây ([60](../quality/60-testing.md) §6).

## 7. Phương án cho tương lai

Framework index khi số phiên bản factory và loại sự kiện tăng; index sự kiện `Transfer` của tài sản để hiện tiền gửi thẳng (F-I08).

## 8. Thay đổi so với Phase 0

Thêm #11 (sổ cái `chain_events`). #10: phương án dự phòng của Phase 0 thành câu hỏi mở được trả lời bằng spike ngay từ đầu.

## 9. Nhật ký thay đổi

- 2026-09-24: tạo.
- 2026-10-09: chuyển sang tiếng Việt; thêm #11; sửa #10.
