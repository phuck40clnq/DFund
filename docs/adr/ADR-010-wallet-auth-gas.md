# ADR-010: Ví, đăng nhập và gas

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #6: **OPEN QUESTION** (Q-01) · còn lại PROPOSED, phụ thuộc SP-01 |
| Ngày | 2026-10-09 |
| Người quyết định | Phúc, Long (chờ) |
| Thay thế | ADR-004#5, ADR-004#6 |
| Liên quan | [40](../offchain/40-auth-wallet-gas.md), [21](../architecture/21-trust-and-boundaries.md) §5, [ADR-004](ADR-004-wallet-model.md), Q-01…Q-04, SP-01 |

## 1. Bối cảnh

ADR-004 chốt nguyên tắc (backend không giữ khóa) và hướng (ví nhúng), nhưng để mở nhà cung cấp và dùng faucet cho gas. Prototype:
- tích hợp Privy nhưng chưa từng chạy đầu-cuối;
- xác thực bằng chữ ký ví + cookie session;
- dùng một **relayer** giữ khóa nóng trên backend để gửi phiếu ký sẵn (`voteBySig`). Relayer này đưa backend vào đường ghi, trái với ADR-002#6.

Từ 09/2025, Privy có tài trợ gas native dựa trên EIP-7702 + paymaster, hỗ trợ Base và Base Sepolia ([Privy docs](https://docs.privy.io/wallets/gas-and-asset-management/gas/overview), truy cập 2026-10-09). EIP-7702 giữ nguyên địa chỉ EOA khi được nâng cấp ([Coinbase CDP docs](https://docs.cdp.coinbase.com/paymaster/introduction/welcome), truy cập 2026-10-09).

## 2. Tiêu chí

1. Backend không ký được thay người dùng (ADR-004#1, DECIDED).
2. Người dùng không cần ETH, không seed phrase, không chọn mạng.
3. Địa chỉ thành viên ổn định (nằm vĩnh viễn trong quỹ).
4. Không thêm khóa nóng trên máy chủ.
5. Kiểm thử tự động được.

## 3. Các phương án

### 3.1 Trả gas

| Phương án | Địa chỉ thành viên | Backend ở đường ghi? | Khóa trên máy chủ | Đánh giá |
|---|---|---|---|---|
| a. Faucet gửi ETH thử nghiệm | EOA | Không | Khóa faucet (chỉ testnet) | Không dùng được trên mainnet (không thể phát ETH thật cho mọi người); làm dự phòng testnet |
| b. Smart account ERC-4337 riêng | Địa chỉ smart account (khác EOA) | Không (bundler của bên thứ ba) | Không | Địa chỉ khác EOA, phức tạp khi xác minh chữ ký và liên kết |
| c. **EIP-7702 + paymaster qua nhà cung cấp** | EOA, không đổi | Không (bundler/paymaster của bên thứ ba, chỉ quyết định trả gas) | Không | **Chọn** |
| d. Relayer gửi phiếu ký sẵn (`voteBySig`, như prototype) | EOA | **Có** | **Khóa relayer** | Loại: backend ở đường ghi, có khóa nóng, chỉ giải được gas cho phiếu |
| e. Người dùng tự trả | EOA | Không | Không | Luôn là phương án dự phòng |

### 3.2 Xác thực với backend

| Phương án | Đánh giá |
|---|---|
| a. Chữ ký ví mỗi lần đăng nhập + cookie session (prototype) | Thông điệp không theo chuẩn SIWE, không gắn domain; cookie cần chống CSRF; danh tính đăng nhập (email) không được xác minh |
| b. **Access token của Privy (JWT) gửi dạng Bearer, kiểm tra mỗi request; liên kết ví một lần bằng SIWE** | Không trạng thái, không CSRF; email xác minh từ nhà cung cấp; bằng chứng sở hữu ví độc lập với nhà cung cấp. **Chọn** |
| c. Backend tự phát JWT sau khi kiểm tra token Privy | Thêm một bí mật ký JWT, thêm vòng đời token; không cần thiết |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Nhà cung cấp ví và đăng nhập: **Privy**, nếu SP-01 xác nhận mọi tiêu chí bắt buộc ở ADR-004 §4 | PROPOSED | Vừa |
| 2 | Cách đăng nhập: Google và email (OTP). Passkey, Apple ở phạm vi Mở rộng | PROPOSED | Thấp |
| 3 | Ví nhúng là **EOA**, được ủy quyền mã smart account theo **EIP-7702**; **địa chỉ thành viên = địa chỉ EOA** | PROPOSED | Cao |
| 4 | Gas được **tài trợ qua hạ tầng của nhà cung cấp** (tài trợ native của Privy) | PROPOSED | Thấp |
| 5 | Yêu cầu chính sách tài trợ: chỉ trả gas cho lời gọi tới contract DFund chính danh và `approve`/`permit` cho quỹ chính danh; hạn mức mỗi người; ngân sách ngày (INV-48) | PROPOSED | Thấp |
| 6 | Cơ chế lọc theo địa chỉ quỹ được tạo động: chính sách của nhà cung cấp (A), webhook chính sách của DFund (B), hoặc chỉ hạn mức (C, chỉ testnet) | **OPEN QUESTION** (Q-01) | Thấp |
| 7 | Faucet ETH chỉ là **phương án dự phòng trên testnet**; khóa faucet không bao giờ có trên mainnet | PROPOSED | Thấp |
| 8 | **Bỏ relayer và `voteBySig` của prototype.** Không khóa nóng nào trên backend gửi giao dịch quỹ (G-39) | PROPOSED | Vừa (thêm lại cần factory mới) |
| 9 | Xác thực backend: **Bearer access token của Privy**, kiểm tra chữ ký, `iss`, `aud`, hạn ở **mỗi** request; không cookie, không phiên phía máy chủ | PROPOSED | Vừa |
| 10 | Liên kết ví bằng **SIWE (EIP-4361)**: nonce 128 bit dùng một lần, hết hạn 10 phút, gắn domain và chain; liên kết không đổi qua API (INV-31) | PROPOSED | Vừa |
| 11 | **DevAuth + DevSigner** chỉ ở `local`/`ci`, chặn ở thời điểm build và chain 31337 (INV-32) | PROPOSED | Thấp |

ADR-004#1 và #7 (DECIDED) tiếp tục áp dụng: tính năng ký phía máy chủ của Privy luôn tắt.

## 5. Hệ quả

- **Dễ hơn:** người dùng không cần ETH; góp tiền một lần xác nhận (gộp `approve` + `contribute`); không còn khóa relayer.
- **Khó hơn / rủi ro mới:**
  - Hạ tầng tài trợ của bên thứ ba nằm trên đường ghi: có thể từ chối hoặc làm chậm, không sửa được nội dung đã ký (TH-63).
  - Lỗ hổng trong hợp đồng ủy quyền EIP-7702 (TH-61).
  - Tài khoản quản trị Privy thành bí mật giá trị cao (K-03, TH-54).
  - Ngân sách gas có thể bị lạm dụng (TH-53).
  - Phụ thuộc Privy sâu hơn (TH-34); giảm bằng ví ngoài ở phạm vi Mở rộng.
- **Câu hỏi cần trả lời trước khi DECIDED:** Q-01, Q-02 (TEE execution có cho máy chủ quyền ký?), Q-03 (kiểm tra chữ ký SIWE của EOA đã ủy quyền), Q-04 (email đã xác minh).
- **Bất biến:** INV-23 (không khóa nóng), INV-31, INV-32, INV-48.

## 6. Kiểm chứng (SP-01, tối đa 3 ngày)

| # | Bằng chứng | Ngưỡng đạt |
|---|---|---|
| 1 | Đăng nhập Google và email → ví nhúng → địa chỉ hiển thị | Chạy được trên Chrome Android và Safari iOS |
| 2 | Lô `approve` + `contribute` được tài trợ gas trên Base Sepolia tới một quỹ thử | Ví không có ETH; giao dịch thành công; `msg.sender` = EOA |
| 3 | Backend kiểm tra access token theo [40](../offchain/40-auth-wallet-gas.md) §3.2 | Từ chối đủ các ca sai |
| 4 | SIWE liên kết ví, kiểm tra chữ ký đúng với EOA đã ủy quyền | Q-03 có câu trả lời kèm test |
| 5 | Danh sách mọi bí mật backend nhận từ Privy và quyền của từng cái | Không bí mật nào cho phép ký thay (Q-02) |
| 6 | Cấu hình lọc tài trợ | Q-01 có lựa chọn A/B/C kèm lý do |
| 7 | Xuất khóa ví nhúng | Có tài liệu và thao tác thử thành công |

Nếu tiêu chí 2 hoặc 5 không đạt: không dùng tài trợ native; chuyển sang đánh giá nhà cung cấp khác theo ADR-004 §4, trong lúc đó dùng phương án 3.1(a) trên testnet.

## 7. Phương án cho tương lai

Ví ngoài (F-A08); passkey; tài trợ gas trả bằng USDC (paymaster ERC-20) cho mainnet nếu không tài trợ toàn bộ (Q-11).

## 8. Nhật ký thay đổi

- 2026-10-09: tạo (PROPOSED); thay thế ADR-004#5–#6.
