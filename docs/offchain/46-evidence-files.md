# 46 — Chứng từ và tệp

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-011](../adr/ADR-011-governance-and-accounting.md) (G-36), [ADR-012](../adr/ADR-012-offchain-architecture.md) |
| Liên quan | [30](../onchain/30-contract-spec.md) §5.7, [12](../product/12-business-rules.md) §8, [42](42-data-model.md) §2.3, [44](44-api.md) §6 |

Chứng từ (hóa đơn, biên lai, báo giá, ảnh chụp) giúp thành viên quyết định và kiểm tra khoản chi. Thiết kế tách **nội dung** (riêng tư, ở kho tệp của DFund) khỏi **bằng chứng toàn vẹn** (mã băm công khai trên chuỗi), để:

- dữ liệu cá nhân trong hóa đơn không bị công khai vĩnh viễn;
- máy chủ DFund không thể âm thầm tráo tệp sau khi thành viên đã xem và bỏ phiếu.

## 1. Mô hình

```
Tệp (byte)  ──SHA-256──►  digest (32 byte)
   │                          │
   ▼                          ▼
Kho tệp riêng tư          CommunityFund.attachEvidence(id, digest, label)  → sự kiện EvidenceAttached
(chỉ thành viên tải về)   (công khai, vĩnh viễn, ai neo, lúc nào)
```

- `digest = SHA-256(toàn bộ byte của tệp như được tải lên)`. Không chuẩn hóa, không nén lại, không bỏ metadata. Cùng byte thì cùng digest.
- Một tệp có thể neo vào nhiều đề xuất; một đề xuất có thể có nhiều tệp.
- Neo trên chuỗi và tải tệp lên là **hai bước độc lập**. Thứ tự đúng: tải lên và được xác minh trước, rồi mới ký `attachEvidence` (§4). Giao diện không cho ký neo một digest mà máy chủ chưa xác minh có tệp, để tránh neo nhầm.

## 2. Trạng thái của một tệp

```mermaid
stateDiagram-v2
    [*] --> pending: yêu cầu URL tải lên
    pending --> verified: complete + SHA-256 khớp
    pending --> rejected: complete + SHA-256 sai (xóa đối tượng)
    pending --> [*]: hết hạn 1 giờ không complete (dọn dẹp)
    verified --> deleted: người tải lên xóa
```

| Kết hợp | Giao diện hiển thị |
|---|---|
| Có `EvidenceAttached` + tệp `verified` + SHA-256 tính lại trong trình duyệt khớp | "✓ Khớp với mã trên chuỗi" |
| Có `EvidenceAttached` + tệp `verified` + SHA-256 tính lại **không** khớp | "✖ Tệp KHÔNG khớp mã trên chuỗi" (cảnh báo đỏ; dấu hiệu máy chủ bị can thiệp) |
| Có `EvidenceAttached`, không có tệp hoặc tệp `deleted` | "Mã đã neo trên chuỗi; tệp không còn trên máy chủ DFund" |
| Tệp `verified` nhưng chưa có `EvidenceAttached` | Chỉ người tải lên thấy, kèm nút "Neo lên chuỗi" |

Chỉ hiển thị "Khớp" theo đúng INV-50: so sánh thực hiện **trong trình duyệt**, trên đúng byte vừa tải về.

## 3. Giới hạn

| Mục | Giá trị |
|---|---|
| Kích thước mỗi tệp | 1 byte – 10 MB (10.485.760 byte) |
| Kiểu tệp | `application/pdf`, `image/png`, `image/jpeg`, `image/webp`. Ảnh HEIC từ iPhone được giao diện chuyển sang JPEG trước khi băm |
| Tổng mỗi quỹ | 500 MB (chỉ tính tệp `verified`) |
| Nhãn on-chain | 1–80 byte, do người dùng nhập, công khai ("Hóa đơn khách sạn") |
| Tên tệp gốc | 1–255 ký tự, chỉ lưu off-chain |
| Tải lên mỗi người | 30 tệp mỗi giờ |

Kiểu tệp được kiểm tra hai lần: theo khai báo, và theo "magic bytes" khi `complete` (PDF bắt đầu bằng `%PDF-`, PNG bằng `89 50 4E 47`…). Lệch ⇒ `EVIDENCE_TYPE_NOT_ALLOWED`.

## 4. Giao thức tải lên

```mermaid
sequenceDiagram
    autonumber
    participant W as Web app
    participant A as api
    participant S as Kho tệp
    participant C as CommunityFund
    W->>W: đọc tệp, tính SHA-256, kích thước, kiểu
    W->>A: POST /funds/{f}/evidence/uploads {sha256, sizeBytes, mimeType, originalName}
    A->>A: kiểm tra thành viên, kiểu, kích thước, hạn mức; nếu digest đã verified ⇒ alreadyExists
    A-->>W: {uploadId, uploadUrl (PUT ký sẵn, 15 phút, Content-Length và Content-Type cố định)}
    W->>S: PUT byte tệp
    W->>A: POST …/uploads/{uploadId}/complete
    A->>S: đọc đối tượng, tính SHA-256, kiểm tra magic bytes và kích thước
    A-->>W: verified (hoặc 422 EVIDENCE_HASH_MISMATCH và xóa đối tượng)
    W->>C: attachEvidence(proposalId, digest, label)  [người dùng ký]
```

- Khóa đối tượng: `evidence/{chainId}/{fundAddress}/{sha256}`. Không dùng tên tệp gốc trong khóa.
- Máy chủ **không** tin `sha256` client khai báo cho tới khi tự tính lại ở bước `complete`.
- Bước `attachEvidence` là giao dịch on-chain do người dùng ký. Backend không làm hộ.

## 5. Tải xuống và hiển thị

- `GET /funds/{f}/evidence/{sha256}` trả URL GET ký sẵn, hết hạn sau 5 phút, với `Content-Disposition: attachment` và `Content-Type` đã xác minh.
- Trình duyệt tải byte về bộ nhớ, tính SHA-256, so với mọi digest `EvidenceAttached` của đề xuất **đọc từ chuỗi** (không phải từ API), rồi mới hiển thị.
- Ảnh được hiển thị từ `Blob` trong bộ nhớ (`URL.createObjectURL`) sau khi kiểm tra khớp. PDF được mở bằng trình xem PDF của trình duyệt trong tab mới từ `Blob`, không nhúng HTML. Không bao giờ hiển thị nội dung tệp như HTML hay SVG.
- Kho tệp đặt `Content-Security-Policy: default-src 'none'` và `X-Content-Type-Options: nosniff` cho mọi đối tượng.

## 6. Quyền

| Thao tác | Ai |
|---|---|
| Xin URL tải lên, hoàn tất tải lên | Thành viên đang active (theo mô hình đọc) |
| Tải xuống | Thành viên đang active |
| Xóa tệp | Người đã tải lên (mã băm trên chuỗi vẫn còn) |
| Neo lên chuỗi | Thành viên (contract kiểm tra) |
| Xem mã băm và nhãn | Bất kỳ ai (dữ liệu chuỗi công khai) |

Thành viên đã rời quỹ mất quyền tải xuống ngay khi indexer ghi nhận việc rời quỹ.

## 7. Ảnh đại diện và ảnh bìa

- Khóa `avatars/{userId}/{random}.{ext}` và `covers/{draftId}/{random}.{ext}`, tối đa 2 MB, PNG/JPEG/WebP.
- Phục vụ qua URL công khai (không chứa dữ liệu nhạy cảm), có thể thay đổi kích thước ở CDN.
- Không neo trên chuỗi.

## 8. Lưu giữ và yêu cầu xóa

- Tệp chứng từ được giữ cho tới khi người tải lên xóa, hoặc theo yêu cầu hợp pháp. Khi tài khoản bị xóa, tệp người đó tải lên **không** tự động bị xóa (chúng thuộc hồ sơ chi tiêu của quỹ). Người dùng có thể xóa từng tệp trước khi xóa tài khoản.
- Không thể xóa mã băm và nhãn trên chuỗi. Giao diện cảnh báo trước khi neo: "Nhãn này công khai vĩnh viễn. Đừng ghi tên người, số điện thoại hay thông tin cá nhân."
