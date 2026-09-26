# Đóng góp

Nhóm 2 người, làm việc qua Pull Request. Không push thẳng vào `main`.

## Quy trình

1. Cập nhật `main`, tạo nhánh mới: `<type>/<scope>-<chủ-đề>`, ví dụ `feat/contracts-fund-factory`.
2. Commit nhỏ, đúng quy tắc commit bên dưới.
3. Chạy `pnpm check`. Phải xanh trước khi mở PR.
4. Mở PR vào `main` và điền template. Người còn lại review, CI phải xanh.
5. Merge bằng **Squash and merge**. Tiêu đề PR trở thành commit trên `main` nên cũng phải theo quy tắc commit.

## Quy tắc commit

Theo [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <mô tả ngắn>

<thân bài, tùy chọn: giải thích vì sao thay đổi>
```

- **type:** `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, `revert`
- **scope (tùy chọn):** `contracts`, `backend`, `web`, `shared`, `infra`, `deps`
- Mô tả: thể mệnh lệnh, chữ thường, không dấu chấm cuối, tối đa 72 ký tự.
- Thay đổi phá vỡ tương thích: thêm `!` sau scope, ví dụ `feat(contracts)!: change proposal quorum rule`.

Ví dụ:

```
feat(contracts): add TestUSD token with capped public mint
fix(backend): return 503 when the RPC node is unreachable
test(contracts): cover proposal execution after the deadline
chore(deps): bump vite to 8.3
```

## Kiểm tra cục bộ

```bash
pnpm check   # typecheck, lint, format, test contract, build
pnpm format  # tự sửa định dạng
```

## Môi trường

Node.js theo `.nvmrc` (`nvm use`), pnpm được ghim trong `package.json`, và Foundry `1.8.1`.
