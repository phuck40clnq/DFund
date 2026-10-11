# 00 — Tổng quan

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED (nguyên tắc gốc §2 là DECIDED) |
| Liên quan | [README](README.md), [01 Thuật ngữ](01-glossary.md), [10 Người dùng](product/10-users-and-use-cases.md), [20 Kiến trúc](architecture/20-system-architecture.md), [21 Tin cậy](architecture/21-trust-and-boundaries.md) |

> **DFund — Nền tảng quỹ cộng đồng phi tập trung.**
> Một nhóm người cùng góp tiền, cùng đề xuất, cùng bỏ phiếu và cùng quyết định chi tiêu. Tiền nằm trong smart contract của quỹ. Không công ty, máy chủ hay cá nhân nào tự ý rút được.

## 1. DFund là gì

DFund cho phép một nhóm người quen biết (bạn bè, lớp, CLB, gia đình) lập một quỹ chung. Mỗi quỹ là một smart contract trên blockchain công khai, giữ đúng một loại stablecoin. Thành viên góp tiền, đề xuất khoản chi, bỏ phiếu; khoản chi đủ phiếu được thực hiện sau một thời gian chờ. Ai không đồng ý có thể rời quỹ và nhận lại phần của mình bất cứ lúc nào.

Người dùng trải nghiệm DFund như một ứng dụng bình thường: đăng nhập bằng Google, không cần cài ví, không cần biết "gas" hay "seed phrase" (mô hình Web2.5).

Ví dụ: năm bạn lập "Quỹ Đà Nẵng 2026", mỗi người góp 2 triệu. Bình đặt khách sạn bằng tiền của mình rồi đề xuất quỹ hoàn lại. Ba trên năm người đồng ý, 24 giờ sau Bình tự bấm nhận tiền. Không ai, kể cả người lập quỹ hay máy chủ DFund, có thể chi tiền mà không có ba phiếu đó.

## 2. Câu hỏi trung tâm và nguyên tắc gốc (DECIDED)

> **Làm sao để một nhóm cùng kiểm soát và chi tiêu một quỹ chung mà không trao cho bất kỳ máy chủ trung tâm nào quyền tự ý rút tiền?**

> **Nguyên tắc gốc:** backend có thể cung cấp dịch vụ ứng dụng, nhưng KHÔNG ĐƯỢC có quyền đơn phương rút tiền khỏi bất kỳ quỹ nào. Smart contract là thẩm quyền duy nhất với tiền và luật của quỹ.

Mọi quyết định thiết kế được đánh giá dựa trên câu hỏi và nguyên tắc này.

## 3. Cách DFund trả lời

1. **Quỹ là một địa chỉ contract.** Token nằm trong contract, không nằm trong tài khoản của ai.
2. **Tiền chỉ ra theo luật của quỹ:** khoản chi được đa số thành viên đồng ý, qua thời gian chờ, thực hiện đúng một lần; hoặc thành viên tự rút phần của mình.
3. **Mỗi thành viên tự ký hành động của mình** bằng ví của mình. Máy chủ DFund không có khóa nào ký thay được.
4. **Máy chủ và cơ sở dữ liệu chỉ là trợ thủ:** đăng nhập, lời mời, danh sách, thông báo. Nếu chúng nói dối hay biến mất, tiền và luật không bị ảnh hưởng, và ai cũng kiểm chứng được bằng trang `/audit`.

## 4. Bảy bảo đảm của sản phẩm

| Mã | Bảo đảm | Bảo đảm bởi |
|---|---|---|
| B-1 | Không ai (kể cả DFund) chi được tiền của quỹ nếu không đủ phiếu theo luật của quỹ | Contract |
| B-2 | Thiểu số luôn có thời gian để phản đối hoặc rút phần của mình trước khi một khoản chi được thực hiện | Contract (thời gian chờ bắt buộc) + thông báo |
| B-3 | Rút phần không lấy tiền của ai, và không ai lấy được phần của người khác | Contract (kế toán đơn vị sở hữu) |
| B-4 | Mất ví vẫn khôi phục được, nhưng không ai dùng khôi phục để chiếm ghế của người còn ví | Contract (thay ví cần mọi người khác đồng ý, chủ ví phủ quyết được) |
| B-5 | Luật không đổi giữa chừng một cuộc bỏ phiếu | Contract (epoch) |
| B-6 | Quỹ luôn có lối ra: rời quỹ hoặc giải thể | Contract |
| B-7 | Mọi điều trên đều kiểm chứng được mà không cần tin DFund | Sự kiện công khai, `/audit` |

Ánh xạ tới bất biến: [34](onchain/34-invariants.md) §6.

**Không bảo đảm:** một đa số thông đồng vẫn chi được tiền (thiểu số được bảo vệ bằng B-2 và B-3, không phải bằng quyền chặn đa số); nhà cung cấp ví và nhà phát hành stablecoin là bên thứ ba được tin. Danh sách đầy đủ: [12](product/12-business-rules.md) §12 và [50](security/50-threat-model.md) §5.

## 5. Nguyên tắc thiết kế

| # | Nguyên tắc |
|---|---|
| P-01 | Đúng trước, khéo sau |
| P-02 | An toàn trước tiện lợi với mọi thao tác về tiền |
| P-03 | Thiết kế như thể tiền là thật, dù đang chạy trên testnet |
| P-04 | Máy trạng thái tường minh; bất biến tường minh |
| P-05 | Tối thiểu hóa thành phần phải tin; ranh giới on-chain/off-chain rõ ràng |
| P-06 | Blockchain chỉ dùng ở nơi nó tạo ra bảo đảm thật, không dùng để trang trí |
| P-07 | Mỗi tính năng on-chain phải xứng đáng với rủi ro kiểm toán nó thêm vào |
| P-08 | Không quản trị viên, không nâng cấp, không đường rút khẩn cấp |
| P-09 | Dữ liệu cá nhân không bao giờ lên chuỗi |
| P-10 | Trải nghiệm như một ứng dụng bình thường (Web2.5) |
| P-11 | Backend đơn giản; công nghệ quen thuộc, nhàm chán |
| P-12 | Không làm điều chưa cần (YAGNI); mọi độ phức tạp kiến trúc phải có lý do ghi trong ADR |
| P-13 | Kiểm thử trường hợp lỗi, không chỉ trường hợp thành công |
| P-14 | Ghi lại mọi đánh đổi quan trọng |
| P-15 | Không bao giờ tuyên bố phi tập trung hơn mức kiến trúc thực sự có ([21](architecture/21-trust-and-boundaries.md) §7) |

## 6. Phạm vi và ngoài phạm vi

**Trong phạm vi bộ thiết kế:** toàn bộ tính năng "Lõi" và "Mở rộng" ở [11](product/11-features.md); testnet công khai Base Sepolia và môi trường local; con đường tới mainnet qua cổng [72](operations/72-mainnet-gate.md).

**Ngoài phạm vi (OUT OF SCOPE):**

| Hạng mục | Lý do |
|---|---|
| Phát hành token riêng, tokenomics | DFund là về quản trị một quỹ, không phải phát hành tài sản |
| DeFi: cho vay, sinh lãi, staking | Thêm rủi ro tài chính không liên quan tới chi tiêu chung |
| Đa chuỗi, cầu nối | Nhân bề mặt triển khai, index và bảo mật |
| Tự xây blockchain, mạng ngang hàng, thuật toán đồng thuận | Đồng thuận đã có từ Ethereum; tự xây vừa kém an toàn vừa tập trung hơn ([20](architecture/20-system-architecture.md) §12) |
| Khung DAO có sẵn (Governor…) | Quản trị tối giản tự viết nhỏ hơn và giải thích được (ADR-006) |
| NFT, danh tính phi tập trung, zero-knowledge | Không có nhu cầu trong phạm vi |
| Tự vận hành hạ tầng account abstraction (bundler, paymaster) | Dùng của nhà cung cấp |
| Microservices, Kubernetes, message broker | Modular monolith là đủ (ADR-001) |
| AI/ML | Không có bài toán cần đến |
| Ứng dụng di động gốc | Web ưu tiên điện thoại, PWA là bước tiếp theo |
| Quỹ riêng tư (ẩn số tiền, thành viên) | Dữ liệu chuỗi công khai; cần thiết kế khác |

**Chỉ sau khi có điều kiện (Tương lai):** mainnet với tiền thật (cổng [72](operations/72-mainnet-gate.md)); nạp/rút tiền pháp định qua đối tác có giấy phép; KYC nếu pháp luật yêu cầu.

## 7. "Production" nghĩa là gì với DFund

DFund được thiết kế để vận hành như một sản phẩm thật, không phải bản demo. Một thành phần được coi là đạt mức production khi:

1. **Đúng:** đáp ứng đặc tả, có test cho trường hợp lỗi, mọi bất biến liên quan có test ([60](quality/60-testing.md)).
2. **An toàn:** đã qua mô hình đe dọa; không thêm quyền với tiền; bí mật được quản lý ([21](architecture/21-trust-and-boundaries.md) §5).
3. **Vận hành được:** có log, chỉ số, cảnh báo, runbook ([71](operations/71-operations-and-monitoring.md)).
4. **Phục hồi được:** sao lưu, dựng lại mô hình đọc, quay lui phát hành ([70](operations/70-environments-and-deployment.md)).
5. **Dùng được bởi người thật:** trên điện thoại, không cần kiến thức crypto, đủ trạng thái lỗi ([80](ux/80-user-experience.md)).
6. **Trung thực:** không tuyên bố quá khả năng; rủi ro được nói rõ.

## 8. Định hướng dài hạn (sơ bộ)

Định hướng theo **chặng**, không gắn ngày. Kế hoạch chi tiết được lập riêng dựa trên bộ thiết kế này.

| Chặng | Mục tiêu | Điều kiện để sang chặng sau |
|---|---|---|
| **1. Sản phẩm hoàn chỉnh trên testnet công khai** | Toàn bộ tính năng Lõi, rồi Mở rộng; người dùng thật dùng USDC thử nghiệm trên Base Sepolia | Bằng chứng sản phẩm và vận hành ở [72](operations/72-mainnet-gate.md) §2.3–2.4 |
| **2. Mainnet có giới hạn** | USDC thật trên Base, trần số dư mỗi quỹ, mời người dùng có chọn lọc | Toàn bộ cổng mainnet: kiểm toán, pháp lý, vận hành, kinh tế ([72](operations/72-mainnet-gate.md)) |
| **3. Mở rộng** | Nạp/rút pháp định qua đối tác có giấy phép; nhiều tài sản; chế độ quỹ từ thiện; ứng dụng di động; giảm phụ thuộc (web trên IPFS, ví ngoài, mã nguồn mở để ai cũng tự chạy); SDK và giao thức mở | Từng hướng có ADR riêng ([20](architecture/20-system-architecture.md) §11–12) |

Phần lõi on-chain (contract, sự kiện, công thức tiền) được thiết kế để không phải làm lại ở chặng 2 và 3: mọi mở rộng đi qua factory phiên bản mới hoặc nằm ở rìa off-chain.

## 9. Đọc tiếp

Bản đồ tài liệu và cách đọc theo vai trò: [README](README.md).
