# 02 — Quy ước viết tài liệu và mã nguồn

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Áp dụng cho | Mọi tài liệu trong `docs/`, mọi mã trong repo, mọi commit và PR. Áp dụng như nhau cho người và cho trợ lý AI |
| Liên quan | [README](README.md), [01 Thuật ngữ](01-glossary.md), [CONTRIBUTING](../.github/CONTRIBUTING.md) |

Mục tiêu: mọi tài liệu đọc như do **một người** viết, mọi đoạn mã trông như do **một người** viết. Khi một quy ước ở đây mâu thuẫn với thói quen cá nhân, quy ước thắng. Muốn đổi quy ước thì sửa tài liệu này trong một PR riêng.

---

## Phần A. Tài liệu

### A1. Ngôn ngữ

| Thành phần | Ngôn ngữ |
|---|---|
| Nội dung tài liệu | **Tiếng Việt có dấu** |
| Tên file, tên thư mục | **Tiếng Anh**, `kebab-case` |
| Định danh trong mã (hàm, biến, sự kiện, lỗi, cột CSDL, khóa JSON, mã lỗi API) | Tiếng Anh, viết đúng như trong mã, đặt trong `code` |
| Nhãn quyết định | Giữ nguyên tiếng Anh: `DECIDED`, `PROPOSED`, `OPEN QUESTION`, `OUT OF SCOPE` |
| Thuật ngữ nghiệp vụ | Theo [01 Thuật ngữ](01-glossary.md). Không tự đặt từ mới cho khái niệm đã có tên |

Lần đầu dùng một thuật ngữ kỹ thuật tiếng Anh trong một tài liệu, viết kèm nghĩa tiếng Việt: "thời gian chờ (timelock)". Các lần sau dùng một cách gọi duy nhất.

### A2. Tên file và đánh số

- Dạng `NN-english-slug.md`, `NN` là hai chữ số theo nhóm:

| Khoảng | Nhóm | Thư mục |
|---|---|---|
| 00–09 | Chung (tổng quan, thuật ngữ, quy ước) | `docs/` |
| 10–19 | Sản phẩm | `docs/product/` |
| 20–29 | Kiến trúc | `docs/architecture/` |
| 30–39 | On-chain | `docs/onchain/` |
| 40–49 | Off-chain | `docs/offchain/` |
| 50–59 | Bảo mật | `docs/security/` |
| 60–69 | Chất lượng | `docs/quality/` |
| 70–79 | Vận hành | `docs/operations/` |
| 80–89 | Trải nghiệm người dùng | `docs/ux/` |
| 90–99 | Dự án, tham khảo | `docs/project/` |

- ADR: `docs/adr/ADR-NNN-english-slug.md`, `NNN` ba chữ số, tăng dần, không dùng lại.
- **Không đổi tên hay đánh số lại** một file đã có link trỏ tới. Nếu buộc phải đổi, sửa mọi link trong cùng thay đổi.

### A3. Khung của một tài liệu

```markdown
# NN — Tiêu đề tiếng Việt

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-…](…) |
| Liên quan | [..](..) |

Một đoạn ngắn: tài liệu này trả lời câu hỏi gì, là nguồn chuẩn cho điều gì.

## 1. Mục đầu tiên
### 1.1 Mục con
```

- Tiêu đề cấp 1 duy nhất, có số của file và dấu gạch dài `—`.
- Mục cấp 2 đánh số `## 1.`, `## 2.`; mục cấp 3 đánh số `### 1.1`. Tham chiếu chéo dùng ký hiệu `§`: "[30](…) §5.2".
- Một tài liệu một chủ đề. Khi một mục phình to thành chủ đề riêng, tách ra file mới.

### A4. Ngôn ngữ chuẩn (normative)

| Từ | Nghĩa | Tương đương RFC 2119 |
|---|---|---|
| **PHẢI** | Bắt buộc, không ngoại lệ | MUST |
| **KHÔNG ĐƯỢC** | Cấm tuyệt đối | MUST NOT |
| **NÊN** | Mặc định phải làm; không làm thì ghi lý do | SHOULD |
| **KHÔNG NÊN** | Mặc định không làm; làm thì ghi lý do | SHOULD NOT |
| **CÓ THỂ** | Được phép, tùy chọn | MAY |

Chỉ viết HOA khi từ đó mang nghĩa chuẩn. Trong câu bình thường viết thường.

### A5. Nhãn quyết định

| Nhãn | Nghĩa | Được làm gì |
|---|---|---|
| `DECIDED` | Hai thành viên đã đồng ý | Xây dựng trên nó. Muốn đổi phải có ADR mới thay thế |
| `PROPOSED` | Được khuyến nghị, có lý do, chờ xác nhận hoặc chờ bằng chứng từ spike | Lên kế hoạch theo nó. Không làm việc khó đảo ngược dựa trên nó |
| `OPEN QUESTION` | Chưa giải quyết | Nghiên cứu. Không cài đặt thứ phụ thuộc vào nó |
| `OUT OF SCOPE` | Loại trừ rõ ràng | Không cài đặt. Chỉ nhắc như hướng mở rộng |

Chỉ hai thành viên nhóm được nâng nhãn. Trợ lý AI không bao giờ tự nâng nhãn.

### A6. Định danh

| Tiền tố | Dùng cho | Nguồn chuẩn |
|---|---|---|
| `PS-NN` | Persona | [10](product/10-users-and-use-cases.md) |
| `UC-NN` | Tình huống sử dụng | [10](product/10-users-and-use-cases.md) |
| `GD-NN` | Giả định sản phẩm cần kiểm chứng | [10](product/10-users-and-use-cases.md) |
| `F-<mảng><NN>` | Tính năng (ví dụ `F-E03`) | [11](product/11-features.md) |
| `NFR-NN` | Yêu cầu phi chức năng | [11](product/11-features.md) |
| `BR-NN` | Quy tắc nghiệp vụ | [12](product/12-business-rules.md) |
| `LN-NN` | Luồng nghiệp vụ | [13](product/13-business-flows.md) |
| `G-NN` | Điểm quyết định quản trị | [ADR-003](adr/ADR-003-governance-model.md), [ADR-011](adr/ADR-011-governance-and-accounting.md) |
| `C-NN` | Quy tắc bắt buộc của contract | [30](onchain/30-contract-spec.md) |
| `INV-NN` | Bất biến | [34](onchain/34-invariants.md) |
| `TH-NN` | Mối đe dọa | [50](security/50-threat-model.md) |
| `K-NN` | Khóa, bí mật | [21](architecture/21-trust-and-boundaries.md) §5 |
| `N-NN` | Loại thông báo | [45](offchain/45-notifications.md) |
| `MH-NN` | Màn hình | [80](ux/80-user-experience.md) |
| `Q-NN` | Câu hỏi mở | [README](README.md) §5 |
| `SP-NN` | Spike (thử nghiệm có giới hạn thời gian) | [README](README.md) §5 |
| `ADR-NNN` | Quyết định kiến trúc | [adr/](adr/README.md) |

- ID **không bao giờ** bị đánh số lại hay dùng lại. ID bị bỏ được giữ lại với ghi chú "(đã bỏ, xem …)".
- ID mới luôn được thêm vào cuối dãy.
- Nhắc tới một quy tắc, bất biến hay mối đe dọa thì ghi ID, không chép lại nội dung.

### A7. Một nguồn sự thật

Mỗi sự thật chỉ được phát biểu **đầy đủ** ở một nơi. Nơi khác chỉ nhắc ngắn và dẫn link.

| Sự thật | Nơi duy nhất |
|---|---|
| Hằng số và hàm contract, thứ tự kiểm tra | [30](onchain/30-contract-spec.md) |
| Thuật toán trạng thái, ranh giới thời gian | [31](onchain/31-state-machines.md) |
| Công thức tiền | [32](onchain/32-share-accounting.md) |
| Sự kiện, lỗi, thông điệp lỗi | [33](onchain/33-events-and-errors.md) |
| Tham số theo từng mạng | [70](operations/70-environments-and-deployment.md) |
| Lược đồ CSDL | [42](offchain/42-data-model.md) |
| Hợp đồng API, mã lỗi API | [44](offchain/44-api.md) |
| Chữ trên giao diện | [80](ux/80-user-experience.md) |
| Quyền, khóa, bí mật | [21](architecture/21-trust-and-boundaries.md) |
| Quy ước | tài liệu này |

### A8. Liên kết

- Dùng đường dẫn tương đối. Không dùng URL tuyệt đối tới chính repo.
- Link tới mục: ghi `§` sau link (`[44](offchain/44-api.md) §3`). Không dựa vào anchor tự sinh của GitHub cho tiêu đề tiếng Việt.
- Không link tới `docs/local/` hay bất kỳ file nào không có trong repo.
- CI NÊN chạy kiểm tra link hỏng trên `docs/`.

### A9. Văn phong

- Câu ngắn, thể chủ động, một ý một câu. Nói thẳng điều cần làm.
- **Cụ thể:** con số có đơn vị ("tối đa 10 MB", "trong 24 giờ"), công thức đầy đủ, ví dụ có số liệu. Cấm các từ mơ hồ không có thước đo: "nhanh", "an toàn", "nhiều", "v.v.", "và các thứ khác".
- Dữ liệu có cấu trúc thì dùng bảng. Trình tự thì dùng danh sách đánh số.
- Không dùng emoji trong tài liệu chuẩn (riêng `✓`, `—`, `✖` được dùng trong bảng).
- Không quảng cáo, không phóng đại. Tuân theo các tuyên bố trung thực ở [21](architecture/21-trust-and-boundaries.md) §7.
- Số tiền trong ví dụ ghi rõ là đơn vị token hay đơn vị gốc.

### A10. Sơ đồ

- Dùng **Mermaid** (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`) để GitHub tự vẽ.
- Nhãn có dấu cách, dấu ngoặc hoặc ký tự đặc biệt PHẢI đặt trong ngoặc kép: `A["Ví nhúng (Privy)"]`.
- Mỗi sơ đồ có ít nhất một câu giải thích. **Chữ là chuẩn, sơ đồ chỉ minh họa:** khi sơ đồ và chữ khác nhau, chữ đúng.

### A11. Mã và giả mã trong tài liệu

- Khối mã luôn ghi ngôn ngữ (` ```solidity `, ` ```ts `, ` ```sql `, ` ```json `).
- Giả mã dùng ký hiệu ở [01](01-glossary.md) §1 (`⌊x⌋`, `mulDiv`, `clamp`…).
- Định danh trong giả mã trùng tên với mã thật.

### A12. Khi nào phải sửa tài liệu

Tài liệu PHẢI được sửa **trong cùng PR** với thay đổi hành vi:

| Thay đổi | Tài liệu phải cập nhật |
|---|---|
| Hàm, sự kiện, lỗi, lưu trữ contract | 30, 31, 32, 33, 34 + ADR (sau khi đặc tả đóng băng: cần `VERSION` factory mới) |
| Quy tắc nghiệp vụ | 12, và tài liệu on-chain/off-chain bị ảnh hưởng |
| Endpoint API | 44 |
| Bảng, cột, ràng buộc CSDL | 42 |
| Phép chiếu của indexer | 43 |
| Thông báo mới | 45 |
| Màn hình, chữ trên giao diện | 80 |
| Khóa, bí mật, dịch vụ bên ngoài mới | 21 §5 + ADR |
| Mối đe dọa mới hoặc biện pháp mới | 50 |
| Cấu hình môi trường, tham số mạng | 70 |
| Quyết định kiến trúc | ADR mới hoặc cập nhật ADR + [README](README.md) §5 |

### A13. Vòng đời tài liệu

`Bản nháp` → `Đang review` → `Đã duyệt`. Trạng thái ghi trong bảng thuộc tính. Tài liệu ở trạng thái "Đã duyệt" chỉ được sửa qua PR có người còn lại review.

---

## Phần B. Mã nguồn

### B1. Quy tắc chung

| Thành phần | Quy ước |
|---|---|
| Ngôn ngữ của định danh, chú thích, log, commit | Tiếng Anh |
| Chữ hiển thị cho người dùng | Tiếng Việt, đặt trong tệp chuỗi (`apps/web/src/i18n/vi.ts`), không viết cứng trong component |
| Định dạng | Prettier (`.prettierrc.json`: `printWidth 100`, dấu chấm phẩy, nháy kép, dấu phẩy cuối), `forge fmt` cho Solidity, `.editorconfig` (LF, UTF-8, 2 dấu cách; Solidity 4 dấu cách) |
| Chú thích | Giải thích **vì sao**, không giải thích **làm gì**. Dẫn quy tắc bằng ID khi liên quan: `// INV-29: approve exactly the amount` |
| Mã chết, mã bị comment | Xóa. Lịch sử đã có trong git |
| TODO | Dạng `// TODO(Q-01): …` hoặc kèm issue. Không có TODO trống |
| Hằng số | Không có "số ma thuật". Mọi giá trị nghiệp vụ lấy từ `packages/shared` hoặc manifest |

### B2. Đặt tên file

| Loại | Quy ước | Ví dụ |
|---|---|---|
| TypeScript (không phải component) | `kebab-case.ts` | `share-math.ts`, `proposal-status.ts` |
| React component | `PascalCase.tsx`, một component chính mỗi file | `ProposalCard.tsx` |
| React hook | `use-kebab-case.ts`, export `useCamelCase` | `use-fund.ts` → `useFund` |
| Test TypeScript | cạnh file được test, `*.test.ts(x)` | `share-math.test.ts` |
| Contract Solidity | `PascalCase.sol` | `CommunityFund.sol` |
| Test Foundry | `<Contract>.<khía cạnh>.t.sol` | `CommunityFund.vote.t.sol`, `CommunityFund.invariant.t.sol` |
| Script Foundry | `<Action>.s.sol` | `DeployFactory.s.sol` |
| Migration CSDL | `NNNN_snake_case.sql` (Drizzle sinh) | `0003_add_notifications.sql` |

### B3. TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`.
- Cấm: `any` (dùng `unknown` rồi thu hẹp), non-null assertion `!` (trừ trong test), `// @ts-ignore` (dùng `@ts-expect-error` kèm lý do), `enum` của TypeScript (dùng union chuỗi + `as const`), default export (trừ khi framework bắt buộc).
- Mọi dữ liệu vào từ bên ngoài (body request, biến môi trường, phản hồi API, dữ liệu RPC chưa có kiểu) được kiểm tra bằng **zod** tại ranh giới. Bên trong ranh giới, tin vào kiểu.
- Hàm logic nghiệp vụ là hàm thuần, không đọc thời gian hay mạng trực tiếp; thời gian được truyền vào làm tham số (để test được).
- Promise: không để promise trôi nổi (`no-floating-promises`); dùng `async/await`.
- Import: dùng `import type` cho kiểu (đã bật luật ESLint); không import vòng; module chỉ import qua `index.ts` công khai của module khác ([41](offchain/41-backend.md) §2).

| Đối tượng | Kiểu tên | Ví dụ |
|---|---|---|
| Biến, hàm | `camelCase` | `memberCapital`, `previewExit()` |
| Kiểu, interface, class, component | `PascalCase` | `ProposalView`, `FundCard` |
| Hằng số cấp module | `UPPER_SNAKE_CASE` | `MAX_MEMBERS` |
| Biến boolean | tiền tố `is`/`has`/`can`/`should` | `isMember`, `canExecute` |
| Cột CSDL, tên bảng | `snake_case` | `wallet_address`, `chain_proposals` |
| Khóa JSON của API | `camelCase` | `executableAt` |
| Mã lỗi API | `UPPER_SNAKE_CASE` | `WALLET_IN_USE` |
| Biến môi trường | `UPPER_SNAKE_CASE`, tiền tố `VITE_` cho web | `DATABASE_URL`, `VITE_CHAIN_ID` |

### B4. Tiền, địa chỉ, thời gian (bắt buộc ở mọi tầng)

| Đối tượng | Quy ước | Cấm |
|---|---|---|
| Số tiền | `bigint` (TS), `uint256` (Solidity), `NUMERIC(78,0)` (SQL), chuỗi số thập phân (JSON) | `number`, `parseFloat`, `Number(amount)`, `toFixed`, cột `float`/`double` (INV-27) |
| Đổi đơn vị | Chỉ qua `parseAmount`/`formatAmount` của `packages/shared/money` | Tự nhân chia với `10 ** decimals` ở nơi khác |
| Địa chỉ | Kiểu `Address` của viem; chuẩn hóa bằng `getAddress`; CSDL lưu chữ thường; API và giao diện trả EIP-55 | So sánh chuỗi địa chỉ không chuẩn hóa |
| Thời gian chuỗi | `bigint` giây (`uint64`) | `Date` cho logic on-chain |
| Thời gian ứng dụng | UTC; API dùng ISO-8601 | Múi giờ địa phương trong dữ liệu |

### B5. Solidity

- Theo [Solidity Style Guide](https://docs.soliditylang.org/en/latest/style-guide.html) và `forge fmt`.
- Thứ tự trong một contract: `pragma` → `import` → `error` → `event` → `enum`/`struct` → hằng số → `immutable` → biến trạng thái → `modifier` → `constructor` → hàm `external` → `public` → `internal` → `private`; trong mỗi nhóm, hàm ghi trước hàm `view`/`pure`.
- Tên: contract `PascalCase`; hàm và biến `camelCase`; hàm/biến `internal`/`private` có tiền tố `_`; hằng số `UPPER_SNAKE_CASE`; lỗi `PascalCase` mô tả điều kiện (`NotMember`); sự kiện `PascalCase`, thì quá khứ hoặc danh từ (`Contributed`, `ProposalCreated`).
- **NatSpec bắt buộc** cho mọi hàm `external`/`public`, sự kiện và lỗi: `@notice` (tiếng Anh, cho người dùng), `@dev` (cho người đọc mã, kèm "Spec: docs/onchain/30-contract-spec.md §x.y"), `@param`, `@return`.
- Mỗi hàm cài đặt đúng **thứ tự kiểm tra** trong [30](onchain/30-contract-spec.md); mỗi bước kiểm tra một dòng, có chú thích số bước nếu hàm dài.
- Không `require` có chuỗi, không `assert` cho đầu vào người dùng, không `unchecked` trừ khi có chứng minh trong chú thích và test.
- Kiểu số nguyên đúng kích thước trong đặc tả (`uint32` cho bộ đếm, `uint64` cho thời gian).

### B6. Backend

- Mỗi module trong `apps/backend/src/modules/<module>/` có: `routes.ts` (khai báo endpoint + schema zod), `service.ts` (nghiệp vụ, hàm thuần khi có thể), `repository.ts` (truy cập CSDL), `schema.ts` (bảng Drizzle mà module **sở hữu**), `index.ts` (API công khai của module).
- Một bảng thuộc đúng một module. Module khác chỉ đọc qua `index.ts` của module sở hữu. Chỉ module `indexer` ghi bảng `chain_*`. Chỉ module `chain` import `viem` để gọi RPC.
- Lỗi nghiệp vụ ném `AppError(code, httpStatus, details?)` với `code` có trong danh mục [44](offchain/44-api.md) §2. Không trả lỗi thô của thư viện ra ngoài.
- Log bằng `pino`, có cấu trúc: `log.info({ fundAddress, proposalId }, "proposal indexed")`. Không ghi token, chữ ký, email, nội dung tệp.
- Migration chỉ tiến (forward-only); mỗi thay đổi lược đồ là một migration mới, không sửa migration cũ đã chạy.

### B7. Frontend

- Thư mục theo tính năng: `src/features/<feature>/{components,hooks,api,model}`. Dùng chung đặt ở `src/ui` (component), `src/chain` (đọc/ghi chuỗi), `src/lib`.
- Component không gọi `fetch` hay RPC trực tiếp. Mọi dữ liệu đi qua hook dùng TanStack Query (`useFund`, `useProposal`).
- Mọi thao tác ký đi qua một luồng duy nhất `useTransaction` ([47](offchain/47-frontend.md) §6): mô phỏng → xác nhận bằng dữ liệu chuỗi → ký → chờ biên nhận → chờ đồng bộ.
- Chữ hiển thị lấy từ `src/i18n/vi.ts` theo khóa; thông điệp lỗi contract lấy từ bảng ở [33](onchain/33-events-and-errors.md) §2.
- Tailwind: thứ tự class do plugin Prettier sắp; không dùng màu và khoảng cách ngoài token của design system ([80](ux/80-user-experience.md) §8).
- Truy cập: mọi điều khiển dùng được bằng bàn phím, có nhãn; trạng thái không chỉ thể hiện bằng màu.

### B8. Test

| Loại | Quy ước tên |
|---|---|
| Foundry thành công | `test_<function>_<condition>` → `test_vote_approvesWhenRequiredReached` |
| Foundry revert | `test_<function>_revertsWhen_<condition>` → `test_execute_revertsWhen_timelockActive` |
| Foundry fuzz | `testFuzz_<function>_<property>` |
| Foundry bất biến | `invariant_<INV-id>_<shortName>` → `invariant_INV41_memberCapitalWithinBalance` |
| Vitest/Playwright | `describe("<đơn vị>")` + `it("<hành vi mong đợi>")` bằng tiếng Anh |

- Viết test cho **trường hợp bị từ chối trước**, rồi mới tới trường hợp thành công.
- Mỗi lỗi được sửa đi kèm một test tái hiện lỗi đó.
- Không `sleep` trong test; thời gian chuỗi dùng `vm.warp`/`evm_increaseTime`, thời gian ứng dụng dùng đồng hồ giả.
- Không xóa hay tắt test đang đỏ để CI xanh.

### B9. Git và PR

- Không push thẳng vào `main`. Nhánh: `<type>/<scope>-<chủ-đề>` (ví dụ `feat/contracts-share-accounting`, `docs/design-foundation`).
- Commit theo Conventional Commits (đã cấu hình commitlint): `<type>(<scope>): <mô tả>` bằng tiếng Anh, thể mệnh lệnh, chữ thường, không dấu chấm cuối, tối đa 72 ký tự. `type` ∈ `feat, fix, docs, refactor, test, chore, ci, build, perf, revert`; `scope` ∈ `contracts, backend, web, shared, infra, deps` (tài liệu dùng `docs:` không scope).
- Một PR một mối quan tâm. NÊN dưới 400 dòng thay đổi (không tính file sinh tự động). PR contract càng nhỏ càng tốt.
- PR mô tả: làm gì, vì sao; ID liên quan (F-, BR-, INV-, TH-); test đã thêm; tài liệu đã sửa (A12).
- Merge bằng squash; tiêu đề PR theo quy tắc commit.

### B10. Definition of Done (mọi thay đổi)

- [ ] Đáp ứng tiêu chí chấp nhận của tính năng ([11](product/11-features.md)).
- [ ] Có test cho trường hợp lỗi và thành công; `pnpm check` xanh; với contract: `forge test`, Slither, Aderyn không có cảnh báo mới chưa phân loại.
- [ ] Tài liệu đã cập nhật theo A12.
- [ ] Không thêm khóa, bí mật, dịch vụ hay công nghệ mới khi chưa có ADR.
- [ ] Backend vẫn không có quyền với tiền (INV-23).
- [ ] Người còn lại đã review.
