# DFund — Tài liệu giới thiệu & Hướng dẫn sử dụng phần mềm

> **DFund — Shared decisions. Clear spending.**  
> Nền tảng quản trị quỹ minh bạch cho tổ chức và cộng đồng: cùng đóng góp, cùng xét duyệt yêu cầu chi, cùng bỏ phiếu và giải ngân công khai trên blockchain — không một cá nhân hay máy chủ nào có thể tự ý rút tiền.

---

## 1. Giới thiệu phần mềm

### DFund giải quyết vấn đề gì?
Trong các câu lạc bộ, tổ chức sinh viên, nhóm cộng đồng hay dự án chung, việc quản lý quỹ thường phụ thuộc hoàn toàn vào một thủ quỹ giữ tài khoản ngân hàng. Điều này dễ dẫn đến thiếu minh bạch, khó đối chiếu thu chi, hoặc rủi ro khi một cá nhân toàn quyền chuyển tiền.

**DFund** kết hợp sự tiện lợi của ứng dụng web thông thường với tính bất biến của **Smart Contract**:
- **Tiền quỹ nằm trong hợp đồng thông minh (Smart Contract):** Mọi khoản chi chỉ được chuyển đi khi đạt đủ số phiếu đồng ý của nhóm người duyệt chi (`Approvers`), tuân thủ đúng ngưỡng duyệt, thời gian chờ và quyền phủ quyết đã công bố.
- **Thảo luận & hồ sơ chi dễ dùng trên web:** Tổ chức, thành viên, lời mời, thảo luận yêu cầu xin kinh phí, bình luận và báo cáo kết quả được xử lý mượt mà trên giao diện tiếng Anh trực quan (phong cách Gardens).
- **Ai cũng có thể tự kiểm chứng:** Mọi đóng góp, phiếu bầu, thay đổi quy tắc, mã băm hồ sơ chi và giao dịch giải ngân đều được ghi trên blockchain và có thể kiểm tra độc lập trên trang **Verify (`/audit`)** mà không cần tin tưởng máy chủ DFund.

> [!NOTE]
> Phiên bản hiện tại chỉ sử dụng **token thử nghiệm (`tUSD`, ký hiệu `$`)** trên mạng cục bộ hoặc mạng thử nghiệm Base Sepolia. Nạp thẻ được mô phỏng để phục vụ demo, không thu thập thông tin thẻ thật và **chưa dùng cho tiền thật**.

---

## 2. Các khái niệm & Phân quyền trong phần mềm

Hiểu rõ 4 khái niệm sau giúp bạn sử dụng DFund đúng vai trò:

| Khái niệm | Giải thích |
| --- | --- |
| **Tài khoản & Ví tích hợp (`Account` / `Wallet`)** | Bạn đăng ký bằng `username` và `password` như web thông thường. Phần mềm tự tạo ví blockchain riêng cho bạn, mã hóa khóa bí mật bằng mật khẩu của bạn — **không cần cài ví ngoài như MetaMask**. |
| **Tổ chức (`Organization`)** | Nơi tập hợp thành viên và quản lý nhiều quỹ con cùng lúc. **Admin tổ chức** có quyền mời thành viên vào tổ chức và tạo quỹ mới, nhưng **không tự động có quyền bỏ phiếu chi tiền** của quỹ. |
| **Người duyệt chi (`Approver`) vs Thành viên (`Member`)** | Quyền hạn được tách bạch rõ ràng:<br>• **Thành viên quỹ** (thuộc tổ chức hoặc được bạn bè mời): được xem quỹ, gửi yêu cầu xin kinh phí (`Requests`), thảo luận, bình luận và quyên góp.<br>• **Người duyệt chi (`Approver`)**: có tên trong Smart Contract của quỹ, có quyền rà soát yêu cầu, đưa yêu cầu lên bỏ phiếu on-chain, bỏ phiếu, phủ quyết, thực thi giải ngân và thay đổi quy tắc quỹ. |
| **Bản nháp (`Draft`) vs Quỹ hoạt động (`Active Fund`)** | Khi mới tạo, quỹ ở trạng thái **Draft** để mời đủ người duyệt (tối thiểu 2, tối đa 20), chọn ngưỡng phiếu và chính sách. Sau khi **kích hoạt (Activate)** lên blockchain, quỹ mới nhận đóng góp và chi tiêu. |

---

## 3. Giao diện & Các phân hệ chức năng

Sau khi đăng nhập, thanh điều hướng bên trái gồm 5 mục chính và menu tài khoản:

- **`Workspace` (`/`):** Trang chủ hiển thị toàn bộ quỹ đang hoạt động và bản nháp bạn tham gia, kèm bộ lọc (`All`, `Active`, `Drafts`), ô tìm kiếm, số dư hiện tại và số đề xuất đang mở.
- **`Organizations` (`/organizations`):** Tạo tổ chức, quản lý danh sách thành viên, tạo link mời vào tổ chức và xem các quỹ trực thuộc.
- **`Friends` (`/friends`):** Tìm kiếm người dùng theo `@username`, gửi/chấp nhận lời mời kết bạn và xem hộp thư lời mời tham gia quỹ từ bạn bè.
- **`My tasks` (`/tasks`):** Trung tâm tổng hợp mọi việc đang chờ bạn xử lý trên tất cả các quỹ (yêu cầu cần duyệt, yêu cầu cần bạn chỉnh sửa, đề xuất cần bỏ phiếu, khoản chi đã sẵn sàng giải ngân, báo cáo kết quả còn thiếu).
- **`Verify` (`/audit`):** Công cụ kiểm toán công khai (dùng được ngay cả khi chưa đăng nhập) để kiểm tra lịch sử và tính toàn vẹn của bất kỳ quỹ nào trực tiếp từ blockchain.
- **Menu Tài khoản (góc dưới thanh bên):** Xem/sao chép địa chỉ ví của bạn và đăng xuất (`Sign out`).

---

## 4. Tổng hợp các tính năng nổi bật

### 4.1. Quản lý Tài khoản & Bảo mật ví
- Đăng ký nhanh chỉ cần `username` (3–30 ký tự gồm chữ, số, `_`) và `password` (8–128 ký tự).
- Phiên đăng nhập được giữ qua cookie khi tải lại trang (F5), nhưng **khóa ví chỉ lưu trong bộ nhớ tạm (RAM)**. Ở lần ký giao dịch đầu tiên sau khi tải lại trang, hệ thống hiện hộp thoại **Unlock wallet** yêu cầu nhập lại mật khẩu để mở khóa.

### 4.2. Tổ chức (`Organizations`) & Bạn bè (`Friends`)
- **Tổ chức:** Nhóm nhiều quỹ theo mục đích (ví dụ: quỹ sự kiện, quỹ học bổng, quỹ thiết bị). Link mời tổ chức chỉ dùng một lần và tự hết hạn sau **7 ngày**.
- **Bạn bè:** Kết nối theo `@username` giúp bạn mời trực tiếp bạn bè làm **Approver** (khi quỹ còn ở dạng nháp) hoặc làm **Member** (khi quỹ đã hoạt động) mà không cần gửi link thủ công.

### 4.3. Thiết lập quỹ linh hoạt & 3 mẫu Chính sách duyệt chi (`Approval Policy`)
Mọi quỹ đều yêu cầu **ngưỡng quá bán tuyệt đối** (ví dụ: nhóm 3 người cần tối thiểu 2 phiếu, nhóm 4 người cần tối thiểu 3 phiếu) và thời hạn bỏ phiếu (từ 1 giờ đến 30 ngày). Ngoài ra, bạn có thể chọn nhanh 1 trong 3 mẫu chính sách hoặc tùy chỉnh chi tiết:

| Mẫu chính sách | Đặc điểm | Phù hợp với |
| --- | --- | --- |
| **Simple** | Tất cả khoản chi dùng cùng ngưỡng quá bán; duyệt xong thực thi ngay, không chờ. | Nhóm nhỏ, tin cậy cao, cần chi nhanh. |
| **Balanced (khuyến nghị)** | Khoản chi lớn hơn **30%** số dư (và mọi thay đổi quy tắc) cần **2/3** số người duyệt. Mọi đề xuất sau khi duyệt phải chờ **24 giờ** và có thể bị phủ quyết bởi **1/3** số người duyệt. | Hầu hết tổ chức, câu lạc bộ. |
| **Strict** | Khoản chi lớn hơn **10%** số dư cần **100%** người duyệt đồng ý và phải chờ **3 ngày** (có thể phủ quyết bởi 1/3). | Quỹ giá trị cao, cần kiểm soát chặt. |

Tùy chỉnh nâng cao hỗ trợ:
- **Duyệt theo tầng (`Large-payment threshold`):** Chọn mốc 5%, 10%, 20%, 30%, 50%, 75% số dư quỹ.
- **Thời gian chờ (`Waiting period` / Timelock):** Từ 1 phút đến 14 ngày (1 phút, 1 giờ, 6 giờ, 1 ngày, 3 ngày, 7 ngày, 14 ngày).
- **Phủ quyết (`Vetoes required`):** Cho phép chặn vĩnh viễn một đề xuất trong thời gian chờ trước khi nó được thực thi.

### 4.4. Nạp token thử nghiệm (`Add token`) & Quyên góp (`Contribute`)
- **Nạp token thử nghiệm:** Trong trang quỹ, nhấn **Add token** để mô phỏng nạp `50`, `100`, `250`, hoặc `500 tUSD` vào ví của bạn (giới hạn 10 lần/giờ/tài khoản, được chống cấp trùng trên blockchain).
- **Quyên góp vào quỹ (V2):** Bất kỳ thành viên nào cũng có thể quyên góp `tUSD` vào quỹ. Đóng góp trong quỹ tổ chức V2 là **khoản tài trợ không hoàn rút** và không tự động cấp quyền bỏ phiếu hay sở hữu quỹ.

### 4.5. Quy trình Yêu cầu chi tiêu (`Requests`) gắn mã băm bất biến
Thay vì tạo ngay giao dịch blockchain khó sửa, DFund V2 có quy trình xét duyệt rõ ràng:
1. Thành viên gửi **Funding Request** gồm: tiêu đề, kế hoạch chi tiết, số tiền (`$`) và địa chỉ người nhận (có thể chọn nhanh từ danh sách thành viên quỹ hoặc nhập địa chỉ ví khác).
2. Mọi người trong quỹ bình luận trao đổi trực tiếp trên yêu cầu.
3. Người duyệt chi (`Approver`) có thể:
   - Yêu cầu chỉnh sửa (`Request changes`) kèm ghi chú → tác giả sửa và nộp lại (tăng số phiên bản `version` và tạo mã băm mới).
   - Từ chối (`Decline`).
   - Đánh dấu sẵn sàng (`Mark ready`) → gửi lên blockchain thành đề xuất chi (`Submit for on-chain approval`).
4. Khi lên blockchain, hợp đồng lưu **mã băm SHA-256 (`requestHash`)** của đúng phiên bản yêu cầu đó. Trên trang đề xuất, bất kỳ ai cũng thấy trạng thái xác nhận nội dung yêu cầu khớp 100% với mã băm trên chuỗi (chống sửa lén sau khi đã duyệt).
5. Sau khi giải ngân thành công (`Executed`), người đề xuất gửi **Báo cáo kết quả (`Outcome report`)** để minh bạch việc sử dụng tiền.

### 4.6. Quản trị & Bỏ phiếu On-chain
Ngoài đề xuất **Chi tiền (`Payment`)**, nhóm người duyệt chi có thể tạo và bỏ phiếu cho 5 loại đề xuất quản trị khác:
- **Thêm người duyệt (`Add approver`)**
- **Gỡ người duyệt (`Remove approver`)**
- **Đổi ngưỡng phê duyệt (`Change required approvals`)**
- **Cập nhật chính sách duyệt chi (`Update approval policy`)**
- **Khôi phục / Thay ví bị mất (`Replace wallet`):** Cần tất cả thành viên còn lại đồng ý (nhóm từ 3 người trở lên), bắt buộc chờ tối thiểu **3 ngày** và chính chủ ví cũ có thể tự **phủ quyết một mình** nếu đó là hành vi chiếm đoạt.

Các cơ chế hỗ trợ khi bỏ phiếu & thực thi:
- **Mỗi người 1 phiếu bất biến:** Không thể bỏ phiếu 2 lần hoặc đổi phiếu sau khi đã ký.
- **Bỏ phiếu không tốn gas (Sponsored voting):** Khi server bật Relayer, người dùng có thể ký phiếu ngoại tuyến (EIP-712) để Relayer gửi lên chuỗi và trả phí gas hộ.
- **Hủy đề xuất (`Cancel`):** Người tạo đề xuất có thể rút lại đề xuất trước khi nó được thực thi.
- **Tự động vô hiệu hóa đề xuất cũ (`Superseded`):** Nếu danh sách người duyệt, ngưỡng phiếu hoặc chính sách thay đổi, các đề xuất mở trước đó sẽ tự chuyển sang `Superseded` để đảm bảo công bằng.
- **Kiểm tra số dư khi giải ngân:** Đề xuất đã duyệt không giữ chỗ tiền trước; chỉ người đã bỏ phiếu đồng ý mới được bấm `Queue` hoặc `Execute`, và mỗi đề xuất chỉ thực thi được tối đa **1 lần**.

### 4.7. Đính kèm chứng từ (`Attachments / Evidence`)
- Người duyệt chi có thể đính kèm hóa đơn, báo giá, biên bản định dạng **PDF, PNG, JPEG, WebP, TXT** (tối đa **2 MB/tệp**, tổng **20 MB/quỹ**) vào đề xuất on-chain.
- Mã băm **SHA-256** của tệp được ghi lên blockchain. Khi người khác tải tệp về, giao diện tự tính lại SHA-256 để khẳng định tệp không bị tráo đổi.

### 4.8. Báo cáo tài chính, Biểu đồ & Xuất CSV (`Activity`)
- Tab **Activity** của mỗi quỹ hiển thị toàn bộ lịch sử sự kiện on-chain theo thời gian thực (có phân trang).
- Phần báo cáo (`Report`) tự động tổng hợp: **Tổng thu**, **Tổng chi**, **Số dư**, **Biểu đồ đóng góp theo từng người**, **Biểu đồ biến động số dư theo thời gian**, và nút **Export CSV** xuất bảng kê chi tiết (đã chống lỗi CSV injection) để mở bằng Excel / Google Sheets.

### 4.9. Kiểm chứng độc lập (`Verify` / `/audit`)
- Mở tại đường dẫn `/audit` (không cần tài khoản) hoặc bấm **Verify** ngay trong quỹ.
- Trình duyệt đọc trực tiếp từ node blockchain (không hỏi API backend), phát lại toàn bộ lịch sử sự kiện từ block triển khai đầu tiên và chạy **17 kiểm tra độc lập** (quyền thao tác, không bỏ phiếu trùng, cân đối tiền vào/ra, khớp tổng đóng góp, quá bán khi thực thi, tuân thủ timelock/veto/recovery, chứng từ hợp lệ, v.v.).

---

## 5. Hướng dẫn sử dụng từng bước

### Bước 1: Mở phần mềm
- **Chạy trên máy cá nhân (Local demo):** Mở terminal tại thư mục dự án, chạy `pnpm demo`, chờ thông báo `DFund demo is ready` rồi mở trình duyệt tại `http://127.0.0.1:5173`.
- **Truy cập bản demo chia sẻ / trực tuyến:** Mở trực tiếp đường dẫn HTTPS mà người quản trị hoặc nhóm của bạn cung cấp.

### Bước 2: Đăng ký & Đăng nhập
1. Tại màn hình đăng nhập, chọn **Create an account**.
2. Nhập `Username` (3–30 ký tự không dấu), `Password` (8–128 ký tự) và xác nhận mật khẩu → nhấn **Create account**.
3. Bạn sẽ được đưa thẳng vào **Workspace** cùng một ví tích hợp sẵn (có thể xem địa chỉ ví ở menu tài khoản góc dưới trái).
4. *Lưu ý:* Nếu bạn tải lại trang (F5), phiên vẫn giữ nguyên, nhưng ở lần thực hiện giao dịch blockchain đầu tiên, chỉ cần nhập lại mật khẩu vào hộp thoại **Unlock wallet**.

### Bước 3: (Tùy chọn) Tạo Tổ chức & Kết bạn
- **Tạo tổ chức:** Vào **Organizations** → mở mục **Create** → nhập tên và mục đích tổ chức → nhấn tạo. Trong trang tổ chức, tạo link mời gửi cho các thành viên khác (họ mở link và nhấn chấp nhận).
- **Kết bạn:** Vào **Friends** → nhập `@username` của đồng đội để tìm và gửi lời mời kết bạn → đồng đội vào **Friends** bấm **Accept**.

### Bước 4: Tạo bản nháp quỹ & Kích hoạt lên Blockchain
1. Tại **Workspace**, nhấn tạo quỹ mới (hoặc vào trang một tổ chức bạn là Admin để tạo quỹ thuộc tổ chức đó).
2. Điền tên quỹ (tối đa 80 byte), mô tả, thời hạn bỏ phiếu và nhấn lưu → hệ thống mở trang thiết lập bản nháp (**Draft**).
3. **Mời thêm người duyệt chi (Approver):**
   - Cách 1: Tạo link mời (`/invite/...`) gửi cho người thứ 2 mở và chấp nhận.
   - Cách 2: Mời trực tiếp từ danh sách **Friends** (người được mời vào mục **Friends** bấm **Accept**).
   - *Điều kiện kích hoạt:* Cần ít nhất **2 người duyệt đã xác nhận** và **không còn lời mời nào đang chờ** (phải chấp nhận hết hoặc hủy lời mời thừa).
4. Chọn **Ngưỡng phê duyệt** (mặc định quá bán) và **Chính sách duyệt chi** (`Simple`, `Balanced`, `Strict` hoặc tùy chỉnh).
5. Nhấn kích hoạt quỹ (**Activate fund**) và xác nhận giao dịch. Sau vài giây xác nhận trên chuỗi, quỹ chính thức hoạt động.

### Bước 5: Nạp tiền thử nghiệm & Quyên góp vào quỹ
1. Mở quỹ vừa tạo → trong tab **Overview**, nhấn **Add token**.
2. Chọn mệnh giá (`$50`, `$100`, `$250`, `$500`) → nhấn **Add tokens** để nhận `tUSD` vào ví cá nhân.
3. Nhập số tiền muốn đóng góp vào ô **Contribute**, xác nhận cấp quyền token (`approve`) và gửi giao dịch quyên góp (`contribute`). Số dư quỹ sẽ cập nhật ngay lập tức.

### Bước 6: Gửi Yêu cầu chi & Đưa lên bỏ phiếu On-chain
1. Thành viên mở quỹ → chuyển sang tab **Requests** → nhấn tạo yêu cầu mới.
2. Nhập tiêu đề, kế hoạch sử dụng tiền, số tiền cần chi và chọn người nhận (từ danh sách thành viên hoặc nhập địa chỉ ví) → gửi.
3. Mọi người có thể vào trang chi tiết yêu cầu để thảo luận bình luận.
4. Một **Approver** vào yêu cầu đó:
   - Nếu cần bổ sung thông tin: chọn **Request changes** kèm ghi chú; tác giả vào chỉnh sửa và nộp lại.
   - Nếu đã ổn: chọn **Mark ready** → sau đó bấm **Submit for on-chain approval** và ký giao dịch. Yêu cầu sẽ tự động liên kết với một **Proposal** trên blockchain.

### Bước 7: Bỏ phiếu, Chờ (nếu có Timelock) & Giải ngân
1. Các **Approver** mở **My tasks** hoặc vào thẳng trang **Proposal** của khoản chi.
2. Kiểm tra thông tin số tiền, người nhận và trạng thái khớp mã băm yêu cầu gốc (cũng có thể xem/đính kèm chứng từ ở mục **Attachments**).
3. Nhấn **Approve** (hoặc **Reject**) để bỏ phiếu (có thể chọn gửi bằng ví trực tiếp hoặc ký miễn phí gas qua Relayer nếu được bật).
4. Khi đủ số phiếu đồng ý (`Approved`):
   - **Nếu không có thời gian chờ:** Một người đã bỏ phiếu đồng ý nhấn **Execute** → tiền `tUSD` chuyển ngay từ quỹ tới người nhận.
   - **Nếu có thời gian chờ (Timelock):** Một người đã bỏ phiếu đồng ý nhấn **Queue** để bắt đầu đếm ngược thời gian chờ (trong lúc này các Approver khác có thể bấm **Veto** nếu phát hiện vấn đề). Hết thời gian chờ mà không bị phủ quyết, nhấn **Execute** để giải ngân.

### Bước 8: Báo cáo kết quả & Kiểm chứng minh bạch
1. Sau khi giao dịch giải ngân thành công, người tạo yêu cầu chi quay lại trang **Request** (hoặc mở từ **My tasks**) để điền **Outcome report** mô tả kết quả đã thực hiện.
2. Vào tab **Activity** của quỹ để xem dòng thời gian thu chi, biểu đồ đóng góp/số dư hoặc nhấn **Export CSV** tải file báo cáo.
3. Bất kỳ ai (kể cả người ngoài không có tài khoản) có thể mở trang **Verify** (`/audit`), dán địa chỉ hợp đồng của quỹ và chạy kiểm chứng độc lập 17 tiêu chí.

---

## 6. Câu hỏi thường gặp (FAQ) & Lưu ý giới hạn

- **Tiền đã quyên góp vào quỹ V2 có rút lại được không?**  
  Không. Quỹ tổ chức V2 coi mọi khoản đóng góp là tài trợ cho mục đích chung của quỹ. Tiền chỉ rời khỏi quỹ khi có đề xuất chi được đa số người duyệt thông qua và thực thi.
- **Admin tổ chức hoặc quản trị viên máy chủ DFund có thể tự rút tiền không?**  
  Không. Smart Contract chỉ giải ngân khi có đủ chữ ký bỏ phiếu on-chain của các `Approver` của chính quỹ đó. Quản trị máy chủ hay người phát hành `tUSD` thử nghiệm đều không có quyền rút tiền từ quỹ.
- **Nếu một người duyệt chi bị mất mật khẩu/mất ví thì quỹ có bị kẹt không?**  
  Nếu quỹ có từ 3 người duyệt trở lên và vẫn đủ người duyệt còn lại, họ có thể tạo đề xuất **Replace wallet** để chuyển ghế sang ví mới sau 3 ngày chờ (chủ ví cũ vẫn có thể tự phủ quyết trong 3 ngày đó nếu chưa thực sự mất ví).
- **Những gì hệ thống chưa hỗ trợ ở phiên bản hiện tại?**  
  Chưa dùng cho tiền thật; chưa có đặt lại mật khẩu qua email hay thông báo email; mỗi tài khoản gắn với 1 ví tích hợp duy nhất; chưa lưu lịch sử từng phiên bản cũ của nội dung Request sau khi sửa; chưa có quản lý xóa thành viên/chuyển quyền admin trong Organization; báo cáo kết quả (`Outcome report`) là thông tin tự khai báo chứ không tự xác minh công việc ngoài đời thực.
