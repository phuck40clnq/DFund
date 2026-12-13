# ADR-014: Đưa DFund lên mạng thử công khai (Base Sepolia)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #1–#13: **DECIDED** (2026-12-13). Hai thành viên đã duyệt |
| Ngày | 2026-12-12 |
| Người quyết định | Hai thành viên nhóm, duyệt ngày 2026-12-13 |
| Thay thế | — |
| Liên quan | [README](../README.md) D2, §6 (B1); [06](../06-gap.md) GAP-03, GAP-04, GAP-07, GAP-19, GAP-20; [02](../02-rules.md) R-74, R-L7; `main:docs/adr/ADR-004-wallet-model.md` #1; `main:docs/adr/ADR-005-testnet-first.md`; `main:docs/adr/ADR-010-wallet-auth-gas.md` #4, #7; `main:docs/architecture/21-trust-and-boundaries.md` §5 (K-01, K-06, K-09, K-10, K-11); [`infra/README.md`](../../../infra/README.md) |

## 1. Bối cảnh

- D2 để "chạy cả app trên Base Sepolia" sau 15/12. ADR này đưa một bản công khai lên **trước** 15/12, nên phạm vi D2 ở [README](../README.md) cần người điều phối sửa; ADR này **không** sửa D2. Người dùng muốn có thêm một **link công khai** để giáo viên tự mở và thử, bên cạnh video demo quay trên chuỗi cục bộ. Buổi demo chính vẫn chạy local (D2, [08](../08-demo.md) §1).
- B1 ([PR #21](https://github.com/phuck40clnq/DFund/pull/21)) đã có script đưa tUSD thử, `TreasuryFactory`, `SharedFundFactory` và một quỹ mẫu lên Base Sepolia.
- Cần chọn chỗ chạy: giao diện (trang tĩnh), máy chủ (API + indexer, phải chạy liên tục), CSDL PostgreSQL. Ràng buộc: **miễn phí**, không giữ tiền thật, người dùng tự tạo tài khoản, session AI không giữ bí mật nào.
- Ở local, máy chủ nạp ETH cho ví người dùng bằng `anvil_setBalance` (GAP-07). Trên Base Sepolia không có lệnh đó: người mới không có ETH thử để trả gas thì không làm được gì.
- Viết ADR vì thay đổi này thêm dịch vụ ngoài, khóa và bí mật (tiêu chí T-3 ở `main:docs/adr/README.md` §6).

## 2. Tiêu chí quyết định

Theo thứ tự ưu tiên:
1. Máy chủ **không** có quyền gì với tiền của quỹ (R-74, `main` ADR-004#1). Không khóa nào trên máy chủ ký được thay thành viên.
2. Miễn phí, không cần thẻ thanh toán nếu được.
3. Người mới mở link là dùng được: không phải tự đi xin ETH thử.
4. Ít sửa code của luồng khác (lane 1 giữ auth, lane 3 giữ `apps/backend/src/index.ts`, `chain.ts` của web).
5. Mở trang nhanh, trông chỉn chu.

## 3. Các phương án

Giới hạn gói miễn phí kiểm trên trang của nhà cung cấp ngày 12/12/2026.

### 3.1 Chỗ chạy giao diện và máy chủ

| Phương án | Mô tả | Ưu | Nhược | Kiểu thất bại |
|---|---|---|---|---|
| **A (chọn)** | Giao diện: **Cloudflare Pages**. Một Pages Function chuyển mọi lời gọi API sang máy chủ. Máy chủ: **Render** gói free. CSDL: **Supabase** gói free | Trang tĩnh mở ngay, kể cả khi máy chủ đang ngủ. Tài nguyên tĩnh miễn phí, không giới hạn. Cookie phiên vẫn cùng nguồn nên **không sửa** code CORS và cookie của máy chủ. CSDL không hết hạn sau 30 ngày | Ba tài khoản thay vì một. Mỗi lời gọi API đi thêm một chặng qua Cloudflare | Máy chủ ngủ: lời gọi API đầu tiên chờ khoảng 1 phút |
| B | Một dịch vụ Render phục vụ cả giao diện lẫn API (`render.yaml` cũ, `SERVE_WEB=1`) | Một tài khoản, đã có sẵn cấu hình | Khi máy chủ ngủ, **cả trang** chờ khoảng 1 phút mới hiện. Postgres free của Render hết hạn sau 30 ngày | Trang trắng 1 phút khi giáo viên mở link |
| C | Như A, nhưng máy chủ trên Koyeb | Theo Koyeb, thức dậy trong vài giây | Free instance ngủ sau 1 giờ không có lượt truy cập, không tắt được. Trang ngoài (chưa kiểm ở nguồn chính thức) nói từ 2/2026 phải có thẻ | Có thể không đăng ký được nếu không có thẻ |

Giới hạn đã kiểm:

| Dịch vụ | Giới hạn gói free | Nguồn |
|---|---|---|
| Render web service | Ngủ sau **15 phút** không có lượt truy cập; thức dậy mất **khoảng 1 phút**; **750 giờ** chạy mỗi tháng cho cả workspace; 0,1 CPU, 512 MB RAM. Postgres free hết hạn sau 30 ngày | render.com/docs/free |
| Supabase | **500 MB** mỗi dự án, 2 dự án; **tạm dừng sau 7 ngày** không hoạt động; 5 GB băng thông ra. Máy chủ chỉ có IPv4 phải dùng **session pooler** (cổng 5432) | supabase.com/pricing; supabase.com/docs/guides/database/connecting-to-postgres |
| Cloudflare Pages | Tài nguyên tĩnh **miễn phí, không giới hạn**. Lời gọi Pages Function tính chung hạn mức Workers free: **100.000 lượt/ngày** | developers.cloudflare.com/pages/functions/pricing |
| Koyeb | 1 free instance, 512 MB, 0,1 vCPU; ngủ sau 1 giờ | koyeb.com/docs (scale-to-zero) |

### 3.2 Cấp gas cho người mới

| Phương án | Ưu | Nhược |
|---|---|---|
| **A (chọn)** Máy chủ nhỏ giọt ETH thử từ **một ví faucet riêng** (K-11), mỗi tài khoản **một lần**, có trần mỗi ngày | Không dịch vụ mới; đúng K-11 và ADR-010#7 (faucet ETH là phương án dự phòng testnet) | Thêm một khóa nóng trên máy chủ, chỉ giữ ETH và tUSD thử |
| A' Như A nhưng chỉ cho người đã là thành viên quỹ | Ít người nhận hơn | **Không chọn:** người mới cần gas để tạo quỹ đầu tiên (`createFund`), lúc đó chưa là thành viên quỹ nào |
| B Trả gas hộ qua nhà cung cấp (paymaster, ADR-010#4) | Người dùng không cần ETH | Cần dịch vụ, khóa mới và code ví mới; quá lớn trước 15/12 |
| C Người dùng tự xin ETH ở faucet | Không khóa nào trên máy chủ | Giáo viên phải đăng nhập Coinbase để xin ETH: hầu như sẽ bỏ cuộc |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Bản công khai chạy trên **Base Sepolia (84532)**, dùng đúng bộ contract do B1 triển khai (`deployments/base-sepolia.json`). Không triển khai lên mainnet | DECIDED | Thấp |
| 2 | Giao diện trên **Cloudflare Pages**; Pages Function `infra/cloudflare/functions/[[path]].ts` chuyển mọi lời gọi không phải trang HTML sang máy chủ, giữ cookie cùng nguồn | DECIDED | Thấp |
| 3 | Máy chủ (API + indexer trong cùng tiến trình) trên **Render free** theo `render.yaml`; CSDL trên **Supabase free** qua session pooler | DECIDED | Vừa (chuyển dữ liệu nếu đổi CSDL) |
| 4 | Máy chủ giữ **đúng một khóa**: `FAUCET_PRIVATE_KEY` (K-11). Khóa này phát tUSD thử (là `issuer` của tUSD) và nhỏ giọt ETH thử. Ví faucet **khác** ví triển khai; ví triển khai (K-01) không bao giờ có trên máy chủ | DECIDED | Cao nếu lộ: `issuer` của tUSD không đổi được, phải triển khai lại cả bộ |
| 5 | Nhỏ giọt ETH: mặc định **0,001 ETH**, **một lần** cho mỗi tài khoản, chỉ khi số dư dưới 0,0002 ETH; tối đa **50 tài khoản mỗi 24 giờ** cho cả máy chủ; tối đa **3 tài khoản mỗi 24 giờ** và **20 lần thử mỗi giờ** cho mỗi mạng (một địa chỉ IPv4, hoặc một khối IPv6 /64); không gửi nếu ví faucet còn dưới mức nhỏ giọt + 0,001 ETH. Chỉ chạy khi chuỗi là 84532. **Không** giới hạn cho thành viên quỹ (phương án A' ở §3.2). CSDL chỉ lưu HMAC-SHA256 của mạng (khóa `PROXY_SECRET`), không lưu IP | DECIDED | Thấp |
| 6 | **Tắt relayer** gửi hộ phiếu (`/relay/vote`, khóa nóng, GAP-03): **không đặt** `RELAYER_PRIVATE_KEY`. `/config` trả `relayer: false`; người dùng tự bỏ phiếu bằng ví mình với gas nhỏ giọt | DECIDED | Thấp |
| 7 | Tắt trên bản công khai: chế độ phao (`FALLBACK_MODE`), chế độ demo cục bộ (`DEMO_LOCAL`), chế độ chia sẻ và `/rpc` (`DEMO_SHARE`, GAP-19). Trình duyệt đọc chuỗi và gửi giao dịch **thẳng** tới RPC công khai `https://sepolia.base.org` | DECIDED | Thấp |
| 8 | Ví triển khai dùng khóa trong file `.env.deployer` (quyền 600, Git bỏ qua) trên máy người triển khai, như code `demo` hôm nay. **Lệch** `main` K-01 (keystore Foundry mã hóa); chấp nhận vì chỉ testnet | DECIDED | Thấp |
| 10 | Máy chủ công khai (`NODE_ENV=production`, không `SERVE_WEB`, không `DEMO_LOCAL`) **chỉ nhận lời gọi từ Pages Function**. Function gửi kèm header `x-dfund-proxy` bằng bí mật `PROXY_SECRET` (32–128 ký tự, đặt ở cả Cloudflare và Render) và header `x-dfund-client-ip` bằng `CF-Connecting-IP`. Máy chủ so bí mật (so độ dài cố định), sai hoặc thiếu thì trả **403**, trừ `/health` (Render kiểm tra sức khỏe gọi thẳng). IP người dùng lấy **chỉ** từ `x-dfund-client-ip` sau khi bí mật khớp; `X-Forwarded-For` người gọi gửi bị ghi đè. Thiếu `PROXY_SECRET` thì máy chủ không khởi động | DECIDED | Thấp |
| 11 | Cookie phiên luôn `SameSite=Lax` (`Secure` khi production): mọi cách triển khai đều cùng nguồn (`SERVE_WEB` hoặc proxy Pages). Khi production, lời gọi đổi dữ liệu (POST/PUT/PATCH/DELETE) **không có** header `Origin` bị từ chối 403 | DECIDED | Thấp |
| 12 | Giao diện chỉ xin nhỏ giọt khi số dư ETH **dưới 2 lần** phí ước tính của giao dịch sắp ký (`estimateContractGas` × `maxFeePerGas`), và hiện trạng thái "Getting test ETH…" trong lúc chờ (tối đa 60 giây). Không đọc được số dư thì bỏ qua; không ước tính được phí thì chỉ xin khi số dư bằng 0 | DECIDED | Thấp |
| 13 | Bảng `test_gas_drips` khai báo trong `apps/backend/src/db.ts` cùng các bảng APP khác | DECIDED | Thấp |
| 9 | Kết nối Supabase dùng `sslmode=require` kiểu libpq (`uselibpqcompat=true`): **mã hóa nhưng không kiểm chứng chỉ máy chủ**. Muốn chặt hơn: tải chứng chỉ gốc Supabase, đặt `sslmode=verify-full&sslrootcert=…` | DECIDED | Thấp |

### 4.1 Mọi khóa và bí mật

| Mã `main` | Bí mật | Nằm ở | Cho phép làm gì | Nếu bị lộ (tệ nhất) |
|---|---|---|---|---|
| K-11 | `FAUCET_PRIVATE_KEY` | Biến bí mật trên Render | Gửi ETH thử; phát tUSD thử (`credit`, tối đa 1.000 tUSD mỗi mã thanh toán) | Kẻ lấy được rút hết ETH thử trong ví faucet và phát tUSD không giới hạn. tUSD không có giá trị. **Không** lấy được tiền trong quỹ: két không có hàm nào cho ví này, và ví này không là thành viên quỹ nào (script B1 từ chối). Khắc phục: triển khai lại cả bộ với ví faucet mới, vì `issuer` của tUSD bất biến |
| — | `PROXY_SECRET` | Bí mật trên Render và bí mật của dự án Cloudflare Pages | Gọi API như thể đi qua trang, tự đặt IP người dùng; là khóa HMAC của mạng trong `test_gas_drips` | Lách giới hạn theo mạng (#5): còn trần 50 tài khoản/ngày, tức tối đa 0,05 ETH thử mỗi ngày. Khắc phục: đặt giá trị mới ở cả hai nơi |
| K-06 | `DATABASE_URL` (mật khẩu Supabase) | Biến bí mật trên Render | Đọc, ghi dữ liệu APP và bảng `chain_*` | Sửa tên, bản nháp, thông báo, lịch sử hiển thị. Đọc được **hộp chìa đã khóa** (A2) và băm mật khẩu: kẻ xấu đoán mật khẩu yếu ngoại tuyến để mở ví thử của người dùng. **Không** chạm được két. Chỉ testnet |
| K-01 | `DEPLOYER_PRIVATE_KEY` | `.env.deployer` trên máy người triển khai. **Không** lên máy chủ | Triển khai contract | Triển khai xưởng giả. Không có quyền admin với quỹ có sẵn |
| — | `ETHERSCAN_API_KEY` | `.env.deployer` trên máy người triển khai | Verify mã trên Basescan | Hết hạn mức gọi API |
| K-09 | Tài khoản Cloudflare | Người dùng, bật 2FA | Phát hành giao diện | **Cao nhất trên thực tế:** sửa trang để lấy mật khẩu và chìa khi người dùng mở khóa ví (R-L3) |
| K-09 | Tài khoản Render | Người dùng, bật 2FA | Đổi code và biến môi trường máy chủ, đọc `FAUCET_PRIVATE_KEY`, `DATABASE_URL` | Như K-11 và K-06 cộng lại |
| K-06 | Tài khoản Supabase | Người dùng, bật 2FA | Quản trị CSDL | Như K-06 |
| K-10 | GitHub | Hai thành viên | Đổi code; Render tự triển khai từ nhánh | Chèn mã độc vào máy chủ hoặc giao diện |

Không phải bí mật: `WEB_ORIGIN`, `FACTORY_ADDRESS`, `SHARED_FACTORY_ADDRESS`, `RPC_URL`, `BACKEND_ORIGIN` (Cloudflare), `FAUCET_DRIP_WEI`, `FAUCET_DAILY_CAP`.

**Không tồn tại** trên bản công khai: khóa relayer (#6), khóa ký thay thành viên, khóa admin contract.

## 5. Hệ quả

- **Dễ hơn:** giáo viên mở một link, đăng ký, nhận ETH thử và tUSD thử, tạo quỹ, bỏ phiếu, xem giao dịch trên Basescan.
- **Khó hơn:** ba tài khoản dịch vụ để giữ; tUSD gắn với ví faucet cố định.
- **Rủi ro mới, nói thật:**
  1. Máy chủ ngủ sau 15 phút: lời gọi API đầu tiên chờ khoảng 1 phút. Indexer dừng khi máy chủ ngủ và đọc bù từ khối đã lưu khi thức dậy. Trước khi trình bày: mở `/health` trước 2 phút.
  2. **Hút cạn bằng nhiều tài khoản (sybil).** Đăng ký không cần xác minh, nên một script tạo nhiều tài khoản (luồng A6) rồi xin nhỏ giọt cho từng tài khoản. Chặn bằng: một lần mỗi tài khoản; 3 tài khoản mỗi mạng mỗi 24 giờ; 50 tài khoản mỗi 24 giờ cho cả máy chủ (#5). Muốn hút hết 50 suất/ngày, kẻ xấu cần ít nhất 17 mạng khác nhau; thiệt hại tối đa vẫn là 0,05 ETH thử mỗi ngày, và giáo viên đến sau trong ngày đó không nhận được ETH (vẫn tự xin ở faucet được). Không chặn hẳn được nếu không xác minh danh tính.
  3. **Gọi thẳng Render, bỏ qua Cloudflare.** Địa chỉ `*.onrender.com` ai cũng gọi được. Trước #10, người gọi tự đặt `X-Forwarded-For` để mỗi lần mang một IP giả, nên giới hạn theo IP vô dụng. Sau #10: gọi thẳng nhận 403 (trừ `/health`), và IP chỉ lấy từ header do Function đặt. Còn lại: ai có `PROXY_SECRET` vẫn lách được (xem §4.1).
  4. Cloudflare thấy toàn bộ lời gọi API, gồm cookie phiên (đó là hàm của chính DFund chạy trên Cloudflare).
  5. RPC công khai `sepolia.base.org` có giới hạn tần suất. Indexer gọi mỗi 30 giây cho mỗi quỹ. Nếu bị chặn: đặt `RPC_URL` tới một RPC miễn phí có khóa (K-05), cần ADR bổ sung.
- **Một khóa, hai việc (#4), đánh đổi:** ví faucet vừa là `issuer` của tUSD vừa gửi ETH nhỏ giọt. Lợi: chỉ một khóa nóng, một số dư để theo dõi, một chỗ để xoay khóa. Hại: lộ khóa này thì mất cả hai việc cùng lúc, và vì `issuer` bất biến nên phải triển khai lại cả bộ contract, không chỉ đổi khóa. Hai việc dùng chung nonce, nên máy chủ ký lần lượt từng giao dịch (`faucetTurn`): khi nhiều người cùng xin, người sau chờ người trước. Tách hai khóa giảm thiệt hại khi lộ nhưng thêm một bí mật và một ví phải nạp ETH; chưa đáng trước 15/12.
- **Không đổi:** R-74 vẫn giữ. Máy chủ không gửi giao dịch nào tới két `SharedFund`. Nhỏ giọt chỉ gửi ETH tới **ví của chính người đang đăng nhập**. Test `serverAuthority.test.ts` vẫn chỉ cho `testFunding.ts` ký.

## 6. Kiểm chứng

| Bằng chứng | Ngưỡng |
|---|---|
| Test nhỏ giọt trong `apps/backend/src/testGas.test.ts` | Ca lỗi trước: lần hai cùng tài khoản không gửi; quá trần ngày trả 429; tài khoản thứ 4 cùng mạng trả 429; chuỗi khác 84532 trả 403; ví faucet cạn trả 503; gửi lỗi thì trả lại suất; IPv6 cùng /64 là một mạng |
| Test Pages Function | Trang HTML phục vụ từ Pages; lời gọi API sang máy chủ kèm bí mật; header IP và bí mật người gọi gửi bị thay; thiếu bí mật thì 503 |
| `apps/backend/src/publicMode.test.ts` (chạy với `NODE_ENV=production`) | Thiếu hoặc sai bí mật trả 403, `/health` vẫn 200; `request.ip` là IP do proxy gửi, không phải `X-Forwarded-For`; POST không có `Origin` trả 403; cookie `Secure`, `HttpOnly`, `SameSite=Lax` |
| `apps/web/tests/testGas.test.mjs` | Đủ phí thì không xin; thiếu phí thì hiện trạng thái trước khi xin; xin lỗi không chặn giao dịch |
| `pnpm --filter @dfund/backend deploy:check --rpc` (chế độ máy chủ) | Mọi dòng `OK`: relayer tắt, ví faucet là `issuer`, xưởng khớp bản ghi |
| `pnpm --filter @dfund/backend deploy:verify https://<dự-án>.pages.dev` | `/health`, `/config` (84532, đúng xưởng, `relayer: false`), trang, tài nguyên JS, link sâu `/audit/…` đều đạt |

## 7. Phương án cho tương lai

- Bỏ nhỏ giọt khi có trả gas hộ qua nhà cung cấp (ADR-010#4).
- Chuyển máy chủ sang gói trả phí hoặc dịch vụ không ngủ nếu có người dùng thật.
- Bỏ tUSD có `issuer` khi chuyển sang `TestUSD` ai cũng mint (`main:docs/onchain/30` §7, GAP-04): khi đó khóa faucet chỉ còn gửi ETH, đúng K-11.

## 8. Nhật ký thay đổi

| Ngày | Ai | Thay đổi |
|---|---|---|
| 2026-12-12 | Session AI luồng S5 | Tạo, mọi điểm PROPOSED |
| 2026-12-12 | Session AI luồng S5, theo review độc lập PR #24 | Thêm #10–#13; #5 thêm trần 3 tài khoản/mạng/ngày; viết lại rủi ro 2–3; thêm đánh đổi một khóa hai việc; ghi chú D2 cần người điều phối sửa |
| 2026-12-13 | Bàn điều phối, theo duyệt của hai thành viên | #1–#13: PROPOSED → DECIDED |
