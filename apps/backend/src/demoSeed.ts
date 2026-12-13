import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import { mnemonicToAccount, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { factoryAbi, fundAbi, tokenAbi } from "@dfund/shared";
import { db, transaction } from "./db.js";
import { authKeyHash, unlockWallet } from "./passwords.js";
import { seedTransaction } from "./seedTransaction.js";
import {
  legacySeedTheme,
  localDeploymentFile,
  localRpcUrl,
  seedDirectory,
  seedDonationKey,
  seedTokenAmount,
  totalSeedDonations,
  validateSeedManifest,
  type DemoSeedManifest,
} from "./demoSeedPlan.js";

export const creditAbi = [
  {
    type: "function",
    name: "issuer",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "credit",
    stateMutability: "nonpayable",
    inputs: [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
    outputs: [],
  },
] as const;
type SeedSigner = PrivateKeyAccount | ReturnType<typeof mnemonicToAccount>;

export async function applyPendingDemoSeed(log: (message: string) => void) {
  const directory = seedDirectory();
  const pending = resolve(directory, "request.json");
  if (process.env.DEMO_LOCAL !== "1" || !existsSync(pending)) return;
  const statusFile = resolve(directory, "status.json");
  const status = (stage: string, details: Record<string, unknown> = {}) => {
    writeFileSync(
      statusFile,
      JSON.stringify({ stage, updatedAt: new Date().toISOString(), ...details }, null, 2) + "\n",
    );
    log(`Demo dataset: ${stage}`);
  };
  try {
    const manifest = JSON.parse(
      readFileSync(resolve(directory, "manifest.json"), "utf8"),
    ) as DemoSeedManifest;
    validateSeedManifest(manifest);
    if (JSON.parse(readFileSync(pending, "utf8")).batchId !== manifest.batchId)
      throw new Error("Seed batch does not match request");
    const transport = http(localRpcUrl(), { timeout: 10_000, retryCount: 0 });
    const client = createPublicClient({
      chain: foundry,
      transport,
      pollingInterval: 100,
      cacheTime: 0,
    });
    if ((await client.getChainId()) !== 31337) throw new Error("Seed requires local Anvil");
    const deployment = JSON.parse(readFileSync(localDeploymentFile(), "utf8")) as {
      factoryAddress: Address;
      tokenAddress: Address;
    };
    if (process.env.FACTORY_ADDRESS?.toLowerCase() !== deployment.factoryAddress.toLowerCase())
      throw new Error("Seed factory does not match backend");
    const token = await client.readContract({
      address: deployment.factoryAddress,
      abi: factoryAbi,
      functionName: "token",
    });
    if (token.toLowerCase() !== deployment.tokenAddress.toLowerCase())
      throw new Error("Seed token mismatch");
    const issuer = mnemonicToAccount(
      "test test test test test test test test test test test junk",
      { addressIndex: 9 },
    );
    if (
      (
        await client.readContract({ address: token, abi: creditAbi, functionName: "issuer" })
      ).toLowerCase() !== issuer.address.toLowerCase()
    )
      throw new Error("Seed token issuer is not the local fixture issuer");
    await db.query(
      "CREATE TABLE IF NOT EXISTS demo_seed_operations(batch_id uuid NOT NULL, operation text NOT NULL, transaction_hash text NOT NULL, raw_transaction text NOT NULL, PRIMARY KEY(batch_id,operation))",
    );

    async function send(operation: string, account: SeedSigner, to: Address, data: Hex) {
      return seedTransaction({
        sql: db,
        batchId: manifest.batchId,
        operation,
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

    status("Creating 100 accounts");
    // Check every collision before adding any accounts; never replace an existing identity.
    for (const account of manifest.accounts) {
      const existing = await db.query<{ address: string }>(
        "SELECT address FROM account_usernames WHERE username=$1",
        [account.username],
      );
      if (existing.rows[0] && existing.rows[0].address !== account.address)
        throw new Error(`Username already belongs to another account: ${account.username}`);
    }
    await transaction(async (sql) => {
      for (const account of manifest.accounts) {
        await sql.query(
          "INSERT INTO users(address,display_name) VALUES($1,$2) ON CONFLICT DO NOTHING",
          [account.address, account.username],
        );
        // The manifest keeps the raw authKey; the database keeps only its SHA-256 (plan-1112 A2).
        // The server opened these keys while seeding, which `key_seen_by_server` records (R-66).
        await sql.query(
          "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,key_seen_by_server,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,$3,$4,2,true,$5,$6,$7) ON CONFLICT DO NOTHING",
          [
            account.username,
            account.address,
            account.salt,
            authKeyHash(Buffer.from(account.password_hash, "hex")),
            account.wallet_cipher,
            account.wallet_iv,
            account.wallet_tag,
          ],
        );
      }
    });
    const wallets = new Map<number, PrivateKeyAccount>();
    async function accountAt(index: number) {
      const cached = wallets.get(index);
      if (cached) return cached;
      const row = manifest.accounts[index];
      if (!row) throw new Error("Seed account missing");
      const account = privateKeyToAccount((await unlockWallet(row.password, row)) as Hex);
      if (account.address.toLowerCase() !== row.address) throw new Error("Seed wallet mismatch");
      if ((await client.getBalance({ address: account.address })) < 10n ** 15n) {
        await (
          client.request as (input: { method: string; params: unknown[] }) => Promise<unknown>
        )({ method: "anvil_setBalance", params: [account.address, "0x16345785d8a0000"] });
      }
      wallets.set(index, account);
      return account;
    }
    const owner = await accountAt(0);
    status("Creating six organizations and funds");
    const funds: {
      name: string;
      address: Address;
      members: number;
      approvers: number;
      contributors: number;
      transactions: number;
      contribution: number;
    }[] = [];
    for (const [index, fund] of manifest.funds.entries()) {
      const threshold = Math.floor(fund.approvers / 2) + 1;
      const policy =
        fund.approvers >= 7
          ? {
              largeSpendBps: 2500,
              largeThreshold: Math.ceil(fund.approvers * 0.8),
              timelock: fund.approvers >= 20 ? 3600 : 120,
              vetoThreshold: Math.ceil(fund.approvers / 4),
            }
          : { largeSpendBps: 0, largeThreshold: 0, timelock: 0, vetoThreshold: 0 };
      const members = manifest.accounts
        .slice(0, fund.approvers)
        .map((account) => account.address as Address);
      const receipt = await send(
        `fund-${index}`,
        owner,
        deployment.factoryAddress,
        encodeFunctionData({
          abi: factoryAbi,
          functionName: "createFund",
          args: [fund.name, members, BigInt(threshold), 86400n, policy],
        }),
      );
      let address: Address | undefined;
      for (const event of receipt.logs) {
        if (event.address.toLowerCase() !== deployment.factoryAddress.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({
            abi: factoryAbi,
            data: event.data,
            topics: event.topics,
          });
          if (
            decoded.eventName === "FundCreated" &&
            decoded.args.creator.toLowerCase() === owner.address.toLowerCase() &&
            decoded.args.name === fund.name
          )
            address = decoded.args.fund;
        } catch {
          /* Other events. */
        }
      }
      if (!address) throw new Error("Seed fund creation event missing");
      await transaction(async (sql) => {
        await sql.query(
          "INSERT INTO organizations(id,name,description) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [
            fund.organizationId,
            fund.name + " Community",
            "Synthetic classroom demo data. Test tokens only.",
          ],
        );
        for (const account of manifest.accounts.slice(0, fund.members)) {
          await sql.query(
            "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
            [fund.organizationId, account.address, account.index === 0 ? "admin" : "member"],
          );
        }
        await sql.query(
          "INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address,transaction_hash,organization_id,large_spend_bps,large_threshold,timelock,veto_threshold,template,theme,factory_address,fund_kind) VALUES($1,$2,$3,$4,$5,86400,$6,$7,$8,$9,$10,$11,$12,'club',$13,$14,'legacy') ON CONFLICT DO NOTHING",
          [
            fund.id,
            owner.address.toLowerCase(),
            fund.name,
            "Synthetic classroom fund with varied member participation and donations.",
            threshold,
            address.toLowerCase(),
            receipt.transactionHash,
            fund.organizationId,
            policy.largeSpendBps,
            policy.largeThreshold,
            policy.timelock,
            policy.vetoThreshold,
            legacySeedTheme(fund.name),
            deployment.factoryAddress.toLowerCase(),
          ],
        );
        for (const account of manifest.accounts.slice(0, fund.approvers)) {
          await sql.query(
            "INSERT INTO draft_members(id,draft_id,address,display_name,accepted_at) VALUES(gen_random_uuid(),$1,$2,$3,now()) ON CONFLICT DO NOTHING",
            [fund.id, account.address, account.username],
          );
        }
      });
      funds.push({
        name: fund.name,
        address,
        members: fund.members,
        approvers: fund.approvers,
        contributors: new Set(fund.donations.map((d) => d.account)).size,
        transactions: fund.donations.length,
        contribution: totalSeedDonations(fund.donations),
      });
    }
    status("Issuing local test tokens");
    for (let index = 0; index < 90; index++) {
      let remaining = manifest.funds
        .flatMap((f) => f.donations)
        .filter((d) => d.account === index && d.id === undefined)
        .reduce((sum, d) => sum + d.amount, 100);
      const account = await accountAt(index);
      let chunk = 0;
      while (remaining > 0) {
        const amount = Math.min(remaining, 1000);
        const key = `credit-${index}-${chunk++}`;
        await send(
          key,
          issuer,
          token,
          encodeFunctionData({
            abi: creditAbi,
            functionName: "credit",
            args: [
              keccak256(stringToHex(manifest.batchId + key)),
              account.address,
              BigInt(amount) * 1000000n,
            ],
          }),
        );
        remaining -= amount;
      }
    }
    for (const batch of manifest.creditBatches ?? []) {
      status(`Issuing test tokens for ${batch.id}`);
      for (const credit of batch.amounts) {
        let remaining = seedTokenAmount(credit.amount);
        const recipient = await accountAt(credit.account);
        let chunk = 0;
        while (remaining > 0n) {
          const amount = remaining > 1000000000n ? 1000000000n : remaining;
          const key = `credit-${batch.id}-${credit.account}-${chunk++}`;
          await send(
            key,
            issuer,
            token,
            encodeFunctionData({
              abi: creditAbi,
              functionName: "credit",
              args: [keccak256(stringToHex(manifest.batchId + key)), recipient.address, amount],
            }),
          );
          remaining -= amount;
        }
      }
    }
    let donations = 0;
    for (const [fundIndex, fund] of manifest.funds.entries()) {
      const target = funds[fundIndex];
      if (!target) throw new Error("Seed fund missing");
      status(`Contributing to ${fund.name}`, { donations });
      for (const donation of fund.donations) {
        const donor = await accountAt(donation.account);
        const amount = seedTokenAmount(donation.amount);
        const operation = seedDonationKey(fundIndex, donation);
        await send(
          `approve-${operation}`,
          donor,
          token,
          encodeFunctionData({
            abi: tokenAbi,
            functionName: "approve",
            args: [target.address, amount],
          }),
        );
        await send(
          `donate-${operation}`,
          donor,
          target.address,
          encodeFunctionData({ abi: fundAbi, functionName: "contribute", args: [amount] }),
        );
        donations++;
      }
      const total = await client.readContract({
        address: target.address,
        abi: fundAbi,
        functionName: "totalContributions",
      });
      if (total < seedTokenAmount(target.contribution))
        throw new Error("Seed fund contribution check failed");
    }
    const imported = await db.query<{ count: string }>(
      "SELECT count(*) FROM password_accounts WHERE username=ANY($1::text[])",
      [manifest.accounts.map((account) => account.username)],
    );
    if (Number(imported.rows[0]?.count) !== 100) throw new Error("Seed account count check failed");
    status("complete", {
      batchId: manifest.batchId,
      activities: (manifest.creditBatches ?? []).map((batch) => batch.id),
      accounts: 100,
      organizations: 6,
      funds,
      donations,
    });
    unlinkSync(pending);
    wallets.clear();
  } catch {
    status("failed", {
      message:
        "Import stopped. Existing data and transaction progress are preserved. Restart to retry; check local RPC, factory, issuer and username conflicts.",
    });
  }
}
