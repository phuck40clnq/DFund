import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { resolve } from "node:path";
import { fundThemeCodes } from "@dfund/shared";

type Result<T> = { rows: T[] };
export type QueryClient = {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<Result<T>>;
};

const local = process.env.DEMO_LOCAL === "1";
const embedded = local
  ? new PGlite(process.env.DEMO_DATA_DIR ?? resolve(import.meta.dirname, "../../../.demo/pgdata"))
  : null;
const pool =
  !local && process.env.DATABASE_URL
    ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
    : null;
if (!embedded && !pool) throw new Error("DATABASE_URL is required outside local demo mode");

export const db: QueryClient = {
  async query<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params?: unknown[]) {
    if (embedded) return embedded.query<T>(sql, params);
    if (!pool) throw new Error("PostgreSQL pool is unavailable");
    return pool.query<T>(sql, params);
  },
};

export async function transaction<T>(work: (client: QueryClient) => Promise<T>): Promise<T> {
  if (embedded) return embedded.transaction((client) => work(client));
  if (!pool) throw new Error("PostgreSQL pool is unavailable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeDatabase() {
  const themeList = fundThemeCodes.map((code) => `'${code}'`).join(",");
  const schema = `
    CREATE TABLE IF NOT EXISTS users (address text PRIMARY KEY, display_name text NOT NULL);
    CREATE TABLE IF NOT EXISTS challenges (address text PRIMARY KEY, nonce text NOT NULL, expires_at timestamptz NOT NULL);
    -- plan-1112 A2/A3 (04-wallet-auth.md §7.2): each challenge has one purpose and keeps the exact message.
    ALTER TABLE challenges ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'test-wallet';
    ALTER TABLE challenges ADD COLUMN IF NOT EXISTS username text;
    ALTER TABLE challenges ADD COLUMN IF NOT EXISTS message text;
    ALTER TABLE challenges DROP CONSTRAINT IF EXISTS challenges_purpose_check;
    ALTER TABLE challenges ADD CONSTRAINT challenges_purpose_check
      CHECK (purpose IN ('test-wallet','register','login','wallet-register','google'));
    -- Lane 1: keyed by nonce, so a new challenge never replaces another one for the same wallet.
    ALTER TABLE challenges DROP CONSTRAINT IF EXISTS challenges_pkey;
    ALTER TABLE challenges ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT clock_timestamp();
    CREATE UNIQUE INDEX IF NOT EXISTS challenges_nonce_key ON challenges(nonce);
    CREATE INDEX IF NOT EXISTS challenges_address_purpose ON challenges(address, purpose);
    CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, address text NOT NULL REFERENCES users(address), expires_at timestamptz NOT NULL);
    -- plan-1112 (04-wallet-auth.md §7.1 #5–6): a 'wallet' session comes only from a wallet sign-in that says so,
    -- so the column has no default and every INSERT names its provider. Sessions of unknown origin are signed out
    -- once: rows from before this column, and rows the old DEFAULT 'wallet' filled in (while that default exists).
    BEGIN;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS auth_provider text;
    DELETE FROM sessions
     WHERE auth_provider IS NULL
        OR (auth_provider = 'wallet' AND EXISTS (
             SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'sessions'
                AND column_name = 'auth_provider' AND column_default IS NOT NULL));
    ALTER TABLE sessions ALTER COLUMN auth_provider DROP DEFAULT;
    ALTER TABLE sessions ALTER COLUMN auth_provider SET NOT NULL;
    COMMIT;
    CREATE TABLE IF NOT EXISTS password_accounts (
      username text PRIMARY KEY, address text UNIQUE NOT NULL REFERENCES users(address),
      salt text NOT NULL, password_hash text NOT NULL, wallet_cipher text NOT NULL,
      wallet_iv text NOT NULL, wallet_tag text NOT NULL
    );
    -- plan-1112 A2 (04-wallet-auth.md §2.4): store SHA-256(authKey), never authKey itself. Version 1 rows
    -- hold the raw value and are hashed exactly once; with no default left, every INSERT must say its version.
    BEGIN;
    ALTER TABLE password_accounts ADD COLUMN IF NOT EXISTS hash_version smallint NOT NULL DEFAULT 1;
    ALTER TABLE password_accounts ADD COLUMN IF NOT EXISTS key_seen_by_server boolean NOT NULL DEFAULT true;
    UPDATE password_accounts
       SET password_hash = encode(sha256(decode(password_hash, 'hex')), 'hex'), hash_version = 2
     WHERE hash_version = 1;
    ALTER TABLE password_accounts ALTER COLUMN hash_version DROP DEFAULT;
    COMMIT;
    -- A6: a MetaMask-only account's username. A name is unique across both kinds: writers lock it, then check the view.
    CREATE TABLE IF NOT EXISTS wallet_usernames (
      username text PRIMARY KEY CHECK (username ~ '^[a-z0-9_]{3,30}$'),
      address text UNIQUE NOT NULL REFERENCES users(address), created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE OR REPLACE VIEW account_usernames AS
      SELECT username, address FROM password_accounts UNION ALL SELECT username, address FROM wallet_usernames;
    -- ADR-013 (plan-1112, PROPOSED): a Google account opens a session for one DFund account; never a key.
    CREATE TABLE IF NOT EXISTS google_identities (
      sub text PRIMARY KEY, address text UNIQUE NOT NULL REFERENCES users(address),
      email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS friendships (
      id uuid PRIMARY KEY, sender text NOT NULL REFERENCES users(address),
      recipient text NOT NULL REFERENCES users(address),
      accepted_at timestamptz, CHECK (sender <> recipient)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair
      ON friendships (LEAST(sender, recipient), GREATEST(sender, recipient));
    CREATE INDEX IF NOT EXISTS friendships_by_sender ON friendships(sender);
    CREATE INDEX IF NOT EXISTS friendships_by_recipient ON friendships(recipient);
    CREATE TABLE IF NOT EXISTS drafts (
      id uuid PRIMARY KEY, owner_address text NOT NULL REFERENCES users(address), name text NOT NULL,
      description text NOT NULL, threshold integer NOT NULL, voting_duration integer NOT NULL,
      fund_address text UNIQUE, transaction_hash text, created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS activation_token_hash text;
    CREATE TABLE IF NOT EXISTS draft_members (
      id uuid PRIMARY KEY, draft_id uuid NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
      address text, display_name text, invite_token uuid UNIQUE, accepted_at timestamptz,
      UNIQUE(draft_id, address)
    );
    CREATE TABLE IF NOT EXISTS fund_community_members (
      draft_id uuid NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
      address text NOT NULL REFERENCES users(address), PRIMARY KEY(draft_id,address)
    );
    CREATE TABLE IF NOT EXISTS fund_friend_invites (
      id uuid PRIMARY KEY, draft_id uuid NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
      inviter text NOT NULL REFERENCES users(address), recipient text NOT NULL REFERENCES users(address),
      expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', UNIQUE(draft_id,recipient)
    );
    CREATE INDEX IF NOT EXISTS fund_friend_invites_by_recipient ON fund_friend_invites(recipient);
    ALTER TABLE fund_friend_invites ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member';
    CREATE TABLE IF NOT EXISTS fund_event_cursor (
      fund_address text PRIMARY KEY, last_block bigint NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fund_events (
      fund_address text NOT NULL, block_number bigint NOT NULL, block_hash text NOT NULL,
      transaction_hash text NOT NULL, log_index integer NOT NULL, event_name text NOT NULL,
      args jsonb NOT NULL, PRIMARY KEY(fund_address, transaction_hash, log_index)
    );
    CREATE INDEX IF NOT EXISTS fund_events_by_block ON fund_events(fund_address, block_number DESC, log_index DESC);
    ALTER TABLE fund_events ADD COLUMN IF NOT EXISTS block_time timestamptz;
    CREATE TABLE IF NOT EXISTS evidence (
      fund_address text NOT NULL, digest text NOT NULL, file_name text NOT NULL, mime_type text NOT NULL,
      size integer NOT NULL, data bytea NOT NULL, uploaded_by text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(fund_address, digest)
    );
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS large_spend_bps integer NOT NULL DEFAULT 0;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS large_threshold integer NOT NULL DEFAULT 0;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS timelock integer NOT NULL DEFAULT 0;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS veto_threshold integer NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
    CREATE UNIQUE INDEX IF NOT EXISTS users_id ON users(id);
    CREATE TABLE IF NOT EXISTS organizations (
      id uuid PRIMARY KEY, name text NOT NULL, description text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS organization_members (
      organization_id uuid NOT NULL REFERENCES organizations(id), address text NOT NULL REFERENCES users(address),
      role text NOT NULL CHECK (role IN ('admin','member')), joined_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(organization_id,address)
    );
    CREATE TABLE IF NOT EXISTS organization_invites (
      token uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id),
      expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', accepted_by text REFERENCES users(address)
    );
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES organizations(id);
    CREATE TABLE IF NOT EXISTS test_payments (
      id uuid PRIMARY KEY, payment_key uuid UNIQUE NOT NULL, address text NOT NULL REFERENCES users(address),
      amount integer NOT NULL CHECK(amount BETWEEN 1 AND 1000), scenario text NOT NULL, status text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    -- ADR-014 #5: one test-ETH drip per account; network_key is a keyed hash, never an IP.
    CREATE TABLE IF NOT EXISTS test_gas_drips (
      address text PRIMARY KEY REFERENCES users(address), network_key text NOT NULL,
      status text NOT NULL CHECK (status IN ('sending','sent')), amount text NOT NULL,
      transaction_hash text, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS funding_requests (
      id uuid PRIMARY KEY, fund_address text NOT NULL, creator text NOT NULL REFERENCES users(address),
      title text NOT NULL, details text NOT NULL, amount text NOT NULL, recipient text NOT NULL,
      version integer NOT NULL DEFAULT 1, digest text NOT NULL,
      status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','changes_requested','ready','declined','linked')),
      review_note text NOT NULL DEFAULT '', proposal_id text, result text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(fund_address,proposal_id)
    );
    CREATE INDEX IF NOT EXISTS funding_requests_by_fund ON funding_requests(fund_address,created_at DESC);
    CREATE TABLE IF NOT EXISTS request_comments (
      id uuid PRIMARY KEY, request_id uuid NOT NULL REFERENCES funding_requests(id), author text NOT NULL REFERENCES users(address),
      body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
    -- plan-1112 (05-app.md §3): template, theme, contract kind, contribution goal, notifications.
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT 'club';
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'community';
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS factory_address text;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS fund_kind text;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS goal_amount numeric(78,0);
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS goal_deadline timestamptz;
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS goal_updated_by text REFERENCES users(address);
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS goal_updated_at timestamptz;
    ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_template_check;
    ALTER TABLE drafts ADD CONSTRAINT drafts_template_check CHECK (template IN ('friends','club'));
    ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_theme_check;
    ALTER TABLE drafts ADD CONSTRAINT drafts_theme_check CHECK (theme IN (${themeList}));
    ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_fund_kind_check;
    ALTER TABLE drafts ADD CONSTRAINT drafts_fund_kind_check CHECK (fund_kind IN ('shared','legacy'));
    -- 05-app SC-02: the suggested level the rules came from, so the page sizes it to the real
    -- member count. NULL: the creator set the rules by hand (or the draft predates this column).
    ALTER TABLE drafts ADD COLUMN IF NOT EXISTS policy_preset text;
    ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_policy_preset_check;
    ALTER TABLE drafts ADD CONSTRAINT drafts_policy_preset_check
      CHECK (policy_preset IN ('simple','balanced','strict','demo'));
    ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_goal_check;
    ALTER TABLE drafts ADD CONSTRAINT drafts_goal_check
      CHECK ((goal_amount IS NULL) = (goal_deadline IS NULL) AND (goal_amount IS NULL OR goal_amount > 0));
    UPDATE drafts SET fund_kind = 'legacy' WHERE fund_address IS NOT NULL AND fund_kind IS NULL;
    CREATE TABLE IF NOT EXISTS notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient text NOT NULL REFERENCES users(address),
      sender text REFERENCES users(address), fund_address text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('reminder','N-01','N-03','N-04','N-08')),
      proposal_id numeric(78,0), subject text, dedupe_key text UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS notifications_by_recipient ON notifications(recipient, created_at DESC);
    CREATE INDEX IF NOT EXISTS notifications_reminder_window
      ON notifications(fund_address, sender, recipient, created_at DESC);
  `;
  if (embedded) await embedded.exec(schema);
  else if (pool) await pool.query(schema);
}

export async function closeDatabase() {
  if (embedded) await embedded.close();
  if (pool) await pool.end();
}
