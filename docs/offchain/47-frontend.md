# 47 — Frontend

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-001](../adr/ADR-001-architecture.md), [ADR-002](../adr/ADR-002-onchain-offchain-boundary.md) (quyết định 7), [ADR-010](../adr/ADR-010-wallet-auth-gas.md) |
| Liên quan | [40](40-auth-wallet-gas.md) §7, [44 API](44-api.md), [80 Trải nghiệm](../ux/80-user-experience.md), [33](../onchain/33-events-and-errors.md) §2 |

Web app là SPA (React + Vite) chạy hoàn toàn trong trình duyệt. Nó là nơi duy nhất **xây** giao dịch và **xin chữ ký**, nên nó chịu trách nhiệm cho câu hỏi: người dùng có thực sự biết mình đang ký gì không?

## 1. Nguyên tắc

| # | Nguyên tắc |
|---|---|
| W-01 | Mọi giá trị trên màn hình xin chữ ký đọc trực tiếp từ chuỗi (INV-28). Dữ liệu từ backend chỉ được dùng cho tên hiển thị và phải ghi rõ là tên do DFund cung cấp |
| W-02 | Mọi giao dịch được mô phỏng (`eth_call`/`simulateContract`) trước khi xin chữ ký. Mô phỏng thất bại ⇒ không xin chữ ký, hiển thị lý do ([33](../onchain/33-events-and-errors.md) §2) |
| W-03 | Bật/tắt nút hành động về tiền dựa trên trạng thái đọc từ chuỗi, không dựa trên dữ liệu backend |
| W-04 | Không bao giờ báo "thành công" chỉ vì API nhận yêu cầu hay ví trả hash. Thành công = biên nhận `status = 1` trên chuỗi |
| W-05 | Mô tả đề xuất lấy từ API chỉ được hiển thị là "đã xác minh" khi `keccak256(utf8(description)) = descriptionHash` đọc từ chuỗi. Không khớp ⇒ hiển thị cảnh báo và không dùng mô tả đó trong hộp xác nhận |
| W-06 | Không dùng số thực cho tiền (INV-27); chỉ dùng `parseAmount`/`formatAmount` của `packages/shared/money` |
| W-07 | Trang `/audit` không gọi backend DFund (§8) |

## 2. Tuyến đường

| Đường dẫn | Màn hình | Đăng nhập |
|---|---|---|
| `/` | Trang giới thiệu (chưa đăng nhập) hoặc bảng điều khiển | — |
| `/onboarding` | Đặt tên, liên kết ví | ✓ |
| `/funds/new` | Tạo bản nháp (trình hướng dẫn) | ✓ |
| `/drafts/:draftId` | Bản nháp: người tham gia, lời mời, triển khai | ✓ |
| `/invite/:token` | Xem và nhận lời mời | xem: không; nhận: ✓ |
| `/f/:address` | Tổng quan quỹ | ✓ |
| `/f/:address/proposals`, `/f/:address/p/:id`, `/f/:address/propose` | Đề xuất | ✓ |
| `/f/:address/members`, `/activity`, `/report`, `/verify`, `/settings` | Các tab của quỹ | ✓ |
| `/audit/:chainId/:address` | Kiểm chứng độc lập | **không** |
| `/me`, `/me/notifications`, `/me/settings` | Tài khoản | ✓ |
| `/help`, `/exit-guide`, `/terms`, `/privacy` | Trợ giúp, "Nếu DFund ngừng hoạt động", điều khoản | không |

Mã màn hình (`MH-xx`) và nội dung từng màn hình ở [80](../ux/80-user-experience.md) §4.

## 3. Lớp dữ liệu

| Nguồn | Công cụ | Khóa truy vấn | `staleTime` | Làm mới |
|---|---|---|---|---|
| API backend | TanStack Query + `fetch` có Bearer token | `['api', <tài nguyên>, …]` | 10 giây | khi focus lại tab; sau khi indexer đồng bộ một giao dịch |
| Đọc chuỗi | TanStack Query + viem `multicall` | `['chain', chainId, address, <hàm>, …]` | 5 giây | sau khi có biên nhận; mỗi 15 giây trên trang đề xuất đang mở |
| Cấu hình | `GET /config` + manifest đóng gói trong bản build | `['config']` | 1 giờ | — |

- Đọc chuỗi luôn dùng **Multicall3** (có sẵn trên Base và Base Sepolia; script local triển khai Multicall3 lên Anvil).
- RPC phía trình duyệt dùng khóa riêng, giới hạn theo origin (K-05). Có RPC dự phòng.
- Component không gọi `fetch` hay RPC trực tiếp. Chỉ hook trong `src/features/*/hooks` và `src/chain` được làm việc này.

## 4. Đăng nhập và bộ ký

- Privy SDK cung cấp đăng nhập và `PrivySigner` (theo interface `DfundSigner` ở [40](40-auth-wallet-gas.md) §7).
- Sau khi đăng nhập: gọi `GET /me`. Chưa có tên hoặc chưa liên kết ví ⇒ chuyển tới `/onboarding`.
- Địa chỉ ví từ Privy PHẢI bằng `walletAddress` của `GET /me`; khác ⇒ dừng mọi thao tác và hiển thị lỗi "Ví đang dùng khác ví đã liên kết".
- Đổi tài khoản, đổi ví hay đổi mạng giữa chừng một luồng ký ⇒ hủy luồng, quay về trạng thái `idle`, yêu cầu kiểm tra lại.
- `DevSigner` chỉ tồn tại trong bản build có `VITE_ENABLE_DEV_SIGNER=true` và chỉ ký trên chain 31337 (INV-32).

## 5. Hợp đồng "xác nhận trước khi ký" (INV-28)

Cột "Đọc từ chuỗi" là các lời gọi PHẢI thực hiện ngay trước khi mở hộp xác nhận (không dùng giá trị cũ hơn 15 giây). Cột "Chặn nếu" liệt kê điều kiện làm nút ký bị vô hiệu kèm lý do.

| Thao tác | Đọc từ chuỗi | Hộp xác nhận hiển thị | Chặn nếu |
|---|---|---|---|
| Tạo quỹ | `factory.isSupportedAsset(asset)`, `factory.minTimelock()`, `factory.minVotingPeriod()`, `factory.minExecutionWindow()`; tự tính lại `paramsHash` | Tên quỹ; tài sản (ký hiệu + địa chỉ); **mọi thành viên: tên + địa chỉ đầy đủ**; ngưỡng "M trên N"; chính sách bằng lời; câu "Đa số thành viên luôn có thể chi tiền của quỹ"; "Tên quỹ công khai vĩnh viễn" | `paramsHash` khác API; factory không khớp manifest; tài sản không được hỗ trợ |
| Góp tiền | `fund.asset()`, `fund.isMember(me)`, `fund.closed()`, `asset.balanceOf(me)`, `asset.balanceOf(fund)`, `fund.maxBalance()`, `fund.previewContribute(amount)`, `fund.name()` | Tên quỹ (từ chuỗi), số tiền, số dư ví sau khi góp, đơn vị sở hữu sẽ nhận, cấp quyền **đúng** số tiền | Không phải thành viên; quỹ đã đóng; ví không đủ tiền; vượt trần |
| Ủng hộ | như góp, trừ `isMember`, `previewContribute` | Như trên, kèm "Tiền ủng hộ vào phần chung, không tạo phần sở hữu cho bạn" | Quỹ đã đóng; ví không đủ; vượt trần |
| Tạo đề xuất chi | `fund.isMember(me)`, `fund.closed()`, `memberCount()`, `threshold()`, `policy()`, `asset.balanceOf(fund)`, `votingPeriod()`; `eth_getCode(recipient)` cho từng người nhận | Từng người nhận: **địa chỉ đầy đủ**, tên nếu là thành viên, nhãn "Thành viên"/"Chính bạn"/"Contract"; từng số tiền và tổng; số phiếu cần (tính bằng [30](../onchain/30-contract-spec.md) §5.4.2 với giá trị vừa đọc); thời hạn; "Mô tả công khai vĩnh viễn" | Không phải thành viên; quỹ đã đóng |
| Tạo đề xuất khác | như trên theo loại; với `ReplaceMember`/`RemoveMember`: `isMember(account)` | Tóm tắt thay đổi bằng lời ("Thay ví của Chi từ 0x… sang 0x…"; "Ngưỡng từ 3 thành 4 trên 5"); số phiếu cần; thời gian chờ áp dụng | Như trên |
| Bỏ phiếu | `getProposal(id)`, `getTransfers(id)`, `state(id)`, `voteOf(id, me)`, `isMember(me)` | Loại, người nhận và số tiền **từ chuỗi**; mô tả (chỉ khi W-05 khớp); số phiếu hiện tại / cần; "Phiếu không thể đổi" | `state ≠ Active`; đã bỏ phiếu; không phải thành viên |
| Phủ quyết | `getProposal(id)`, `state(id)`, `hasVetoed(id, me)`, `policy()`, `requiredVetoes()` | Nội dung đề xuất; số phủ quyết hiện tại / cần; hạn chót phủ quyết (`executableAt`) | `state ≠ Timelocked` (trừ chủ ví với `ReplaceMember`) |
| Hủy | `getProposal(id)`, `state(id)` | Nội dung; "Không thể hoàn tác" | Không phải người đề xuất; đề xuất đã kết thúc |
| Thực thi | `getProposal(id)`, `getTransfers(id)`, `state(id)`, `asset.balanceOf(fund)` | Người nhận, số tiền, hạn thực thi; "Ai bấm cũng được; nội dung đã cố định" | `state ≠ Executable`; số dư < tổng (hiển thị số còn thiếu) |
| Rời quỹ | `previewExit(me)`, `memberCount()`, `closed()`; trạng thái các đề xuất chưa kết thúc (danh sách id từ API, trạng thái đọc từ chuỗi) | Số tiền sẽ nhận; "Phần chung (ủng hộ) không đi theo bạn"; **"N đề xuất đang mở sẽ bị thay thế"**; ngưỡng mới sau khi rời | `memberCount < 2`; quỹ đã đóng |
| Nhận phần giải thể | `previewClaim(me)`, `closed()` | Số tiền sẽ nhận | Quỹ chưa đóng |
| Neo chứng từ | `getProposal(id)`; digest tính tại chỗ | Nhãn (công khai), digest rút gọn, tên tệp (chỉ off-chain) | Tệp chưa `verified` trên máy chủ |
| Liên kết ví | — | Thông điệp SIWE nguyên văn kèm giải thích tiếng Việt | Domain trong thông điệp khác domain hiện tại |

## 6. Vòng đời giao dịch

Mọi thao tác ký dùng chung hook `useTransaction`:

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> preparing: người dùng bấm
    preparing --> confirming: đã đọc chuỗi (§5)
    preparing --> blocked: điều kiện "Chặn nếu"
    confirming --> simulating: người dùng xác nhận
    confirming --> idle: hủy
    simulating --> awaitingSignature: mô phỏng thành công
    simulating --> failed: mô phỏng revert (thông điệp 33)
    awaitingSignature --> submitted: ví trả hash
    awaitingSignature --> idle: người dùng từ chối ký
    submitted --> mined: biên nhận status = 1
    submitted --> failed: biên nhận status = 0
    submitted --> pendingLong: quá 120 giây chưa có biên nhận
    pendingLong --> mined
    mined --> indexed: API sync ≥ block của giao dịch
    mined --> indexingDelayed: quá 60 giây
    indexed --> done
    indexingDelayed --> done: đồng bộ xong
    blocked --> idle
    failed --> idle
    done --> idle
```

- Hash của giao dịch đang chờ được lưu trong `sessionStorage`; tải lại trang thì tiếp tục theo dõi, không gửi lại.
- Trạng thái `mined` đã đủ để báo "Đã ghi trên chuỗi" kèm liên kết explorer; `indexed` chỉ là để danh sách cập nhật.
- Giao diện 4 bước cho người dùng: **Kiểm tra → Ký → Chờ xác nhận → Hoàn tất** ([80](../ux/80-user-experience.md) §5).

## 7. Ánh xạ lỗi

| Nguồn lỗi | Cách xử lý |
|---|---|
| Custom error của contract (khi mô phỏng hoặc revert) | Giải mã bằng ABI lỗi đã gộp ([33](../onchain/33-events-and-errors.md) §2) → thông điệp tiếng Việt |
| Người dùng từ chối ký | "Bạn đã từ chối ký. Không có gì được gửi lên chuỗi." |
| Mạng/RPC | "Không kết nối được mạng blockchain. Kiểm tra mạng và thử lại." Tự thử RPC dự phòng |
| API lỗi | Hiển thị `error.message` của phong bì ([44](44-api.md) §2) |
| Lỗi không xác định | Thông điệp chung kèm `requestId` hoặc tx hash; gửi Sentry (không gửi dữ liệu cá nhân) |

Không bao giờ hiển thị chuỗi lỗi thô của viem, stack trace hay dữ liệu hex cho người dùng.

## 8. Trang `/audit` (kiểm chứng độc lập)

- Không gọi backend DFund. Chỉ dùng manifest đóng gói sẵn trong bản build và RPC (người dùng có thể nhập RPC của riêng mình).
- Kiểm tra quỹ chính danh (`factory.isFund`), đọc toàn bộ sự kiện của quỹ từ block tạo, dựng lại lịch sử bằng thư viện `packages/shared/audit` (dùng chung với lệnh `pnpm verify:fund`), rồi đối chiếu với hàm đọc của contract.
- Danh sách kiểm tra tối thiểu: mọi hành động đến từ thành viên tại thời điểm đó; mỗi người một phiếu; mọi khoản chi đủ `required` phiếu, qua đủ thời gian chờ, trong hạn thực thi, không bị phủ quyết; không thực thi hai lần; sổ đối soát (INV-20, 21) khớp; tổng đơn vị sở hữu khớp (INV-40); mô tả khớp `descriptionHash`; ngưỡng luôn là đa số. Mỗi kiểm tra hiển thị ✓/✖ kèm giải thích.

## 9. Nhập số tiền

- Chấp nhận dạng `1234,56` và `1234.56`; dấu phân cách hàng nghìn bị bỏ qua khi dán. Từ chối số chữ số thập phân vượt `decimals` của tài sản (không làm tròn).
- Nút "Tối đa" đặt đúng số dư theo đơn vị gốc.
- Hiển thị theo định dạng tiếng Việt (`2.000,50 USDC`); hiển thị đầy đủ chữ số thập phân khi người dùng di chuột hoặc chạm giữ.

## 10. Bảo mật

| Mục | Quy định |
|---|---|
| CSP | `default-src 'self'`; `script-src 'self'` (+ domain Privy theo tài liệu của Privy); `connect-src` chỉ API, RPC, Privy, Sentry; `frame-src` chỉ Privy; `img-src 'self' blob: data:` + domain ảnh công khai; không `unsafe-inline` cho script |
| Nội dung người dùng | Hiển thị dạng văn bản; không `dangerouslySetInnerHTML`; liên kết trong mô tả không tự thành thẻ `<a>` |
| Bản build | Bất biến theo phiên bản; công bố mã băm của `index.html` và các bundle cho mỗi lần phát hành để người dùng kiểm chứng (K-09) |
| Phụ thuộc | Khóa phiên bản; kiểm tra lỗ hổng trong CI |

## 11. Hiệu năng

| Chỉ số | Ngân sách |
|---|---|
| JS ban đầu (gzip, không gồm SDK Privy tải chậm) | ≤ 250 KB |
| LCP trên điện thoại tầm trung, mạng 4G | ≤ 2,5 giây |
| Thời gian mở hộp xác nhận (đọc chuỗi) | ≤ 1,5 giây ở p95 |
