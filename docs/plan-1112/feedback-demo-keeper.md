# Phản hồi của người giữ code demo cho bộ `plan-1112`

| Thuộc tính | Giá trị |
|---|---|
| Ngày | 8/12/2026 |
| Trả lời cho | PR #3, [decisions.html](decisions.html) phần 5 |
| Đã đọc | README, 02, 03, 04, 06, 07, 08, `decisions.html`. 01 và 05 chỉ đọc các mục liên quan tới O13, O14, O16 |

## 1. Trả lời ngắn

- **O1–O16: OK.** Không điểm nào sai logic. Các ví dụ số V1–V6 và QD1, QD2 đã tính lại theo công thức ở [03](03-contract.md) §5.1 §7.5 và khớp. Một vài sự thật về code (relayer rơi về tài khoản Anvil số 9, bản nháp mặc định `timelock = 0`, `demoSeed.ts` gọi thẳng `createFund`) đã kiểm lại và đúng.
- Có một góp ý cho **O14** (§2.1), không đổi két.
- **merge S1–S5: có.** Người giữ thiết kế đọc và merge PR của các luồng vào `demo`.
- **D10: đồng ý.** Gộp `demo` vào `main` một lần sau 15/12, bằng merge commit, kèm [06](06-gap.md).
- **GAP-23 (tài liệu V1 cũ trên `demo`): đánh dấu lỗi thời.** Khi gộp vào `main`, chuyển `docs/DEMO_SCRIPT.md`, `docs/THREAT_MODEL.md`, `docs/FEATURES_BLOCKCHAIN.md`, `docs/PRODUCT_SPEC.md` vào `docs/prototype/` kèm nhãn "lỗi thời". Không cần hỏi lại.

## 2. Góp ý về các điểm đã chốt

### 2.1 O14: mẫu Nhóm bạn nên chọn sẵn "Đơn giản"

Với "Cân bằng" ([03](03-contract.md) §2.3), quỹ Nhóm bạn 3 người có:
- thời gian chờ 86.400 giây: **mỗi khoản chi chờ 1 ngày**;
- `vetoThreshold = max(1, ⌈3/3⌉) = 1`: **một người phủ quyết là chặn được mọi khoản**;
- khoản trên 30% số dư cần `largeThreshold = 2` phiếu.

Đi du lịch hay ăn uống chung mà khoản nào cũng chờ 1 ngày thì khó dùng.

**Đề xuất:** mẫu Nhóm bạn chọn sẵn "Đơn giản" (chờ 1 giờ, không phủ quyết, không duyệt khoản lớn). Mẫu CLB giữ "Cân bằng". Người tạo vẫn đổi được. Đây chỉ là cài đặt ở giao diện ([05](05-app.md) SC-02), không đổi két, nên không bị ràng buộc bởi Mốc 2.

Quỹ demo QD1 không bị ảnh hưởng vì dùng "Demo: chờ 2 phút".

### 2.2 O5: đồng ý làm mới, nhưng giữ bản sao lưu

Đồng ý `pnpm demo:reset`. Lưu ý: chuỗi hiện tại trên bàn tích hợp có 1.920 giao dịch và đã được cứu lại ngày 18/11 (`docs/DEPLOYMENT_STATUS.md`). Script seed tạo lại 100 tài khoản mẫu và sáu quỹ CLB cũ, nhưng là dữ liệu mới, không phải dữ liệu cũ. Đề nghị:
- sao lưu đúng theo [07](07-plan.md) §6, vào `.demo/backups/<ngày-giờ>/`;
- **không xóa** bản sao lưu này trước buổi demo 15/12, để còn đường quay về nếu dữ liệu mới có vấn đề.

### 2.3 O8: thay ví có thể bị reset nhiều lần

Đề xuất thay ví chờ ít nhất 3 ngày (R-13). Trong 3 ngày đó, chỉ cần một người rời quỹ hoặc một thay đổi thành viên/luật khác được thực thi là đề xuất thay ví bị thay thế (R-12), phải làm lại từ đầu. Ở quỹ hoạt động nhiều, người mất chìa có thể khó lấy lại ghế.

Không cần sửa tới 15/12. Đề nghị ghi vào danh sách "để sau 15/12" ở [01](01-product.md) §7, cùng chỗ với phương án khác của O8.

## 3. Lưu ý cho buổi demo

**Chế độ chia sẻ link và giới hạn tần suất** ([04](04-wallet-auth.md) §12 mục 7). Nếu cho khán giả mở link rồi tự đăng ký, cả phòng có thể dùng chung một thùng 20 lần mỗi phút (cùng IP qua cổng chuyển tiếp VS Code). Đề nghị chọn một trong hai trước Mốc 5:
- không cho khán giả tự đăng ký, chỉ xem trên màn hình chiếu; hoặc
- kiểm thử trước bằng vài máy qua cổng chuyển tiếp xem IP có bị gộp không.

## 4. Chỗ tài liệu lệch nhau

| File | Chỗ | Vấn đề | Đề nghị |
|---|---|---|---|
| README | §4, "Khi nào bật" | Ghi "mốc khóa code tối thứ Năm" | Đổi thành Mốc 5, thứ Hai 14/12, 21:00 (D8, [07](07-plan.md) §1) |
| 03 | Bảng đầu file, dòng "Trạng thái" | Ghi "Bản nháp" và "khóa ABI tối thứ Ba 8/12" | Mốc 2 giờ là mốc theo điều kiện, không có ngày (D14). Đổi trạng thái cho khớp README |
| 06 | Bảng đầu file | Ghi "Bản nháp Vòng 2" | Đổi cho khớp README §8 |
| 06 | §3, dòng "Người nhận một khoản chi" | Lý do ghi "Lịch 4 ngày đã kín" | D14 đã bỏ hạn từng giai đoạn. Lý do đúng: K7 đổi két, không kéo vào sau Mốc 2 |
| 02 | R-27 | `dùng "Ủng hộ".: tiền ủng hộ…` | Lỗi gõ: `dùng "Ủng hộ": tiền ủng hộ…` |

## 5. Việc tiếp của người giữ code demo

1. Merge PR #3 vào `demo` khi CI xanh, rồi đặt tag `pre-1112`.
2. Sau buổi demo: đặt tag `demo-1512` lên đúng commit đã demo ([06](06-gap.md) §4 bước 3).
3. Nếu cần người giúp, có thể nhận S5 hoặc đọc PR của S1 đối chiếu [03](03-contract.md) §11. Báo trước để chia lại.
