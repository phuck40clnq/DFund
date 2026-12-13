# 05 — App: máy chủ, dữ liệu, màn hình

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | Chỗ nối của luồng S3, S4. O1–O16 **ĐÃ CHỐT** ([README](README.md) §5) |
| Điểm đã chốt dùng ở đây | O1 (§6 SC-03, M2), O2 (§6 SC-07, SC-09), O4 (§2.4), O5 (§2.2), O11 (§5.5), O13 (§4), O14 (§6 SC-02), O16 (§3.2, SC-08, SC-14) |
| Liên quan | [README](README.md) (D, O, phạm vi), [02](02-rules.md) (luật `R-`), [03](03-contract.md) (chỗ nối két), [04](04-wallet-auth.md) (ví, tài khoản), [06](06-gap.md) (GAP-14…GAP-22), [07](07-plan.md) (ai làm, ước lượng), [08](08-demo.md) (kịch bản demo) |
| Nguồn trên `main` | `main:docs/offchain/42-data-model.md`, `43-indexer.md`, `44-api.md`, `45-notifications.md`, `47-frontend.md`, `main:docs/ux/80-user-experience.md` |
| Mẫu giao diện | `dfund-gardens-ui.html` (gốc repo, trên `demo`) |

Tài liệu này là **chỗ nối** giữa máy chủ (S3) và giao diện (S4). S5 dùng §4.4 để làm dữ liệu mẫu.

- Luật nghiệp vụ nằm ở [02](02-rules.md). Ở đây chỉ trỏ mã `R-`.
- Hàm, event, lỗi của két nằm ở [03](03-contract.md) §7–§9. Ở đây chỉ ghi màn hình nào gọi hàm nào.
- Không có dòng code nào ở đây. Bảng, endpoint, ví dụ JSON, tên biến CSS, mã màu là thiết kế.
- Mọi câu về code hôm nay có `file:dòng`, kiểm trên nhánh `docs/plan-1112` (= `origin/demo` + tài liệu).

---

## 1. Phạm vi

| Phần | Luồng | Mục |
|---|---|---|
| Hai xưởng, chế độ phao, `/config`, nhận ra loại két, indexer, relayer, yêu cầu chi | S3 | §2 |
| Cột và bảng APP mới: mẫu, loại quỹ, mục tiêu góp (M1), thông báo nhắc (M2) | S3 | §3 |
| Loại quỹ theo chủ đề: danh sách, bộ màu, hình, dữ liệu mẫu | S3 (dữ liệu, API), S4 (giao diện), S5 (dữ liệu mẫu) | §4 |
| Thành phần UI dùng chung | S4 | §5 |
| Màn hình SC-01…SC-16 | S4 | §6 |
| Endpoint mới hoặc đổi | S3 | §7 |

Không thuộc tài liệu này: mã két (S1, [03](03-contract.md)); đăng ký, đăng nhập, mở khóa, xuất chìa (S2, [04](04-wallet-auth.md)). Riêng màn hình tài khoản có mã ở đây (SC-10) vì [04](04-wallet-auth.md) §6 hẹn như vậy.

**Bốn nguyên tắc áp cho mọi mục:**

1. Máy chủ KHÔNG ĐƯỢC có endpoint nào làm việc về tiền cho quỹ `SharedFund` (R-74). Mọi giao dịch do trình duyệt ký và gửi.
2. Giá trị trọng yếu trên hộp xác nhận đọc **thẳng từ két** ngay trước khi mở hộp, không lấy từ máy chủ (R-65, `main:docs/offchain/47` W-01).
3. Bảng APP KHÔNG ĐƯỢC lưu số dư, phần sở hữu, phiếu hay trạng thái đề xuất. Những thứ đó đọc từ két hoặc từ bảng sự kiện `fund_events` do indexer ghi.
4. Tiền là số nguyên **đơn vị gốc** (tUSD có 6 chữ số thập phân, `packages/shared/src/format.ts:3`). Trong JSON, tiền là chuỗi chữ số thập phân. Ví dụ: 5.000 tUSD = `"5000000000"`.

---

## 2. Hai xưởng và chế độ phao

Lý do có hai xưởng: [README](README.md) §4, R-06, GAP-14.

### 2.1 Tên cố định

| Tên | Loại | Nghĩa | Ai đặt |
|---|---|---|---|
| `FACTORY_ADDRESS` | Biến môi trường máy chủ | **Giữ nghĩa cũ**: địa chỉ `TreasuryFactory` (xưởng cũ). Hôm nay đọc ở `apps/backend/src/chain.ts:11–14`, đặt ở `scripts/demo.mjs:204` | `demo.mjs`, từ `deployments/local.json` |
| `SHARED_FACTORY_ADDRESS` | Biến môi trường máy chủ | Địa chỉ `SharedFundFactory` (xưởng mới) | `demo.mjs`, từ `deployments/local.json` (trường mới `sharedFactoryAddress`) |
| `FALLBACK_MODE` | Biến môi trường máy chủ | `"1"` = bật phao. Mọi giá trị khác, kể cả không đặt, = tắt. Mặc định tắt | Người chạy demo |
| `apps/backend/scripts/deploy-local.ts` | Script có sẵn, sửa | Triển khai tUSD, `TreasuryFactory`, `SharedFundFactory` trong **một lượt** (§2.2). Không có script mới | S3 |
| `packages/shared/src/sharedFund.ts` | File mới | `sharedFundAbi`, `sharedFactoryAbi`. Lỗi mới của két ([03](03-contract.md) §9) gộp vào ABI lỗi chung `contractErrorAbi` (`packages/shared/src/abi.ts:68`) | S3 |

Máy chủ PHẢI dừng khi khởi động nếu `FALLBACK_MODE ≠ "1"` mà thiếu `SHARED_FACTORY_ADDRESS`, với thông báo: "SHARED_FACTORY_ADDRESS is required unless FALLBACK_MODE=1". Khi phao bật, thiếu biến này thì máy chủ vẫn chạy.

### 2.2 Ghi địa chỉ: sửa `deploy-local.ts` (ĐÃ CHỐT O5)

Ước lượng: 1,5 giờ (S3). Đây là cách ghi địa chỉ đơn giản nhất: không script mới, không file mới, không lệnh pnpm mới. Sửa `apps/backend/scripts/deploy-local.ts` như sau:

1. Đọc thêm artifact `contracts/out/SharedFundFactory.sol/SharedFundFactory.json`, như cách đọc hai artifact cũ (`:14–19`).
2. `sourceHash` = keccak256 của bytecode tạo của tUSD, `TreasuryFactory` và `SharedFundFactory` nối liền (thay dòng `:21`). Mã tạo của xưởng mới chứa mã tạo của `SharedFund`, nên sửa bất kỳ file két nào thì `sourceHash` đổi.
3. Nếu `deployments/local.json` đã có:
   - xưởng cũ không có mã trên chuỗi: dừng như hôm nay (`:28–31`);
   - `sourceHash` trùng: in "Using existing factories: …" rồi thoát với mã 0;
   - `sourceHash` khác: **dừng** với "Contracts changed. Back up .demo/, run pnpm demo:reset, then pnpm demo." KHÔNG triển khai cạnh dữ liệu cũ như dòng `:34` hôm nay, vì chuỗi và CSDL luôn làm mới cùng nhau (O5).
4. Triển khai theo thứ tự, bằng tài khoản Anvil số 0 (`:11`): tUSD (`:38`), `TreasuryFactory(tUSD)` (`:50`), rồi `SharedFundFactory(tUSD)`. Phao còn nguyên, vì xưởng cũ được triển khai cùng lượt.
5. Ghi `deployments/local.json` như hôm nay (`:59–73`), thêm hai trường `sharedFactoryAddress` và `sharedFactoryHash`:

```json
{
  "chainId": 31337,
  "tokenAddress": "0x…",
  "factoryAddress": "0x…",
  "sharedFactoryAddress": "0x…",
  "sourceHash": "0x…",
  "tokenHash": "0x…",
  "factoryHash": "0x…",
  "sharedFactoryHash": "0x…"
}
```

**Khi `SharedFundFactory` lỗi:**
- `FALLBACK_MODE ≠ "1"`: script dừng với "SharedFundFactory deployment failed. Fix it, or rerun with FALLBACK_MODE=1". `demo.mjs` dừng theo, vì lệnh triển khai chạy bằng `run` (`scripts/demo.mjs:191–192`).
- `FALLBACK_MODE = "1"`: script in cảnh báo, ghi `sharedFactoryAddress: null`, và chạy tiếp với hai contract cũ.

**Trong `scripts/demo.mjs`:** đặt `SHARED_FACTORY_ADDRESS` từ `deployment.sharedFactoryAddress` cạnh `FACTORY_ADDRESS` (`:204`); giá trị `null` thì không đặt. `FALLBACK_MODE` đi qua nhờ `...process.env` (`:200`).

**Làm mới bàn demo (O5):** sao lưu `.demo/` ([07](07-plan.md) §2.3); `pnpm demo:reset` xóa ảnh chụp chuỗi, CSDL và `deployments/local.json` (`scripts/demo-reset.mjs:12–15`); chạy lại `prepare-demo-seed.ts` nếu cần dữ liệu mẫu ([04](04-wallet-auth.md) §11); rồi `pnpm demo`.

### 2.3 `/config`

Hôm nay `apps/backend/src/index.ts:67–72` trả `chainId`, `factoryAddress`, `explorer`, `relayer`. Sau thay đổi:

| Trường | Nghĩa |
|---|---|
| `factoryAddress` | **Xưởng dùng để tạo quỹ mới.** Phao tắt: `SHARED_FACTORY_ADDRESS`. Phao bật: `FACTORY_ADDRESS` |
| `sharedFactoryAddress` | Mới. `SHARED_FACTORY_ADDRESS`, hoặc `null` |
| `legacyFactoryAddress` | Mới. `FACTORY_ADDRESS`, hoặc `null` |
| `fallbackMode` | Mới. `true` khi `FALLBACK_MODE = "1"` |
| `chainId`, `explorer`, `relayer` | Giữ. `relayer = true` chỉ nghĩa là máy chủ có khóa relayer, dùng cho quỹ cũ (§2.4) |

Ví dụ, phao tắt (địa chỉ giả):

```json
{
  "chainId": 31337,
  "factoryAddress": "0x9fE4…6e0",
  "sharedFactoryAddress": "0x9fE4…6e0",
  "legacyFactoryAddress": "0xe7f1…512",
  "fallbackMode": false,
  "explorer": null,
  "relayer": true
}
```

Địa chỉ trong `/config` dùng dạng EIP-55. Web hôm nay chỉ đọc `factoryAddress` để tạo quỹ (`apps/web/src/pages/Draft.tsx:304–309`, `:361–364`). Hai xưởng có cùng chữ ký `createFund` và `FundCreated` ([03](03-contract.md) §7.1), nên luồng gửi giao dịch tạo quỹ **không đổi ABI**. Web chỉ phải đổi phần kiểm chính sách (§6 SC-02).

### 2.4 Kiểm triển khai, relayer, yêu cầu chi

**Kiểm triển khai.** `verifyFundDeployment` (`apps/backend/src/chain.ts:16–96`) hôm nay chỉ nhận một xưởng (`:26`, kiểm `tx.to` ở `:32`, log `FundCreated` ở `:37–44`). Sau thay đổi:

1. Tập xưởng được nhận = `{SHARED_FACTORY_ADDRESS}`, cộng thêm `FACTORY_ADDRESS` khi phao bật. Phao tắt mà giao dịch đi tới xưởng cũ: từ chối (R-06).
2. Các phép kiểm còn lại giữ nguyên. Hàm đọc `name`, `members`, `threshold`, `votingDuration`, `token`, `policy` (`chain.ts:49–78`) có cùng chữ ký ở `SharedFund` ([03](03-contract.md) §7.7). Phép so `token` của quỹ với `token()` của xưởng (`:72`, `:92`) đọc từ xưởng đã khớp.
3. Kết quả trả về đổi từ `boolean` thành `{ok, factory, kind}`, với `kind ∈ {"shared", "legacy"}`. `kind = "shared"` khi gọi `sharedFundVersion()` trên quỹ trả `1`.
4. `/drafts/:id/deployed` (`apps/backend/src/drafts.ts:372–420`) ghi thêm `factory_address` và `fund_kind` (§3.1) trong cùng câu UPDATE ở `:411–414`.

`apps/backend/src/testFunding.ts:105` đọc `token()` từ `factoryAddress()`. Giữ nguyên: hai xưởng dùng chung tUSD.

**Relayer chỉ cho quỹ cũ (R-74; O4).** `POST /relay/vote` (`apps/backend/src/relayer.ts:44`):
- PHẢI gọi `sharedFundVersion()` trên `fund` **trước** khi mô phỏng `voteBySig` (`:62–68`);
- gọi được (không revert): trả 409 `"Sponsored voting is not available for this fund type. Vote with your own wallet."`, không mô phỏng, không gửi.

`SharedFund` không có `voteBySig`, nên mô phỏng đằng nào cũng lỗi. Phép kiểm riêng làm R-74 thành một ca test rõ ràng, không dựa vào việc lỗi tình cờ.

**Yêu cầu chi dùng được với `SharedFund` (R-76).** `POST /funds/:address/requests` hôm nay chỉ nhận quỹ có `treasuryVersion() = 2` (`apps/backend/src/requests.ts:84–90`). Sau thay đổi: nhận khi `sharedFundVersion() = 1` **hoặc** `treasuryVersion() = 2`, kiểm theo đúng thứ tự đó (§2.6). Đọc `requestHash` (`requests.ts:229–234`) dùng `sharedFundAbi` cho quỹ mới. Chữ ký `requestHash(uint256)` giống két cũ ([03](03-contract.md) §7.7).

### 2.5 Indexer

GAP-16. Hôm nay indexer giải mã bằng `fundEventAbi` (`apps/backend/src/indexer.ts:3`), và **bỏ qua im lặng** log không giải mã được (`:56–57`).

| Việc | Quỹ cũ | Quỹ `SharedFund` |
|---|---|---|
| ABI giải mã | `fundEventAbi` (`packages/shared/src/abi.ts:16`), như hôm nay | Các event trong `sharedFundAbi`: đủ 19 event do két phát ([03](03-contract.md) §8, trừ `FundCreated` của xưởng) |
| Chọn ABI | Theo `drafts.fund_kind` | Theo `drafts.fund_kind` |
| Log không giải mã được | Như hôm nay | Ghi log mức `error` kèm `fund` và `topic0`. **Không** tiến con trỏ của quỹ đó. Không bỏ qua |
| `reconcileMembers` (`indexer.ts:86`) | Như hôm nay | Như hôm nay: `members()` có cùng chữ ký |

Hai câu truy vấn tìm quỹ (`indexer.ts:124`, `:144`) PHẢI lấy thêm `fund_kind`. Không có tên event nào trùng mà khác chữ ký: két cũ phát `Contribution` và `MemberRemoved`, két mới phát `Contributed` và `MemberExited` ([03](03-contract.md) §8).

Lịch sử quỹ (`GET /funds/:address/history`, `indexer.ts:160`) trả thêm các event mới. Câu hiển thị cho từng event mới do S4 viết (SC-03).

### 2.6 Nhận ra loại két

Hôm nay web và máy chủ coi là quỹ CLB khi `treasuryVersion()` trả `2` (`apps/web/src/chain.ts:244–247`, `apps/backend/src/requests.ts:84–90`). `SharedFund` không có hàm này ([03](03-contract.md) §7.7). Thứ tự PHẢI là:

```
nếu sharedFundVersion() trả 1         → "shared"
ngược lại nếu treasuryVersion() trả 2 → "legacy-club"   (CommunityTreasury)
ngược lại                              → "legacy-plain"  (CommunityFund)
```

- Gọi một hàm mà revert thì coi như "không có hàm", rồi thử bước kế tiếp.
- Web làm việc này trong `readFund` (`apps/web/src/chain.ts:225`) và **không** tin `fund_kind` của máy chủ (nguyên tắc 2 ở §1). `fund_kind` chỉ dùng để chọn ABI ở indexer và để vẽ danh sách quỹ.

### 2.7 Bật và tắt phao

Khi nào bật: [README](README.md) §4, [07](07-plan.md).

**Bật:**
1. Dừng `pnpm demo` (Ctrl+C). Trạng thái Anvil được giữ (`scripts/demo.mjs:185–186`).
2. Chạy `FALLBACK_MODE=1 pnpm demo`.
3. Mở `http://127.0.0.1:3001/config` và kiểm `"fallbackMode": true`, `factoryAddress` = `legacyFactoryAddress`.
4. Tải lại trang web.

**Tắt:** dừng, rồi chạy `pnpm demo` không có biến. Kiểm `"fallbackMode": false`.

**Giao diện đổi gì khi phao bật** (chỉ màn hình tạo quỹ SC-02 đổi):

| Phần | Phao tắt | Phao bật |
|---|---|---|
| Câu hỏi chọn mẫu (R-03) | Hiện | Ẩn. `template` cố định `club` (luồng CLB cũ) |
| Chọn loại quỹ (§4) | Hiện | Vẫn hiện. Loại quỹ không phụ thuộc két |
| Chính sách gợi ý | 3 mức của [03](03-contract.md) §2.3; thời gian chờ ≥ 60 giây | Các mức của code hôm nay (`packages/shared/src/format.ts`), kể cả không chờ |
| Dòng báo | — | "Chế độ dự phòng: quỹ mới tạo theo kiểu CLB cũ." |
| Quỹ `SharedFund` đã có | Dùng bình thường | **Vẫn dùng bình thường**: đọc, góp, ủng hộ, bỏ phiếu, thực thi đều do trình duyệt gọi thẳng két |

---

## 3. Dữ liệu APP mới

Lược đồ nằm trong `apps/backend/src/db.ts`, viết theo cách hiện có (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, `db.ts:48–145`). Không có thư mục migration (GAP-17). Chủ file: S3 ([07](07-plan.md) §3).

### 3.1 Cột mới của `drafts`

Bảng `drafts` (`db.ts:68–73`, cột chính sách `:105–108`, `organization_id` `:124`) là bản ghi APP của mỗi quỹ. Thêm:

| Cột | Kiểu | Mặc định | Ràng buộc | Ghi khi | Nghĩa |
|---|---|---|---|---|---|
| `template` | `text NOT NULL` | `'club'` | `IN ('friends','club')` | `POST /drafts` | Mẫu quỹ (R-02, R-03). Mặc định `club` vì mọi quỹ có sẵn là quỹ CLB ([06](06-gap.md) F26). Không đổi sau khi tạo |
| `theme` | `text NOT NULL` | `'community'` | `IN` 8 mã ở §4.2 | `POST /drafts` | Loại quỹ (R-77). Không đổi sau khi tạo, tới 15/12 |
| `factory_address` | `text` | `NULL` | chữ thường | `/drafts/:id/deployed` | Xưởng đã tạo quỹ. `NULL` ở quỹ đã triển khai = quỹ tạo trước thay đổi này, tức xưởng cũ |
| `fund_kind` | `text` | `NULL` | `IN ('shared','legacy')` | `/drafts/:id/deployed` | Loại két, máy chủ ghi **một lần** sau khi kiểm trên chuỗi (§2.4). Không dùng làm căn cứ ký (§2.6) |
| `policy_preset` | `text` | `NULL` | `IN ('simple','balanced','strict','demo')` | `POST /drafts`, `PATCH /drafts/:id/policy` (trường `policyPreset`; vắng hoặc `null` → `NULL`; giá trị khác → 400 "Unknown suggested rules") | Mức luật gợi ý mà luật của nháp lấy từ đó. SC-02 dùng cột này để tính lại mức theo số thành viên thật. `demo` = mức chọn sẵn của mẫu với `timelock = 120`. `NULL` = luật do người tạo đặt tay, hoặc nháp có từ trước cột này |
| `goal_amount` | `numeric(78,0)` | `NULL` | `> 0` | `PUT /funds/:address/goal` | M1: số tiền mục tiêu, đơn vị gốc (R-70) |
| `goal_deadline` | `timestamptz` | `NULL` | | như trên | M1: hạn chót |
| `goal_updated_by` | `text` | `NULL` | tham chiếu `users(address)` | như trên | Ai đặt mục tiêu lần cuối |
| `goal_updated_at` | `timestamptz` | `NULL` | | như trên | |

Ràng buộc thêm: `(goal_amount IS NULL) = (goal_deadline IS NULL)`. Có số tiền thì phải có hạn chót, và ngược lại.

Câu lệnh một lần khi khởi động, đặt sau các `ALTER`: `UPDATE drafts SET fund_kind = 'legacy' WHERE fund_address IS NOT NULL AND fund_kind IS NULL`. Lý do: mọi quỹ tạo trước thay đổi này đều đi qua xưởng cũ.

Vì sao `fund_kind` được phép nằm trong bảng APP: bảng `drafts` hôm nay đã giữ `fund_address` và `transaction_hash` sau khi kiểm trên chuỗi. Đây là cách của code demo, đã ghi lệch ở GAP-17. Cột này chỉ dùng để chọn ABI và vẽ danh sách. Lưu thêm loại két giúp vẽ danh sách quỹ mà không phải hỏi chuỗi từng quỹ.

### 3.2 Bảng mới `notifications` (M2, O16)

| Cột | Kiểu | Ràng buộc | Nghĩa |
|---|---|---|---|
| `id` | `uuid` | khóa chính | |
| `recipient` | `text NOT NULL` | tham chiếu `users(address)`; chữ thường | Người nhận thông báo |
| `sender` | `text` | tham chiếu `users(address)`; chữ thường; `NULL` trừ `reminder` | Người bấm "Nhắc" |
| `fund_address` | `text NOT NULL` | chữ thường | Quỹ liên quan |
| `kind` | `text NOT NULL` | `IN ('reminder', 'N-01', 'N-03', 'N-04', 'N-08')` | `reminder` là M2; bốn loại kia là O16 (R-80) |
| `proposal_id` | `numeric(78,0)` | `NULL` ở `reminder` và `N-08` | Đề xuất liên quan |
| `subject` | `text` | chữ thường; chỉ có ở `N-08` | Địa chỉ người rời quỹ hoặc bị loại |
| `dedupe_key` | `text` | `UNIQUE`; `NULL` ở `reminder` | `{kind}:{quỹ}:{id đề xuất, hoặc txHash:logIndex ở N-08}:{recipient}` |
| `created_at` | `timestamptz NOT NULL` | mặc định `now()` | Ở N-01, N-03, N-08: giờ của khối chứa sự kiện. Ở N-04: `executableAt` |
| `read_at` | `timestamptz` | | `NULL` = chưa đọc |

Chỉ mục: `(recipient, created_at DESC)`; `(fund_address, sender, recipient, created_at DESC)`; `UNIQUE (dedupe_key)`.

**Lời nhắc góp (M2):**
- Không có cột nội dung tự do. Câu hiển thị dựng từ `kind`, tên quỹ và tên người nhắc: "{người nhắc} nhắc bạn góp vào quỹ {tên quỹ}." Không chứa số tiền.
- **Giới hạn R-71:** mỗi `(fund_address, sender, recipient)` tối đa 1 hàng trong 24 giờ. Máy chủ kiểm hàng gần nhất rồi chèn, **trong cùng một transaction**. Không dùng unique index cho việc này, vì giới hạn tính theo khoảng thời gian.
- Không gửi email, không tự trừ tiền (R-71).

**Thông báo theo sự kiện (O16, R-80, R-81).** Không có job chạy nền và không sửa indexer. Mỗi lần người dùng U gọi `GET /notifications`, máy chủ làm theo thứ tự, trong **một** transaction:
1. Lấy tập quỹ: các quỹ `SharedFund` (`drafts.fund_kind = 'shared'`, §3.1) mà `isMember(U)` trên két trả `true` ([03](03-contract.md) §3). Một lần đọc chuỗi cho mỗi quỹ; tới 15/12 số quỹ dưới 50, nên chấp nhận được.
2. Đọc `fund_events` của các quỹ đó (`apps/backend/src/db.ts:93`; indexer ghi ở `apps/backend/src/indexer.ts:67`), chỉ các sự kiện có `block_time ≥ now() − 7 ngày`:
   - `ProposalCreated` có `proposer ≠ U` → **N-01**;
   - `ProposalApproved` → **N-03**;
   - `MemberExited` có `member ≠ U` và `reason` là 0 (rời) hoặc 1 (bị loại) → **N-08**. `reason = 2` (nhận phần sau giải thể) không tạo thông báo.
3. **N-04**, tính theo giờ thật: với mỗi `ProposalApproved` mà `executableAt ≤ now() < executionDeadline`, và sau nó **không có** `ProposalExecuted`, `ProposalVetoed`, `ProposalCancelled` của cùng đề xuất, và không có `EpochAdvanced` nào (đề xuất đã bị thay thế, R-12).
4. Chèn các hàng còn thiếu bằng `INSERT … ON CONFLICT (dedupe_key) DO NOTHING`. Gọi nhiều lần vẫn chỉ có một hàng cho mỗi việc.
5. Đọc 50 hàng mới nhất của U và số chưa đọc.

Giới hạn phải nói thật: cửa sổ 7 ngày nghĩa là người mới vào quỹ có thể thấy thông báo của tối đa 7 ngày trước khi họ vào. Người nhận N-04 là mọi thành viên, rộng hơn `main` ([06](06-gap.md) GAP-22).

Câu hiển thị (không chứa số tiền):
- N-01: "{tên quỹ}: có đề xuất mới #{id} cần phiếu của bạn."
- N-03: "{tên quỹ}: đề xuất #{id} đã đủ phiếu, bắt đầu thời gian chờ."
- N-04: "{tên quỹ}: đề xuất #{id} đã hết thời gian chờ. Ai cũng bấm Thực thi được."
- N-08: "{tên quỹ}: {tên hiển thị, hoặc địa chỉ rút gọn} đã rời quỹ." (bị loại: "… đã bị loại khỏi quỹ.")

### 3.3 Cột của bên khác mà màn hình dùng

- `password_accounts.key_seen_by_server`: định nghĩa ở [04](04-wallet-auth.md) §2.4. Màn hình SC-10 đọc qua `GET /me` (`user.keySeenByServer`, [04](04-wallet-auth.md) §10). Tài liệu này không định nghĩa lại.
- `organizations`, `organization_members` (`db.ts:111–119`): giữ nguyên; SC-11 dùng.

---

## 4. Loại quỹ theo chủ đề

**ĐÃ CHỐT O13** ([README](README.md) §5). Luật: R-77, R-78. Mô tả cho người dùng: [01](01-product.md) §4.

### 4.1 Nguyên tắc

- Loại quỹ = **mục đích + giao diện**: tên, mô tả một câu, hình minh họa, bộ màu sáng và tối.
- Loại quỹ KHÔNG đổi luật tiền, KHÔNG đụng két, KHÔNG lên chuỗi, KHÔNG nằm trên đường găng. Luật tiền chỉ do **mẫu** quyết (R-02, D11).
- Mỗi loại gợi ý một mẫu. Người tạo vẫn trả lời câu hỏi R-03 và đổi được mẫu gợi ý.
- Lưu ở máy chủ: cột `drafts.theme` (§3.1), chọn lúc tạo.
- Danh sách mã loại và tên hiển thị nằm trong **một** file dùng chung, `packages/shared/src/themes.ts` (mới; chủ: S3). Máy chủ kiểm giá trị theo file này. Web vẽ tên và mô tả theo file này. Bộ màu nằm trong `App.css` (chủ: S4).
- **Nói thật:** nhãn do người tạo tự chọn. DFund không xác minh tổ chức hay mục đích đứng sau (R-78, R-L2). Giao diện KHÔNG ĐƯỢC hiện huy hiệu kiểu "đã xác minh". Mọi quỹ mẫu CLB, dù loại gì, có hộp xác nhận trước khi ủng hộ (R-72, §5.5).

### 4.2 Danh sách (tối đa 8)

| Mã | Tên | Mô tả một câu | Mẫu gợi ý | Hình minh họa |
|---|---|---|---|---|
| `friends` | Nhóm bạn | Góp chung cho những cuộc vui của nhóm. | Nhóm bạn | Hai vòng tròn lồng nhau (hai người) |
| `travel` | Du lịch | Góp trước cho một chuyến đi chung. | Nhóm bạn | Ghim bản đồ |
| `household` | Sinh hoạt chung | Chia tiền nhà, điện, nước cho người ở chung. | Nhóm bạn | Mái nhà |
| `community` | Cộng đồng/CLB | Quỹ hoạt động của một câu lạc bộ hay nhóm cộng đồng. | CLB | Ba người đứng cạnh nhau |
| `charity` | Từ thiện | Nhận ủng hộ cho một việc thiện, ban duyệt chi. | CLB | Trái tim trong lòng bàn tay |
| `environment` | Môi trường | Nhận ủng hộ cho cây xanh, rác thải, không gian chung. Giao diện "garden" | CLB | Mầm cây (hình số 0 có sẵn, `apps/web/src/components/FundArt.tsx:11–14`) |
| `study` | Học tập/Học bổng | Nhận ủng hộ cho học bổng, sách vở, lớp học. | CLB | Quyển sách mở |
| `project` | Sáng kiến/Dự án | Nhận ủng hộ cho một dự án hay một sáng kiến mở. | CLB | Bóng đèn |

Hình minh họa:
- Hôm nay `FundArt` chọn hình và tông màu bằng băm tên (`FundArt.tsx:3–7`), với 3 hình và 6 tông (`App.css:2157–2209`).
- Sau thay đổi, `FundArt` nhận `theme` và vẽ hình của loại đó bằng SVG nét đơn, màu `--t-accent` trên nền `--t-tint`. Băm tên chỉ dùng khi không có `theme`, ví dụ bản nháp cũ.
- Hình là trang trí: `aria-hidden="true"`. Tên loại luôn có bằng chữ (§5.3).
- Không thêm thư viện ảnh hay icon (không công nghệ mới).

### 4.3 Bộ màu

**Cùng họ với mẫu.** Màu nền, chữ và chữ phụ lấy từ `--d-*` của `dfund-gardens-ui.html:5–13`. Mỗi loại chỉ đổi sắc nền, màu nhấn (`accent`) và màu nền nhạt (`tint`). Loại `environment` dùng **đúng** bộ `--d-*` của mẫu.

**Tên biến** (đặt trên phần tử bọc có `data-theme="<mã>"`, viết bằng `light-dark(<sáng>, <tối>)` như mẫu):

| Biến | Dùng cho | Gán vào biến `App.css` |
|---|---|---|
| `--t-bg` | Nền trang quỹ | `--cream` |
| `--t-card` | Nền thẻ, hộp | `--surface` |
| `--t-text` | Chữ chính | `--ink` |
| `--t-muted` | Chữ phụ | `--muted` |
| `--t-accent` | Nút chính, liên kết, viền khi rê chuột, phần đã đầy của thanh tiến độ, vòng focus | `--primary` |
| `--t-accent-hover` | Nút chính khi rê chuột | `--primary-dark` |
| `--t-on-accent` | Chữ trên nút chính | (mới; xem dưới) |
| `--t-tint` | Nền nhãn loại quỹ, nền thanh tiến độ, nền hình minh họa | `--primary-tint` |
| `--t-border` | Đường kẻ, viền thẻ | `--line` |

Biến `App.css` gốc: `App.css:1–13`; khối ghi đè của workspace: `App.css:2299–2310`. Phần tử bọc nằm trong workspace nên ghi đè sau cùng.

`.primary` hôm nay viết cứng chữ trắng (`App.css:541`). Ở chế độ tối, `accent` là màu sáng, nên trong phần tử bọc `.primary` PHẢI dùng `--t-on-accent`.

**Bảng màu sáng.** `--t-text` = `#24382a` cho mọi loại. `--t-muted` = `#5f6a5c`, riêng `environment` dùng `#626c5f` như mẫu.

| Mã | Mẫu gợi ý | `bg` | `card` | `accent` | `accent-hover` | `on-accent` | `tint` | `border` |
|---|---|---|---|---|---|---|---|---|
| `friends` | Nhóm bạn | `#f7f4ea` | `#fffdf6` | `#6e5214` | `#574010` | `#fffdf6` | `#f3eacb` | `#e2dcc6` |
| `travel` | Nhóm bạn | `#f1f5f2` | `#fcfefc` | `#1d5560` | `#15434c` | `#fcfefc` | `#d9ebe8` | `#d3e0dc` |
| `household` | Nhóm bạn | `#f7f2ec` | `#fffcf8` | `#8a4529` | `#6f361f` | `#fffcf8` | `#f5e6dc` | `#e5d8cc` |
| `community` | CLB | `#f4f5ec` | `#fefef8` | `#45561f` | `#364418` | `#fefef8` | `#e8ecd2` | `#dadfc9` |
| `charity` | CLB | `#f8f2f1` | `#fffcfb` | `#8c3346` | `#722838` | `#fffcfb` | `#f6e1e4` | `#e8d6d7` |
| `environment` | CLB | `#f6f5ee` | `#fffef8` | `#244b35` | `#1a3828` | `#fffef8` | `#e5edcb` | `#dbdfd0` |
| `study` | CLB | `#f2f4f5` | `#fdfeff` | `#2c4870` | `#213759` | `#fdfeff` | `#e0e8f2` | `#d5dce3` |
| `project` | CLB | `#f5f2f5` | `#fefcfe` | `#5b3b70` | `#482d5a` | `#fefcfe` | `#ece3f1` | `#ded6e2` |

**Bảng màu tối.** `--t-text` = `#eef1e7`, `--t-muted` = `#b1bcae` cho mọi loại (như `--d-text`, `--d-muted` tối của mẫu).

| Mã | `bg` | `card` | `accent` | `accent-hover` | `on-accent` | `tint` | `border` |
|---|---|---|---|---|---|---|---|
| `friends` | `#23211b` | `#2e2b23` | `#f0d891` | `#f7e6b4` | `#2a2412` | `#514832` | `#554d3b` |
| `travel` | `#1b2324` | `#252f30` | `#a9dcd6` | `#c6eae5` | `#14302f` | `#2c4644` | `#43524f` |
| `household` | `#251f1c` | `#302824` | `#f2bfa3` | `#f8d5c1` | `#3a1f12` | `#50362a` | `#574740` |
| `community` | `#20231b` | `#2a2e24` | `#d6e3a6` | `#e5eec3` | `#2b3315` | `#3d4a2a` | `#4a5140` |
| `charity` | `#251e20` | `#30272a` | `#f2b6c2` | `#f8cfd7` | `#3d1a22` | `#4d2f36` | `#574549` |
| `environment` | `#1e231e` | `#282e28` | `#d5edb1` | `#e4f4cb` | `#223529` | `#394a2e` | `#475145` |
| `study` | `#1c2027` | `#262b33` | `#b4cdf0` | `#cddcf5` | `#1a2a42` | `#2f3d52` | `#444c58` |
| `project` | `#221e26` | `#2c2731` | `#d6bdf0` | `#e4d3f5` | `#2e1d40` | `#43364f` | `#514857` |

**Độ tương phản đã đo** (WCAG 2.1, công thức độ sáng tương đối; script chạy ngày 7/12). Ngưỡng: chữ thường ≥ 4,5:1; chữ lớn và thành phần giao diện ≥ 3:1. Số dưới đây là **giá trị nhỏ nhất** qua 8 loại.

| Cặp | Ngưỡng | Sáng (nhỏ nhất) | Tối (nhỏ nhất) |
|---|---|---|---|
| `text` trên `bg` | 4,5 | 11,27 (`household`) | 13,94 (`community`) |
| `text` trên `card` | 4,5 | 12,26 | 12,02 |
| `muted` trên `card` | 4,5 | 5,43 (`environment`) | 6,99 |
| `muted` trên `bg` | 4,5 | 5,02 (`environment`) | 8,10 |
| `accent` trên `card` (chữ liên kết) | 4,5 | 6,93 (`household`) | 8,45 (`charity`) |
| `accent` trên `bg` (vòng focus, viền) | 3 | 6,37 | 9,53 |
| `on-accent` trên `accent` (chữ nút) | 4,5 | 6,93 | 8,90 |
| `on-accent` trên `accent-hover` | 4,5 | 9,23 | 10,42 |
| `text` trên `tint` (nhãn loại quỹ) | 4,5 | 10,04 | 7,91 |
| `accent` trên `tint` (thanh tiến độ) | 3 | 5,81 | 6,43 |
| `border` trên `card` | — | 1,34 | 1,62 |

`border` chỉ là đường kẻ trang trí. Thẻ nhận ra được nhờ nền và nội dung, nên không cần 3:1. Ô nhập và vòng focus dùng `accent` (≥ 6,37:1).

**Chế độ tối.** Hôm nay `App.css` không có chế độ tối. Chế độ tối cho mọi màn hình là việc tầng 2 ([07](07-plan.md) §4.2). Khi chưa làm, phần tử gốc đặt `color-scheme: light`, nên `light-dark()` chọn màu sáng. Cột tối vẫn PHẢI có trong CSS, để bật chế độ tối không phải chọn màu lại. `light-dark()` cần Chrome 123, Firefox 120, Safari 17.5 trở lên; máy demo: **chưa kiểm** phiên bản.

### 4.4 Dữ liệu mẫu

Chủ: S5 (`apps/backend/src/demoSeed.ts`). Phụ thuộc: S3 có cột `theme`; quỹ `SharedFund` cần S1 xong bản build ([07](07-plan.md)).

- 1–2 quỹ mỗi loại. Tên giả. KHÔNG dùng tên trường, công ty hay tổ chức có thật. `dfund-gardens-ui.html` dùng tên một trường đại học thật (`:383`, `:392`, `:440`): KHÔNG chép sang dữ liệu mẫu.
- Tài khoản mẫu đặt tên theo vai (ví dụ "thành viên A"), không dùng tên người thật.
- Số tiền là số nguyên đơn vị gốc.
- Sáu quỹ mẫu cũ (quỹ CLB, script seed tạo lại sau `pnpm demo:reset`, [04](04-wallet-auth.md) §11): chỉ gán `theme` bằng UPDATE trên bảng APP; `template` để `club`.

| Loại | Quỹ mẫu | Mẫu | Thành viên | Dùng trong demo ([08](08-demo.md)) |
|---|---|---|---|---|
| `friends` | Quỹ cà phê thứ Bảy | Nhóm bạn | 3, theo [08](08-demo.md) §2 (QD1) | **Có** |
| `travel` | Chuyến biển Đà Nẵng (M1: 10.000 tUSD) | Nhóm bạn | 5 | |
| `household` | Điện nước phòng 302 | Nhóm bạn | 4 | |
| `community` | CLB Guitar Phố Cũ | CLB | 3 ban duyệt | |
| `charity` | Áo ấm mùa đông | CLB | 3 ban duyệt, 20 tài khoản ủng hộ, theo [08](08-demo.md) §2 (QD2) | **Có** |
| `environment` | Vườn cây khu phố Hoa Sữa | CLB | 3 ban duyệt, theo [08](08-demo.md) §2 (QD3) | **Có** |
| `study` | Học bổng Nhóm Học Tốt | CLB | 3 ban duyệt | |
| `project` | Ứng dụng đổi sách cũ | CLB | 3 ban duyệt | |

Nếu trễ: chỉ làm 3 loại dùng trong demo, các loại khác để trống ([07](07-plan.md) S4 "Nếu trễ").

---

## 5. Thành phần UI dùng chung

Mẫu kiểu dáng: `dfund-gardens-ui.html`. Mỗi thành phần ghi: tên, biến màu, trạng thái, chỗ nằm hôm nay. Vòng focus của mọi thành phần bấm được: viền 2 px `--t-accent`, cách 4 px (`dfund-gardens-ui.html:29–32`).

### 5.1 Nút

| | Giá trị |
|---|---|
| Tên | `.primary`, `.secondary`, `.primary.danger`, `.text-button` (giữ tên lớp hiện có) |
| Hôm nay | `App.css:526–576`, `.primary.danger` `App.css:820`. Mẫu: `.d-action` `dfund-gardens-ui.html:206–212`, `.d-secondary` `:213–218` |
| Biến | `.primary`: nền `--primary` (= `--t-accent`), chữ `--t-on-accent`. `.secondary`: nền `--surface`, viền `--line`, chữ `--primary-dark`. `.danger`: nền `#b0402a`, chữ `#ffffff` (5,81:1) |
| Bình thường | Bo tròn 999 px, cao tối thiểu 40 px (`App.css:2076–2080`) |
| Rê chuột | `.primary` nền `--primary-dark`; `.secondary` nền `--primary-tint` |
| Vô hiệu | `opacity: 0.5`, `cursor: not-allowed` (`App.css:558–562`). WCAG miễn tương phản cho nút vô hiệu. Nút vô hiệu PHẢI có câu lý do ngay cạnh (ví dụ "Chưa tới giờ thực thi") |
| Đang gửi | Vô hiệu, chữ đổi thành "Đang gửi…". Bấm lại không gửi giao dịch thứ hai |
| Lỗi | Nút không có màu lỗi. Lỗi hiện bằng `Notice` dạng lỗi (`.notice.error`, `App.css:1026–1029`) ngay dưới nút. Câu lỗi lấy theo tên lỗi của két ([03](03-contract.md) §9) |

### 5.2 Thẻ quỹ

| | Giá trị |
|---|---|
| Tên | `FundCard` (tách từ markup hiện có) |
| Hôm nay | `apps/web/src/pages/Home.tsx:239–256`, lớp `.fund-card` `App.css:588–630`. Mẫu: `.d-fund` `dfund-gardens-ui.html:166–182`, markup `:405–425` |
| Nội dung, theo thứ tự | Nhãn loại quỹ (§5.3); tên quỹ; mô tả một dòng (từ `drafts.description`); số dư (cỡ 23 px, số cùng độ rộng, như `.d-value` `:183–187`); "N đề xuất đang mở"; số thành viên; hình minh họa |
| Nguồn dữ liệu | Tên, mô tả, loại: API (`GET /funds`). Số dư và số đề xuất mở: **chuỗi** (đã đọc ở `Home.tsx:136–147`) |
| Biến | Phần tử bọc `data-theme`. Nền `--t-card`, viền `--t-border` |
| Rê chuột | Viền `--t-accent` (`:175–177`); nhấc 2 px (`App.css:604–608`) |
| Đang tải | Khung xương (`Home.tsx:231–235`) |
| Lỗi | Số dư đọc lỗi: "Không đọc được số dư" thay cho số (hôm nay `Home.tsx:32`). Thẻ vẫn bấm được |

### 5.3 Nhãn loại quỹ

| | Giá trị |
|---|---|
| Tên | `ThemePill` |
| Mẫu | `.d-pill` `dfund-gardens-ui.html:188–195` |
| Biến | Nền `--t-tint`, chữ `--t-text` (≥ 7,91:1 ở cả hai chế độ). Cỡ chữ 12 px (mẫu dùng 11 px; tăng 1 px cho dễ đọc) |
| Nội dung | Hình nhỏ của loại (14 px, `aria-hidden`) + tên loại bằng chữ |
| Trạng thái | Chỉ hiển thị, không bấm được. Không có rê chuột, vô hiệu hay lỗi |
| Cấm | Không có dấu tích, chữ "đã xác minh" hay huy hiệu nào khác (R-78) |

### 5.4 Nhãn trạng thái đề xuất

| | Giá trị |
|---|---|
| Tên | `StatePill`, lấy nhãn và tông qua một hàm `stateView(loại két, state, approvedAt)` |
| Hôm nay | Tông `statePills` (`apps/web/src/proposalText.ts:28–38`) và nhãn `proposalStateLabels` (`packages/shared/src/format.ts:7–18`), **đánh số theo enum của két cũ**. Dùng ở `Fund.tsx:1096`, `Proposal.tsx:423`, `Audit.tsx:258` |
| Luật | Chọn bảng nhãn theo loại két ([03](03-contract.md) §4.1). Dùng nhầm bảng thì mã 3 của `SharedFund` (`Timelocked`) hiện thành "Expired" của két cũ |

Bảng cho `SharedFund`:

| Mã | Trạng thái | Nhãn | Tông |
|---|---|---|---|
| 0 | `Active` | Đang bỏ phiếu | `amber` |
| 1 | `Rejected` | Bị bác | `red` |
| 2 | `Expired`, `approvedAt = 0` | **Hết hạn bỏ phiếu** | `gray` |
| 2 | `Expired`, `approvedAt ≠ 0` | **Quá hạn thực thi** | `red` |
| 3 | `Timelocked` | Đang chờ (kèm đồng hồ đếm ngược) | `blue` (mới) |
| 4 | `Executable` | Sẵn sàng thực thi | `green` |
| 5 | `Executed` | Đã thực thi | mặc định (`--primary-tint`) |
| 6 | `Cancelled` | Đã hủy | `gray` |
| 7 | `Vetoed` | Bị phủ quyết | `red` |
| 8 | `Superseded` | Bị thay thế | `gray` |

Quỹ cũ giữ bảng hiện có.

Màu tông (chữ trên nền). Nhãn luôn có chữ, nên màu không phải cách duy nhất để phân biệt.

| Tông | Sáng: chữ / nền | Tỷ lệ | Tối: chữ / nền | Tỷ lệ |
|---|---|---|---|---|
| mặc định | `#23452d` / `#dfe8d5` | 8,49 | `#d5edb1` / `#394a2e` | 7,56 |
| `green` | `#206b48` / `#e6f6ec` | 5,76 | `#b9e6c9` / `#20392b` | 9,05 |
| `amber` | **`#8a5c10`** / `#fff5da` | 5,34 | `#f0d08a` / `#3d3220` | 8,41 |
| `red` | `#b0402a` / `#fdeeea` | 5,15 | `#f3b4a6` / `#43261f` | 7,74 |
| `gray` | **`#5c6657`** / `#edf0e5` | 5,21 | `#c4cbbf` / `#343a33` | 7,03 |
| `blue` (mới) | `#2f4a63` / `#eef3f9` | 8,25 | `#bcd3ea` / `#26323f` | 8,47 |

Hai màu in đậm PHẢI đổi. Hôm nay `amber` `#986714` (`App.css:673–676`) đạt 4,51 và `gray` `#657060` (`App.css:681–684`) đạt 4,50, sát ngưỡng 4,5. `blue` dùng lại màu của `.notice` (`App.css:1017–1025`).

### 5.5 Hộp xác nhận trước khi ký

| | Giá trị |
|---|---|
| Tên | `ConfirmHost`, mở bằng `askConfirm` |
| Hôm nay | `apps/web/src/ui.tsx:7` (vẽ hộp), `apps/web/src/confirm.ts:2–8` (kiểu `ConfirmRequest`: `title`, `rows`, `message`, `confirmLabel`, `tone`), `:16` (`askConfirm`). Lớp `.modal` `App.css:794–819` |
| Thêm | Trường không bắt buộc `acknowledge`: câu cho một ô đánh dấu. Có trường này thì nút xác nhận vô hiệu cho tới khi ô được đánh dấu |
| Bình thường | Tiêu đề; bảng `rows` (nhãn / giá trị); câu `message`; nút Hủy và nút xác nhận. Esc hoặc bấm ra ngoài = Hủy (đã có, `ui.tsx:13–15`) |
| Vô hiệu | Nút xác nhận vô hiệu khi `acknowledge` chưa đánh dấu |
| Nguy hiểm | `tone: "danger"` cho rời quỹ, phủ quyết, hủy đề xuất, giải thể (nút `.primary.danger`) |
| Lỗi | Đọc két lỗi **trước** khi mở hộp: không mở hộp, hiện `Notice` lỗi "Không đọc được số liệu từ két. Chưa có gì được ký." |

Ba cách dùng bắt buộc:

| Dùng ở | Luật | Dòng trong `rows` (nguồn) | `acknowledge` |
|---|---|---|---|
| Mọi giao dịch về tiền | R-65 | Mọi số tiền, người nhận, số phiếu cần: **đọc từ két ngay trước khi mở** | — |
| Ủng hộ (SC-05), **mọi** quỹ mẫu CLB và mọi quỹ `SharedFund` | R-72, R-78; O11 | Số tiền; địa chỉ két; ngăn nhận: "Ngăn chung" | "Tôi hiểu: ủng hộ là cho hẳn, không lấy lại được. DFund không xác minh người đứng sau quỹ." |
| Rời quỹ (SC-06) | R-65, R-50 | "Bạn nhận về" = `previewExit(ví của bạn)`; "Đề xuất đang mở sẽ bị thay thế" = số đề xuất ở trạng thái 0, 3, 4 | — |

### 5.6 Thanh tiến độ mục tiêu (M1)

| | Giá trị |
|---|---|
| Tên | `GoalBar` |
| Mẫu | `.vote-meter` `App.css:895–913` (cao 10 px, bo 10 px) |
| Biến | Nền `--t-tint`; phần đã đầy `--t-accent` (≥ 5,81:1 so với nền thanh) |
| Số liệu | `đã vào = totalContributed() + totalDonated()`, **đọc từ két** (R-70). `mục tiêu`, `hạn chót` từ API. Phần trăm = `⌊đã vào × 100 / mục tiêu⌋`, tính bằng số nguyên |
| Chữ đi kèm | "3.200 / 5.000 tUSD · 64% · còn 6 ngày". **Chữ thật (PR #30):** "$3,200 / $5,000 · 64% · 6 days left"; dưới 1 ngày thì "N hours left" (`apps/web/src/goalProgress.ts:17–23`, `:38–43`). Ký hiệu tiền là `$` (`TOKEN_SYMBOL`, `packages/shared/src/format.ts:4`) |
| Trợ năng | `role="progressbar"`, `aria-valuemin="0"`, `aria-valuemax` = mục tiêu, `aria-valuenow` = `min(đã vào, mục tiêu)`, `aria-valuetext` = câu chữ đi kèm |
| Vượt mục tiêu | Thanh đầy; chữ "Đã đạt mục tiêu · 112%". Chữ thật: "… · Goal reached · 112%" (`goalProgress.ts:40`) |
| Quá hạn chót | Chữ "Đã hết hạn ngày 20/12. Không đạt mục tiêu thì không tự hoàn tiền." (R-70). Chữ thật: "… · 64% · Ended on 20 Dec. Missing the goal does not refund anyone automatically." (`goalProgress.ts:42`) |
| Khối trên trang (code 13/12/2026) | Khối "Contribution goal" (`apps/web/src/components/GoalBar.tsx:75`). Thành viên thấy "Set goal" hoặc "Change goal", "Remove goal", và "Save goal" trong form (`:79`, `:83`, `:133`). Chưa có mục tiêu: "No goal yet. A goal only shows progress; it never moves money." (`:105`). Không có mục tiêu và người xem không sửa được thì ẩn cả khối (`:32`). `đã vào` = `totalContributed + totalDonated`; được sửa khi là thành viên và hồ sơ quỹ đã tải; quỹ đã giải thể thì không hiện (`apps/web/src/pages/SharedFund.tsx:469–480`) |
| Lỗi | Đọc két lỗi: ẩn thanh, hiện "Không đọc được tiến độ". KHÔNG vẽ thanh bằng số từ máy chủ |
| Quỹ cũ | Không hiện (két cũ không có `totalDonated`) |

### 5.7 Thanh "cần bạn"

| | Giá trị |
|---|---|
| Tên | `AttentionBar` |
| Mẫu | `.d-attention` `dfund-gardens-ui.html:196–205`, markup `:427–434` ("Một đề xuất đang cần phiếu của bạn") |
| Biến | Nền `--d-gold` (sáng `#f3eacb`, tối `#514832`); chữ `--t-text` (10,42:1 sáng, 7,91:1 tối) |
| Nguồn | Danh sách việc tính từ chuỗi như `apps/web/src/components/Inbox.tsx` hôm nay |
| Dùng ở | SC-03 (việc của quỹ này), SC-11 (việc trong các quỹ của cộng đồng). **Code 13/12/2026 (PR #28):** chỉ có ở SC-11 (`apps/web/src/pages/Organizations.tsx:175`); SC-03 chưa có |
| Thứ tự (code) | Việc đỏ trước (ví dụ "Veto the replacement if you did not request it"), rồi "Your vote is needed", rồi việc khác (`apps/web/src/attention.ts:9–16`; `apps/web/src/tasks.ts:127`, `:133`) |
| Chữ thật | Vùng có nhãn trợ năng "Needs you"; tên việc đầu, tên quỹ và đề xuất; liên kết "N more task(s)" tới `/tasks` khi còn việc khác; nút "Open →" (`apps/web/src/components/AttentionBar.tsx:37–51`) |
| Không có việc | Không hiện |

---

## 6. Màn hình

**Luật chung cho mọi màn hình:**
- **Chữ giao diện (quyết định ngày 9/12/2026):** toàn bộ chữ trên giao diện PHẢI là tiếng Anh. Câu tiếng Việt trong ngoặc kép ở mọi file của bộ tài liệu này, kể cả thông điệp lỗi ở [03](03-contract.md) §9, là **nghĩa** của chữ giao diện; chữ hiện thật là câu tiếng Anh tương ứng trong code. Ví dụ: ô đánh dấu R-72 hiện "I understand: a donation is a gift and cannot be taken back. DFund does not verify who runs this fund." (`apps/web/src/pages/SharedFund.tsx:59`). Lệch với `main`: [06](06-gap.md) GAP-29.
- Nhận ra loại két theo §2.6 khi mở quỹ.
- Ánh xạ trạng thái theo §5.4.
- Mọi giao dịch: mô phỏng trước khi xin chữ ký (`main:docs/offchain/47` W-02). Chỉ báo thành công khi biên nhận có `status = 1` (W-04).
- Xin `approve` đúng bằng số tiền, cho đúng địa chỉ két (R-26). Hôm nay đã làm đúng ở `Fund.tsx:553`.

| Mã | Màn hình | Đường dẫn | File hôm nay |
|---|---|---|---|
| SC-01 | Danh sách quỹ | `/` | `pages/Home.tsx` |
| SC-02 | Tạo quỹ | `/create`, `/draft/:id` | `pages/Draft.tsx`; route `Workspace.tsx:41`, `:46` |
| SC-03 | Trang quỹ | `/fund/:address` | `pages/Fund.tsx`; route `Workspace.tsx:48` |
| SC-04 | Góp | hộp trong SC-03 | `Fund.tsx:525–565` |
| SC-05 | Ủng hộ | hộp trong SC-03 | mới |
| SC-06 | Rời quỹ | hộp trong SC-03 | `Fund.tsx:980–1001` |
| SC-07 | Tạo đề xuất | phần trong SC-03 | `Fund.tsx` (`askConfirm` ở `:816`) |
| SC-08 | Chi tiết đề xuất | `/fund/:address/proposal/:id` | `pages/Proposal.tsx`; route `Workspace.tsx:49` |
| SC-09 | Nhận phần sau giải thể | trạng thái của SC-03 | mới |
| SC-10 | Tài khoản | `/account` (mới) | mới; menu tài khoản ở `components/Layout.tsx:101` |
| SC-11 | Cộng đồng | `/organizations`, `/organizations/:id` | `pages/Organizations.tsx`; route `Workspace.tsx:42–43` |
| SC-12 | Yêu cầu chi | `/requests/:id`, phần trong SC-03 | `pages/Requests.tsx`; route `Workspace.tsx:45` |
| SC-13 | Kiểm chứng | `/audit/:address?` | `pages/Audit.tsx`; nút ở `Fund.tsx:1054–1056` |
| SC-14 | Thông báo | `/notifications` (mới) | mới |
| SC-15 | Việc cần làm | `/tasks` | `pages/Tasks.tsx`, `components/Inbox.tsx`; route `Workspace.tsx:38` |
| SC-16 | Đăng nhập và tạo tài khoản (thêm 13/12/2026) | `/` khi chưa đăng nhập | `App.tsx:313`; `components/SignInOptions.tsx`, `components/WalletSignIn.tsx`, `components/GoogleSignIn.tsx` |

### SC-01 Danh sách quỹ

- **Mục đích:** thấy mọi quỹ mình tham gia, theo loại.
- **Nguồn:** API `GET /funds` (thêm `template`, `theme`, `kind`, `goal`). Số dư và số đề xuất mở: chuỗi (`Home.tsx:136–147`).
- **Hành động:** mở quỹ; "Tạo quỹ" (`Home.tsx:188–199`).
- **Thành phần:** `FundCard` (§5.2), `ThemePill` (§5.3).
- **Quỹ cũ:** vẽ cùng thẻ. `theme` lấy từ bảng APP (mặc định `community`).

### SC-02 Tạo quỹ

- **Mục đích:** tạo bản nháp, mời thành viên, rồi triển khai két.
- **Thứ tự các bước trên màn hình:**
  1. Chọn **loại quỹ** (8 thẻ chọn, mỗi thẻ có hình, tên, mô tả một câu; §4.2).
  2. **Câu hỏi chọn mẫu** (R-03): "Tiền bỏ vào còn là của người bỏ, hay cho hẳn?". Đáp án đánh dấu sẵn theo mẫu gợi ý của loại; người tạo đổi được. Phao bật: ẩn bước này (§2.7).
  3. Tên (1–80 byte UTF-8; máy chủ kiểm ở `drafts.ts:124–171`), mô tả (2–500 ký tự), thành viên (2–20, R-04).
  4. **Chính sách gợi ý** ([03](03-contract.md) §2.3). **O14, sửa ngày 9/12/2026** ([README](README.md) §5): mẫu Nhóm bạn chọn sẵn "Đơn giản"; mẫu CLB chọn sẵn "Cân bằng". Người tạo đổi được sang mức khác. Muốn đổi luật **sau khi** tạo quỹ thì tạo đề xuất đổi chính sách (`SetPolicy`) để mọi người bỏ phiếu; màn hình tạo quỹ ghi câu này dưới ô chọn mức. Trên chuỗi cục bộ (chain 31337) có thêm lựa chọn "Demo: chờ 2 phút" = mức chọn sẵn của mẫu với `timelock = 120`.
     - Mọi mức PHẢI tính theo **số thành viên thật** `N`: số địa chỉ trong `members` gửi cho `createFund` lúc triển khai. KHÔNG ĐƯỢC tính theo một số cố định.
     - Ví dụ CLB, ban 5 người, mức "Cân bằng": `largeThreshold = min(5, max(3, ⌈10/3⌉)) = 4`; `vetoThreshold = max(1, ⌈5/3⌉) = 2`. Tính nhầm với `N = 2` thì ra 2 và 1.
  5. Ngưỡng duyệt `M` trong `⌊N/2⌋ + 1 … N` (R-05).
- **Kiểm ở giao diện trước khi gửi:** `60 ≤ timelock ≤ 1.209.600` với quỹ `SharedFund`, vì két từ chối `timelock < 60` ([03](03-contract.md) §2.3). Hôm nay bản nháp mặc định `timelock = 0` (`apps/backend/src/drafts.ts:51`); với `SharedFund`, máy chủ cũng PHẢI từ chối `timelock < 60` khi phao tắt.
- **Nguồn:** API `POST /drafts` (thêm `template`, `theme`), `GET /config` (`factoryAddress`).
- **Hành động:** `createFund` trên `factoryAddress` ([03](03-contract.md) §7.1), rồi `POST /drafts/:id/deployed`.
- **Luật:** R-02, R-03, R-04, R-05, R-06, R-77.
- **Quỹ cũ:** chỉ tạo khi phao bật (§2.7).

### SC-03 Trang quỹ

- **Mục đích:** một chỗ thấy tiền, phần của mình, việc cần làm, mục tiêu và ai đã góp.
- **Đầu trang:** hình loại quỹ, `ThemePill`, tên quỹ (đọc từ két), mô tả (API). Câu mẫu: "Nhóm bạn: tiền góp vẫn là của từng người" hoặc "CLB: tiền ủng hộ là cho hẳn".
- **Hai ngăn** (chuỗi): "Vốn thành viên" = `memberCapital()`; "Ngăn chung (tiền ủng hộ)" = `commonPool()`; tổng = số dư tUSD của két.
  - **Quyết định ngày 9/12/2026:** ngay dưới tiêu đề "Money in the fund" (`apps/web/src/pages/SharedFund.tsx:404`), trang quỹ `SharedFund` PHẢI có câu giải thích hai ngăn.
  - Câu PHẢI nói đủ hai ý: (1) vốn thành viên là tiền góp, vẫn là của người góp, rời quỹ thì mang phần mình đi (R-24); (2) ngăn chung là tiền ủng hộ, cho hẳn, không ai mang đi khi rời quỹ (R-21).
  - Ví dụ câu tiếng Anh: "Member capital is what members contributed: it is still theirs, and each member takes their share when they leave. The common pool holds donations: they are gifts and stay in the fund."
- **Phần của bạn** (chuỗi, chỉ khi là thành viên): "Nếu rời quỹ bây giờ, bạn nhận" = `previewExit(ví)` (R-65, B5). KHÔNG tự tính.
- **Ai đã góp, ai chưa** (M2; mức theo O1). Danh sách thành viên đọc `members()`. Số đã góp đọc `contributedBy(thành viên)` từ chuỗi (R-71). Tên hiển thị lấy từ API (`GET /funds/:address/members`, `drafts.ts:433`). Mỗi người có `contributedBy = 0` có nút "Nhắc":
  - vô hiệu khi `nextAllowedAt` (từ `GET /funds/:address/reminders/mine`) còn ở tương lai, kèm câu "Nhắc lại được sau 14:05";
  - vô hiệu với chính mình;
  - bấm thì gọi `POST /funds/:address/reminders`.
- **Mục tiêu góp** (M1): `GoalBar` (§5.6). Thành viên thấy nút "Đặt mục tiêu" và "Bỏ mục tiêu" (`PUT`, `DELETE /funds/:address/goal`). Ai được đặt: R-79 (xem §7).
- **Việc cần làm:** `AttentionBar` (§5.7). **Code 13/12/2026:** chưa có trên SC-03 (PR #28 ghi là việc còn lại).
- **Kiểm chứng (code 13/12/2026):** trang quỹ `SharedFund` có liên kết "Run verification" tới SC-13 (`apps/web/src/pages/SharedFund.tsx:399–400`).
- **Nút tiền:** Nhóm bạn: nút chính "Góp" (SC-04), nút phụ "Ủng hộ". CLB: nút chính "Ủng hộ" (SC-05); thành viên ban duyệt vẫn thấy "Góp" (R-20). Theo R-03.
- **Lịch sử:** `GET /funds/:address/history`. Thêm câu cho event mới, ví dụ:
  - `Donated`: "{địa chỉ} ủng hộ 500 tUSD vào ngăn chung";
  - `MemberExited` lý do 0: "{tên} rời quỹ, nhận 120 tUSD";
  - `ProposalApproved`: "Đề xuất #3 đủ phiếu, chờ tới 15:02";
  - `FundClosed`: "Quỹ đã giải thể; 300 tUSD ngăn chung chuyển cho {người nhận}".
- **Kiểm chứng:** xem SC-13.
- **Người ngoài quỹ** (đã đăng nhập, không là thành viên): mở được trang bằng link, vì route có sẵn (`Workspace.tsx:48`) và số dư, đề xuất đọc từ chuỗi. Thấy nút "Ủng hộ" (SC-05) và nút "Thực thi" (SC-08).
  - **Quyết định ngày 9/12/2026:** với quỹ `SharedFund`, **ai đã đăng nhập cũng xem được tab lịch sử**. `GET /funds/:address/history` chỉ đòi đăng nhập khi `drafts.fund_kind = 'shared'` (`apps/backend/src/indexer.ts:185–200`). Đây là việc tầng 2 "lịch sử cho người ngoài" ([07](07-plan.md) §4.2). Quỹ cũ: lịch sử vẫn chỉ cho thành viên.
  - Người ngoài vẫn **không** thấy tab yêu cầu chi và tên thành viên: các API này trả 403 nếu người gọi không là thành viên quỹ, thành viên cộng đồng của quỹ, hay thành viên trên chuỗi (`requireFundMember`, `apps/backend/src/helpers.ts:30–71`; dùng ở `drafts.ts:490`, `requests.ts:50`). Giao diện ẩn các tab này với người ngoài thay vì hiện lỗi.
- **Luật:** R-20–R-27, R-43, R-50, R-65, R-70, R-71, R-72, R-75.
- **Quỹ cũ:** không có hai ngăn, `previewExit`, M1, nút "Nhắc", "Ủng hộ". Giữ các khối hiện có, kể cả phần ước tính hoàn tiền bằng `readShare` (`apps/web/src/chain.ts:330`, `Fund.tsx:217–220`).

### SC-04 Góp

- **Mục đích:** thành viên bỏ tiền vào ngăn vốn và nhận đơn vị sở hữu.
- **Hộp xác nhận** (§5.5): "Số tiền"; "Đơn vị sở hữu nhận được" = `previewContribute(x)` (chuỗi); "Quyền dùng token" = đúng số tiền, cho đúng địa chỉ két.
- **Giải thích trước lần góp đầu** (R-27): "Khoản chi trừ vào tiền ủng hộ trước. Khi tiền ủng hộ hết, phần còn lại trừ vào tiền góp theo tỷ lệ phần góp."
- **Hành động:** `approve(két, x)` nếu hạn mức chưa đủ, rồi `contribute(x)` ([03](03-contract.md) §7.3). Như `Fund.tsx:534–565`, đổi ABI theo loại két.
- **Luật:** R-20, R-25, R-26, R-27, R-65.
- **Quỹ cũ:** như hôm nay.

### SC-05 Ủng hộ

- **Mục đích:** bất kỳ ai (kể cả người ngoài quỹ) cho tiền vào ngăn chung.
- **Hộp xác nhận** (§5.5) có ô đánh dấu R-72. Áp cho mọi quỹ `SharedFund`, mọi loại.
- **Hành động:** `approve(két, x)` đúng số, rồi `donate(x)` ([03](03-contract.md) §7.3).
- **Ai thấy nút:** mọi người đã đăng nhập, mở được trang quỹ. Người ngoài cần đọc trang quỹ qua `GET /funds/:address/profile` (§7).
- **Luật:** R-21, R-26, R-72, R-78, R-L1 (người ủng hộ không có lối ra).
- **Quỹ cũ:** không có nút này.

### SC-06 Rời quỹ

- **Mục đích:** thành viên rời quỹ và nhận phần vốn của mình (K1).
- **Hộp xác nhận** (§5.5, `tone: "danger"`): "Bạn nhận về" = `previewExit(ví)` **đọc từ két khi mở hộp** (R-65). Thêm: "Đề xuất đang mở sẽ bị thay thế: N" (R-12) và "Ngăn chung không đi theo bạn" (R-24).
- **Không cho bấm khi:** quỹ đã đóng (`closed()`), hoặc `memberCount() < 2`. Câu lý do: "Bạn là thành viên cuối cùng. Hãy tạo đề xuất giải thể." (R-50)
- **Hành động:** `leave()` ([03](03-contract.md) §7.4). Báo thành công bằng `payout` trong event `MemberExited` của biên nhận, không bằng số đã ước tính.
- **Luật:** R-12, R-24, R-50, R-65.
- **Quỹ cũ:** như hôm nay (`Fund.tsx:980–1001`, dùng `myShare`).

### SC-07 Tạo đề xuất

- **Mục đích:** thành viên đề xuất một trong 7 loại (R-30).
- **Các ô theo loại** ([03](03-contract.md) §7.5): Chi tiền (người nhận, số tiền); Thêm, Loại, Thay ví (địa chỉ); Đổi ngưỡng; Đổi chính sách (3 mức gợi ý); **Giải thể**.
- **Giải thể** (O2, theo phương án (a)): ô "Người nhận ngăn chung" bắt buộc. Hộp xác nhận hiện "Ngăn chung hiện có" = `commonPool()` (chuỗi) và câu "Khi giải thể, toàn bộ ngăn chung chuyển cho địa chỉ này. Mỗi thành viên tự nhận phần vốn." Nếu phải cắt sang phương án (b) ([07](07-plan.md) §6.1): bỏ ô người nhận; chặn nút khi `commonPool() > 0`, kèm câu "Hãy chi hết ngăn chung trước".
- **Nhãn R-73:** khi người nhận (của khoản chi hoặc của ngăn chung) có trong `members()`, hiện "Người nhận là thành viên duyệt", cả ở form lẫn ở SC-08. Có thì tốt.
- **Hộp xác nhận:** loại; người nhận; số tiền; "Số phiếu cần" tính theo [03](03-contract.md) §7.5 từ `policy()`, `threshold()`, `memberCount()` và số dư đọc từ két; mô tả (1–280 byte, R-31).
- **Hành động:** `createProposal(kind, target, value, description)`. Sau khi tạo: đề nghị "Đồng ý luôn" bằng giao dịch thứ hai (R-35).
- **Luật:** R-30–R-35, R-53, R-73.
- **Quỹ cũ:** không có Giải thể.

### SC-08 Chi tiết đề xuất: bỏ phiếu, phủ quyết, hủy, thực thi

- **Nguồn:** `getProposal(id)`, `state(id)`, `votes(id, ví)`, `vetoed(id, ví)`, `requiredApprovals(id)` (chuỗi, [03](03-contract.md) §7.7). Nhãn theo §5.4.
- **Đồng hồ đếm ngược** theo **giờ thật** của máy (`Date.now()`), so với các mốc đọc từ két (R-81). KHÔNG theo giờ của khối mới nhất như `Proposal.tsx:516–518` hôm nay, vì Anvil chỉ sinh khối khi có giao dịch:
  - `Active`: "Còn … để bỏ phiếu" tới `deadline`;
  - `Timelocked`: "Thực thi được sau …" tới `executableAt`;
  - `Executable`: "Phải thực thi trước …" tới `executionDeadline` (R-44).
- **Trạng thái hiện trên màn hình khi chưa có khối mới.** `state(id)` đọc ở khối mới nhất có thể còn trạng thái cũ. Giao diện hiện theo giờ thật:
  - `Timelocked` và `now ≥ executableAt`: "Sẵn sàng thực thi", hiện nút Thực thi;
  - `Active` và `now ≥ deadline`: "Hết hạn bỏ phiếu", ẩn nút bỏ phiếu;
  - `Executable` và `now ≥ executionDeadline`: "Quá hạn thực thi", ẩn nút.
- **Trước khi ký** thực thi: đọc lại `state(id)` với `blockTag: "pending"`. Đã đo trên Anvil 1.8.1 ngày 8/12/2026, khi không có khối mới: `eth_call` ở `latest` dùng giờ của khối cuối; `eth_call` ở `pending` và `eth_estimateGas` dùng giờ thật. Vì vậy giao dịch thực thi gửi được ngay khi giờ thật qua `executableAt`, và khối mới chứa nó mang giờ thật. KHÔNG mô phỏng giao dịch bằng `eth_call` ở `latest` trước khi gửi: két sẽ báo `NotExecutable`.
- **Nút theo trạng thái** (`SharedFund`):

| Trạng thái | Nút | Ai thấy | Hàm |
|---|---|---|---|
| `Active` | Đồng ý / Từ chối | thành viên chưa bỏ phiếu | `vote(id, bool)` |
| `Active`, `Timelocked`, `Executable` | Hủy | người đề xuất | `cancel(id)` |
| `Timelocked` | Phủ quyết | thành viên chưa phủ quyết, khi `vetoThreshold > 0`; chủ ví cũ ở đề xuất thay ví | `veto(id)` |
| `Executable` | Thực thi | **mọi người**, kể cả người ngoài quỹ (R-43; O7) | `execute(id)` |

- **Không còn:** nút "Xếp hàng" (`queue`, `Proposal.tsx:275`) và lựa chọn gửi phiếu hộ (`Proposal.tsx:186`, `:232–237`) với quỹ `SharedFund` (R-40, R-74).
- **Thực thi lỗi vì thiếu tiền** (R-45): hiện câu lỗi `InsufficientBalance`; đề xuất vẫn chờ, thử lại được trong hạn.
- **Dòng "Note" trong hộp xác nhận (R-73, code 13/12/2026):** khi người nhận của khoản chi (hoặc của giải thể) là thành viên duyệt, hộp xác nhận có thêm dòng "Note" với nội dung "The recipient is an approving member." (`apps/web/src/pages/SharedProposal.tsx:202–204`, `:226`; quỹ cũ: `apps/web/src/pages/Proposal.tsx:196`, `:216`).
- **Luật:** R-35–R-46, R-73, R-74.
- **Quỹ cũ:** giữ nút "Xếp hàng", gửi phiếu hộ, và luật "chỉ người đã đồng ý mới thực thi" (`CommunityFund.sol:337`).

### SC-09 Nhận phần sau giải thể

- **Khi nào:** `closed() = true`. SC-03 chuyển sang dạng chỉ đọc. Mọi nút góp, ủng hộ, đề xuất, rời quỹ bị ẩn (R-54).
- **Khối chính:** "Phần của bạn" = `previewClaim(ví)` (chuỗi); nút "Nhận phần" gọi `claim()` ([03](03-contract.md) §7.4). Đã nhận (không còn trong `members()`): "Bạn đã nhận phần."
- **Thêm:** "Không có hạn chót để nhận." Người nhận cuối lấy hết số dư còn lại (R-54).
- **Luật:** R-53, R-54, R-65.
- **Quỹ cũ:** không có.

### SC-10 Tài khoản

- **Mục đích:** xem địa chỉ ví, xuất chìa (A4), đăng xuất.
- **Nội dung:**
  - địa chỉ ví (EIP-55, nút sao chép);
  - tên đăng nhập, tên hiển thị;
  - nhãn R-66 khi `keySeenByServer = true`: "Máy chủ đã từng thấy chìa của tài khoản này";
  - khối "Xuất chìa" theo đúng [04](04-wallet-auth.md) §6 (R-64, R-68).
- **Code 13/12/2026:**
  - Khối "Signing wallet" (A5; `apps/web/src/components/ConnectWallet.tsx:35–64`; `apps/web/src/pages/Account.tsx:29`). Câu trạng thái: "MetaMask signs for this account.", "This browser signs with your password-protected key." hoặc "This account signs with MetaMask. Connect it to sign.". Nút "Connect MetaMask" hoặc "Stop using MetaMask".
  - Khối "Google sign-in" với nút "Link Google" (A7; `apps/web/src/components/LinkGoogle.tsx`; `Account.tsx:30`). Chỉ hiện khi máy chủ bật Google.
  - **Tài khoản A6** (chỉ MetaMask) **không có** khối xuất chìa: khối chỉ hiện khi `user.hasPassword` (`Account.tsx:40`), vì chìa nằm trong MetaMask ([04](04-wallet-auth.md) §8.3).
  - Tài khoản A6 chưa có tên (tạo trước ngày 13/12): khối "Choose a username" với ô Username và nút "Save username", gọi `POST /account/username`; chọn được **một lần** (`Account.tsx:37`, `:58`). Tên đã có: "This username is already taken. Choose another username."
- **Nguồn:** `GET /me`; các endpoint của [04](04-wallet-auth.md) §10.
- **Lối vào:** một mục mới trong menu tài khoản (`components/Layout.tsx:101`).
- **Quỹ cũ:** không liên quan.

### SC-11 Cộng đồng

- **Mục đích:** một cộng đồng có nhiều quỹ (cấu trúc của mẫu `dfund-gardens-ui.html:386–436`).
- **Tới 15/12:** giữ `pages/Organizations.tsx`. **Tầng 2** ([07](07-plan.md) §4.2; [06](06-gap.md) GAP-27): thêm lưới `FundCard` (§5.2) của các quỹ thuộc cộng đồng ngay trên trang cộng đồng, dùng lại bộ lọc `organization_id` của `Home.tsx:49–122`. Thêm `AttentionBar` (§5.7). Thanh tab của mẫu (Ngân quỹ, Đề xuất, Thành viên, Minh bạch; `:397–399`): để sau 15/12.
- **Nguồn:** API `/organizations/:id` (`apps/backend/src/organizations.ts:47`), `GET /funds`; số dư từ chuỗi.
- **Luật:** câu "Joining does not grant payment approval rights." giữ nguyên (`Organizations.tsx:202`). Vào cộng đồng không cho quyền duyệt chi.
- **Code 13/12/2026 (PR #28):** trang cộng đồng có `AttentionBar` (§5.7; `apps/web/src/pages/Organizations.tsx:175`, chỉ khi cộng đồng có quỹ), rồi khối "Funds" là lưới `FundCard` của các quỹ thuộc cộng đồng (`:176–194`); không có quỹ thì "No funds in this organization yet.". Nút "View funds" vẫn giữ (`:167–172`). **Chưa làm:** thanh tab; số quỹ và tổng số dư trên danh sách `/organizations`.

### SC-12 Yêu cầu chi

- **Mục đích:** luồng yêu cầu chi và báo cáo của mẫu CLB (R-76).
- **Đổi:** nhận quỹ `SharedFund` (§2.4). Hàm `createRequestProposal` và `requestHash` giữ chữ ký ([06](06-gap.md) §3). Web gọi bằng `sharedFundAbi` (`apps/web/src/pages/Requests.tsx:317`).
- **Sau khi tạo đề xuất từ yêu cầu:** trạng thái và nút như SC-08.
- **Dòng "Note" (R-73, code 13/12/2026):** trước khi mở hộp xác nhận, trang đọc danh sách thành viên từ chuỗi; người nhận là thành viên duyệt thì hộp có dòng "Note" với nội dung "The recipient is an approving member."; đọc lỗi thì báo "Could not read the fund's members from the blockchain. Nothing was signed." và không ký (`apps/web/src/pages/Requests.tsx:322–333`).
- **Quỹ cũ:** như hôm nay.

### SC-13 Kiểm chứng

- **Hai lối vào.** (1) Liên kết "Run verification" ở trang quỹ (`Fund.tsx:1054–1056`). (2) Trang `/audit` riêng: có mục "Verify" trên thanh điều hướng (`apps/web/src/components/Layout.tsx:75`), mở được cả khi chưa đăng nhập (`apps/web/src/App.tsx:143–144` → `apps/web/src/AuditGate.tsx:23`), và nhận **mọi địa chỉ** gõ vào (`apps/web/src/pages/Audit.tsx:126`). Danh sách chọn quỹ trên trang lấy từ `/funds` (`Audit.tsx:79–81`, `apps/web/src/components/AuditFundPicker.tsx:8`). Ẩn liên kết ở trang quỹ thôi thì chưa đủ.
- **Quỹ `SharedFund`, lối (1):** ẩn liên kết; thay bằng dòng "Chưa hỗ trợ kiểm chứng tự động cho loại quỹ này" (R-75).
- **Quỹ `SharedFund`, lối (2):** trước khi chạy phép kiểm, trang PHẢI gọi `sharedFundVersion()` trên địa chỉ đó. Gọi được thì đó là `SharedFund`: hiện đúng câu trên và KHÔNG ĐƯỢC chạy 17 phép kiểm cũ. Danh sách chọn quỹ PHẢI ghi "(chưa hỗ trợ)" cạnh quỹ `SharedFund`, hoặc bỏ chúng khỏi danh sách ([06](06-gap.md) GAP-21).
- **Quỹ cũ:** như hôm nay.
- Viết phép kiểm cho `SharedFund`: tầng 2 ([07](07-plan.md) §4.2), 6–8 giờ, theo INV của `main:docs/onchain/34`.
- **Code 13/12/2026 (PR #23; thay hai gạch "Quỹ `SharedFund`" ở trên):** phép kiểm cho `SharedFund` đã có. Trang `/audit` gọi `sharedFundVersion()` trước (`apps/web/src/pages/Audit.tsx:111`); với quỹ `SharedFund` thì chạy **24 phép kiểm** chỉ đọc chuỗi (`packages/shared/src/sharedAudit.ts:929–1006`) và hiện báo cáo `SharedAuditReportView` (`Audit.tsx:187`), qua hết thì "All N checks passed across … events and … token transfers" (`apps/web/src/components/SharedAuditReport.tsx:74`). Trang quỹ `SharedFund` có liên kết "Run verification" (`apps/web/src/pages/SharedFund.tsx:399–400`). Luật: R-75.

### SC-14 Thông báo (M2, O16)

- **Mục đích:** đọc lời nhắc góp (M2) và bốn loại thông báo của O16 (R-80).
- **Lối vào:** chuông "Thông báo · N" trên thanh trên cùng (như mẫu `dfund-gardens-ui.html:374`). `N` = `unread` của `GET /notifications`; `N = 0` thì chỉ hiện "Thông báo". Web gọi `GET /notifications` khi tải trang và mỗi 30 giây khi tab đang mở. Vì vậy N-04 hiện chậm nhất 30 giây sau `executableAt`.
- **Nội dung:** danh sách mới nhất trước. Mỗi dòng: hình loại quỹ, câu ở §3.2, thời gian. N-01, N-03, N-04 dẫn tới SC-08; `reminder` và N-08 dẫn tới SC-03. Dòng chưa đọc in đậm.
- **Hành động:** mở danh sách thì gọi `POST /notifications/read` với `{"all": true}`.
- **Không có:** email, đẩy thông báo ra ngoài, tự trừ tiền (R-71, R-82).

### SC-15 Việc cần làm

- **Đổi:** khi tính việc, dùng bảng trạng thái theo loại két (§5.4). Thêm việc "Thực thi" cho đề xuất `Executable` của `SharedFund`, cho **mọi** thành viên (R-46).
- **Nguồn:** chuỗi, như `components/Inbox.tsx` hôm nay.

### SC-16 Đăng nhập và tạo tài khoản

Thêm ngày 13/12/2026, ghi theo code trên `demo` `76c769d`. Màn này đã có từ trước (form tên + mật khẩu, A1/A2); mã SC-16 được cấp để ghi phần MetaMask và Google.

- **Vị trí:** dưới form mật khẩu, `SignInOptions` gồm `WalletSignIn` và `GoogleSignIn` (`apps/web/src/App.tsx:313`; `apps/web/src/components/SignInOptions.tsx`).
- **Đăng nhập (A3):** câu "Or use a wallet you already have." và nút "Sign in with MetaMask" (`apps/web/src/components/WalletSignIn.tsx:84–87`). Ví chưa có tài khoản: "This MetaMask account has no DFund account yet. Choose Create an account to make one." (`apps/web/src/walletSession.ts:31–41`).
- **Tạo tài khoản (A6):** câu "Or create an account without a password. MetaMask keeps your key and signs; DFund never sees it. Friends find you by your username.", ô "Username" (cùng luật và câu báo lỗi với form mật khẩu), ô "Display name", nút "Create account with MetaMask". Tên đã có: "This username is already taken. Choose another username.", báo trước khi MetaMask ký. Ví đã có tài khoản: "…already has a DFund account. Sign in with MetaMask instead." ([04](04-wallet-auth.md) §8.3).
- **Google (A7):** nút "Continue with Google" chỉ hiện khi máy chủ đặt `GOOGLE_CLIENT_ID` (`apps/web/src/components/GoogleSignIn.tsx:133`). Google chưa có tài khoản thì mở hộp "Create your DFund account" với ô Username và Wallet password (`:243–290`; R-83). Script Google chạy ở một lần tải trang riêng, không chung trang với mật khẩu ví hay chìa (`apps/web/src/pageIsolation.ts`; ADR-013 #8).
- **Chưa kiểm:** với MetaMask thật và tài khoản Google thật (test giao diện dùng ví giả lập).
- **Luật:** R-60, R-63, R-67, R-69, R-83.

---

## 7. API mới hoặc đổi

Định dạng chung (giữ như code hôm nay):
- Lỗi trả `{"error": "<câu>"}` kèm mã HTTP (`ClientError`).
- Địa chỉ trong response dùng EIP-55, trong CSDL dùng chữ thường.
- Tiền là chuỗi đơn vị gốc.
- "Đăng nhập" = có cookie phiên hợp lệ.
- "Thành viên trên chuỗi" = `isMember(người gọi)` đọc từ két **lúc xử lý yêu cầu**. Không dùng `requireFundMember` (`apps/backend/src/helpers.ts:30`), vì hàm đó nhận cả thành viên cộng đồng.

**Không endpoint nào dưới đây tạo đề xuất, bỏ phiếu, phủ quyết, hủy, thực thi, góp, ủng hộ, rời quỹ hay nhận phần** (R-74).

| Endpoint | Đổi | Quyền | Request | Response 200/201 | Lỗi |
|---|---|---|---|---|---|
| `GET /config` | Đổi | Công khai | — | §2.3 | — |
| `POST /drafts` | Đổi (`drafts.ts:124`) | Đăng nhập | Thêm `template` (`"friends"` \| `"club"`), `theme` (mã §4.2) | Như hôm nay, thêm `template`, `theme` | 400 `template` hoặc `theme` sai; 400 `template ≠ "club"` khi phao bật; 400 `timelock < 60` khi phao tắt |
| `GET /drafts`, `GET /drafts/:id`, `GET /funds` | Đổi (`drafts.ts:173`, `:182`, `:422`) | Như hôm nay | — | Thêm `template`, `theme`, `kind` (`"shared"` \| `"legacy"` \| `null` khi chưa triển khai), `goal` | — |
| `POST /drafts/:id/deployed` | Đổi (`drafts.ts:372`) | Như hôm nay | Như hôm nay | Như hôm nay, thêm `kind` | 400 giao dịch tới xưởng không được nhận (§2.4) |
| `GET /funds/:address/profile` | **Mới** | Đăng nhập (kể cả người ngoài quỹ, để ủng hộ) | — | `{fundAddress, name, description, template, theme, kind, organizationId, goal}` | 404 quỹ không có trong `drafts` |
| `PUT /funds/:address/goal` | **Mới** | Thành viên trên chuỗi (R-79) | `{amount, deadline}` | `{goal}` | 400 sai định dạng; 403 không phải thành viên; 404; 409 quỹ cũ hoặc `closed() = true` |
| `DELETE /funds/:address/goal` | **Mới** | Thành viên trên chuỗi (R-79) | — | `{goal: null}` | 403; 404; 409 quỹ cũ |
| `POST /funds/:address/reminders` | **Mới** | Thành viên trên chuỗi | `{member}` | 201 `{id, createdAt, nextAllowedAt}` | thứ tự kiểm ở dưới |
| `GET /funds/:address/reminders/mine` | **Mới** | Đăng nhập | — | `{reminders: [{member, nextAllowedAt}]}`: lời nhắc người gọi đã gửi trong 24 giờ qua | 404 |
| `GET /notifications` | **Mới** | Đăng nhập | — | `{notifications: [...], unread}`; tối đa 50 dòng mới nhất. Trước khi đọc, tạo các thông báo O16 còn thiếu (§3.2) | — |
| `POST /notifications/read` | **Mới** | Đăng nhập; chỉ thông báo của mình | `{ids: [uuid]}` (1–50) hoặc `{all: true}` | `{unread}` | 400 |
| `POST /relay/vote` | Đổi (`relayer.ts:44`) | Như hôm nay | Như hôm nay | Như hôm nay | **409** khi quỹ là `SharedFund` (§2.4) |
| `POST /funds/:address/requests` | Đổi (`requests.ts:81`) | Như hôm nay | Như hôm nay | Như hôm nay | Nhận thêm `SharedFund` (§2.4) |

**`goal`:** `{"amount": "<đơn vị gốc>", "deadline": "<ISO 8601 UTC>", "updatedBy": "<địa chỉ>", "updatedAt": "<ISO>"}` hoặc `null`.

Kiểm `PUT /goal`:
1. `amount`: chuỗi chữ số, không có số 0 đứng đầu, `1 ≤ amount ≤ 10¹⁵` (tức tối đa 1 tỷ tUSD).
2. `deadline`: thời điểm hợp lệ, `now + 1 giờ ≤ deadline ≤ now + 365 ngày`.

**Ai được đặt mục tiêu:** R-79 ([02](02-rules.md) §8). Chỉ thành viên của quỹ (đọc `isMember` từ két) đặt, đổi hoặc bỏ mục tiêu.

Ví dụ `PUT /funds/0x…/goal`:

```json
{ "amount": "10000000000", "deadline": "2026-12-31T17:00:00Z" }
```

**`POST /funds/:address/reminders`: thứ tự kiểm.**

| Bước | Kiểm | Lỗi |
|---|---|---|
| 1 | Đăng nhập | 401 |
| 2 | Quỹ có trong `drafts`, `fund_kind = 'shared'` | 404 / 409 "Reminders are only available for new funds." |
| 3 | `member` là địa chỉ hợp lệ, khác người gọi | 400 |
| 4 | Người gọi là thành viên trên chuỗi | 403 |
| 5 | `member` là thành viên trên chuỗi | 400 |
| 6 | `contributedBy(member) = 0` (chuỗi) | 409 "This member has already contributed." |
| 7 | `member` có tài khoản (`users`) | 404 "This member has no DFund account to notify." |
| 8 | Không có lời nhắc nào từ người gọi tới `member` trong quỹ này trong 24 giờ qua (R-71) | 429, kèm `{"retryAfter": <giây>}` |

Bước 8 và lệnh chèn chạy trong cùng một transaction (§3.2). `nextAllowedAt = createdAt + 24 giờ`.

Ví dụ một dòng của `GET /notifications`:

```json
{
  "id": "6f1c…",
  "kind": "reminder",
  "fund": { "address": "0xAbC…", "name": "Quỹ cà phê thứ Bảy", "theme": "friends" },
  "sender": { "address": "0xDeF…", "displayName": "thanh_vien_a" },
  "createdAt": "2026-12-09T08:15:00Z",
  "readAt": null
}
```

Ví dụ một dòng N-04 (không có `sender`):

```json
{
  "id": "9a2e…",
  "kind": "N-04",
  "fund": { "address": "0xAbC…", "name": "Quỹ cà phê thứ Bảy", "theme": "friends" },
  "proposalId": "3",
  "sender": null,
  "createdAt": "2026-12-09T08:17:00Z",
  "readAt": null
}
```

`fund.name` lấy từ `drafts.name` (dữ liệu APP, chỉ để hiển thị).

---

## 8. Tiêu chí xong

### 8.1 S3 (máy chủ)

- [ ] T-73 ([03](03-contract.md) §11): sau `pnpm demo:reset`, `pnpm demo` ghi đủ `tokenAddress`, `factoryAddress`, `sharedFactoryAddress`; lần chạy thứ hai in "Using existing factories". Sửa một file két rồi chạy lại: script dừng và nhắc làm mới.
- [ ] Thông báo O16, mỗi ca một test: tạo sự kiện trong `fund_events`, gọi `GET /notifications` hai lần, có đúng một hàng. Người đề xuất không nhận N-01 của chính mình. N-04: trước `executableAt` không có; sau đó có; đề xuất đã thực thi, bị phủ quyết, bị hủy hoặc đã có `EpochAdvanced` sau khi duyệt thì không có. `MemberExited` với `reason = 2` không tạo N-08.
- [ ] `pnpm demo` đặt `SHARED_FACTORY_ADDRESS`. `/config` trả đúng §2.3 khi phao tắt và khi `FALLBACK_MODE=1`.
- [ ] Test cho `verifyFundDeployment`, mỗi ca một test:
  - giao dịch tới xưởng cũ khi phao tắt: bị từ chối;
  - giao dịch tới xưởng mới: được nhận, `kind = "shared"`;
  - giao dịch tới xưởng cũ khi phao bật: được nhận, `kind = "legacy"`.
- [ ] Test: `POST /relay/vote` với quỹ `SharedFund` trả 409 và **không** gọi mô phỏng hay gửi giao dịch.
- [ ] Test: `POST /funds/:address/requests` nhận quỹ `SharedFund`.
- [ ] Test indexer: một quỹ `SharedFund` phát đủ 19 loại event ở [03](03-contract.md) §8; `fund_events` có đủ 19 tên. Một log lạ làm indexer ghi lỗi và không tiến con trỏ.
- [ ] Test API: `template`, `theme` sai bị từ chối. `goal` sai định dạng, ngoài khoảng, người gọi không phải thành viên: bị từ chối.
- [ ] Test reminders: mỗi bước 2–8 của bảng ở §7 có ít nhất một ca lỗi. Lời nhắc thứ hai trong 24 giờ trả 429.
- [ ] Test liệt kê mọi route: không route mới nào có tên hay tác dụng thuộc danh sách R-74.
- [ ] `pnpm --filter @dfund/backend test` và `pnpm --filter @dfund/shared test` qua. Dán kết quả thật vào PR.

### 8.2 S4 (giao diện)

- [ ] Trên Anvil, đồng hồ về 0 mà không có giao dịch mới: trang tự hiện "Sẵn sàng thực thi", và bấm Thực thi thì giao dịch thành công (R-81).
- [ ] Chuông: số chưa đọc đúng; mở danh sách thì về 0; N-04 hiện trong vòng 30 giây sau `executableAt`.

- [ ] Mở một quỹ `SharedFund` và một quỹ cũ cạnh nhau. Nhãn trạng thái đúng bảng của từng loại (§5.4), kể cả "Hết hạn bỏ phiếu" khác "Quá hạn thực thi".
- [ ] Hộp "Rời quỹ" hiện đúng `previewExit` đọc từ két. Kiểm bằng cách so với lệnh `cast call <két> "previewExit(address)" <ví>`.
- [ ] Hộp "Ủng hộ" không cho ký khi chưa đánh dấu ô R-72, ở mọi loại quỹ.
- [ ] Quỹ `SharedFund`: không có nút "Xếp hàng", không có gửi phiếu hộ. Người ngoài quỹ thấy nút "Thực thi" khi `Executable`. **Sửa 13/12/2026 theo R-75 mới:** liên kết "Run verification" mở `/audit` của quỹ; trang chạy 24 phép kiểm `SharedFund` và qua hết trên quỹ demo (SC-13).
- [ ] Tạo được quỹ cho cả hai mẫu. Chọn được 8 loại (hoặc 3 loại nếu cắt). Phao bật: câu hỏi mẫu ẩn, dòng báo hiện.
- [ ] Mỗi loại quỹ dùng đúng 9 biến ở §4.3. Mọi cặp màu đạt bảng tương phản ở §4.3 và §5.4: đo lại bằng công cụ của trình duyệt trên ít nhất 3 loại dùng trong demo.
- [ ] M1: thanh tiến độ khớp `totalContributed + totalDonated` đọc từ két. M2: nút "Nhắc" vô hiệu đúng 24 giờ; SC-14 hiện lời nhắc ở tài khoản người nhận.
- [ ] Giải thể (theo O2 đã chốt), rồi "Nhận phần": số nhận khớp `previewClaim`.
- [ ] `pnpm --filter web typecheck`, `lint`, `test`, `build` qua. Dán kết quả thật vào PR.
