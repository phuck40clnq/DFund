# 07 — Kế hoạch 4 ngày và phiếu giao việc

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Bản nháp. Ai làm luồng nào: **CHỜ CHỐT O10**. Giờ khóa code: **CHỜ CHỐT** (D8) |
| Phạm vi | Thứ Hai 7/12 – thứ Năm 10/12/2026 code; thứ Sáu 11/12 demo |
| Liên quan | [README](README.md) (D, O, phạm vi K/A/B/M), [03](03-contract.md) (chỗ nối két), [04](04-wallet-auth.md) (chỗ nối ví), [05](05-app.md) (máy chủ, màn hình), [06](06-gap.md) §4 (gộp vào `main`) |

Tài liệu này chia việc thành 5 luồng (S1–S5). Mỗi luồng chạy trong **một session riêng**, trên **một git worktree riêng** (một thư mục riêng), trên **một nhánh riêng**, với **một danh sách file được sửa**. Mỗi luồng có một **phiếu giao việc** (§5). Người phụ trách đưa phiếu đó cho AI của mình.

---

## 1. Các mốc

| Mốc | Khi | Điều kiện qua mốc | Ai quyết |
|---|---|---|---|
| Mốc 0. Chốt điểm mở | Thứ Hai 7/12, trước khi S1 bắt đầu | O1–O15 có câu trả lời. Ít nhất: O1, O2, O3, O4, O6, O7, O8, O15 cho chỗ nối két; O9 cho chỗ nối ví. O15 muộn nhất trước Mốc 2, vì nó đổi kết quả mong đợi của T-61, T-75…T-77 ([03](03-contract.md) §5.1). Người viết đổi nhãn thành ĐÃ CHỐT và cập nhật các file | Hai thành viên |
| Mốc 1. Bắt đầu | Ngay sau Mốc 0 | PR #3 (bộ tài liệu này) được hai thành viên đọc và **merge vào `demo`**, để mọi worktree có tài liệu. Rồi đặt tag `pre-1112` lên `demo` | Người giữ code demo |
| Mốc 2. Khóa ABI | **Tối thứ Ba 8/12, 21:00** | `SharedFund` qua mọi test ở [03](03-contract.md) §11.1–§11.4; ABI thật khớp ABI viết tay của S3. Sau mốc này **không đổi két** nữa. Quyết K7 và O15 phải xong **trước** mốc này | Người giữ két, người giữ S3 |
| Mốc 3. Đủ tính năng | **Tối thứ Tư 9/12, 21:00** | Kịch bản demo ([08](08-demo.md)) chạy trọn trên `SharedFund` ở bản checkout tích hợp. Mọi mục **Phải có** ở [README](README.md) §6 xong hoặc đã bị cắt theo luật dừng | Hai thành viên |
| Mốc 4. Khóa code | Thứ Năm 10/12. Đề xuất **12:00**; muộn nhất 21:00 (**CHỜ CHỐT**, D8) | Quyết bật hay không bật chế độ phao (§6). Đặt tag `demo-1112-rc` | Hai thành viên |
| Mốc 5. Demo | Thứ Sáu 11/12 | Chạy từ tag `demo-1112-rc` | — |

Thứ Năm dành cho: việc "thêm nếu dư sức" (§4), sửa lỗi, tập demo. Không bắt đầu tính năng Phải có hay Nên có nào mới vào thứ Năm.

---

## 2. Làm việc song song bằng worktree

### 2.1 Luật

1. Tối đa **5 session** chạy cùng lúc, mỗi luồng một session.
2. Mỗi session có worktree riêng, nhánh riêng tách từ tag `pre-1112`, và danh sách file được sửa riêng (§3).
3. **S1 là đường găng.** Chỉ **một** session sửa `contracts/`. Test két và mã két nằm trong cùng session đó.
4. Không hai session cùng sửa một file, trừ các file ở §3 có ghi rõ phần được sửa và thứ tự gộp.
5. Gộp vào `demo` bằng PR. Con người merge, AI không merge. PR chỉ được merge khi đủ ba điều kiện "xong" ở §7.
6. Không session nào sửa `docs/plan-1112/`. Thấy chỗ nối sai thì báo người biên tập tài liệu; người đó sửa và báo lại mọi luồng.

### 2.2 Tạo một worktree (làm một lần cho mỗi luồng)

1. Ở bản checkout chính: `git fetch origin`, rồi `git worktree add ../DFund-s1 -b feat/contracts-shared-fund pre-1112`. Tên thư mục và nhánh cho từng luồng: §5.
2. Trong thư mục mới: `git submodule update --init --recursive`. Thư viện két `contracts/lib/forge-std` và `contracts/lib/openzeppelin-contracts` là submodule (`.gitmodules`), worktree mới chưa có.
3. `pnpm install`. pnpm dùng chung kho gói, nên nhanh.
4. **Chép tay** `CLAUDE.md` và thư mục `.claude/` từ bản checkout chính sang. Hai thứ này là file local-only, không có trong git. Thiếu chúng thì AI trong worktree không biết luật của dự án. KHÔNG commit chúng.
5. Mở session AI **trong thư mục worktree**, đưa phiếu giao việc ở §5.

### 2.3 Chạy demo khi có nhiều worktree

- `pnpm demo` dùng cổng cố định 8545, 3001, 5173 và từ chối chạy khi cổng bận (`scripts/demo.mjs:130–132`). Vì vậy **cả máy chỉ chạy được một demo một lúc**.
- `.demo/` (ảnh chụp chuỗi, CSDL, dữ liệu mẫu) và `deployments/local.json` không nằm trong git (`.gitignore:12–13`). Worktree mới chạy `pnpm demo` sẽ được **một chuỗi trống mới**, không có dữ liệu mẫu. Như vậy là đủ để thử luồng của mình.
- Dữ liệu mẫu thật chỉ nằm ở **bản checkout chính**, gọi là **bàn tích hợp**. Chỉ bàn tích hợp chạy kịch bản demo đầy đủ.
- Test đơn vị (`forge test`, `pnpm --filter … test`) không dùng cổng, nên chạy song song được.
- KHÔNG ĐƯỢC chạy `pnpm demo:reset` ở bàn tích hợp khi chưa sao lưu `.demo/`.

---

## 3. File dùng chung: ai giữ

| File | Chủ | Người khác được sửa gì | Thứ tự gộp |
|---|---|---|---|
| `contracts/**` | S1 | Không ai | — |
| `packages/shared/src/sharedFund.ts` (mới: `sharedFundAbi`, `sharedFactoryAbi`) | S3 | S1 gửi ABI thật ở Mốc 2; S3 cập nhật | S3 gộp bản viết tay ngày thứ Hai |
| `packages/shared/src/abi.ts` (ABI lỗi chung), `format.ts` (chính sách gợi ý), `themes.ts` (mới: mã loại quỹ, [05](05-app.md) §4.1), các file khác trong `packages/shared` | S3 | S4 cần gì thì nhờ S3 | — |
| `apps/backend/src/db.ts` | S3 | S2 chỉ sửa định nghĩa `password_accounts` và `challenges` | S2 trước, S3 sau |
| `apps/backend/src/index.ts`, `chain.ts`, `indexer.ts`, `drafts.ts`, `requests.ts`, `relayer.ts`, route mới (mục tiêu, thông báo, loại quỹ) | S3 | Không ai | — |
| `apps/backend/src/auth.ts`, `passwords.ts`, `testWalletAuth.ts`, `helpers.ts` | S2 | Không ai | — |
| `apps/backend/src/demoSeed.ts`, `apps/backend/scripts/prepare-demo-seed.ts` | S5 | S2 chỉ sửa chỗ ghi `password_hash` (`demoSeed.ts:142–150`, [04](04-wallet-auth.md) §2.4) | S2 trước, S5 sau |
| `scripts/demo.mjs`, `apps/backend/scripts/deploy-shared-local.ts` (mới), `apps/backend/package.json` | S3 | Không ai | — |
| `apps/backend/scripts/deploy.ts`, `preflight.ts`, `verify-public.ts` (B1) | S5 | Không ai | Sau Mốc 2 |
| `apps/web/src/App.tsx`, router | S4 | S2 chỉ sửa các chỗ gọi đăng ký, đăng nhập, mở khóa, tối đa khoảng 20 dòng. Logic mới của S2 đặt trong file mới | S2 trước, S4 rebase |
| `apps/web/src/accountWallet.ts`, `components/UnlockWallet.tsx`, `credentialValidation.ts`, file mới cho mật mã trình duyệt | S2 | Không ai | — |
| `apps/web/package.json`, `pnpm-lock.yaml` | S2 (thêm `@noble/hashes`, `@noble/ciphers`, [06](06-gap.md) GAP-26) | Không luồng nào khác thêm thư viện tới 11/12 | — |
| `apps/web/src/chain.ts`, `pages/**`, các component khác, `App.css` | S4 | Không ai | — |
| `docs/plan-1112/**` | Người biên tập tài liệu | Không session nào | — |

Không có thư mục migration riêng: lược đồ CSDL nằm trong `apps/backend/src/db.ts` ([06](06-gap.md) GAP-17).

---

## 4. Việc theo mức, và nhóm "thêm nếu dư sức"

Mức ưu tiên theo [README](README.md) §6. Luật cắt: làm từ trên xuống; tới mốc mà mục nào chưa xong thì bỏ mục đó (§6).

**Thêm nếu dư sức** (chỉ làm sau Mốc 3, chỉ gồm việc **ngoài két**):

| Việc | Luồng | Ước lượng thô |
|---|---|---|
| `/audit` cho `SharedFund` (thay cho "Chưa hỗ trợ", R-75) | S3 + S4 | 6–8 giờ |
| Cảnh báo khi người nhận khoản chi là người duyệt (R-73) | S4 | 1–2 giờ |
| Chế độ tối cho mọi màn hình | S4 | 3–4 giờ |
| Lưới thẻ quỹ và thanh "cần bạn" ngay trên trang cộng đồng ([05](05-app.md) SC-11, [06](06-gap.md) GAP-27) | S4 | 1,5–2 giờ |
| Người ngoài quỹ xem được tab lịch sử của quỹ `SharedFund` (hôm nay API trả 403, [05](05-app.md) SC-03) | S3 + S4 | 1–2 giờ |
| Chăm chút giao diện (khoảng cách, chữ, ảnh minh họa loại quỹ) | S4 | tùy |

**Việc trong két không nằm trong nhóm này.** Ví dụ chi cho nhiều người nhận (K7) làm đổi chỗ nối két. Nếu muốn làm K7, PHẢI quyết **trước Mốc 2**. Đề xuất: không làm (README §6).

---

## 5. Phiếu giao việc

Mỗi phiếu dùng được ngay làm lời giao việc cho AI. Đọc phiếu cùng [README](README.md), [02](02-rules.md) và các mục chỗ nối được ghi trong phiếu. Ước lượng là ước lượng thô, chưa đo.

### S1 — Két `SharedFund`

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s1`, `feat/contracts-shared-fund` |
| Mục tiêu | Viết test rồi viết két `SharedFund` + `SharedFundFactory` đúng [03](03-contract.md). Đo gas, kích thước, chạy Slither |
| Được sửa | `contracts/src/SharedFund.sol`, `contracts/src/SharedFundFactory.sol` (mới), `contracts/test/SharedFund*.t.sol` (mới) |
| KHÔNG ĐƯỢC sửa | `CommunityFund.sol`, `CommunityTreasury.sol`, `TreasuryFactory.sol`, `FundFactory.sol`, `TreasuryTestUSD.sol`, `TestUSD.sol`, test cũ, `contracts/foundry.toml` ([03](03-contract.md) §12.2: đổi thì `sourceHash` đổi) |
| Dựa vào | [03](03-contract.md) toàn bộ; quan trọng nhất §4 (trạng thái), §5 (công thức), §7–§9 (chỗ nối) |
| Thứ tự | (1) **Giờ đầu tiên: dựng khung két** (mọi biến, hàm thân rỗng, event, lỗi), `forge build`, **đo kích thước T-74** ([03](03-contract.md) §12.2). (2) Test ca lỗi T-01…T-41. (3) Mã két tới khi qua; đo lại T-74 sau mỗi nhóm hàm. (4) T-42…T-69, T-75…T-77 (theo phương án O15 đã chốt). (5) Gửi ABI cho S3 trước Mốc 2. (6) Bất biến T-70, T-71. (7) Gas (B2), Slither (B3), độ phủ |
| Xong khi | `pnpm test:contracts` (hoặc `forge test` trong `contracts/`) qua hết, gồm 73 test cũ; `pnpm lint:contracts` qua; T-73 in "Using existing treasury factory"; T-74 ≤ 24.576 byte; có bảng gas và kết quả Slither ghi đúng như [03](03-contract.md) §13. Dán output thật vào PR |
| Phụ thuộc | Không phụ thuộc luồng nào. S3, S4 phụ thuộc S1 ở Mốc 2 |
| Ước lượng | Test 8 giờ; mã két 8 giờ; bất biến 3 giờ; gas, kích thước, Slither 3 giờ. Tổng khoảng 22 giờ |
| Nếu trễ | Tới Mốc 2 mà chưa qua ca lỗi và luồng đúng: bỏ giải thể (K6, Nên có) trước, rồi bỏ hạn thực thi (K5). KHÔNG bỏ K1–K4 |

### S2 — Ví và tài khoản (A1, A2, A4)

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s2`, `feat/backend-browser-wallet` |
| Mục tiêu | Chìa tạo và mở trong trình duyệt; máy chủ chỉ cất hộp chìa và băm `authKey` (A2). Sau đó A4. **A3 và A5 (MetaMask) để sau 11/12** theo D2, trừ khi hai thành viên chốt khác. Nếu giữ A3, A3 chỉ xong khi có test máy chủ ký thử thách bằng một tài khoản viem và đăng nhập được ([04](04-wallet-auth.md)) |
| Được sửa | `apps/backend/src/auth.ts`, `passwords.ts`, `testWalletAuth.ts`, `helpers.ts`; phần `password_accounts`, `challenges` trong `db.ts`; chỗ ghi `password_hash` trong `demoSeed.ts`; `apps/web/src/accountWallet.ts`, `components/UnlockWallet.tsx`, `credentialValidation.ts`, file mới cho mật mã trình duyệt; chỗ gọi đăng nhập trong `App.tsx` (§3); test liên quan, gồm ba file test chèn thẳng vào `password_accounts` và phải ghi `hash_version` (`auth.test.ts`, `friendships.test.ts`, `fundFriendInvites.test.ts`; [04](04-wallet-auth.md) §2.4); `apps/web/package.json` (thêm `@noble/hashes`, `@noble/ciphers` đúng phiên bản trong lockfile, [06](06-gap.md) GAP-26) |
| Dựa vào | [04](04-wallet-auth.md) §2–§7, §10 (API), §11 (tài khoản cũ); [02](02-rules.md) R-60…R-69 |
| Trước khi chạy code A2 lần đầu ở bàn tích hợp | **PHẢI sao lưu `.demo/pgdata`** vào một thư mục **nằm trong** `.demo/`, ví dụ `.demo/pgdata-before-a2/`. Sau lệnh chuyển dạng băm, code ở tag cũ không đăng nhập được ai. Bản sao lưu chứa `authKey` thô của mọi tài khoản cũ: KHÔNG ĐƯỢC chia sẻ, KHÔNG ĐƯỢC commit, xóa khi không còn cần ([04](04-wallet-auth.md) §2.4 bước 1) |
| Xong khi | `pnpm --filter @dfund/backend test` và `pnpm --filter @dfund/web test` qua; mọi ô ở [04](04-wallet-auth.md) §13 có kết quả thật; `pnpm check` qua |
| Phụ thuộc | Không phụ thuộc S1. S4 rebase sau khi S2 gộp `App.tsx` |
| Ước lượng | Mật mã trình duyệt 3 giờ; máy chủ 4 giờ; chuyển dạng băm và dữ liệu mẫu 2 giờ; giao diện 4 giờ; A4 2 giờ; test 3 giờ. Tổng khoảng 18 giờ. Nếu hai thành viên chốt giữ A3: thêm 3 giờ |
| Nếu trễ | Bỏ A4 (Nên có). KHÔNG bỏ A2 |

### S3 — Máy chủ, indexer, API cho két mới

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s3`, `feat/backend-shared-fund-api` |
| Mục tiêu | Máy chủ nhận hai xưởng; ABI `SharedFund` trong `packages/shared`; indexer đọc event mới; API cho loại quỹ, mục tiêu góp, nhắc góp |
| Được sửa | Các file của S3 ở §3; script mới `apps/backend/scripts/deploy-shared-local.ts`; `scripts/demo.mjs` |
| Dựa vào | [03](03-contract.md) §1.3, §7.7 (nhận ra loại két), §8 (event), §9 (lỗi); [05](05-app.md) (hai xưởng, `/config`, dữ liệu APP, API, loại quỹ); [06](06-gap.md) GAP-14…GAP-16, GAP-21, GAP-22 |
| Thứ tự | (1) **Thứ Hai:** viết tay `sharedFundAbi` từ [03](03-contract.md) §7–§9 và gộp sớm, để S4 dùng ngay. (2) `deploy-shared-local.ts` dùng lại tUSD cũ, ghi `deployments/local-shared.json`, `demo.mjs` gọi sau `deploy:local`, biến `SHARED_FACTORY_ADDRESS`. (3) Hai xưởng trong `chain.ts`, `/config`, `FALLBACK_MODE`. (4) Nhận ra loại két bằng `sharedFundVersion()`. (5) Indexer giải mã **mọi** event `SharedFund` (F20). (6) Relayer chỉ cho quỹ cũ (R-74). (7) Luồng yêu cầu chi nhận `SharedFund` (R-76). (8) Loại quỹ, mục tiêu (M1), thông báo nhắc (M2). (9) Ở Mốc 2: thay ABI viết tay bằng ABI thật, so khác biệt |
| Xong khi | `pnpm --filter @dfund/backend test`, `pnpm --filter @dfund/shared test` qua; `pnpm test:local` (smoke) qua ở bàn tích hợp; tạo được một quỹ `SharedFund` qua bản nháp, indexer ghi đủ event của nó; `/config` trả đúng theo [05](05-app.md) |
| Phụ thuộc | Viết tay ABI theo [03](03-contract.md) nên không chờ S1. Cần két thật của S1 để chạy thử đầu-cuối (sau Mốc 2) |
| Ước lượng | ABI, script triển khai, hai xưởng, `/config`: 5 giờ (riêng script 2–3 giờ). Indexer 4 giờ. Nhận loại két 2 giờ. Relayer, yêu cầu chi 2 giờ. M1, M2: 4 giờ. **Loại quỹ: 2 giờ** (cột, kiểm giá trị, API). Tổng khoảng 19 giờ |
| Nếu trễ | Bỏ M1, rồi M2 (Có thì tốt). KHÔNG bỏ hai xưởng, indexer, nhận loại két |

### S4 — Màn hình

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s4`, `feat/web-shared-fund-screens` |
| Mục tiêu | Các màn hình ở [05](05-app.md) cho quỹ `SharedFund`, giữ màn hình quỹ cũ chạy được (phao). Loại quỹ và bộ màu. Thành phần UI dùng chung theo `dfund-gardens-ui.html` |
| Được sửa | Các file của S4 ở §3 |
| Dựa vào | [05](05-app.md) toàn bộ; [03](03-contract.md) §4.1 (ánh xạ trạng thái), §5.3 (`previewExit`), §7 (hàm), §9 (thông điệp lỗi); [02](02-rules.md) R-26, R-65, R-72, R-73, R-75 |
| Thứ tự | (1) Thành phần dùng chung và bộ màu. (2) Màn hình đọc dữ liệu từ ABI viết tay của S3, thử trên chuỗi trống của worktree sau khi S1 có bản build. (3) Tạo quỹ: câu hỏi chọn mẫu, chọn loại quỹ, chính sách gợi ý. (4) Trang quỹ: hai ngăn, phần của bạn, góp, ủng hộ, rời quỹ. (5) Đề xuất, bỏ phiếu, phủ quyết, đồng hồ đếm ngược, thực thi, giải thể, nhận phần. (6) Chặn kiểm chứng tự động cho `SharedFund` (R-75): ẩn nút ở trang quỹ; trang `/audit` gọi `sharedFundVersion()` và hiện "Chưa hỗ trợ"; danh sách chọn quỹ đánh dấu quỹ `SharedFund`. (7) M1, M2 |
| Xong khi | `pnpm --filter @dfund/web typecheck`, `lint`, `test`, `build` qua; kịch bản [08](08-demo.md) bấm được trọn ở bàn tích hợp; quỹ CLB cũ vẫn mở, góp, bỏ phiếu được |
| Phụ thuộc | ABI viết tay của S3 (thứ Hai); két thật của S1 (Mốc 2); `App.tsx` của S2 (rebase) |
| Ước lượng | Tạo quỹ 4 giờ; trang quỹ và ánh xạ trạng thái 4 giờ; góp, ủng hộ, rời quỹ 4 giờ; đề xuất, giải thể, nhận phần 5 giờ; **loại quỹ và 8 bộ màu sáng/tối: 5–6 giờ**; M1, M2 3 giờ; hộp xác nhận 2 giờ; chặn `/audit` cho `SharedFund` (nút, trang, danh sách chọn) 1,5 giờ. Tổng khoảng 29 giờ |
| Nếu trễ | Bỏ M1, M2; giảm bộ màu loại quỹ xuống 3 loại dùng trong demo. KHÔNG bỏ góp, ủng hộ, rời quỹ, đề xuất, thực thi |

### S5 — Dữ liệu mẫu, triển khai, tập demo

| Mục | Nội dung |
|---|---|
| Worktree, nhánh | `../DFund-s5`, `feat/infra-demo-seed` |
| Mục tiêu | Dữ liệu mẫu: 1–2 quỹ cho mỗi loại, tên giả. B1: triển khai `SharedFundFactory` lên Base Sepolia, tạo một quỹ mẫu, verify mã. Tập kịch bản demo, quay video dự phòng |
| Được sửa | `apps/backend/src/demoSeed.ts`, `apps/backend/scripts/prepare-demo-seed.ts` (sau S2), `apps/backend/scripts/deploy.ts`, `preflight.ts`, `verify-public.ts` |
| Dựa vào | [05](05-app.md) (loại quỹ, dữ liệu mẫu); [08](08-demo.md); [06](06-gap.md) GAP-20 |
| Luật riêng | Chỉ testnet và máy cục bộ. KHÔNG BAO GIỜ triển khai lên mainnet. Không ghi khóa thật vào repo. Tên quỹ mẫu không dùng tên trường hay tổ chức có thật |
| Xong khi | Bàn tích hợp có dữ liệu mẫu đủ loại; kịch bản [08](08-demo.md) chạy trọn hai lần liên tiếp; B1 có địa chỉ xưởng và link explorer đã verify, hoặc ghi rõ "chưa làm"; video dự phòng đã quay |
| Phụ thuộc | S1 (Mốc 2) cho B1; S3 cho loại quỹ; S2 cho chỗ ghi `password_hash` |
| Ước lượng | Dữ liệu mẫu theo loại 3 giờ; B1 4 giờ; tập demo 4 giờ; video 1 giờ. Tổng khoảng 12 giờ |
| Nếu trễ | Bỏ B1 (Nên có), ghi rõ trong slide giới hạn |

### Tổng ước lượng và người phụ trách (CHỜ CHỐT O10)

Cộng các luồng được khoảng 100 giờ. Hai người làm 4 ngày, mỗi ngày khoảng 10 giờ, được khoảng 80 giờ. Phần thiếu trông vào AI làm nhanh hơn ước lượng, và vào luật cắt. Vì vậy thứ tự mức ưu tiên là thật, không phải hình thức.

Đề xuất chia người:
- **Người giữ code demo:** S1 (đường găng, cần trọn sự chú ý) và S5 (hiểu hạ tầng demo hiện có).
- **Người giữ thiết kế:** S2, S3, S4. Đây là ba luồng làm theo đặc tả trong bộ này. Người này cũng đọc test của S1 đối chiếu [03](03-contract.md) §11, chỉ đọc, không sửa `contracts/`.

Phương án khác: người giữ code demo làm S1 + S3 (cùng hiểu code máy chủ), người giữ thiết kế làm S2 + S4 + S5. Hai thành viên chốt.

---

## 6. Luật dừng và chế độ phao

**Luật dừng.**
- Tới một mốc mà việc nào chưa xong thì **bỏ việc đó**, hoặc quay về tag gần nhất. Không cố gượng qua mốc.
- Luồng CLB cũ là phao (D5): nó luôn chạy, vì két cũ không bị sửa.

**Sao lưu trước việc rủi ro.** Trước mỗi việc dưới đây, sao lưu `.demo/` của bàn tích hợp vào một thư mục **nằm trong** `.demo/`, ghi ngày giờ vào tên, ví dụ `.demo/backups/2026-12-08-1400/`. Chép mọi thứ trong `.demo/` trừ chính thư mục `backups/`. KHÔNG ĐƯỢC đặt bản sao lưu cạnh `.demo/` (ví dụ `.demo-0812/`): git chỉ bỏ qua đúng `.demo/` (`.gitignore:12`), mà bản sao lưu chứa dữ liệu nhạy cảm (mật khẩu tài khoản mẫu ở `.demo/seed/`, `authKey` thô trước A2; [04](04-wallet-auth.md) §2.4). KHÔNG ĐƯỢC chia sẻ hay commit bản sao lưu:
- lần đầu chạy code A2 (chuyển dạng băm mật khẩu);
- lần đầu chạy `deploy-shared-local.ts`;
- Mốc 4.

**Quay video dự phòng.** Quay một lần trọn luồng hiện có trước khi gộp thay đổi lớn đầu tiên. Quay lại sau Mốc 3.

**Quyết định chế độ phao.**
1. **Tối thứ Tư (Mốc 3):** chạy kịch bản [08](08-demo.md) trên `SharedFund` ở bàn tích hợp. Ghi lại lỗi nếu có.
2. **Ở Mốc 4 (thứ Năm):** chạy lại hai lần liên tiếp, từ bản sẽ demo.
   - Cả hai lần trọn, không lỗi: **không bật** phao. Vẫn chuẩn bị sẵn một quỹ CLB cũ ([README](README.md) §4, lớp 1).
   - Một lần hỏng: đặt `FALLBACK_MODE=1` ([05](05-app.md)), tập kịch bản bằng luồng CLB cũ, và chỉ trình bày phần `SharedFund` đã chạy được.
3. **Trong lúc demo:** một bước trên `SharedFund` hỏng thì chuyển sang quỹ CLB cũ đã chuẩn bị, không khởi động lại.

---

## 7. Một việc chỉ tính là xong khi

1. **Test qua hết, có output thật** dán trong PR. Không tắt test hỏng. Không nói "đã qua" khi chưa chạy.
2. **Luồng demo vẫn chạy trọn** ở bàn tích hợp sau khi gộp.
3. **Người phụ trách tự giải thích được bằng lời của mình**: việc đó làm gì, vì sao đúng, chưa kiểm gì.

Mô tả PR ghi rõ: đã kiểm gì, chưa kiểm gì, cách kiểm lại. Nhánh và commit theo `main:docs/02-conventions.md`. Phạm vi commit hợp lệ hôm nay: `contracts`, `backend`, `web`, `shared`, `infra`, `deps`. Commitlint từ chối phạm vi khác.

---

## 8. Lịch theo ngày

| Ngày | S1 két | S2 ví | S3 máy chủ | S4 màn hình | S5 dữ liệu, demo |
|---|---|---|---|---|---|
| **Thứ Hai 7/12** | Mốc 0, Mốc 1. Giờ đầu: khung két và đo T-74. Test ca lỗi T-01…T-41 | Mật mã trình duyệt; `/auth/salt`; thử mở hộp chìa cũ | ABI viết tay (gộp sớm); `deploy-shared-local.ts`; hai xưởng; `/config` | Thành phần dùng chung, bộ màu; khung trang quỹ theo ABI viết tay | Quay video dự phòng; thiết kế quỹ mẫu theo loại; kiểm script B1 (`deploy:check`) |
| **Thứ Ba 8/12** | Két qua T-01…T-69, T-75…T-77; **đo lại T-74**; gửi ABI → **Mốc 2 tối nay** | Đăng ký, đăng nhập, mở khóa đầu-cuối; chuyển dạng băm (sao lưu trước) | Indexer event mới; nhận loại két; relayer chỉ cho quỹ cũ; ABI thật ở Mốc 2 | Tạo quỹ (mẫu, loại, chính sách); góp, ủng hộ, rời quỹ | Dữ liệu mẫu theo loại (sau S2 gộp `demoSeed.ts`) |
| **Thứ Tư 9/12** | Bất biến T-70, T-71; gas (B2); Slither (B3); độ phủ | Xuất chìa (A4); test đầu-cuối A2; sửa lỗi | Yêu cầu chi cho `SharedFund`; loại quỹ; M1, M2 | Đề xuất, phủ quyết, đếm ngược, thực thi, giải thể, nhận phần; chặn `/audit` cho két mới; M1, M2 | B1 lên Base Sepolia; tập demo lần 1 → **Mốc 3 tối nay** |
| **Thứ Năm 10/12** | Sửa lỗi; chỉ sửa két nếu là lỗi chặn demo, và cả hai thành viên đồng ý | Sửa lỗi | `/audit` cho két mới nếu dư sức; sửa lỗi | Thêm nếu dư sức (§4); sửa lỗi | Tập hai lần liên tiếp → **Mốc 4**; quay lại video; đặt tag |
| **Thứ Sáu 11/12** | Demo | | | | |

Sửa két sau Mốc 2 làm đổi ABI. Nếu buộc phải sửa, S3 và S4 PHẢI biết ngay và kiểm lại.
