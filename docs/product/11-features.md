# 11 — Danh mục tính năng và yêu cầu phi chức năng

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [10 Người dùng](10-users-and-use-cases.md), [12 Quy tắc](12-business-rules.md), [13 Luồng](13-business-flows.md), [44 API](../offchain/44-api.md), [80 Trải nghiệm](../ux/80-user-experience.md) |

## 1. Cách đọc

**Phạm vi** (không phải kế hoạch thời gian, mà là mức độ thiết kế đã bao phủ):

| Phạm vi | Nghĩa |
|---|---|
| **Lõi** | Thuộc thiết kế đầy đủ, cần cho một sản phẩm dùng được với người thật trên testnet công khai. Có tiêu chí chấp nhận ở bảng |
| **Mở rộng** | Đã được thiết kế chỗ (dữ liệu, API, contract nếu cần đều đã sẵn), làm sau phần lõi mà không cần đổi kiến trúc |
| **Tương lai** | Cần ADR mới, factory phiên bản mới hoặc điều kiện pháp lý trước khi làm |

**Tầng:** `C` contract · `B` backend · `W` web. **Prototype:** tình trạng trong prototype `dev/long` (`Có`, `Một phần`, `Chưa`). **Thay cho:** mã `FR-` của bộ yêu cầu Phase 0.

Nguyên tắc: mọi tính năng cần thay đổi contract đều **phải** nằm trong đặc tả contract ([30](../onchain/30-contract-spec.md)) dù phạm vi là Mở rộng, vì contract không nâng cấp được. Tính năng Mở rộng ở đây chỉ còn phần off-chain.

## 2. Tài khoản và ví (A)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-A01 | Đăng nhập Google | Lõi | W, B | Một phần | Từ "Tiếp tục với Google" tới trang chủ ≤ 3 màn hình lần đầu; backend kiểm tra token theo [40](../offchain/40-auth-wallet-gas.md) §3.2 | FR-01 |
| F-A02 | Đăng nhập email (mã OTP) | Lõi | W, B | Chưa | Như F-A01 | — |
| F-A03 | Ví nhúng tự tạo | Lõi | W | Một phần | Không hiển thị seed phrase; địa chỉ hiển thị ở Tài khoản | FR-02 |
| F-A04 | Liên kết ví bằng chữ ký SIWE | Lõi | W, B | Một phần | Đủ các kiểm tra [40](../offchain/40-auth-wallet-gas.md) §4.3; liên kết không đổi qua API (INV-31) | FR-03 |
| F-A05 | Gas được tài trợ | Lõi | W | Chưa | Góp, đề xuất, bỏ phiếu, thực thi không cần ETH trong ví; chính sách đúng INV-48; khi không được tài trợ thì giao diện cho tự trả | FR-05 |
| F-A06 | Hồ sơ: tên hiển thị, ảnh | Lõi | W, B | Một phần | Tên 1–50 ký tự; ảnh ≤ 2 MB | FR-04 |
| F-A07 | Passkey, đăng nhập Apple | Mở rộng | W | Chưa | | — |
| F-A08 | Ví ngoài (MetaMask, WalletConnect, Coinbase Wallet) | Mở rộng | W | Chưa | Cùng `DfundSigner`; người dùng tự trả gas | FR-07 |
| F-A09 | Hướng dẫn "Nếu DFund ngừng hoạt động" và xuất khóa | Lõi (hướng dẫn) | W | Chưa | Trang trợ giúp công khai; cách xuất khóa ví nhúng; cách thao tác qua explorer | — |
| F-A10 | Xác thực nhiều lớp cho ví nhúng | Mở rộng | W | Chưa | | — |
| F-A11 | Quản lý thiết bị, đăng xuất mọi nơi | Mở rộng | W | Chưa | | — |
| F-A12 | Xóa tài khoản | Lõi | W, B | Chưa | Theo [42](../offchain/42-data-model.md) §7; cảnh báo dữ liệu chuỗi không xóa được | — |
| F-A13 | Nhận token thử nghiệm | Lõi (chỉ testnet) | W | Có (mint tUSD) | Liên kết tới faucet USDC của Circle; ở `local`: mint TestUSD | FR-06 |

## 3. Vòng đời quỹ (B)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-B01 | Tạo bản nháp (trình hướng dẫn: thông tin → luật → tài sản → xem lại) | Lõi | W, B | Một phần | Mỗi luật có giải thích bằng lời và ví dụ; kiểm tra ngay theo mạng | FR-10 |
| F-B02 | Mẫu quỹ theo mục đích (du lịch, lớp, CLB, gia đình, từ thiện, phòng trọ) | Mở rộng | W | Chưa | Gợi ý luật theo [10](10-users-and-use-cases.md) §4 | — |
| F-B03 | Lời mời bằng liên kết và QR | Lõi | W, B | Có | Theo BR-82–84; mã chỉ hiển thị một lần | FR-11, FR-12 |
| F-B04 | Mời qua email | Mở rộng | B | Chưa | | — |
| F-B05 | Xem lại thành viên trước khi triển khai | Lõi | W | Có | Tên **và địa chỉ đầy đủ** từng người; câu cảnh báo đa số (BR-85) | FR-13 |
| F-B06 | Triển khai quỹ | Lõi | W, C | Có | Một lần xác nhận; `paramsHash` khớp; tự liên kết bản nháp (INV-30) | FR-14, FR-15 |
| F-B07 | Hồ sơ quỹ: mô tả, ảnh bìa, mục đích | Lõi | W, B | Một phần | Thành viên sửa được; có lịch sử sửa (BR-87) | — |
| F-B08 | Mục tiêu góp kèm hạn và thanh tiến độ | Mở rộng | W, B | Chưa | | — |
| F-B09 | Ẩn quỹ khỏi danh sách cá nhân | Mở rộng | W, B | Chưa | | — |
| F-B10 | Giải thể và nhận phần | Lõi | C, W | Chưa | Theo BR-60–63; nhắc N-10 | FR-38 |
| F-B11 | Trang quỹ công khai (chỉ đọc) | Mở rộng | W, B | Chưa | Thành viên bật/tắt; không hiển thị dữ liệu cá nhân | — |
| F-B12 | Chặn quỹ giả, gắn nhãn quỹ chưa xác nhận | Lõi | W, B | Chưa | INV-26, INV-49, N-15 | — |

## 4. Thành viên (C)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-C01 | Danh sách thành viên: tên, địa chỉ, phần sở hữu | Lõi | W, B | Có | Tập thành viên từ chuỗi; tên từ backend có ghi rõ | — |
| F-C02 | Đề xuất thêm thành viên | Lõi | C, W | Có | Ngưỡng tự điều chỉnh, giao diện báo trước | FR-16 |
| F-C03 | Đề xuất loại thành viên (kèm trả phần) | Lõi | C, W | Có | Người bị loại nhận phần rút trong cùng giao dịch | FR-16 |
| F-C04 | Rời quỹ | Lõi | C, W | Có (công thức sai) | Hộp xác nhận theo [47](../offchain/47-frontend.md) §5; số tiền đúng [32](../onchain/32-share-accounting.md) | — |
| F-C05 | Thay ví (khôi phục) | Lõi | C, W | Có | BR-14; thông báo bắt buộc N-07 | — |
| F-C06 | Yêu cầu tham gia sau khi quỹ đã triển khai | Mở rộng | W, B | Chưa | Liên kết "xin tham gia" tạo gợi ý cho thành viên đề xuất `AddMember` | — |

## 5. Tiền vào (D)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-D01 | Góp tiền một lần xác nhận | Lõi | C, W | Một phần (2 bước) | Lô `approve` đúng số tiền + `contribute`; hiển thị phần sở hữu sẽ nhận | FR-21, FR-23 |
| F-D02 | Số dư và "Phần của bạn" | Lõi | W | Một phần | Đọc từ chuỗi; "phần của bạn" theo `previewExit`; không hiển thị đơn vị thô | FR-20 |
| F-D03 | Lịch sử góp, ủng hộ, chi, rút | Lõi | W, B | Có | Từ `chain_ledger`; mỗi dòng có liên kết explorer | FR-22 |
| F-D04 | Kêu gọi góp, theo dõi ai đã góp | Mở rộng | W, B | Chưa | | — |
| F-D05 | Nhắc góp định kỳ | Mở rộng | B | Chưa | Chỉ nhắc, không tự trừ tiền | — |
| F-D06 | Ủng hộ (kể cả người ngoài) | Lõi | C, W | Chưa | `donate`; tiền vào phần chung (BR-21) | — |
| F-D07 | USDC là tài sản chính | Lõi | C (manifest) | Chưa (chỉ tUSD) | Testnet dùng USDC thử nghiệm của Circle | — |
| F-D08 | Chọn trong nhiều tài sản | Mở rộng | C (factory mới), W | Chưa | Mỗi quỹ vẫn một tài sản | — |
| F-D09 | Nạp/rút tiền pháp định qua đối tác có giấy phép | Tương lai | — | Chưa | Chỉ ở rìa; contract không đổi ([20](../architecture/20-system-architecture.md) §11) | — |

## 6. Đề xuất và bỏ phiếu (E)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-E01 | Đề xuất chi | Lõi | C, W | Có | Người nhận chọn từ thành viên hoặc nhập địa chỉ; mô tả ≤ 1024 byte; cảnh báo F-E08 | FR-30 |
| F-E02 | Chi cho nhiều người nhận (≤ 10) | Lõi | C, W | Chưa | Tổng hiển thị rõ; không trùng người nhận | — |
| F-E03 | Bỏ phiếu đồng ý/từ chối | Lõi | C, W | Có | Hiển thị "{x}/{cần} đồng ý"; ai bỏ phiếu gì | FR-32, FR-33 |
| F-E04 | Lý do kèm phiếu | Mở rộng | B, W | Chưa | Bình luận off-chain gắn với phiếu | — |
| F-E05 | Hủy đề xuất | Lõi | C, W | Có | BR-37 | FR-35 |
| F-E06 | Thời hạn bỏ phiếu và hạn thực thi | Lõi | C, W | Một phần (thiếu hạn thực thi) | Đếm ngược theo thời gian chuỗi | FR-36 |
| F-E07 | Đề xuất đổi ngưỡng, đổi chính sách | Lõi | C, W | Có | Giao diện cảnh báo đề xuất đang mở sẽ bị thay thế | — |
| F-E08 | Cảnh báo an toàn | Lõi | W | Một phần | Người nhận là contract; là chính người đề xuất; tổng vượt số dư; tổng các khoản đã duyệt vượt số dư | FR-37 |
| F-E09 | Tạo lại đề xuất bị thay thế hoặc hết hạn | Lõi | W | Chưa | Điền sẵn nội dung cũ, cần bỏ phiếu lại | — |
| F-E10 | Ủy quyền phiếu khi vắng | Tương lai | C | Chưa | Cần đặc tả và factory mới | — |
| F-E11 | Chi theo đợt (nhiều lần giải ngân) | Tương lai | C | Chưa | | — |

## 7. Chính sách duyệt chi (F)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú |
|---|---|---|---|---|---|
| F-F01 | Ngưỡng M trên N (đa số tuyệt đối) | Lõi | C, W | Có | BR-15 |
| F-F02 | Duyệt khoản lớn | Lõi | C, W | Có (tính sai thời điểm) | Chốt khi tạo; theo tỷ lệ (BR-35, BR-36) |
| F-F03 | Thời gian chờ bắt buộc, tự bắt đầu | Lõi | C, W | Một phần (tùy chọn, cần `queue`) | BR-50, BR-51 |
| F-F04 | Phủ quyết | Lõi | C, W | Có | BR-53 |
| F-F05 | Ba mẫu chính sách | Lõi | W | Có | [12](12-business-rules.md) §11 |

## 8. Thực thi (G)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú |
|---|---|---|---|---|---|
| F-G01 | Ai cũng thực thi được, kể cả người nhận | Lõi | C, W | Chưa (chỉ người đồng ý) | BR-54 |
| F-G02 | Thử lại khi quỹ thiếu tiền | Lõi | C, W | Có | Hiển thị số còn thiếu |
| F-G03 | Nhắc thực thi | Lõi | B | Chưa | N-04, N-14 |
| F-G04 | Tự động thực thi bằng tiến trình không có quyền | Tương lai | B | Chưa | Cần ADR riêng |

## 9. Minh bạch và kiểm chứng (I)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-I01 | Dòng hoạt động có liên kết explorer | Lõi | W, B | Có | Mọi mục on-chain có liên kết | FR-40 |
| F-I02 | Xác nhận trước khi ký bằng dữ liệu chuỗi | Lõi | W | Một phần | Đủ bảng [47](../offchain/47-frontend.md) §5 | — |
| F-I03 | Tab "Xác minh" | Lõi | W | Có | So từng giá trị backend với chuỗi; đánh dấu lệch | FR-41 |
| F-I04 | Trang `/audit` và lệnh `verify:fund` | Lõi | W | Có | Không gọi backend; đủ kiểm tra ở [47](../offchain/47-frontend.md) §8 | — |
| F-I05 | Chứng từ neo mã băm | Lõi | C, W, B | Có (lưu ở CSDL) | Theo [46](../offchain/46-evidence-files.md) | — |
| F-I06 | Contract đã xác minh trên explorer; trang "DFund hoạt động thế nào" | Lõi | W | Chưa | Liên kết từ mọi trang quỹ | — |
| F-I07 | Mô tả đề xuất neo hash | Lõi | C, W | Chưa | W-05 | — |
| F-I08 | Hiển thị tiền gửi thẳng vào quỹ | Mở rộng | B | Chưa | Index sự kiện `Transfer` của tài sản | — |
| F-I09 | Trạng thái đồng bộ | Lõi | W, B | Một phần | BR-94 | FR-42 |

## 10. Cộng tác và thông báo (J)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú | Thay cho |
|---|---|---|---|---|---|---|
| F-J01 | Việc cần làm | Lõi | W, B | Có | [44](../offchain/44-api.md) §4.1 | FR-50 |
| F-J02 | Thông báo trong ứng dụng | Lõi | W, B | Chưa | [45](../offchain/45-notifications.md) | FR-51 |
| F-J03 | Thông báo email | Lõi | B | Chưa | Gồm loại bắt buộc N-03, N-07, N-10 | FR-52 |
| F-J04 | Web push | Mở rộng | W, B | Chưa | | — |
| F-J05 | Bình luận dưới đề xuất | Mở rộng | W, B | Chưa | | — |
| F-J06 | Bot Telegram/Zalo | Tương lai | B | Chưa | | — |
| F-J07 | Tùy chọn thông báo | Lõi | W, B | Chưa | Không tắt được loại bắt buộc | — |

## 11. Báo cáo (K)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú |
|---|---|---|---|---|---|
| F-K01 | Báo cáo: tổng theo tháng, theo người | Lõi | W, B | Có | Từ `chain_ledger` |
| F-K02 | Xuất CSV | Lõi | B | Có | Cột theo [44](../offchain/44-api.md) §6 |
| F-K03 | Sao kê PDF | Mở rộng | B | Chưa | |
| F-K04 | Danh mục chi tiêu | Mở rộng | B, W | Chưa | Gắn off-chain |

## 12. Trải nghiệm (L)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú |
|---|---|---|---|---|---|
| F-L01 | Ưu tiên điện thoại | Lõi | W | Có | Mọi màn hình dùng được ở 360 px, không tràn ngang |
| F-L02 | PWA (cài lên màn hình chính) | Mở rộng | W | Chưa | |
| F-L03 | Song ngữ Việt/Anh | Mở rộng | W | Chưa | Chuỗi đã tách ra tệp từ đầu |
| F-L04 | Chế độ tối | Mở rộng | W | Chưa | Token ngữ nghĩa sẵn |
| F-L05 | Khả năng tiếp cận WCAG 2.2 AA | Lõi | W | Một phần | [80](../ux/80-user-experience.md) §9 |
| F-L06 | Hướng dẫn lần đầu, giải thích luật bằng lời | Lõi | W | Một phần | |
| F-L07 | Sổ địa chỉ | Mở rộng | W, B | Chưa | |
| F-L08 | Tìm kiếm, lọc | Lõi | W, B | Có | Lọc đề xuất theo trạng thái, loại |

## 13. Nền tảng và vận hành (M)

| ID | Tính năng | Phạm vi | Tầng | Prototype | Tiêu chí chấp nhận / ghi chú |
|---|---|---|---|---|---|
| F-M01 | Chính sách tài trợ gas | Lõi | B / cấu hình | Chưa | INV-48 |
| F-M02 | Giám sát và cảnh báo | Lõi | B | Chưa | [71](../operations/71-operations-and-monitoring.md) |
| F-M03 | Trang trạng thái hệ thống | Mở rộng | — | Chưa | |
| F-M04 | Báo cáo và ẩn nội dung off-chain vi phạm | Mở rộng | B, W | Chưa | Chỉ nội dung off-chain (bình luận, ảnh, mô tả dài) |
| F-M05 | Điều khoản sử dụng, chính sách quyền riêng tư | Lõi | W | Chưa | Bản cho testnet; bản luật sư rà soát trước mainnet |
| F-M06 | Lệnh quản trị off-chain cần hai người, có nhật ký | Lõi | B | Chưa | [71](../operations/71-operations-and-monitoring.md) §7 |

## 14. Yêu cầu phi chức năng

| ID | Yêu cầu | Cách đo | Mục tiêu |
|---|---|---|---|
| NFR-01 | Backend không có quyền với tiền | Danh sách khóa; kiểm tra CI không có lời gọi ghi | INV-23 luôn đúng |
| NFR-02 | Đúng đắn | Ma trận truy vết | Mọi INV và TH loại MUST có test |
| NFR-03 | Dễ dùng với người chưa biết crypto | Kiểm tra khả dụng | ≥ 80% tự hoàn thành "tham gia → góp → bỏ phiếu"; không thuật ngữ cấm (U-01) |
| NFR-04 | Minh bạch | Kiểm tra giao diện | 100% mục on-chain có liên kết explorer |
| NFR-05 | Hiệu năng backend | Chỉ số | API đọc p95 < 500 ms; indexer lag p95 < 30 giây |
| NFR-06 | Indexer tin cậy | Test tích hợp + chỉ số | 0 sự kiện mất hoặc trùng; dựng lại được |
| NFR-07 | Quyền riêng tư | Rà soát | Email không hiển thị cho người khác; dữ liệu cá nhân không lên chuỗi; tuân thủ luật bảo vệ dữ liệu trước mainnet (L-2) |
| NFR-08 | Dễ bảo trì | CI | Quy tắc module M-01–M-06; tài liệu cập nhật cùng PR |
| NFR-09 | Quan sát được | Rà soát | Log có `requestId`; `/health` gồm CSDL, RPC, indexer |
| NFR-10 | Tái lập môi trường local | Thử trên máy sạch | Một lệnh `pnpm dev` |
| NFR-11 | Trình duyệt | E2E | Hai phiên bản mới nhất của Chrome (Android, desktop), Safari (iOS, macOS), Firefox, Edge |
| NFR-12 | Khả năng tiếp cận | axe trong E2E + kiểm tra tay | WCAG 2.2 AA cho luồng chính |
| NFR-13 | Khả dụng (beta) | Uptime bên ngoài | API ≥ 99,5% mỗi 30 ngày |
| NFR-14 | Độ trễ thông báo | Chỉ số | Email p95 < 2 phút sau khi sự kiện được index |
| NFR-15 | Chất lượng contract | CI | Phủ 100%; mutation ≥ 85%; Slither và Aderyn sạch; kiểm toán độc lập trước mainnet |
| NFR-16 | Hiệu năng giao diện | Lighthouse trên thiết bị giả lập | JS ban đầu ≤ 250 KB gzip; LCP ≤ 2,5 giây; mở hộp xác nhận ≤ 1,5 giây p95 |
| NFR-17 | Quy mô | Kiểm thử tải | Một bản `api` phục vụ ≥ 10.000 người dùng và ≥ 1.000 quỹ; indexer xử lý ≥ 50 sự kiện/giây |
| NFR-18 | Gas | `forge snapshot` | Trong mục tiêu [30](../onchain/30-contract-spec.md) §6 |
