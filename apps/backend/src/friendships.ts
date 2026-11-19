import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { db } from "./db.js";
import { bodyOf, ClientError, createRateLimiter, requireAddress, uuidOf } from "./helpers.js";
import { usernameOf } from "./passwords.js";

async function findAccount(username: string) {
  const { rows } = await db.query<{ address: string; displayName: string }>(
    `SELECT u.address, u.display_name AS "displayName"
       FROM password_accounts p JOIN users u ON u.address=p.address
      WHERE p.username=$1`,
    [username],
  );
  return rows[0];
}

export function registerFriendshipRoutes(app: FastifyInstance) {
  const allowLookup = createRateLimiter(30, 60_000);
  const allowRequest = createRateLimiter(15, 60_000);

  app.get("/friendships", async (request, reply) => {
    const user = (await requireAddress(request)).toLowerCase();
    const { rows } = await db.query(
      `SELECT f.id, p.username, u.display_name AS "displayName",
              CASE WHEN f.accepted_at IS NOT NULL THEN 'friend'
                   WHEN f.sender=$1 THEN 'outgoing' ELSE 'incoming' END AS status
         FROM friendships f
         JOIN users u ON u.address=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
         LEFT JOIN password_accounts p ON p.address=u.address
        WHERE f.sender=$1 OR f.recipient=$1
        ORDER BY lower(u.display_name), f.id`,
      [user],
    );
    reply.header("Cache-Control", "no-store");
    return { relationships: rows };
  });

  app.get<{ Querystring: { username?: string } }>("/friendships/search", async (request, reply) => {
    const user = (await requireAddress(request)).toLowerCase();
    const username = usernameOf(request.query.username);
    if (!allowLookup(user)) throw new ClientError("Too many searches. Try again in a minute.", 429);
    const account = await findAccount(username);
    reply.header("Cache-Control", "no-store");
    return {
      person:
        account && account.address !== user ? { username, displayName: account.displayName } : null,
    };
  });

  app.post("/friendships", async (request) => {
    const user = (await requireAddress(request)).toLowerCase();
    const username = usernameOf(bodyOf(request).username);
    if (!allowRequest(user))
      throw new ClientError("Too many requests. Try again in a minute.", 429);
    const account = await findAccount(username);
    if (!account) throw new ClientError("User not found.", 404);
    if (account.address === user)
      throw new ClientError("You cannot send yourself a friend request.");
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO friendships(id, sender, recipient) VALUES($1,$2,$3)
       ON CONFLICT DO NOTHING RETURNING id`,
      [randomUUID(), user, account.address],
    );
    const [created] = rows;
    if (!created) throw new ClientError("You are already friends or have a pending request.", 409);
    return created;
  });

  app.patch<{ Params: { id: string } }>("/friendships/:id", async (request) => {
    const user = (await requireAddress(request)).toLowerCase();
    const unavailable = "This friendship or request is no longer available.";
    const id = uuidOf(request.params.id, unavailable);
    const { action } = bodyOf(request);
    let sql: string;
    switch (action) {
      case "accept":
        sql =
          "UPDATE friendships SET accepted_at=now() WHERE id=$1 AND recipient=$2 AND accepted_at IS NULL";
        break;
      case "decline":
        sql = "DELETE FROM friendships WHERE id=$1 AND recipient=$2 AND accepted_at IS NULL";
        break;
      case "cancel":
        sql = "DELETE FROM friendships WHERE id=$1 AND sender=$2 AND accepted_at IS NULL";
        break;
      case "remove":
        sql =
          "DELETE FROM friendships WHERE id=$1 AND (sender=$2 OR recipient=$2) AND accepted_at IS NOT NULL";
        break;
      default:
        throw new ClientError("Choose a valid friendship action.");
    }
    const { rows } = await db.query(`${sql} RETURNING id`, [id, user]);
    if (!rows.length) throw new ClientError(unavailable, 404);
    return { ok: true };
  });
}
