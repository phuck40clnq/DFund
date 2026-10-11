# 80 — Trải nghiệm người dùng

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Liên quan | [12 Quy tắc nghiệp vụ](../product/12-business-rules.md), [13 Luồng](../product/13-business-flows.md), [47 Frontend](../offchain/47-frontend.md) |

Tài liệu này là nguồn duy nhất cho **chữ trên giao diện**, **danh mục màn hình** và **nền tảng thiết kế** (design system). Hình ảnh chi tiết (mockup) được làm ở công cụ thiết kế và phải tuân theo tài liệu này.

## 1. Nguyên tắc

| # | Nguyên tắc |
|---|---|
| U-01 | **Như một ứng dụng bình thường.** Đăng nhập Google, tên người, số tiền dễ đọc ("2.000 USDC"), từ ngữ đời thường ("Đồng ý", "Rời quỹ"). Không có "gas", "nonce", "RPC", "chain ID", "ký giao dịch" trong luồng chính |
| U-02 | **Giải thích luật ở đúng chỗ cần.** "3 trên 5 thành viên phải đồng ý. Sau khi đủ phiếu, tiền được chi sau 24 giờ." Câu "Đa số thành viên luôn có thể chi tiền của quỹ" xuất hiện khi tạo quỹ và khi tham gia |
| U-03 | **Thao tác về tiền chậm lại một nhịp.** Mọi thao tác ký có hộp xác nhận đọc từ chuỗi ([47](../offchain/47-frontend.md) §5). Không có thao tác ký "một chạm không xác nhận" |
| U-04 | **Trung thực về trạng thái.** "Đã ghi trên chuỗi" chỉ khi có biên nhận; dữ liệu chậm thì nói "đang đồng bộ". Không dùng chữ "an toàn tuyệt đối", "không thể mất tiền" |
| U-05 | **Điện thoại trước.** Thiết kế cho chiều rộng 360–430 px trước; máy tính là bản mở rộng |
| U-06 | **Ai cũng dùng được.** WCAG 2.2 mức AA cho mọi luồng chính (§9) |
| U-07 | **Việc khẩn lên đầu.** "Ví của bạn đang bị đề xuất thay", "Đang trong thời gian chờ: bạn có thể phản đối" luôn hiện ở đầu trang chủ và trang quỹ |

## 2. Kiến trúc thông tin

```
Trang chủ (Việc cần làm · Quỹ của tôi · Bản nháp · Quỹ bạn chưa xác nhận)
├── Tạo quỹ (trình hướng dẫn 4 bước)
├── Bản nháp ─ Người tham gia · Lời mời · Triển khai
├── Quỹ
│   ├── Tổng quan (số dư, phần của tôi, việc cần làm của quỹ)
│   ├── Đề xuất ─ Chi tiết đề xuất · Tạo đề xuất
│   ├── Thành viên
│   ├── Hoạt động
│   ├── Báo cáo
│   ├── Xác minh (so dữ liệu với chuỗi)
│   └── Cài đặt (hồ sơ quỹ, luật hiện hành, Rời quỹ)
├── Thông báo
├── Tài khoản (tên, ảnh, ví, thông báo, xóa tài khoản)
└── Trợ giúp · Nếu DFund ngừng hoạt động · Điều khoản · Quyền riêng tư
Công khai: Trang giới thiệu · Xem lời mời · Kiểm chứng /audit
```

Trên điện thoại: thanh điều hướng dưới cùng 4 mục (Trang chủ, Quỹ, Thông báo, Tài khoản). Trong một quỹ: thanh tab cuộn ngang.

## 3. Luồng chính, số bước tối đa

| Luồng | Tối đa |
|---|---|
| Từ "Tiếp tục với Google" tới trang chủ (lần đầu) | 3 màn hình |
| Nhận lời mời khi đã có tài khoản | 2 lần chạm |
| Góp tiền | 3 lần chạm (nhập số → xác nhận → xác nhận của ví) |
| Bỏ phiếu từ thông báo | 3 lần chạm |

## 4. Danh mục màn hình

| Mã | Màn hình | Dữ liệu | Hành động chính | Trạng thái đặc biệt |
|---|---|---|---|---|
| MH-01 | Giới thiệu (chưa đăng nhập) | tĩnh | Tiếp tục với Google / email | — |
| MH-02 | Onboarding: tên, liên kết ví | API | Lưu tên; ký liên kết | Từ chối ký; ví đã thuộc người khác |
| MH-03 | Trang chủ | API (inbox, funds, drafts) | Mở việc cần làm; tạo quỹ | Chưa có quỹ (trạng thái rỗng có hướng dẫn); dữ liệu chậm |
| MH-04 | Tạo quỹ: Thông tin | — | Tên, mô tả, mục đích | Tên > 64 byte |
| MH-05 | Tạo quỹ: Luật | `/config` | Chọn mẫu, chỉnh tham số; xem ví dụ bằng lời | Tham số dưới mức tối thiểu của mạng |
| MH-06 | Tạo quỹ: Tài sản | `/config` | Chọn tài sản | — |
| MH-07 | Tạo quỹ: Xem lại | — | Tạo bản nháp | — |
| MH-08 | Bản nháp | API | Tạo/thu hồi lời mời; gỡ người; triển khai | Chưa đủ 2 người; còn người chưa có ví |
| MH-09 | Xác nhận triển khai | API + chuỗi | Ký `createFund` | `paramsHash` không khớp |
| MH-10 | Xem lời mời | API công khai | Đăng nhập; tham gia | Lời mời hết hạn |
| MH-11 | Quỹ: Tổng quan | chuỗi (số dư, phần của tôi) + API | Góp; đề xuất chi; xem việc cần làm | Quỹ đã giải thể (nút Nhận phần); quỹ chưa xác nhận tham gia |
| MH-12 | Góp tiền | chuỗi | Nhập số; xác nhận | Ví không đủ tiền; vượt trần |
| MH-13 | Danh sách đề xuất | API | Lọc theo trạng thái | Rỗng |
| MH-14 | Tạo đề xuất (theo loại) | chuỗi + API | Nhập người nhận, số tiền, mô tả; đính kèm chứng từ | Người nhận là contract; tổng vượt số dư |
| MH-15 | Chi tiết đề xuất | API + chuỗi | Đồng ý/Từ chối; Phủ quyết; Hủy; Thực thi; Đính kèm | Mỗi trạng thái ở §6.1 |
| MH-16 | Thành viên | API + chuỗi | Đề xuất thêm/loại/thay ví | — |
| MH-17 | Hoạt động | API | Mở giao dịch trên explorer | — |
| MH-18 | Báo cáo | API | Xuất CSV | — |
| MH-19 | Xác minh | chuỗi + API | So từng giá trị, đánh dấu lệch | Có lệch (cảnh báo đỏ) |
| MH-20 | Cài đặt quỹ | API + chuỗi | Sửa hồ sơ; xem luật; Rời quỹ | Là thành viên cuối (hướng dẫn giải thể) |
| MH-21 | Xác nhận rời quỹ | chuỗi | Ký `leave` | Có đề xuất sẽ bị thay thế |
| MH-22 | Nhận phần giải thể | chuỗi | Ký `claim` | — |
| MH-23 | Thông báo | API | Đánh dấu đã đọc | Rỗng |
| MH-24 | Tài khoản | API | Sửa tên, ảnh; tùy chọn thông báo; xóa tài khoản | — |
| MH-25 | Kiểm chứng `/audit` | chỉ chuỗi | Nhập RPC tùy chọn | Quỹ không chính danh |
| MH-26 | Trợ giúp, "Nếu DFund ngừng hoạt động" | tĩnh | Hướng dẫn xuất khóa, dùng explorer | — |

## 5. Giao dịch: những gì người dùng thấy

### 5.1 Hộp xác nhận (cấu trúc chung)

1. **Tiêu đề động từ:** "Góp 500 USDC vào Quỹ Đà Nẵng 2026".
2. **Chi tiết đọc từ chuỗi:** theo [47](../offchain/47-frontend.md) §5, mỗi giá trị có biểu tượng "đã kiểm tra trên chuỗi".
3. **Hệ quả bằng lời:** "Bạn sẽ nhận phần sở hữu tương ứng. Bạn có thể rút phần này bất cứ lúc nào bằng cách rời quỹ."
4. **Cảnh báo nếu có** (màu vàng/đỏ kèm biểu tượng): người nhận là contract, đề xuất sẽ bị thay thế, phiếu không đổi được.
5. Hai nút: **"Xác nhận"** (chính) và "Hủy". Nút chính không bao giờ nằm ở vị trí dễ bấm nhầm ngay khi hộp vừa mở (chặn bấm trong 600 ms đầu).

### 5.2 Tiến trình 4 bước

**Kiểm tra** (mô phỏng) → **Xác nhận trong ví** → **Đang ghi lên chuỗi** → **Hoàn tất** (kèm "Xem trên BaseScan"). Lỗi hiển thị ở đúng bước, kèm thông điệp từ [33](../onchain/33-events-and-errors.md) §2 và nút "Thử lại" khi hợp lý. Tiến trình được đọc bằng `aria-live="polite"`.

## 6. Từ ngữ hiển thị

### 6.1 Trạng thái đề xuất

| Giá trị | Nhãn | Biểu tượng | Mô tả ngắn hiển thị kèm |
|---|---|---|---|
| `Active` | Đang bỏ phiếu | đồng hồ | "Còn {thời gian} · {đồng ý}/{cần} đồng ý" |
| `Timelocked` | Đang chờ thực thi | ổ khóa thời gian | "Sẽ thực thi được sau {thời gian}. Bạn có thể phủ quyết hoặc rời quỹ trước đó." |
| `Executable` | Sẵn sàng thực thi | tia chớp | "Ai cũng có thể bấm thực thi trước {hạn}" |
| `Executed` | Đã thực thi | dấu tích | "Thực thi lúc {thời điểm}" |
| `Rejected` | Bị bác | dấu X | "{từ chối} thành viên từ chối" |
| `Expired` | Hết hạn | đồng hồ cát | "Hết hạn bỏ phiếu" hoặc "Hết hạn thực thi" |
| `Cancelled` | Đã hủy | gạch ngang | "Người đề xuất đã hủy" |
| `Vetoed` | Bị phủ quyết | khiên | "{n} thành viên phủ quyết" / "Chủ ví đã phủ quyết" |
| `Superseded` | Bị thay thế | mũi tên vòng | "Luật hoặc thành viên của quỹ đã thay đổi" + "Tạo lại" |

### 6.2 Loại đề xuất và hành động

| Thuật ngữ | Chữ hiển thị |
|---|---|
| `Spend` | Chi tiền |
| `AddMember` / `RemoveMember` / `ReplaceMember` | Thêm thành viên / Loại thành viên / Thay ví thành viên |
| `SetThreshold` / `SetPolicy` | Đổi ngưỡng duyệt / Đổi chính sách duyệt chi |
| `Dissolve` | Giải thể quỹ |
| `vote(true)` / `vote(false)` | Đồng ý / Từ chối |
| `veto` | Phủ quyết |
| `cancel` | Hủy đề xuất |
| `execute` | Thực thi (với `Spend`: "Thực hiện chi") |
| `contribute` / `donate` | Góp tiền / Ủng hộ |
| `leave` / `claim` | Rời quỹ / Nhận phần |
| `attachEvidence` | Đính kèm chứng từ |

### 6.3 Khái niệm

| Thuật ngữ | Chữ hiển thị | Quy tắc |
|---|---|---|
| Đơn vị sở hữu | **Phần của bạn** | Không bao giờ hiển thị số đơn vị thô. Hiển thị "{tỷ lệ}% vốn thành viên ≈ {số tiền rút được}" |
| Vốn thành viên / phần chung | Vốn thành viên / Tiền ủng hộ chung | |
| Ngưỡng `M` trên `N` | "{M} trên {N} thành viên phải đồng ý" | |
| Thời gian chờ | Thời gian chờ | Luôn kèm thời lượng cụ thể |
| Mạng thử nghiệm | Nhãn cố định "Mạng thử nghiệm · tiền không có giá trị" ở đầu trang (môi trường không phải mainnet) | BR-93 |
| Giao dịch, hash | "Mã giao dịch" (chỉ trong phần chi tiết) | |
| Ví | "Ví của bạn" + địa chỉ rút gọn `0x5B38…ddC4`, chạm để xem đầy đủ và sao chép | |

### 6.4 Định dạng

| Loại | Định dạng |
|---|---|
| Số tiền | `2.000,50 USDC` (dấu chấm ngăn nghìn, dấu phẩy thập phân, bỏ số 0 thừa ở cuối, tối đa đủ `decimals`) |
| Thời điểm | `21:00, 10/10/2026` kèm "(GMT+7)" ở hộp xác nhận và email |
| Thời gian tương đối | "còn 3 giờ 20 phút", "2 ngày trước"; theo **thời gian chuỗi** cho hạn của đề xuất |
| Địa chỉ | Rút gọn `0x5B38…ddC4` trong danh sách; **đầy đủ** trong hộp xác nhận và màn hình xem lại thành viên |

## 7. Trạng thái màn hình

Mọi màn hình có dữ liệu PHẢI có thiết kế cho: đang tải (khung xương, không spinner toàn trang), rỗng (lời dẫn + hành động tiếp theo), lỗi (thông điệp + "Thử lại"), dữ liệu chậm (biểu ngữ vàng "Đang đồng bộ với blockchain, dữ liệu có thể chậm {n} giây"), indexer dừng (biểu ngữ đỏ, hành động về tiền vẫn dùng được vì đọc chuỗi), mất mạng, sai ví (§4 của [47](../offchain/47-frontend.md)).

## 8. Nền tảng thiết kế

### 8.1 Token

| Nhóm | Giá trị |
|---|---|
| Phông chữ | **Be Vietnam Pro** (hỗ trợ đầy đủ dấu tiếng Việt); số tiền dùng chữ số đều độ rộng (`font-variant-numeric: tabular-nums`) |
| Cỡ chữ | 12 / 14 / 16 (thân) / 18 / 20 / 24 / 30 px |
| Khoảng cách | Bội số của 4 px |
| Bo góc | 6 px (điều khiển), 12 px (thẻ), 16 px (hộp thoại) |
| Điểm ngắt | `sm` 640, `md` 768, `lg` 1024, `xl` 1280 |
| Màu ngữ nghĩa | `primary`, `success`, `warning`, `danger`, `info`, `neutral` 50–950; mỗi cặp chữ/nền đạt tương phản ≥ 4,5:1 |
| Chế độ tối | Mở rộng; token đặt tên theo ngữ nghĩa để thêm sau không đổi component |

### 8.2 Thành phần dùng chung

`Button`, `Input`, `AmountInput` (§9 của [47](../offchain/47-frontend.md)), `AddressDisplay` (rút gọn, sao chép, xem đầy đủ), `MemberChip` (ảnh + tên + địa chỉ rút gọn), `StatusBadge` (§6.1, luôn có chữ và biểu tượng), `VoteProgress`, `ChainCountdown` (đếm theo thời gian chuỗi), `ConfirmDialog` (§5.1), `TxProgress` (§5.2), `SyncBanner`, `EmptyState`, `Toast`, `EvidenceBadge` (Khớp / Không khớp / Không có tệp).

## 9. Khả năng tiếp cận

- Tương phản ≥ 4,5:1 cho chữ, ≥ 3:1 cho thành phần giao diện.
- Mọi điều khiển dùng được bằng bàn phím, có viền focus thấy rõ, có nhãn (`label` hoặc `aria-label`).
- Vùng chạm ≥ 44 × 44 px.
- Trạng thái không chỉ thể hiện bằng màu (luôn có chữ hoặc biểu tượng).
- Lỗi biểu mẫu nằm cạnh trường, được liên kết bằng `aria-describedby`.
- Tôn trọng `prefers-reduced-motion`.
- Kiểm tra tự động bằng axe trong test E2E cho mọi màn hình MH-xx.
