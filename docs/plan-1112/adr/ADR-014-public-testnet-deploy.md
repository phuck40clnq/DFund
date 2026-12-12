# ADR-014: Đưa DFund lên mạng thử công khai (Base Sepolia)

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | #1–#9: **PROPOSED**. Chưa người nào duyệt |
| Ngày | 2026-12-12 |
| Người quyết định | Người điều phối (chưa duyệt). Session AI không tự đổi nhãn |
| Thay thế | — |
| Liên quan | [README](../README.md) D2, §6 (B1); [06](../06-gap.md) GAP-03, GAP-04, GAP-07, GAP-19, GAP-20; [02](../02-rules.md) R-74, R-L7; `main:docs/adr/ADR-004-wallet-model.md` #1; `main:docs/adr/ADR-005-testnet-first.md`; `main:docs/adr/ADR-010-wallet-auth-gas.md` #4, #7; `main:docs/architecture/21-trust-and-boundaries.md` §5 (K-01, K-06, K-09, K-10, K-11); [`infra/README.md`](../../../infra/README.md) |

## 1. Bối cảnh

- D2 để "chạy cả app trên Base Sepolia" sau 15/12. Người dùng muốn có thêm một **link công khai** để giáo viên tự mở và thử, bên cạnh video demo quay trên chuỗi cục bộ. Buổi demo chính vẫn chạy local (D2, [08](../08-demo.md) §1).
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
| B Trả gas hộ qua nhà cung cấp (paymaster, ADR-010#4) | Người dùng không cần ETH | Cần dịch vụ, khóa mới và code ví mới; quá lớn trước 15/12 |
| C Người dùng tự xin ETH ở faucet | Không khóa nào trên máy chủ | Giáo viên phải đăng nhập Coinbase để xin ETH: hầu như sẽ bỏ cuộc |

## 4. Quyết định

| # | Quyết định | Nhãn | Chi phí đảo ngược |
|---|---|---|---|
| 1 | Bản công khai chạy trên **Base Sepolia (84532)**, dùng đúng bộ contract do B1 triển khai (`deployments/base-sepolia.json`). Không triển khai lên mainnet | PROPOSED | Thấp |
| 2 | Giao diện trên **Cloudflare Pages**; Pages Function `infra/cloudflare/functions/[[path]].ts` chuyển mọi lời gọi không phải trang HTML sang máy chủ, giữ cookie cùng nguồn | PROPOSED | Thấp |
| 3 | Máy chủ (API + indexer trong cùng tiến trình) trên **Render free** theo `render.yaml`; CSDL trên **Supabase free** qua session pooler | PROPOSED | Vừa (chuyển dữ liệu nếu đổi CSDL) |
| 4 | Máy chủ giữ **đúng một khóa**: `FAUCET_PRIVATE_KEY` (K-11). Khóa này phát tUSD thử (là `issuer` của tUSD) và nhỏ giọt ETH thử. Ví faucet **khác** ví triển khai; ví triển khai (K-01) không bao giờ có trên máy chủ | PROPOSED | Cao nếu lộ: `issuer` của tUSD không đổi được, phải triển khai lại cả bộ |
| 5 | Nhỏ giọt ETH: mặc định **0,001 ETH**, **một lần** cho mỗi tài khoản, chỉ khi số dư dưới 0,0002 ETH; tối đa **50 tài khoản mỗi 24 giờ** cho cả máy chủ; tối đa **20 lần thử mỗi giờ** cho mỗi IP (một lớp học thường chung một IP); không gửi nếu ví faucet còn dưới mức nhỏ giọt + 0,001 ETH. Chỉ chạy khi chuỗi là 84532 | PROPOSED | Thấp |
| 6 | **Tắt relayer** gửi hộ phiếu (`/relay/vote`, khóa nóng, GAP-03): **không đặt** `RELAYER_PRIVATE_KEY`. `/config` trả `relayer: false`; người dùng tự bỏ phiếu bằng ví mình với gas nhỏ giọt | PROPOSED | Thấp |
| 7 | Tắt trên bản công khai: chế độ phao (`FALLBACK_MODE`), chế độ demo cục bộ (`DEMO_LOCAL`), chế độ chia sẻ và `/rpc` (`DEMO_SHARE`, GAP-19). Trình duyệt đọc chuỗi và gửi giao dịch **thẳng** tới RPC công khai `https://sepolia.base.org` | PROPOSED | Thấp |
| 8 | Ví triển khai dùng khóa trong file `.env.deployer` (quyền 600, Git bỏ qua) trên máy người triển khai, như code `demo` hôm nay. **Lệch** `main` K-01 (keystore Foundry mã hóa); chấp nhận vì chỉ testnet | PROPOSED | Thấp |
| 9 | Kết nối Supabase dùng `sslmode=require` kiểu libpq (`uselibpqcompat=true`): **mã hóa nhưng không kiểm chứng chỉ máy chủ**. Muốn chặt hơn: tải chứng chỉ gốc Supabase, đặt `sslmode=verify-full&sslrootcert=…` | PROPOSED | Thấp |

### 4.1 Mọi khóa và bí mật

| Mã `main` | Bí mật | Nằm ở | Cho phép làm gì | Nếu bị lộ (tệ nhất) |
|---|---|---|---|---|
| K-11 | `FAUCET_PRIVATE_KEY` | Biến bí mật trên Render | Gửi ETH thử; phát tUSD thử (`credit`, tối đa 1.000 tUSD mỗi mã thanh toán) | Kẻ lấy được rút hết ETH thử trong ví faucet và phát tUSD không giới hạn. tUSD không có giá trị. **Không** lấy được tiền trong quỹ: két không có hàm nào cho ví này, và ví này không là thành viên quỹ nào (script B1 từ chối). Khắc phục: triển khai lại cả bộ với ví faucet mới, vì `issuer` của tUSD bất biến |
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
  2. Một người tạo nhiều tài khoản thì nhận nhiều lần nhỏ giọt. Trần 50 tài khoản/ngày giới hạn thiệt hại ở 0,05 ETH thử mỗi ngày.
  3. Máy chủ Render cũng nhận lời gọi thẳng, không qua Cloudflare. Khi đó `X-Forwarded-For` do người gọi tự đặt, nên giới hạn theo IP bị lách được. Giới hạn theo tài khoản và trần mỗi ngày vẫn giữ.
  4. Cloudflare thấy toàn bộ lời gọi API, gồm cookie phiên (đó là hàm của chính DFund chạy trên Cloudflare).
  5. RPC công khai `sepolia.base.org` có giới hạn tần suất. Indexer gọi mỗi 30 giây cho mỗi quỹ. Nếu bị chặn: đặt `RPC_URL` tới một RPC miễn phí có khóa (K-05), cần ADR bổ sung.
- **Không đổi:** R-74 vẫn giữ. Máy chủ không gửi giao dịch nào tới két `SharedFund`. Nhỏ giọt chỉ gửi ETH tới **ví của chính người đang đăng nhập**. Test `serverAuthority.test.ts` vẫn chỉ cho `testFunding.ts` ký.

## 6. Kiểm chứng

| Bằng chứng | Ngưỡng |
|---|---|
| Test nhỏ giọt trong `apps/backend/src/testGas.test.ts` | Ca lỗi trước: lần hai cùng tài khoản không gửi; quá trần ngày trả 429; chuỗi khác 84532 trả 403; ví faucet cạn trả 503; gửi lỗi thì trả lại suất |
| Test Pages Function | Trang HTML phục vụ từ Pages; lời gọi API sang máy chủ; `X-Forwarded-For` bị ghi đè bằng IP Cloudflare thấy |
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
