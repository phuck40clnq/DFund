/**
 * Independent audit of a fund straight from a JSON-RPC node, with no DFund server involved.
 *   pnpm verify:fund <fund address> [--rpc <url>] [--from <block>]
 * Exits with status 1 when any check fails.
 */
import { createPublicClient, getAddress, http, isAddress, type PublicClient } from "viem";
import {
  auditFund,
  auditSharedFund,
  formatToken,
  proposalKindLabels,
  proposalStateLabels,
  sharedFundAbi,
  sharedProposalKinds,
  sharedProposalStates,
  type AuditCheck,
} from "@dfund/shared";

const args = process.argv.slice(2);
const option = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const target = args.find(
  (arg, index) => !arg.startsWith("--") && args[index - 1]?.startsWith("--") !== true,
);
if (!target || !isAddress(target)) {
  console.error("Cách dùng: pnpm verify:fund <địa chỉ quỹ> [--rpc <url>] [--from <block>]");
  process.exit(2);
}
const rpc = option("--rpc") ?? process.env.RPC_URL ?? "http://127.0.0.1:8545";
const client = createPublicClient({ transport: http(rpc) }) as PublicClient;
const from = option("--from");

console.log(`Nút blockchain: ${rpc}`);
const fund = getAddress(target);
const options = {
  ...(from ? { fromBlock: BigInt(from) } : {}),
  onProgress: (message: string) => console.log(`  … ${message}`),
};
// Két mới SharedFund trả lời sharedFundVersion() = 1; két cũ revert (05-app.md §2.6).
const shared = await client
  .readContract({ address: fund, abi: sharedFundAbi, functionName: "sharedFundVersion" })
  .then((version) => version === 1n)
  .catch(() => false);

function printChecks(checks: AuditCheck[]): never {
  console.log("\nKiểm tra độc lập:");
  for (const check of checks)
    console.log(`  ${check.ok ? "✔" : "✖"} ${check.label}\n      ${check.detail}`);
  const failed = checks.filter((check) => !check.ok);
  console.log(
    failed.length ? `\n${failed.length} kiểm tra KHÔNG đạt.` : "\nTất cả kiểm tra đều đạt.",
  );
  process.exit(failed.length ? 1 : 0);
}

if (shared) {
  const report = await auditSharedFund(client, fund, options);
  console.log(
    `\nQuỹ SharedFund "${report.name}" · ${report.fund}${report.closed ? " · đã giải thể" : ""}`,
  );
  console.log(
    `Token ${report.token} · số dư ${formatToken(report.balance)} = vốn thành viên ${formatToken(report.memberCapital)} + ngăn chung ${formatToken(report.commonPool)}`,
  );
  console.log(
    `Ngưỡng ${report.threshold}/${report.members.length} · thời gian chờ ${report.policy.timelock} giây · epoch ${report.epoch}`,
  );
  console.log(
    `Bytecode ${report.codeSize} byte · đọc block ${report.fromBlock} → ${report.toBlock} (${report.events.length} sự kiện, ${report.transfers} lần chuyển token)\n`,
  );
  console.log("Thành viên:");
  for (const member of report.members)
    console.log(
      `  ${member.address}  đã góp ${formatToken(member.contributed)}, ${member.shares} đơn vị, ${report.closed ? "nhận khi rút phần" : "rời quỹ bây giờ nhận"} ${formatToken(member.exitValue)}`,
    );
  console.log("\nĐề xuất:");
  for (const p of report.proposals)
    console.log(
      `  #${p.id} [${sharedProposalKinds[p.kind] ?? p.kind}] ${sharedProposalStates[p.state] ?? p.state} · ${p.approvals} đồng ý / ${p.rejections} từ chối / cần ${p.required} · ${p.description}`,
    );
  printChecks(report.checks);
}

const report = await auditFund(client, fund, options);

console.log(`\nQuỹ "${report.name}" · ${report.fund}`);
console.log(
  `Token ${report.token} · số dư ${formatToken(report.balance)} · ngưỡng ${report.threshold}/${report.members.length} · epoch ${report.epoch}`,
);
console.log(
  `Bytecode ${report.codeSize} byte · đọc block ${report.fromBlock} → ${report.toBlock} (${report.events.length} sự kiện)\n`,
);
console.log("Thành viên:");
for (const member of report.members)
  console.log(
    `  ${member.address}  đã góp ${formatToken(member.contributed)}, sẽ nhận lại ${formatToken(member.share)}`,
  );
console.log("\nĐề xuất:");
for (const p of report.proposals)
  console.log(
    `  #${p.id} [${proposalKindLabels[p.kind] ?? p.kind}] ${proposalStateLabels[p.state] ?? p.state} · ${p.approvals} đồng ý / ${p.rejections} từ chối · ${p.description}`,
  );
printChecks(report.checks);
