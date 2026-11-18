import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { db, transaction } from "./db.js";
import { fundMemberCountSql } from "./membership.js";
import { ClientError, bodyOf, requireAddress, textOf, uuidOf } from "./helpers.js";

export async function organizationRole(id: string, address: string) {
  const result = await db.query<{ role: string }>(
    "SELECT role FROM organization_members WHERE organization_id=$1 AND address=$2",
    [id, address.toLowerCase()],
  );
  if (!result.rows[0]) throw new ClientError("You do not have access to this organization", 403);
  return result.rows[0].role;
}

export function registerOrganizationRoutes(app: FastifyInstance) {
  app.get("/organizations", async (request) => {
    const user = await requireAddress(request);
    return {
      organizations: (
        await db.query(
          "SELECT o.*, m.role, (SELECT count(*) FROM organization_members x WHERE x.organization_id=o.id) AS member_count FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE m.address=$1 ORDER BY o.created_at DESC",
          [user.toLowerCase()],
        )
      ).rows,
    };
  });
  app.post("/organizations", async (request) => {
    const user = await requireAddress(request),
      body = bodyOf(request),
      id = randomUUID();
    const name = textOf(body.name, 2, 80, "Organization name"),
      description = textOf(body.description, 2, 500, "Description");
    await transaction(async (client) => {
      await client.query("INSERT INTO organizations(id,name,description) VALUES($1,$2,$3)", [
        id,
        name,
        description,
      ]);
      await client.query(
        "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'admin')",
        [id, user.toLowerCase()],
      );
    });
    return { id };
  });
  app.get<{ Params: { id: string } }>("/organizations/:id", async (request) => {
    const user = await requireAddress(request),
      id = uuidOf(request.params.id, "Organization not found");
    const role = await organizationRole(id, user);
    const [organization, members, funds] = await Promise.all([
      db.query("SELECT * FROM organizations WHERE id=$1", [id]),
      db.query(
        "SELECT m.address,m.role,u.display_name FROM organization_members m JOIN users u ON u.address=m.address WHERE m.organization_id=$1 ORDER BY m.joined_at",
        [id],
      ),
      db.query(
        `SELECT d.id,d.name,d.description,d.fund_address,${fundMemberCountSql} FROM drafts d WHERE d.organization_id=$1 AND (d.fund_address IS NOT NULL OR d.owner_address=$2) ORDER BY d.created_at DESC`,
        [id, user.toLowerCase()],
      ),
    ]);
    return { organization: organization.rows[0], role, members: members.rows, funds: funds.rows };
  });
  app.post<{ Params: { id: string } }>("/organizations/:id/invites", async (request) => {
    const user = await requireAddress(request),
      id = uuidOf(request.params.id, "Organization not found");
    if ((await organizationRole(id, user)) !== "admin")
      throw new ClientError("Only organization admins can invite members", 403);
    const token = randomUUID();
    await db.query("INSERT INTO organization_invites(token,organization_id) VALUES($1,$2)", [
      token,
      id,
    ]);
    return { token };
  });
  app.post<{ Params: { token: string } }>(
    "/organization-invites/:token/accept",
    async (request) => {
      const user = await requireAddress(request),
        token = uuidOf(request.params.token, "Invite not found");
      return transaction(async (client) => {
        const result = await client.query<{ organization_id: string }>(
          "UPDATE organization_invites SET accepted_by=$2 WHERE token=$1 AND accepted_by IS NULL AND expires_at>now() RETURNING organization_id",
          [token, user.toLowerCase()],
        );
        if (!result.rows[0])
          throw new ClientError("This invite has expired or has already been used", 400);
        const id = result.rows[0].organization_id;
        await client.query(
          "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'member') ON CONFLICT DO NOTHING",
          [id, user.toLowerCase()],
        );
        return { organizationId: id };
      });
    },
  );
}
