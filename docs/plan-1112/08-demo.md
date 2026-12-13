# 08 — Kịch bản demo 15/12

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | O1–O16 **ĐÃ CHỐT** ngày 8/12/2026 ([README](README.md) §5). Cảnh nào dựa vào điểm nào thì ghi mã O ở cột "Chứng minh" |
| Đọc | 10 phút. Người tập demo đọc hết; người code đọc §2 (dữ liệu chuẩn bị sẵn) |
| Liên quan | [README](README.md) §4 (chế độ phao), §6 (phạm vi); [02 Luật](02-rules.md) (mã `R-`), §9 (giới hạn), §10 (ví dụ có số); [05 App](05-app.md) (loại quỹ, dữ liệu mẫu); [07 Kế hoạch](07-plan.md) §6 (luật dừng, quyết định phao) |
| Thay cho | `docs/DEMO_SCRIPT.md` trên `demo`. Kịch bản cũ có câu không còn đúng ([06](06-gap.md) F22, GAP-23). Kịch bản cũ dùng `/audit`; từ ngày 12/12/2026 trang này chạy được cả cho quỹ `SharedFund` (24 phép kiểm, R-75), nên kịch bản này dùng lại nó cho QD1–QD3 (§4 cảnh 5, §7 H12) |

Buổi demo dài **6 phút 45 giây**, cộng phần hỏi đáp. Mục tiêu: người xem nhớ được ba điều.

1. **Không ai rút tiền một mình**, kể cả người lập quỹ và máy chủ DFund. Muốn chi phải có đủ phiếu rồi chờ (R-36, R-40, R-74).
2. **Người không đồng ý có lối ra**: trong thời gian chờ, họ rời quỹ và mang phần mình đi ngay (R-41, R-50).
3. **Ai cũng thấy tiền đi đâu, nhưng DFund không chứng minh người đứng sau là người tốt** (R-L2, R-78). Nói điều này trước khi bị hỏi.

---

## 1. Bối cảnh chạy demo

| Mục | Giá trị | Nguồn |
|---|---|---|
| Lệnh chạy | `pnpm demo`; chờ dòng `DFund demo is ready: http://127.0.0.1:5173` | `package.json:19`; `scripts/demo.mjs:243` |
| Chuỗi | Anvil trên máy, chain id 31337, tải ảnh chụp `.demo/anvil-state.json` | `scripts/demo.mjs:133`, `:150–165` |
| Trình duyệt đọc chuỗi | Thẳng từ Anvil `http://127.0.0.1:8545`, không qua máy chủ | `scripts/demo.mjs:236` |
| Tiền | tUSD thử, không có giá trị | [06](06-gap.md) GAP-04 |
| Chế độ chia sẻ qua link (`pnpm demo:share`) | **KHÔNG dùng** cho buổi chính, vì ở chế độ này mọi lần đọc chuỗi đi qua máy chủ (R-L7) | `package.json:20`; [06](06-gap.md) F21 |
| `pnpm demo:reset` | **KHÔNG chạy** trong ngày demo. Lệnh này xóa ảnh chụp chuỗi, CSDL và địa chỉ xưởng | `scripts/demo-reset.mjs:12–14` |

**Năm cửa sổ trình duyệt**, mỗi cửa sổ một hồ sơ (profile) riêng, vì mỗi hồ sơ chỉ giữ phiên đăng nhập và ví đã mở khóa của một tài khoản:

| Cửa sổ | Tài khoản | Vai trò trong kịch bản |
|---|---|---|
| **K** (Khách) | Đăng ký mới ngay trong buổi demo, ví dụ `khach_1512` | Người ngoài: ủng hộ, bấm thực thi. Mở quỹ bằng dấu trang có sẵn trong hồ sơ K. Thấy tab lịch sử của quỹ `SharedFund`; không thấy tab yêu cầu chi và tên thành viên ([05](05-app.md) SC-03) |
| **A** | `demo_a`, đăng ký qua luồng A2 trước buổi demo (§2) | Thành viên của 8 quỹ (§2): thành viên quỹ QD1; người duyệt quỹ QD2, QD3; tạo đề xuất |
| **C** | `demo_c`, như A | Thành viên quỹ QD1; người duyệt quỹ QD2; phiếu quyết định; rời quỹ QD1 |
| **A′**, **C′** | Tài khoản mẫu `demo26_001`, `demo26_002` (script seed tạo, [04](04-wallet-auth.md) §11) | Chỉ dùng cho phao (§5). Thu nhỏ, không chiếu |

Tên tài khoản là tên giả, gồm chữ, số, gạch dưới, 3–30 ký tự (`apps/backend/src/passwords.ts:11`).

**Vì sao A, C không dùng tài khoản mẫu.** 100 tài khoản mẫu `demo26_…` do script seed tạo chìa trên máy chạy script, và máy chủ mở chìa của chúng khi nhập dữ liệu mẫu. Máy chủ đánh dấu chúng là "máy chủ đã từng thấy chìa" và giao diện hiện nhãn R-66 ([04](04-wallet-auth.md) §11). Kịch bản chính NÊN dùng tài khoản tạo sau A2 (O5), để câu "máy chủ không thấy chìa của bạn" đúng với mọi tài khoản xuất hiện trên màn hình.

**Vì sao phao dùng `demo26_001` và `demo26_002`.** Dữ liệu mẫu lấy người duyệt của sáu quỹ CLB cũ từ đầu danh sách tài khoản (`apps/backend/src/demoSeed.ts:258`), và quỹ ít người duyệt nhất có 2 người (`apps/backend/src/demoSeedPlan.ts:42`). Vì vậy hai tài khoản này là người duyệt của **mọi** quỹ CLB cũ.

Mật khẩu tài khoản mẫu nằm ở `.demo/seed/` trên máy demo (`apps/backend/scripts/prepare-demo-seed.ts:14–16`, `apps/backend/src/demoSeedExport.ts:29`). Mật khẩu của `demo_a`, `demo_b`, `demo_c` được sinh ngẫu nhiên một lần vào `.demo/demo-accounts.json` (`apps/web/e2e/demo-setup.mjs:16`, `:22–25`, quyền `0o600`). File này nằm trong `.demo/`, nên git bỏ qua (`.gitignore:12`). KHÔNG ĐƯỢC chiếu các mật khẩu này lên màn hình, KHÔNG ĐƯỢC commit.

---

## 2. Dữ liệu chuẩn bị sẵn

Luồng S5 tạo dữ liệu này ([07](07-plan.md) §5). Tên quỹ và loại quỹ lấy từ bảng dữ liệu mẫu ở [05](05-app.md) §4.4; thành viên, số tiền và trạng thái của QD1, QD2, QD3 do trang này quyết. Mọi số tiền tính bằng tUSD.

A là thành viên của **8 quỹ** `SharedFund`: QD1, QD2, QD3 và 5 quỹ mẫu của 5 loại còn lại. Dữ liệu mẫu luôn đặt A là thành viên đầu tiên của mỗi quỹ nó tạo (`apps/backend/src/demoFunds.ts:274`; kiểu dữ liệu ở `apps/backend/src/demoSeedPlan.ts:173`). Vì vậy trang danh sách quỹ của A có đủ 8 loại, gồm ba loại dùng trong demo (cảnh 0).

| Mã | Quỹ | Mẫu, loại | Thành viên, luật | Trạng thái lúc bắt đầu demo |
|---|---|---|---|---|
| **QD1** | Quỹ cà phê thứ Bảy | Nhóm bạn; loại **Nhóm bạn** (`friends`) | A, B, C (B = `demo_b`); `M = 2`; chính sách "Demo: chờ 2 phút" (thời gian chờ 120 giây; O14) | A góp 400, B góp 400, C góp 200. Một tài khoản mẫu ủng hộ 500. Số dư 1.500; ngăn vốn 1.000; ngăn chung 500. Đề xuất chi **900** cho một tài khoản mẫu X (mô tả: "Trả tiền quán buổi gặp cuối tháng"), A và B đã đồng ý → trạng thái **Sẵn sàng thực thi**. **Không có đề xuất nào khác đang mở** |
| **QD2** | Áo ấm mùa đông | CLB; loại **Từ thiện** (`charity`) | Ban duyệt A, B, C; `M = 2`; chính sách "Demo: chờ 2 phút" (O14) | 20 tài khoản mẫu ủng hộ, tổng **5.000**, ngăn chung 5.000, ngăn vốn 0. **Không có đề xuất nào đang mở** |
| **QD3** | Vườn cây khu phố Hoa Sữa | CLB; loại **Môi trường** (`environment`) | Ban duyệt A và 2 tài khoản mẫu; `M = 2` | Ngăn chung khoảng 2.000. Ít nhất 2 khoản chi đã thực thi, mỗi khoản có yêu cầu chi và chứng từ (R-76). Có mục tiêu góp nếu M1 xong |
| **QD4** | Một quỹ CLB cũ trong ảnh chụp, ví dụ "Student Club" | Két cũ `CommunityTreasury` | Có sẵn (`apps/backend/src/demoSeedPlan.ts:44–51`) | Dùng làm phao (§5). Không cần tạo |
| — | 1–2 quỹ cho mỗi loại còn lại | Theo [05](05-app.md) | Theo 05 | Để trang danh sách quỹ có đủ loại |

Ba điều kiện PHẢI đúng, vì kịch bản dựa vào chúng:

1. **QD1 chỉ có đúng một đề xuất mở là khoản chi 900.** Ở cảnh 4, C rời QD1. Rời quỹ làm mọi đề xuất đang mở của QD1 bị thay thế (R-12). Lúc đó khoản 900 đã thực thi xong, nên không mất gì.
2. **Khoản chi 900 của QD1 đã qua thời gian chờ** khi bắt đầu demo. Hạn thực thi là 7 ngày sau đó (R-44), nên tạo QD1 trong vòng 6 ngày trước demo. Tạo **tối Chủ Nhật 13/12, ngay sau Mốc 5** (khóa code 18:00, sửa ngày 12/12 bởi người điều phối; [07](07-plan.md) §1). Từ đó tới giờ demo thứ Ba 15/12 chưa tới 2 ngày, trong hạn 7 ngày.
3. **QD2 không có đề xuất nào đang mở**, để đề xuất tạo ở cảnh 3 là đề xuất duy nhất.

Số của QD1 lấy đúng từ ví dụ [02](02-rules.md) §10.1, để người xem đối chiếu được với tài liệu.

**Cách tạo, theo thứ tự** (S5, ngay sau khi đặt tag `demo-1512-rc` ở Mốc 5):

1. Làm mới bàn demo ([07](07-plan.md) §2.3; [04](04-wallet-auth.md) §11): sao lưu `.demo/` ([07](07-plan.md) §6), `pnpm demo:reset`, chạy lại `prepare-demo-seed.ts`, rồi `pnpm demo` ở tag `demo-1512-rc`. Bàn demo bắt đầu từ chuỗi và CSDL mới, có 100 tài khoản mẫu và sáu quỹ CLB cũ do dữ liệu mẫu tạo.
2. Đăng ký `demo_a`, `demo_b`, `demo_c` qua giao diện, mỗi tài khoản một hồ sơ trình duyệt. Chìa tạo trong trình duyệt (A2), nên máy chủ không thấy chìa của ba tài khoản này.
3. Từ A: tạo QD1, QD2 bằng giao diện, đúng thành viên và luật ở bảng trên.
4. Từ A, B, C: góp vào QD1 bằng giao diện.
5. Bằng tài khoản mẫu, qua script hoặc giao diện: ủng hộ QD1, QD2; tạo QD3 với ban duyệt gồm A và 2 tài khoản mẫu, rồi tạo các khoản chi của QD3 bằng phiếu của 2 tài khoản mẫu. Người ủng hộ là người ngoài, nên dùng tài khoản mẫu không ảnh hưởng câu nói ở cảnh 1.
6. Từ A: đề xuất chi 900 ở QD1; A và B đồng ý. Chờ hơn 120 giây, kiểm QD1 hiện "Sẵn sàng thực thi".
7. Trong hồ sơ K: thêm dấu trang tới trang QD1 và QD2. Địa chỉ két không đổi khi chép lại bản "đầu demo", nên dấu trang dùng được mãi.
8. Dừng demo (Ctrl+C, chờ tắt hẳn để ảnh chụp chuỗi được ghi xong), rồi chép mọi thứ trong `.demo/`, trừ thư mục `backups/`, vào `.demo/backups/dau-demo/`. Đó là bản **"đầu demo"**. Bản này PHẢI nằm trong `.demo/` để git bỏ qua (`.gitignore:12`), vì nó chứa mật khẩu tài khoản mẫu ở `.demo/seed/` và mật khẩu A, B, C ở `.demo/demo-accounts.json` (§1). KHÔNG ĐƯỢC chia sẻ hay commit nó ([07](07-plan.md) §6).

Mỗi lần tập, và trước buổi demo thật: dừng demo, chép nội dung bản "đầu demo" đè lại `.demo/`, giữ nguyên thư mục `.demo/backups/`, rồi `pnpm demo`. Như vậy không phải tạo lại dữ liệu bằng tay. Lần nào cũng đăng ký lại `khach_1512` ở cảnh 1, vì bản "đầu demo" chưa có tài khoản này.

**Đồng hồ chuỗi sau khi chép lại bản "đầu demo".** Từ commit `545b5c3`, mỗi lần khởi động, `pnpm demo` đặt đồng hồ chuỗi về giờ thật (`scripts/demo.mjs:184–199`). Hệ quả: chép lại bản "đầu demo" **sau hơn 1 giờ** kể từ lúc tạo nó thì đề xuất đang bỏ phiếu trong bản đó có thể đã hết hạn, vì hạn bỏ phiếu ngắn nhất là 3.600 giây ([03](03-contract.md) §2.1). Bản "đầu demo" tạo sau 18:00 Chủ Nhật 13/12 và dùng ở buổi demo thứ Ba 15/12, nên lần khôi phục trước buổi demo thật luôn cách lúc tạo hơn 1 giờ. Buổi tập PHẢI thử bước khôi phục này (§8 mục 6).


---

## 3. Kiểm trước giờ demo

**Trước 60 phút:**

1. Máy demo ở đúng tag `demo-1512-rc` ([07](07-plan.md) Mốc 5).
2. Chép nội dung bản "đầu demo" (§2) đè lại `.demo/`, giữ nguyên thư mục `.demo/backups/`. Bản "đầu demo" vẫn còn để dùng lại.
3. `pnpm demo` chạy tới dòng "DFund demo is ready". Mở trang, không có lỗi đỏ trong console.
4. Hồ sơ A, C, A′, C′ đăng nhập lại sau khi chép bản "đầu demo" (phiên cũ có thể không còn trong CSDL), ví đã mở khóa. Hồ sơ K trống, chưa đăng nhập.
5. Tên `khach_1512` chưa có trong CSDL (bản "đầu demo" không có tên này). Hồ sơ K có dấu trang tới QD1, QD2.
6. Video dự phòng mở sẵn ở một tab ([07](07-plan.md) §6).
7. Tắt thông báo của hệ điều hành. Phóng chữ trình duyệt lên 125% cho máy chiếu.

**Trước 10 phút:**

8. QD1: đề xuất chi 900 hiện **Sẵn sàng thực thi**; cửa sổ C hiện "Phần của bạn" là 200.
9. QD2: không có đề xuất mở; ngăn chung 5.000.
   - Thêm ngày 13/12/2026: mở `/audit` của QD1, QD2, QD3; cả ba qua hết 24 phép kiểm (R-75). Phép nào hỏng thì ghi lại và không dùng `/audit` trong buổi demo.
   - Thêm ngày 13/12/2026, bản công khai (Base Sepolia): `/audit` đọc RPC công khai mỗi lần 200 khối, nên quỹ càng lâu ngày càng chậm (ước tính từ số đo ngày 13/12/2026, khoảng 0,45 giây mỗi 200 khối: khoảng 10 giây với quỹ vài giờ tuổi, khoảng 3 phút với quỹ 2 ngày tuổi, có thể bị RPC chặn giữa chừng). Muốn quay hoặc demo `/audit` trên bản công khai thì tạo quỹ mới ngay trước đó và kiểm quỹ ấy; không dùng quỹ tạo từ 13/12. Cách khác: quay cảnh `/audit` trên bản chạy trên máy (Anvil), đọc 100.000 khối mỗi lần nên nhanh.
10. Quỹ phao QD4 mở sẵn trong cửa sổ A′ và C′.
11. Nếu đã bật `FALLBACK_MODE=1` ở Mốc 5 ([07](07-plan.md) §6), dùng kịch bản phao §5 thay cho §4.

---

## 4. Kịch bản chính (6 phút 45 giây)

Hai vai: **người bấm** điều khiển máy; **người nói** nói và trả lời câu hỏi. Đề xuất: người giữ code demo bấm, người giữ thiết kế nói. Hai thành viên chốt.

Cột "Nói" là ý chính, không phải câu học thuộc. Không dùng các câu bị cấm ở `main:docs/architecture/21` §7.

Chữ giao diện là tiếng Anh ([05](05-app.md) §6). Câu tiếng Việt trong ngoặc kép ở cột "Thao tác", ví dụ "Sẵn sàng thực thi", là nghĩa của chữ trên màn hình.

### Cảnh 0. Mở đầu (0:00–0:30)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| A | Trang danh sách quỹ của A: 8 thẻ quỹ, 8 loại (§2). Chỉ vào ba thẻ dùng trong demo: Nhóm bạn (QD1), Từ thiện (QD2), Môi trường (QD3) | "DFund là quỹ chung mà không ai, kể cả người lập quỹ hay chính DFund, rút được tiền một mình. Tám quỹ này có tám chủ đề, nhưng luật tiền chỉ có hai mẫu." | [01](01-product.md) §1; R-02, R-77 |

### Cảnh 1. Đăng ký, có ví ngay (0:30–1:15)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| K | Đăng ký tên + mật khẩu. Địa chỉ ví hiện ngay | "Ví được tạo ngay trong trình duyệt này. Mật khẩu không gửi lên máy chủ. Máy chủ chỉ cất một hộp chìa đã khóa, không tự mở được." | A2; R-61, R-62, R-68 |
| K | Bấm nhận tUSD thử | "Đây là tiền thử, không có giá trị." | — |

**Nếu hỏng:** nói thật "đăng ký vừa lỗi", rồi dùng một tài khoản mẫu chưa là thành viên QD1, QD2 (ví dụ `demo26_010`) đăng nhập trong cửa sổ K, và nói rõ đây là tài khoản mẫu, máy chủ đã từng thấy chìa (R-66). Đi tiếp cảnh 2.

### Cảnh 2. Ủng hộ quỹ Từ thiện (1:15–2:15)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| K | Mở QD2 bằng dấu trang. Chỉ vào hai ngăn: ngăn vốn 0, ngăn chung 5.000; ban duyệt 3 người (địa chỉ ví) | "Quỹ CLB: ban duyệt bỏ phiếu chi, người ngoài ủng hộ." | R-03, R-21 |
| K | Bấm Ủng hộ, nhập 50. Hộp xác nhận hiện: "Ủng hộ là cho hẳn, không lấy lại được. DFund không xác minh người đứng sau quỹ." Đánh dấu đồng ý | "Nhãn 'Từ thiện' do người lập quỹ tự chọn. DFund không kiểm được nhãn đó. Vì vậy có hộp này." | R-72, R-78; O11 |
| K | Ký. App xin quyền dùng đúng 50 tUSD, rồi ủng hộ. Ngăn chung thành 5.050 | "App chỉ xin quyền đúng số tiền bạn ủng hộ, không hơn." | R-26 |


### Cảnh 3. Đề xuất chi, đủ phiếu, bắt đầu chờ (2:15–3:15)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| A | QD2 → Đề xuất chi 300 cho tài khoản mẫu Y, mô tả "Mua chăn cho mùa đông". Bấm "Đồng ý luôn" | "Người đề xuất không tự có phiếu. App đề nghị bỏ phiếu luôn bằng giao dịch thứ hai." | R-31, R-35 |
| C | QD2 → mở đề xuất → Đồng ý. Đây là phiếu thứ 2, đủ số. Trạng thái thành **Đang chờ**, đồng hồ đếm ngược 2:00 | "Đủ phiếu rồi nhưng tiền chưa đi. Hai phút này là để ai không đồng ý kịp rời quỹ hoặc phủ quyết. Quỹ thật dùng mức gợi ý 1 giờ, 1 ngày hoặc 3 ngày." | R-36, R-40, R-41; [03](03-contract.md) §2.3 |

**Mốc giờ PHẢI giữ:** phiếu của C xong **trước 3:15**, để đồng hồ về 0 trước 5:15, kịp cảnh 6.

**Trong luồng chính, KHÔNG ai rời QD2.** Rời QD2 làm đề xuất này bị thay thế (R-12), và cảnh 6 không còn gì để thực thi. Muốn minh họa thì kể bằng lời ở phần hỏi đáp (§7, H4, H5).

### Cảnh 4. Thực thi, trừ khoản chi, rời quỹ (3:15–4:40)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| C | Mở QD1. "Phần của bạn nếu rời quỹ bây giờ" hiện **200** | "C đã góp 200. Rời bây giờ thì C nhận đủ 200." | R-24; B5 |
| K | Mở QD1 bằng dấu trang. Chỉ vào: số dư 1.500; ngăn vốn 1.000; ngăn chung 500. Đề xuất chi 900 đang **Sẵn sàng thực thi** | "Nhóm góp 400, 400, 200. Một người ngoài ủng hộ 500. Nhóm đã bầu chi 900, và đã qua thời gian chờ." | R-20, R-21 |
| K | K **không phải thành viên QD1**. Mở đề xuất, bấm Thực thi | "Hết thời gian chờ thì ai cũng bấm thực thi được, kể cả người ngoài. Người bấm không đổi được số tiền hay người nhận." | R-43; O7; [05](05-app.md) SC-08 |
| K | Sau khi thực thi, số dư 600: ngăn vốn 600; ngăn chung 0 | "Tiền ủng hộ 500 được tiêu trước. Ngăn vốn chỉ gánh phần còn lại, 400." | R-23; O15; [02](02-rules.md) §10.1 |
| C | Tải lại QD1. "Phần của bạn" còn **120** | "C góp 200, giờ còn 120: mất 40%. A và B cũng mất 40%, từ 400 còn 240. Không ai bị âm." | R-23, R-24 |
| C | Bấm Rời quỹ. Hộp xác nhận hiện "Bạn nhận 120 tUSD". Ký. Ngăn vốn còn 480 | "Số này app đọc thẳng từ két ngay trước khi ký. Rời quỹ không cần ai đồng ý. Đa số cũng không giữ được phần của người rời." | K1, B5, INV-28; R-50 |

**Nếu thực thi hỏng:** chuyển sang QD4 (§5), nói thật bước nào hỏng.

### Cảnh 5. Loại quỹ Môi trường, báo cáo chi (4:40–5:15)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| A | Mở QD3. Giao diện theo loại Môi trường (bộ màu, hình minh họa). Mở tab yêu cầu chi, mở một khoản đã thực thi kèm chứng từ | "Loại quỹ chỉ là chủ đề và giao diện. Luật tiền vẫn do mẫu quyết: QD3 và QD2 cùng là mẫu CLB nên cùng luật." | R-77, R-76; O13 |
| A | Nếu M1 xong: chỉ vào thanh mục tiêu góp | "Tiến độ đọc từ két. Không đạt mục tiêu thì không tự hoàn tiền." | R-70 |
| A | Nếu còn giờ: bấm "Run verification" ở QD3. Trang `/audit` chạy 24 phép kiểm, hiện "All 24 checks passed across … events and … token transfers" | "Trang này dựng lại lịch sử quỹ thẳng từ chuỗi, không hỏi máy chủ DFund. Qua hết phép kiểm không có nghĩa là đã kiểm toán." | R-75, B6 |

Cảnh 5 dùng cửa sổ A vì A là người duyệt của QD3: người ngoài không thấy tab yêu cầu chi ([05](05-app.md) SC-03).

Nếu đồng hồ ở QD2 chưa về 0 khi hết cảnh 5, người nói kể tiếp H4 (§7) tới khi về 0.

### Cảnh 6. Thực thi khoản chi đã chờ (5:15–6:00)

| Cửa sổ | Thao tác | Nói | Chứng minh |
|---|---|---|---|
| A | QD2 → đề xuất chi 300 hiện **Sẵn sàng thực thi** → Thực thi | "Hai phút đã qua, không ai phản đối. Giờ khoản chi mới đi." | R-40, R-43 |
| A | Ngăn chung còn 4.750. Lịch sử quỹ có dòng chi 300 cho Y, kèm mã giao dịch | "Ai cũng thấy tiền đi đâu, ai bấm, lúc nào." | R-L5 |

### Cảnh 7. Giới hạn (6:00–6:45)

Chiếu slide giới hạn (§6). Đọc to dòng 1, 2, 3. Các dòng còn lại để người xem tự đọc.

---

## 5. Kịch bản phao

Phao có hai lớp ([README](README.md) §4). Kịch bản này dùng khi bật `FALLBACK_MODE=1` ở Mốc 5, hoặc khi một bước trên quỹ kiểu mới hỏng giữa buổi.

| Cảnh chính | Thay bằng | Mất gì so với kịch bản chính |
|---|---|---|
| 1 | Giữ nguyên, nếu ví A2 chạy | — |
| 0, 2 | Cảnh 0 dùng cửa sổ A′ (danh sách quỹ có sáu quỹ CLB cũ). Cửa sổ K ủng hộ 50 vào QD4 bằng link. Ở két cũ, ủng hộ là gọi `contribute` ([06](06-gap.md) F8) | Không có hai ngăn để chỉ |
| 3, 6 | Cửa sổ A′ tạo đề xuất chi ở QD4, A′ và C′ đồng ý, A′ thực thi | Két cũ: người bấm thực thi phải là người đã đồng ý (`CommunityFund.sol:337`). Thời gian chờ tùy quỹ; quỹ dưới 7 người duyệt không chờ ([06](06-gap.md) F10) |
| 4 | Không làm được: két CLB cũ không cho rời quỹ ([06](06-gap.md) F8). Nói thật, rồi chiếu kết quả `forge test` của các test rời quỹ T-52, T-53, T-60…T-63 và T-75 ([03](03-contract.md) §11) nếu đã chạy | Không có trừ theo tỷ lệ, không có rời quỹ trên giao diện |
| 5 | Giữ nguyên nếu QD3 đã tạo được; nếu không, mở một quỹ cũ có loại quỹ | — |

Nếu ví A2 hỏng ở Mốc 3 hoặc sau đó: quay về tag gần nhất theo luật dừng ([07](07-plan.md) §6), và thêm vào slide giới hạn một dòng: "Ví vẫn mở khóa ở máy chủ như trước" ([04](04-wallet-auth.md) §12).

---

## 6. Slide giới hạn

Điền ô `[…]` ở Mốc 5 bằng số thật. Ô nào chưa có số thì ghi "chưa đo", không đoán.

1. **Một đa số đủ phiếu vẫn chi được tiền của quỹ, kể cả cho chính họ.** DFund cho người không đồng ý thời gian để rời quỹ mang phần mình đi. DFund không bảo đảm đa số luôn tốt (R-L1).
2. **DFund chứng minh tiền đi đâu, không chứng minh người đứng sau là ai.** Một người có thể tự lập cả ban duyệt bằng nhiều tài khoản. Nhãn "Từ thiện", "Môi trường" do người lập tự chọn (R-L2, R-78).
3. **Két chưa được kiểm toán độc lập.** Đã chạy: `[…]` test, `[…]` test bất biến; Slither: `[…]` phát hiện mức cao, `[…]` mức trung bình; `forge lint`: `[…]` mục mức `high`, `[…]` mức `med`; độ phủ dòng `[…]`%. Slither và `forge lint` là công cụ soi lỗi tự động, **không** thay được kiểm toán (B3).
4. **Chạy trên máy với tiền thử.** Base Sepolia: `[Đã triển khai: địa chỉ SharedFundFactory …, link Basescan đã verify …]` hoặc `[Chưa làm]` (B1). Nếu có bản công khai (ADR-014, PR #24): máy chủ gói free ngủ sau 15 phút không có lượt truy cập, lần gọi đầu chờ khoảng 1 phút; mở `/health` trước khi trình bày 2 phút.
5. **Máy chủ không có quyền với két kiểu mới, nhưng máy chủ gửi mã trang web.** Máy chủ bị chiếm thì có thể sửa trang để lấy chìa lúc bạn gõ mật khẩu (R-L3). Quỹ CLB cũ vẫn dùng relayer của máy chủ để gửi hộ phiếu ([06](06-gap.md) F12, R-74).
6. **Quên mật khẩu là mất ví** nếu chưa xuất chìa sang MetaMask ([04](04-wallet-auth.md) §12).
7. **Mọi thứ trên chuỗi là công khai**: địa chỉ, số tiền, phiếu, mô tả đề xuất (R-L5).

---

## 7. Hỏi đáp chuẩn bị sẵn

Trả lời ngắn, tối đa 3 câu, rồi trỏ mã. Không biết thì nói "chưa kiểm", không đoán.

| Mã | Câu hỏi | Trả lời | Nguồn |
|---|---|---|---|
| H1 | **Máy chủ có rút được tiền không?** | Với quỹ kiểu mới: không. Két không có chủ, không có hàm nào dành cho máy chủ, và máy chủ không có chìa của ai: ví tạo trong trình duyệt, máy chủ chỉ cất hộp chìa đã khóa. Hai giới hạn phải nói kèm: máy chủ gửi mã trang web, nên máy chủ bị chiếm thì có thể lấy chìa lúc người dùng gõ mật khẩu; và quỹ CLB cũ còn relayer gửi hộ phiếu | R-74, R-61, R-68, R-L3; [06](06-gap.md) F12 |
| H2 | **Người góp 0 đồng có được bầu không?** | Đề xuất là có, đang chờ hai thành viên chốt: là thành viên thì có phiếu. Mẫu CLB cần vậy, vì ban duyệt thường không góp. Mặt trái: ở Nhóm bạn, người góp 0 vẫn bầu chi tiền của người khác; app hiện ai chưa góp và có nút nhắc | O1; R-10, R-71 |
| H3 | **Lập quỹ từ thiện toàn nick ảo thì sao?** | Làm được. DFund không biết các tài khoản có cùng một người không, và nhãn "Từ thiện" do người lập tự chọn; vì vậy có hộp xác nhận trước khi ủng hộ. DFund chỉ bảo đảm mọi khoản chi đều công khai, có người nhận rõ, và phải chờ trước khi tiền đi. Xác minh tổ chức là việc sau 15/12 | R-L2, R-78, R-72; [01](01-product.md) §7 |
| H4 | **Thời gian chờ để làm gì?** | Để người không đồng ý kịp phản ứng trước khi tiền ra khỏi két. Họ rời quỹ và mang phần mình đi; khi đó khoản chi đang chờ bị thay thế. Nhóm còn lại muốn chi thì tạo lại đề xuất, bỏ phiếu lại, chờ lại. Nếu quỹ bật phủ quyết, họ cũng có thể phủ quyết | R-40, R-41, R-12 (O8), R-42; [02](02-rules.md) §10.2 |
| H5 | **Vậy một người rời quỹ là chặn được khoản chi à?** | Đúng, nhưng người đó phải rời hẳn và không quay lại được nếu nhóm không bầu thêm. Nhóm còn lại tạo lại đề xuất và bỏ phiếu lại. Không ai vừa ở lại vừa chặn mãi được; muốn chặn mà vẫn ở lại thì dùng phủ quyết, nếu quỹ bật | R-L4, R-12 (O8), R-42; [02](02-rules.md) §10.2 |
| H6 | Đa số chi tiền cho chính họ thì sao? | Làm được nếu đủ phiếu; đó là giới hạn đầu tiên trên slide. Người khác thấy trước trong thời gian chờ và rời quỹ được. App ghi nhãn khi người nhận là thành viên duyệt, nhưng nhãn chỉ là dấu hiệu | R-L1, R-73 |
| H7 | Tiền ủng hộ có lấy lại được không? | Không. Tiền ủng hộ vào ngăn chung, chỉ ra qua đề xuất chi hoặc giải thể. Khi giải thể, ngăn chung chuyển cho người nhận ghi sẵn trên đề xuất, ai cũng thấy trước | R-21, R-53 |
| H8 | Quên mật khẩu thì sao? | Mất ví, nếu chưa xuất chìa. Tới 15/12 chưa có cách khôi phục. Chỗ trong quỹ lấy lại được bằng đề xuất thay ví, nếu quỹ có ít nhất 3 thành viên | [04](04-wallet-auth.md) §12; R-13 |
| H9 | Sao không dùng MetaMask luôn? | Nhiều người dùng chưa có ví. Tên + mật khẩu cho ai cũng bắt đầu được. Ai muốn thì xuất chìa sang MetaMask và thấy đúng địa chỉ cũ | A4; [04](04-wallet-auth.md) |
| H10 | Phí gas ai trả? | Trên máy demo, máy chủ nạp ETH thử cho tài khoản mới. Thiết kế dài hạn: tài trợ gas qua nhà cung cấp, đang ở mức đề xuất | [06](06-gap.md) GAP-07 |
| H11 | Két có lỗi thì sao? Sửa thế nào? | Két không nâng cấp được, vì có nút nâng cấp nghĩa là có người sửa được luật. Lỗi tìm ra sau thì tạo két mới; thành viên rời két cũ mang phần mình đi, ngăn chung chuyển qua bằng đề xuất giải thể. Đã kiểm: số test trên slide giới hạn | [README](README.md) §6; R-50, R-53 |
| H12 | Nếu máy chủ sửa dữ liệu thì sao? | Máy chủ không đổi được tiền trong két, nhưng có thể làm trang hiển thị sai. Số tiền dùng để ký, ví dụ phần rút khi rời quỹ, app đọc thẳng từ két ngay trước khi ký. Trang `/audit` dựng lại lịch sử từ chuỗi và tự báo chỗ lệch, cho cả quỹ CLB cũ và quỹ kiểu mới (QD1–QD3: 24 phép kiểm, có từ ngày 12/12/2026) | B5, INV-28; R-75 |
| H13 | Khác gì ví nhiều chữ ký? | Cùng ý: cần nhiều người đồng ý. DFund thêm: thời gian chờ bắt buộc, rời quỹ mang phần mình đi tính theo đơn vị sở hữu, hai ngăn cho tiền góp và tiền ủng hộ | K1, K2, K3 |
| H14 | Sao không cho rút một phần mà vẫn ở lại? | Để luật đơn giản và công bằng: muốn lấy tiền mà vẫn ở lại thì tạo đề xuất chi cho chính mình, phải đủ phiếu và chờ như mọi khoản chi | R-52; D13 |
| H15 | Có lên mạng thật chưa? | Chưa. Chỉ máy cục bộ và testnet. Mạng thật chỉ sau khi qua cổng kiểm, đang ở mức đề xuất | `main:docs/operations/72-mainnet-gate.md` (ADR-009, PROPOSED) |

---

## 8. Tập xong khi

Tiêu chí này là một phần của quyết định phao ở Mốc 5 ([07](07-plan.md) §6).

1. Kịch bản §4 chạy trọn **hai lần liên tiếp** trên bản sẽ demo, không lỗi, mỗi lần **≤ 7 phút**.
2. Ghi giờ thật của từng cảnh vào phiếu tập. Cảnh nào lố quá 15 giây thì cắt lời nói, không cắt thao tác chứng minh.
3. Phiếu của C ở cảnh 3 xong trước 3:15 trong cả hai lần.
4. Đã tập kịch bản phao §5 ít nhất một lần.
5. Hai thành viên tự trả lời được H1–H5 bằng lời của mình.
6. Đã thử khôi phục bản "đầu demo" ít nhất một lần, **sau hơn 1 giờ** kể từ lúc tạo bản đó (§2, đồng hồ chuỗi), rồi `pnpm demo` và kiểm lại §3 mục 8–9. Ghi vào phiếu tập những đề xuất đã đổi trạng thái sau khi khôi phục.

**Đồng hồ khi chuỗi đứng yên (R-81).** Đã đo trên Anvil 1.8.1 ngày 8/12/2026: khi không có khối mới, `eth_call` ở `latest` dùng giờ của khối cuối; `eth_call` ở `pending` và `eth_estimateGas` dùng giờ thật của máy. Vì vậy đồng hồ và nhãn trạng thái tính bằng `Date.now()` so với `executableAt` đọc từ két; trước khi ký, app đọc `state(id)` với blockTag `pending`, không giả lập ở `latest` ([05](05-app.md) SC-08). Trong kịch bản, giao dịch cuối trước cảnh 6 là lúc C rời quỹ (khoảng 4:40), trước khi QD2 hết thời gian chờ (khoảng 5:15). **PHẢI kiểm khi tập lần đầu (trước Mốc 3):** đồng hồ về 0 mà không có giao dịch mới thì trang tự chuyển sang "Sẵn sàng thực thi", và K bấm Thực thi được ngay.
