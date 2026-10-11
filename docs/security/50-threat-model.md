# 50 — Mô hình đe dọa

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Xem lại mỗi khi có thay đổi ở §8 |
| Liên quan | [21 Tin cậy và ranh giới](../architecture/21-trust-and-boundaries.md), [34 Bất biến](../onchain/34-invariants.md), [60 Kiểm thử](../quality/60-testing.md), [72 Cổng mainnet](../operations/72-mainnet-gate.md) |

Mô hình đe dọa tổ chức theo **tác nhân**, vì câu hỏi trung tâm của DFund là *ai* có thể chuyển tiền. Thiết kế phải đứng vững như thể tiền là thật, dù hiện chạy trên testnet.

**Phân loại:** `MUST` = phải có biện pháp và có test hoặc bằng chứng · `SHOULD` = xử lý nếu được, nếu không thì ghi rủi ro còn lại · `ACCEPTED` = chấp nhận và nói rõ với người dùng · `OUT` = ngoài phạm vi.

Số TH-01…45 giữ nguyên từ bộ Phase 0 (đã cập nhật); TH-46 trở đi là mới.

## 1. Tài sản cần bảo vệ

| Mã | Tài sản | Vì sao quan trọng |
|---|---|---|
| A1 | Token trong quỹ | Chính là tiền |
| A2 | Tính toàn vẹn của quản trị | Phiếu, ngưỡng, nội dung đề xuất quyết định A1 đi đâu |
| A3 | Khóa và phiên của thành viên | Kiểm soát phiếu |
| A4 | Hiển thị trung thực | Người dùng hành động theo cái họ thấy |
| A5 | Dữ liệu cá nhân | Email, tên, ảnh, tệp chứng từ, liên kết danh tính ↔ địa chỉ |
| A6 | Tính sẵn sàng | Khả năng hành động trước hạn chót (bỏ phiếu, phủ quyết, rời quỹ) |
| A7 | Ngân sách gas được tài trợ | Chi phí vận hành |
| A8 | Phần sở hữu công bằng | Mỗi người nhận đúng phần của mình khi rời hoặc giải thể |

## 2. Giả định tin cậy

1. Chuỗi EVM thực thi contract đúng và không kiểm duyệt giao dịch lâu hơn thời gian chờ tối thiểu.
2. **Một đa số đủ phiếu của quỹ là trung thực** (ADR-003). Đa số thông đồng chi được quỹ; thiểu số được bảo vệ bằng thời gian chờ + rời quỹ + phủ quyết.
3. Privy không thông đồng và không bị chiếm (ADR-004).
4. Mỗi người dùng tự kiểm soát tài khoản đăng nhập của mình.
5. Bản giao diện người dùng tải về là bản nhóm build (xem TH-31, TH-65).
6. Mã OpenZeppelin và hợp đồng ủy quyền EIP-7702 do Privy chọn là đúng.
7. Nhà phát hành tài sản (Circle) không chặn địa chỉ quỹ.

## 3. Mối đe dọa

### 3.1 Kẻ tấn công bên ngoài

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-01 | Gọi contract trực tiếp để rút tiền | A1 | Không có hàm rút; tiền chỉ ra qua `execute` hoặc rút phần của chính thành viên (INV-01, 04, 06) | MUST |
| TH-02 | Gọi trực tiếp `propose*`, `vote`, `contribute`, `veto` | A2 | `NotMember` (INV-08) | MUST |
| TH-03 | Giả mạo request API | A4, A5 | Kiểm tra token Privy (chữ ký, `iss`, `aud`, hạn) ([40](../offchain/40-auth-wallet-gas.md) §3.2). Backend không có quyền với tiền | MUST |
| TH-04 | Phát lại chữ ký liên kết ví để nhận ví người khác | A4 | SIWE, nonce dùng một lần, có hạn, gắn domain và chain (INV-31) | MUST |
| TH-05 | Phát lại giao dịch trên chuỗi khác | A1 | Chain id EIP-155 trong giao dịch | MUST (sẵn có) |
| TH-06 | Người nhận là contract độc hại gọi lại (reentrancy) khi thực thi | A1 | Chỉ ERC-20 không hook; CEI; `nonReentrant` | MUST |
| TH-07 | Quỹ dùng token độc hại (hook, thu phí, rebasing) | A1, A8 | Danh sách tài sản bất biến của factory; kiểm tra số dư tăng đúng (INV-22) | MUST |
| TH-08 | Contract giả phát sự kiện giống DFund để đầu độc mô hình đọc | A4 | Indexer chỉ nhận nguồn do factory công bố (INV-26); `isFund` | MUST |
| TH-09 | Trang web giả mạo DFund | A3 | Domain duy nhất, HTTPS, HSTS; email chỉ dẫn về domain chính thức; hướng dẫn người dùng kiểm tra domain | SHOULD |
| TH-10 | Liên kết mời bị lộ, người lạ vào bản nháp | A2 | Hạn, số lượt, thu hồi; người tạo xem tên + địa chỉ đầy đủ trước khi triển khai (BR-85) | SHOULD |
| TH-11 | Lạm dụng faucet (chỉ khi dùng phương án dự phòng) | A7 | Cần ví đã liên kết; hạn mức mỗi người, mỗi ngày | SHOULD |
| TH-12 | Làm ngập API (DoS) | A6 | Giới hạn tần suất; tiền không phụ thuộc API | SHOULD (cơ bản) |

### 3.2 Thành viên độc hại (đơn lẻ hoặc thiểu số)

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-13 | Bỏ phiếu hai lần | A2 | `AlreadyVoted` (INV-09); khóa chính `chain_votes` | MUST |
| TH-14 | Spam đề xuất | A6 | Không có giới hạn on-chain (chỉ truy cập theo chỉ mục); lọc ở giao diện; hạn mức tài trợ gas; nhóm có thể loại người spam | SHOULD |
| TH-15 | Vượt ngưỡng bằng cách đổi luật giữa chừng | A2 | Mọi thay đổi luật tăng epoch, đề xuất cũ bị thay thế; `required` chốt khi tạo (INV-11, 12, 19, 47) | MUST |
| TH-16 | Thực thi đề xuất chưa được duyệt | A1 | `state = Executable` (INV-04) | MUST |
| TH-17 | Vào/ra quỹ có chiến thuật để xoay kết quả phiếu | A2 | Epoch: đề xuất cũ bị thay thế khi thành viên đổi (INV-18, 19) | MUST |
| TH-18 | Nhiều đề xuất cùng lúc vượt số dư | A1 (một phần) | Kiểm tra số dư mỗi lần thực thi; giao diện cảnh báo khi tổng đã duyệt vượt số dư | MUST (kiểm tra) / SHOULD (cảnh báo) |
| TH-19 | Sửa đề xuất sau khi có phiếu | A2 | Không có hàm sửa (INV-11) | MUST |
| TH-20 | Mô tả gây hiểu nhầm (ghi "khách sạn" nhưng người nhận là chính mình) | A1 | Hộp xác nhận hiển thị địa chỉ đầy đủ và nhãn "Chính người đề xuất"/"Thành viên"; mô tả chỉ "đã xác minh" khi khớp hash | SHOULD |
| TH-22 | Thiểu số không bỏ phiếu, hoặc thành viên mất ví làm quỹ kẹt | A6 | Gợi ý ngưỡng đa số nhỏ nhất; thay ví (BR-14); rời quỹ; giải thể | SHOULD |
| TH-23 | Người tạo đòi quyền đặc biệt | A2 | Không có vai trò người tạo (INV-06) | MUST |
| TH-46 | Rời quỹ lấy tiền của người khác (lỗi của prototype), hoặc góp/rút để pha loãng phần người khác | A8 | Kế toán hai ngăn + đơn vị sở hữu (INV-37, 38, 40, 41, 42, 45); test vi sai với mô hình tham chiếu | MUST |
| TH-48 | Góp thêm tiền để hạ số phiếu cần cho đề xuất của mình (lỗi của prototype) | A2 | `required` chốt khi tạo (INV-47) | MUST |
| TH-50 | Rời quỹ để làm mọi đề xuất đang chờ bị thay thế (phá ngầm) | A6 | Mỗi người chỉ làm được một lần và phải rời quỹ; nhóm tạo lại đề xuất; giao diện có "Tạo lại với nội dung cũ" | ACCEPTED |
| TH-51 | Thiểu số đủ ngưỡng phủ quyết chặn mọi đề xuất | A6 | Phủ quyết là lựa chọn của nhóm khi tạo quỹ; giao diện giải thích sức mạnh của nó; thành viên vẫn rời quỹ được; khi chỉ còn 1 người, người đó tự giải thể được | ACCEPTED |
| TH-64 | Chặn trước chữ ký `permit` làm hỏng `contributeWithPermit` | A6 | Gọi `permit` trong `try/catch` rồi dựa vào allowance ([30](../onchain/30-contract-spec.md) §5.2) | MUST |
| TH-70 | Khai thác làm tròn bằng nhiều lần góp/rút nhỏ | A8 | Mọi phép làm tròn có lợi cho quỹ ([32](../onchain/32-share-accounting.md) T7); `ZeroShares`; fuzz | MUST |

### 3.3 Đa số thông đồng

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-21 | **Đa số chi hết quỹ cho chính họ** | A1 | Không chặn được theo thiết kế. Giảm thiệt hại: thời gian chờ bắt buộc + thông báo bắt buộc N-03 + quyền rời quỹ mang theo phần vốn (INV-33, 36, 37) | ACCEPTED (nói rõ ở giao diện) |
| TH-49 | Đa số chi ngay khi đủ phiếu, thiểu số không kịp phản ứng | A1, A8 | Thời gian chờ ≥ `minTimelock`, tự bắt đầu khi đủ phiếu; không thể thực thi cùng block (INV-33) | MUST |
| TH-52 | `N − 1` người thông đồng "thay ví" một thành viên đang hoạt động để chiếm phần của họ | A1, A8 | Chủ ví phủ quyết một mình; thời gian chờ ≥ `recoveryDelay`; thông báo bắt buộc N-07 (INV-46). Rủi ro còn lại: chủ ví không xem thông báo suốt thời gian chờ | MUST (cơ chế) / ACCEPTED (rủi ro còn lại) |

### 3.4 Backend, CSDL hoặc kho tệp của DFund bị chiếm

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-24 | Sửa CSDL để hiển thị số dư, lịch sử, trạng thái giả | A4 | CSDL không có thẩm quyền; hộp xác nhận và nút hành động đọc chuỗi (INV-28); tab "Xác minh"; `/audit` | MUST (contract không ảnh hưởng) / SHOULD (trải nghiệm kiểm chứng) |
| TH-25 | Cố chuyển tiền quỹ | A1 | **Không thể:** không khóa thành viên, không admin, không ở đường ghi (INV-23) | MUST |
| TH-26 | Chèn địa chỉ kẻ tấn công vào danh sách thành viên bản nháp | A2 | Hộp xác nhận triển khai hiển thị địa chỉ đầy đủ; thành viên được nhắc kiểm tra danh sách on-chain trước khi góp | SHOULD (bắt buộc hiển thị địa chỉ) |
| TH-27 | Gắn địa chỉ kẻ tấn công với tên của người quen | A4 | Địa chỉ luôn hiển thị cạnh tên; liên kết ví cần chữ ký của chính ví đó (INV-31) | SHOULD |
| TH-28 | Giấu giao dịch khỏi lịch sử | A4 | Chuỗi công khai; `/audit`; liên kết explorer | SHOULD |
| TH-29 | Lộ khóa faucet (nếu dùng) | A7 | Chỉ giữ ít ETH thử nghiệm; không là thành viên; xoay vòng | ACCEPTED |
| TH-30 | Bí mật của Privy cho phép ký phía máy chủ | A1 | Tắt mọi tính năng ký phía máy chủ; trả lời Q-02 trong SP-01 trước khi bật "TEE execution"; rà soát cấu hình định kỳ | MUST |
| TH-56 | Tráo tệp chứng từ sau khi thành viên đã xem | A2, A4 | Mã băm neo trên chuỗi; trình duyệt băm lại và chỉ báo "Khớp" khi trùng (INV-50) | MUST (phát hiện) |
| TH-59 | Trả mô tả đề xuất đã bị sửa | A2 | So `keccak256(mô tả)` với `descriptionHash` đọc từ chuỗi (W-05) | MUST |
| TH-68 | Indexer dừng hoặc bị làm chậm, giao diện cũ | A4, A6 | Thông tin đồng bộ, cảnh báo; nút hành động dựa vào đọc chuỗi; cảnh báo vận hành | SHOULD |

### 3.5 Giao diện, chuỗi cung ứng và người trong nhóm

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-31 | **Hosting giao diện bị chiếm:** hiển thị một thứ nhưng xin ký thứ khác | A1, A2 | Một thành viên bị lừa không đủ để duyệt; thời gian chờ + thông báo tới **mọi** thành viên + phủ quyết + `/audit`; cấp quyền đúng số tiền (INV-29); công bố mã băm bản build. Rủi ro còn lại được chấp nhận | SHOULD |
| TH-32 | DevSigner lọt vào bản build công khai | A1, A3 | Loại ở thời điểm build + chặn chain ≠ 31337 (INV-32) | MUST |
| TH-65 | Gói npm độc hại trong frontend | A1, A2 | Khóa phiên bản; kiểm tra lỗ hổng; tối thiểu phụ thuộc; review cập nhật phụ thuộc | SHOULD |
| TH-66 | Người trong nhóm thêm factory giả vào manifest | A1, A2 | Manifest chỉ đổi qua PR được người còn lại review; mã nguồn factory được xác minh trên explorer; `/audit` kiểm tra phiên bản và mã | SHOULD |
| TH-67 | Người dùng ghi dữ liệu cá nhân vào tên quỹ, mô tả, nhãn chứng từ (công khai vĩnh viễn) | A5 | Cảnh báo tại trường nhập (INV-53) | SHOULD |

### 3.6 Danh tính, ví, tài trợ gas

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-33 | Chiếm tài khoản Google của một thành viên | A3 (một phiếu) | Ngưỡng đa số giới hạn ở một phiếu; khuyến nghị 2FA; thông báo cho các thành viên khác | SHOULD |
| TH-34 | **Privy bị chiếm hoặc độc hại** | A1 (có thể đủ đa số) | Không có biện pháp kỹ thuật đầy đủ. Thời gian chờ + thông báo cho thời gian phản ứng; xuất khóa là lối thoát; ghi rõ là điểm tập trung chính | ACCEPTED |
| TH-35 | Người dùng mất truy cập vĩnh viễn | A6 | Khôi phục của Privy; thay ví (BR-14); rời quỹ | SHOULD |
| TH-53 | Lạm dụng tài trợ gas cho giao dịch không liên quan | A7 | Chính sách chỉ tài trợ contract DFund, hạn mức mỗi người, ngân sách ngày (INV-48) | SHOULD |
| TH-54 | Tài khoản quản trị Privy bị chiếm (đổi origin cho trang giả, bật ký phía máy chủ) | A1, A3 | 2FA; hai quản trị viên; rà soát cấu hình định kỳ ([71](../operations/71-operations-and-monitoring.md) §6) | SHOULD |
| TH-55 | Email lừa đảo mạo danh DFund | A3 | SPF/DKIM/DMARC; email không bao giờ có nút ký; nội dung theo NT-03, NT-06 | SHOULD |
| TH-61 | Lỗ hổng trong hợp đồng ủy quyền EIP-7702 | A1 (ví người dùng) | Chỉ dùng bản phổ biến, đã kiểm toán; theo dõi cảnh báo bảo mật | ACCEPTED |
| TH-63 | Hạ tầng tài trợ gas (bundler/paymaster) từ chối hoặc làm chậm giao dịch | A6 | Người dùng tự trả gas được ([40](../offchain/40-auth-wallet-gas.md) §6.1 mục 4) | SHOULD |

### 3.7 Chuỗi và hạ tầng

| ID | Mối đe dọa | Ảnh hưởng | Biện pháp | Loại |
|---|---|---|---|---|
| TH-36 | Giao dịch thất bại hoặc revert | A6 | Mô phỏng trước; thông điệp lỗi; thực thi nguyên tử | MUST |
| TH-37 | Trạng thái cũ ở giao diện hoặc backend | A4 | Thông tin đồng bộ; đọc chuỗi trước khi hành động; contract kiểm tra lại mọi thứ | MUST (contract) / SHOULD (giao diện) |
| TH-38 | Tranh chấp (hai lần thực thi; phiếu đúng lúc hết hạn) | A1, A2 | Chuỗi tuần tự hóa; so sánh thời gian được test ở biên ([31](../onchain/31-state-machines.md) §2.6) | MUST |
| TH-39 | Người dùng không có gas | A6 | Tài trợ gas; phương án dự phòng faucet trên testnet | SHOULD |
| TH-40 | Reorg làm đổi sự kiện đã index | A4 | Độ sâu xác nhận; kiểm tra hash; tua lại và áp dụng lại ([43](../offchain/43-indexer.md) §6) | SHOULD |
| TH-41 | RPC ngừng hoặc giới hạn tần suất | A6 | Nhiều RPC; thử lại có độ trễ; indexer tiếp tục từ con trỏ | SHOULD |
| TH-42 | Sequencer lệch timestamp | A2 (vài giây) | Mọi thời lượng ≥ 60 giây | ACCEPTED |
| TH-43 | Chạy trước giao dịch (MEV) | — | Không có thao tác nhạy giá; kết quả thực thi đã cố định; chạy trước `execute` vô hại | OUT |
| TH-44 | Testnet ngừng hoặc bị đặt lại | A6 | Môi trường `local` (Anvil) dự phòng | SHOULD |
| TH-45 | Quyền riêng tư: hoạt động on-chain công khai; liên kết danh tính ↔ địa chỉ | A5 | Tên, email ở off-chain; hồ sơ chỉ người cùng quỹ thấy; giao diện thông báo tính công khai | SHOULD |
| TH-47 | Nhà phát hành tài sản chặn địa chỉ quỹ hoặc người nhận, hoặc tạm dừng token | A1 (đóng băng) | Ngoài khả năng của DFund. Thực thi thất bại có thể thử lại với người nhận khác; nói rõ ở giao diện (BR-L5) | ACCEPTED |
| TH-57 | Tệp độc hại (HTML/SVG gây XSS, PDF chứa mã độc) | A3, A5 | Danh sách kiểu cho phép + kiểm tra magic bytes; `Content-Disposition: attachment`; hiển thị từ Blob; CSP cho kho tệp ([46](../offchain/46-evidence-files.md) §5) | MUST |
| TH-58 | Quỹ rác đưa địa chỉ nạn nhân vào làm thành viên để lừa | A4 | Nhãn "Quỹ bạn chưa xác nhận tham gia" (INV-49), thông báo N-15 | SHOULD |
| TH-62 | Sequencer ngừng trong thời gian chờ, thiểu số không kịp rời quỹ hoặc phủ quyết | A1, A6 | `minTimelock` trên mainnet đủ dài để vượt các đợt ngừng thông thường; hướng dẫn đưa giao dịch qua L1 (forced inclusion) trong trang trợ giúp | SHOULD |

## 4. Tổng hợp

| Loại | Mối đe dọa |
|---|---|
| MUST | TH-01–08, 13, 15, 16, 17, 18 (kiểm tra), 19, 23, 24 (contract), 25, 30, 32, 36, 37 (contract), 38, 46, 48, 49, 52 (cơ chế), 56, 57, 59, 64, 70 |
| SHOULD | TH-09, 10, 11, 12, 14, 18 (cảnh báo), 20, 22, 24 (kiểm chứng), 26, 27, 28, 31, 33, 35, 37 (giao diện), 39, 40, 41, 44, 45, 53, 54, 55, 58, 62, 63, 65, 66, 67, 68 |
| ACCEPTED | TH-21, 29, 34, 42, 47, 50, 51, 52 (rủi ro còn lại), 61 |
| OUT | TH-43 |

TH-60 và TH-69 chưa được gán (để trống, không dùng lại cho nghĩa khác).

Mỗi mối đe dọa `MUST` PHẢI có ít nhất một test hoặc bằng chứng được liệt kê trong ma trận truy vết ở [60](../quality/60-testing.md) §9.

## 5. Rủi ro còn lại phải nói với người dùng

1. Một đa số thông đồng chi được quỹ (TH-21). Thiểu số có thời gian chờ để rời quỹ với phần vốn của mình.
2. Privy là bên thứ ba được tin; nếu bị chiếm có thể kiểm soát nhiều thành viên (TH-34).
3. Giao diện bị chiếm có thể lừa người ký (TH-31); thời gian chờ và thông báo là lớp phòng thủ sau cùng.
4. Thành viên không hoạt động có thể làm quỹ kẹt (TH-22, TH-35).
5. Mọi hoạt động tài chính là công khai (TH-45).
6. Nhà phát hành USDC có thể chặn địa chỉ (TH-47).

## 6. Bằng chứng cần có trước khi lên mainnet

Danh sách ở [72 Cổng mainnet](../operations/72-mainnet-gate.md) §2. Tóm tắt: kiểm toán độc lập không còn phát hiện mức cao; bug bounty trên testnet ít nhất 4 tuần; mọi `MUST` có test xanh; mọi `SHOULD` có biện pháp hoặc rủi ro được chấp nhận bằng văn bản.

## 7. Câu hỏi để kiểm tra một thay đổi

1. Thay đổi này có cho ai đó (kể cả backend) khả năng chuyển tiền, bỏ phiếu hay đổi luật mà trước đây họ không có không?
2. Nó có thêm khóa, bí mật hay dịch vụ bên ngoài không? (Nếu có: [21](../architecture/21-trust-and-boundaries.md) §5 + ADR.)
3. Nó có làm hộp xác nhận hiển thị dữ liệu không đọc từ chuỗi không?
4. Nó có rút ngắn thời gian phản ứng của thiểu số không?
5. Nó có đưa dữ liệu cá nhân lên chuỗi hay ra ngoài nhóm thành viên không?

## 8. Khi nào phải xem lại tài liệu này

Mỗi khi: hàm hoặc sự kiện contract đổi; thêm khóa hoặc dịch vụ bên ngoài; đổi luồng đăng nhập, ví hay tài trợ gas; thêm endpoint ghi dữ liệu; bắt đầu một tính năng mở rộng; và trước cổng mainnet.
