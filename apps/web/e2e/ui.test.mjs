// Real-browser end-to-end test. Expects the demo stack (pnpm demo) to be running and empty;
// `pnpm test:ui` starts a clean one, runs this file and stops everything.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import puppeteer from "puppeteer-core";

const BASE = process.env.UI_BASE ?? "http://127.0.0.1:5173";
const shots = resolve(import.meta.dirname, "../../../.demo/screens");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const NEWCOMER = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"; // Anvil account #3
const AN = 0;
const BINH = 1;
const CHI = 2;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) throw new Error("Không tìm thấy Chrome/Edge. Đặt biến CHROME_PATH.");
  return found;
}

let step = 0;
const log = (message) => console.log(`  ✔ ${message}`);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const bodyText = (page) => page.evaluate(() => document.body.innerText);

async function shot(page, name) {
  await page.screenshot({
    path: resolve(shots, `${String(++step).padStart(2, "0")}-${name}.png`),
    fullPage: true,
  });
}

async function waitText(page, text, timeout = 30_000) {
  try {
    await page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
  } catch {
    const now = (await bodyText(page)).slice(0, 1500);
    throw new Error(`Không thấy "${text}". Trang đang hiện:\n${now}`);
  }
}

/** Clicks the first visible element matching `selector` whose text contains `text`. */
async function click(page, selector, text, timeout = 30_000) {
  const handle = await page.waitForFunction(
    (sel, t) =>
      [...document.querySelectorAll(sel)].find(
        (el) => el.textContent.includes(t) && !el.disabled && el.offsetParent !== null,
      ) ?? false,
    { timeout },
    selector,
    text,
  );
  await handle.asElement().click();
}

async function control(page, label) {
  const handle = await page.waitForFunction(
    (t) =>
      [...document.querySelectorAll("label")]
        .find((el) => el.firstChild?.textContent?.trim().startsWith(t))
        ?.querySelector("input,select,textarea") ?? false,
    { timeout: 30_000 },
    label,
  );
  return handle.asElement();
}

async function fill(page, label, value) {
  const input = await control(page, label);
  await input.click({ clickCount: 3 });
  await input.press("Backspace");
  await input.type(value);
}

async function choose(page, label, optionText) {
  const select = await control(page, label);
  // Names load a moment after the page itself, so wait for the option instead of assuming it is there.
  await page
    .waitForFunction(
      (el, t) => [...el.options].some((option) => option.textContent.includes(t)),
      { timeout: 15_000 },
      select,
      optionText,
    )
    .catch(() => undefined);
  const value = await select.evaluate(
    (el, t) => [...el.options].find((option) => option.textContent.includes(t))?.value,
    optionText,
  );
  if (value === undefined) throw new Error(`Không có lựa chọn "${optionText}" trong "${label}"`);
  await select.select(value);
}

/** Confirms the app's own dialog (the wallet signs automatically in demo mode). */
async function sign(page, expectInDialog = []) {
  await page.waitForSelector(".modal", { timeout: 15_000 });
  const dialog = await page.$eval(".modal", (el) => el.innerText);
  for (const text of expectInDialog)
    if (!dialog.includes(text)) throw new Error(`Hộp xác nhận thiếu "${text}":\n${dialog}`);
  await page.click(".modal .primary");
  await page.waitForFunction(() => !document.querySelector(".modal"), { timeout: 15_000 });
  return dialog;
}

/** After a signed action: waits for the success notice, or fails with the app's own error. */
async function done(page, successText) {
  await page.waitForFunction(
    (t) =>
      document.body.innerText.includes(t) ||
      document.querySelector(".tx-progress.failed") ||
      document.querySelector(".notice.error"),
    { timeout: 45_000 },
    successText,
  );
  const failed = await page.evaluate(
    () =>
      document.querySelector(".tx-progress.failed")?.innerText ??
      document.querySelector(".notice.error")?.innerText,
  );
  if (failed) throw new Error(`Thao tác thất bại: ${failed}`);
  if (!(await bodyText(page)).includes(successText)) throw new Error(`Không thấy "${successText}"`);
}

async function open(page, role, path) {
  // Set before any app script runs; the app rewrites this key from its own state on mount.
  const script = await page.evaluateOnNewDocument(
    (r) => localStorage.setItem("dfund-demo-role", String(r)),
    role,
  );
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await page.removeScriptToEvaluateOnNewDocument(script.identifier);
  // Switching role signs in again, and the backend allows 20 sign-ins a minute: wait it out.
  const deadline = Date.now() + 180_000;
  while (!(await page.$("main.page"))) {
    if (Date.now() > deadline) throw new Error(`Không vào được ${path}`);
    if ((await bodyText(page)).includes("Quá nhiều lần thử đăng nhập")) {
      await sleep(20_000);
      await click(page, "button", "Ký xác minh ví");
    }
    await sleep(300);
  }
  await page
    .waitForFunction(() => !/Đang (đọc|tải)/.test(document.body.innerText), { timeout: 30_000 })
    .catch(() => {
      throw new Error(`Trang ${path} vẫn đang tải sau 30 giây`);
    });
}

async function noOverflow(page, what) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  if (scroll > width + 1) throw new Error(`${what}: tràn ngang (${scroll}px > ${width}px)`);
}

const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on("requestfailed", (request) =>
  problems.push(`requestfailed ${request.url()} ${request.failure()?.errorText}`),
);
page.on("pageerror", (error) => console.error("  [pageerror]", error.message));
page.on("dialog", (dialog) => dialog.accept());
const problems = [];
page.on("console", (message) => {
  if (message.type() === "error" && !/Failed to load resource|favicon/.test(message.text()))
    problems.push(message.text());
});

try {
  console.log("1. Tạo quỹ, mời thành viên, triển khai");
  await open(page, AN, "/create");
  await fill(page, "Tên quỹ", "Quỹ kiểm thử giao diện");
  await fill(page, "Mô tả", "Quỹ tạo bởi bài kiểm thử trình duyệt tự động");
  await click(page, "button", "Tiếp tục mời thành viên");
  await page.waitForFunction(() => location.pathname.startsWith("/draft/"), { timeout: 15_000 });
  const draftPath = new URL(page.url()).pathname;
  await click(page, "button", "Tạo liên kết mời");
  await page.waitForFunction(() => document.querySelectorAll(".invite-link").length === 1, {
    timeout: 15_000,
  });
  await click(page, "button", "Tạo liên kết mời");
  await page.waitForFunction(() => document.querySelectorAll(".invite-link").length === 2, {
    timeout: 15_000,
  });
  await shot(page, "draft-invites");
  await click(page, "button", "Mở với vai trò Bình");
  await click(page, "button", "Xác nhận tham gia");
  await waitText(page, "Lời mời đã được xác nhận");
  log("Bình nhận lời mời");
  await open(page, AN, draftPath);
  await click(page, "button", "Mở với vai trò Chi");
  await click(page, "button", "Xác nhận tham gia");
  await waitText(page, "Lời mời đã được xác nhận");
  log("Chi nhận lời mời");
  await open(page, AN, draftPath);
  await waitText(page, "Ký và triển khai quỹ");
  await page.waitForFunction(() => document.querySelectorAll(".pill.green").length >= 3, {
    timeout: 15_000,
  });
  await click(page, "button", "Ký và triển khai quỹ");
  await sign(page, ["Thành viên 3", "2 / 3"]);
  await page.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 45_000 });
  const fundAddress = new URL(page.url()).pathname.split("/")[2];
  const fundPath = `/fund/${fundAddress}`;
  await waitText(page, "Quỹ kiểm thử giao diện");
  await shot(page, "fund-overview-empty");
  log(`Quỹ đã triển khai tại ${fundAddress}`);

  console.log("2. Nhận tUSD và góp tiền");
  for (const role of [AN, BINH, CHI]) {
    await open(page, role, fundPath);
    await click(page, "button", "Nhận 100 tUSD thử nghiệm");
    await done(page, "Đã nhận 100 tUSD");
    await fill(page, "Số tiền tUSD", "50");
    await click(page, "button", "Góp tiền");
    await sign(page, ["Góp 50 tUSD"]);
    await done(page, "Đã góp 50 tUSD");
  }
  await waitText(page, "Bạn đã góp 50 tUSD");
  await waitText(page, "150 tUSD");
  await shot(page, "fund-funded");
  log("Ba thành viên góp, quỹ có 150 tUSD");

  console.log("3. Đề xuất chi, bỏ phiếu, thực thi");
  async function propose(role, kind, fields, doneText = "Đã tạo đề xuất") {
    await open(page, role, `${fundPath}?tab=proposals`);
    await choose(page, "Loại đề xuất", kind);
    for (const [label, value] of fields) {
      if (label.startsWith("select:")) await choose(page, label.slice(7), value);
      else await fill(page, label, value);
    }
    await fill(page, "Mô tả", `Kiểm thử: ${kind}`);
    return doneText;
  }
  async function submitProposal(doneText = "Đã tạo đề xuất") {
    await click(page, "button", "Ký và tạo đề xuất");
    await sign(page);
    await done(page, doneText);
  }
  async function vote(role, id, approve, expect = "đã được ghi") {
    await open(page, role, `${fundPath}/proposal/${id}`);
    await click(page, "button", approve ? "Đồng ý" : "Từ chối");
    await sign(page);
    await done(page, expect);
  }
  async function execute(role, id, expectText) {
    await open(page, role, `${fundPath}/proposal/${id}`);
    await click(page, "button", "Thực thi");
    await sign(page);
    await done(page, expectText);
  }

  await propose(AN, "Chi tiền", [
    ["select:Người nhận", "Chi"],
    ["Số tiền tUSD", "10"],
  ]);
  await submitProposal();
  await vote(AN, 0, true);
  await vote(BINH, 0, true);
  await waitText(page, "Đã duyệt, chờ chi");
  await execute(BINH, 0, "Đã chi 10 tUSD");
  await open(page, CHI, fundPath);
  await waitText(page, "Ví của bạn: 60 tUSD");
  await shot(page, "spend-executed");
  log("Khoản chi 10 tUSD được thực thi; Chi có 60 tUSD trong ví");

  // Leaves an open proposal that the coming rule change must supersede.
  await propose(AN, "Chi tiền", [
    ["select:Người nhận", "Bình"],
    ["Số tiền tUSD", "1"],
  ]);
  await submitProposal();

  console.log("4. Quản trị trên chuỗi");
  await propose(AN, "Đổi ngưỡng duyệt", [["Số phiếu đồng ý cần có", "3"]]);
  await shot(page, "proposal-form-threshold");
  await submitProposal();
  await vote(AN, 2, true);
  await vote(BINH, 2, true);
  await execute(AN, 2, "Đã thực thi");
  await open(page, AN, fundPath);
  await waitText(page, "3 / 3");
  log("Đổi ngưỡng duyệt bằng bỏ phiếu: 3 / 3");

  await open(page, AN, `${fundPath}/proposal/1`);
  await waitText(page, "Bị thay thế");
  await waitText(page, "Luật quỹ");
  await shot(page, "proposal-superseded");
  log("Đề xuất mở trước khi đổi luật hiện 'Bị thay thế'");

  await open(page, AN, `${fundPath}?tab=proposals`);
  await choose(page, "Loại đề xuất", "Thêm thành viên");
  await fill(page, "Địa chỉ ví thành viên mới", NEWCOMER);
  await fill(page, "Mô tả", "Mời bạn thứ tư vào quỹ");
  await shot(page, "proposal-form-add-member");
  await submitProposal();
  for (const role of [AN, BINH, CHI]) await vote(role, 3, true);
  await execute(AN, 3, "Đã thực thi");
  await open(page, AN, `${fundPath}?tab=members`);
  await waitText(page, "3 / 4");
  await page.waitForFunction(() => document.querySelectorAll(".member-row").length === 4, {
    timeout: 15_000,
  });
  await shot(page, "members-four");
  log("Thêm thành viên bằng bỏ phiếu: 4 thành viên, ngưỡng 3 / 4");

  await propose(AN, "Loại thành viên", [["select:Thành viên cần loại", "0x90F7"]]);
  await submitProposal();
  for (const role of [AN, BINH, CHI]) await vote(role, 4, true);
  await execute(AN, 4, "Đã thực thi");
  await open(page, AN, `${fundPath}?tab=members`);
  await page.waitForFunction(() => document.querySelectorAll(".member-row").length === 3, {
    timeout: 15_000,
  });
  await waitText(page, "3 / 3");
  log("Loại thành viên bằng bỏ phiếu: còn 3 thành viên, ngưỡng 3 / 3");

  console.log("4a. Khôi phục ví thành viên");
  await propose(AN, "Thay ví thành viên", [
    ["select:Thành viên mất ví", "Chi"],
    ["Địa chỉ ví mới của họ", NEWCOMER],
  ]);
  await shot(page, "proposal-form-replace");
  await submitProposal();
  await vote(AN, 5, true);
  await vote(BINH, 5, true);
  await open(page, AN, `${fundPath}/proposal/5`);
  await waitText(page, "Đã duyệt, chờ chi");
  await click(page, "button", "Xếp hàng chờ thực thi");
  await sign(page, ["Thời gian chờ", "3 ngày"]);
  await done(page, "Đã xếp hàng");
  await open(page, CHI, "/");
  await waitText(page, "Việc cần làm");
  await waitText(page, "Ví của bạn đang bị đề xuất thay");
  await shot(page, "inbox-recovery");
  log("Hộp 'Việc cần làm' báo cho Chi biết ví của họ đang bị đề xuất thay");
  await open(page, CHI, `${fundPath}/proposal/5`);
  await waitText(page, "Đây là ví CỦA BẠN");
  await click(page, "button", "Phủ quyết đề xuất");
  await sign(page, ["Phủ quyết"]);
  await done(page, "Phiếu phủ quyết của bạn đã được ghi");
  await waitText(page, "Bị phủ quyết");
  log("Chủ ví phủ quyết một mình việc thay ví của mình");

  await open(page, CHI, `${fundPath}?tab=members`);
  await waitText(page, "Rời quỹ");
  await shot(page, "members-leave");
  await click(page, "button", "Rời quỹ");
  const dialog = await sign(page, ["Bạn nhận lại", "Thành viên còn lại"]);
  if (!/Bạn nhận lại\s+(\d+(\.\d+)?) tUSD/.test(dialog) || /Bạn nhận lại\s+0 tUSD/.test(dialog))
    throw new Error(`Hộp xác nhận rời quỹ không hiện số tiền hoàn:\n${dialog}`);
  await done(page, "Bạn đã rời quỹ");
  await open(page, CHI, `${fundPath}?tab=proposals`);
  await waitText(page, "không còn là thành viên");
  await shot(page, "left-readonly");
  await open(page, AN, fundPath);
  await waitText(page, "2 / 2");
  log("Chi rời quỹ nhận lại phần của mình; ngưỡng tự về 2 / 2; Chi chỉ còn quyền xem");

  console.log("4b. Chính sách duyệt chi: thời gian chờ, phủ quyết, hủy");
  // The fund starts without extra rules. Two members vote in the "Cân bằng" policy (24 h wait, 1 veto).
  await propose(AN, "Đổi chính sách duyệt chi", []);
  await click(page, "button", "Cân bằng");
  await waitText(page, "chờ 1 ngày");
  await shot(page, "proposal-form-policy");
  await submitProposal();
  await vote(AN, 6, true);
  await vote(BINH, 6, true);
  await execute(AN, 6, "Đã thực thi");
  await open(page, AN, `${fundPath}?tab=members`);
  await waitText(page, "Chính sách duyệt chi hiện tại");
  await waitText(page, "phải chờ 1 ngày");
  log("Đổi chính sách bằng bỏ phiếu: chờ 1 ngày, 1 phiếu phủ quyết");

  // A vetoed payout: approved, queued, then blocked by Bình.
  await propose(AN, "Chi tiền", [
    ["select:Người nhận", "Bình"],
    ["Số tiền tUSD", "1"],
  ]);
  await submitProposal();
  await vote(AN, 7, true);
  await vote(BINH, 7, true);
  await open(page, AN, `${fundPath}/proposal/7`);
  await waitText(page, "Đã duyệt, chờ chi");
  await click(page, "button", "Xếp hàng chờ thực thi");
  await sign(page, ["Thời gian chờ"]);
  await done(page, "Đã xếp hàng");
  await waitText(page, "Đang chờ thực thi");
  await shot(page, "proposal-queued");
  await open(page, BINH, `${fundPath}/proposal/7`);
  await click(page, "button", "Phủ quyết đề xuất");
  await sign(page, ["Phủ quyết"]);
  await done(page, "Phiếu phủ quyết của bạn đã được ghi");
  await waitText(page, "Bị phủ quyết");
  await shot(page, "proposal-vetoed");
  log("Khoản chi bị phủ quyết trong thời gian chờ");

  // A payout that waits out its timelock, then executes.
  await propose(AN, "Chi tiền", [
    ["select:Người nhận", "Bình"],
    ["Số tiền tUSD", "1"],
  ]);
  await submitProposal();
  await vote(AN, 8, true);
  // Bình votes without paying gas: signs, and the server's relayer submits it.
  await open(page, BINH, `${fundPath}/proposal/8`);
  await click(page, "span", "Ký không tốn gas");
  await click(page, "button", "Đồng ý");
  await sign(page, ["Máy chủ trả hộ"]);
  await done(page, "Bạn không tốn gas");
  log("Phiếu ký không tốn gas được máy chủ gửi hộ");
  await open(page, AN, `${fundPath}/proposal/8`);
  await click(page, "button", "Xếp hàng chờ thực thi");
  await sign(page);
  await done(page, "Đã xếp hàng");
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("button")].some(
        (button) => button.textContent.includes("Thực thi") && button.disabled,
      ),
    { timeout: 15_000 },
  );
  log("Trong thời gian chờ, nút Thực thi bị khóa");
  await click(page, "button", "Tua tới hết thời gian chờ");
  await done(page, "Đã tua thời gian tới hết thời gian chờ");
  await click(page, "button", "Thực thi khoản chi");
  await sign(page);
  await done(page, "Đã chi 1 tUSD");
  log("Hết thời gian chờ, khoản chi được thực thi");

  // Evidence: the file is stored on the server, its SHA-256 is anchored on-chain.
  const receiptPath = resolve(shots, "hoa-don.txt");
  writeFileSync(receiptPath, "Hóa đơn thử nghiệm: 1 tUSD", "utf8");
  await open(page, AN, `${fundPath}/proposal/8`);
  await (await page.$(".evidence-form input[type=file]")).uploadFile(receiptPath);
  await fill(page, "Nhãn", "Hóa đơn thử nghiệm");
  await click(page, "button", "Đính kèm chứng từ");
  await sign(page, ["SHA-256"]);
  await done(page, "Đã đính kèm chứng từ");
  await waitText(page, "Tải về và kiểm tra");
  await click(page, "button", "Tải về và kiểm tra");
  await waitText(page, "Khớp mã băm trên chuỗi");
  await shot(page, "proposal-evidence");
  log("Chứng từ được neo mã băm trên chuỗi và kiểm tra khớp khi tải về");

  // The proposer can withdraw a proposal.
  await propose(AN, "Chi tiền", [
    ["select:Người nhận", "Bình"],
    ["Số tiền tUSD", "2"],
  ]);
  await submitProposal();
  await open(page, AN, `${fundPath}/proposal/9`);
  await click(page, "button", "Hủy đề xuất này");
  await sign(page);
  await done(page, "Đã hủy đề xuất");
  await waitText(page, "Người đề xuất đã hủy");
  log("Người đề xuất hủy được đề xuất của mình");

  console.log("4c. Báo cáo");
  await open(page, AN, `${fundPath}?tab=report`);
  await waitText(page, "Xuất CSV toàn bộ lịch sử");
  await waitText(page, "Đóng góp của từng thành viên");
  await page.waitForSelector("svg.report-chart rect.chart-bar", { timeout: 15_000 });
  await shot(page, "report");
  log("Tab Báo cáo: tổng kết, biểu đồ đóng góp và số dư, xuất CSV");

  console.log("5. Trang kiểm chứng công khai (không đăng nhập)");
  const anonymous = await browser.createBrowserContext();
  const audit = await anonymous.newPage();
  await audit.setViewport({ width: 1280, height: 900 });
  await audit.goto(`${BASE}/audit/${fundAddress}`, { waitUntil: "domcontentloaded" });
  await waitText(audit, "kiểm tra đều đạt", 60_000);
  const counts = await audit.evaluate(() => ({
    ok: document.querySelectorAll(".audit-check.ok").length,
    bad: document.querySelectorAll(".audit-check.bad").length,
  }));
  if (counts.bad !== 0 || counts.ok < 12)
    throw new Error(`Kiểm chứng độc lập: ${counts.ok} đạt, ${counts.bad} không đạt`);
  await shot(audit, "audit-desktop");
  log(`Kiểm chứng độc lập: ${counts.ok} kiểm tra đều đạt, không cần đăng nhập`);

  console.log("6. Giao diện điện thoại (390px)");
  await audit.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await audit.reload({ waitUntil: "domcontentloaded" });
  await waitText(audit, "kiểm tra đều đạt", 60_000);
  await noOverflow(audit, "Trang kiểm chứng");
  await shot(audit, "audit-mobile");
  await anonymous.close();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  for (const [path, marker, name] of [
    [fundPath, "Số dư quỹ trên chuỗi", "quỹ"],
    [`${fundPath}?tab=proposals`, "Tạo đề xuất", "đề xuất"],
    [`${fundPath}?tab=members`, "Thành viên và quy tắc", "thành viên"],
    [`${fundPath}?tab=history`, "Lịch sử trên blockchain", "lịch sử"],
    [`${fundPath}?tab=report`, "Tổng kết", "báo cáo"],
    [`${fundPath}/proposal/1`, "Bị thay thế", "chi tiết đề xuất"],
  ]) {
    await open(page, AN, path);
    await waitText(page, marker);
    await sleep(500);
    await noOverflow(page, `Trang ${name}`);
    await shot(page, `mobile-${name.replaceAll(" ", "-")}`);
  }
  log("Không trang nào tràn ngang trên màn hình 390px");

  if (problems.length) console.warn("  Lỗi console:", [...new Set(problems)].slice(0, 5));
  console.log("\nUI test passed.");
} catch (error) {
  await shot(page, "FAILED").catch(() => undefined);
  console.error("\nUI test FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
