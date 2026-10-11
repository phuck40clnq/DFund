# 32 — Kế toán phần sở hữu

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED, chờ review |
| Quyết định | [ADR-011](../adr/ADR-011-governance-and-accounting.md) (G-27) |
| Liên quan | [30 Đặc tả contract](30-contract-spec.md), [34 Bất biến](34-invariants.md), [12 Quy tắc nghiệp vụ](../product/12-business-rules.md) §3 |

Tài liệu này định nghĩa **chính xác** cách quỹ ghi nhận ai sở hữu bao nhiêu, và mỗi người nhận bao nhiêu khi rời quỹ, bị loại hoặc khi quỹ giải thể. Đây là phần dễ sai nhất về tiền trong DFund, nên mọi công thức đều có thứ tự làm tròn, điều kiện biên và chứng minh tính chất.

## 1. Vấn đề cần giải quyết

Prototype trả cho người rời quỹ `B × contributions[m] / totalContributions`, tức chia số dư **hiện tại** theo **tổng đã góp từ trước tới nay**. Công thức đó cho phép một thành viên lấy tiền của người khác:

| Bước | Số dư | Đã góp (A / B / C) | Ghi chú |
|---|---|---|---|
| A, B, C mỗi người góp 100 | 300 | 100 / 100 / 100 | |
| Quỹ chi 270 | 30 | 100 / 100 / 100 | Mỗi người thực sự sở hữu 10 |
| A góp thêm 300 | 330 | 400 / 100 / 100 | A sở hữu 310, B và C mỗi người 10 |
| B rời quỹ (prototype) | 275 | | Prototype trả cho B `330 × 100/600 = 55`. **B lấy 45 từ tiền mới của A** |

Thiết kế PHẢI bảo đảm: **không một thao tác đơn phương nào (góp, rời, ủng hộ, gửi thẳng) làm giảm giá trị phần của thành viên khác**, và **mỗi khoản chi được chia đều theo tỷ lệ sở hữu tại thời điểm chi**.

## 2. Mô hình: hai ngăn tiền và đơn vị sở hữu

Số dư quỹ `B` được chia làm hai ngăn:

```
B = MC + CP
     │    └── Phần chung: tiền ủng hộ, tiền gửi thẳng, phần làm tròn.
     │        Chỉ ra khỏi quỹ qua đề xuất được duyệt, hoặc chia khi giải thể.
     └── Vốn thành viên: thuộc về các thành viên theo đơn vị sở hữu.
         Thành viên rút phần của mình từ ngăn này khi rời quỹ hoặc bị loại.
```

- `MC` được contract **ghi sổ** (biến `memberCapital`), không suy ra từ số dư.
- `CP` **không** được ghi sổ; luôn tính bằng `B − MC`. Vì vậy tiền gửi thẳng tự động thuộc phần chung.
- Mỗi thành viên giữ `k` đơn vị sở hữu; `S = Σ k` trên mọi thành viên hiện tại.
- Giá trị phần vốn của một thành viên: `k × MC / S` (khi `S > 0`).

**Vì sao cần hai ngăn.** Nếu tiền ủng hộ nằm chung với vốn thành viên, một thành viên có thể rời quỹ và mang theo một phần tiền ủng hộ mà không cần ai đồng ý. Khi quỹ chưa có đơn vị sở hữu nào, người góp đầu tiên thậm chí có thể góp 1 đơn vị rồi rời quỹ để lấy toàn bộ tiền ủng hộ. Tách phần chung chặn cả hai đường đó. Nó cũng loại bỏ tấn công lạm phát giá (inflation attack) kiểu ERC-4626, vì tiền gửi thẳng không làm thay đổi giá đơn vị sở hữu.

## 3. Hằng số

| Hằng số | Giá trị | Ý nghĩa |
|---|---|---|
| `INITIAL_SHARES_PER_UNIT` | `1_000_000` (10⁶) | Số đơn vị sở hữu phát hành cho mỗi đơn vị gốc của tài sản khi quỹ bắt đầu, hoặc bắt đầu lại sau khi đặt lại |
| `MAX_SHARES_PER_UNIT` | `1_000_000_000_000` (10¹²) | Nếu `S > MC × MAX_SHARES_PER_UNIT`, giá đơn vị sở hữu đã giảm hơn 10⁶ lần so với lúc phát hành; phần sở hữu cũ coi như hết giá trị và được đặt lại ở lần góp kế tiếp |

## 4. Phép toán

Ký hiệu trước thao tác: `B`, `MC`, `S`, `k` (của thành viên liên quan). Mọi phép chia dùng `mulDiv` (làm tròn xuống) trừ khi ghi rõ.

### 4.1 Góp tiền: `contribute(x)` với `x > 0`

```
1. Nếu S > 0 và (MC = 0 hoặc S > MC × MAX_SHARES_PER_UNIT):        // đặt lại
       với mỗi thành viên m: shares[m] ← 0
       S ← 0
       MC ← 0                         // phần vốn còn sót (≤ S / 10¹²) chuyển sang phần chung
       phát sự kiện SharesReset()
2. Nếu S = 0:
       s ← x × INITIAL_SHARES_PER_UNIT
   Ngược lại:
       s ← mulDiv(x, S, MC)           // làm tròn xuống: người góp không bao giờ nhận dư
3. Yêu cầu s > 0, nếu không revert ZeroShares()
4. shares[sender] += s;  S += s;  MC += x
5. Chuyển x token từ người góp vào quỹ (safeTransferFrom)
```

- Bước 1 là **đặt lại**. Nó chỉ xảy ra khi vốn thành viên đã bị chi gần hết, nên phần sở hữu cũ gần như không còn giá trị. Phần vốn còn sót chuyển vào phần chung, thay vì rơi vào tay người góp kế tiếp. Vòng lặp chạy qua tối đa `MAX_MEMBERS = 20` thành viên.
- Kiểm tra trần số dư (`B + x ≤ maxBalance`) thuộc về hàm `contribute`, xem [30](30-contract-spec.md) §5.2.

### 4.2 Rút phần khi rời quỹ hoặc bị loại: `exit(m)`

```
p ← (k = S) ? MC : mulDiv(k, MC, S)       // người giữ cuối cùng nhận hết vốn thành viên
shares[m] ← 0;  S −= k;  MC −= p
nếu p > 0: chuyển p token cho m
```

- Khi `S = 0` (thành viên không có đơn vị sở hữu nào và cũng không ai khác có), `k = 0 = S`. Lúc đó `p = MC = 0` theo bất biến INV-42 (`S = 0 ⇒ MC = 0`). Công thức vẫn an toàn.
- Phần chung **không** thay đổi khi rời quỹ.

### 4.3 Chi tiền: thực thi `Spend` với tổng `y`, yêu cầu `y ≤ B`

```
mp ← (B = 0) ? 0 : ⌈y × MC / B⌉           // phần do vốn thành viên gánh, làm tròn LÊN
mp ← min(mp, MC)
MC −= mp
chuyển y token cho các người nhận
```

- Khoản chi được trừ vào hai ngăn **theo đúng tỷ lệ** của chúng trong số dư. Vì vậy mọi thành viên và phần chung cùng chịu chi phí theo tỷ lệ.
- Làm tròn lên ở `mp` bảo đảm `MC` sau khi chi không vượt `B` sau khi chi (INV-41). Chứng minh ở §6.

### 4.4 Ủng hộ và gửi thẳng

- `donate(x)`: chuyển `x` vào quỹ; **không** đổi `MC`, `S` hay đơn vị sở hữu của ai. Tiền vào phần chung.
- Gửi thẳng bằng `transfer`: contract không biết; `B` tăng, `CP = B − MC` tăng tương ứng.

### 4.5 Thay ví: `ReplaceMember(old, new)`

```
shares[new] ← shares[old];  shares[old] ← 0
contributedBy[new] ← contributedBy[old];  contributedBy[old] ← 0
```

`S` và `MC` không đổi. Không token nào được chuyển.

### 4.6 Rút phần sau giải thể: `claim()` khi `closed = true`

Sau giải thể, phần chung cũng được chia. Với thành viên `m` có `k` đơn vị sở hữu, số thành viên còn lại `N`:

```
nếu S > 0:
    mp ← (k = S) ? MC : mulDiv(k, MC, S)
    cp ← (k = S) ? (B − MC) : mulDiv(k, B − MC, S)
ngược lại (không ai còn đơn vị sở hữu):
    mp ← 0
    cp ← (N = 1) ? B : ⌊B / N⌋                // chia đều phần chung cho người còn lại
p ← mp + cp
shares[m] ← 0;  S −= k;  MC −= mp
loại m khỏi tập thành viên;  N −= 1
nếu p > 0: chuyển p token cho m
```

- Người có đơn vị sở hữu cuối cùng nhận toàn bộ vốn thành viên và toàn bộ phần chung còn lại. Nhờ vậy quỹ không giữ lại phần dư do làm tròn.
- Nếu không còn ai có đơn vị sở hữu (ví dụ quỹ chỉ có tiền ủng hộ), phần chung chia đều cho những người còn lại; người rút cuối cùng nhận hết.
- Thành viên không có đơn vị sở hữu trong khi người khác có (`k = 0 < S`) nhận `p = 0`.

## 5. Hàm xem trước (view)

| Hàm | Trả về |
|---|---|
| `previewContribute(x)` | Số đơn vị sở hữu `s` mà `contribute(x)` sẽ phát hành ngay lúc này, gồm cả trường hợp đặt lại |
| `previewExit(m)` | `p` theo §4.2 |
| `previewClaim(m)` | `p` theo §4.6 nếu quỹ đã giải thể, ngược lại trả `0` |
| `memberCapital()` | `MC` |
| `commonPool()` | `B − MC` |

Giao diện PHẢI hiển thị "Phần của bạn nếu rời quỹ" bằng `previewExit` đọc từ chuỗi, không tự tính lại ở client.

## 6. Tính chất và chứng minh

Ký hiệu giá trị một đơn vị sở hữu `P = MC / S` (khi `S > 0`).

**T1. Góp tiền không làm giảm giá trị phần của người khác.**
Người khác có `k` đơn vị; giá trị trước `k·MC/S`, sau `k·(MC+x)/(S+s)`. Vì `s ≤ x·S/MC`, ta có `S + s ≤ S·(MC+x)/MC`, nên `k·(MC+x)/(S+s) ≥ k·MC/S`. Làm tròn xuống ở `s` chỉ có lợi cho người đã có phần. (Trường hợp đặt lại: phần cũ trước đó ≤ `S/10¹²` đơn vị gốc, được chuyển sang phần chung, không sang người góp.)

**T2. Rời quỹ không làm giảm giá trị phần của người ở lại.**
Sau khi `m` rút `p ≤ k·MC/S`: giá trị mỗi đơn vị còn lại `(MC − p)/(S − k)`. Điều kiện `(MC − p)/(S − k) ≥ MC/S` tương đương `p·S ≤ k·MC`, đúng theo cách tính `p`.

**T3. Khoản chi chia đều theo tỷ lệ.**
Sau khi chi `y` từ số dư `B`, vốn thành viên giảm `mp ≈ y·MC/B`, tức mỗi thành viên mất tỷ lệ `y/B` giá trị phần của mình, đúng bằng tỷ lệ phần chung mất đi. Làm tròn lên ở `mp` dồn tối đa 1 đơn vị gốc chênh lệch về phía thành viên; phần chung không bao giờ gánh thay thành viên.

**T4. `MC ≤ B` luôn đúng (INV-41).**
- Góp: `MC` và `B` cùng tăng `x`.
- Rút: `MC` giảm `p`, `B` giảm `p`.
- Chi: cần `MC − mp ≤ B − y`. Vì `mp ≥ y·MC/B`, ta có `MC − mp ≤ MC·(B − y)/B ≤ B − y` (do `MC ≤ B`).
- Ủng hộ và gửi thẳng: chỉ `B` tăng.
- Giải thể: `MC` giảm `mp`, `B` giảm `mp + cp ≥ mp`, và `cp ≤ B − MC` (phần của `m` trong phần chung).

**T5. Không có tấn công lạm phát giá.**
Giá đơn vị sở hữu chỉ phụ thuộc `MC` và `S`, và hai đại lượng này chỉ thay đổi qua góp, rút và chi đã được duyệt. Tiền gửi thẳng không đổi giá. Vì vậy kẻ tấn công không thể đẩy giá lên để người góp sau nhận 0 đơn vị.

**T6. Không tràn số.**
Sau bước đặt lại, `S ≤ MC × MAX_SHARES_PER_UNIT` (trước lần góp) và mỗi lần góp giữ nguyên giá. Nên `S ≤ (maxBalance hoặc tổng cung tài sản) × 10¹²`. Với USDC (tổng cung cỡ `10¹⁷` đơn vị gốc), `S` cỡ `10²⁹`, rất xa giới hạn `2²⁵⁶ ≈ 1,16 × 10⁷⁷`. Các tích trung gian dùng `mulDiv` 512-bit.

**T7. Mọi phần làm tròn có lợi cho quỹ.** Phát hành làm tròn xuống, rút làm tròn xuống, phần do thành viên gánh khi chi làm tròn lên. Phần dư nằm lại trong quỹ, và người rút cuối cùng nhận hết khi giải thể.

## 7. Ví dụ đối chiếu (dùng làm test vector)

Để kiểm tra tay dễ dàng, các ví dụ giả sử tài sản có **0 chữ số thập phân** (1 token = 1 đơn vị gốc), nên mỗi token góp vào lúc bắt đầu phát hành `10⁶` đơn vị sở hữu. Test vector thật PHẢI chạy cả với tài sản 6 chữ số thập phân (nhân số tiền với `10⁶`).

### 7.1 Sửa lỗi của prototype

| Bước | B | MC | CP | k(A) | k(B) | k(C) | S |
|---|---|---|---|---|---|---|---|
| A, B, C mỗi người góp 100 | 300 | 300 | 0 | 100·10⁶ | 100·10⁶ | 100·10⁶ | 300·10⁶ |
| Chi 270: `mp = ⌈270·300/300⌉ = 270` | 30 | 30 | 0 | 100·10⁶ | 100·10⁶ | 100·10⁶ | 300·10⁶ |
| A góp 300: `s = 300·300·10⁶/30 = 3000·10⁶` | 330 | 330 | 0 | 3100·10⁶ | 100·10⁶ | 100·10⁶ | 3300·10⁶ |
| B rời: `p = 100·10⁶·330/3300·10⁶ = 10` | 320 | 320 | 0 | 3100·10⁶ | 0 | 100·10⁶ | 3200·10⁶ |

B nhận đúng 10, phần của A vẫn là 310.

### 7.2 Ủng hộ không bị mang đi khi rời quỹ

| Bước | B | MC | CP | Ghi chú |
|---|---|---|---|---|
| A, B mỗi người góp 50 | 100 | 100 | 0 | |
| Người ngoài ủng hộ 900 | 1000 | 100 | 900 | |
| A rời: `p = 50` | 950 | 50 | 900 | A chỉ nhận phần vốn của mình |
| Quỹ duyệt chi 475: `mp = ⌈475·50/950⌉ = 25` | 475 | 25 | 450 | Thành viên và phần chung cùng gánh 50% |

### 7.3 Đặt lại khi quỹ chi cạn

| Bước | B | MC | k(A) | k(B) | S | Ghi chú |
|---|---|---|---|---|---|---|
| A góp 100 | 100 | 100 | 100·10⁶ | 0 | 100·10⁶ | |
| Quỹ chi toàn bộ 100: `mp = 100` | 0 | 0 | 100·10⁶ | 0 | 100·10⁶ | Đơn vị sở hữu của A còn nhưng vô giá trị |
| B góp 50 | 50 | 50 | 0 | 50·10⁶ | 50·10⁶ | `MC = 0` nên đặt lại (`SharesReset`), rồi phát hành `50 × 10⁶` |
| A rời quỹ: `k = 0`, `S > 0` nên `p = 0` | 50 | 50 | — | 50·10⁶ | 50·10⁶ | A không lấy được gì từ tiền mới của B |

### 7.4 Giải thể khi chỉ có tiền ủng hộ

Quỹ 3 thành viên, chưa ai góp (`S = 0`, `MC = 0`), số dư 100 từ ủng hộ. Quỹ giải thể. Người rút thứ nhất nhận `⌊100/3⌋ = 33`, người thứ hai `⌊67/2⌋ = 33`, người cuối (`N = 1`) nhận toàn bộ `34`.

### 7.5 Giải thể có cả vốn thành viên và phần chung

A giữ 300·10⁶, B giữ 100·10⁶ đơn vị sở hữu; `MC = 40`, `B = 100` (nên `CP = 60`). A rút trước: `mp = ⌊300·10⁶·40/400·10⁶⌋ = 30`, `cp = ⌊300·10⁶·60/400·10⁶⌋ = 45`, nhận 75. Còn lại `B = 25`, `MC = 10`, `S = 100·10⁶ = k(B)`, nên B là người giữ cuối và nhận toàn bộ 25.

## 8. Những gì KHÔNG nằm trong mô hình (có chủ đích)

- **Phiếu bầu không theo đơn vị sở hữu.** Một thành viên một phiếu (G-08). Đơn vị sở hữu chỉ quyết định tiền khi rời quỹ và giải thể.
- **Không có lãi, không đầu tư.** Quỹ không đem tiền đi đâu (ngoài phạm vi: DeFi).
- **Token có phí chuyển hoặc tự thay đổi số dư (rebasing)** phá vỡ giả định `B` chỉ đổi qua các thao tác trên. Factory không cho phép những tài sản này (ADR-008).
