# DFund — kiểm thử

Mọi lớp kiểm thử dưới đây chạy cục bộ, miễn phí, không cần tài khoản dịch vụ. Cần Node 24, pnpm 11 và Foundry 1.8.1 (xem [FREE_DEPLOY.md](FREE_DEPLOY.md)); trình duyệt Chrome hoặc Edge cho lớp cuối.

| Lớp | Lệnh | Kiểm tra gì |
| --- | --- | --- |
| 1. Kiểu, lint, định dạng | `pnpm typecheck && pnpm lint && pnpm lint:contracts && pnpm format:check` | TypeScript chặt, ESLint, Prettier, `forge fmt` |
| 2. Contract: đơn vị và fuzz | `pnpm test:contracts` | Bỏ phiếu, đủ/không đủ ngưỡng, bị bác, hết hạn, thực thi đúng một lần, chỉ người đã đồng ý được thực thi, thêm/loại thành viên, đổi ngưỡng, quỹ 2 người tự rời về 1 người và người cuối chi số dư, hoàn tiền theo tỷ lệ, đề xuất bị thay thế khi luật đổi, spam 600 đề xuất không chặn được khoản chi, fuzz số tiền |
| 3. Contract: bất biến ngẫu nhiên | (cùng lệnh trên) | 7 bất biến sau hàng chục nghìn thao tác ngẫu nhiên, gồm cả bước chạy trọn một đề xuất đổi luật: số thành viên 1–20 sau triển khai, ngưỡng luôn là đa số tuyệt đối, danh sách khớp `isMember`, tổng góp khớp, tổng phần rút ≤ số dư, không thực thi hai lần, epoch không giảm |
| 4. Phân tích tĩnh | xem [SECURITY_REVIEW.md](../contracts/SECURITY_REVIEW.md) | Slither 102 detector, rà soát thủ công |
| 5. Đơn vị TypeScript | `pnpm test` | Kiểm tra dữ liệu vào backend, giới hạn tần suất, định dạng token, giải mã lỗi contract, và **13 test cho bộ kiểm chứng độc lập** (lịch sử trung thực đạt mọi kiểm tra; tiền biến mất, phiếu sai, thực thi hai lần, người ngoài hành động, bỏ phiếu đôi, thiếu đa số, ngưỡng sai, thiếu sự kiện đều bị phát hiện) |
| 6. Đầu cuối qua API và chuỗi | `pnpm test:local` | Khởi động Anvil, backend, ba ví thật: đăng nhập bằng chữ ký, tạo quỹ, lời mời, triển khai, góp, đề xuất, phiếu, chi tiền, nhánh bị bác, chặn người chưa đồng ý thực thi, thêm thành viên bằng phiếu (backend tự nhận người mới theo chuỗi), người mới góp rồi rời quỹ nhận đúng phần, mất quyền truy cập ngay, và cuối cùng chạy bộ kiểm chứng độc lập trên chính quỹ đó |
| 7. Đầu cuối qua giao diện | `pnpm test:ui` | Trình duyệt thật (puppeteer-core + Chrome/Edge có sẵn) đi qua toàn bộ luồng bằng chuột và bàn phím: tạo quỹ, mời, góp, chi tiền, đổi ngưỡng, đề xuất bị thay thế, thêm/loại thành viên, rời quỹ, trang `/audit` không đăng nhập, và kiểm tra không tràn ngang ở 390 px. Ảnh chụp lưu ở `.demo/screens` (Git bỏ qua). Mất khoảng 4 phút |

`pnpm check` gộp các lớp 1, 2, 3, 5 và build. CI (`.github/workflows/ci.yml`) chạy `pnpm check` và `pnpm test:local`; job giao diện chạy riêng và không chặn merge vì phụ thuộc trình duyệt của máy chạy CI.

Lịch sử quỹ được trả theo từng trang tối đa 200 sự kiện; nút **Xem hoạt động cũ hơn** dùng vị trí block và log để lấy các trang trước mà không bỏ sót khi có giao dịch mới.

## Kiểm tra độc lập một quỹ bất kỳ

```bash
pnpm verify:fund <địa chỉ quỹ>                      # Anvil cục bộ
pnpm verify:fund <địa chỉ quỹ> --rpc https://sepolia.base.org
```

hoặc mở `/audit/<địa chỉ quỹ>` trên web (không cần đăng nhập). Cả hai đọc thẳng từ nút blockchain, dựng lại lịch sử từ sự kiện và báo ✔/✖ cho từng kiểm tra. Lệnh thoát với mã 1 nếu có kiểm tra không đạt.

## Bằng chứng kiểm thử thực sự bắt được lỗi

Trong quá trình làm, các lớp trên đã tự bắt những lỗi có thật:

- Lớp 7 và bộ kiểm chứng độc lập (kiểm tra "mọi khoản chi đủ đa số") phát hiện thêm thành viên vào quỹ 2/3 làm ngưỡng thành 2/4, không còn là đa số tuyệt đối. Đã sửa trong contract, thêm test hồi quy, và xác nhận test bất biến hỏng khi bỏ bản sửa.
- Các vòng tự rà soát trước đó phát hiện `execute` cho phép thành viên không bỏ phiếu đồng ý thực thi, và giới hạn 500 đề xuất trọn đời có thể bị một người làm cạn (đã sửa, có test).
- Lớp 7 phát hiện trình chạy kiểm thử làm treo Anvil do đọc pipe không đúng cách và một lỗi chính tả trong giao diện.
