# Đưa DFund lên mạng thử Base Sepolia: sổ tay từng bước

Tài liệu này dành cho người chạy lệnh, kể cả người mới với blockchain. Mọi lệnh chạy ở **thư mục gốc repo**.
Base Sepolia (mã mạng `84532`) là **mạng thử**: ETH và tUSD ở đây không có giá trị. Script từ chối mọi mạng khác, kể cả mainnet.

| Phần | Làm gì                                                                      | Ai làm                                    |
| ---- | --------------------------------------------------------------------------- | ----------------------------------------- |
| B1   | Đưa két lên Base Sepolia, tạo một quỹ mẫu, công khai mã nguồn trên Basescan | Bạn chạy lệnh; session AI chỉ viết script |

**Luật bí mật.** Khóa riêng (private key) chỉ nằm trong file `.env.deployer` trên máy bạn (Git bỏ qua) hoặc trong ô bí mật của dịch vụ hosting. Không dán khóa vào chat, PR, issue hay ảnh chụp màn hình. Session AI không giữ và không xin khóa nào.

---

## B1. Két lên Base Sepolia

### B1.0 Bạn cần chuẩn bị

| Thứ                            | Để làm gì                                           | Cách có                                                                                                              |
| ------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Foundry (`forge`, `cast`)      | Biên dịch két, verify mã                            | `curl -L https://foundry.paradigm.xyz \| bash`, rồi `foundryup`                                                      |
| Node 24 + pnpm                 | Chạy script                                         | Như khi chạy `pnpm demo`                                                                                             |
| Ví triển khai (K-01)           | Trả gas để triển khai                               | Lệnh ở B1.2 tạo giúp                                                                                                 |
| Địa chỉ ví faucet (K-11)       | Ví thử của máy chủ: phát tUSD thử, nhỏ giọt ETH thử | B1.2. B1 chỉ cần **địa chỉ**; khóa của ví này chỉ dùng khi đưa máy chủ lên mạng                                      |
| Một địa chỉ thành viên thứ hai | Quỹ mẫu cần ít nhất 2 thành viên                    | Địa chỉ MetaMask thử của bạn                                                                                         |
| Khóa API Etherscan V2          | Verify mã trên Basescan                             | Đăng ký miễn phí ở etherscan.io → API Keys. Một khóa dùng cho mọi mạng                                               |
| ETH thử cho ví triển khai      | Trả gas                                             | Faucet của Coinbase Developer Platform (tối đa 0,1 ETH mỗi 24 giờ) hoặc các faucet ở docs.base.org → Network Faucets |

**Cần bao nhiêu ETH thử.** Lượt thử trên bản sao Base Sepolia (ngày 12/12/2026) tốn **12,72 triệu gas** cho ba contract và quỹ mẫu. Giá gas Base Sepolia hôm đó là 0,006 gwei, tức khoảng **0,0001 ETH**. Script đòi số dư ít nhất `15 triệu gas × giá gas lúc chạy × 2`. Xin **0,01 ETH** là dư.

### B1.1 Biên dịch két

```sh
cd contracts && forge build && cd ..
```

### B1.2 Tạo hai ví thử, tách vai

1. Ví triển khai: `pnpm --filter @dfund/backend create:deployer`. Lệnh tạo file `.env.deployer` (quyền 600, Git bỏ qua) và in **địa chỉ**. Khóa không in ra màn hình.
2. Ví faucet của máy chủ: `cast wallet new`. Lệnh in `Address` và `Private key`.
   - Ghi **địa chỉ** vào `.env.deployer` ở bước B1.3.
   - Cất **khóa** vào trình quản lý mật khẩu. Chỉ dán khóa vào ô bí mật của dịch vụ hosting khi đưa máy chủ lên mạng. Không lưu khóa này trong repo.
3. Ví faucet PHẢI khác ví triển khai. Script từ chối nếu trùng.

### B1.3 Điền `.env.deployer`

Mở `.env.deployer`, chép các dòng trong [`infra/base-sepolia/deployer.env.example`](base-sepolia/deployer.env.example) vào **cuối file**, rồi điền `FAUCET_ADDRESS`, `SAMPLE_FUND_MEMBER`, `ETHERSCAN_API_KEY`.

### B1.4 Xin ETH thử cho ví triển khai

Dán **địa chỉ** ví triển khai (dòng `DEPLOYER_ADDRESS` trong `.env.deployer`) vào faucet, xin ETH Base Sepolia. Chờ 1–2 phút.

### B1.5 Kiểm tra trước, không gửi gì

```sh
pnpm --filter @dfund/backend deploy:check --deploy --rpc
```

Mọi dòng phải là `OK` và dòng cuối là `Ready to deploy`. Dòng `MISSING` nói rõ thiếu gì. Ví dụ RPC trỏ nhầm mạng:

```
MISSING RPC network: RPC points to Base mainnet (8453). DFund deploys only to Base Sepolia (84532), never to mainnet; nothing was sent
NOT READY: 1 problem(s). Nothing was deployed.
```

### B1.6 Triển khai

```sh
pnpm --filter @dfund/backend deploy:testnet
```

Script làm đúng thứ tự, mỗi bước xong là ghi ngay vào `deployments/base-sepolia.json`:

1. `TreasuryTestUSD` (tUSD thử), người phát tiền = `FAUCET_ADDRESS`;
2. `TreasuryFactory` (xưởng cũ, làm phao, máy chủ cần địa chỉ này ở `FACTORY_ADDRESS`);
3. `SharedFundFactory` (xưởng mới, `SHARED_FACTORY_ADDRESS`);
4. một quỹ mẫu `SharedFund`: 2 thành viên (ví triển khai + `SAMPLE_FUND_MEMBER`), cần 2/2 phiếu, bỏ phiếu 1 giờ, chờ 120 giây.

Nếu lệnh dừng giữa chừng (mất mạng, hết ETH), chạy lại đúng lệnh đó: bước đã xong được bỏ qua, không triển khai trùng. Khi file đã ghi `"status": "complete"`, script từ chối triển khai bộ thứ hai.

### B1.7 Công khai mã nguồn trên Basescan

```sh
pnpm --filter @dfund/backend exec tsx scripts/verify-contracts.ts
```

Script so mã trên chuỗi với bản build (bỏ qua ô `immutable`), rồi gọi `forge verify-contract` cho 4 contract. Khóa Etherscan chỉ đi qua biến môi trường, không hiện trong danh sách tiến trình. Basescan có thể cần vài phút mới thấy contract mới: nếu báo `FAILED`, chờ 2 phút rồi chạy lại. Xong, mở link in ra: tab **Contract** có dấu tích xanh "Source Code Verified".

Thử trước mà không cần khóa Etherscan: thêm `--dry-run`. Lệnh chỉ đọc chuỗi và dựng dữ liệu nguồn, không gửi gì lên Basescan.

### B1.8 Lưu kết quả

```sh
git add deployments/base-sepolia.json
git commit -m "chore(deploy): record Base Sepolia deployment"
```

File này chỉ có địa chỉ và mã giao dịch công khai, không có khóa. Điền slide giới hạn ([08](../docs/plan-1112/08-demo.md) §6 mục 4) bằng địa chỉ `sharedFactoryAddress` và link Basescan.

### B1.9 Tập trước trên máy (không cần ví thật, không tốn ETH)

Chạy cả B1 trên một bản sao Base Sepolia ở máy, bằng khóa thử công khai của Anvil (khóa này ai cũng biết, không bao giờ giữ tiền thật). Cổng 8645 không đụng cổng 8545 của `pnpm demo`.

```sh
anvil --port 8645 --fork-url https://sepolia.base.org &
export DEPLOY_RPC_URL=http://127.0.0.1:8645 DEPLOYMENT_FILE=/tmp/dfund-rehearsal.json
export DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export FAUCET_ADDRESS=0xa0Ee7A142d267C1f36714E4a8F75612F20a79720 SAMPLE_FUND_MEMBER=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
pnpm --filter @dfund/backend deploy:testnet
pnpm --filter @dfund/backend exec tsx scripts/verify-contracts.ts --dry-run
kill %1; unset DEPLOY_RPC_URL DEPLOYMENT_FILE DEPLOYER_PRIVATE_KEY FAUCET_ADDRESS SAMPLE_FUND_MEMBER
```

Biến trong shell được ưu tiên hơn `.env.deployer`, nên lượt tập không dùng ví thật của bạn. Nhớ `unset` trước khi làm B1.5.
