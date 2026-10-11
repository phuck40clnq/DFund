# 21 — Tin cậy, quyền hạn và ranh giới

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Quy tắc ranh giới §3.1 là **DECIDED**; phần còn lại PROPOSED |
| Quyết định | [ADR-002](../adr/ADR-002-onchain-offchain-boundary.md), [ADR-004](../adr/ADR-004-wallet-model.md), [ADR-010](../adr/ADR-010-wallet-auth-gas.md) |
| Liên quan | [20 Kiến trúc tổng thể](20-system-architecture.md), [50 Mô hình đe dọa](../security/50-threat-model.md), [34 Bất biến](../onchain/34-invariants.md) §5 |

Tài liệu này trả lời ba câu hỏi một cách dứt khoát: **ai có thể làm gì**, **dữ liệu nào nằm ở đâu và ai có thẩm quyền với nó**, và **mỗi khóa hay bí mật cho phép làm gì nếu bị lộ**.

## 1. Nguyên tắc gốc (DECIDED)

> **Backend có thể cung cấp dịch vụ ứng dụng, nhưng KHÔNG ĐƯỢC có quyền đơn phương rút tiền khỏi bất kỳ quỹ nào.** Smart contract là thẩm quyền duy nhất với tiền và luật của quỹ.

Hệ quả bắt buộc:
1. Không máy chủ DFund nào giữ khóa có thể ký thay một thành viên.
2. Không API nào tạo đề xuất, bỏ phiếu, góp tiền, thực thi hay rút tiền.
3. Dữ liệu từ backend không bao giờ là căn cứ duy nhất cho một quyết định ký.
4. Nếu toàn bộ hạ tầng DFund biến mất, tiền vẫn nằm trong contract và thành viên vẫn thao tác được qua block explorer hoặc script, miễn là họ còn truy cập được ví.

## 2. Bảng quyền

`✓` = được phép · `—` = không được · Ghi chú cho điều kiện.

| Hành động | Thành viên | Đủ phiếu (đa số / khoản lớn) | Người đề xuất | Người ngoài | Người tạo quỹ (sau khi tạo) | Backend DFund |
|---|---|---|---|---|---|---|
| Góp tiền (tạo đơn vị sở hữu) | ✓ | | | — | như thành viên | — |
| Ủng hộ (phần chung) | ✓ | | | ✓ | như thành viên | — |
| Tạo đề xuất | ✓ | | | — | như thành viên | — |
| Bỏ phiếu | ✓ (1 lần) | | | — | như thành viên | — |
| Duyệt một đề xuất | — một mình (trừ quỹ 1 người) | ✓ | | — | — | — |
| Phủ quyết thường | ✓ khi quỹ bật, trong thời gian chờ | | | — | như thành viên | — |
| Phủ quyết thay ví của chính mình | ✓ (chủ ví) | | | — | | — |
| Hủy đề xuất | | | ✓ đề xuất của mình, trước khi thực thi | — | như thành viên | — |
| Thực thi đề xuất `Executable` | ✓ | ✓ | ✓ | ✓ | ✓ | — (KHÔNG ĐƯỢC có job thực thi) |
| Đổi kết quả của một đề xuất | — | — | — | — | — | — |
| Rời quỹ, nhận phần rút | ✓ khi `N ≥ 2` | | | — | như thành viên | — |
| Thêm, loại, thay ví thành viên | — | ✓ qua đề xuất | | — | — | — |
| Đổi ngưỡng, chính sách | — | ✓ qua đề xuất | | — | — | — |
| Giải thể | — | ✓ qua đề xuất | | — | — | — |
| Nhận phần giải thể | ✓ sau giải thể | | | — | | — |
| Neo chứng từ | ✓ | | | — | | — |
| Nâng cấp mã, tạm dừng, rút khẩn cấp | — | — | — | — | — | — (không tồn tại) |
| Sửa hồ sơ quỹ off-chain (mô tả, ảnh bìa) | ✓ | | | — | | lưu trữ |
| Quyết định ai xuất hiện trong "Quỹ của tôi" | | | | | | ✓ (chỉ hiển thị; INV-49) |

**Giả định tin cậy cơ bản (DECIDED):** một đa số đủ phiếu kiểm soát quỹ. DFund bảo vệ quỹ trước người ngoài, trước một thiểu số thành viên, trước backend và cơ sở dữ liệu của DFund. DFund **không** bảo vệ quỹ trước một đa số thông đồng; thiểu số được bảo vệ bằng thời gian chờ + quyền rời quỹ + phủ quyết.

## 3. Ranh giới on-chain / off-chain

### 3.1 Quy tắc phân loại (DECIDED)

Áp dụng theo thứ tự cho mọi dữ liệu và mọi logic:

1. **Kiểm tra thực thi.** Contract có cần giá trị này để quyết định tiền có được chuyển không, ai được bỏ phiếu, hay một luật có thỏa không? → **trạng thái on-chain**.
2. **Kiểm tra kiểm chứng.** Thành viên có cần kiểm chứng nó mà không phải tin DFund, dù contract không đọc nó? → **dữ liệu sự kiện on-chain** (có thể kèm mã băm trong trạng thái).
3. Còn lại → **off-chain**.

**Không bao giờ** để backend DFund là nơi duy nhất giữ một sự thật quyết định tiền đi đâu.

### 3.2 Năm loại thẩm quyền

| Loại | Nghĩa | Khi CSDL và chuỗi mâu thuẫn |
|---|---|---|
| `CHAIN` | Có thẩm quyền trên chuỗi (trạng thái hoặc sự kiện) | Chuỗi luôn đúng |
| `DERIVED` | Bản sao dữ liệu chuỗi trong bảng `chain_*` | Đó là lỗi hoặc dữ liệu cũ; index lại |
| `APP` | Có thẩm quyền trong CSDL DFund (sự thật off-chain) | Không áp dụng (chuỗi không biết dữ liệu này) |
| `PROVIDER` | Có thẩm quyền ở nhà cung cấp (Privy, nhà phát hành token) | Nhà cung cấp đúng |
| `CLIENT` | Trạng thái tạm thời trong trình duyệt | Mất khi tải lại trang |

### 3.3 Bảng đặt dữ liệu

| Dữ liệu / logic | Nơi đặt | Thẩm quyền | Lý do |
|---|---|---|---|
| Số dư quỹ | `asset.balanceOf(fund)` | CHAIN | Nó chính là tiền |
| Quỹ có thật | `FundFactory.isFund` + `FundCreated` | CHAIN | Chặn quỹ giả (INV-26) |
| Tài sản, thời hạn, `M`, chính sách, `epoch`, `closed` | Trạng thái `CommunityFund` | CHAIN | Contract dùng để thực thi luật |
| Tên quỹ | Trạng thái + sự kiện `FundCreated` | CHAIN | Danh tính bất biến, kiểm chứng được |
| `externalRef` (mã bản nháp) | Sự kiện `FundCreated` | CHAIN | Liên kết bản nháp mà không cần tin backend (INV-30) |
| Mô tả dài, ảnh bìa của quỹ | `drafts`, kho tệp | APP | Chỉ để trình bày |
| Tập thành viên | Trạng thái `CommunityFund` | CHAIN | Phân quyền |
| Tên hiển thị, ảnh đại diện, email | `users`, Privy | APP / PROVIDER | Dữ liệu cá nhân, không được công khai vĩnh viễn |
| Liên kết người dùng ↔ ví | `users.wallet_address`, chứng minh bằng SIWE | APP (có bằng chứng mật mã) | Cho danh sách và tên; **không bao giờ** dùng để phân quyền on-chain |
| Khóa ví | Privy | PROVIDER | Không bao giờ ở máy chủ DFund |
| Bản nháp, lời mời, người tham gia bản nháp | `drafts`, `invites`, `draft_participants` | APP | Phối hợp trước khi có thành viên on-chain |
| Từng lần góp, ủng hộ, chi, rút | Sự kiện | CHAIN | Sự thật tài chính công khai |
| Đơn vị sở hữu, vốn thành viên, sổ đối soát | Trạng thái | CHAIN | Contract dùng để chia tiền |
| Nội dung đề xuất (người nhận, số tiền, loại, mốc thời gian, số phiếu cần) | Trạng thái | CHAIN | Contract thực thi theo nó |
| Mô tả đề xuất | Sự kiện + `descriptionHash` trong trạng thái | CHAIN | Thành viên bỏ phiếu theo nội dung; backend không sửa được |
| Phiếu, phủ quyết | Trạng thái + sự kiện | CHAIN | Thực thi ngưỡng, một người một phiếu |
| Trạng thái đề xuất | `state(id)` suy ra | CHAIN | Gồm cả hết hạn theo thời gian |
| Mã băm chứng từ | Sự kiện `EvidenceAttached` | CHAIN | Chống tráo tệp |
| Tệp chứng từ | Kho tệp (riêng tư) | APP | Có thể chứa dữ liệu cá nhân; không đưa lên chuỗi |
| Danh sách, lịch sử, số đếm, "việc cần làm" | Bảng `chain_*` | DERIVED | Truy vấn nhanh, kết hợp với tên |
| Trạng thái phụ thuộc thời gian trong danh sách | Tính lúc đọc | DERIVED | Hết hạn không có sự kiện |
| Thông báo, tùy chọn thông báo | `notifications`, `notification_prefs` | APP | Tiện ích |
| Bình luận dưới đề xuất | `comments` | APP | Thảo luận, không quyết định gì |
| Kêu gọi góp, sổ địa chỉ | `contribution_requests`, `address_book` | APP | Tiện ích |
| Trạng thái giao dịch đang chờ | Bộ nhớ trình duyệt | CLIENT | Biên nhận trên chuỗi mới là sự thật |
| Chính sách tài trợ gas | Cấu hình nhà cung cấp + cấu hình DFund | PROVIDER / APP | Chỉ quyết định ai được trả gas, không quyết định hành động |

### 3.4 Đặt logic

| Logic | Nơi đặt | Lý do |
|---|---|---|
| Kiểm tra tham số quỹ | Contract (thẩm quyền) + giao diện (báo sớm) | Contract không được nhận luật sai |
| Kiểm tra thành viên, đếm phiếu, ngưỡng, thời hạn, thực thi, chia tiền | **Chỉ contract** | Trọng yếu về an ninh |
| Cảnh báo "người nhận là contract", "vượt số dư" | Giao diện | Chỉ là trải nghiệm |
| Hiệu lực lời mời | Backend | Phối hợp off-chain |
| Liệt kê quỹ của một người | Backend (mô hình đọc) | Tiện ích; sai cũng không ảnh hưởng tiền |
| Định dạng số tiền | Chỉ giao diện | Đơn vị hiển thị chỉ tồn tại ở rìa |
| Nhắc việc, thông báo | Backend | Tiện ích; không thao tác thay người dùng |

### 3.5 Mẫu bị cấm (từ chối khi review)

- ❌ API tạo đề xuất, bỏ phiếu, góp, thực thi, rút, hay chuyển tiếp giao dịch quỹ. Kể cả "chỉ gửi hộ chữ ký" (relayer như trong prototype).
- ❌ Khóa backend là thành viên của bất kỳ quỹ nào; bật tính năng ký phía máy chủ của Privy (session signer, server wallet, delegated action).
- ❌ Bật hay tắt nút hành động về tiền chỉ dựa trên dữ liệu backend.
- ❌ Chép sự thật của chuỗi vào bảng APP (ví dụ cột `drafts.fund_address`). Liên kết bằng phép nối với bảng `chain_*`.
- ❌ Ghi bảng `chain_*` từ nơi nào khác ngoài indexer.
- ❌ Đưa tên, email, dữ liệu cá nhân vào giao dịch hoặc sự kiện.
- ❌ Thêm trường on-chain "cho minh bạch" mà không cần cho thực thi hay kiểm chứng.
- ❌ Chỉ lưu mã băm trên chuỗi trong khi backend giữ thẩm quyền thật ("blockchain trang trí").

## 4. Đường ghi và đường đọc

### 4.1 Đường ghi (mọi thao tác thay đổi chuỗi)

```
Người dùng ─ bấm ─► Giao diện ─ đọc chuỗi (xác nhận trước khi ký) ─► hiển thị
                          │
                          ├─ gửi lời gọi đã mô phỏng ─► Ví nhúng Privy (người dùng xác nhận, ký)
                          │                                   │
                          │                                   ├─► [tài trợ gas: paymaster + bundler của bên thứ ba]
                          │                                   ▼
                          │                               Chuỗi (contract kiểm tra lại mọi luật)
                          ▼
                     chờ biên nhận ─► chờ indexer đồng bộ ─► cập nhật danh sách
```

- Backend **không** nằm trên đường này.
- Hạ tầng tài trợ gas của bên thứ ba **có** nằm trên đường này. Nó có thể từ chối hoặc làm chậm (ảnh hưởng tính sẵn sàng), nhưng **không** sửa được nội dung, vì nội dung đã được ví ký. Khi nó lỗi, người dùng vẫn tự trả gas được ([40](../offchain/40-auth-wallet-gas.md) §6).

### 4.2 Đường đọc

| Dữ liệu | Nguồn | Ghi chú |
|---|---|---|
| Danh sách, lịch sử, tên, báo cáo, việc cần làm | Backend → PostgreSQL | Kèm thông tin đồng bộ |
| Giá trị trọng yếu trước khi ký; tab "Xác minh"; trang `/audit` | RPC trực tiếp từ trình duyệt | Không qua backend |

## 5. Danh sách khóa và bí mật

Mỗi bí mật phải có trong bảng này trước khi được dùng. Thêm bí mật mới cần cập nhật bảng và ADR liên quan (INV-23).

| Mã | Bí mật | Nằm ở | Cho phép làm gì | Nếu bị lộ | Bảo vệ |
|---|---|---|---|---|---|
| K-01 | Khóa triển khai contract | testnet: keystore Foundry mã hóa trên máy người triển khai; mainnet: ví cứng | Triển khai factory mới | Triển khai factory giả. Không ảnh hưởng quỹ có sẵn (không có quyền admin). Ứng dụng bỏ qua factory ngoài manifest | Không để trong repo hay biến môi trường CI; chỉ một người giữ, người kia có bản sao lưu mã hóa |
| K-02 | Privy App Secret | Biến môi trường backend | Gọi API máy chủ của Privy (đọc thông tin người dùng) | Lộ dữ liệu người dùng ở Privy. **Không** ký được giao dịch nếu tính năng ký phía máy chủ tắt | Bí mật hosting; xoay vòng mỗi 90 ngày hoặc khi nghi lộ |
| K-03 | Tài khoản quản trị Privy (dashboard) | Hai thành viên nhóm | Cấu hình đăng nhập, origin hợp lệ, tài trợ gas, tính năng ký | **Cao:** đổi origin để phishing; bật tính năng ký phía máy chủ; tiêu ngân sách gas | 2FA bắt buộc; không chia sẻ mật khẩu; kiểm tra cấu hình định kỳ (71 §6) |
| K-04 | Cấu hình/khóa tài trợ gas (paymaster) | Privy dashboard và/hoặc biến môi trường | Quyết định trả gas | Tiêu hết ngân sách gas. Không có quyền với quỹ | Giới hạn ngân sách và hạn mức mỗi người (INV-48) |
| K-05 | Khóa API RPC | Biến môi trường backend; khóa riêng cho frontend (giới hạn domain) | Đọc chuỗi, gửi giao dịch đã ký | Hết hạn mức. Một RPC nói dối chỉ làm sai hiển thị; không ký được | Khóa frontend giới hạn theo origin; RPC dự phòng |
| K-06 | Thông tin đăng nhập CSDL | Biến môi trường backend | Đọc/ghi dữ liệu APP và mô hình đọc | Sửa tên, bản nháp, lời mời, lịch sử hiển thị. **Không** chạm được tiền. Mô hình đọc dựng lại được | Mạng riêng; người dùng CSDL theo vai trò (api/indexer/worker); sao lưu |
| K-07 | Khóa kho tệp (S3/R2) | Biến môi trường backend | Đọc/ghi tệp chứng từ, ảnh | Lộ chứng từ (có thể có dữ liệu cá nhân). Tráo tệp bị phát hiện nhờ mã băm | Bucket riêng tư; chỉ cấp URL ký sẵn ngắn hạn |
| K-08 | Khóa API dịch vụ email | Biến môi trường backend | Gửi email từ tên miền DFund | **Cao:** email lừa đảo dẫn người dùng tới trang giả để ký | SPF/DKIM/DMARC; email không bao giờ chứa nút "ký"; chỉ dẫn về domain chính thức |
| K-09 | Tài khoản tên miền, DNS, hosting frontend | Hai thành viên nhóm | Phát hành giao diện | **Cao nhất trên thực tế:** giao diện độc hại lừa người ký (TH-31) | 2FA; quyền triển khai tách biệt; CSP chặt; theo dõi mã băm bản build đang chạy |
| K-10 | Quyền ghi repo GitHub, bí mật CI | Hai thành viên nhóm | Đổi mã, triển khai | Chèn mã độc vào frontend/backend | Bảo vệ `main`, PR có review, 2FA, CI không giữ khóa K-01 |
| K-11 | Khóa faucet testnet (chỉ khi dùng phương án dự phòng) | Biến môi trường backend, chỉ testnet | Gửi ETH thử nghiệm | Mất ETH thử nghiệm | Không bao giờ có trên mainnet; giới hạn số dư và tần suất |

**Không tồn tại:** khóa có thể ký thay thành viên; khóa admin contract; khóa relayer gửi phiếu (đã bỏ so với prototype).

## 6. Khi một thành phần hỏng hoặc bị chiếm

| Sự cố | Ảnh hưởng tới người dùng | Ảnh hưởng tới tiền |
|---|---|---|
| Backend ngừng | Không đăng nhập, không xem danh sách, không nhận lời mời | **Không.** Trang `/audit` và explorer vẫn dùng được |
| Indexer dừng hoặc chậm | Lịch sử cũ; giao diện cảnh báo đồng bộ | Không. Nút hành động vẫn dựa vào đọc chuỗi |
| Mất CSDL | Mất dữ liệu APP (hồ sơ, bản nháp, lời mời). Mô hình đọc dựng lại từ chuỗi | **Không** |
| CSDL bị sửa | Giao diện có thể hiển thị sai; tab "Xác minh" phát hiện | **Không** |
| Backend bị chiếm hoàn toàn | Nói dối trong giao diện, từ chối dịch vụ, gửi thông báo giả | **Không chuyển được tiền, không bỏ phiếu được, không đổi luật được** |
| RPC ngừng | Ghi và đọc chuỗi thất bại; indexer chờ và thử lại | Không. Có RPC dự phòng |
| Hạ tầng tài trợ gas ngừng | Không có gas miễn phí | Không. Người dùng tự trả gas hoặc chờ |
| Privy ngừng | **Người dùng ví nhúng không ký được** | Tiền an toàn nhưng tạm thời không thao tác được, trừ người đã xuất khóa |
| Privy bị chiếm | Kẻ tấn công có thể ký thay nhiều người dùng, đủ để thành đa số | **Có rủi ro.** Điểm tập trung chính còn lại (TH-34). Thời gian chờ + thông báo cho thành viên thời gian phản ứng |
| Hosting frontend bị chiếm | Giao diện độc hại có thể lừa người dùng ký thứ khác | Có rủi ro nếu đủ đa số bị lừa (TH-31). Thời gian chờ + phủ quyết là lớp phòng thủ sau cùng |
| Nhà phát hành tài sản chặn địa chỉ quỹ | Không chuyển được token ra/vào | **Tiền bị đóng băng** bởi nhà phát hành (TH-47). Nằm ngoài khả năng của DFund |
| Sequencer của Base ngừng | Không giao dịch nào được xử lý | Tạm thời. Thời gian chờ tối thiểu trên mainnet đủ dài để vượt các đợt ngừng thông thường ([72](../operations/72-mainnet-gate.md)) |

## 7. Tuyên bố trung thực (bắt buộc dùng đúng)

**Được nói:**

> DFund là quỹ cộng đồng dựa trên blockchain, trong đó luật chi tiêu do smart contract thực thi. Máy chủ của DFund không thể chuyển tiền của quỹ. Danh tính, quản lý khóa (qua nhà cung cấp ví Privy), lập chỉ mục và giao diện là các dịch vụ tập trung.

> Ví của bạn được tạo khi bạn đăng nhập và được Privy bảo vệ. Máy chủ DFund không thể ký giao dịch thay bạn và không thể chuyển tiền của quỹ. Bạn đang tin vào bảo mật của Privy và tài khoản đăng nhập của chính bạn. DFund **không giữ tiền của bạn**, nhưng không phải "không cần tin ai".

**Không được nói:** "phi tập trung hoàn toàn", "trustless", "không ai có thể mất tiền", "DFund lưu dữ liệu trên blockchain", "an toàn tuyệt đối", "đã được kiểm toán" (khi chưa có kiểm toán độc lập).
