# 04 — Ví và đăng nhập (A1–A5)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Bản nháp. Chỗ nối của luồng S2 (ví và tài khoản). O5, O9 **CHỜ CHỐT** ([README](README.md) §5) |
| Liên quan | [02 Luật](02-rules.md) R-60…R-69, R-L3, R-L6; [05 App](05-app.md); [06 Bảng chỗ lệch](06-gap.md); [07 Kế hoạch](07-plan.md) |
| Nguồn trên `main` | `main:docs/adr/ADR-004-wallet-model.md` (#1, #7 DECIDED), `main:docs/architecture/21-trust-and-boundaries.md` §5, `main:docs/onchain/34-invariants.md` INV-31 |
| Đã kiểm | Code trên nhánh `docs/plan-1112` (= `origin/demo` `0b37be7` + docs). Chạy thử trong scratchpad: scrypt và AES-GCM của thư viện noble cho đúng kết quả của máy chủ hôm nay (§2.5) |

Tài liệu này nói **chìa** (private key, khóa riêng của ví) nằm ở đâu, ai thấy gì, và các API đăng ký, đăng nhập, mở khóa thay đổi ra sao. Mục tiêu của A2 là: **máy chủ không bao giờ nhận mật khẩu hay chìa nữa**. Mọi việc dùng mật khẩu và chìa chạy trong trình duyệt.

Từ ngữ dùng trong file:
- **Chìa**: private key của ví, 32 byte, viết thành chuỗi `"0x"` + 64 ký tự hex. Ai có chìa thì ký được mọi giao dịch của ví đó.
- **Hộp chìa**: chìa đã được khóa bằng AES-256-GCM. Lưu thành 3 phần: `wallet_cipher`, `wallet_iv`, `wallet_tag`. Không có `encKey` thì không mở được.
- **scrypt**: hàm biến mật khẩu thành khóa, cố ý chạy chậm (khoảng 0,25–0,6 giây mỗi lần) để kẻ dò mật khẩu tốn công.
- **`authKey`**: 32 byte đầu của kết quả scrypt. Dùng để chứng minh với máy chủ là người dùng biết mật khẩu.
- **`encKey`**: 32 byte sau của kết quả scrypt. Dùng để mở hộp chìa. Không bao giờ rời trình duyệt.

---

## 1. Phạm vi và hôm nay

### 1.1 Phạm vi tới 11/12

Mức ưu tiên lấy từ [README](README.md) §6.

| Mã | Tính năng | Mức | Mục |
|---|---|---|---|
| A1 | Đăng ký, đăng nhập bằng tên + mật khẩu, giữ trải nghiệm hôm nay (R-60) | Đã có, giữ | §3, §4 |
| A2 | Chìa tạo, khóa và mở **trong trình duyệt**; máy chủ chỉ cất hộp chìa (R-61, R-62, R-63) | Phải có | §2–§5 |
| A3 | Đăng nhập bằng chữ ký ví (R-67) | Nên có | §7 |
| A4 | Xuất chìa, nhập vào MetaMask ra đúng địa chỉ (R-64, D3) | Nên có | §6 |
| A5 | Kết nối MetaMask có sẵn | Có thì tốt | §8 |

Ngoài phạm vi tới 11/12: đổi mật khẩu, khôi phục khi quên mật khẩu, Google/Privy (D2), tạo tài khoản chỉ bằng MetaMask (xem §8.3).

### 1.2 Hôm nay code `demo` làm gì

Các sự thật này có mã F1–F3 ở [06](06-gap.md). Ở đây ghi chi tiết vì định dạng lưu là chỗ nối của A2.

**Máy chủ tạo chìa và trả chìa thô cho trình duyệt (F1).** Trái ADR-004#1 (DECIDED) trên `main`.

| Bước | Ở đâu |
|---|---|
| Máy chủ tạo chìa khi đăng ký | `apps/backend/src/auth.ts:50` (`generatePrivateKey()`) |
| Máy chủ nhận mật khẩu trong body | `auth.ts:47` (đăng ký), `:82` (đăng nhập), `:103–106` (mở khóa) |
| Máy chủ trả chìa thô trong response | `auth.ts:78` (đăng ký), `:91` (đăng nhập), `:107` (mở khóa) |
| Web nhận chìa | `apps/web/src/App.tsx:109–114`, `apps/web/src/components/UnlockWallet.tsx:38–43` |
| Web giữ chìa chỉ trong bộ nhớ tab, tải lại trang là mất | `apps/web/src/accountWallet.ts:5`, `:19` |
| Web kiểm chìa ra đúng địa chỉ của tài khoản | `accountWallet.ts:13–17` |

**Định dạng lưu đã chia đôi sẵn (F2).** Đây là lý do A2 giữ nguyên được định dạng hộp chìa.

| Thành phần | Giá trị hôm nay | Ở đâu |
|---|---|---|
| scrypt | `N = 32768`, `r = 8`, `p = 3`, ra 64 byte, `maxmem` 64 MiB | `apps/backend/src/passwords.ts:22–28` |
| Mật khẩu đưa vào scrypt | chuỗi, mã hóa UTF-8 | `passwords.ts:24` |
| Salt | 32 byte ngẫu nhiên viết thành **chuỗi hex 64 ký tự thường**. Chính chuỗi này (64 byte UTF-8) là salt đưa vào scrypt, không phải 32 byte gốc | `passwords.ts:30–31` |
| `password_hash` | 32 byte đầu của kết quả scrypt, lưu dạng hex 64 ký tự, **lưu thô** | `passwords.ts:38` |
| Khóa AES | 32 byte sau của kết quả scrypt, thuật toán AES-256-GCM | `passwords.ts:33` |
| IV | 12 byte ngẫu nhiên, lưu hex 24 ký tự | `passwords.ts:32`, `:40` |
| AAD (dữ liệu gắn kèm, sai thì không mở được) | địa chỉ ví **chữ thường**, UTF-8 (42 byte) | `passwords.ts:34` |
| Bản rõ | chuỗi chìa `"0x…"` (66 ký tự), UTF-8 | `passwords.ts:35` |
| `wallet_cipher` | 66 byte, hex 132 ký tự | `passwords.ts:39` |
| `wallet_tag` | 16 byte, hex 32 ký tự | `passwords.ts:41` |
| Bảng | `password_accounts(username, address, salt, password_hash, wallet_cipher, wallet_iv, wallet_tag)` | `apps/backend/src/db.ts:54–58` |
| So mật khẩu | so `password_hash` bằng `timingSafeEqual` | `passwords.ts:51` |
| Tên không tồn tại | vẫn chạy scrypt với salt `"0" × 64` để không lộ qua thời gian phản hồi | `passwords.ts:49–50` |

**Đăng nhập bằng chữ ký ví đã có nhưng chỉ bật khi test (F3).**
- Route chỉ được đăng ký khi `NODE_ENV === "test" && DEMO_LOCAL === "1"`: `auth.ts:21–22`. Mỗi handler kiểm lại điều kiện: `apps/backend/src/testWalletAuth.ts:21–22`, `:36–37`.
- `/auth/challenge` tạo nonce 16 byte (`testWalletAuth.ts:26`), hết hạn sau 5 phút (`:29`), lưu ở bảng `challenges` (`db.ts:51`).
- `/auth/verify` tiêu nonce đúng một lần bằng `DELETE … RETURNING` (`testWalletAuth.ts:42–46`), kiểm chữ ký bằng `verifyMessage` của viem (`:48–52`).
- Ngoài chế độ test, máy chủ chỉ chấp nhận phiên có `auth_provider = 'password'` (`apps/backend/src/helpers.ts:17`). Phiên do `/auth/verify` tạo không ghi `auth_provider` (`testWalletAuth.ts:67–69`), nên nhận giá trị mặc định `'wallet'` (`db.ts:53`).

**Phiên đăng nhập hôm nay** (giữ nguyên sau A2):
- Cookie `dfund_session` (`helpers.ts:11`), `httpOnly` (`auth.ts:38`), sống 7 ngày (`auth.ts:32`, `:42`).
- Token phiên là 32 byte ngẫu nhiên (`auth.ts:27`). CSDL chỉ lưu SHA-256 của token (`auth.ts:31–33`; hàm `hash` ở `apps/backend/src/validation.ts:15`).
- Giới hạn tần suất 20 lần mỗi phút cho mỗi IP, giữ trong bộ nhớ (`auth.ts:19`, `:23–25`; `validation.ts:54`).

---

## 2. Máy chủ lưu gì (O9)

**CHỜ CHỐT O9.** Phương án dưới đây là đề xuất; nếu chốt khác thì phải sửa §2–§5 và §10.

### 2.1 Sơ đồ dẫn khóa

```mermaid
flowchart LR
    P["Mật khẩu (UTF-8)"] --> S["scrypt N=32768, r=8, p=3, dkLen=64"]
    SALT["salt: chuỗi hex 64 ký tự (UTF-8)"] --> S
    S --> D["64 byte"]
    D --> A["authKey = byte 0–31"]
    D --> E["encKey = byte 32–63"]
    A -->|"gửi máy chủ (hex 64 ký tự)"| H["Máy chủ tính SHA-256(authKey) rồi so"]
    E -->|"KHÔNG BAO GIỜ rời trình duyệt"| G["AES-256-GCM mở hộp chìa"]
```

### 2.2 Luật

1. Trình duyệt PHẢI tự chạy scrypt với đúng tham số và định dạng ở §1.2. Máy chủ KHÔNG ĐƯỢC nhận mật khẩu, `encKey` hay chìa ở bất kỳ endpoint nào (R-61).
2. Trình duyệt chỉ gửi `authKey` (32 byte, hex 64 ký tự thường).
3. Máy chủ PHẢI lưu `password_hash = hex(SHA-256(authKey))`, trong đó SHA-256 tính trên **32 byte** của `authKey`, không tính trên chuỗi hex. Máy chủ KHÔNG ĐƯỢC lưu `authKey` thô (R-62).
4. Khi đăng nhập, máy chủ tính `SHA-256(authKey)` rồi so với `password_hash` bằng phép so thời gian hằng (`timingSafeEqual`, như `passwords.ts:51`).
5. Máy chủ KHÔNG ĐƯỢC ghi `authKey` vào log, kể cả khi lỗi.

**Vì sao phải băm `authKey`.** Sau A2, ai có `authKey` là đăng nhập được, tức `authKey` **tương đương mật khẩu** với máy chủ DFund. Nếu CSDL lưu thô thì kẻ lấy được CSDL đăng nhập được ngay, không cần dò gì. Lưu SHA-256 thì kẻ đó vẫn phải dò mật khẩu, mỗi lần thử tốn một lần scrypt. Không cần hàm băm chậm thêm lần nữa, vì `authKey` đã là kết quả của scrypt.

**`authKey` không mở được hộp chìa.** Hộp chìa mở bằng `encKey`. Ai có `authKey` (ví dụ đọc trộm được một request) thì đăng nhập được và lấy được hộp, nhưng vẫn phải dò mật khẩu mới mở được hộp. Dù vậy, `authKey` vẫn PHẢI chỉ đi qua HTTPS khi DFund không chạy trên máy cục bộ.

### 2.3 Salt

| Lúc | Ai sinh salt | Định dạng |
|---|---|---|
| Đăng ký (sau A2) | **Trình duyệt**: 32 byte từ `crypto.getRandomValues`, viết hex 64 ký tự thường | Giữ như cũ (`passwords.ts:30`). Chuỗi hex là salt đưa vào scrypt |
| Đăng nhập, mở khóa | Máy chủ trả salt đã lưu qua `POST /auth/salt` (§10) | — |

**Lộ tên đăng nhập có tồn tại hay không (user enumeration).** `POST /auth/salt` phải trả lời cả khi tên không tồn tại.

| Phương án | Cách làm | Ưu | Nhược |
|---|---|---|---|
| (a) Trả lỗi 404 khi tên không có | — | Đơn giản nhất | Ai cũng dò được tên nào đã có |
| **(b) Salt giả tất định, không cần bí mật** (đề xuất) | Tên không có thì trả `hex(SHA-256(UTF-8("dfund-fake-salt:" + username)))`. Cùng tên luôn ra cùng salt giả, nên gọi hai lần không lộ gì. Đăng nhập với salt giả luôn ra 401 cùng câu báo lỗi | Không thêm bí mật mới. Cùng định dạng với salt thật | Ai biết công thức thì tự tính được salt giả để so |
| (c) Salt giả tính bằng HMAC với một bí mật của máy chủ | `HMAC(bí mật, username)` | Không ai tính trước được | Thêm một bí mật mới, nên phải có ADR và một dòng ở `main:docs/architecture/21` §5 |

Đề xuất **(b)**. Lý do: hôm nay việc đăng ký đã lộ tên có tồn tại hay không, vì tên trùng thì trả 409 "This username is already taken." (`auth.ts:73–74`). Vậy (c) tốn thêm một bí mật mà không bịt được lỗ. Lưu ý: hôm nay máy chủ dùng **một** salt giả `"0" × 64` cho mọi tên không có (`passwords.ts:50`). Sau A2 salt được trả về cho trình duyệt, nên dùng một salt giả chung sẽ lộ ngay tên nào không có. Vì vậy PHẢI đổi sang salt giả riêng cho từng tên.

### 2.4 Chuyển tài khoản cũ sang dạng băm

Bảng `password_accounts` thêm hai cột (pseudocode, không phải migration thật):

| Cột | Kiểu | Mặc định | Nghĩa |
|---|---|---|---|
| `hash_version` | số nguyên nhỏ | `1` | `1` = `password_hash` là `authKey` thô (dạng cũ). `2` = `password_hash` là SHA-256 của `authKey` |
| `key_seen_by_server` | boolean | `true` | Máy chủ đã từng thấy chìa của tài khoản này (§11) |

Lệnh chuyển, chạy **một lần**, trong **một** transaction:

```
UPDATE password_accounts
   SET password_hash = hex(SHA-256(unhex(password_hash))), hash_version = 2
 WHERE hash_version = 1
```

- Điều kiện `WHERE hash_version = 1` làm lệnh chạy lại cũng không băm hai lần. Băm hai lần sẽ khóa mọi tài khoản cũ.
- PostgreSQL có sẵn `sha256(bytea)`. Đã chạy thử trên PGlite 0.5.8 (PostgreSQL 18.3), bản mà demo dùng (`db.ts:2`, `:14–16`): `encode(sha256(decode('00','hex')),'hex')` cho đúng kết quả của Node.
- Ví dụ: `password_hash` cũ là `"9f…"` (64 ký tự hex, tức 32 byte). Sau lệnh, nó thành SHA-256 của 32 byte đó, vẫn là 64 ký tự hex, và `hash_version = 2`.

**Thứ tự triển khai để không lúc nào đăng nhập hỏng:**

1. Trước lần đầu chạy code A2, PHẢI sao lưu thư mục CSDL demo (`.demo/pgdata`, `db.ts:15`). Sau lệnh UPDATE, code cũ không đăng nhập được ai nữa. Muốn quay về tag cũ thì phải khôi phục bản sao lưu này.
2. Máy chủ chạy lệnh UPDATE trong bước khởi tạo CSDL (`initializeDatabase`, gọi ở `apps/backend/src/index.ts:44`), **trước** khi nhận request (`app.listen` ở `index.ts:97`). Vì vậy không request nào thấy bảng đang chuyển dở.
3. Mọi chỗ ghi `password_hash` PHẢI ghi dạng SHA-256 với `hash_version = 2`. Có hai chỗ:
   - đăng ký A2 (§3);
   - nhập dữ liệu mẫu (`apps/backend/src/demoSeed.ts:142–150`). Chỗ này chạy **sau** `app.listen` (`index.ts:99–100`) và chép `password_hash` thô từ file manifest. Nếu không sửa, các tài khoản mẫu mới nhập sẽ không đăng nhập được cho tới lần khởi động sau.
4. Khi đăng nhập hoặc mở khóa mà gặp hàng có `hash_version ≠ 2`, máy chủ PHẢI từ chối (401). Máy chủ KHÔNG ĐƯỢC so `authKey` với giá trị thô.
5. Máy chủ và web ra cùng một bản: launcher demo build cả hai (`scripts/demo.mjs:137–149`, `:191–217`). Nếu một tab web cũ còn mở, nó gửi `{username, password}`, và máy chủ mới trả 400 "Ứng dụng đã cập nhật. Hãy tải lại trang." Chấp nhận được cho demo.

### 2.5 Thư viện trong trình duyệt

| Việc | Thư viện | Tình trạng trong repo |
|---|---|---|
| scrypt | `@noble/hashes` 1.8.0, `scrypt` hoặc `scryptAsync` | Đã có trong cây phụ thuộc qua viem → `ox` (`pnpm-lock.yaml:807`, `:3384`). Chưa là phụ thuộc trực tiếp của `apps/web` |
| AES-256-GCM | `@noble/ciphers` 1.3.0, `gcm` | Đã có qua `ox` (`pnpm-lock.yaml:795`, `:3382`). Chưa là phụ thuộc trực tiếp |
| Tạo chìa, ký | `viem` (`generatePrivateKey`, `privateKeyToAccount`, `signMessage`) | Đã dùng (`apps/web/package.json:19`) |
| Thông điệp SIWE | `viem/siwe` | Có trong viem 2.56.9 (thư mục `viem/siwe` trong `node_modules`). Chưa dùng |

- `apps/web` NÊN thêm `@noble/hashes` và `@noble/ciphers` làm phụ thuộc trực tiếp, ghim đúng phiên bản đang có trong lockfile. Đây không phải công nghệ mới: cùng mã đã chạy trong viem. Vẫn PHẢI ghi một dòng ở [06](06-gap.md) để người giữ thiết kế xác nhận.
- NÊN dùng `@noble/ciphers` thay cho WebCrypto (`crypto.subtle`), vì WebCrypto chỉ chạy trong "secure context" (HTTPS, `localhost` hoặc `127.0.0.1`). Mở demo qua IP mạng LAN bằng `http://` thì WebCrypto không có.
- **Đã chạy thử** (Node v24, Intel i5-7267U, mật khẩu và chìa giả):
  - `@noble/hashes` scrypt cho **đúng** 64 byte như `scrypt` của Node với cùng mật khẩu và salt. Thời gian 472–598 ms, so với 246 ms của Node.
  - `@noble/ciphers` `gcm` mở được hộp do code máy chủ hôm nay khóa.
  - Khi khóa, `gcm` trả về `cipher ‖ tag` (66 + 16 = 82 byte). Trình duyệt PHẢI tách 16 byte cuối làm `wallet_tag`.
  - Kết luận: hộp chìa cũ mở được trong trình duyệt, không cần đổi định dạng.
- scrypt chạy khoảng 0,5–0,6 giây và chặn luồng chính. Giao diện PHẢI hiện "Đang mở khóa ví…" và NÊN chạy scrypt trong Web Worker hoặc dùng `scryptAsync`, để trang không đơ.

---

## 3. Đăng ký

Ký hiệu: **T** = trình duyệt, **M** = máy chủ.

1. **T** kiểm tên và mật khẩu theo R-60 (`apps/web/src/credentialValidation.ts:1–17`). Mật khẩu chỉ gồm ký tự ASCII in được (`credentialValidation.ts:14–15`), để chuỗi UTF-8 đưa vào scrypt không bị mơ hồ.
2. **T** tạo chìa bằng `generatePrivateKey()` của viem, rồi suy ra `address` (lưu chữ thường, hiển thị dạng EIP-55).
3. **T → M** `POST /auth/challenge` với `{purpose: "register", username, address}`.
   - **M** kiểm tên đúng dạng (`passwords.ts:10–14`).
   - Tên đã có thì **M** trả 409 ngay, trước khi trình duyệt tốn 0,6 giây chạy scrypt.
   - **M** tạo nonce 16 byte. **M** soạn thông điệp theo §7.2, có `purpose = register` và `username`. **M** lưu `(address, purpose, username, message, expires_at = now + 5 phút)` vào `challenges`, rồi trả `{message, expiresAt}`.
4. **T** ký `message` bằng chìa vừa tạo (EIP-191 `personal_sign`), được `signature` 65 byte (R-63).
5. **T** sinh `salt` (§2.3) và chạy scrypt, được 64 byte. Tách thành `authKey` = byte 0–31 và `encKey` = byte 32–63.
6. **T** khóa hộp chìa:
   - `iv` = 12 byte ngẫu nhiên;
   - AES-256-GCM với khóa `encKey`, AAD = UTF-8 của `address` chữ thường, bản rõ = UTF-8 của chìa (66 ký tự);
   - kết quả 82 byte: `cipher` = 66 byte đầu (hex 132 ký tự), `tag` = 16 byte cuối (hex 32 ký tự).
7. **T** PHẢI tự kiểm: mở lại hộp bằng `encKey`, được đúng chìa, và chìa đó ra đúng `address`. Sai thì dừng, không gửi gì (R-61).
8. **T → M** `POST /auth/register` với `{username, address, salt, authKey, wallet: {cipher, iv, tag}, signature}` (§10).
9. **M** xử lý theo thứ tự:
   1. Giới hạn tần suất (`limit`, `auth.ts:23–25`), sai thì 429.
   2. Kiểm định dạng: `username` (`passwords.ts:10–14`); `address` là địa chỉ hợp lệ; `salt`, `authKey` đúng 64 ký tự `[0-9a-f]`; `cipher` 132, `iv` 24, `tag` 32 ký tự `[0-9a-f]`; `signature` 65 byte. Sai thì 400.
   3. Tiêu challenge: `DELETE FROM challenges WHERE address = $1 AND purpose = 'register' AND expires_at > now() RETURNING message, username`. Không có hàng, hoặc `username` khác, thì 401 "Mã xác minh đã hết hạn. Hãy thử lại."
   4. `verifyMessage(address, message, signature)`. Sai thì 401.
   5. Tính `password_hash = hex(SHA-256(authKey))`.
   6. Trong một transaction:
      - `INSERT users(address, display_name = username)`;
      - `INSERT password_accounts(…, hash_version = 2, key_seen_by_server = false)`;
      - tên trùng thì 409 (giữ như `auth.ts:73–74`); địa chỉ trùng thì 409.
   7. Tạo phiên như hôm nay (`auth.ts:26–44`, `auth_provider = 'password'`). Trả `{user}`. **Không** trả `privateKey`.
10. **T** mở phiên với chìa đang có trong bộ nhớ (`openSession(user, chìa)`, như `App.tsx:114`). **T** xóa mật khẩu, `authKey` và `encKey` khỏi biến.

**Máy chủ không kiểm được độ mạnh mật khẩu**, vì nó không thấy mật khẩu. Luật 8–128 ký tự ASCII ở R-60 từ nay chỉ do giao diện bảo đảm. Một client bị sửa có thể đăng ký mật khẩu 1 ký tự; người chịu hại chỉ là chính tài khoản đó.

---

## 4. Đăng nhập

1. **T** kiểm tên và mật khẩu (độ dài 8–128 ký tự, `credentialValidation.ts:10–13`).
2. **T → M** `POST /auth/salt` với `{username}`. **M** giới hạn tần suất, kiểm tên, rồi trả `{salt}`: salt thật nếu tên có, salt giả theo §2.3 (b) nếu không.
3. **T** chạy scrypt, được `authKey` và `encKey`.
4. **T → M** `POST /auth/login` với `{username, authKey}`.
5. **M** xử lý theo thứ tự:
   1. Giới hạn tần suất (429), kiểm định dạng (400).
   2. Tìm hàng theo `username`. Tính `h = SHA-256(authKey)`.
   3. Không có hàng: vẫn so `h` với 32 byte 0 để giữ thời gian phản hồi đều, rồi trả 401.
   4. `hash_version ≠ 2`: trả 401 (§2.4 bước 4).
   5. `timingSafeEqual(h, unhex(password_hash))` sai: trả 401 với đúng câu hôm nay, "Incorrect username or password." (`passwords.ts:52`).
   6. Đúng: tạo phiên, rồi trả `{user, wallet: {address, cipher, iv, tag}, keySeenByServer}`.
6. **T** mở hộp bằng `encKey` (AAD = `address` chữ thường) và được chìa. **T** PHẢI kiểm chìa ra đúng `address` đã lưu; code hôm nay đã làm việc này (`accountWallet.ts:13–17`). Hộp không mở được, hoặc địa chỉ không khớp, thì **T** báo "Không mở được ví của tài khoản này", gọi `/auth/logout`, và không dùng chìa.
7. **T** mở phiên với chìa trong bộ nhớ tab.

Ví dụ: người dùng gõ sai mật khẩu. scrypt ra `authKey` khác, SHA-256 không khớp, máy chủ trả 401. Trình duyệt hiện "Incorrect username or password." như hôm nay (`App.tsx:123–125`).

---

## 5. Mở khóa sau khi tải lại trang

Cookie phiên còn hạn 7 ngày, nhưng chìa trong bộ nhớ tab đã mất khi tải lại trang (`accountWallet.ts:5`).

1. **T** gọi `/me` và mở phiên **không có chìa**, tức ví đang khóa (`App.tsx:68–70`). `/me` trả `username` (`auth.ts:121–130`).
2. Lần đầu cần ký, `accountWallet` gọi `unlock()` (`accountWallet.ts:27`). Hộp `UnlockWallet` hiện ra hỏi mật khẩu (`App.tsx:173`).
3. **T → M** `POST /auth/salt` với `{username}` lấy từ `/me`. **M** trả `{salt}`.
4. **T** chạy scrypt, được `authKey` và `encKey`.
5. **T → M** `POST /auth/unlock` với `{authKey}`, kèm cookie phiên.
   - **M** xác định tài khoản từ phiên (`requireAddress`, `helpers.ts:23–27`), tìm hàng theo `address`, rồi so như §4 bước 5.
   - Đúng thì **M** trả `{wallet: {address, cipher, iv, tag}}`. Sai thì 401 "Incorrect password. Try again." (câu đang hiện ở `UnlockWallet.tsx:45–46`).
   - **M** không tạo phiên mới.
6. **T** mở hộp, kiểm địa chỉ, rồi đưa chìa vào bộ nhớ (`UnlockWallet` gọi `onUnlock`, như `UnlockWallet.tsx:43`).

**Máy chủ KHÔNG ĐƯỢC trả hộp chìa chỉ dựa vào cookie phiên** (R-68). Lý do: kẻ trộm được cookie thì cũng lấy được hộp và salt, rồi đem về dò mật khẩu offline. Bắt gửi `authKey` nghĩa là kẻ đó phải biết mật khẩu mới lấy được hộp.

---

## 6. Xuất chìa (A4)

Luật: R-64. Mục tiêu (D3): nhập chìa vào MetaMask ra **đúng** địa chỉ trong DFund.

1. Người dùng vào màn hình tài khoản và bấm "Xuất chìa". Mã màn hình do [05](05-app.md) đặt.
2. Giao diện hiện cảnh báo: "Ai có chìa này thì điều khiển được ví của bạn. DFund không thu hồi được chìa đã xuất." Người dùng PHẢI đánh dấu "Tôi hiểu" mới đi tiếp.
3. Người dùng PHẢI nhập lại mật khẩu, kể cả khi ví đang mở. Giao diện chạy đúng §5 bước 3–6, nên máy chủ kiểm `authKey`.
4. Giao diện hiện chìa (chuỗi `"0x"` + 64 ký tự hex), che sẵn, bấm "Hiện" mới thấy.
   - CÓ THỂ có nút "Sao chép", kèm câu "Bộ nhớ tạm có thể bị ứng dụng khác đọc."
   - Chìa PHẢI tự ẩn sau 60 giây, hoặc khi rời màn hình.
5. Chìa KHÔNG ĐƯỢC:
   - gửi qua bất kỳ API nào;
   - lưu vào `localStorage`, `sessionStorage` hay IndexedDB;
   - ghi ra `console`.
6. Với tài khoản tạo trước A2 (`keySeenByServer = true`), màn hình hiện thêm nhãn R-66 (§11).

**Nhập vào MetaMask (để kiểm D3):**
1. Thêm mạng demo cục bộ: RPC `http://127.0.0.1:8545`, Chain ID `31337`, ký hiệu `ETH`. Chạy ở chế độ chia sẻ link: RPC công khai là gì thì **chưa kiểm**.
2. MetaMask → Thêm tài khoản → Nhập tài khoản → dán chìa.
3. Địa chỉ MetaMask hiện ra PHẢI trùng địa chỉ trong DFund, so đủ 42 ký tự.
4. Muốn thấy số dư tUSD thì nhập token bằng địa chỉ `tokenAddress` trong `deployments/local.json` (ghi ở `apps/backend/scripts/deploy-local.ts:59–73`, trường `tokenAddress` ở `:64`).

Lưu ý: muốn gửi giao dịch bằng MetaMask trên chuỗi cục bộ thì ví cần ETH. Hôm nay máy chủ chỉ nạp ETH thử khi giao dịch đi qua app DFund: `/wallet/local-gas` nạp 1 ETH nếu số dư dưới 0,01 ETH (`auth.ts:133–145`). Gửi thẳng từ MetaMask khi ví chưa có ETH: **chưa kiểm**.

Hôm nay **không có** tính năng đổi mật khẩu (không tìm thấy route hay màn hình nào). Vì vậy chìa đã xuất có hiệu lực mãi. Đổi mật khẩu cũng sẽ không đổi chìa.

---

## 7. Đăng nhập bằng chữ ký ví (A3)

Luật: R-67. Trên `main`, INV-31 yêu cầu chữ ký trên nonce dùng một lần, chưa hết hạn, gắn với domain và chain của DFund.

### 7.1 Việc phải đổi ở máy chủ

| # | Việc | Hôm nay |
|---|---|---|
| 1 | Đăng ký `/auth/challenge` và `/auth/verify` cả ngoài chế độ test | Chỉ khi test: `auth.ts:21–22`, `testWalletAuth.ts:21–22`, `:36–37` |
| 2 | `currentAddress` chấp nhận phiên có `auth_provider = 'wallet'` | Chỉ nhận `'password'` ngoài test: `helpers.ts:17` |
| 3 | `/auth/verify` ghi rõ `auth_provider = 'wallet'` khi tạo phiên | Không ghi, dựa vào mặc định: `testWalletAuth.ts:67–69`, `db.ts:53` |
| 4 | Ngoài chế độ test, `/auth/verify` chỉ mở phiên cho địa chỉ **đã có** trong `users`. KHÔNG ĐƯỢC tạo tài khoản mới, KHÔNG ĐƯỢC đổi `display_name` (R-69) | Luôn tạo hoặc sửa tên: `testWalletAuth.ts:56–64`. Bộ test smoke dựa vào hành vi này, nên chỉ giữ nó khi `NODE_ENV = test` |
| 5 | Giới hạn tần suất 20 lần mỗi phút cho mỗi IP, giống `auth.ts:19` | 100 lần mỗi phút: `testWalletAuth.ts:16` |
| 6 | Thông điệp theo §7.2, có domain và chainId của môi trường đang chạy | Cố định "Network: Local demo (31337)": `testWalletAuth.ts:17–18` |
| 7 | Cookie dùng cùng cấu hình với phiên mật khẩu (`secure` khi production, `sameSite` như `auth.ts:35–43`) | `secure: false`, `sameSite: "lax"` cố định: `testWalletAuth.ts:71–77` |

### 7.2 Thông điệp ký (dùng chung cho §3 và §7)

NÊN dùng định dạng SIWE (EIP-4361) qua `viem/siwe`. Lợi ích: MetaMask nhận ra SIWE và cảnh báo nếu domain trong thông điệp khác trang đang mở. Các trường (R-63, R-67):

| Trường | Giá trị |
|---|---|
| `domain` | host của `WEB_ORIGIN` (ví dụ `127.0.0.1:5173`) |
| `address` | địa chỉ ví, dạng EIP-55 |
| `statement` | đăng ký: `Create DFund account <username>`; đăng nhập: `Sign in to DFund`. Dùng ASCII để tránh lỗi định dạng |
| `uri` | `WEB_ORIGIN` |
| `version` | `1` |
| `chainId` | `31337` khi chạy cục bộ |
| `nonce` | 16 byte ngẫu nhiên, hex 32 ký tự (như `testWalletAuth.ts:26`) |
| `issuedAt`, `expirationTime` | bây giờ, và bây giờ + 5 phút |

- Bảng `challenges` thêm các cột `purpose` (`register` hoặc `login`), `username` (chỉ khi đăng ký) và `message`. Máy chủ lưu nguyên văn thông điệp đã phát. Khi kiểm, máy chủ dùng bản đã lưu, không dùng bản client gửi lên.
- Khóa chính vẫn là `address` (`db.ts:51`). Mỗi địa chỉ chỉ có một challenge đang chờ; challenge mới ghi đè challenge cũ.
- Chữ ký cho mục đích `register` KHÔNG ĐƯỢC dùng để đăng nhập, và ngược lại: máy chủ PHẢI kiểm `purpose`.

### 7.3 Luồng

1. **T** lấy địa chỉ từ MetaMask (§8). Không có MetaMask thì A3 không có lối vào trên giao diện. Phần máy chủ của A3 vẫn làm được độc lập.
2. **T → M** `POST /auth/challenge` với `{purpose: "login", address}`. **M** trả `{message, expiresAt}`.
3. **T** nhờ MetaMask ký (`personal_sign`).
4. **T → M** `POST /auth/verify` với `{address, signature}`.
   - **M** tiêu challenge một lần (`DELETE … RETURNING`, như `testWalletAuth.ts:42–46`) và kiểm `purpose = login`.
   - **M** kiểm chữ ký, rồi kiểm địa chỉ đã có tài khoản.
   - Đúng thì **M** mở phiên `'wallet'` và trả `{user}`.
5. Phiên mở bằng chữ ký **không có chìa trong trình duyệt**. Khi cần ký giao dịch:
   - đang nối MetaMask thì ký bằng MetaMask (§8);
   - không thì hộp `UnlockWallet` hỏi mật khẩu như §5. Cách này chạy được nếu tài khoản có hộp chìa.

Lỗi: hết hạn hoặc đã dùng thì 401 "Mã xác minh đã hết hạn. Hãy thử lại." (như `testWalletAuth.ts:46`); chữ ký sai thì 401; địa chỉ chưa có tài khoản thì 404 "Ví này chưa có tài khoản DFund."

---

## 8. Kết nối MetaMask (A5)

Mức: có thì tốt. Chỉ làm sau A2 và A4.

### 8.1 Phạm vi tối thiểu

1. Nút "Kết nối MetaMask": trên màn đăng nhập (cho A3), và trong màn tài khoản (để ký bằng MetaMask thay cho chìa trong tab).
2. **T** gọi `eth_requestAccounts`. Nếu đang trong phiên, địa chỉ MetaMask PHẢI trùng địa chỉ tài khoản. Khác thì từ chối và báo "Ví MetaMask khác ví của tài khoản này."
3. **T** kiểm `eth_chainId`. Khác `31337` thì gọi `wallet_switchEthereumChain`. Nếu MetaMask báo lỗi 4902 (chưa có mạng) thì gọi `wallet_addEthereumChain`.
4. **T** tạo một `EvmWallet` có `getEthereumProvider` trả về provider của MetaMask. Kiểu `EvmWallet` đã có trường này (`apps/web/src/chain.ts:98–106`). Hàm `send` đã có nhánh ký qua provider (`chain.ts:147–157`). Vì vậy A5 chủ yếu là thêm bộ chuyển đổi và nút, không phải đổi đường gửi giao dịch.
5. Kiểm trước khi ký (R-65) vẫn chạy trong app trước khi chuyển cho MetaMask.

### 8.2 Chỗ trong web phải đổi

| File | Việc |
|---|---|
| file mới, ví dụ `apps/web/src/injectedWallet.ts` | Bộ chuyển đổi EIP-1193 sang `EvmWallet` |
| `apps/web/src/App.tsx` | Nút đăng nhập bằng MetaMask (A3), chọn nguồn ký |
| màn tài khoản (do [05](05-app.md) đặt mã) | Nút kết nối MetaMask, hiện nguồn ký đang dùng |

Máy chủ không cần lưu gì mới cho A5.

### 8.3 Không làm tới 11/12

**CHỜ CHỐT (đề xuất mã O12): có cho tạo tài khoản DFund chỉ bằng MetaMask, không có mật khẩu, không?**
- Đề xuất: **không**, tới 11/12.
- Lý do: tài khoản như vậy không có hộp chìa. Mọi luồng ở §3–§6 phải có thêm nhánh "không có hộp". `/auth/verify` cũng phải nhận tên hiển thị mới, đúng hành vi R-69 đang cấm.
- Sau 11/12, việc này thuộc F-A08 trên `main` (ví ngoài, ADR-004 §3 phương án 1).

---

## 9. Ai thấy gì

Mỗi ô ghi **hôm nay → sau A2**. "Tạm" = chỉ có trong bộ nhớ khi đang xử lý một request hoặc một thao tác, không lưu lại.

| Thứ | Trình duyệt | Máy chủ (lúc chạy) | CSDL | Chuỗi |
|---|---|---|---|---|
| Mật khẩu | Có (người dùng gõ) → Có (tạm) | **Có, tạm** (`auth.ts:47`, `:82`, `:103–106`) → **Không** | Không → Không | Không |
| `authKey` | Không → Có (tạm) | Có, tự tính (`passwords.ts:31`, `:50`) → Có, tạm (nhận trong body) | **Có, thô** (`passwords.ts:38`) → Không | Không |
| SHA-256(`authKey`) | Không → Không | Không → Có (tạm) | Không → Có | Không |
| `encKey` | Không → Có (tạm) | **Có, tạm** (`passwords.ts:33`, `:55`) → **Không** | Không → Không | Không |
| Chìa | Có (bộ nhớ tab, nhận từ máy chủ) → Có (bộ nhớ tab, tự tạo hoặc tự mở) | **Có**: tạo (`auth.ts:50`), trả về (`:78`, `:91`, `:107`) → **Không** | Không → Không | Không |
| Hộp chìa | Không → Có (tạm, để mở) | Có → Có | Có → Có | Không |
| Salt | Không → Có | Có → Có | Có → Có | Không |
| Địa chỉ ví | Có → Có | Có → Có | Có → Có | Công khai khi ví giao dịch |
| Cookie phiên | Có, JavaScript không đọc được (`httpOnly`, `auth.ts:38`) → giữ nguyên | Thấy khi nhận request → giữ nguyên | Chỉ SHA-256 của token (`auth.ts:31–33`) → giữ nguyên | Không |

Với tài khoản tạo **trước** A2, máy chủ đã từng thấy chìa. Sau A2 điều đó không đổi được (§11).

---

## 10. Thay đổi API

Định dạng chung:
- hex luôn là chữ thường, không có tiền tố `0x`, trừ địa chỉ và chữ ký;
- địa chỉ trong response dùng dạng EIP-55;
- lỗi trả theo định dạng `ClientError` hiện có (`validation.ts`).

| Endpoint | Đổi | Request | Response 200 | Lỗi |
|---|---|---|---|---|
| `POST /auth/challenge` | **Đổi**: bật ngoài test, thêm `purpose` | `{purpose: "register" \| "login", address, username?}` (`username` bắt buộc khi `register`) | `{message, expiresAt}` | 400 sai định dạng; 409 tên đã có (`register`); 429 |
| `POST /auth/register` | **Đổi** | `{username, address, salt, authKey, wallet: {cipher, iv, tag}, signature}` | `{user: {address, username, displayName}}` + cookie phiên. **Bỏ** `privateKey` | 400; 401 challenge hết hạn hoặc chữ ký sai; 409 tên hoặc địa chỉ đã có; 429 |
| `POST /auth/salt` | **Thêm** | `{username}` | `{salt}` (thật hoặc giả, §2.3) | 400; 429 |
| `POST /auth/login` | **Đổi** | `{username, authKey}`. **Bỏ** `password` | `{user, wallet: {address, cipher, iv, tag}, keySeenByServer}` + cookie phiên. **Bỏ** `privateKey` | 400; 401 "Incorrect username or password."; 429 |
| `POST /auth/unlock` | **Đổi** | `{authKey}` + cookie phiên. **Bỏ** `password` | `{wallet: {address, cipher, iv, tag}}`. **Bỏ** `privateKey` | 401 không có phiên hoặc sai; 429 |
| `POST /auth/verify` | **Đổi**: bật ngoài test (A3) | `{address, signature}`. Bỏ `displayName` ngoài chế độ test | `{user}` + cookie phiên `'wallet'` | 401; 404 chưa có tài khoản; 429 |
| `POST /auth/logout` | Giữ (`auth.ts:109–116`) | — | `{ok: true}` | — |
| `GET /me` | **Đổi nhỏ** | — | Thêm `keySeenByServer` | — |
| `POST /wallet/local-gas` | Giữ, chỉ khi chạy cục bộ (`auth.ts:133–145`) | — | `{ok: true}` | 401 |

Ví dụ request đăng nhập (giá trị giả):

```json
{ "username": "demo_user", "authKey": "5c1e…(64 ký tự hex)…a0" }
```

Ví dụ response đăng nhập (giá trị giả):

```json
{
  "user": { "address": "0xAbC…(EIP-55)", "username": "demo_user", "displayName": "demo_user" },
  "wallet": { "address": "0xabc…(chữ thường)", "cipher": "…132 ký tự hex…", "iv": "…24 ký tự…", "tag": "…32 ký tự…" },
  "keySeenByServer": false
}
```

Sau A2, **không** endpoint nào nhận trường `password` hay `privateKey`, và **không** response nào có trường `privateKey`.

---

## 11. Tài khoản cũ (O5)

**CHỜ CHỐT O5.** Đề xuất: không xóa chuỗi, không xóa tài khoản cũ.

**Tài khoản cũ là những tài khoản nào:**
1. Mọi tài khoản đăng ký qua `/auth/register` trước A2. Máy chủ đã tạo chìa (`auth.ts:50`) và đã thấy chìa ở mỗi lần đăng nhập và mở khóa (`auth.ts:87`, `:91`, `:107`).
2. 100 tài khoản mẫu `demo26_001…demo26_100`. Script tạo chìa và mật khẩu ngay trên máy chạy script (`apps/backend/scripts/prepare-demo-seed.ts:30–39`), rồi ghi cả mật khẩu vào `.demo/seed/manifest.json` (`prepare-demo-seed.ts:14–16`, `:52`, quyền `0o600`). Đây là tài khoản giả, chỉ dùng cho dữ liệu mẫu.

**Sau A2:**
- Tài khoản cũ **vẫn đăng nhập được**. Hộp chìa giữ nguyên định dạng, và scrypt trong trình duyệt cho đúng kết quả cũ (§2.5). `password_hash` được chuyển sang dạng băm bằng lệnh ở §2.4.
- Đánh dấu bằng cột `key_seen_by_server`. Mặc định `true` cho mọi hàng có sẵn và mọi hàng nhập từ dữ liệu mẫu. Chỉ đăng ký A2 ghi `false`.
- Giao diện hiện nhãn R-66, "Máy chủ đã từng thấy chìa của tài khoản này", ở màn tài khoản và màn xuất chìa. Nhãn kèm gợi ý: dùng thật thì tạo tài khoản mới.
- Không có cách "đổi chìa" cho tài khoản cũ. Muốn đổi thì phải tạo ví mới rồi dùng đề xuất thay ví (R-13) ở từng quỹ. Việc này ngoài phạm vi tới 11/12.

**Cho buổi demo:**
- Kịch bản chính NÊN dùng tài khoản tạo **sau** A2, để nói đúng câu "máy chủ không thấy chìa của bạn".
- Tài khoản mẫu cũ vẫn dùng cho các quỹ CLB cũ (lớp 1 của chế độ phao, [README](README.md) §4).
- Khi trình bày, KHÔNG ĐƯỢC nói "máy chủ không giữ khóa nào". Câu đó sai: khóa in tiền thử vẫn ở máy chủ, và tài khoản cũ đã từng bị máy chủ thấy chìa.

---

## 12. Giới hạn phải nói thật (O9)

1. **Máy chủ gửi mã trang web (R-L3).** Trang web chạy trong trình duyệt là do máy chủ DFund gửi. Máy chủ bị chiếm, hoặc người vận hành xấu, có thể gửi một trang đã sửa để lấy mật khẩu hoặc chìa ngay khi người dùng gõ. A2 bảo vệ được trước:
   - lộ CSDL;
   - một máy chủ trung thực nhưng tò mò.

   A2 **không** bảo vệ được trước một máy chủ chủ động xấu. Mọi ví chạy trên web đều có giới hạn này. Đích dài hạn trên `main` là ví nhúng Privy (ADR-010); khi đó phải tin nhà cung cấp ví.
2. **A2 chưa đạt trọn ADR-004#1** (DECIDED trên `main`: máy chủ không bao giờ giữ, tạo, lưu hay dựng lại khóa riêng).
   - Sau A2, máy chủ vẫn **lưu hộp chìa** đã khóa, và vẫn gửi mã dùng để mở hộp.
   - Với tài khoản cũ, máy chủ đã tạo và đã thấy chìa.
   - Chỗ lệch này PHẢI có một dòng ở [06](06-gap.md).
3. **Lộ CSDL thì kẻ xấu dò mật khẩu offline được (R-L6).** Kẻ xấu có salt, SHA-256(`authKey`) và hộp chìa. Mỗi lần đoán mật khẩu tốn một lần scrypt. Các con số dưới đây là **ước lượng**, chưa đo trên GPU:
   - Đo trên máy này: 246 ms mỗi lần với một nhân CPU, tức khoảng 4 lần thử mỗi giây.
   - Kẻ có 100 nhân: khoảng 400 lần thử mỗi giây, tức khoảng 3,5 × 10⁷ lần mỗi ngày.
   - Mật khẩu nằm trong danh sách 1 triệu mật khẩu phổ biến: dò ra trong khoảng 1 giờ.
   - Mật khẩu 10 ký tự ngẫu nhiên từ 95 ký tự in được: 95¹⁰ ≈ 6 × 10¹⁹ khả năng, tức hàng tỷ năm ở tốc độ trên.
4. **Quên mật khẩu là mất ví** nếu chưa xuất chìa. Không có cách khôi phục.
   - Hôm nay cũng vậy: hộp chìa khóa bằng khóa suy ra từ mật khẩu, và không có route đặt lại mật khẩu (không tìm thấy trong `apps/backend/src`, `apps/web/src`).
   - Ghế trong quỹ có ít nhất 3 thành viên lấy lại được bằng đề xuất thay ví (R-13). tUSD trong chính ví đó thì mất. Đây là tiền thử, không có giá trị.
5. **Trộm cookie phiên.** Kẻ trộm làm được mọi việc mà phiên cho phép ở máy chủ: xem và sửa dữ liệu APP như tên, bản nháp, lời mời, yêu cầu chi. Nhưng kẻ đó **không lấy được hộp chìa** nếu không có `authKey` (§5), nên không ký được giao dịch.
6. **Máy chậm.** scrypt bằng JavaScript mất khoảng 0,5–0,6 giây trên máy đo. Điện thoại cũ có thể mất 1–3 giây (**chưa đo**).
7. **Giới hạn tần suất nằm trong bộ nhớ và tính theo IP** (`validation.ts:54`). Khởi động lại máy chủ là đếm lại từ đầu. Kẻ dùng nhiều IP vẫn đoán được nhiều hơn 20 lần mỗi phút. Mỗi lần đoán online vẫn bắt kẻ đó tự chạy một lần scrypt.
8. **Máy chủ không kiểm được độ mạnh mật khẩu** (§3, cuối mục).

---

## 13. Tiêu chí xong

A2 chỉ tính là xong khi mọi dòng dưới đây có kết quả thật: output test, hoặc ghi chép kèm ảnh chụp cho bước kiểm tay. Thêm vào đó là tiêu chí chung ở [07](07-plan.md).

**Kiểm dương:**
- [ ] Đăng ký tài khoản mới: địa chỉ hiện ra; trong CSDL hàng mới có `hash_version = 2`, `key_seen_by_server = false`, và `password_hash ≠ authKey` đã gửi.
- [ ] Đăng xuất rồi đăng nhập lại: ra **đúng** địa chỉ cũ. Test `auth.test.ts:57` ("sign-in recovers the same wallet…") được viết lại theo luồng mới.
- [ ] Tải lại trang, ký một giao dịch: hộp mở khóa hỏi mật khẩu, ký được, đúng địa chỉ.
- [ ] Một tài khoản mẫu cũ (ví dụ `demo26_001`, mật khẩu lấy từ manifest) đăng nhập được, ra đúng địa chỉ cũ, và hiện nhãn R-66.
- [ ] Khởi động máy chủ hai lần liên tiếp: `password_hash` của tài khoản cũ chỉ đổi ở lần đầu.
- [ ] Nhập dữ liệu mẫu **sau** khi đã chuyển dạng băm: tài khoản mẫu vẫn đăng nhập được ngay, không cần khởi động lại.
- [ ] (A4) Chìa xuất ra, nhập vào MetaMask, cho đúng địa chỉ DFund. Có ảnh chụp.
- [ ] (A3) Đăng nhập bằng MetaMask với ví đã có tài khoản: `/me` trả đúng người dùng.

**Kiểm âm:**
- [ ] Sai mật khẩu: 401, đúng câu báo lỗi cũ. Tên không tồn tại: `/auth/salt` vẫn trả salt, gọi hai lần ra cùng giá trị, và đăng nhập trả 401 cùng câu.
- [ ] Hàng có `hash_version = 1` còn sót: đăng nhập bị từ chối, không so thô.
- [ ] `POST /auth/unlock` chỉ có cookie, không có `authKey`, hoặc `authKey` sai: 401, không trả hộp chìa.
- [ ] `git grep -n "privateKey" apps/backend/src` không còn dòng nào trong `auth.ts` (chỉ còn file test và script). Không route nào đọc `body.password`.
- [ ] Chạy đăng ký, đăng nhập và mở khóa với log mức `info` (`index.ts:38`), rồi tìm trong log các giá trị thử (mật khẩu, `authKey`, chìa): không thấy giá trị nào.
- [ ] (A3) Challenge quá 5 phút: 401. Dùng lại cùng chữ ký lần hai: 401. Chữ ký `register` gửi vào `/auth/verify`: 401. Địa chỉ chưa có tài khoản: 404.
- [ ] Đăng ký với `signature` ký bằng chìa **khác** `address`: 401, không có hàng nào được ghi.

**Đo:**
- [ ] Thời gian mở khóa (scrypt + mở hộp) trên máy dùng để demo, ghi lại bằng mili giây. Mục tiêu dưới 2 giây.
