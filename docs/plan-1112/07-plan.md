# 07 — Kế hoạch tới 15/12 và phiếu giao việc

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 ([README](README.md) §5). Ai làm: một người điều phối (O10). Mốc 1–4 là sự kiện có điều kiện, không có hạn giờ (D14). Chỉ Mốc 5 có giờ: **Chủ Nhật 13/12, 18:00** (D8; sửa ngày 12/12 bởi người điều phối, trước là thứ Hai 14/12, 21:00) |
| Phạm vi | Code từ Mốc 1 tới Mốc 5 (Chủ Nhật 13/12/2026, 18:00). Demo thứ Ba 15/12/2026 |
| Liên quan | [README](README.md) (D, O, ba tầng K/A/B/M/L), [03](03-contract.md) (chỗ nối két), [04](04-wallet-auth.md) (chỗ nối ví), [05](05-app.md) (máy chủ, màn hình), [06](06-gap.md) §4 (gộp vào `main`), [08](08-demo.md) (kịch bản demo) |

Tài liệu này chia việc thành 5 luồng (S1–S5). **Một người**, người giữ thiết kế, làm cả năm luồng (O10). Người đó gọi là **người điều phối**. Mỗi luồng chạy trong **một session AI riêng**, trên **một git worktree riêng** (một thư mục riêng), trên **một nhánh riêng**, với **một danh sách file được sửa**. Mỗi luồng có một **phiếu giao việc** (§5). Người điều phối đưa phiếu cho session, đọc kết quả, và merge. Session không merge.

Hướng: **phát triển song song, hướng production, không đặt hạn cho từng giai đoạn** (D14). Một việc xong khi đạt điều kiện, không phải khi tới giờ. Giới hạn của kế hoạch là **sức đọc của một người**, không phải sức máy. Vì vậy thứ tự làm (§8) ghi rõ lúc nào chạy song song, và lúc nào dừng để đọc và gộp.

---

## 1. Các mốc

| Mốc | Khi nào qua | Điều kiện qua mốc | Ai quyết |
|---|---|---|---|
| Mốc 0. Chốt điểm mở | Đã qua, 8/12 | O1–O16 có câu trả lời, ghi ở [README](README.md) §5 | Hai thành viên |
| Mốc 1. Bắt đầu | Ngay, không chờ | Các luồng tách nhánh từ đầu nhánh `docs/plan-1112` (§2.2). Nhánh này có đủ code và tài liệu; code giống hệt `origin/demo`. Khi PR #3 merge vào `demo` thì vẫn đặt tag `pre-1112` lên `demo` | Người điều phối |
| Mốc 2. Khóa ABI | Khi két qua mọi test ở [03](03-contract.md) §11.1–§11.4 | Thêm: T-74 ≤ 24.576 byte; ABI thật khớp ABI viết tay của S3, hoặc S3 và S4 đã sửa theo khác biệt. Sau mốc này **không đổi két**. Mục đổi két (§6.1 mục 11–13) chỉ quyết được **trước** mốc này | Người điều phối |
| Mốc 3. Tầng 1 xong | Khi mọi mục tầng 1 ở [README](README.md) §6 xong | Kịch bản [08](08-demo.md) chạy trọn trên `SharedFund` ở bàn tích hợp. Slither và `forge lint` có kết quả ghi đúng như [03](03-contract.md) §13. Chuông hiện N-01, N-03, N-04, N-08 (O16) | Người điều phối |
| Mốc 4. Tầng 2 xong | Khi mọi mục tầng 2 ở §4.2 xong, hoặc người điều phối quyết bỏ | Kịch bản [08](08-demo.md) vẫn chạy trọn | Người điều phối |
| Mốc 5. Khóa code | **Chủ Nhật 13/12, 18:00** (sửa ngày 12/12 bởi người điều phối; trước là thứ Hai 14/12, 21:00) | Khóa code trước demo để tạo dữ liệu demo. Kịch bản [08](08-demo.md) chạy trọn hai lần liên tiếp từ bản sẽ demo. Quyết bật hay không bật chế độ phao (§6). Đặt tag `demo-1512-rc`. Ngay sau mốc: tạo quỹ QD1 ([08](08-demo.md) §2) | Người điều phối, báo người giữ code demo |
| Demo | Thứ Ba 15/12 | Chạy từ tag `demo-1512-rc` | — |

Mốc 1–4 không có hạn giờ: việc chưa xong thì làm tiếp, không cắt vì trễ. **Tầng 3** chỉ bắt đầu khi tầng 1 và tầng 2 đã xong (Mốc 4), và trước Mốc 5 (§4.3). Mốc 5 có giờ cố định: tới giờ đó, việc nào chưa xong thì không vào bản demo (§8).

---

## 2. Làm việc song song bằng worktree

### 2.1 Luật

1. **Một người điều phối, nhiều session.** Mỗi luồng một session. NÊN chạy **tối đa 3 session cùng lúc**, vì người điều phối đọc và merge mọi PR. Session nào chờ người điều phối đọc thì dừng, không tự làm tiếp sang việc sau.
2. Mỗi session có worktree riêng, nhánh riêng tách từ đầu nhánh `docs/plan-1112` (Mốc 1, §2.2), và danh sách file được sửa riêng (§3).
3. **S1 là đường găng.** Chỉ **một** session sửa `contracts/`. Test két và mã két nằm trong cùng session đó.
4. Không hai session cùng sửa một file, trừ các file ở §3 có ghi rõ phần được sửa và thứ tự gộp.
5. Gộp vào `demo` bằng PR. Con người merge, AI không merge. Người điều phối đọc PR và merge khi đủ ba điều kiện "xong" ở §7. PR của luồng chỉ merge vào `demo` **sau khi PR #3 đã merge**: nhánh luồng tách từ `docs/plan-1112`, nên trước đó PR của luồng kéo theo cả commit tài liệu của PR #3. Trong lúc chờ, luồng nào cần việc của luồng khác (ví dụ S4 cần ABI viết tay của S3) thì người điều phối cho nhánh đó merge thẳng nhánh kia.
6. Không session nào sửa `docs/plan-1112/`, trừ session tài liệu do người điều phối giao, qua PR nháp vào `docs/plan-1112` (luật 10). Session thấy chỗ nối sai thì dừng và báo người điều phối. Người điều phối sửa tài liệu trên một nhánh tài liệu riêng (PR nháp vào `docs/plan-1112`, luật 10), rồi báo lại mọi session đang chạy.
7. Khi gộp PR làm đổi file mà session khác đang dùng (ví dụ `App.tsx`, ABI), người điều phối báo session đó rebase trước khi làm tiếp.
8. **Nhánh `demo` lúc nào cũng chạy được kịch bản [08](08-demo.md).** Trước khi `SharedFund` đủ tầng 1, "chạy được" nghĩa là: kịch bản phao ([08](08-demo.md) §5) trên quỹ CLB cũ chạy trọn, và mọi cảnh trên `SharedFund` đã chạy trước đó vẫn chạy. Mỗi PR vào `demo` PHẢI giữ điều này: chạy lại ở bàn tích hợp trước khi merge và ghi kết quả vào PR. PR làm hỏng một cảnh đang chạy thì không merge.
9. **Session KHÔNG tự cắt việc.** Danh sách cắt (§6.1) và các dòng "Nếu phải cắt" ở §5 chỉ để tham khảo. Chỉ người điều phối quyết cắt.
10. **Một nhánh chung (quyết định ngày 9/12/2026).** Code S1–S5 được làm trên **một** nhánh, `docs/plan-1112`, thay vì 5 nhánh riêng ở §2.2 và §5. Cả bộ được review chung qua PR #3 (`docs/plan-1112` → `demo`). Vì vậy luật 2, luật 5 và dòng "Worktree, nhánh" của các phiếu ở §5 không áp cho phần code đã có trên nhánh. Session AI không push thẳng vào `docs/plan-1112`: session làm trên nhánh riêng tách từ `docs/plan-1112`, rồi mở PR nháp vào `docs/plan-1112`.

### 2.2 Tạo một worktree (làm một lần cho mỗi luồng)

1. Ở bản checkout chính: `git fetch origin`, rồi `git worktree add ../DFund-s1 -b feat/contracts-shared-fund origin/docs/plan-1112`. Nhánh `docs/plan-1112` có đủ code và tài liệu. Code giống hệt `origin/demo` (`0b37be7`): kiểm ngày 8/12/2026, hai nhánh chỉ khác nhau trong `docs/plan-1112/`. Tên thư mục và nhánh cho từng luồng: §5.
2. Trong thư mục mới: `git submodule update --init --recursive`. Thư viện két `contracts/lib/forge-std` và `contracts/lib/openzeppelin-contracts` là submodule (`.gitmodules`), worktree mới chưa có.
3. `pnpm install`. pnpm dùng chung kho gói, nên nhanh.
4. **Chép tay** `CLAUDE.md` và thư mục `.claude/` từ bản checkout chính sang. Hai thứ này là file local-only, không có trong git. Thiếu chúng thì AI trong worktree không biết luật của dự án. KHÔNG commit chúng.
5. Mở session AI **trong thư mục worktree**, đưa phiếu giao việc ở §5.

### 2.3 Chạy demo khi có nhiều worktree

- `pnpm demo` dùng cổng cố định 8545, 3001, 5173 và từ chối chạy khi cổng bận (`scripts/demo.mjs:130–132`). Vì vậy **cả máy chỉ chạy được một demo một lúc**.
- `.demo/` (ảnh chụp chuỗi, CSDL, dữ liệu mẫu) và `deployments/local.json` không nằm trong git (`.gitignore:12–13`). Worktree mới chạy `pnpm demo` sẽ được **một chuỗi trống mới**, không có dữ liệu mẫu. Như vậy là đủ để thử luồng của mình.
- Dữ liệu mẫu thật chỉ nằm ở **bản checkout chính**, gọi là **bàn tích hợp**. Chỉ bàn tích hợp chạy kịch bản demo đầy đủ.
- Test đơn vị (`forge test`, `pnpm --filter … test`) không dùng cổng, nên chạy song song được.
- **Làm mới (ĐÃ CHỐT O5).** Khi mã két đổi, `pnpm demo` dừng và nhắc ([05](05-app.md) §2.2). Làm đúng ba bước, theo thứ tự: (1) sao lưu `.demo/` theo §6; (2) `pnpm demo:reset`; (3) chạy lại `prepare-demo-seed.ts` ([04](04-wallet-auth.md) §11) rồi `pnpm demo`. Chuỗi và CSDL luôn được làm mới **cùng nhau**.
- KHÔNG ĐƯỢC chạy `pnpm demo:reset` ở bàn tích hợp khi chưa sao lưu `.demo/`. KHÔNG ĐƯỢC triển khai riêng một xưởng lên chuỗi cũ: tUSD, `TreasuryFactory` và `SharedFundFactory` luôn được triển khai trong cùng một lượt ([05](05-app.md) §2.2).

---

## 3. File dùng chung: ai giữ

| File | Chủ | Người khác được sửa gì | Thứ tự gộp |
|---|---|---|---|
| `contracts/**` | S1 | Không ai | — |
| `packages/shared/src/sharedFund.ts` (mới: `sharedFundAbi`, `sharedFactoryAbi`) | S3 | S1 gửi ABI thật ở Mốc 2; S3 cập nhật | S3 đưa bản viết tay sớm nhất có thể (§2.1 luật 5) |
| `packages/shared/src/abi.ts` (ABI lỗi chung), `format.ts` (chính sách gợi ý), `themes.ts` (mới: mã loại quỹ, [05](05-app.md) §4.1), các file khác trong `packages/shared` | S3 | S4 cần gì thì báo người điều phối, người điều phối giao cho S3 | — |
| `apps/backend/src/db.ts` | S3 | S2 chỉ sửa định nghĩa `password_accounts` và `challenges` | S2 trước, S3 sau |
| `apps/backend/src/index.ts`, `chain.ts`, `indexer.ts`, `drafts.ts`, `requests.ts`, `relayer.ts`, route mới (mục tiêu, thông báo, loại quỹ) | S3 | Không ai | — |
| `apps/backend/src/auth.ts`, `passwords.ts`, `testWalletAuth.ts`, `helpers.ts` | S2 | Không ai | — |
| `apps/backend/src/demoSeed.ts`, `apps/backend/scripts/prepare-demo-seed.ts` | S5 | S2 chỉ sửa chỗ ghi `password_hash` (`demoSeed.ts:142–150`, [04](04-wallet-auth.md) §2.4) | S2 trước, S5 sau |
| `scripts/demo.mjs`, `apps/backend/scripts/deploy-local.ts` (sửa, [05](05-app.md) §2.2), `apps/backend/package.json` | S3 | Không ai | — |
| `apps/backend/scripts/deploy.ts`, `preflight.ts`, `verify-public.ts` (B1) | S5 | Không ai | Sau Mốc 2 |
| `apps/web/src/App.tsx`, router | S4 | S2 chỉ sửa các chỗ gọi đăng ký, đăng nhập, mở khóa, tối đa khoảng 20 dòng. Logic mới của S2 đặt trong file mới | S2 trước, S4 rebase |
| `apps/web/src/accountWallet.ts`, `components/UnlockWallet.tsx`, `credentialValidation.ts`, file mới cho mật mã trình duyệt | S2 | Không ai | — |
| `apps/web/package.json`, `pnpm-lock.yaml` | S2 (thêm `@noble/hashes`, `@noble/ciphers`, [06](06-gap.md) GAP-26) | Không luồng nào khác thêm thư viện tới 15/12 | — |
| `apps/web/src/chain.ts`, `pages/**`, các component khác (gồm chuông thông báo), `App.css` | S4 | Không ai | — |
| `docs/plan-1112/**` | Người điều phối | Không session nào, trừ session tài liệu do người điều phối giao, qua PR nháp (§2.1 luật 6, luật 10) | — |

Không có thư mục migration riêng: lược đồ CSDL nằm trong `apps/backend/src/db.ts` ([06](06-gap.md) GAP-17).

---

## 4. Việc theo tầng, kèm ước lượng giờ

Tầng theo [README](README.md) §6. Ước lượng là **giờ-session**: số giờ một session AI làm việc đó, gồm cả lúc người điều phối đọc. Đây là ước lượng thô, chưa đo. Ước lượng chỉ để biết khối lượng, **không phải hạn** (D14). Cắt việc: chỉ người điều phối quyết (§2.1 luật 9, §6.1).

**Luật két:** két chỉ được sửa **trước Mốc 2**. Mục nào đổi két thì không kéo vào sau Mốc 2 (§4.4).

### 4.1 Tầng 1, bắt buộc (xong ở Mốc 3)

| Luồng | Việc tầng 1 | Giờ |
|---|---|---|
| S1 | K1–K6, B2, B3 (Slither **và** `forge lint`), B4 | 23 |
| S2 | A2, A4 | 17 |
| S3 | Hai xưởng, `deploy-local.ts`, indexer, nhận loại két, yêu cầu chi, loại quỹ, máy chủ cho chuông O16 (M3), T-73 | 19 |
| S4 | Màn hình luồng demo chính, B5, 3 loại quỹ dùng trong demo (L1 phần 1), chuông O16 (M3), đồng hồ đếm ngược | 26,5 |
| S5 | Làm mới bàn tích hợp, dữ liệu mẫu cho 3 loại quỹ demo, tập demo, video dự phòng | 8 |
| **Tổng** | | **khoảng 94** |

### 4.2 Tầng 2, làm trong tuần (xong ở Mốc 4)

Theo thứ tự làm. Mục cuối bảng bị cắt trước (§6.1).

| Việc | Luồng | Giờ |
|---|---|---|
| B6: `/audit` cho `SharedFund` (thay cho "Chưa hỗ trợ", R-75) | S3 + S4 | 6–8 |
| B1: két lên Base Sepolia, một quỹ mẫu, verify mã | S5 | 4 |
| A3: đăng nhập bằng chữ ký ví (MetaMask) | S2 | 4 |
| A5: kết nối MetaMask có sẵn | S2 | 3–4 |
| M1 + M2: mục tiêu góp; ai đã góp, ai chưa; nút "Nhắc" | S3 + S4 | 7 |
| L1 phần 2: 5 loại quỹ còn lại (3 giờ) và dữ liệu mẫu cho chúng (2 giờ) | S4 + S5 | 5 |
| Cảnh báo khi người nhận khoản chi là người duyệt (R-73) | S4 | 1–2 |
| Chế độ tối cho mọi màn hình | S4 | 3–4 |
| Lưới thẻ quỹ và thanh "cần bạn" trên trang cộng đồng ([05](05-app.md) SC-11, [06](06-gap.md) GAP-27) | S4 | 1,5–2 |
| Người ngoài quỹ xem được tab lịch sử của quỹ `SharedFund` (đã có trong code ngày 9/12, [05](05-app.md) SC-03) | S3 + S4 | 1–2 |
| Chăm chút giao diện (khoảng cách, chữ, ảnh minh họa loại quỹ). Giới hạn cứng 4 giờ | S4 | 4 |
| A6: tạo tài khoản chỉ bằng MetaMask (O12). Làm cuối | S2 | 6–8 |
| **Tổng** | | **khoảng 46–54** |

**Trạng thái ngày 13/12/2026** (code trên `demo` `76c769d`; PR là số PR trên GitHub):

| Việc | Trạng thái |
|---|---|
| B6 `/audit` cho `SharedFund` | **Xong** (PR #23): 24 phép kiểm ([05](05-app.md) SC-13, R-75) |
| B1 Base Sepolia | **Script xong** (PR #21: `apps/backend/scripts/base-sepolia.ts`, `verify-contracts.ts`; lệnh `deploy:testnet`, `deploy:check`, `deploy:verify`). **Chưa triển khai thật:** repo chưa có `deployments/base-sepolia.json`. Bản công khai cả app: PR #24, còn mở (ADR-014) |
| A3 đăng nhập bằng MetaMask | **Xong** (PR #20; [04](04-wallet-auth.md) §7.3) |
| A5 kết nối MetaMask có sẵn | **Xong** (PR #22, #29; [04](04-wallet-auth.md) §8) |
| M1 mục tiêu góp | **Xong** (PR #30; [05](05-app.md) §5.6) |
| M2 ai đã góp, nút "Nhắc" | Có trong code (`apps/backend/src/fundProfile.ts:120`, `:177`; `apps/web/src/pages/SharedFund.tsx:122`, `:374`). Phiên này không kiểm lại bằng tay |
| L1 phần 2: 8 loại quỹ | 8 loại có trong `packages/shared/src/themes.ts`. Dữ liệu mẫu cho từng loại: chưa kiểm |
| R-73 cảnh báo người nhận là người duyệt | **Xong** (PR #26; R-73) |
| Chế độ tối | **Chưa làm**: `color-scheme` vẫn là `light` (`apps/web/src/App.css:3474–3476`) |
| Lưới thẻ quỹ và thanh "cần bạn" trên trang cộng đồng | **Xong** (PR #28; [05](05-app.md) SC-11). Chưa làm: thanh tab; `AttentionBar` trên SC-03 |
| Lịch sử cho người ngoài quỹ | Đã có từ 9/12 |
| Chăm chút giao diện | Không có tiêu chí đo; không ghi trạng thái |
| A6 tài khoản chỉ MetaMask | **Xong** (PR #25; [04](04-wallet-auth.md) §8.3) |
| Tầng 3: A7 Google | Code xong (PR #27), chỉ bật khi đặt `GOOGLE_CLIENT_ID`; ADR-013 vẫn PROPOSED; chưa thử với tài khoản Google thật |
| Tầng 3: M4 email | Không làm |

### 4.3 Tầng 3, hàng đợi (chỉ giữa Mốc 4 và Mốc 5)

Chỉ bắt đầu khi tầng 1 và tầng 2 đã xong. Theo đúng thứ tự:

| Thứ tự | Việc | Điều kiện trước khi code | Giờ |
|---|---|---|---|
| 1 | Email thật cho thông báo (M4) | Một ADR PROPOSED (1 giờ). Người dùng tự tạo tài khoản dịch vụ gửi email trước khi code. Dịch vụ, khóa mới ghi vào `main:docs/architecture/21` §5 | ADR 1 + code 6–8 = 7–9 (chưa tính giờ người dùng tạo tài khoản) |
| 2 | Đăng nhập Google (A7) | Một ADR PROPOSED trả lời các câu hỏi về ví ở [04](04-wallet-auth.md) §14. Người dùng tự tạo tài khoản dịch vụ trước khi code | ADR và câu trả lời thiết kế 2–4 + code 10–16. Mục lớn nhất trong hàng đợi |

Mục nào chưa xong ở Mốc 5 thì không vào bản demo.

### 4.4 Không làm tuần này: đổi két

Các mục dưới đây đổi két, nên không kéo vào sau Mốc 2. Lý do chi tiết: [01](01-product.md) §7.

- Chi cho nhiều người nhận một lúc (K7).
- Rời quỹ chỉ hủy đề xuất mà người rời đã bỏ phiếu (phương án khác của O8).
- Người ủng hộ bầu ban hoặc phủ quyết khoản chi.
- Quỹ có mục tiêu kèm hoàn tiền trên chuỗi.
- Rút một phần mà vẫn ở lại (D13).

---

## 5. Phiếu giao việc

Mỗi phiếu dùng được ngay làm lời giao việc cho một session AI. Đọc phiếu cùng [README](README.md), [02](02-rules.md) và các mục chỗ nối được ghi trong phiếu. Ước lượng là ước lượng thô, chưa đo. Cột "Tầng" nói việc đó thuộc tầng nào ở §4.

### S1 — Két `SharedFund`

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s1`, `feat/contracts-shared-fund` |
| Tầng | 1 toàn bộ. Xong trước Mốc 2 (két), trước Mốc 3 (bất biến, gas, Slither, `forge lint`) |
| Mục tiêu | Viết test rồi viết két `SharedFund` + `SharedFundFactory` đúng [03](03-contract.md). Đo gas, kích thước; chạy Slither và `forge lint` |
| Được sửa | `contracts/src/SharedFund.sol`, `contracts/src/SharedFundFactory.sol` (mới), `contracts/test/SharedFund*.t.sol` (mới) |
| KHÔNG ĐƯỢC sửa | `CommunityFund.sol`, `CommunityTreasury.sol`, `TreasuryFactory.sol`, `FundFactory.sol`, `TreasuryTestUSD.sol`, `TestUSD.sol`, test cũ, `contracts/foundry.toml`. Lý do với `foundry.toml`: đổi `optimizer_runs` hay `via_ir` thì bytecode của két cũ đổi, phao không còn là đúng mã đã qua 73 test cũ ([03](03-contract.md) §12.2) |
| Dựa vào | [03](03-contract.md) toàn bộ; quan trọng nhất §4 (trạng thái), §5 (công thức, O15 phương án (b)), §7–§9 (chỗ nối), §13 (Slither, `forge lint`) |
| Thứ tự | (1) **Giờ đầu tiên: dựng khung két** (mọi biến, hàm thân rỗng, event, lỗi), `forge build`, **đo kích thước T-74** ([03](03-contract.md) §12.2). (2) Test ca lỗi T-01…T-41. (3) Mã két tới khi qua; đo lại T-74 sau mỗi nhóm hàm. (4) T-42…T-69, T-75…T-77. (5) Gửi ABI cho người điều phối trước Mốc 2. (6) Bất biến T-70, T-71. (7) Gas (B2), Slither và `forge lint` (B3), độ phủ. Cài Slither cần người dùng đồng ý trước; `forge lint` có sẵn trong Foundry ([03](03-contract.md) §13). T-73 là việc của S3, không phải S1 |
| Xong khi | `forge test` trong `contracts/` qua hết, gồm 73 test cũ; `pnpm lint:contracts` qua; T-74 ≤ 24.576 byte; có bảng gas, kết quả Slither và kết quả `forge lint` ghi đúng như [03](03-contract.md) §13. Dán output thật vào PR |
| Phụ thuộc | Không phụ thuộc luồng nào. S3, S4 phụ thuộc S1 ở Mốc 2 |
| Ước lượng | Test 8 giờ; mã két 8 giờ; bất biến 3 giờ; gas, kích thước, Slither, `forge lint` 4 giờ. Tổng khoảng 23 giờ |
| Nếu phải cắt | Chỉ người điều phối quyết; session không tự cắt. Tham khảo §6.1 mục 11–13, chỉ trước Mốc 2: bỏ K5, rồi đổi O2 sang (b), rồi bỏ K6. KHÔNG bỏ K1–K4, B3 |

### S2 — Ví và tài khoản (A2, A4; tầng 2: A3, A5, A6)

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s2`, `feat/backend-browser-wallet` |
| Tầng | A2, A4: tầng 1. A3, A5, A6: tầng 2, làm sau Mốc 3, A6 làm cuối |
| Mục tiêu | Chìa tạo và mở trong trình duyệt; máy chủ chỉ cất hộp chìa và băm `authKey` (A2). Sau đó A4. Tầng 2: A3 chỉ xong khi có test máy chủ ký thử thách bằng một tài khoản viem và đăng nhập được ([04](04-wallet-auth.md) §7); rồi A5; rồi A6 |
| Được sửa | `apps/backend/src/auth.ts`, `passwords.ts`, `testWalletAuth.ts`, `helpers.ts`; phần `password_accounts`, `challenges` trong `db.ts`; chỗ ghi `password_hash` trong `demoSeed.ts`; `apps/web/src/accountWallet.ts`, `components/UnlockWallet.tsx`, `credentialValidation.ts`, file mới cho mật mã trình duyệt; chỗ gọi đăng nhập trong `App.tsx` (§3); test liên quan, gồm ba file test chèn thẳng vào `password_accounts` và phải ghi `hash_version` (`auth.test.ts`, `friendships.test.ts`, `fundFriendInvites.test.ts`; [04](04-wallet-auth.md) §2.4); `apps/web/package.json` (thêm `@noble/hashes`, `@noble/ciphers` đúng phiên bản trong lockfile, [06](06-gap.md) GAP-26) |
| Dựa vào | [04](04-wallet-auth.md) §2–§8, §10 (API), §11 (làm mới, O5); [02](02-rules.md) R-60…R-69 |
| Trước khi chạy code A2 lần đầu ở bàn tích hợp | Làm mới theo §2.3: sao lưu `.demo/` (§6), `pnpm demo:reset`, chạy lại `prepare-demo-seed.ts`, `pnpm demo`. CSDL mới trống, nên câu UPDATE chuyển dạng băm chạy trên 0 dòng ([04](04-wallet-auth.md) §2.4). Bản sao lưu chứa `authKey` thô của mọi tài khoản cũ: KHÔNG ĐƯỢC chia sẻ, KHÔNG ĐƯỢC commit, giữ tới sau buổi demo 15/12 rồi xóa (§6) |
| Xong khi | `pnpm --filter @dfund/backend test` và `pnpm --filter @dfund/web test` qua; mọi ô ở [04](04-wallet-auth.md) §13 của tầng đang làm có kết quả thật; `pnpm check` qua |
| Phụ thuộc | Không phụ thuộc S1. S4 rebase sau khi S2 gộp `App.tsx`. S5 làm dữ liệu mẫu sau khi S2 gộp `demoSeed.ts` |
| Ước lượng | Tầng 1: mật mã trình duyệt 3 giờ; máy chủ 4 giờ; chỗ ghi `password_hash` trong dữ liệu mẫu 1 giờ; giao diện 4 giờ; A4 2 giờ; test 3 giờ. Tổng khoảng 17 giờ. Tầng 2: A3 4 giờ, A5 3–4 giờ, A6 6–8 giờ |
| Nếu phải cắt | Chỉ người điều phối quyết; session không tự cắt. KHÔNG bỏ A2, A4 (tầng 1). Tham khảo §6.1 cho tầng 2: A6 trước, rồi A5, rồi A3 |

### S3 — Máy chủ, indexer, API cho két mới

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s3`, `feat/backend-shared-fund-api` |
| Tầng | Tầng 1: hai xưởng tới máy chủ cho chuông O16. Tầng 2: B6 (phần máy chủ), M1, M2, lịch sử cho người ngoài |
| Mục tiêu | Máy chủ nhận hai xưởng; ABI `SharedFund` trong `packages/shared`; indexer đọc event mới; API cho loại quỹ và thông báo (O16); tầng 2: mục tiêu góp, nhắc góp |
| Được sửa | Các file của S3 ở §3, gồm `apps/backend/scripts/deploy-local.ts` và `scripts/demo.mjs` |
| Dựa vào | [03](03-contract.md) §1.3, §7.7 (nhận ra loại két), §8 (event), §9 (lỗi); [05](05-app.md) §2 (hai xưởng, `deploy-local.ts`, `/config`), §3 (dữ liệu APP, gồm bảng `notifications` §3.2), §7 (API), §8.1; [02](02-rules.md) R-80…R-82; [06](06-gap.md) GAP-14…GAP-16, GAP-21, GAP-22 |
| Thứ tự | (1) **Việc đầu tiên:** viết tay `sharedFundAbi` từ [03](03-contract.md) §7–§9, để S4 dùng ngay (cách chia sẻ trước khi PR #3 merge: §2.1 luật 5). (2) Sửa `deploy-local.ts`: `sourceHash` trên cả ba bytecode, triển khai tUSD, `TreasuryFactory`, `SharedFundFactory` trong một lượt, ghi `sharedFactoryAddress` và `sharedFactoryHash` vào `deployments/local.json`; `demo.mjs` đặt `SHARED_FACTORY_ADDRESS` ([05](05-app.md) §2.2). (3) Hai xưởng trong `chain.ts`, `/config`, `FALLBACK_MODE`. (4) Nhận ra loại két bằng `sharedFundVersion()`. (5) Indexer giải mã **mọi** event `SharedFund` (F20). (6) Relayer chỉ cho quỹ cũ (R-74). (7) Luồng yêu cầu chi nhận `SharedFund` (R-76). (8) Loại quỹ. (9) Thông báo O16: sinh N-01, N-03, N-04, N-08 khi mở danh sách, không có job chạy nền ([05](05-app.md) §3.2). (10) Ở Mốc 2: thay ABI viết tay bằng ABI thật, so khác biệt. (11) T-73 sau khi có két thật. Tầng 2: B6, M1, M2, lịch sử cho người ngoài |
| Xong khi | `pnpm --filter @dfund/backend test`, `pnpm --filter @dfund/shared test` qua; `pnpm test:local` (smoke) qua ở bàn tích hợp; T-73 qua ([03](03-contract.md) §11); tạo được một quỹ `SharedFund` qua bản nháp, indexer ghi đủ event của nó; `/config` và `GET /notifications` trả đúng theo [05](05-app.md) |
| Phụ thuộc | Viết tay ABI theo [03](03-contract.md) nên không chờ S1. Cần két thật của S1 để chạy thử đầu-cuối và T-73 (sau Mốc 2) |
| Ước lượng | Tầng 1: ABI viết tay, hai xưởng, `/config` 3 giờ; `deploy-local.ts` 1,5 giờ; indexer 4 giờ; nhận loại két 2 giờ; relayer, yêu cầu chi 2 giờ; loại quỹ 2 giờ; thông báo O16 4 giờ; T-73 0,5 giờ. Tổng khoảng 19 giờ. Tầng 2: phần máy chủ của B6 3–4 giờ, M1 + M2 4 giờ, lịch sử cho người ngoài 0,5–1 giờ |
| Nếu phải cắt | Chỉ người điều phối quyết; session không tự cắt. Tham khảo §6.1 mục 10: bỏ N-08, rồi N-01; giữ N-03, N-04. KHÔNG bỏ hai xưởng, indexer, nhận loại két, `deploy-local.ts` |

### S4 — Màn hình

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s4`, `feat/web-shared-fund-screens` |
| Tầng | Tầng 1: luồng demo chính, B5, 3 loại quỹ demo, chuông O16, đồng hồ đếm ngược. Tầng 2: B6 (phần giao diện), M1, M2, L1 phần 2, R-73, chế độ tối, lưới thẻ, lịch sử cho người ngoài, chăm chút |
| Mục tiêu | Các màn hình ở [05](05-app.md) cho quỹ `SharedFund`, giữ màn hình quỹ cũ chạy được (phao). Loại quỹ và bộ màu. Thành phần UI dùng chung theo `dfund-gardens-ui.html`. Chuông thông báo |
| Được sửa | Các file của S4 ở §3 |
| Dựa vào | [05](05-app.md) toàn bộ, nhất là SC-08 (đồng hồ đếm ngược) và SC-14 (chuông); [03](03-contract.md) §4.1 (ánh xạ trạng thái), §5.3 (`previewExit`), §7 (hàm), §9 (thông điệp lỗi); [02](02-rules.md) R-26, R-65, R-72, R-73, R-75, R-80…R-82 |
| Thứ tự | (1) Thành phần dùng chung và bộ màu cho 3 loại quỹ demo. (2) Màn hình đọc dữ liệu từ ABI viết tay của S3, thử trên chuỗi trống của worktree sau khi S1 có bản build. (3) Tạo quỹ: câu hỏi chọn mẫu, chọn loại quỹ, chính sách gợi ý. (4) Trang quỹ: hai ngăn, phần của bạn, góp, ủng hộ, rời quỹ. (5) Đề xuất, bỏ phiếu, phủ quyết, đồng hồ đếm ngược theo giờ thật (`Date.now()` so với `executableAt` từ két; trước khi ký đọc `state(id)` với blockTag `pending`, R-81), thực thi, giải thể, nhận phần. (6) Chặn kiểm chứng tự động cho `SharedFund` (R-75): ẩn nút ở trang quỹ; trang `/audit` hiện "Chưa hỗ trợ"; danh sách chọn quỹ đánh dấu quỹ `SharedFund`. (7) Chuông thông báo, hỏi lại mỗi 30 giây (SC-14). Tầng 2: theo thứ tự §4.2 |
| Xong khi | `pnpm --filter @dfund/web typecheck`, `lint`, `test`, `build` qua; kịch bản [08](08-demo.md) bấm được trọn ở bàn tích hợp; quỹ CLB cũ vẫn mở, góp, bỏ phiếu được |
| Phụ thuộc | ABI viết tay của S3; két thật của S1 (Mốc 2); `App.tsx` của S2 (rebase); API thông báo của S3 |
| Ước lượng | Tầng 1: tạo quỹ 4 giờ; trang quỹ và ánh xạ trạng thái 4 giờ; góp, ủng hộ, rời quỹ 4 giờ; đề xuất, đếm ngược, giải thể, nhận phần 5 giờ; 3 loại quỹ demo và bộ màu sáng/tối 3 giờ; hộp xác nhận 2 giờ; chặn `/audit` cho `SharedFund` 1,5 giờ; chuông 3 giờ. Tổng khoảng 26,5 giờ. Tầng 2: §4.2 |
| Nếu phải cắt | Chỉ người điều phối quyết; session không tự cắt. KHÔNG bỏ góp, ủng hộ, rời quỹ, đề xuất, thực thi, đồng hồ đếm ngược, B5. Tham khảo §6.1 cho tầng 2 |

### S5 — Dữ liệu mẫu, triển khai, tập demo

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s5`, `feat/infra-demo-seed` |
| Tầng | Tầng 1: làm mới bàn tích hợp, dữ liệu mẫu 3 loại quỹ demo, tập demo, video. Tầng 2: B1, dữ liệu mẫu 5 loại còn lại |
| Mục tiêu | Dữ liệu mẫu: 1–2 quỹ cho mỗi loại, tên giả. Tài khoản mẫu do script seed tạo, mật khẩu nằm trong `.demo/seed/` ([04](04-wallet-auth.md) §11). Tập kịch bản demo, quay video dự phòng. Tầng 2, B1: triển khai `SharedFundFactory` lên Base Sepolia, tạo một quỹ mẫu, verify mã |
| Được sửa | `apps/backend/src/demoSeed.ts`, `apps/backend/scripts/prepare-demo-seed.ts` (sau S2), `apps/backend/scripts/deploy.ts`, `preflight.ts`, `verify-public.ts` |
| Dựa vào | [05](05-app.md) §4.4 (dữ liệu mẫu); [04](04-wallet-auth.md) §11 (làm mới); [08](08-demo.md); [06](06-gap.md) GAP-20 |
| Luật riêng | Chỉ testnet và máy cục bộ. KHÔNG BAO GIỜ triển khai lên mainnet. Không ghi khóa thật vào repo. Tên quỹ mẫu không dùng tên trường hay tổ chức có thật |
| Xong khi | Bàn tích hợp có dữ liệu mẫu cho các loại quỹ của tầng đang làm; kịch bản [08](08-demo.md) chạy trọn hai lần liên tiếp; video dự phòng đã quay. Tầng 2: B1 có địa chỉ xưởng và link explorer đã verify, hoặc ghi rõ "chưa làm" |
| Phụ thuộc | S2 cho chỗ ghi `password_hash`; S3 cho loại quỹ và `deploy-local.ts`; S1 (Mốc 2) cho quỹ `SharedFund` mẫu và B1 |
| Ước lượng | Tầng 1: làm mới và dữ liệu mẫu 3 loại 3 giờ; tập demo 4 giờ; video 1 giờ. Tổng khoảng 8 giờ. Tầng 2: B1 4 giờ; dữ liệu mẫu 5 loại còn lại 2 giờ |
| Nếu phải cắt | Chỉ người điều phối quyết; session không tự cắt. Tham khảo §6.1 mục 9: bỏ B1, ghi rõ trong slide giới hạn. KHÔNG bỏ tập demo |

### Người điều phối (O10)

Người giữ thiết kế làm cả năm luồng. Người điều phối KHÔNG viết code trong session. Việc của người điều phối:

1. Tạo worktree (§2.2), đưa phiếu cho session, mở session theo thứ tự ở §8, tối đa 3 session cùng lúc.
2. Đọc mỗi PR trước khi merge: test có output thật, khớp chỗ nối ở 03/04/05, tự giải thích được (§7).
3. Merge theo thứ tự ở §3. Báo các session bị ảnh hưởng rebase.
4. Quyết cắt việc khi cần, tham khảo §6.1. Session không tự cắt.
5. Sửa tài liệu khi session báo chỗ nối sai (§2.1 luật 6).

Nếu người giữ code demo giúp được, chia lại sau. Đề xuất: người đó nhận S5 (hiểu hạ tầng demo hiện có), hoặc đọc PR của S1 đối chiếu [03](03-contract.md) §11.

---

## 6. Luật dừng và chế độ phao

**Không có hạn cho từng giai đoạn.**
- Mốc 1–4 qua khi đủ điều kiện (§1). Việc chưa xong thì làm tiếp. Cắt việc chỉ khi người điều phối quyết (§6.1).
- Gặp lỗi chặn thì quay về commit gần nhất trên `demo` đã chạy trọn kịch bản [08](08-demo.md) (§2.1 luật 8).
- Luồng CLB cũ là phao (D5): nó luôn chạy, vì két cũ không bị sửa.

**Sao lưu trước việc rủi ro.** Trước mỗi việc dưới đây, sao lưu `.demo/` của bàn tích hợp vào một thư mục **nằm trong** `.demo/`, ghi ngày giờ vào tên, ví dụ `.demo/backups/2026-12-09-1400/`. Chép mọi thứ trong `.demo/` trừ chính thư mục `backups/`. KHÔNG ĐƯỢC đặt bản sao lưu cạnh `.demo/` (ví dụ `.demo-0912/`): git chỉ bỏ qua đúng `.demo/` (`.gitignore:12`), mà bản sao lưu chứa dữ liệu nhạy cảm (mật khẩu tài khoản mẫu ở `.demo/seed/`, mật khẩu `demo_a`, `demo_b`, `demo_c` ở `.demo/demo-accounts.json` ([08](08-demo.md) §1), `authKey` thô trước A2; [04](04-wallet-auth.md) §2.4). KHÔNG ĐƯỢC chia sẻ hay commit bản sao lưu:
- mỗi lần chạy `pnpm demo:reset` (§2.3);
- lần đầu chạy code A2;
- Mốc 3, Mốc 4, Mốc 5.

**Giữ bản sao lưu tới sau buổi demo 15/12 (O5).** KHÔNG ĐƯỢC xóa bản sao lưu nào trước buổi demo: đó là đường quay về nếu dữ liệu mới có vấn đề. Ví dụ: chuỗi cũ của bàn tích hợp có 1.920 giao dịch ([06](06-gap.md) F13); script seed chỉ tạo lại dữ liệu mẫu mới, không dựng lại được chuỗi đó. Sau buổi demo, xóa các bản sao lưu.

**Quay video dự phòng.** Quay một lần trọn luồng hiện có trước khi gộp thay đổi lớn đầu tiên. Quay lại sau Mốc 3, và sau Mốc 5.

**Quyết định chế độ phao.**
1. **Mốc 3:** chạy kịch bản [08](08-demo.md) trên `SharedFund` ở bàn tích hợp. Ghi lại lỗi nếu có.
2. **Mốc 5 (Chủ Nhật 13/12, 18:00):** chạy lại hai lần liên tiếp, từ bản sẽ demo.
   - Cả hai lần trọn, không lỗi: **không bật** phao. Vẫn chuẩn bị sẵn một quỹ CLB cũ ([README](README.md) §4, lớp 1).
   - Một lần hỏng: đặt `FALLBACK_MODE=1` ([05](05-app.md) §2.7), tập kịch bản bằng luồng CLB cũ, và chỉ trình bày phần `SharedFund` đã chạy được.
3. **Trong lúc demo:** một bước trên `SharedFund` hỏng thì chuyển sang quỹ CLB cũ đã chuẩn bị, không khởi động lại.

### 6.1 Danh sách cắt có thứ tự

**Chỉ để tham khảo.** Session KHÔNG tự cắt việc; chỉ người điều phối quyết. Khi người điều phối quyết cắt, NÊN cắt **từ mục 1 trở xuống**: chưa cắt mục trên thì không cắt mục dưới.

| Thứ tự | Cắt gì | Tầng | Ghi chú |
|---|---|---|---|
| 1 | Toàn bộ tầng 3 (email, Google) | 3 | — |
| 2 | A6: tạo tài khoản chỉ bằng MetaMask | 2 | — |
| 3 | Chăm chút giao diện, chế độ tối, lưới thẻ cộng đồng, lịch sử cho người ngoài | 2 | — |
| 4 | Cảnh báo R-73 | 2 | Nói miệng khi demo |
| 5 | L1 còn 3 loại quỹ dùng trong demo | 2 | 5 loại còn lại để trống |
| 6 | M1, M2 | 2 | — |
| 7 | B6: `/audit` cho `SharedFund` | 2 | Giữ "Chưa hỗ trợ" (R-75) |
| 8 | A5, rồi A3 (MetaMask) | 2 | A4 (xuất chìa) vẫn chứng minh được "chìa là của bạn" |
| 9 | B1 Base Sepolia | 2 | Ghi rõ "chưa làm" trong slide giới hạn |
| 10 | Trong chuông O16: bỏ N-08, rồi N-01. Giữ N-03, N-04 | 1 | N-04 nối với đồng hồ đếm ngược trong cảnh demo |
| 11 | K5: hạn thực thi | 1 | **Chỉ trước Mốc 2** (đổi két) |
| 12 | O2 chuyển sang phương án (b) ([03](03-contract.md) §6) | 1 | **Chỉ trước Mốc 2** (đổi két) |
| 13 | K6: giải thể | 1 | Trước Mốc 2: bỏ khỏi két. Sau Mốc 2: chỉ ẩn trên giao diện |
| 14 | Bật `FALLBACK_MODE=1` | — | Cách cuối cùng, quyết ở Mốc 5 (§6) |

**KHÔNG ĐƯỢC cắt:** luồng demo chính ở [08](08-demo.md); K1–K4; A2; B2–B5, gồm cả Slither và `forge lint`; đồng hồ đếm ngược.

---

## 7. Một việc chỉ tính là xong khi

1. **Test qua hết, có output thật** dán trong PR. Không tắt test hỏng. Không nói "đã qua" khi chưa chạy.
2. **Luồng demo vẫn chạy trọn** ở bàn tích hợp sau khi gộp.
3. **Người phụ trách tự giải thích được bằng lời của mình**: việc đó làm gì, vì sao đúng, chưa kiểm gì.

Mô tả PR ghi rõ: đã kiểm gì, chưa kiểm gì, cách kiểm lại. Nhánh và commit theo `main:docs/02-conventions.md`. Phạm vi commit hợp lệ hôm nay: `contracts`, `backend`, `web`, `shared`, `infra`, `deps`. Commitlint từ chối phạm vi khác.

---

## 8. Thứ tự làm

Không có ngày cho từng đợt. Một đợt kết thúc khi đạt mốc ghi ở tên đợt. Trong một đợt, NÊN chạy tối đa 3 session cùng lúc; ô ghi "mở khi …" là session chỉ mở khi một session khác đã đóng. Ô trống là session đó không chạy. Cột cuối là các **điểm dừng** của người điều phối: lúc đó các session đang chờ đọc dừng lại, người điều phối đọc, gộp, và báo rebase.

| Đợt | S1 két | S2 ví | S3 máy chủ | S4 màn hình | S5 dữ liệu, demo | Người điều phối: dừng để đọc, gộp |
|---|---|---|---|---|---|---|
| **Đợt 1: từ Mốc 1** | Khung két, đo T-74. Test ca lỗi T-01…T-41 | Mật mã trình duyệt; `/auth/salt`; tạo và mở hộp chìa | ABI viết tay (việc đầu tiên); `deploy-local.ts`; hai xưởng; `/config` | | | Đọc khung két và số T-74. Đọc ABI viết tay. Đọc test ca lỗi của S1 đối chiếu [03](03-contract.md) §11 |
| **Đợt 2: tới Mốc 2** | Két qua T-01…T-69, T-75…T-77; đo lại T-74; gửi ABI → **Mốc 2** | Đăng ký, đăng nhập, mở khóa đầu-cuối; A4 xuất chìa. Gộp, rồi đóng session | Indexer event mới; nhận loại két; relayer chỉ cho quỹ cũ; máy chủ thông báo O16 | Mở khi S2 đóng: thành phần dùng chung, bộ màu 3 loại demo, khung trang quỹ (từ ABI viết tay); tạo quỹ; góp, ủng hộ, rời quỹ | | Đọc và gộp S2 trước S4. Đọc mã két. **Mốc 2:** gộp S1; S3 thay ABI viết tay bằng ABI thật; quyết mục cắt 11–13 nếu cần |
| **Đợt 3: tới Mốc 3** | Bất biến T-70, T-71; gas (B2); Slither và `forge lint` (B3); độ phủ. Gộp, rồi đóng session | | Yêu cầu chi cho `SharedFund`; loại quỹ; T-73 | Đề xuất, phủ quyết, đếm ngược, thực thi, giải thể, nhận phần; chặn `/audit` cho két mới; chuông O16 | Mở khi S1 đóng: sao lưu, `demo:reset`, dữ liệu mẫu 3 loại demo; tập demo lần 1 | Gộp S3, rồi S4; làm mới bàn tích hợp. **Mốc 3:** chạy kịch bản [08](08-demo.md); quay lại video |
| **Đợt 4: tới Mốc 4 (tầng 2)** | Chỉ sửa két nếu là lỗi chặn demo, và cả hai thành viên đồng ý | A3, rồi A5, rồi A6 (làm cuối) | B6, M1, M2 phần máy chủ; lịch sử cho người ngoài | B6, M1, M2 phần giao diện; L1 phần 2; R-73; chế độ tối; lưới thẻ cộng đồng; chăm chút (tối đa 4 giờ) | B1 lên Base Sepolia; dữ liệu mẫu 5 loại còn lại; tập demo lần 2 | Chọn tối đa 3 session theo thứ tự §4.2. Đọc, gộp từng PR. **Mốc 4:** quyết có làm tầng 3 không |
| **Đợt 5: tới Mốc 5 (Chủ Nhật 13/12, 18:00)** | | | Tầng 3 nếu người điều phối quyết làm (§4.3); sửa lỗi | Sửa lỗi | Tập demo hai lần liên tiếp; quay lại video | Viết ADR tầng 3 nếu làm. **Mốc 5:** tag `demo-1512-rc`; quyết phao. Ngay sau đó: tạo QD1 ([08](08-demo.md) §2) |
| **Thứ Ba 15/12** | Demo | | | | | |

Mốc 5 có giờ cố định. Tới giờ đó, bản demo lấy từ commit mới nhất trên `demo` đã chạy trọn kịch bản [08](08-demo.md) (§2.1 luật 8); việc nào chưa gộp thì không vào bản demo.

Sửa két sau Mốc 2 làm đổi ABI. Nếu buộc phải sửa, người điều phối PHẢI báo S3 và S4 ngay để kiểm lại.

---

## 9. Việc tài liệu sau khi code chạy

Sau 15/12, khi `demo` đã gộp vào `main` (D10), người điều phối viết **một ADR đưa các quyết định O1–O16 vào `docs/` trên `main`**, kèm sửa các BR-, INV- liên quan (ví dụ BR-23, INV-39 theo O15; `45` theo O16). Sau bước này chỉ còn **một bộ luật**: `docs/` trên `main`. Chi tiết và thứ tự: [06](06-gap.md) §4 dòng 7.

---

## 10. Trạng thái tuần

Người điều phối ghi trạng thái ở đây, kèm ngày. Lần cập nhật sau thêm một mục con mới ở cuối, không sửa mục cũ.

### 10.1 Ngày 9/12/2026

| Mục | Trạng thái |
|---|---|
| Code | Code S1–S5 đã lên nhánh `docs/plan-1112` (§2.1 luật 10): `58c0195` (S1), `b8fd172` (S3), `9c90534` (S2), `2c7397f` (S4), `8ff0677` và `545b5c3` (S5), `8d07f64` (sửa giao diện). **Chưa đạt Mốc 2** |
| Ai đang làm gì | Người giữ code demo: sửa 6 lỗi từ review, cùng câu giải thích hai ngăn ([05](05-app.md) SC-03) và mức chính sách chọn sẵn theo mẫu (O14, [05](05-app.md) SC-02). Ba session AI: CI, két, tài liệu. Một session AI review |
| CI | **Đỏ** vì test e2e cũ từ nhánh `demo`: job `ui` của PR #3 hỏng ở `apps/web/e2e/auth.test.mjs:80`. Lượt CI ngày 7/12, trước khi code S1–S5 vào nhánh, đã hỏng ở đúng dòng này. Nguyên nhân đã xác nhận ngày 9/12, gồm 5 chỗ test không khớp với thư viện và giao diện hiện tại: (1) test dùng tùy chọn `clickCount` (`auth.test.mjs:61`, `:76`), còn puppeteer-core 25.12.0 dùng `count`; (2) test chờ đúng 5 mục menu (`:86`), còn menu nay có thêm Notifications (`apps/web/src/components/Layout.tsx:83`); (3) form tạo quỹ nay chọn sẵn mẫu Nhóm bạn (`apps/web/src/pages/Home.tsx:304`); (4) câu lỗi khi mở khóa đã đổi; (5) ô tên đăng nhập trống sau khi tải lại trang |

### 10.2 Ngày 13/12/2026

| Mục | Trạng thái |
|---|---|
| Mốc 5 | Dời sang **Chủ Nhật 13/12/2026, 18:00** (người điều phối, ngày 12/12). Sau mốc: gộp `demo` vào `main` (D10; [06](06-gap.md) §4) |
| Code đã gộp vào `demo` | Ngày 12/12/2026: PR #20 (A3), #21 (B1 script), #22 (A5), #23 (B6), #25 (A6), #26 (R-73), #27 (A7), #28 (trang cộng đồng), #29 (MetaMask đổi tài khoản), #30 (M1), #31 (tài liệu: D10, D2), #32 (challenge theo nonce). Đầu `demo`: `76c769d` |
| Còn mở | PR #24 (bản công khai: Cloudflare Pages, Render, Supabase; ADR-014). PR #34 (sửa lỗi CI dưới đây). PR #33 (README cho người đọc môn học). PR tài liệu này. PR gộp `demo` vào `main` (nháp, làm mới sau Mốc 5) |
| ADR | ADR-014 (bản công khai): hai thành viên duyệt ngày 13/12/2026, theo người điều phối báo. File ADR nằm trong PR #24; dòng trạng thái và nhật ký của file PHẢI sửa trên nhánh của PR đó. ADR-013 (Google): vẫn PROPOSED |
| CI | CI chỉ chạy cho PR và cho lần push vào `main` (`.github/workflows/ci.yml:3–6`), nên không có lượt riêng cho `demo`. Lượt cuối của PR #28 (`3159c7c`) qua. Hai lượt chạy trên nền `76c769d` (PR #24 và PR #33, ngày 12/12) **hỏng ở job `ui`**, bộ `v2`: trang `/fund/…/proposal/0` ở bề rộng 1366 px, hộp xác nhận bị `HEADER.workspace-sidebar` che (`apps/web/e2e/helpers.mjs:134`, gọi từ `apps/web/e2e/v2.test.mjs:52`, `:310`). PR #33 chỉ đổi `README.md`, nên lỗi nằm ở code `demo` sau khi gộp nhiều PR, không do PR đó. PR #34 (`fix/web-confirm-above-sidebar`, còn mở) sửa lỗi này |
| Còn phải làm trước demo | Gộp PR #34 và kiểm CI xanh lại. Tập kịch bản [08](08-demo.md) hai lần liên tiếp; tạo QD1 sau Mốc 5 ([08](08-demo.md) §2). Gộp `demo` vào `main` và đặt tag `demo-1512-rc`. Nếu làm bản công khai: duyệt và gộp PR #24, triển khai thật lên Base Sepolia, điền địa chỉ xưởng và link Basescan ([08](08-demo.md) §6 mục 4) |
| Chưa kiểm | MetaMask thật và tài khoản Google thật (test giao diện dùng ví và Google giả lập). Chế độ tối. Triển khai Base Sepolia thật |

### 10.3 Ngày 13/12/2026, sau Mốc 5

| Mục | Trạng thái |
|---|---|
| Code đã gộp vào `demo` | Sau mục 10.2: PR #24 (bản công khai, ADR-014), #33 (README), #34 (hộp xác nhận nằm trên thanh bên), #35 (tài liệu), #36 (chế độ tối), #37 (giao diện), #39 (ghi địa chỉ Base Sepolia), #40 (gập danh sách dài, huy hiệu chưa đọc), #41 (build Render, mỗi lần faucet cho 0,0001 ETH), #42 (chấp nhận quỹ tạo từ tài khoản EIP-7702; indexer đọc log 200 khối mỗi lần), #43 (tên đăng nhập cho tài khoản chỉ dùng MetaMask), #44 (chấp nhận quỹ tạo qua giao dịch MetaMask chuyển tiếp). Đầu `demo`: `cda5295` |
| Còn mở | PR #45 (trang `/audit` đọc log 200 khối mỗi lần). PR tài liệu này. PR #38 (gộp `demo` vào `main`; làm mới lần cuối sau khi #45 và PR này gộp) |
| Bản công khai | Web: <https://dfund.pages.dev> (Cloudflare Pages, deploy bằng tay). API: Render, tự deploy khi nhánh nó theo dõi có commit mới (#41). CSDL: Supabase. Contract trên Base Sepolia (chain 84532), verify trên Basescan và Sourcify; địa chỉ ở `deployments/base-sepolia.json`. `deploy:verify` qua 4/4 |
| Giới hạn RPC | `https://sepolia.base.org` từ chối `eth_getLogs` khi khoảng khối dài hơn 200 (đo ngày 13/12/2026: 200 khối qua, 201 khối hỏng). Indexer (#42) và `/audit` (#45) đọc 200 khối mỗi lần |
| ADR | ADR-014: DECIDED (#24). ADR-013 (Google): vẫn PROPOSED |
| CI | Lượt cuối của #24, #33, #35, #39, #41–#45 và #38 (`79fddf7`) xanh cả `check` và `ui` |
| Tag | Không đặt `pre-1112` ([06](06-gap.md) §4 bước 1): `main` cũ vẫn tìm lại được qua cha thứ nhất của commit merge #38. `demo-1512-rc` đặt lên commit merge đó |
| Còn phải làm trước demo | Gộp #45, deploy lại Pages. Tập kịch bản [08](08-demo.md) hai lần. Làm mới #38 rồi gộp; đặt tag `demo-1512-rc`; chuyển Blueprint Render sang `main`; deploy Pages từ `main`; chạy lại `deploy:verify`. Nạp ETH cho ví faucet tới khoảng 0,002 ETH (ngày 13/12: 0,0012 ETH) |
| Chưa kiểm | Nút "Finish activation" trên web cho quỹ tạo qua MetaMask chuyển tiếp, sau #44 (backend đã chấp nhận giao dịch thật đó). Kịch bản [08](08-demo.md) trên bản công khai |
