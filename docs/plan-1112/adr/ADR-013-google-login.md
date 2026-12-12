# ADR-013: Đăng nhập Google (A7)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #1–#6, #8–#9: PROPOSED · #7: OPEN QUESTION |
| Ngày | 2026-12-12 · 2026-12-12 |
| Người quyết định | Chưa có. Cần hai thành viên (`main:docs/adr/README.md` §4) |
| Thay thế | — |
| Liên quan | [04](../04-wallet-auth.md) §2, §5, §12, §14; [02](../02-rules.md) R-60, R-61, R-68, R-L3, R-L6; [06](../06-gap.md) GAP-01, GAP-02, GAP-05, GAP-25; `main:docs/adr/ADR-004-wallet-model.md` #1 (DECIDED); `main:docs/adr/ADR-010-wallet-auth-gas.md` (PROPOSED); `main:docs/architecture/21-trust-and-boundaries.md` §5 |

## 1. Bối cảnh

Người dùng muốn bấm "Sign in with Google" thay cho gõ tên và mật khẩu. Câu hỏi chính ở [04](../04-wallet-auth.md) §14: **đăng nhập bằng Google thì chìa ví đến từ đâu, và ai mở được nó?**

Ràng buộc cứng:

1. **ADR-004#1 (DECIDED):** máy chủ DFund không bao giờ giữ, tạo, lưu hay dựng lại khóa riêng của người dùng. Vì vậy máy chủ KHÔNG ĐƯỢC giữ bất kỳ thứ gì mở được hộp chìa: không khóa phụ, không "pepper", không dịch vụ quản lý khóa.
2. **Hộp chìa nằm trên máy chủ** ([06](../06-gap.md) GAP-02). Ai lấy được CSDL thì có hộp, salt và SHA-256(`authKey`), rồi dò offline ([04](../04-wallet-auth.md) §12 mục 3). Thứ khóa hộp PHẢI đủ mạnh để dò offline không thắng.
3. **Không Privy, không dịch vụ trả phí mới** tới 15/12. ADR-010 (Privy) vẫn PROPOSED, chờ SP-01.
4. Phải làm xong trước khi đóng tính năng (Chủ nhật 13/12/2026, 18:00), nên phải dùng lại A2 gần như nguyên vẹn.

Dò offline tốn bao nhiêu (số đo ở [04](../04-wallet-auth.md) §12 mục 3: 246 ms mỗi lần scrypt trên một nhân CPU; kẻ có 100 nhân thử khoảng 400 lần mỗi giây, tức khoảng 3,5 × 10⁷ lần mỗi ngày; **ước lượng**, chưa đo trên GPU):

| Thứ khóa hộp | Số khả năng | Thời gian dò hết, 400 lần/giây |
|---|---|---|
| PIN 4 chữ số | 10⁴ | 25 giây |
| PIN 6 chữ số | 10⁶ | khoảng 42 phút |
| Mật khẩu nằm trong danh sách 1 triệu mật khẩu phổ biến | 10⁶ | khoảng 42 phút |
| 8 ký tự ngẫu nhiên từ 95 ký tự in được | 95⁸ ≈ 6,6 × 10¹⁵ | khoảng 5 × 10⁵ năm |
| 12 ký tự ngẫu nhiên từ 95 ký tự in được | 95¹² ≈ 5,4 × 10²³ | khoảng 4 × 10¹³ năm |

Kết luận của bảng: PIN ngắn bị dò ra trong vài phút. **PIN không được dùng để khóa hộp nằm trên máy chủ.**

## 2. Tiêu chí quyết định

Theo thứ tự ưu tiên:

1. **ADR-004#1:** máy chủ không có cách nào mở hộp chìa, kể cả khi người vận hành muốn.
2. **Chống dò offline:** thứ khóa hộp ít nhất mạnh bằng luật mật khẩu hôm nay (R-60: 8–128 ký tự ASCII in được).
3. **Không dịch vụ trả phí, không bí mật mới** ở máy chủ.
4. **Dùng lại A2:** cùng định dạng hộp, cùng `authKey`, cùng R-68 (mở hộp phải kèm `authKey`).
5. **Nói thật được:** không quảng cáo "đăng nhập Google là xong" nếu vẫn cần một mật khẩu.
6. **Khôi phục được:** mất Google vẫn còn đường vào ví.

## 3. Các phương án

| | Phương án | Tiêu chí 1 | Tiêu chí 2 | Tiêu chí 3 | Tiêu chí 4 | Kết luận |
|---|---|---|---|---|---|---|
| A | Ví nhúng Privy (ADR-010) | Đạt (tin Privy) | Đạt | **Trượt**: dịch vụ mới, cần SP-01 | Trượt: bỏ A2 | Loại tới 15/12 |
| B | Máy chủ giữ một khóa phụ (KMS, pepper) để khóa hộp | **Trượt**: máy chủ mở được | — | Trượt: bí mật mới | Vừa | Loại |
| C | Suy khóa hộp từ `sub` hay từ ID token của Google | **Trượt**: máy chủ thấy `sub` và token, nên dựng lại được; Google cũng vậy | Trượt | Đạt | Vừa | Loại |
| D | Khóa hộp bằng PIN ngắn (4–6 chữ số) | Đạt | **Trượt**: dò hết trong 25 giây tới 42 phút (§1) | Đạt | Đạt | Loại |
| **E** | **Google chỉ là danh tính; hộp khóa bằng mật khẩu ví theo đúng A2** | Đạt | Đạt (bằng R-60; NÊN ≥ 12 ký tự) | Đạt: client ID công khai, không secret | Đạt: dùng lại toàn bộ A2 | **Đề xuất** |
| F | Passkey với phần mở rộng WebAuthn PRF làm khóa hộp | Đạt | Đạt tốt nhất: khóa nằm trong thiết bị, không dò được | Đạt | Trượt: luồng mới, hỗ trợ trình duyệt không đều (**chưa kiểm** trên máy demo), mất thiết bị là mất khóa nếu không có bản thứ hai | Để sau (#7) |
| G | Cất chìa trong Google Drive của người dùng (thư mục `appDataFolder`) | Đạt với DFund; Google đọc được nếu không khóa, và nếu khóa thì lại cần mật khẩu (về E) | Như E | Trượt: phạm vi Drive, màn chấp thuận, xét duyệt của Google | Trượt | Loại |
| H | Chỉ MetaMask (A6) | Đạt | Đạt | Đạt | Đạt | Không trả lời câu hỏi Google; làm song song |

**E chi tiết.**
- Mô tả: Google chứng minh "người này là chủ tài khoản Google X" để mở phiên. Chìa vẫn tạo, khóa, mở trong trình duyệt như A2. Thứ khóa hộp là **mật khẩu ví** do người dùng đặt, chạy qua scrypt như [04](../04-wallet-auth.md) §2.1.
- Ưu: không đổi gì ở hộp chìa, `authKey`, `/auth/unlock`, R-68. Máy chủ chỉ thêm một bảng nối `sub` của Google với địa chỉ.
- Nhược: người dùng vẫn phải nhớ một mật khẩu (mật khẩu ví). Google chỉ thay bước gõ tên.
- Chi phí: khoảng 6–8 giờ (xác minh token, 3 endpoint, nút Google, test).
- Kiểu thất bại: Google bị chiếm hoặc người khác dùng máy đã đăng nhập Google → kẻ đó mở được phiên DFund, như trộm cookie ([04](../04-wallet-auth.md) §12 mục 5), nhưng không lấy được hộp vì không có `authKey`, nên không ký được giao dịch.

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Google chỉ dùng để **mở phiên**. ID token, `sub`, email KHÔNG ĐƯỢC dùng làm vật liệu khóa hay mở hộp chìa | PROPOSED | Thấp |
| 2 | Hộp chìa của tài khoản tạo bằng Google khóa bằng **mật khẩu ví**, đúng định dạng A2 ([04](../04-wallet-auth.md) §2–§3). Mật khẩu ví PHẢI qua luật R-60 (8–128 ký tự ASCII in được, giao diện kiểm). Giao diện NÊN khuyên ≥ 12 ký tự. KHÔNG ĐƯỢC dùng PIN | PROPOSED | Thấp |
| 3 | Máy chủ PHẢI xác minh ID token trước khi tin bất kỳ trường nào: chữ ký RS256 với khóa công khai lấy từ `https://www.googleapis.com/oauth2/v3/certs` (chọn theo `kid`); `iss` ∈ {`accounts.google.com`, `https://accounts.google.com`}; `aud` = `GOOGLE_CLIENT_ID`; `exp` > bây giờ; `email_verified` = `true`. Sai bất kỳ điều nào: 401. Danh tính là `sub`, không phải email | PROPOSED | Thấp |
| 4 | Bảng mới `google_identities(sub text PRIMARY KEY, address text UNIQUE NOT NULL REFERENCES users(address), email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`, loại APP. Một tài khoản Google nối đúng một tài khoản DFund, và ngược lại. Nối thêm Google vào tài khoản mật khẩu có sẵn PHẢI kèm `authKey` đúng (như R-68), và **không đổi địa chỉ ví** | PROPOSED | Vừa (bảng mới) |
| 5 | Cấu hình: chỉ một biến **công khai** `GOOGLE_CLIENT_ID` ở máy chủ, không có client secret (luồng ID token của Google Identity Services, không đổi mã lấy token). Không đặt biến này thì mọi route Google trả 404 và giao diện ẩn nút Google | PROPOSED | Thấp |
| 6 | Khôi phục: tài khoản tạo bằng Google cũng có tên đăng nhập, nên mất Google thì đăng nhập bằng tên + mật khẩu ví. Mất mật khẩu ví thì mất ví nếu chưa xuất chìa, như [04](../04-wallet-auth.md) §12 mục 4 | PROPOSED | Thấp |
| 7 | Có thay mật khẩu ví bằng passkey (WebAuthn PRF) sau 15/12 không | OPEN QUESTION | — |
| 8 | **Tách trang.** Script Google (`https://accounts.google.com/gsi/client`) chỉ được nạp trong một lần tải trang riêng cho bước Google (`/?google=signin`, `/account?google=link`), trong hộp thoại chỉ có nút Google. Sau khi Google trả token, trang PHẢI tải lại toàn bộ (không chuyển route phía client) trước khi người dùng gõ mật khẩu ví hay mở chìa. Token đi qua lần tải lại trong `sessionStorage` (`dfund.google`). Trang nào đã dùng mật khẩu ví hoặc mở chìa thì KHÔNG ĐƯỢC nạp script Google; trang nào đã nạp script Google thì KHÔNG ĐƯỢC dùng mật khẩu ví hay mở chìa (`apps/web/src/pageIsolation.ts`) | PROPOSED | Thấp |
| 9 | **Chống phát lại ID token.** **T** xin `POST /auth/google/nonce` trước mỗi lần hiện nút Google và đưa `nonce` cho Google; Google ghi nó vào claim `nonce` của ID token. **M** lưu nonce là một challenge mục đích `google` (sống 10 phút) và chỉ nhận token mang nonce **M** đã cấp, chưa tiêu, chưa hết hạn; thiếu hay sai: 401. Nonce bị tiêu đúng một lần khi token **làm được việc** (mở phiên, đăng ký, nối); 404 "chưa có tài khoản" không tiêu, để cùng token dùng tiếp cho đăng ký | PROPOSED | Thấp |

### 4.1 Luồng (trả lời câu 1–3 của [04](../04-wallet-auth.md) §14)

Ký hiệu: **T** = trình duyệt, **M** = máy chủ, **G** = Google.

**Câu 1: chìa do ai tạo và giữ?** Trình duyệt, đúng như A2. Không nhà cung cấp ví nào.

**Câu 2: hộp khóa bằng gì?** Mật khẩu ví (#2). Máy chủ chỉ có hộp, salt và SHA-256(`authKey`), như A2.

**Đăng ký bằng Google:**
1. **T** bấm "Continue with Google" của DFund: tải trang mới `/?google=signin` (#8). Trang này xin nonce (#9), nạp script Google, hiện nút Google. **G** trả `credential` (ID token, sống khoảng 1 giờ, mang `nonce`).
2. **T → M** `POST /auth/google` với `{idToken}`. **M** xác minh (#3, #9). Chưa nối tài khoản nào: 404 "This Google account has no DFund account." (nonce chưa bị tiêu).
3. **T** cất token vào `sessionStorage`, tải trang mới `/?google=signup` (không có script Google), hiện form "Create account" với tên đăng nhập và mật khẩu ví.
4. **T** chạy đúng §3 của [04](../04-wallet-auth.md) (challenge `register`, ký, scrypt, khóa hộp, tự kiểm), rồi gửi `POST /auth/register` với các trường cũ **cộng** `googleIdToken`.
5. **M** xác minh token (#3, #9) **trước** khi tiêu challenge, rồi trong **cùng** transaction với `INSERT users` và `INSERT password_accounts`: tiêu nonce và `INSERT google_identities`. `sub` đã nối tài khoản khác: 409.

**Đăng nhập bằng Google:**
1. Như bước 1 của đăng ký. **T → M** `POST /auth/google` với `{idToken}`. **M** xác minh, tìm `sub`, tiêu nonce, mở phiên `auth_provider = 'google'`, trả `{user}`. **Không** trả hộp chìa.
2. **T** tải lại trang `/` (#8): trang mới không có script Google mở phiên từ cookie. Lần đầu cần ký, **T** hỏi mật khẩu ví và chạy đúng §5 của [04](../04-wallet-auth.md) (`/auth/salt`, `/auth/unlock` với `authKey`). R-68 giữ nguyên.

**Câu 3: tài khoản mật khẩu có sẵn nối Google:**
1. Đang đăng nhập, ở màn Tài khoản (SC-10), bấm "Link Google account": tải trang mới `/account?google=link` (#8), xin nonce (#9), **G** trả ID token. **T** cất token, tải trang mới `/account?google=finish`.
2. Trang mới (không có script Google) hỏi lại mật khẩu, tính `authKey` như §5.
3. **T → M** `POST /auth/google/link` với `{idToken, authKey}` kèm cookie phiên. **M** xác minh token và `authKey`, rồi trong một transaction tiêu nonce và ghi `google_identities`. Trùng `sub` hay trùng địa chỉ (kể cả hai yêu cầu chạy đua): ràng buộc UNIQUE quyết định, trả 409, không bao giờ 500. Địa chỉ ví không đổi.

**Câu 4: khóa và bí mật mới.** `GOOGLE_CLIENT_ID` là định danh **công khai** (Google cho phép nhúng trong trang). Không có client secret. Dòng cần thêm vào `main:docs/architecture/21` §5:

| Khóa | Loại | Ai giữ | Làm được gì một mình |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` | Cấu hình công khai, không phải bí mật | Người triển khai, đặt trong biến môi trường máy chủ | Không gì. Chỉ cho Google biết token cấp cho ứng dụng nào |

Dịch vụ ngoài mới: Google Identity Services (miễn phí). Máy chủ gọi ra ngoài một địa chỉ: tải JWKS của Google, giữ trong bộ nhớ theo `Cache-Control: max-age` (mặc định 1 giờ nếu thiếu). Gặp `kid` lạ thì tải lại **tối đa một lần mỗi 5 phút**, để token rác không bắt **M** gọi Google liên tục.

**Câu 5: mất Google thì sao.** Xem #6. Ghế trong quỹ có ít nhất 3 thành viên lấy lại được bằng đề xuất thay ví (R-13).

## 5. Hệ quả

- **Dễ hơn:** người dùng không phải nhớ tên đăng nhập; demo có nút Google.
- **Khó hơn:** người dùng vẫn phải nhớ mật khẩu ví. Giao diện PHẢI nói rõ: "Google lets you sign in. Your wallet password unlocks your wallet. DFund cannot reset it."
- **Rủi ro mới:**
  - Ai chiếm được tài khoản Google thì mở được phiên DFund (đọc, sửa dữ liệu APP như trộm cookie), nhưng không lấy được hộp, không ký được. Cùng mức với [04](../04-wallet-auth.md) §12 mục 5.
  - Google ngừng dịch vụ hoặc người vận hành xóa client ID: vẫn đăng nhập bằng tên + mật khẩu ví.
  - R-L3 không đổi: máy chủ gửi mã trang, nên máy chủ xấu vẫn lấy được mật khẩu ví khi người dùng gõ.
  - **Script Google chạy chung trang với ví.** Script của Google chạy với toàn quyền của trang DFund. Nếu nó còn nằm trong trang lúc người dùng gõ mật khẩu ví hay lúc chìa được mở, thì một script Google bị chiếm (hay một bản giả qua CDN) đọc được mật khẩu và chìa. Giảm thiểu: #8 (script chỉ ở trong lần tải trang của bước Google; mật khẩu chỉ gõ sau một lần tải lại; `pageIsolation.ts` từ chối cả hai chiều). Còn lại: trong trang bước Google, script vẫn gọi được API bằng cookie phiên (như bất kỳ mã nào trong trang), nhưng không có mật khẩu, không có chìa.
  - **ID token bị lộ** (log, extension, proxy) thì không dùng lại được: #9.
  - Mã TH- trên `main` chưa có dòng cho nhà cung cấp danh tính ngoài Privy: người giữ thiết kế PHẢI thêm khi đưa ADR này lên `main`.
- **Bất biến:** không đổi INV-31 (chữ ký ví vẫn dùng cho đăng ký). Không đường nào của máy chủ chuyển tiền, bỏ phiếu hay đổi luật (T-1: không).

## 6. Kiểm chứng

- Test máy chủ, xác minh được giả lập bằng một cặp khóa RSA sinh trong test: token đúng → phiên; sai chữ ký, sai `aud`, sai `iss`, hết hạn, `email_verified = false`, `kid` lạ → 401; `sub` chưa nối → 404; nối trùng → 409; không có `GOOGLE_CLIENT_ID` → mọi route Google 404.
- Test máy chủ: phiên `google` không bao giờ trả hộp chìa nếu không có `authKey` (R-68).
- Test máy chủ: log mức `info` không chứa ID token.
- Test máy chủ (#9): token không có `nonce`, hay mang nonce **M** chưa cấp → 401; token đã mở phiên hay đã nối thì gửi lại → 401; 404 không tiêu nonce; `kid` lạ không tải lại khóa trong 5 phút, khóa xoay được nhận sau 5 phút; 4 yêu cầu nối cùng một `sub` chạy song song → đúng một 200, ba 409.
- Test web (#8): `pageIsolation` từ chối nạp Google sau khi dùng chìa và ngược lại. Test e2e: trang đăng nhập, trang đăng ký sau Google, trang nhập mật khẩu khi nối và trang sau khi đăng nhập bằng Google đều không có thẻ script Google; trang bước Google truyền nonce cho Google.
- Kiểm tay với client ID thật trên `http://127.0.0.1:5173` và địa chỉ công khai của luồng 2.

## 7. Phương án cho tương lai

- Có passkey PRF chạy được trên máy demo và điện thoại phổ biến → xem lại #2 (phương án F).
- ADR-010 (Privy) được chốt sau SP-01 → ADR này bị thay thế.
- Có yêu cầu đăng nhập không mật khẩu thật sự → chỉ làm được với F hoặc A, không với E.

## 8. Nhật ký thay đổi

| Ngày | Ai | Thay đổi |
|---|---|---|
| 2026-12-12 | Luồng S2 (bản nháp) | Tạo ADR, #1–#6 PROPOSED, #7 OPEN QUESTION |
| 2026-12-12 | Luồng S2, theo review độc lập | Thêm #8 (tách trang script Google khỏi mật khẩu và chìa) và #9 (nonce chống phát lại), PROPOSED; ghi rủi ro, giới hạn tải lại khóa Google, 409 khi nối chạy đua |
