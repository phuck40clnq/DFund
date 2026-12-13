import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inspect } from "node:util";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { mnemonicToAccount, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import {
  factoryAbi,
  fundingRequestDigest,
  sharedFundAbi,
  sharedPolicyPreset,
  tokenAbi,
  type FundPolicy,
} from "@dfund/shared";
import { db, initializeDatabase } from "./db.js";
import { creditAbi } from "./demoSeed.js";
import {
  demoCommonPool,
  demoFundPlan,
  legacySeedTheme,
  localDeploymentFile,
  localRpcUrl,
  seedDirectory,
  validateDemoFundPlan,
  validateSeedManifest,
  type DemoMoney,
  type DemoNewFund,
  type DemoSeedManifest,
} from "./demoSeedPlan.js";
import { unlockWallet } from "./passwords.js";
import { seedTransaction } from "./seedTransaction.js";

// plan-1112 S5 (08-demo.md §2 step 5): seed accounts donate to QD1 and QD2, and the import creates
// QD3 plus one fund for each other theme. A's own steps (create QD1 and QD2, contribute, propose
// the 900 spend) stay in the app, because A's key exists only in A's browser.
//
// `prepare-demo-funds.ts` writes `funds-request.json`. This job signs SharedFund transactions as
// seed accounts, so the server never runs it (R-74): `scripts/apply-demo-funds.ts` applies the
// request as a one-off step that `scripts/demo.mjs` runs before the server starts, after the
// dataset import. Operations are keyed by the dataset batch, so a rerun resumes and never creates
// a second copy of a fund.

const tUSD = (amount: number) => BigInt(amount) * 1_000_000n;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function decodeAll<T>(receipt: TransactionReceipt, from: Address, decode: (log: never) => T) {
  const found: T[] = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== from.toLowerCase()) continue;
    try {
      found.push(decode(log as never));
    } catch {
      /* Other events. */
    }
  }
  return found;
}

export async function applyPendingDemoFunds(
  log: (message: string) => void,
): Promise<"skipped" | "complete" | "failed"> {
  const directory = seedDirectory();
  const pending = resolve(directory, "funds-request.json");
  if (process.env.DEMO_LOCAL !== "1" || !existsSync(pending)) return "skipped";
  const statusFile = resolve(directory, "funds-status.json");
  const status = (stage: string, details: Record<string, unknown> = {}) => {
    writeFileSync(
      statusFile,
      JSON.stringify({ stage, updatedAt: new Date().toISOString(), ...details }, null, 2) + "\n",
    );
    log(`Demo funds: ${stage}`);
  };
  try {
    if (existsSync(resolve(directory, "request.json")))
      throw new Error("The dataset import has not finished; restart once it reports complete");
    // The server is not running yet, so this step brings the schema up to date itself.
    await initializeDatabase();
    const request = JSON.parse(readFileSync(pending, "utf8")) as { member?: unknown };
    const username = String(request.member ?? "");
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) throw new Error("Invalid member username");
    const manifest = JSON.parse(
      readFileSync(resolve(directory, "manifest.json"), "utf8"),
    ) as DemoSeedManifest;
    validateSeedManifest(manifest);
    const plan = demoFundPlan();
    validateDemoFundPlan(plan);
    const batchId = manifest.batchId;

    const transport = http(localRpcUrl(), { timeout: 10_000, retryCount: 0 });
    const client = createPublicClient({
      chain: foundry,
      transport,
      pollingInterval: 100,
      cacheTime: 0,
    });
    if ((await client.getChainId()) !== 31337) throw new Error("Demo funds require local Anvil");
    const rpc = client.request as (input: {
      method: string;
      params: unknown[];
    }) => Promise<unknown>;
    const deployment = JSON.parse(readFileSync(localDeploymentFile(), "utf8")) as {
      tokenAddress: Address;
      sharedFactoryAddress: Address | null;
    };
    const factory = process.env.SHARED_FACTORY_ADDRESS;
    if (
      !factory ||
      !deployment.sharedFactoryAddress ||
      factory.toLowerCase() !== deployment.sharedFactoryAddress.toLowerCase()
    )
      throw new Error("SharedFundFactory is not deployed here (fallback mode?)");
    const sharedFactory = getAddress(factory);
    const token = await client.readContract({
      address: sharedFactory,
      abi: factoryAbi,
      functionName: "token",
    });
    if (token.toLowerCase() !== deployment.tokenAddress.toLowerCase())
      throw new Error("Shared factory token mismatch");
    const issuer = mnemonicToAccount(
      "test test test test test test test test test test test junk",
      { addressIndex: 9 },
    );
    if (
      (
        await client.readContract({ address: token, abi: creditAbi, functionName: "issuer" })
      ).toLowerCase() !== issuer.address.toLowerCase()
    )
      throw new Error("Token issuer is not the local fixture issuer");
    const member = (
      await db.query<{ address: string }>(
        "SELECT address FROM account_usernames WHERE username=$1",
        [username],
      )
    ).rows[0]?.address;
    if (!member) throw new Error(`Register ${username} in the app first`);
    const memberAddress = getAddress(member);
    await db.query(
      "CREATE TABLE IF NOT EXISTS demo_seed_operations(batch_id uuid NOT NULL, operation text NOT NULL, transaction_hash text NOT NULL, raw_transaction text NOT NULL, PRIMARY KEY(batch_id,operation))",
    );

    async function send(
      operation: string,
      account: PrivateKeyAccount | typeof issuer,
      to: Address,
      data: Hex,
    ) {
      return seedTransaction({
        sql: db,
        batchId,
        operation: `funds-${operation}`,
        sign: async () => {
          const wallet = createWalletClient({ account, chain: foundry, transport });
          const prepared = await wallet.prepareTransactionRequest({ type: "eip1559", to, data });
          return account.signTransaction({
            type: "eip1559",
            chainId: 31337,
            to,
            data,
            nonce: prepared.nonce,
            gas: prepared.gas,
            maxFeePerGas: prepared.maxFeePerGas,
            maxPriorityFeePerGas: prepared.maxPriorityFeePerGas,
          });
        },
        receipt: (hash) => client.getTransactionReceipt({ hash }),
        broadcast: (raw) => client.sendRawTransaction({ serializedTransaction: raw }),
        find: (hash) => client.getTransaction({ hash }),
        wait: (hash) => client.waitForTransactionReceipt({ hash, timeout: 30_000 }),
      });
    }
    const wallets = new Map<number, PrivateKeyAccount>();
    async function seedAccount(index: number) {
      const cached = wallets.get(index);
      if (cached) return cached;
      const row = manifest.accounts[index];
      if (!row) throw new Error("Seed account missing");
      const account = privateKeyToAccount((await unlockWallet(row.password, row)) as Hex);
      if (account.address.toLowerCase() !== row.address) throw new Error("Seed wallet mismatch");
      if ((await client.getBalance({ address: account.address })) < 10n ** 15n)
        await rpc({ method: "anvil_setBalance", params: [account.address, "0x16345785d8a0000"] });
      wallets.set(index, account);
      return account;
    }
    const seedAddress = (index: number) => getAddress(manifest.accounts[index]?.address ?? "");

    /** Credit test tokens, approve exactly, then contribute or donate. */
    async function pay(
      operation: string,
      fund: Address,
      money: DemoMoney,
      kind: "contribute" | "donate",
    ) {
      const payer = await seedAccount(money.account);
      await send(
        `${operation}-credit`,
        issuer,
        token,
        encodeFunctionData({
          abi: creditAbi,
          functionName: "credit",
          args: [
            keccak256(stringToHex(`${batchId}funds-${operation}`)),
            payer.address,
            tUSD(money.amount),
          ],
        }),
      );
      await send(
        `${operation}-approve`,
        payer,
        token,
        encodeFunctionData({
          abi: tokenAbi,
          functionName: "approve",
          args: [fund, tUSD(money.amount)],
        }),
      );
      await send(
        `${operation}-${kind}`,
        payer,
        fund,
        encodeFunctionData({ abi: sharedFundAbi, functionName: kind, args: [tUSD(money.amount)] }),
      );
    }

    const notes: string[] = [];
    // QD1 and QD2: A's newest SharedFund of that theme. The fund address is in the operation key,
    // so a fund created again later gets its own donations.
    for (const target of plan.existing) {
      const row = (
        await db.query<{ fund_address: string }>(
          "SELECT fund_address FROM drafts WHERE owner_address=$1 AND theme=$2 AND fund_kind='shared' AND fund_address IS NOT NULL ORDER BY created_at DESC LIMIT 1",
          [member.toLowerCase(), target.theme],
        )
      ).rows[0];
      if (!row) {
        notes.push(`${target.key}: no ${target.theme} fund created by ${username}; skipped`);
        continue;
      }
      const fund = getAddress(row.fund_address);
      status(`Donating to ${target.key}`);
      for (const [i, donation] of target.donations.entries())
        await pay(`${target.key}-${fund}-${i}`, fund, donation, "donate");
    }

    const created: Record<string, unknown>[] = [];
    for (const spec of plan.created) {
      status(`Creating ${spec.name}`);
      const fund = await createFund(spec);
      for (const [i, money] of spec.contributions.entries())
        await pay(`${spec.key}-contribute-${i}`, fund, money, "contribute");
      for (const [i, money] of spec.donations.entries())
        await pay(`${spec.key}-donate-${i}`, fund, money, "donate");
      if (spec.spends.length > 0) await spend(spec, fund);
      const pool = await client.readContract({
        address: fund,
        abi: sharedFundAbi,
        functionName: "commonPool",
      });
      if (pool !== tUSD(demoCommonPool(spec)))
        throw new Error(`${spec.key}: common pool check failed`);
      created.push({ key: spec.key, name: spec.name, address: fund });
    }

    async function createFund(spec: DemoNewFund) {
      const creator = await seedAccount(spec.creator);
      const members = [memberAddress, ...spec.members.map(seedAddress)];
      const policy: FundPolicy =
        spec.policy === "demo"
          ? { ...sharedPolicyPreset("balanced", members.length), timelock: 120 }
          : sharedPolicyPreset("balanced", members.length);
      const receipt = await send(
        `${spec.key}-create`,
        creator,
        sharedFactory,
        encodeFunctionData({
          abi: factoryAbi,
          functionName: "createFund",
          args: [spec.name, members, BigInt(spec.threshold), 86400n, policy],
        }),
      );
      const [fund] = decodeAll(receipt, sharedFactory, (log: { data: Hex; topics: [Hex] }) => {
        const event = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics });
        if (event.eventName !== "FundCreated") throw new Error("Other event");
        return (event.args as { fund: Address }).fund;
      });
      if (!fund) throw new Error(`${spec.key}: fund creation event missing`);
      const known = await db.query("SELECT 1 FROM drafts WHERE fund_address=$1", [
        fund.toLowerCase(),
      ]);
      if (!known.rows[0]) {
        const id = randomUUID();
        await db.query(
          `INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address,transaction_hash,
             large_spend_bps,large_threshold,timelock,veto_threshold,template,theme,factory_address,fund_kind,goal_amount,goal_deadline)
           VALUES($1,$2,$3,$4,$5,86400,$6,$7,$8,$9,$10,$11,$12,$13,$14,'shared',$15,$16)`,
          [
            id,
            creator.address.toLowerCase(),
            spec.name,
            spec.description,
            spec.threshold,
            fund.toLowerCase(),
            receipt.transactionHash,
            policy.largeSpendBps,
            policy.largeThreshold,
            policy.timelock,
            policy.vetoThreshold,
            spec.template,
            spec.theme,
            sharedFactory.toLowerCase(),
            spec.goal === undefined ? null : tUSD(spec.goal).toString(),
            spec.goal === undefined ? null : new Date(Date.now() + 30 * 86400_000).toISOString(),
          ],
        );
        for (const address of members)
          await db.query(
            "INSERT INTO draft_members(id,draft_id,address,display_name,accepted_at) SELECT gen_random_uuid(),$1,$2,display_name,now() FROM users WHERE address=$2 ON CONFLICT DO NOTHING",
            [id, address.toLowerCase()],
          );
      }
      return fund;
    }

    /** R-76: each spend has a request, a linked proposal, two approvals, execution and a receipt. */
    async function spend(spec: DemoNewFund, fund: Address) {
      const creator = await seedAccount(spec.creator);
      const second = await seedAccount(spec.members.find((m) => m !== spec.creator) ?? -1);
      const ids: { id: bigint; requestId: string; index: number }[] = [];
      for (const [index, item] of spec.spends.entries()) {
        const existing = (
          await db.query<{ id: string; digest: Hex }>(
            "SELECT id,digest FROM funding_requests WHERE fund_address=$1 AND title=$2",
            [fund.toLowerCase(), item.title],
          )
        ).rows[0];
        const row = {
          id: existing?.id ?? randomUUID(),
          fund_address: fund.toLowerCase(),
          creator: creator.address.toLowerCase(),
          title: item.title,
          details: item.details,
          recipient: seedAddress(item.recipient).toLowerCase(),
          amount: tUSD(item.amount).toString(),
          version: 1,
        };
        const digest = existing?.digest ?? fundingRequestDigest(row);
        if (!existing)
          await db.query(
            "INSERT INTO funding_requests(id,fund_address,creator,title,details,recipient,amount,digest,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'ready')",
            [
              row.id,
              row.fund_address,
              row.creator,
              row.title,
              row.details,
              row.recipient,
              row.amount,
              digest,
            ],
          );
        const receipt = await send(
          `${spec.key}-spend-${index}-propose`,
          creator,
          fund,
          encodeFunctionData({
            abi: sharedFundAbi,
            functionName: "createRequestProposal",
            args: [seedAddress(item.recipient), tUSD(item.amount), item.title, digest],
          }),
        );
        const [id] = decodeAll(receipt, fund, (log: { data: Hex; topics: [Hex] }) => {
          const event = decodeEventLog({ abi: sharedFundAbi, data: log.data, topics: log.topics });
          if (event.eventName !== "ProposalCreated") throw new Error("Other event");
          return (event.args as { id: bigint }).id;
        });
        if (id === undefined) throw new Error(`${spec.key}: proposal event missing`);
        await db.query(
          "UPDATE funding_requests SET status='linked',proposal_id=$2,updated_at=now() WHERE id=$1",
          [row.id, id.toString()],
        );
        for (const [voter, who] of [
          [creator, "a"],
          [second, "b"],
        ] as const)
          await send(
            `${spec.key}-spend-${index}-vote-${who}`,
            voter,
            fund,
            encodeFunctionData({ abi: sharedFundAbi, functionName: "vote", args: [id, true] }),
          );
        ids.push({ id, requestId: row.id, index });
      }
      // Wait out the timelock in real time; moving Anvil's clock would put every countdown off.
      for (const { id } of ids) {
        const proposal = await client.readContract({
          address: fund,
          abi: sharedFundAbi,
          functionName: "getProposal",
          args: [id],
        });
        status(`Waiting for ${spec.name} payments to become executable`);
        while (Date.now() / 1000 < Number(proposal.executableAt) + 1) await sleep(1000);
      }
      // Gas is estimated on the latest block, which may predate the end of the wait.
      await rpc({ method: "evm_mine", params: [] });
      for (const { id, requestId, index } of ids) {
        const item = spec.spends[index];
        if (!item) continue;
        await send(
          `${spec.key}-spend-${index}-execute`,
          creator,
          fund,
          encodeFunctionData({ abi: sharedFundAbi, functionName: "execute", args: [id] }),
        );
        const data = Buffer.from(item.receipt, "utf8");
        const digest = `0x${createHash("sha256").update(data).digest("hex")}` as Hex;
        await db.query(
          "INSERT INTO evidence(fund_address,digest,file_name,mime_type,size,data,uploaded_by) VALUES($1,$2,$3,'text/plain',$4,$5,$6) ON CONFLICT DO NOTHING",
          [
            fund.toLowerCase(),
            digest,
            `bien-nhan-mau-${index + 1}.txt`,
            data.length,
            data,
            creator.address.toLowerCase(),
          ],
        );
        await send(
          `${spec.key}-spend-${index}-evidence`,
          creator,
          fund,
          encodeFunctionData({
            abi: sharedFundAbi,
            functionName: "attachEvidence",
            args: [id, digest, "Biên nhận mẫu (dữ liệu demo)"],
          }),
        );
        await db.query("UPDATE funding_requests SET result=$2,updated_at=now() WHERE id=$1", [
          requestId,
          item.outcome,
        ]);
      }
    }

    // The six old club funds keep template `club` and only get a theme (05-app.md §4.4).
    for (const fund of manifest.funds)
      await db.query("UPDATE drafts SET theme=$2 WHERE id=$1 AND theme='community'", [
        fund.id,
        legacySeedTheme(fund.name),
      ]);
    status("complete", {
      member: username,
      created,
      qd1Recipient: {
        username: manifest.accounts[plan.qd1Recipient]?.username,
        address: seedAddress(plan.qd1Recipient),
      },
      notes,
    });
    unlinkSync(pending);
    wallets.clear();
    return "complete";
  } catch (error) {
    status("failed", {
      // The database can fail with a plain object, which String() would print as [object Object].
      message: (error instanceof Error
        ? error.message
        : inspect(error, { depth: 1, breakLength: Infinity })
      ).slice(0, 400),
      help: "Existing data is kept. Fix the cause and restart the demo; finished steps are not repeated.",
    });
    return "failed";
  }
}
