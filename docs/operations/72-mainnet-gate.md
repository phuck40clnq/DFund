# 72 — Cổng mainnet

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-009](../adr/ADR-009-production-and-mainnet-gate.md) |
| Liên quan | [50 Mô hình đe dọa](../security/50-threat-model.md), [70](70-environments-and-deployment.md) §3, [71](71-operations-and-monitoring.md) |

Mainnet với tiền thật là **hướng đi mong muốn** của DFund, nhưng không phải một ngày trên lịch. Nó là một **cổng**: chỉ được mở khi mọi mục dưới đây có bằng chứng, và hai thành viên ghi quyết định "go" thành một ADR. Trước khi qua cổng, quy tắc "không triển khai lên mainnet, không xử lý tiền thật" giữ nguyên hiệu lực.

## 1. Vì sao cần cổng

- Contract không nâng cấp được: lỗi trên mainnet không sửa tại chỗ được, chỉ có thể giải thể và chuyển quỹ.
- Tiền thật của nhiều người khiến mọi rủi ro ở [50](../security/50-threat-model.md) trở thành thiệt hại thật.
- Ở Việt Nam, khung pháp lý cho tài sản mã hóa vừa được thiết lập (§3). Một dịch vụ gom và chi stablecoin cho người dùng Việt Nam có thể thuộc phạm vi điều chỉnh, dù DFund không giữ tiền.

## 2. Danh sách kiểm tra

Mỗi mục cần **bằng chứng** (liên kết tới báo cáo, kết quả CI, văn bản), không chỉ một dấu tick.

### 2.1 Bảo mật

| # | Mục | Bằng chứng |
|---|---|---|
| S-1 | Đặc tả [30](../onchain/30-contract-spec.md)–[34](../onchain/34-invariants.md) đóng băng; mã contract được gắn tag | Tag `contracts-vX.Y.Z`; mã băm bytecode |
| S-2 | Mọi test ở [60](../quality/60-testing.md) §3 xanh; phủ 100%; mutation ≥ 85%; bất biến chạy sâu không lỗi | Kết quả CI |
| S-3 | Kiểm toán độc lập bởi bên thứ ba có uy tín; không còn phát hiện mức Nghiêm trọng hoặc Cao chưa sửa | Báo cáo kiểm toán công khai |
| S-4 | Bug bounty trên testnet ít nhất 4 tuần với phạm vi và phần thưởng công bố | Trang bounty, tổng kết |
| S-5 | Mọi mối đe dọa `MUST` có test; mọi `SHOULD` có biện pháp hoặc chấp nhận bằng văn bản | Ma trận truy vết |
| S-6 | Rà soát bảo mật toàn hệ thống (backend, frontend, cấu hình Privy, hosting, DNS, email) | Báo cáo |
| S-7 | Q-02 đã trả lời: không bí mật nào của DFund cho phép ký thay người dùng | Văn bản SP-01 + rà soát cấu hình |
| S-8 | Khóa triển khai mainnet nằm trên ví cứng; quy trình triển khai được diễn tập trên testnet | Biên bản diễn tập |

### 2.2 Pháp lý và tuân thủ

| # | Mục | Bằng chứng |
|---|---|---|
| L-1 | Ý kiến pháp lý bằng văn bản của luật sư hành nghề tại Việt Nam về việc vận hành DFund với stablecoin cho người dùng Việt Nam: có thuộc hoạt động cần cấp phép theo Luật Công nghiệp công nghệ số và Nghị quyết 05/2025/NQ-CP hay không; rủi ro theo Nghị định 284/2026/NĐ-CP | Văn bản ý kiến |
| L-2 | Tuân thủ Luật Bảo vệ dữ liệu cá nhân 2025 (Luật số 91/2025/QH15) và Nghị định 356/2025/NĐ-CP: đồng ý xử lý dữ liệu, chuyển dữ liệu ra nước ngoài (Privy, hosting, email ở nước ngoài), đánh giá tác động nếu thuộc diện | Văn bản đánh giá |
| L-3 | Điều khoản sử dụng và chính sách quyền riêng tư đã được luật sư rà soát; tuyên bố rủi ro rõ ràng | Văn bản |
| L-4 | Quyết định phạm vi người dùng (quốc gia) và có cần KYC hay không, dựa trên L-1 | ADR |

DFund **không** tự kết luận về pháp lý. Các nguồn dưới đây chỉ để định hướng câu hỏi cho luật sư.

### 2.3 Sản phẩm (bằng chứng từ `beta`)

| # | Mục | Ngưỡng |
|---|---|---|
| P-1 | Nhóm thật đã dùng ở `beta` | ≥ 10 nhóm, mỗi nhóm ≥ 3 thành viên, ≥ 4 tuần |
| P-2 | Đề xuất đã thực thi | ≥ 100 |
| P-3 | Sự cố mất hoặc khóa tiền thử nghiệm do lỗi DFund | 0 |
| P-4 | Người dùng mới tự hoàn thành "tham gia → góp → bỏ phiếu" không cần trợ giúp | ≥ 80% trong kiểm tra khả dụng |

### 2.4 Vận hành

| # | Mục | Bằng chứng |
|---|---|---|
| O-1 | SLO ở [71](71-operations-and-monitoring.md) §1 đạt trong 30 ngày liên tiếp ở `beta` | Dashboard |
| O-2 | Mọi runbook đã diễn tập ít nhất một lần, RB-05 và RB-07 diễn tập đầy đủ | Biên bản |
| O-3 | Có lịch trực và kênh báo sự cố công khai | Trang trạng thái |
| O-4 | Khôi phục CSDL đã diễn tập đạt RTO ≤ 4 giờ | Biên bản |

### 2.5 Kinh tế

| # | Mục | Ghi chú |
|---|---|---|
| E-1 | Ai trả gas trên mainnet, ngân sách bao nhiêu, hạn mức mỗi người | Q-11 |
| E-2 | Có thu phí hay không. Nếu thu phí trong contract: cần đặc tả và factory phiên bản mới; phí không bao giờ cho ai quyền với tiền quỹ | Q-11 |
| E-3 | Chi phí vận hành hằng tháng và nguồn trang trải | |

### 2.6 Ra mắt có giới hạn

| # | Tham số | Giá trị đề xuất |
|---|---|---|
| GL-1 | `maxBalance` mỗi quỹ | 10.000 USDC (Q-07) |
| GL-2 | `minTimelock` | 24 giờ (đủ dài để vượt các đợt ngừng thông thường của sequencer, TH-62) |
| GL-3 | `recoveryDelay` | 7 ngày |
| GL-4 | Ai được tạo quỹ | Chỉ người dùng được mời trong 3 tháng đầu (giới hạn ở giao diện; contract vẫn mở) |
| GL-5 | Biểu ngữ rủi ro | "Phiên bản đầu tiên trên mạng chính. Chỉ gửi số tiền bạn chấp nhận rủi ro." |

## 3. Bối cảnh pháp lý (để đặt câu hỏi, không phải kết luận)

| Văn bản | Điểm liên quan | Nguồn |
|---|---|---|
| Luật Công nghiệp công nghệ số (hiệu lực 01/01/2026) | Công nhận tài sản mã hóa là tài sản; giao dịch, lưu ký, thanh toán tài sản mã hóa phải qua nhà cung cấp được cấp phép | [Watson Farley & Williams](https://www.wfw.com/articles/landmark-legislation-regulates-digital-assets-in-vietnam/) |
| Nghị quyết 05/2025/NQ-CP (09/2025) | Thí điểm thị trường tài sản mã hóa 5 năm; yêu cầu cao với tổ chức cung cấp dịch vụ | [Baker McKenzie](https://www.bakermckenzie.com/-/media/files/insight/publications/alerts/09/vietnam-new-resolution-on-pilot-program-for-digital-and-crypto-assets-marke.pdf), [Tilleke & Gibbins](https://www.tilleke.com/insights/vietnam-begins-accepting-license-applications-for-crypto-asset-trading-platforms) |
| Nghị định 284/2026/NĐ-CP (hiệu lực 01/09/2026) | Xử phạt hoạt động tài sản mã hóa ngoài nhà cung cấp được cấp phép | [Tilleke & Gibbins](https://www.tilleke.com/insights/vietnams-new-crypto-sanctions-to-impact-offshore-exchanges/) |
| Luật Bảo vệ dữ liệu cá nhân, số 91/2025/QH15 (hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP | Đồng ý xử lý dữ liệu, chuyển dữ liệu xuyên biên giới, đánh giá tác động | [Allen & Gledhill](https://www.allenandgledhill.com/perspectives/articles/31074/vnkh-upcoming-changes-to-vietnam-s-personal-data-protection-regime) |

Thông tin trên được tổng hợp từ phân tích của các hãng luật (10/2026), không phải văn bản gốc. Luật sư phải đối chiếu với văn bản chính thức hiện hành.

## 4. Quyết định

Khi mọi mục §2 có bằng chứng: viết ADR "Mở mainnet" liệt kê bằng chứng, tham số §2.6, kế hoạch theo dõi 30 ngày đầu. ADR cần cả hai thành viên đồng ý. Cập nhật [70](70-environments-and-deployment.md) §3 và manifest theo quy trình thường.
