# 04 — Ví và đăng nhập (A1–A5)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Chỗ nối của luồng S2 (ví và tài khoản). O5, O9, O12 **ĐÃ CHỐT** ([README](README.md) §5). A1, A2, A4 thuộc tầng 1; A3, A5, A6 thuộc tầng 2 (§1.1). Đăng nhập Google thuộc tầng 3: §14 chỉ ghi câu hỏi thiết kế |
| Liên quan | [02 Luật](02-rules.md) R-60…R-69, R-L3, R-L6; [05 App](05-app.md); [06 Bảng chỗ lệch](06-gap.md); [07 Kế hoạch](07-plan.md) |
| Nguồn trên `main` | `main:docs/adr/ADR-004-wallet-model.md` (#1, #7 DECIDED), `main:docs/architecture/21-trust-and-boundaries.md` §5, `main:docs/onchain/34-invariants.md` INV-31 |
| Đã kiểm | Code trên nhánh `docs/plan-1112` (= `origin/demo` `0b37be7` + docs). Chạy thử trong scratchpad: scrypt và AES-GCM của thư viện noble cho đúng kết quả của máy chủ hôm nay (§2.5) |

Tài liệu này nói **chìa** (private key, khóa riêng của ví) nằm ở đâu, ai thấy gì, và các API đăng ký, đăng nhập, mở khóa thay đổi ra sao. Mục tiêu của A2 là: **máy chủ không bao giờ nhận mật khẩu hay chìa nữa**. Mọi việc dùng mật khẩu và chìa chạy trong trình duyệt.

Từ ngữ dùng trong file:
- **Chìa**: private key của ví, 32 byte, viết thành chuỗi `"0x"` + 64 ký tự hex. Ai có chìa thì ký được mọi giao dịch của ví đó.
- **Hộp chìa**: chìa đã được khóa bằng AES-256-GCM. Lưu thành 3 phần: `wallet_cipher`, `wallet_iv`, `wallet_tag`. Không có `encKey` thì không mở được.
- **scrypt**: hàm biến mật khẩu thành khóa, cố ý chạy chậm để kẻ dò mật khẩu tốn công. Đo trong Node: 246 ms với scrypt của Node, 472–598 ms với `@noble/hashes`. Trong trình duyệt: **chưa đo** (§2.5).
- **`authKey`**: 32 byte đầu của kết quả scrypt. Dùng để chứng minh với máy chủ là người dùng biết mật khẩu.
- **`encKey`**: 32 byte sau của kết quả scrypt. Dùng để mở hộp chìa. Không bao giờ rời trình duyệt.

---

## 1. Phạm vi và hôm nay

### 1.1 Phạm vi tới 15/12

Tầng lấy từ [README](README.md) §6: tầng 1 bắt buộc (xong ở Mốc 3), tầng 2 làm trong tuần (xong ở Mốc 4), tầng 3 chỉ làm nếu dư giờ.

| Mã | Tính năng | Tầng | Mục |
|---|---|---|---|
| A1 | Đăng ký, đăng nhập bằng tên + mật khẩu, giữ trải nghiệm hôm nay (R-60) | Đã có, giữ | §3, §4 |
| A2 | Chìa tạo, khóa và mở **trong trình duyệt**; máy chủ chỉ cất hộp chìa (R-61; R-62 **ĐÃ CHỐT O9**; R-63) | 1 | §2–§5, §7.2, §7.4 |
| A3 | Đăng nhập bằng chữ ký ví (R-67) | 2 | §7.1, §7.3 |
| A4 | Xuất chìa, nhập vào MetaMask ra đúng địa chỉ (R-64, D3) | 1 | §6 |
| A5 | Kết nối MetaMask có sẵn | 2 | §8 |
| A6 | Tạo tài khoản chỉ bằng MetaMask, không mật khẩu (O12) | 2, làm cuối cùng; mục tầng 2 bị cắt đầu tiên | §8.3 |
| A7 | Đăng nhập Google | 3, mục (2); cần ADR | §14 |

**A3, A5, A6 thuộc tầng 2:** làm sau Mốc 3, xong trước Mốc 4 ([07](07-plan.md) §1).
- Challenge `purpose: "register"` (§3 bước 3, §7.2, §7.4) **thuộc A2**, tầng 1.
- A3 chỉ tính là xong khi có test máy chủ ký bằng tài khoản viem (`privateKeyToAccount`), không cần MetaMask (§13).
- A4 thuộc tầng 1: xuất chìa và nhập tay vào MetaMask không cần app nối với MetaMask.

Ngoài phạm vi tới 15/12: đổi mật khẩu, khôi phục khi quên mật khẩu. Đăng nhập Google: tầng 3, chỉ có câu hỏi thiết kế (§14).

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

**ĐÃ CHỐT O9.** Phương án dưới đây là phương án đã chốt.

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
3. Máy chủ PHẢI lưu `password_hash = hex(SHA-256(authKey))`, trong đó SHA-256 tính trên **32 byte** của `authKey`, không tính trên chuỗi hex. Máy chủ KHÔNG ĐƯỢC lưu `authKey` thô (R-62, **ĐÃ CHỐT O9**).
4. Khi đăng nhập và mở khóa, máy chủ tính `SHA-256(authKey)` rồi so với `password_hash` bằng phép so thời gian hằng (`timingSafeEqual`, như `passwords.ts:51`). Phép so này nằm trong một **hàm mới** ở `passwords.ts` (§2.4 bước 3), không nằm trong `unlockWallet`.
5. Máy chủ KHÔNG ĐƯỢC ghi `authKey` vào log, kể cả khi lỗi.
6. Máy chủ KHÔNG ĐƯỢC dùng hàm `hash` ở `validation.ts:15` cho việc này. Hàm đó băm **chuỗi UTF-8** đưa vào, không băm 32 byte.

**Vector kiểm cố định.** `authKey` = 32 byte 0 (hex `"00"` × 32) → `password_hash` = `66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925`.
- Đã kiểm trong Node: `createHash("sha256").update(Buffer.alloc(32))`.
- Đã kiểm bằng SQL trên PGlite 0.5.8: `encode(sha256(decode(repeat('00',32),'hex')),'hex')`.
- Nếu dùng nhầm `hash()` ở `validation.ts:15` trên chuỗi hex `"00"` × 32 thì ra `60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55`. Kết quả này **sai**. Test máy chủ PHẢI có vector này.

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
| **(b) Salt giả tất định, không cần bí mật** (đề xuất) | Tên không có thì trả `hex(SHA-256(UTF-8("dfund-fake-salt:" + n)))`, với `n` là tên **đã chuẩn hóa** (xem dưới bảng). Cùng tên luôn ra cùng salt giả, nên gọi hai lần không lộ gì. Đăng nhập với salt giả luôn ra 401 cùng câu báo lỗi | Không thêm bí mật mới. Cùng định dạng với salt thật | Ai biết công thức thì tự tính được salt giả để so |
| (c) Salt giả tính bằng HMAC với một bí mật của máy chủ | `HMAC(bí mật, username)` | Không ai tính trước được | Thêm một bí mật mới, nên phải có ADR và một dòng ở `main:docs/architecture/21` §5 |

Đề xuất **(b)**. Lý do: hôm nay việc đăng ký đã lộ tên có tồn tại hay không, vì tên trùng thì trả 409 "This username is already taken." (`auth.ts:73–74`). Vậy (c) tốn thêm một bí mật mà không bịt được lỗ. Lưu ý: hôm nay máy chủ dùng **một** salt giả `"0" × 64` cho mọi tên không có (`passwords.ts:50`). Sau A2 salt được trả về cho trình duyệt, nên dùng một salt giả chung sẽ lộ ngay tên nào không có. Vì vậy PHẢI đổi sang salt giả riêng cho từng tên.

**Salt giả PHẢI tính trên tên đã chuẩn hóa.** `/auth/salt` PHẢI chạy `usernameOf` (`passwords.ts:10–14`) trước khi tra bảng hay tính salt giả. Hàm này bỏ khoảng trắng hai đầu, kiểm `[a-zA-Z0-9_]{3,30}` và đổi sang chữ thường (`passwords.ts:13`). Tên sai dạng thì trả 400.
- Lý do: `Alice` và `alice` là cùng một tài khoản, nên salt thật trả về giống nhau cho hai cách gõ.
- Nếu salt giả tính trên chuỗi gốc thì `Bob` và `bob` ra hai salt khác nhau. Kẻ dò gõ hai cách, thấy salt khác nhau, và biết ngay tên `bob` chưa có.
- Ví dụ: gõ `Bob`, `bob` hay `" bob "` đều thành `n = "bob"`, nên cùng ra một salt giả.

### 2.4 Chuyển tài khoản cũ sang dạng băm

**Sau ĐÃ CHỐT O5 (làm mới hoàn toàn, §11):** bàn demo được sao lưu rồi `pnpm demo:reset` trước khi chạy code A2. CSDL mới trống, nên câu UPDATE dưới đây chạy trên 0 dòng. Giữ nguyên các lệnh, không thêm việc. Các bước nói về tài khoản cũ chỉ còn đúng với máy nào chạy code A2 mà chưa làm mới.

Bảng `password_accounts` thêm hai cột:

| Cột | Kiểu | Mặc định | Nghĩa |
|---|---|---|---|
| `hash_version` | `smallint NOT NULL` | `1` **chỉ trong lúc thêm cột**. Bỏ mặc định ngay sau lệnh chuyển | `1` = `password_hash` là `authKey` thô (dạng cũ). `2` = `password_hash` là SHA-256 của `authKey` |
| `key_seen_by_server` | `boolean NOT NULL` | `true` (giữ) | Máy chủ đã từng thấy chìa của tài khoản này (§11). Đăng ký A2 PHẢI ghi rõ `false` |

Các lệnh chuyển, chạy trong `initializeDatabase` (`db.ts:48–147`), trong **một** transaction, theo đúng thứ tự:

```sql
BEGIN;
ALTER TABLE password_accounts ADD COLUMN IF NOT EXISTS hash_version smallint NOT NULL DEFAULT 1;
ALTER TABLE password_accounts ADD COLUMN IF NOT EXISTS key_seen_by_server boolean NOT NULL DEFAULT true;
UPDATE password_accounts
   SET password_hash = encode(sha256(decode(password_hash, 'hex')), 'hex'), hash_version = 2
 WHERE hash_version = 1;
ALTER TABLE password_accounts ALTER COLUMN hash_version DROP DEFAULT;
COMMIT;
```

- Điều kiện `WHERE hash_version = 1` làm lệnh chạy lại cũng không băm hai lần. Băm hai lần sẽ khóa mọi tài khoản cũ.
- `initializeDatabase` chạy lại toàn bộ schema mỗi lần khởi động (`db.ts:145–146`). Ở lần chạy thứ hai, `ADD COLUMN IF NOT EXISTS` bỏ qua cả mệnh đề `DEFAULT 1`, nên cột vẫn không có mặc định.
- **Đã chạy thử** đoạn lệnh trên hai lần liên tiếp trên PGlite 0.5.8 (PostgreSQL 18.3), bản mà demo dùng (`db.ts:2`, `:14–16`):
  - hàng có `password_hash` = `"00"` × 32 thành `66687aad…2925` (vector ở §2.2), `hash_version = 2`;
  - lần chạy thứ hai không đổi gì;
  - sau đó `column_default` của `hash_version` là `NULL`.
- **Vì sao bỏ mặc định.** Sau lệnh chuyển, một `INSERT` quên ghi `hash_version` bị PostgreSQL từ chối ngay (vi phạm `NOT NULL`, đã kiểm trên PGlite). Nếu giữ mặc định `1`, `INSERT` đó lặng lẽ tạo một hàng dạng cũ, và tài khoản đó không đăng nhập được (bước 4).
- Hệ quả: mọi câu `INSERT INTO password_accounts` PHẢI ghi `hash_version`. Hôm nay có sáu chỗ, và đều phải sửa:
  - `auth.ts:59–70` (đăng ký, viết lại theo §3);
  - `demoSeed.ts:141–152` (bước 3);
  - ba file test chèn thẳng: `auth.test.ts:256–267`, `friendships.test.ts:33`, `fundFriendInvites.test.ts:54`, `:142`.
- Ví dụ: `password_hash` cũ là `"9f…"` (64 ký tự hex, tức 32 byte). Sau lệnh, nó thành SHA-256 của 32 byte đó, vẫn là 64 ký tự hex, và `hash_version = 2`.

**Thứ tự triển khai để không lúc nào đăng nhập hỏng:**

1. **Sao lưu trước lần đầu chạy code A2.** PHẢI chép thư mục CSDL demo (`.demo/pgdata`, `db.ts:15`) vào một thư mục **nằm trong** `.demo/`, ví dụ `.demo/pgdata-before-a2/`. Git bỏ qua `.demo/` (`.gitignore:12`).
   - Sau lệnh UPDATE, code cũ không đăng nhập được ai nữa. Muốn quay về tag cũ thì phải khôi phục bản sao lưu này.
   - **Bản sao lưu là thứ nhạy cảm.** Nó chứa `password_hash` **thô**, tức `authKey`, của mọi tài khoản cũ. Sau A2, `authKey` chính là thứ máy chủ nhận để đăng nhập (§4). Vì vậy ai có bản sao lưu là đăng nhập được **mọi** tài khoản cũ mà không cần mật khẩu.
   - Bản sao lưu KHÔNG ĐƯỢC nằm ngoài `.demo/`.
   - Bản sao lưu KHÔNG ĐƯỢC chia sẻ, gửi qua chat, tải lên đâu, hay commit.
   - Bản sao lưu PHẢI bị xóa khi không còn cần để quay về tag cũ. Chậm nhất là khi hai thành viên chốt không quay về nữa.
   - File `.demo/seed/manifest.json` cũng chứa `password_hash` thô, và còn chứa mật khẩu của 100 tài khoản mẫu (`prepare-demo-seed.ts:30–39`). Cùng luật: không chia sẻ.
2. Máy chủ chạy các lệnh chuyển trong bước khởi tạo CSDL (`initializeDatabase`, gọi ở `apps/backend/src/index.ts:44`), **trước** khi nhận request (`app.listen` ở `index.ts:97`). Vì vậy không request nào thấy bảng đang chuyển dở.
3. **Mọi chỗ ghi `password_hash` PHẢI ghi dạng SHA-256 với `hash_version = 2`.** Có hai chỗ trong code chạy thật:
   - đăng ký A2 (§3);
   - nhập dữ liệu mẫu, `apps/backend/src/demoSeed.ts:141–152`. Chỗ này chạy **sau** `app.listen` (`index.ts:97–100`) và chép `password_hash` thô từ file manifest. Sau A2, câu `INSERT` PHẢI ghi `password_hash` = SHA-256 của 32 byte trong manifest, `hash_version = 2`, `key_seen_by_server = true`. **Chỉ đổi câu `INSERT` này.**

   **Giữ nguyên `protectWallet` và `unlockWallet`** (`passwords.ts:29–43`, `:48–64`) với nghĩa cũ: so nửa đầu kết quả scrypt **thô**. Hai hàm này từ nay chỉ là công cụ cho dữ liệu mẫu:
   - `prepare-demo-seed.ts:39` gọi `protectWallet` để tạo manifest;
   - `demoSeed.ts:161` và `apps/backend/scripts/verify-demo-seed.ts:13` gọi `unlockWallet` trên **hàng của manifest**, nơi `password_hash` vẫn thô. Đây không phải hàng trong CSDL.

   Đăng nhập và mở khóa A2 dùng một **hàm mới** trong `passwords.ts` so SHA-256, ví dụ `verifyAuthKey(authKey: Buffer, row: PasswordAccount | undefined): boolean`. `auth.ts` thôi import `protectWallet` và `unlockWallet` (`auth.ts:14`).

   **Vì sao không sửa `unlockWallet`.** Nếu đổi nó sang so SHA-256 thì `demoSeed.ts:161` ném lỗi 401 với mọi tài khoản mẫu, và việc nhập dữ liệu mẫu dừng. Lỗi này bị nuốt mất, nên không ai thấy:
   - `demoSeed.ts:376–381` bắt mọi lỗi và chỉ ghi câu cố định "Import stopped…" vào `.demo/seed/status.json`, không kèm nguyên nhân;
   - lỗi nào lọt ra ngoài thì `index.ts:100–104` bắt tiếp.
4. Khi đăng nhập hoặc mở khóa mà gặp hàng có `hash_version ≠ 2`, máy chủ PHẢI từ chối (401). Máy chủ KHÔNG ĐƯỢC so `authKey` với giá trị thô.
5. **Tab web cũ.** Máy chủ và web ra cùng một bản: launcher demo build cả hai (`scripts/demo.mjs:137–149`, `:191–217`). Nhưng một tab web mở từ trước vẫn chạy mã cũ, và gửi `{username, password}` hoặc `{password}`.
   - Điều kiện chính xác: body của `/auth/register`, `/auth/login` hoặc `/auth/unlock` **có khóa `password`**, bất kể giá trị.
   - Khi đó máy chủ trả 400 "The app has been updated. Reload the page."
   - Máy chủ kiểm điều kiện này ngay sau giới hạn tần suất (ở `/auth/unlock`: sau cả bước kiểm phiên), trước mọi kiểm định dạng khác.
   - Chấp nhận được cho demo.
6. **Phiên cũ vẫn dùng được.** Bảng `sessions` và cookie không đổi (§1.2). Người đang đăng nhập trước khi cập nhật vẫn đăng nhập. Khi tải trang, web khôi phục phiên qua `/me` (`App.tsx:62–70`) với ví đang khóa, rồi mở khóa theo luồng mới ở §5.

### 2.5 Thư viện trong trình duyệt

| Việc | Thư viện | Tình trạng trong repo |
|---|---|---|
| scrypt | `@noble/hashes` 1.8.0, `scryptAsync` (mặc định) | Đã có trong cây phụ thuộc qua viem → `ox` (`pnpm-lock.yaml:807`, `:3384`). Chưa là phụ thuộc trực tiếp của `apps/web` |
| AES-256-GCM | `@noble/ciphers` 1.3.0, `gcm` | Đã có qua `ox` (`pnpm-lock.yaml:795`, `:3382`). Chưa là phụ thuộc trực tiếp |
| Tạo chìa, ký | `viem` (`generatePrivateKey`, `privateKeyToAccount`, `signMessage`) | Đã dùng (`apps/web/package.json:19`) |
| Thông điệp SIWE | `viem/siwe` | Có trong viem 2.56.9 (thư mục `viem/siwe` trong `node_modules`). Chưa dùng |

- `apps/web` NÊN thêm `@noble/hashes` và `@noble/ciphers` làm phụ thuộc trực tiếp, ghim đúng phiên bản đang có trong lockfile. Đây không phải công nghệ mới: cùng mã đã chạy trong viem. Vẫn PHẢI ghi một dòng ở [06](06-gap.md) để người giữ thiết kế xác nhận.
- NÊN dùng `@noble/ciphers` thay cho WebCrypto (`crypto.subtle`), vì WebCrypto chỉ chạy trong "secure context" (HTTPS, `localhost` hoặc `127.0.0.1`). Mở demo qua IP mạng LAN bằng `http://` thì WebCrypto không có.
- **Đã chạy thử trong Node, chưa chạy trong trình duyệt** (Node v24, Intel i5-7267U, mật khẩu và chìa giả):
  - `@noble/hashes` scrypt cho **đúng** 64 byte như `scrypt` của Node với cùng mật khẩu và salt.
  - Thời gian: `@noble/hashes` chạy **trong Node** mất 472–598 ms; scrypt gốc của Node mất 246 ms. Thời gian **trong trình duyệt: chưa đo** (§13, phần Đo).
  - `@noble/ciphers` `gcm` mở được hộp do code máy chủ hôm nay khóa.
  - Khi khóa, `gcm` trả về `cipher ‖ tag` (66 + 16 = 82 byte). Trình duyệt PHẢI tách 16 byte cuối làm `wallet_tag`.
  - Khi mở, `gcm(encKey, iv, aad).decrypt` nhận `cipher ‖ tag` **nối liền** (82 byte). Trình duyệt PHẢI nối `wallet_cipher` với `wallet_tag` rồi mới gọi. Node làm khác: đặt tag riêng bằng `setAuthTag` (`passwords.ts:59`).
  - Kết luận: hộp chìa cũ mở được bằng thư viện noble, không cần đổi định dạng.
- **Mặc định dùng `scryptAsync`** của `@noble/hashes`, không dùng `scrypt` đồng bộ. Đã đọc mã 1.8.0 trong `node_modules` (`esm/scrypt.js`):
  - cứ chạy tối đa 10 ms thì nhường luồng chính một lần (tham số `asyncTick`, mặc định 10, dòng `:97`, `:165`);
  - có `onProgress`, gọi với số từ 0 tới 1, dùng để vẽ thanh tiến độ (`:100–107`, `:137–146`).
- Giao diện PHẢI hiện "Đang mở khóa ví…" trong lúc scrypt chạy. Web Worker CÓ THỂ thêm sau, nếu đo trên máy demo mà trang vẫn giật.

---

## 3. Đăng ký

Ký hiệu: **T** = trình duyệt, **M** = máy chủ.

1. **T** kiểm tên và mật khẩu theo R-60 (`apps/web/src/credentialValidation.ts:1–17`). Mật khẩu chỉ gồm ký tự ASCII in được (`credentialValidation.ts:14–15`), để chuỗi UTF-8 đưa vào scrypt không bị mơ hồ.
2. **T** tạo chìa bằng `generatePrivateKey()` của viem, rồi suy ra `address` (lưu chữ thường, hiển thị dạng EIP-55).
3. **T → M** `POST /auth/challenge` với `{purpose: "register", username, address}`. Endpoint này **thuộc A2** (§7.4). **M** xử lý theo thứ tự:
   1. Giới hạn tần suất bằng thùng riêng của `/auth/challenge` (§12 mục 7), sai thì 429.
   2. Chuẩn hóa và kiểm tên bằng `usernameOf` (`passwords.ts:10–14`); kiểm `address` bằng `addressOf` (`validation.ts:17–21`). Sai thì 400.
   3. Tên đã có thì 409 "This username is already taken." (cùng câu với `auth.ts:74`). Trả ngay, trước khi trình duyệt tốn thời gian chạy scrypt.
   4. Tạo nonce 16 byte, viết hex 32 ký tự. Tính `expiresAt` = bây giờ + 300 giây, **một lần**, rồi dùng đúng giá trị đó cho thông điệp, cho CSDL và cho response.
   5. Soạn thông điệp theo §7.2.
   6. Ghi vào `challenges` (§7.2): `address` chữ thường, `nonce`, `expires_at = expiresAt`, `purpose = 'register'`, `username` đã chuẩn hóa, `message` nguyên văn. Nếu địa chỉ đã có hàng thì ghi đè **mọi** cột.
   7. Trả `{message, expiresAt}`.
4. **T** ký `message` bằng chìa vừa tạo (EIP-191 `personal_sign`), được `signature` 65 byte (R-63).
5. **T** sinh `salt` (§2.3) và chạy scrypt, được 64 byte. Tách thành `authKey` = byte 0–31 và `encKey` = byte 32–63.
6. **T** khóa hộp chìa:
   - `iv` = 12 byte ngẫu nhiên;
   - AES-256-GCM với khóa `encKey`, AAD = UTF-8 của `address` chữ thường, bản rõ = UTF-8 của chìa (66 ký tự);
   - kết quả 82 byte: `cipher` = 66 byte đầu (hex 132 ký tự), `tag` = 16 byte cuối (hex 32 ký tự).
7. **T** PHẢI tự kiểm: mở lại hộp bằng `encKey`, được đúng chìa, và chìa đó ra đúng `address`. Sai thì dừng, không gửi gì (R-61).
8. **T → M** `POST /auth/register` với `{username, address, salt, authKey, wallet: {cipher, iv, tag}, signature}` (§10).
9. **M** xử lý theo thứ tự:
   1. Giới hạn tần suất bằng thùng chung (`limit`, `auth.ts:19`, `:23–25`), sai thì 429.
   2. Body có khóa `password` thì 400 "The app has been updated. Reload the page." (§2.4 bước 5).
   3. Kiểm định dạng: `username` (`usernameOf`, `passwords.ts:10–14`); `address` (`addressOf`); `salt`, `authKey` đúng 64 ký tự `[0-9a-f]`; `cipher` 132, `iv` 24, `tag` 32 ký tự `[0-9a-f]`; `signature` là `"0x"` + 130 ký tự hex, tức 65 byte (như `hexOf(…, 65, …)` ở `testWalletAuth.ts:40`). Sai thì 400.
   4. Tiêu challenge: `DELETE FROM challenges WHERE address = $1 AND purpose = 'register' AND expires_at > now() RETURNING message, username`. Không có hàng, hoặc `username` khác tên đã chuẩn hóa, thì **400** "Verification expired. Please try again." Mã và câu giữ đúng như `testWalletAuth.ts:46` hôm nay.
   5. `verifyMessage(address, message, signature)`, với `message` là bản **đã lưu**. Sai thì 401 "Invalid signature" (như `testWalletAuth.ts:54`).
   6. Tính `password_hash = hex(SHA-256(authKey))` trên 32 byte (§2.2).
   7. Trong một transaction:
      - `INSERT users(address, display_name = username)`;
      - `INSERT password_accounts(…, hash_version = 2, key_seen_by_server = false)`;
      - tên trùng thì 409 (giữ như `auth.ts:73–74`); địa chỉ trùng thì 409.
   8. Tạo phiên như hôm nay (`auth.ts:26–44`, `auth_provider = 'password'`). Trả `{user}` theo §10, với `user.keySeenByServer = false`. **Không** trả `privateKey`.
10. **T** mở phiên với chìa đang có trong bộ nhớ (`openSession(user, chìa)`, như `App.tsx:114`). **T** xóa mật khẩu, `authKey` và `encKey` khỏi biến.

**Máy chủ không kiểm được độ mạnh mật khẩu**, vì nó không thấy mật khẩu. Luật 8–128 ký tự ASCII ở R-60 từ nay chỉ do giao diện bảo đảm. Một client bị sửa có thể đăng ký mật khẩu 1 ký tự; người chịu hại chỉ là chính tài khoản đó.

---

## 4. Đăng nhập

1. **T** kiểm tên và mật khẩu (độ dài 8–128 ký tự, `credentialValidation.ts:10–13`).
2. **T → M** `POST /auth/salt` với `{username}`. **M** xử lý theo thứ tự:
   1. giới hạn tần suất bằng thùng riêng của `/auth/salt` (§12 mục 7), sai thì 429;
   2. chuẩn hóa tên bằng `usernameOf` (§2.3), sai dạng thì 400;
   3. trả `{salt}`: salt thật nếu tên đã chuẩn hóa có trong bảng, salt giả theo §2.3 (b) nếu không.
3. **T** chạy scrypt, được `authKey` và `encKey`.
4. **T → M** `POST /auth/login` với `{username, authKey}`.
5. **M** xử lý theo thứ tự:
   1. Giới hạn tần suất bằng thùng chung (`auth.ts:19`), sai thì 429.
   2. Body có khóa `password` thì 400 (§2.4 bước 5).
   3. Kiểm định dạng: `username` qua `usernameOf`; `authKey` đúng 64 ký tự `[0-9a-f]`. Sai thì 400.
   4. Tìm hàng theo tên đã chuẩn hóa. Tính `h = SHA-256(authKey)` trên 32 byte.
   5. Không có hàng: vẫn so `h` với 32 byte 0 để giữ thời gian phản hồi đều, rồi trả 401.
   6. `hash_version ≠ 2`: trả 401 (§2.4 bước 4).
   7. `timingSafeEqual(h, unhex(password_hash))` sai: trả 401 với đúng câu hôm nay, "Incorrect username or password." (`passwords.ts:52`). Câu này dùng cho cả bước 5 và 6, để không lộ lý do.
   8. Đúng: tạo phiên, rồi trả `{user, wallet: {cipher, iv, tag}}` theo §10.
6. **T** mở hộp bằng `encKey` và được chìa. AAD là `user.address` đổi sang chữ thường. **T** PHẢI kiểm chìa ra đúng `user.address`; code hôm nay đã làm việc này (`accountWallet.ts:13–17`). Hộp không mở được, hoặc địa chỉ không khớp, thì **T** báo "Không mở được ví của tài khoản này", gọi `/auth/logout`, và không dùng chìa.
7. **T** mở phiên với chìa trong bộ nhớ tab.

Ví dụ: người dùng gõ sai mật khẩu. scrypt ra `authKey` khác, SHA-256 không khớp, máy chủ trả 401 kèm "Incorrect username or password.". Giao diện tự chọn câu hiển thị theo **mã** 401 (`App.tsx:123–125`), không đọc câu của máy chủ.

---

## 5. Mở khóa sau khi tải lại trang

Cookie phiên còn hạn 7 ngày, nhưng chìa trong bộ nhớ tab đã mất khi tải lại trang (`accountWallet.ts:5`).

Luồng này cũng là cách **phiên tạo trước khi cập nhật** được dùng tiếp: cookie còn hạn, web khôi phục qua `/me`, rồi mở khóa theo các bước dưới (§2.4 bước 6).

1. **T** gọi `/me` và mở phiên **không có chìa**, tức ví đang khóa (`App.tsx:62–70`). `/me` trả `user` có `address` và `username` (`auth.ts:117–132`).
2. Lần đầu cần ký, `accountWallet` gọi `unlock()` (`accountWallet.ts:27`). Hộp `UnlockWallet` hiện ra hỏi mật khẩu (`App.tsx:173`).
3. **T → M** `POST /auth/salt` với `{username}` lấy từ `/me`. **M** trả `{salt}` (§4 bước 2).
4. **T** chạy scrypt, được `authKey` và `encKey`.
5. **T → M** `POST /auth/unlock` với `{authKey}`, kèm cookie phiên. **M** xử lý theo thứ tự:
   1. Giới hạn tần suất bằng thùng chung (`auth.ts:19`), sai thì 429.
   2. Xác định tài khoản từ phiên (`requireAddress`, `helpers.ts:23–27`). Không có phiên thì 401 "Sign in to continue" (`helpers.ts:25`).
   3. Body có khóa `password` thì 400 (§2.4 bước 5).
   4. `authKey` thiếu, hoặc không đúng 64 ký tự `[0-9a-f]`, thì **400**. Giữ ý của test hôm nay `auth.test.ts:106–116`: đầu vào sai dạng là 400, mật khẩu sai là 401.
   5. Tìm hàng theo `address`. Không có thì 401 "Sign in with your password account again." (giữ `auth.ts:102`).
   6. So như §4 bước 5.6–5.7. Sai thì 401 "Incorrect username or password." (câu của máy chủ hôm nay, `passwords.ts:52`).
   7. Đúng thì trả `{wallet: {cipher, iv, tag}}`. **M** không tạo phiên mới.
6. **T** mở hộp với AAD là địa chỉ của phiên (lấy từ `/me`) đổi sang chữ thường, kiểm chìa ra đúng địa chỉ đó, rồi đưa chìa vào bộ nhớ (`UnlockWallet` gọi `onUnlock`, như `UnlockWallet.tsx:43`).

Câu "Incorrect password. Try again." **không** phải câu của máy chủ. Đó là chữ giao diện tự hiện khi nhận mã 401 (`UnlockWallet.tsx:45–46`).

**Máy chủ KHÔNG ĐƯỢC trả hộp chìa chỉ dựa vào cookie phiên** (R-68). Lý do: kẻ trộm được cookie thì cũng lấy được hộp và salt, rồi đem về dò mật khẩu offline. Bắt gửi `authKey` nghĩa là kẻ đó phải biết mật khẩu mới lấy được hộp.

---

## 6. Xuất chìa (A4)

Luật: R-64. Mục tiêu (D3): nhập chìa vào MetaMask ra **đúng** địa chỉ trong DFund.

1. Người dùng vào màn hình tài khoản và bấm "Xuất chìa". Mã màn hình do [05](05-app.md) đặt.
2. Giao diện hiện cảnh báo: "Ai có chìa này thì điều khiển được ví của bạn. DFund không thu hồi được chìa đã xuất." Người dùng PHẢI đánh dấu "Tôi hiểu" mới đi tiếp.
3. Người dùng PHẢI nhập lại mật khẩu, kể cả khi ví đang mở. Giao diện chạy đúng §5 bước 3–6, nên máy chủ kiểm `authKey` (R-68).
4. Giao diện hiện chìa (chuỗi `"0x"` + 64 ký tự hex), che sẵn, bấm "Hiện" mới thấy.
   - CÓ THỂ có nút "Sao chép", kèm câu "Bộ nhớ tạm có thể bị ứng dụng khác đọc."
   - Chìa PHẢI tự ẩn sau 60 giây, hoặc khi rời màn hình.
5. Chìa KHÔNG ĐƯỢC:
   - gửi qua bất kỳ API nào;
   - lưu vào `localStorage`, `sessionStorage` hay IndexedDB;
   - ghi ra `console`.
6. Với tài khoản mẫu (`user.keySeenByServer = true`), màn hình hiện thêm nhãn R-66 (§11).

**Nhập vào MetaMask (để kiểm D3):**
1. Thêm mạng demo cục bộ: RPC `http://127.0.0.1:8545`, Chain ID `31337`, ký hiệu `ETH`. Chạy ở chế độ chia sẻ link: RPC công khai là gì thì **chưa kiểm**.
2. MetaMask → Thêm tài khoản → Nhập tài khoản → dán chìa.
3. Địa chỉ MetaMask hiện ra PHẢI trùng địa chỉ trong DFund, so đủ 42 ký tự.
4. Muốn thấy số dư tUSD thì nhập token bằng địa chỉ `tokenAddress` trong `deployments/local.json` (ghi ở `apps/backend/scripts/deploy-local.ts:59–73`, trường `tokenAddress` ở `:64`).

Lưu ý: muốn gửi giao dịch bằng MetaMask trên chuỗi cục bộ thì ví cần ETH. Hôm nay máy chủ chỉ nạp ETH thử khi giao dịch đi qua app DFund: `/wallet/local-gas` nạp 1 ETH nếu số dư dưới 0,01 ETH (`auth.ts:133–145`). Gửi thẳng từ MetaMask khi ví chưa có ETH: **chưa kiểm**.

Hôm nay **không có** tính năng đổi mật khẩu (không tìm thấy route hay màn hình nào). Vì vậy chìa đã xuất có hiệu lực mãi. Đổi mật khẩu cũng sẽ không đổi chìa.

---

## 7. Chữ ký ví: challenge đăng ký (A2) và đăng nhập bằng chữ ký (A3, tầng 2)

Mục này có hai phần, khác mức:

| Phần | Thuộc | Tầng |
|---|---|---|
| §7.2 thông điệp ký, bảng `challenges`; §7.4 `/auth/challenge` | A2 (đăng ký, §3 bước 3) | 1 |
| §7.1 hàng A3, §7.3 luồng đăng nhập bằng chữ ký | A3 | 2 (§1.1) |

Luật: R-63 (A2); R-67 và R-69 (A3; R-69 **ĐÃ CHỐT O12**). Trên `main`, INV-31 yêu cầu chữ ký trên nonce dùng một lần, chưa hết hạn, gắn với domain và chain của DFund.

### 7.1 Việc phải đổi ở máy chủ

| # | Việc | Thuộc | Hôm nay |
|---|---|---|---|
| 1 | Một handler `POST /auth/challenge` **luôn** được đăng ký, nhận `purpose: "register"`. Body không có `purpose` thì giữ hành vi cũ (§7.4) | **A2** | Chỉ đăng ký khi test: `auth.ts:21–22`, `testWalletAuth.ts:20–33` |
| 2 | `registerTestWalletAuth` thôi đăng ký `/auth/challenge`, chỉ giữ `/auth/verify`. Lý do: Fastify không cho hai handler cùng `POST /auth/challenge` và ném `FST_ERR_DUPLICATED_ROUTE` lúc khởi động (đã kiểm trên Fastify 5.12.5) | **A2** | `testWalletAuth.ts:20` |
| 3 | `/auth/verify` của test chỉ tiêu hàng `purpose = 'test-wallet'` (thêm điều kiện vào `DELETE`), để không tiêu nhầm challenge `register` | **A2** | `testWalletAuth.ts:42–45` |
| 4 | Thêm `purpose: "login"` cho `/auth/challenge`; đăng ký `/auth/verify` cả ngoài chế độ test | A3, **tầng 2** | Chỉ khi test: `testWalletAuth.ts:35–37` |
| 5 | `currentAddress` chấp nhận phiên có `auth_provider = 'wallet'` | A3, **tầng 2** | Chỉ nhận `'password'` ngoài test: `helpers.ts:17` |
| 6 | `/auth/verify` ghi rõ `auth_provider = 'wallet'` khi tạo phiên | A3, **tầng 2** | Không ghi, dựa vào mặc định: `testWalletAuth.ts:67–69`, `db.ts:53` |
| 7 | Ngoài chế độ test, `/auth/verify` chỉ mở phiên cho địa chỉ **đã có** trong `users`. KHÔNG ĐƯỢC tạo tài khoản mới, KHÔNG ĐƯỢC đổi `display_name` (R-69, **ĐÃ CHỐT O12**) | A3, **tầng 2** | Luôn tạo hoặc sửa tên: `testWalletAuth.ts:56–64`. Bộ smoke dựa vào hành vi này, nên chỉ giữ nó khi `NODE_ENV = test` |
| 8 | Giới hạn tần suất 20 lần mỗi phút cho mỗi IP | A3, **tầng 2** | 100 lần mỗi phút: `testWalletAuth.ts:16` |
| 9 | Thông điệp theo §7.2, có domain và chainId của môi trường đang chạy | A3, **tầng 2** | Cố định "Network: Local demo (31337)": `testWalletAuth.ts:17–18` |
| 10 | Cookie dùng cùng cấu hình với phiên mật khẩu (`secure` khi production, `sameSite` như `auth.ts:35–43`) | A3, **tầng 2** | `secure: false`, `sameSite: "lax"` cố định: `testWalletAuth.ts:71–77` |

### 7.2 Thông điệp ký và bảng `challenges` (A2; A3 dùng lại sau)

NÊN dùng định dạng SIWE (EIP-4361) qua `createSiweMessage` của `viem/siwe`. Lợi ích: MetaMask nhận ra SIWE và cảnh báo nếu domain trong thông điệp khác trang đang mở. Các trường (R-63; R-67 khi làm A3):

| Trường | Giá trị |
|---|---|
| `domain` | host của `WEB_ORIGIN` (ví dụ `127.0.0.1:5173`) |
| `address` | địa chỉ ví, dạng EIP-55 |
| `statement` | đăng ký: `Create DFund account <username>`, với `<username>` đã chuẩn hóa; đăng nhập (A3, tầng 2): `Sign in to DFund`. Dùng ASCII để tránh lỗi định dạng |
| `uri` | `WEB_ORIGIN` |
| `version` | `1` |
| `chainId` | `31337` khi chạy cục bộ |
| `nonce` | 16 byte ngẫu nhiên, hex 32 ký tự (như `testWalletAuth.ts:26`). `viem/siwe` nhận nonce chỉ gồm chữ và số, nên hex dùng được |
| `issuedAt`, `expirationTime` | bây giờ, và `expiresAt` (§3 bước 3.4) |

Đã chạy `createSiweMessage` của viem 2.56.9 với các trường trên. Kết quả là 10 dòng, ví dụ ở §10.

**Bảng `challenges` sau A2** (đầy đủ):

| Cột | Kiểu | Ràng buộc | Ghi bởi |
|---|---|---|---|
| `address` | `text` | `PRIMARY KEY`; chữ thường | có sẵn (`db.ts:51`) |
| `nonce` | `text` | `NOT NULL` | có sẵn (`db.ts:51`). Hàng `register` cũng PHẢI ghi: chính nonce 32 ký tự hex nằm trong `message` |
| `expires_at` | `timestamptz` | `NOT NULL` | có sẵn (`db.ts:51`). Hàng `register` ghi đúng `expiresAt` (§3 bước 3.4) |
| `purpose` | `text` | `NOT NULL DEFAULT 'test-wallet' CHECK (purpose IN ('test-wallet','register'))` | **thêm**. Hàng do nhánh test ghi (không ghi cột này) nhận `'test-wallet'`. A3 sau này PHẢI thêm `'login'` vào `CHECK` |
| `username` | `text` | cho phép `NULL` | **thêm**. Tên đã chuẩn hóa; bắt buộc khi `purpose = 'register'` |
| `message` | `text` | cho phép `NULL` | **thêm**. Nguyên văn thông điệp đã phát; bắt buộc khi `purpose = 'register'` |

- Ba cột mới thêm bằng `ALTER TABLE challenges ADD COLUMN IF NOT EXISTS …`, cùng kiểu với các dòng `ALTER` hiện có trong `db.ts`. Đã chạy thử hai lần liên tiếp trên PGlite 0.5.8: lần hai không lỗi; hàng cũ ghi không có `purpose` nhận `'test-wallet'`; ghi `purpose = 'login'` bị `CHECK` từ chối.
- "Bắt buộc khi `register`" do code máy chủ bảo đảm, không bằng `CHECK` nhiều cột. Lý do: `initializeDatabase` chạy lại schema mỗi lần khởi động, và PostgreSQL không có `ADD CONSTRAINT IF NOT EXISTS` (đã kiểm: lỗi cú pháp).
- Khi kiểm chữ ký, máy chủ dùng `message` **đã lưu**, không dùng bản client gửi lên.
- Mỗi địa chỉ chỉ có một challenge đang chờ. Challenge mới ghi đè **mọi** cột của challenge cũ. Nhánh test (§7.4) cũng PHẢI ghi đè `purpose = 'test-wallet'`, `username = NULL`, `message = NULL`, không chỉ `nonce` và `expires_at` như `testWalletAuth.ts:29` hôm nay.
- Challenge của mục đích này KHÔNG ĐƯỢC tiêu được ở endpoint của mục đích khác: mỗi câu `DELETE … RETURNING` PHẢI có điều kiện `purpose`.

**Cập nhật ngày 13/12/2026 (code trên `demo` `76c769d`; thay hai gạch đầu dòng "một challenge mỗi địa chỉ" và `CHECK` ở trên).**

| Điểm | Code hôm nay | Ở đâu |
|---|---|---|
| Mục đích | `CHECK (purpose IN ('test-wallet','register','login','wallet-register','google'))`. `wallet-register` dùng cho A6 (§8.3), `google` cho nonce của A7 (§14) | `apps/backend/src/db.ts:60` |
| Khóa của bảng | Bỏ `PRIMARY KEY (address)`; thêm cột `created_at`; chỉ mục duy nhất trên `nonce`; chỉ mục thường trên `(address, purpose)` | `db.ts:62–65` |
| Số challenge đang sống | Tối đa **5** cho mỗi cặp địa chỉ + mục đích (`LIVE_PER_PURPOSE = 5`). Ghi challenge mới thì xóa các hàng cũ hơn 5 hàng mới nhất (theo `created_at`) và mọi hàng hết hạn. Sống 300 giây | `apps/backend/src/testWalletAuth.ts:13`, `:15`, `:178–199` |
| Tiêu challenge | Kiểm chữ ký với các challenge đang mở trước, rồi mới `DELETE` **đúng nonce** đã khớp, một lần. Chữ ký rác không tiêu challenge nào; trả 401 "Invalid signature" | `testWalletAuth.ts:202–210`, `:213–231` |
| `statement` | đăng ký: `Create DFund account <username>`; A6: `Create DFund account <username> with this wallet`; đăng nhập: `Sign in to DFund` | `testWalletAuth.ts:103–108` |
| Giới hạn tần suất | `/auth/challenge`: 20 lần mỗi 60 giây mỗi IP | `testWalletAuth.ts:62`, `:84` |

Rủi ro còn lại (PR #32): kẻ xấu xin 5 challenge cho **cùng địa chỉ** của nạn nhân thì đẩy được challenge của nạn nhân ra; nạn nhân chỉ cần xin lại. Kẻ xấu không ký được thay nạn nhân.

### 7.3 Luồng đăng nhập bằng chữ ký (A3) — TẦNG 2

Tầng 2: làm sau Mốc 3, xong trước Mốc 4 (§1.1).

**Trạng thái ngày 9/12/2026.**
- Phần máy chủ **đã có**: `POST /auth/challenge` nhận `purpose: "login"` và `POST /auth/verify` mở phiên `'wallet'` (`apps/backend/src/testWalletAuth.ts:63`, `:115`). Test máy chủ ký bằng tài khoản viem: `apps/backend/src/auth.test.ts:299`.
- Giao diện **chưa có** đăng nhập bằng MetaMask: web chỉ gọi `/auth/challenge` với `purpose: "register"` (`apps/web/src/accountKeys.ts:18–20`).
- A3 vẫn ở tầng 2 và vẫn cắt được như cũ ([07](07-plan.md) §6.1 mục 8).

**Trạng thái ngày 13/12/2026: A3 xong, có giao diện (PR #20).**
- Màn đăng nhập có nút "Sign in with MetaMask" dưới form mật khẩu (`apps/web/src/App.tsx:313`; `apps/web/src/components/WalletSignIn.tsx:84–87`). Luồng: `signInWithWallet` (`apps/web/src/walletSession.ts:66–78`).
- Trước khi nhờ MetaMask ký, giao diện kiểm thông điệp: domain, host của URI, chainId, địa chỉ và hạn (`apps/web/src/injectedWallet.ts:60–79`).
- Ngoài chế độ test, `/auth/verify` giới hạn 20 lần mỗi phút (`testWalletAuth.ts:63`, `:119`) và trả `{user: {address, username, displayName, keySeenByServer, hasPassword}}` (`publicUser`, `apps/backend/src/accounts.ts`). Địa chỉ chưa có tài khoản: 404 "This wallet has no DFund account." (`:157`); giao diện báo "This MetaMask account has no DFund account yet. Choose Create an account to make one." (`walletSession.ts:31–41`).

1. **T** lấy địa chỉ từ MetaMask (§8). Không có MetaMask thì A3 không có lối vào trên giao diện. Phần máy chủ của A3 vẫn làm được độc lập.
2. **T → M** `POST /auth/challenge` với `{purpose: "login", address}`. **M** trả `{message, expiresAt}`.
3. **T** nhờ MetaMask ký (`personal_sign`).
4. **T → M** `POST /auth/verify` với `{address, signature}`.
   - **M** tiêu challenge một lần (`DELETE … RETURNING`, như `testWalletAuth.ts:42–46`) với điều kiện `purpose = 'login'`.
   - **M** kiểm chữ ký, rồi kiểm địa chỉ đã có tài khoản.
   - Đúng thì **M** mở phiên `'wallet'` và trả `{user}`.
5. Phiên mở bằng chữ ký **không có chìa trong trình duyệt**. Khi cần ký giao dịch:
   - đang nối MetaMask thì ký bằng MetaMask (§8);
   - không thì hộp `UnlockWallet` hỏi mật khẩu như §5. Cách này chạy được nếu tài khoản có hộp chìa.

Lỗi: hết hạn hoặc đã dùng thì **400** "Verification expired. Please try again." (giữ mã và câu của `testWalletAuth.ts:46`); chữ ký sai thì 401 "Invalid signature" (`testWalletAuth.ts:54`); địa chỉ chưa có tài khoản thì 404 "This wallet has no DFund account."

**Điều kiện xong của A3:** điều kiện xong là một test máy chủ, ký challenge bằng tài khoản viem (`privateKeyToAccount`), không cần MetaMask (§13).

### 7.4 `/auth/challenge` khi body không có `purpose` (A2)

**Đề xuất: không có `purpose` = hành vi cũ.** Không sửa test hay script smoke nào.

| Điều kiện | Kết quả |
|---|---|
| Không có `purpose`, và `NODE_ENV = test` và `DEMO_LOCAL = 1` | Đúng hành vi hôm nay của `testWalletAuth.ts:23–32`: thùng 100 lần mỗi phút, nonce 16 byte, thông điệp `loginMessage`, trả `{message}`. Chỉ khác: ghi đè đủ cột như §7.2 |
| Không có `purpose`, chế độ khác | 404 "Not found" (như `testWalletAuth.ts:21–22`) |
| `purpose = "register"` | Luồng §3 bước 3 |
| `purpose` có mà khác `"register"` | 400. `"login"` chỉ được nhận khi làm A3 |

Vì sao chọn cách này:
- `auth.test.ts:144–145` gửi `{}` tới `/auth/challenge` và `/auth/verify`, mong 404. Test này chạy với `NODE_ENV = development` (`auth.test.ts:11`). Không có `purpose` thì vẫn ra 404, nên test **qua mà không sửa**. `/auth/verify` vẫn chỉ có khi test, nên cũng vẫn 404.
- `apps/backend/scripts/smoke-v2.ts:72–81` và `apps/backend/scripts/smoke-local.ts:74–88` gửi `{address}`, không có `purpose`, rồi gọi `/auth/verify`. `pnpm test:local` chạy máy chủ với `NODE_ENV = test` (`scripts/demo.mjs:202`, `:226–227`). Hai script **chạy mà không sửa**.

Cách kia: bắt buộc `purpose`. Khi đó phải sửa `auth.test.ts:144–145` và hai script smoke trên. Tốn công hơn mà không được thêm gì cho 15/12.

---

## 8. Kết nối MetaMask (A5) — TẦNG 2

Tầng 2 (§1.1). Thiết kế dưới đây giữ lại để làm sau. Khi làm, chỉ làm sau A2 và A4.

**Trạng thái ngày 13/12/2026: A5 xong (PR #22, sửa thêm ở PR #29).** Code khớp §8.1, cụ thể:
- **Chỉ nối khi địa chỉ khớp.** Trước **mỗi** lần ký, bộ chuyển đổi đọc `eth_accounts[0]` và chain; địa chỉ khác tài khoản thì từ chối với "This MetaMask account is not this DFund account's wallet." (`apps/web/src/injectedWallet.ts:21`, `:106–130`). Đổi mạng theo §8.1 bước 3, kể cả lỗi 4902 (`:82–103`).
- **Theo dõi MetaMask.** Nghe `accountsChanged` và `chainChanged`; MetaMask đổi tài khoản hoặc khóa thì DFund thôi dùng nó và báo lý do (`:23–26`, `:149–157`, `:160–177`).
- **Nhớ lựa chọn.** Khóa `localStorage` `dfund.signer` chỉ lưu địa chỉ chữ thường, không lưu gì bí mật (`:133`). Tải lại trang thì nối lại mà không bật hộp thoại MetaMask (`:209–219`).
- **Nút.** Hộp mở khóa có nút "Use MetaMask instead" (tài khoản có mật khẩu) hoặc "Connect MetaMask" (`apps/web/src/components/UnlockWallet.tsx:135`). Màn tài khoản có khối "Signing wallet" với "Connect MetaMask" và "Stop using MetaMask" (`apps/web/src/components/ConnectWallet.tsx:35–64`; [05](05-app.md) SC-10).
- Đăng xuất thì thôi dùng MetaMask (`apps/web/src/App.tsx:139–144`).

### 8.1 Phạm vi tối thiểu

1. Nút "Kết nối MetaMask": trên màn đăng nhập (cho A3), và trong màn tài khoản (để ký bằng MetaMask thay cho chìa trong tab).
2. **T** gọi `eth_requestAccounts`. Nếu đang trong phiên, địa chỉ MetaMask PHẢI trùng địa chỉ tài khoản. Khác thì từ chối và báo "Ví MetaMask khác ví của tài khoản này."
3. **T** kiểm `eth_chainId`. Khác `31337` thì gọi `wallet_switchEthereumChain`. Nếu MetaMask báo lỗi 4902 (chưa có mạng) thì gọi `wallet_addEthereumChain`.
4. **T** tạo một `EvmWallet` có `getEthereumProvider` trả về provider của MetaMask, và không có `localAccount`, `getAccount`. Kiểu `EvmWallet` đã có trường này (`apps/web/src/chain.ts:98–106`). Code hôm nay đã có sẵn nhánh ký qua provider:
   - gửi giao dịch: nhánh provider ở `chain.ts:158–167`; nhánh chìa cục bộ ở `chain.ts:149–157`;
   - ký phiếu (`signVote`): nhánh provider ở `chain.ts:195–202`; nhánh chìa cục bộ ở `chain.ts:193–194`.

   Vì vậy A5 chủ yếu là thêm bộ chuyển đổi và nút, không phải đổi đường gửi giao dịch.
5. Kiểm trước khi ký (R-65) vẫn chạy trong app trước khi chuyển cho MetaMask.

### 8.2 Chỗ trong web phải đổi

| File | Việc |
|---|---|
| file mới, ví dụ `apps/web/src/injectedWallet.ts` | Bộ chuyển đổi EIP-1193 sang `EvmWallet` |
| `apps/web/src/App.tsx` | Nút đăng nhập bằng MetaMask (A3, tầng 2), chọn nguồn ký |
| màn tài khoản (do [05](05-app.md) đặt mã) | Nút kết nối MetaMask, hiện nguồn ký đang dùng |

Máy chủ không cần lưu gì mới cho A5.

### 8.3 Tài khoản chỉ dùng MetaMask (A6, tầng 2, làm cuối)

**ĐÃ CHỐT O12:** không làm trong tầng 1. Vì không cần dịch vụ hay khóa mới, việc này vào tầng 2, làm **sau** A3 và A5, và là mục tầng 2 bị cắt đầu tiên khi trễ ([07](07-plan.md) §6.1).
- Lý do khó: tài khoản như vậy không có hộp chìa. Mọi luồng ở §3–§6 phải có thêm nhánh "không có hộp". Cần một đường đăng ký riêng bằng chữ ký; `/auth/verify` của A3 vẫn chỉ mở phiên cho địa chỉ đã có tài khoản (R-69).
- Trên `main`, việc này thuộc F-A08 (ví ngoài, ADR-004 §3 phương án 1).

**Trạng thái ngày 13/12/2026: A6 xong (PR #25).**
1. **T** xin challenge `{purpose: "wallet-register", address, username}`. `username` theo đúng luật của đăng ký mật khẩu (`usernameOf`: 3–30 ký tự `a-z A-Z 0-9 _`, bỏ khoảng trắng hai đầu, lưu chữ thường); sai dạng: 400. Tên đã có ở **bất kỳ** loại tài khoản nào: 409 "This username is already taken.", trước khi MetaMask ký. Ví đã có tài khoản: 409 "This wallet already has a DFund account." (`apps/backend/src/testWalletAuth.ts:88–97`). Thông điệp ghi tên: `Create DFund account <username> with this wallet`.
2. MetaMask ký; **T → M** `POST /auth/register-wallet` với `{address, username, displayName, signature}`, `displayName` 2–60 ký tự (`apps/backend/src/auth.ts:191–219`). `username` PHẢI trùng tên trong challenge đã ký; khác tên: 400 "Verification expired. Please try again." và challenge không bị tiêu.
3. **M**, trong một giao dịch CSDL: khóa tên (`pg_advisory_xact_lock(hashtext(username))`), kiểm view `account_usernames`, rồi ghi `users` và `wallet_usernames(username, address)` (`claimUsername`, `apps/backend/src/accounts.ts`). Tên vừa bị lấy sau challenge: 409 "This username is already taken.", không ghi gì. **Không** ghi hàng `password_accounts` (không hộp chìa, salt, băm). Mở phiên `'wallet'`, trả `{user}` với `username` và `hasPassword: false`.
- Tên là duy nhất trên **cả hai** loại tài khoản: `password_accounts.username` và `wallet_usernames.username`. View `account_usernames` (`apps/backend/src/db.ts:97–102`) gộp hai bảng; mọi chỗ tìm hoặc hiện tên (bạn bè, mời bạn vào quỹ, người nhận, `/me`, `/auth/verify`) đọc view này. `POST /auth/register` cũng khóa tên và kiểm view, nên tên của tài khoản MetaMask không dùng được cho tài khoản mật khẩu (409 ở challenge và ở `/auth/register`). Đăng nhập bằng mật khẩu với tên của tài khoản MetaMask: 401 như tên không có.
- Tài khoản A6 tạo **trước** khi có tên (`username = NULL`): chọn tên **một lần** ở màn tài khoản qua `POST /account/username` `{username}` (`auth.ts:222–244`). Cần phiên; khóa hàng `users` của tài khoản, rồi khóa và kiểm tên như bước 3. Tài khoản đã có tên (kể cả mọi tài khoản mật khẩu): 409 "This account already has a username.". Tên đã có: 409 "This username is already taken.".
- Giao diện: form "Create account with MetaMask" có ô "Username" và "Display name" ở màn tạo tài khoản (`apps/web/src/components/WalletSignIn.tsx`; [05](05-app.md) SC-16). Câu giải thích trên màn: "Friends find you by your username."
- Web phân biệt tài khoản mật khẩu bằng `user.hasPassword`, **không** bằng `user.username`. Tài khoản A6 không có nút xuất chìa (`apps/web/src/pages/Account.tsx:40` chỉ hiện khi `user.hasPassword`): chìa nằm trong MetaMask. Gọi `/auth/unlock` thì 401 "Sign in with your password account again." (`auth.ts`).
- Đăng nhập lại: A3 (§7.3). Tải lại trang: nối lại MetaMask không cần lựa chọn đã lưu (`apps/web/src/injectedWallet.ts:209–219`).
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

**Thêm ngày 13/12/2026, theo code:**
- **Tài khoản A6** (chỉ MetaMask, §8.3): máy chủ và CSDL **không có** hộp chìa, salt hay băm của tài khoản này; chìa chỉ nằm trong MetaMask. Máy chủ lưu địa chỉ, tên hiển thị và phiên như mọi tài khoản.
- **Google (A7, §14):** CSDL lưu `sub` và email (chữ thường) của tài khoản Google đã nối, ở bảng `google_identities(sub PK, address UNIQUE NOT NULL REFERENCES users, email NOT NULL, created_at)` (`apps/backend/src/db.ts:97–100`; `apps/backend/src/googleAuth.ts:90`). Máy chủ thấy ID token tạm thời khi xác minh, không lưu nó.

---

## 10. Thay đổi API

Định dạng chung:
- **Hex** luôn là chữ thường, không có tiền tố `0x`. Trừ địa chỉ, và chữ ký (`"0x"` + 130 ký tự hex).
- **Địa chỉ trong response:** mọi trường `address` dùng dạng **EIP-55**, như `/me` hôm nay (`helpers.ts:20`, `auth.ts:127`).
  - Đây là thay đổi: hôm nay `/auth/register` và `/auth/login` trả **chữ thường** (`auth.ts:51`, `:78`, `:91`).
  - Web hôm nay so địa chỉ không phân biệt hoa thường (`accountWallet.ts:15`), nên không vỡ.
  - Trong request, máy chủ nhận cả hai dạng (`addressOf`, `validation.ts:17–21`) và lưu chữ thường.
  - Trình duyệt PHẢI đổi địa chỉ sang chữ thường trước khi dùng làm AAD (§1.2).
- **Đối tượng `user`** có cùng một dạng ở `/auth/register`, `/auth/login` và `/me`: `{address, username, displayName, keySeenByServer}`. `keySeenByServer` nằm **trong** `user`, không nằm ngoài.
- **Hộp chìa** trả về là `wallet: {cipher, iv, tag}`, **không** có `address`. Địa chỉ dùng làm AAD lấy từ `user.address` (đăng nhập) hoặc từ `/me` (mở khóa). Một địa chỉ, một nguồn.
- **`expiresAt`** là chuỗi ISO 8601 giờ UTC có mili giây, đúng dạng `Date.prototype.toISOString()`, ví dụ `"2026-12-11T02:05:00.000Z"`. Cùng một thời điểm với `Expiration Time` trong thông điệp và với `challenges.expires_at` (§3 bước 3.4).
- **Lỗi:** hợp đồng giữa web và máy chủ là **mã HTTP**.
  - `ClientError` chỉ có câu báo và mã HTTP, không có mã lỗi riêng (`validation.ts:5–12`). Body lỗi là `{error: "<câu>"}` (`index.ts:50–53`).
  - Web KHÔNG ĐƯỢC rẽ nhánh theo câu báo, chỉ theo mã HTTP.
  - Câu báo của máy chủ viết bằng **tiếng Anh**, như mọi câu máy chủ hiện có (ví dụ `passwords.ts:52`, `auth.ts:24`, `testWalletAuth.ts:46`). Câu mới trong tài liệu này cũng vậy.
  - Chữ hiện cho người dùng do giao diện chọn theo mã HTTP (như `App.tsx:123–125`, `UnlockWallet.tsx:45–46`), theo [05](05-app.md). Mọi câu tiếng Việt trong ngoặc kép ở tài liệu này là **nghĩa** của chữ giao diện, không phải câu của máy chủ. Chữ giao diện thật là tiếng Anh ([05](05-app.md) §6).

| Endpoint | Đổi | Request | Response 200 | Lỗi |
|---|---|---|---|---|
| `POST /auth/challenge` | **Đổi** (A2): luôn đăng ký; nhận `purpose: "register"`. Không có `purpose`: hành vi cũ, chỉ khi test (§7.4) | `{purpose: "register", username, address}` | `{message, expiresAt}` | 400 sai định dạng, hoặc `purpose` khác `"register"`; 404 không có `purpose` khi không chạy test; 409 "This username is already taken."; 429 |
| `POST /auth/register` | **Đổi** | `{username, address, salt, authKey, wallet: {cipher, iv, tag}, signature}`. **Bỏ** `password` | `{user}` + cookie phiên, với `user.keySeenByServer = false`. **Bỏ** `privateKey` | 400 sai định dạng, tab cũ (§2.4 bước 5), hoặc challenge hết hạn, đã dùng, khác tên ("Verification expired. Please try again."); 401 "Invalid signature"; 409 tên hoặc địa chỉ đã có; 429 |
| `POST /auth/salt` | **Thêm** | `{username}` | `{salt}` (thật hoặc giả, §2.3) | 400 tên sai dạng; 429 |
| `POST /auth/login` | **Đổi** | `{username, authKey}`. **Bỏ** `password` | `{user, wallet: {cipher, iv, tag}}` + cookie phiên. **Bỏ** `privateKey` | 400 sai định dạng hoặc tab cũ; 401 "Incorrect username or password."; 429 |
| `POST /auth/unlock` | **Đổi** | `{authKey}` + cookie phiên. **Bỏ** `password` | `{wallet: {cipher, iv, tag}}`. **Bỏ** `privateKey` | 401 không có phiên ("Sign in to continue"), không có hàng mật khẩu, hoặc `authKey` sai ("Incorrect username or password."); 400 `authKey` thiếu hoặc sai định dạng, hoặc tab cũ; 429 |
| `POST /auth/verify` | **Giữ** như hôm nay: chỉ có khi test (`testWalletAuth.ts:35–79`), thêm điều kiện `purpose` (§7.1 #3). Bật ngoài test là A3, **tầng 2**. **Ngày 13/12/2026: đã bật (A3)** | `{address, signature}` | `{user: {address, username, displayName, keySeenByServer, hasPassword}}` + cookie phiên `'wallet'` | 401 "Invalid signature"; 404 "This wallet has no DFund account."; 429 |
| `POST /auth/register-wallet` | **Thêm** ngày 12/12 (A6, §8.3). **Đổi** ngày 13/12: bắt buộc `username` | `{address, username, displayName, signature}`; `displayName` 2–60 ký tự; challenge `wallet-register` cấp cho đúng `username` này | `{user}` với `username` và `hasPassword: false` + cookie phiên `'wallet'` | 400 (sai dạng, hoặc challenge hết hạn, đã dùng, khác tên); 401 "Invalid signature"; 409 "This username is already taken." hoặc "This wallet already has a DFund account."; 429 |
| `POST /account/username` | **Thêm** ngày 13/12 (A6, §8.3) | `{username}` + cookie phiên | `{user}` với tên mới | 400 tên sai dạng; 401 không có phiên; 409 "This account already has a username." hoặc "This username is already taken."; 429 |
| `GET /auth/config` | **Thêm** (A7; `auth.ts:132`) | — | `{googleClientId}` | — |
| `POST /auth/google/nonce` | **Thêm** (A7; chỉ có khi đặt `GOOGLE_CLIENT_ID`; `auth.ts:134–145`) | — | `{nonce}`: 32 ký tự hex, sống 10 phút | 404 khi tắt Google; 429 |
| `POST /auth/google` | **Thêm** (A7; `auth.ts:268–289`) | `{idToken}` | `{user}` + cookie phiên `'google'` | 401 token sai hoặc nonce hết hạn ("Google sign-in expired. Please try again."); 404 "This Google account has no DFund account." (không tiêu nonce, để đăng ký tiếp); 429 |
| `POST /auth/google/link` | **Thêm** (A7; `auth.ts:292–322`) | `{idToken, authKey}` + cookie phiên | `{ok, email}` | 401; 409 "This Google account or this DFund account is already linked."; 429 |
| `POST /auth/register` | **Đổi thêm** (A7; `auth.ts:158–204`): nhận thêm `googleIdToken` tùy chọn để nối Google ngay lúc đăng ký; token được kiểm trước khi tiêu challenge (`:171–174`) | như trên + `googleIdToken?` | như trên | như trên; 409 "This Google account already has a DFund account." |
| `POST /auth/logout` | Giữ (`auth.ts:109–116`) | — | `{ok: true}` | — |
| `GET /me` | **Đổi nhỏ**: `user` thêm `keySeenByServer`; ngày 13/12 thêm `hasPassword` | — | `{user: {address, username, displayName, keySeenByServer, hasPassword}}` hoặc `{user: null}`. Không có hàng `password_accounts`: `keySeenByServer = false`, `hasPassword = false`; `username` lấy từ view `account_usernames` | — |
| `POST /wallet/local-gas` | Giữ, chỉ khi chạy cục bộ (`auth.ts:133–145`) | — | `{ok: true}` | 401 |

Ví dụ request đăng nhập (giá trị giả):

```json
{ "username": "demo_user", "authKey": "5c1e…(64 ký tự hex)…a0" }
```

Ví dụ response đăng nhập (giá trị giả):

```json
{
  "user": { "address": "0xAbC…(EIP-55)", "username": "demo_user", "displayName": "demo_user", "keySeenByServer": false },
  "wallet": { "cipher": "…132 ký tự hex…", "iv": "…24 ký tự hex…", "tag": "…32 ký tự hex…" }
}
```

Ví dụ response `POST /auth/challenge` (giá trị giả; dạng thông điệp đúng như `createSiweMessage` của viem 2.56.9 sinh ra):

```json
{
  "message": "127.0.0.1:5173 wants you to sign in with your Ethereum account:\n0xAbC…(EIP-55)\n\nCreate DFund account demo_user\n\nURI: http://127.0.0.1:5173\nVersion: 1\nChain ID: 31337\nNonce: 0123…(32 ký tự hex)\nIssued At: 2026-12-11T02:00:00.000Z\nExpiration Time: 2026-12-11T02:05:00.000Z",
  "expiresAt": "2026-12-11T02:05:00.000Z"
}
```

Sau A2, **không** endpoint nào nhận trường `password` hay `privateKey`, và **không** response nào có trường `privateKey`.

---

## 11. Tài khoản cũ (O5)

**ĐÃ CHỐT O5: làm mới hoàn toàn.** Sao lưu `.demo/`, chạy `pnpm demo:reset`, rồi `pnpm demo` ([07](07-plan.md) §2.3). `demo:reset` xóa ảnh chụp chuỗi, CSDL và `deployments/local.json` (`scripts/demo-reset.mjs:12–15`), nên sau đó không còn tài khoản nào đăng ký trước A2. Không chuyển dữ liệu tài khoản cũ.

**Tài khoản mẫu sau khi làm mới:**
- 100 tài khoản mẫu `demo26_001…demo26_100` do script seed tạo. Script tạo chìa và mật khẩu trên máy chạy script (`apps/backend/scripts/prepare-demo-seed.ts:30–39`) và ghi mật khẩu vào `.demo/seed/` (`:14–16`, `:52`, quyền `0o600`). Máy chủ mở chìa của chúng khi nhập dữ liệu mẫu (`apps/backend/src/demoSeed.ts:161`).
- `demo:reset` không xóa `.demo/seed/`. Muốn có lại dữ liệu mẫu sau reset thì chạy lại `prepare-demo-seed.ts`: script dùng lại manifest có sẵn (`:17–20`) và ghi `request.json` (`:79`); máy chủ nhập ở lần khởi động sau (`demoSeed.ts:48–49`).
- Hàng nhập từ dữ liệu mẫu ghi `key_seen_by_server = true`, `hash_version = 2` (§2.4 bước 3). Đăng ký A2 ghi `false`.
- Giao diện hiện nhãn R-66, "Máy chủ đã từng thấy chìa của tài khoản này", ở màn tài khoản và màn xuất chìa, khi `user.keySeenByServer = true` (§10). Nhãn kèm gợi ý: dùng thật thì tạo tài khoản mới.
- Phải nói thật: mật khẩu của tài khoản mẫu nằm trong `.demo/seed/` trên máy demo.

**Cho buổi demo:**
- Kịch bản chính dùng tài khoản tạo **sau** A2 (`demo_a`, `demo_b`, `demo_c`; [08](08-demo.md) §1), để nói đúng câu "máy chủ không thấy chìa của bạn".
- Tài khoản mẫu dùng cho quỹ CLB cũ (lớp 1 của chế độ phao, [README](README.md) §4) và cho người ủng hộ trong dữ liệu chuẩn bị sẵn.
- Khi trình bày, KHÔNG ĐƯỢC nói "máy chủ không giữ khóa nào". Câu đó sai: khóa in tiền thử vẫn ở máy chủ, và máy chủ đã mở chìa của tài khoản mẫu.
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
6. **Máy chậm.** scrypt bằng JavaScript (`@noble/hashes`) mất 472–598 ms khi chạy **trong Node** trên máy đo (§2.5). Trong trình duyệt: **chưa đo**. Điện thoại cũ có thể chậm hơn nhiều lần (**chưa đo**).
7. **Giới hạn tần suất nằm trong bộ nhớ và tính theo IP** (`validation.ts:53–69`). Khởi động lại máy chủ là đếm lại từ đầu.

   **Chia thùng đếm (đề xuất).** Mỗi thùng là một lần gọi `createRateLimiter(20, 60_000)` riêng, tức 20 lần mỗi 60 giây cho mỗi IP:

   | Thùng | Endpoint | Ghi chú |
   |---|---|---|
   | Thùng chung, có sẵn (`auth.ts:19`) | `/auth/register`, `/auth/login`, `/auth/unlock` | Các chỗ kiểm mật khẩu hoặc tạo tài khoản. Giữ như hôm nay |
   | Thùng riêng của `/auth/salt` | `/auth/salt` | Mới |
   | Thùng riêng của `/auth/challenge` | `/auth/challenge` có `purpose` | Mới. Không có `purpose` (chỉ khi test) thì giữ thùng 100 lần mỗi phút của `testWalletAuth.ts:16` |

   - Lý do tách: mỗi lần đăng nhập gọi `/auth/salt` rồi `/auth/login`; mỗi lần mở khóa gọi `/auth/salt` rồi `/auth/unlock`; mỗi lần đăng ký gọi `/auth/challenge` rồi `/auth/register`. Nếu dùng chung một thùng, mỗi IP chỉ còn 10 lần đăng nhập mỗi phút, bằng nửa hôm nay.
   - Tách thùng giữ đúng 20 lần đoán mật khẩu mỗi phút mỗi IP như hôm nay. `/auth/salt` không cho biết mật khẩu đúng hay sai, nên cho nó thùng riêng không làm việc đoán dễ hơn.
   - Kẻ dùng nhiều IP vẫn đoán được nhiều hơn 20 lần mỗi phút. Mỗi lần đoán online vẫn bắt kẻ đó tự chạy một lần scrypt.

   **Chế độ chia sẻ link: cả khán phòng có thể dùng chung một thùng.**
   - Chế độ chia sẻ bắt buộc chạy cục bộ (`index.ts:28–29`), nên `trustProxy` tắt (`index.ts:25`, `:40`). Máy chủ lấy IP từ kết nối TCP, không đọc header `X-Forwarded-For`.
   - Link đi qua cổng chuyển tiếp của VS Code (`scripts/demo.mjs:219–221`). Vì vậy mọi người mở link **có thể** hiện ra cùng một IP. IP cụ thể là gì: **chưa kiểm**.
   - Hệ quả: cả khán phòng dùng chung 20 lần đăng ký, đăng nhập, mở khóa trong mỗi 60 giây. Lần thứ 21 trong cùng cửa sổ nhận 429 "Too many attempts. Try again in a minute." (`auth.ts:24`). `/auth/salt` và `/auth/challenge` cũng vậy, mỗi thùng 20 lần.
   - Cho buổi demo: NÊN để người xem đăng ký và đăng nhập lần lượt, tổng không quá 20 lần mỗi phút.
   - KHÔNG NÊN bật `trustProxy` cho chế độ chia sẻ khi chưa kiểm cổng chuyển tiếp ghi `X-Forwarded-For` ra sao. Tin một header do người dùng tự gửi được thì kẻ dò đổi IP tùy ý.
8. **Máy chủ không kiểm được độ mạnh mật khẩu** (§3, cuối mục).

---

## 13. Tiêu chí xong

A2 chỉ tính là xong khi mọi dòng dưới đây có kết quả thật: output test, hoặc ghi chép kèm ảnh chụp cho bước kiểm tay. Thêm vào đó là tiêu chí chung ở [07](07-plan.md).

**Kiểm dương:**
- [ ] Đăng ký tài khoản mới: địa chỉ hiện ra; trong CSDL hàng mới có `hash_version = 2`, `key_seen_by_server = false`, và `password_hash ≠ authKey` đã gửi.
- [ ] Đăng xuất rồi đăng nhập lại: ra **đúng** địa chỉ cũ. Test `auth.test.ts:57` ("sign-in recovers the same wallet…") được viết lại theo luồng mới.
- [ ] Tải lại trang, ký một giao dịch: hộp mở khóa hỏi mật khẩu, ký được, đúng địa chỉ.
- [ ] Sau khi làm mới và nhập dữ liệu mẫu: một tài khoản mẫu (ví dụ `demo26_001`, mật khẩu lấy từ `.demo/seed/`) đăng nhập được, ra đúng địa chỉ trong manifest, và hiện nhãn R-66.
- [ ] Khởi động máy chủ hai lần liên tiếp: `password_hash` của tài khoản cũ chỉ đổi ở lần đầu; sau lần đầu, cột `hash_version` không còn mặc định.
- [ ] Vector cố định (§2.2): test máy chủ với `authKey` = 32 byte 0 ghi ra `password_hash` = `66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925`.
- [ ] Nhập dữ liệu mẫu **sau** khi đã chuyển dạng băm: tài khoản mẫu vẫn đăng nhập được ngay, không cần khởi động lại. `.demo/seed/status.json` không ở trạng thái `failed`.
- [ ] Phiên tạo **trước** khi cập nhật: sau cập nhật, tải lại trang thì `/me` trả đúng người dùng; mở khóa theo luồng mới và ký được.
- [ ] `auth.test.ts:144–145` qua mà không sửa. `pnpm test:local` (smoke) qua mà không sửa `smoke-v2.ts` (§7.4).
- [ ] (A4) Chìa xuất ra, nhập vào MetaMask, cho đúng địa chỉ DFund. Có ảnh chụp.
- [x] (A3, tầng 2) Test máy chủ: tài khoản viem (`privateKeyToAccount`) ký challenge `login`, `/auth/verify` mở phiên, `/me` trả đúng người dùng. Không cần MetaMask. **Xong** (PR #20; test máy chủ ở `apps/backend/src/auth.test.ts`; PR #32 báo `pnpm check` qua với backend 109 test)

**Kiểm âm:**
- [ ] Sai mật khẩu: 401, đúng câu "Incorrect username or password.". Tên không tồn tại: `/auth/salt` vẫn trả salt, gọi hai lần ra cùng giá trị, và đăng nhập trả 401 cùng câu.
- [ ] `/auth/salt` với `Bob`, `bob` và `" bob "` (tên chưa có) ra **cùng** một salt giả. Với một tên đã có, gõ hoa hay thường ra cùng salt thật.
- [ ] Hàng có `hash_version = 1` còn sót: đăng nhập bị từ chối, không so thô.
- [ ] `INSERT INTO password_accounts` không ghi `hash_version`: CSDL từ chối (`NOT NULL`).
- [ ] `POST /auth/unlock`: không có cookie thì 401; có cookie mà không có `authKey`, hoặc `authKey` sai định dạng, thì 400; `authKey` đúng định dạng nhưng sai thì 401. Không trường hợp nào trả hộp chìa.
- [ ] Body có khóa `password` gửi tới `/auth/register`, `/auth/login` hoặc `/auth/unlock`: 400 "The app has been updated. Reload the page.".
- [ ] `git grep -n "privateKey" apps/backend/src` không còn dòng nào trong `auth.ts` (chỉ còn file test và script). Không route nào dùng **giá trị** của `body.password`; chỉ kiểm có khóa đó hay không (§2.4 bước 5).
- [ ] Không có giá trị thử nào trong log (mật khẩu, `authKey`, chìa) sau khi chạy đăng ký, đăng nhập và mở khóa với log mức `info`.
  - `index.ts:38` đặt mức `warn` mỗi khi `DEMO_LOCAL = 1`. Demo, smoke và chia sẻ link đều chạy với `DEMO_LOCAL = 1` (`scripts/demo.mjs:201`).
  - Vì vậy muốn kiểm ở mức `info` thì PHẢI chạy ngoài chế độ cục bộ (cần `DATABASE_URL` và `FACTORY_ADDRESS`: `db.ts:21`, `index.ts:30–31`).
  - Cách NÊN dùng: một test tạo Fastify với `logger: {level: "info"}` ghi vào bộ đệm, rồi đăng ký route auth như `auth.test.ts:17–24`.
- [ ] Challenge `register` quá 5 phút: `/auth/register` trả 400 "Verification expired. Please try again.". Dùng lại cùng challenge lần hai: 400. Đăng ký với `username` khác tên trong challenge: 400.
- [ ] Đăng ký với `signature` ký bằng chìa **khác** `address`: 401, không có hàng nào được ghi.
- [ ] `/auth/challenge` không có `purpose`, khi không chạy test: 404. Có `purpose = "login"` khi chưa làm A3: 400.
- [ ] (A3, tầng 2) Challenge `login` quá 5 phút: 400. Dùng lại cùng chữ ký lần hai: 400. Chữ ký `register` gửi vào `/auth/verify`: 400, vì không có challenge `login`. Địa chỉ chưa có tài khoản: 404.

**Đo:**
- [ ] Thời gian mở khóa (scrypt + mở hộp) **trong trình duyệt** trên máy dùng để demo, ghi lại bằng mili giây. Đây là lần đo đầu tiên trong trình duyệt (§2.5). Mục tiêu dưới 2 giây.

---

## 14. Đăng nhập Google (A7, tầng 3): câu hỏi thiết kế, chưa chọn

**Cập nhật ngày 13/12/2026.** Các câu dưới đây đã có câu trả lời trong [ADR-013](adr/ADR-013-google-login.md) (#1–#6, #8–#9 PROPOSED; #7 OPEN QUESTION). Code A7 đã vào `demo` (PR #27), chỉ bật khi đặt `GOOGLE_CLIENT_ID`. Luật: [02](02-rules.md) R-83. API: §10. Chưa thử với tài khoản Google thật.

Chỉ làm giữa Mốc 4 và Mốc 5, khi tầng 1 và tầng 2 đã xong, và sau email ([07](07-plan.md) §4.3). Trước khi code PHẢI có hai thứ: một ADR ở trạng thái PROPOSED, và tài khoản dịch vụ (Google Cloud hoặc Privy) do người dùng tự tạo. Mục này **không chọn phương án**. Nó chỉ ghi các câu ADR phải trả lời.

Câu hỏi chính: **đăng nhập bằng Google thì chìa ví đến từ đâu, và ai mở được nó?** Ở A2, hộp chìa được khóa bằng khóa sinh từ mật khẩu (§2.1). Người đăng nhập bằng Google không có mật khẩu DFund, nên không có khóa đó.

1. Chìa do ai tạo và giữ: trình duyệt như A2, hay một nhà cung cấp ví (Privy, `main:docs/adr/` ADR-010, PROPOSED)?
2. Nếu vẫn dùng hộp chìa của A2: hộp khóa bằng gì khi không có mật khẩu? ADR-004#1 (DECIDED) cấm máy chủ giữ, tạo, lưu hay dựng lại chìa, nên máy chủ không được giữ thứ mở được hộp.
3. Người đã có tài khoản mật khẩu nối thêm Google thế nào; địa chỉ ví có đổi không?
4. Khóa và bí mật mới (client secret của Google, hoặc app id và secret của Privy) ghi ở đâu trong bảng khóa `main:docs/architecture/21` §5.
5. Mất quyền vào tài khoản Google thì người dùng lấy lại ví thế nào.
