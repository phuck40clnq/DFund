# 43 — Indexer

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | PROPOSED. Lựa chọn "tự viết" hay framework là Q-05 (SP-02) |
| Quyết định | [ADR-007](../adr/ADR-007-read-model-and-indexing.md) |
| Liên quan | [33 Sự kiện](../onchain/33-events-and-errors.md), [42 Dữ liệu](42-data-model.md) §3, [31](../onchain/31-state-machines.md) §2.3 |

Indexer biến sự kiện trên chuỗi thành mô hình đọc (`chain_*`). Đặc tả này mô tả **hành vi** và **phép chiếu**, độc lập với cách cài đặt: nếu sau SP-02 nhóm chọn một framework (ví dụ Ponder), framework đó vẫn PHẢI cho ra đúng các bảng và đúng các bảo đảm dưới đây.

## 1. Bảo đảm

| # | Bảo đảm | Bất biến |
|---|---|---|
| X-01 | Chỉ nhận sự kiện từ factory trong manifest và từ quỹ do chính các factory đó công bố | INV-26 |
| X-02 | Mỗi log áp dụng đúng một lần; con trỏ tiến trong cùng giao dịch CSDL với phép chiếu | INV-25 |
| X-03 | Không bao giờ bỏ qua một sự kiện. Gặp sự kiện không giải mã được, không áp dụng được, hay dữ liệu không nhất quán: **dừng** và báo động | ADR-007 #8 |
| X-04 | Phép chiếu là một hàm thuần của `chain_events`: cùng chuỗi sự kiện cho cùng kết quả | INV-24 |
| X-05 | Phát hiện và sửa reorg nông (≤ `REWIND_DEPTH` block) tự động; reorg sâu hơn thì dừng | |
| X-06 | Chạy đúng một bản cho mỗi chuỗi | |

## 2. Cấu hình

| Tham số | `local` | `testnet` | Ghi chú |
|---|---|---|---|
| `CHAIN_ID` | 31337 | 84532 | |
| `RPC_URLS` | `http://127.0.0.1:8545` | chính (có khóa) + dự phòng | thử theo thứ tự |
| Factory | từ manifest | từ manifest | địa chỉ, phiên bản, block triển khai |
| `CONFIRMATIONS` | 0 | 5 (≈ 10 giây trên Base) | Q-06: cân nhắc dùng tag `safe` |
| `BATCH_BLOCKS` | 2000 | 2000 | tự giảm một nửa khi RPC báo khoảng quá lớn, tối thiểu 10 |
| `POLL_INTERVAL_MS` | 500 | 2000 | |
| `REWIND_DEPTH` | 64 | 64 | |
| `ADDRESSES_PER_GETLOGS` | 500 | 500 | chia nhỏ danh sách quỹ |

## 3. Chạy một bản

Khi khởi động, indexer lấy `pg_advisory_lock(hashtext('dfund-indexer:' || CHAIN_ID))` trên một kết nối riêng giữ suốt thời gian chạy. Bản thứ hai chờ khóa, không ghi gì.

## 4. Vòng lặp chính

```
khởi tạo:
    nếu chưa có indexer_cursor(chain_id):
        start ← min(deployBlock của các factory) − 1
        ghi cursor (last_block = start, last_block_hash = hash(start), status = running)

lặp mãi:
    cursor ← đọc indexer_cursor
    nếu cursor.status = halted: báo động, chờ, tiếp tục        // chỉ người vận hành mở lại (§8)
    head ← getBlockNumber() − CONFIRMATIONS
    nếu getBlock(cursor.last_block).hash ≠ cursor.last_block_hash:
        xử lý reorg (§6); tiếp tục
    nếu cursor.last_block ≥ head: ngủ POLL_INTERVAL; tiếp tục
    from ← cursor.last_block + 1
    to   ← min(head, from + BATCH_BLOCKS − 1)

    // pha 1: tìm quỹ mới
    fLogs ← getLogs(address ∈ factory, topic0 = FundCreated, [from, to])
    newFunds ← địa chỉ quỹ trong fLogs (đã giải mã)

    // pha 2: sự kiện của mọi quỹ đã biết, kể cả quỹ vừa tìm thấy
    funds ← chain_funds hiện có ∪ newFunds
    qLogs ← getLogs(address ∈ funds (chia lô), [from, to])          // mọi topic

    logs ← fLogs ∪ qLogs, loại trùng theo (txHash, logIndex), sắp theo (blockNumber, logIndex)
    với mỗi block có log, cùng block `to`: lấy header (hash, parentHash, timestamp)
    kiểm tra: mọi log cùng blockNumber có cùng blockHash, và bằng hash của header  // không thì làm lại lô

    BEGIN
        với mỗi log theo thứ tự:
            ev ← giải mã chặt theo ABI của loại contract và phiên bản phát ra log   // lỗi ⇒ HALT
            chèn chain_events … ON CONFLICT (chain_id, tx_hash, log_index) DO NOTHING
            nếu xung đột: so sánh với dòng đã có; khác nhau ⇒ HALT; giống ⇒ bỏ qua phép chiếu
            ngược lại: áp dụng phép chiếu §5 (mọi kiểm tra nhất quán thất bại ⇒ HALT)
        ghi chain_blocks cho các block đã lấy header; xóa chain_blocks có number < to − 256
        cập nhật cursor (last_block = to, last_block_hash = hash(to))
    COMMIT
```

- Constructor của quỹ không phát sự kiện, và quỹ không thể phát log trước khi `FundCreated` của chính nó được phát. Vì vậy sắp theo `(blockNumber, logIndex)` luôn đặt `FundCreated` trước mọi sự kiện của quỹ đó.
- "HALT" nghĩa là: `ROLLBACK`, ghi `status = halted` và `halted_reason` (kèm `tx_hash`, `log_index`, tên lỗi) trong một giao dịch riêng, phát cảnh báo mức cao, dừng xử lý.

## 5. Phép chiếu

Mọi sự kiện đều được chèn vào `chain_events` trước. Cột "Kiểm tra" là điều kiện nhất quán; sai thì HALT.

| Sự kiện | Cập nhật | Kiểm tra |
|---|---|---|
| `FundCreated` | Chèn `chain_funds` (cấu hình từ sự kiện, `epoch = 0`, `member_count = len(members)`, bộ đếm = 0, `closed = false`). Chèn `chain_fund_members` cho từng thành viên (`is_active`, `shares = 0`, `contributed = 0`) | Phát ra từ factory trong manifest; quỹ chưa tồn tại |
| `Contributed` | `member.shares += shares`; `member.contributed += amount`; `fund.total_shares += shares`; `fund.total_contributed += amount`; ghi `chain_ledger` (`contribution`, `shares_delta = +shares`) | `member.is_active` |
| `SharesReset` | Mọi thành viên của quỹ: `shares = 0`; `fund.total_shares = 0` | `fund.total_shares = previousTotalShares` |
| `Donated` | `fund.total_donated += amount`; ghi `chain_ledger` (`donation`) | |
| `Payout` | `fund.total_paid_out += amount`; ghi `chain_ledger` (`payout`, `proposal_id`) | Đề xuất là `Spend` và có cặp `(recipient, amount)` này |
| `MemberExited` | `member.is_active = false`; `member.shares -= sharesBurned`; ghi `exited_block`, `exit_reason` (`left`/`removed`/`claimed`), `exit_payout`; `fund.member_count -= 1`; `fund.total_shares -= sharesBurned`; `fund.total_exit_paid += payout`; ghi `chain_ledger` (`exit`, `shares_delta = −sharesBurned`) | `member.is_active`; `member.shares = sharesBurned` |
| `MemberAdded` | Thêm hoặc kích hoạt lại dòng thành viên (`is_active = true`, `shares = 0`, `joined_block`); `fund.member_count += 1` | Chưa active |
| `MemberReplaced` | Dòng mới: `is_active = true`, `shares` và `contributed` lấy từ dòng cũ. Dòng cũ: `is_active = false`, `shares = 0`, `contributed = 0`, `exit_reason = replaced` | Cũ active, mới chưa active |
| `ThresholdChanged` | `fund.threshold = newThreshold` | `fund.threshold = oldThreshold` |
| `PolicyChanged` | Bốn cột chính sách | |
| `EpochAdvanced` | `fund.epoch = epoch` | `epoch = fund.epoch + 1` |
| `FundClosed` | `fund.closed = true`; `closed_at_block` | `!fund.closed` |
| `ProposalCreated` | Chèn `chain_proposals` (giải mã `payload` theo `kind`, [30](../onchain/30-contract-spec.md) §5.4.3); với `Spend`: chèn `chain_proposal_transfers` và `total_amount = Σ amount` | `id = số đề xuất đã có của quỹ`; `epoch = fund.epoch`; `keccak256(description) = descriptionHash` |
| `VoteCast` | Chèn `chain_votes`; `proposal.approvals = approvals`, `proposal.rejections = rejections` (giá trị tuyệt đối trong sự kiện) | Tổng mới = tổng cũ + 1 |
| `ProposalApproved` | `approved_time = block_time`; `executable_at`; `execution_deadline` | `approvals = required` |
| `ProposalRejected` | `rejected = true` | |
| `VetoCast` | Chèn `chain_vetoes`; nếu `!ownerVeto`: `proposal.vetoes = vetoes` | |
| `ProposalVetoed` | `vetoed = true` | |
| `ProposalCancelled` | `cancelled = true` | |
| `ProposalExecuted` | `executed = true`; `executed_tx`, `executor`, `executed_time` | Chưa thực thi |
| `EvidenceAttached` | Chèn `chain_evidence` | Đề xuất tồn tại |

**Kiểm tra chéo định kỳ** (NÊN, mỗi 10 phút, ở worker): với một mẫu quỹ, so `memberCount()`, `threshold()`, `epoch()`, `totalShares()`, `totalContributed()` đọc từ chuỗi tại block đã index với mô hình đọc. Lệch thì cảnh báo (không tự sửa).

## 6. Reorg

```
ancestor ← không có
với n từ cursor.last_block lùi về cursor.last_block − REWIND_DEPTH:
    nếu chain_blocks(n) tồn tại và getBlock(n).hash = chain_blocks(n).hash:
        ancestor ← n; dừng
nếu không có ancestor: HALT("reorg sâu hơn REWIND_DEPTH")

BEGIN
    affected ← các quỹ có chain_events với block_number > ancestor
    xóa chain_events, chain_blocks có block_number > ancestor
    xóa chain_funds (và dữ liệu phụ thuộc) có created_block > ancestor
    với mỗi quỹ trong affected còn tồn tại:
        xóa toàn bộ dòng chiếu của quỹ (members, proposals, transfers, votes, vetoes, evidence, ledger)
        tính lại bằng cách áp dụng §5 cho chain_events của quỹ theo thứ tự id   // X-04
    cursor ← (ancestor, hash(ancestor))
COMMIT
```

Vì phép chiếu là hàm của `chain_events`, xử lý reorg chỉ cần xóa sự kiện sau tổ tiên chung và tính lại các quỹ bị ảnh hưởng.

Thông báo đã gửi cho sự kiện bị reorg loại bỏ không thể thu hồi. `CONFIRMATIONS` được chọn để điều này gần như không xảy ra; worker chỉ đọc sự kiện đã được index, tức đã qua `CONFIRMATIONS` ([45](45-notifications.md) §2).

## 7. Trạng thái đề xuất và thông tin đồng bộ

- Trạng thái phụ thuộc thời gian tính lúc đọc bằng `dfund_proposal_status` ([42](42-data-model.md) §4).
- Thông tin đồng bộ trả kèm mọi API đọc dữ liệu chuỗi:

```json
"sync": { "chainId": 84532, "indexedBlock": "18234567", "indexedBlockTime": "2026-10-09T08:30:00Z",
          "lagSeconds": 6, "stale": false, "halted": false }
```

`stale = lagSeconds > 120`. `halted` lấy từ `indexer_cursor.status`.

- **Đọc ngay sau khi ghi:** sau khi giao dịch của người dùng có biên nhận ở block `b`, giao diện đọc lại API cho tới khi `indexedBlock ≥ b` (tối đa 60 giây, rồi hiển thị "đang đồng bộ").

## 8. Vận hành

| Lệnh | Tác dụng |
|---|---|
| `indexer status` | In cursor, độ trễ, trạng thái, lý do dừng |
| `indexer resume` | Đặt `status = running` sau khi đã sửa nguyên nhân dừng. Không bỏ qua sự kiện gây dừng: lô đó được xử lý lại từ đầu |
| `indexer refold [--fund <addr>]` | Xóa phép chiếu rồi tính lại từ `chain_events` (nhanh, không gọi RPC) |
| `indexer rebuild` | Xóa toàn bộ bảng DERIVED, đặt cursor về `deployBlock − 1`, index lại từ chuỗi |

Kiểm thử tương đương (bắt buộc trong CI): sau một kịch bản dài trên Anvil, `refold` và `rebuild` cho ra các bảng giống hệt bản gốc, so từng dòng trừ cột thời điểm ghi.

## 9. Lỗi RPC

- Lỗi tạm thời: thử lại với độ trễ tăng dần (0,5 s, 1 s, 2 s, 4 s, 8 s), rồi chuyển sang RPC dự phòng.
- Lỗi "khoảng block quá lớn" hoặc "quá nhiều kết quả": giảm `BATCH_BLOCKS` một nửa cho lô đó.
- Dữ liệu không nhất quán giữa các lời gọi (hash block khác nhau trong một lô): bỏ lô, làm lại từ đầu; ba lần liên tiếp thì HALT.
- NÊN kiểm tra chéo hash của block `to` với RPC dự phòng theo xác suất 1/20 lô, để phát hiện một RPC trả dữ liệu sai.

## 10. Chỉ số

`indexer_lag_seconds`, `indexer_last_block`, `indexer_batch_duration_ms`, `indexer_events_applied_total{event}`, `indexer_reorgs_total`, `indexer_halted` (0/1). Cảnh báo ở [71](../operations/71-operations-and-monitoring.md) §3.

## 11. Ngoài phạm vi Lõi

- Index sự kiện `Transfer` của tài sản tới địa chỉ quỹ để hiện tiền gửi thẳng (tính năng F-I08).
- Nhiều chuỗi trong một tiến trình: mỗi chuỗi một tiến trình indexer riêng.
