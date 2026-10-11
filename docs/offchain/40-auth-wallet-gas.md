# 40 — Xác thực, ví và gas

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Quy tắc "backend không bao giờ giữ khóa hay quyền ký của người dùng" là **DECIDED** |
| Quyết định | [ADR-004](../adr/ADR-004-wallet-model.md), [ADR-010](../adr/ADR-010-wallet-auth-gas.md) |
| Liên quan | [21](../architecture/21-trust-and-boundaries.md) §5, [44 API](44-api.md) §3, [47 Frontend](47-frontend.md) §4 |

## 1. Trải nghiệm mục tiêu

```
"Tiếp tục với Google" (hoặc email) → tài khoản DFund → ví tự tạo → liên kết ví (một chữ ký, không phí)
→ tạo hoặc tham gia quỹ → mọi thao tác không cần ETH, không seed phrase, không chọn mạng
```

Người dùng không bao giờ phải cấu hình ví, mạng hay gas trong luồng chính.

## 2. Mô hình danh tính

| Khái niệm | Thẩm quyền | DFund lưu |
|---|---|---|
| Danh tính đăng nhập (Google, email) | Privy | `users.privy_did`, `users.email` (đã xác minh, tùy chọn) |
| Người dùng DFund | DFund | dòng `users` |
| Ví (khóa) | Privy | Chỉ địa chỉ (`users.wallet_address`) |
| Tư cách thành viên quỹ | **Chuỗi** | Bản sao phái sinh `chain_fund_members` |

**Địa chỉ ví là thứ có ý nghĩa trên chuỗi. Danh tính đăng nhập là thứ có ý nghĩa trong ứng dụng.** Liên kết giữa hai thứ được chứng minh bằng chữ ký (§4), không chỉ được khai báo.

## 3. Xác thực với backend

### 3.1 Cơ chế

- Mỗi request tới API (trừ các endpoint công khai ghi rõ ở [44](44-api.md)) PHẢI có header `Authorization: Bearer <privy access token>`.
- Không có cookie, không có phiên lưu ở máy chủ. Đăng xuất là đăng xuất khỏi Privy ở trình duyệt.
- Vì không dùng cookie, API không có bề mặt CSRF. CORS chỉ cho phép origin của web app.

### 3.2 Kiểm tra token (mỗi request)

| Bước | Kiểm tra | Thất bại |
|---|---|---|
| 1 | Header có dạng `Bearer <JWT>` | `401 AUTH_REQUIRED` |
| 2 | Chữ ký ES256 hợp lệ với khóa xác minh của Privy (lấy từ JWKS của app, lưu đệm 1 giờ; gặp `kid` lạ thì tải lại một lần) | `401 AUTH_INVALID` |
| 3 | `iss = "privy.io"` | `401 AUTH_INVALID` |
| 4 | `aud = PRIVY_APP_ID` của môi trường | `401 AUTH_INVALID` |
| 5 | `exp > now − 30 giây`; `iat ≤ now + 30 giây` | `401 AUTH_EXPIRED` |
| 6 | `sub` có dạng DID của Privy | `401 AUTH_INVALID` |
| 7 | Tìm `users` theo `privy_did = sub`. Nếu chưa có: tạo dòng mới với `display_name` tạm, `onboarding_completed = false` | — |
| 8 | Nếu `users.deleted_at` khác null | `403 ACCOUNT_DELETED` |

Giá trị chính xác của `iss`, định dạng `sub` và URL JWKS PHẢI được xác nhận trong spike SP-01 và ghi vào [70](../operations/70-environments-and-deployment.md).

### 3.3 Email đã xác minh

Backend chỉ nhận email từ **nguồn Privy đã xác minh** (identity token của Privy được kiểm tra như §3.2, hoặc API máy chủ của Privy dùng K-02). Email gửi trong thân request **không bao giờ** được tin. Cơ chế cụ thể là Q-04, chốt trong SP-01. Email dùng duy nhất cho thông báo ([45](45-notifications.md)); không hiển thị cho người khác (NFR-07).

### 3.4 Chế độ phát triển (DevAuth)

- Chỉ bật khi `DFUND_ENV ∈ {local, ci}` **và** `DEV_AUTH=1`. Backend PHẢI từ chối khởi động nếu `DEV_AUTH=1` ở môi trường khác.
- DevAuth chấp nhận JWT ES256 ký bằng khóa dev cố định trong repo, `iss = "dfund-dev"`, `aud = "dfund-local"`, `sub = "did:dev:<n>"`.
- Đi cùng DevSigner (§7) để test E2E và demo không cần Privy.

## 4. Liên kết ví (SIWE, INV-31)

### 4.1 Luồng

```mermaid
sequenceDiagram
    autonumber
    participant W as Web app
    participant A as api
    participant D as DB
    participant P as Privy (ví nhúng)
    W->>A: POST /me/wallet/challenge {address}
    A->>D: tạo auth_nonces(user, address, purpose=wallet_link, hết hạn +10 phút)
    A-->>W: {message (EIP-4361), expiresAt}
    W->>P: signMessage(message)
    P-->>W: signature
    W->>A: POST /me/wallet {message, signature}
    A->>A: kiểm tra §4.3
    A->>D: tiêu nonce (một lần) + ghi users.wallet_address nếu đang trống
    A-->>W: 200 {walletAddress}
```

### 4.2 Mẫu thông điệp (chuẩn)

Máy chủ dựng thông điệp; client không được tự dựng.

```
{APP_DOMAIN} wants you to sign in with your Ethereum account:
{ADDRESS_EIP55}

Link this wallet to your DFund account. Signing is free and does not let DFund move your funds.

URI: {APP_ORIGIN}
Version: 1
Chain ID: {CHAIN_ID}
Nonce: {NONCE}
Issued At: {ISO_8601}
Expiration Time: {ISO_8601 + 10 phút}
Request ID: {USER_ID}
```

- Câu `statement` dùng tiếng Anh ASCII vì EIP-4361 chỉ cho phép ký tự ASCII ở trường này. Giao diện giải thích bằng tiếng Việt ngay bên cạnh.
- `NONCE`: 128 bit ngẫu nhiên từ CSPRNG, mã hóa base32 không dấu đệm (26 ký tự chữ và số).

### 4.3 Kiểm tra khi nhận chữ ký (theo thứ tự)

| Bước | Kiểm tra | Lỗi |
|---|---|---|
| 1 | Phân tích được theo EIP-4361 | `400 SIWE_MALFORMED` |
| 2 | `domain = APP_DOMAIN`, `uri` có origin `= APP_ORIGIN` | `400 SIWE_DOMAIN_MISMATCH` |
| 3 | `chainId = CHAIN_ID` của môi trường | `400 SIWE_CHAIN_MISMATCH` |
| 4 | `Expiration Time` chưa qua | `400 SIWE_EXPIRED` |
| 5 | Tiêu nonce **nguyên tử**: `UPDATE auth_nonces SET consumed_at = now() WHERE nonce = $1 AND user_id = $me AND purpose = 'wallet_link' AND consumed_at IS NULL AND expires_at > now() RETURNING address` | `400 SIWE_NONCE_INVALID` |
| 6 | Địa chỉ trong thông điệp bằng địa chỉ đã lưu cùng nonce | `400 SIWE_ADDRESS_MISMATCH` |
| 7 | Chữ ký hợp lệ: `publicClient.verifyMessage({address, message, signature})` (hỗ trợ EOA, ERC-1271, ERC-6492; hành vi với EOA đã ủy quyền EIP-7702 PHẢI được kiểm chứng trong SP-01, Q-03) | `400 SIWE_SIGNATURE_INVALID` |
| 8 | Địa chỉ chưa liên kết với người dùng khác | `409 WALLET_IN_USE` |
| 9 | `users.wallet_address` của người gọi đang trống, hoặc đã bằng chính địa chỉ này (gọi lại không có thêm tác dụng) | `409 WALLET_ALREADY_LINKED` |
| 10 | Ghi `wallet_address`, `wallet_linked_at` trong cùng giao dịch CSDL với bước 5 | — |

Liên kết **không đổi được qua API**. Đổi ví là quy trình hỗ trợ ([71](../operations/71-operations-and-monitoring.md) §7), đi kèm đề xuất `ReplaceMember` trên chuỗi cho từng quỹ.

## 5. Ví nhúng và EIP-7702

- Privy tạo **ví EOA nhúng** khi người dùng đăng nhập lần đầu (`createOnLogin: users-without-wallets`).
- Để được tài trợ gas và gộp lệnh, EOA được ủy quyền mã của một smart account theo EIP-7702. **Địa chỉ không đổi**, nên địa chỉ thành viên trên chuỗi chính là địa chỉ EOA.
- Hợp đồng được ủy quyền (delegate) do Privy chọn và PHẢI là bản đã được kiểm toán, phổ biến. DFund không phụ thuộc vào nó: contract quỹ chỉ quan tâm `msg.sender`. Tên và địa chỉ delegate cụ thể ghi vào [70](../operations/70-environments-and-deployment.md) sau SP-01.
- Contract quỹ **không** dùng `tx.origin` và **không** giả định người gọi là EOA thuần, nên hoạt động đúng với EOA thuần, EOA đã ủy quyền và smart account.

### 5.1 Lô lời gọi được phép (gộp nguyên tử)

| Thao tác | Lời gọi trong lô | Ghi chú |
|---|---|---|
| Góp tiền | `asset.approve(fund, amount)`, `fund.contribute(amount)` | `amount` đúng bằng nhau (INV-29) |
| Ủng hộ | `asset.approve(fund, amount)`, `fund.donate(amount)` | |

**Không được gộp:** tạo đề xuất + bỏ phiếu (`id` chưa biết, BR-41); bỏ phiếu + thực thi (thời gian chờ ≥ `minTimelock` nên không thể); bất kỳ lô nào chứa lời gọi tới địa chỉ không chính danh.

Nếu ví không hỗ trợ gộp lệnh (ví ngoài), góp tiền dùng `contributeWithPermit` khi tài sản hỗ trợ EIP-2612, ngược lại hai giao dịch `approve` rồi `contribute`.

## 6. Tài trợ gas

### 6.1 Yêu cầu (chuẩn, INV-48)

1. Chỉ tài trợ lời gọi có `to` là: factory `active` trong manifest; một địa chỉ có `isFund = true`; hoặc tài sản được hỗ trợ với hàm `approve`/`permit` và `spender` là một quỹ chính danh.
2. Hạn mức mỗi người dùng: tối đa 50 giao dịch được tài trợ mỗi 24 giờ (testnet); mainnet xem [72](../operations/72-mainnet-gate.md).
3. Ngân sách toàn hệ thống theo ngày; chạm 80% thì cảnh báo, chạm 100% thì ngừng tài trợ (người dùng tự trả gas).
4. Tài trợ gas không bao giờ là điều kiện để một thao tác **được phép**: nó chỉ quyết định ai trả phí. Khi không được tài trợ, giao diện cho người dùng tự trả.

### 6.2 Cơ chế (OPEN, Q-01)

Địa chỉ quỹ được tạo động, nên danh sách cho phép tĩnh chỉ chứa được factory và tài sản. Ba phương án, chốt trong SP-01:

| Phương án | Mô tả | Đánh giá |
|---|---|---|
| A | Chính sách của Privy/paymaster có điều kiện kiểm tra địa chỉ được factory tạo (hoặc gọi `isFund`) | Tốt nhất nếu nhà cung cấp hỗ trợ |
| B | Paymaster gọi **webhook chính sách** của DFund (`POST /internal/sponsorship/check`); webhook kiểm tra yêu cầu §6.1 bằng mô hình đọc hoặc đọc chuỗi | Backend nằm trên đường **quyết định trả gas**, không nằm trên đường **phân quyền**. Backend ngừng thì chỉ mất tài trợ |
| C | Không lọc theo địa chỉ, chỉ giới hạn hạn mức mỗi người | Dễ bị dùng gas miễn phí cho việc khác; chỉ chấp nhận trên testnet |

Đề xuất: A nếu khả thi, nếu không thì B. Phương án nào cũng phải đáp ứng §6.1.

### 6.3 Phương án dự phòng trên testnet

Nếu tài trợ gas không dùng được: **faucet** của backend gửi một lượng ETH thử nghiệm nhỏ (mặc định 0,0005 ETH) cho ví mới liên kết, tối đa một lần mỗi 24 giờ mỗi người dùng, chỉ khi số dư ví dưới ngưỡng. Khóa faucet (K-11) chỉ gửi ETH và không bao giờ có trên mainnet.

## 7. Bộ ký (signer adapter) và DevSigner

Giao diện dùng một interface chung cho mọi loại ví ([47](47-frontend.md) §4):

```ts
interface DfundSigner {
  address: `0x${string}`;            // địa chỉ thành viên
  chainId: number;
  capabilities: { atomicBatch: boolean; sponsoredGas: boolean };
  sendCalls(calls: Call[]): Promise<{ hash: `0x${string}` }>; // gộp nếu atomicBatch, ngược lại tuần tự
  signMessage(message: string): Promise<`0x${string}`>;
  signTypedData(data: TypedData): Promise<`0x${string}`>;
}
```

| Cài đặt | Dùng ở | Ràng buộc |
|---|---|---|
| `PrivySigner` | staging, beta, mainnet | Ví nhúng EIP-7702 |
| `InjectedSigner` | (mở rộng) mọi môi trường công khai | Ví ngoài qua wagmi; người dùng tự trả gas |
| `DevSigner` | local, ci | Khóa Anvil công khai; **chỉ** được biên dịch khi `VITE_ENABLE_DEV_SIGNER=true`; từ chối ký nếu `chainId ≠ 31337`; pipeline build cho môi trường công khai PHẢI thất bại nếu cờ này bật (INV-32) |

## 8. Khôi phục và rời bỏ

| Tình huống | Xử lý |
|---|---|
| Quên cách đăng nhập nhưng còn tài khoản Google/email | Quy trình khôi phục của Privy |
| Mất hẳn tài khoản đăng nhập | Người dùng tạo tài khoản mới → ví mới → các thành viên khác đề xuất **Thay ví** cho từng quỹ (BR-14) |
| DFund ngừng hoạt động | Người dùng xuất khóa ví nhúng (tính năng của Privy, xác nhận trong SP-01) rồi thao tác qua explorer. Hướng dẫn công khai ở trang "Nếu DFund ngừng hoạt động" |

## 9. Bảo mật

| Mối lo | Biện pháp |
|---|---|
| Lộ token qua XSS | CSP chặt; không render HTML do người dùng nhập; token do SDK Privy quản lý |
| Phát lại chữ ký liên kết ví | Nonce dùng một lần, có hạn, gắn domain và chain (§4.3) |
| Chiếm tài khoản đăng nhập | Khuyến khích bật 2FA cho Google. Ảnh hưởng giới hạn ở một phiếu (`M > N/2`); thời gian chờ + thông báo cho phép phản ứng |
| Cấu hình Privy bị đổi | 2FA cho dashboard; kiểm tra cấu hình định kỳ; danh sách origin được phép chỉ gồm domain chính thức |
| Tính năng ký phía máy chủ của Privy | **Tắt** (session signers, server wallets, delegated actions). Kiểm tra trong mỗi lần rà soát bảo mật |
| Ghi log nhạy cảm | Không bao giờ ghi token, chữ ký, email, thông điệp SIWE đầy đủ |

## 10. Câu hỏi mở và spike

| Mã | Câu hỏi | Giải quyết bằng |
|---|---|---|
| Q-01 | Cơ chế lọc tài trợ gas theo địa chỉ quỹ động (§6.2) | SP-01 |
| Q-02 | Bật "TEE execution" để dùng tài trợ gas native của Privy có cho máy chủ DFund bất kỳ khả năng ký nào không? Danh sách mọi bí mật backend nhận từ Privy và quyền của chúng | SP-01 |
| Q-03 | `verifyMessage` của viem với EOA đã ủy quyền EIP-7702 cho kết quả đúng? | SP-01 |
| Q-04 | Lấy email đã xác minh bằng identity token hay API máy chủ của Privy | SP-01 |
| — | Xuất khóa ví nhúng, khôi phục tài khoản, chi phí theo số người dùng | SP-01 |

**SP-01 (spike Privy, giới hạn 3 ngày):** đăng nhập Google và email → ví nhúng → ủy quyền EIP-7702 → lô `approve + contribute` được tài trợ gas trên Base Sepolia tới một quỹ thử → backend kiểm tra access token → SIWE liên kết ví và kiểm chứng chữ ký → trả lời Q-01…Q-04 kèm dẫn chứng (link tài liệu, ảnh chụp cấu hình, danh sách bí mật).
