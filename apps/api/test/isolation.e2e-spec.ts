import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { hash as argonHash } from "@node-rs/argon2";
import { prisma, WorkspaceRole } from "@shl/database";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/all-exceptions.filter";

// Proves the inviolable rule: a user who may access only Client A can never read
// Client B's data, and cannot perform admin-only actions. This test must stay.
describe("Multi-tenant isolation (e2e)", () => {
  let app: INestApplication;
  const stamp = Date.now();
  const ownerEmail = `owner_${stamp}@teste.dev`;
  const limitedEmail = `limited_${stamp}@teste.dev`;
  const password = "senha12345";

  let ownerToken = "";
  let limitedToken = "";
  let clientAId = "";
  let clientBId = "";
  let ownerUserId = "";
  let limitedUserId = "";

  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    const workspace = await prisma.workspace.findUniqueOrThrow({
      where: { slug: "default" },
    });
    const passwordHash = await argonHash(password);

    // OWNER user.
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        name: "Owner",
        passwordHash,
        workspaceMemberships: {
          create: { workspaceId: workspace.id, role: WorkspaceRole.OWNER },
        },
      },
    });
    ownerUserId = owner.id;

    // EDITOR user, limited to Client A only.
    const limited = await prisma.user.create({
      data: {
        email: limitedEmail,
        name: "Limited",
        passwordHash,
        workspaceMemberships: {
          create: { workspaceId: workspace.id, role: WorkspaceRole.EDITOR },
        },
      },
    });
    limitedUserId = limited.id;

    const clientA = await prisma.clientAccount.create({
      data: { workspaceId: workspace.id, name: `Client A ${stamp}` },
    });
    const clientB = await prisma.clientAccount.create({
      data: { workspaceId: workspace.id, name: `Client B ${stamp}` },
    });
    clientAId = clientA.id;
    clientBId = clientB.id;

    await prisma.clientMember.create({
      data: {
        workspaceId: workspace.id,
        clientAccountId: clientA.id,
        userId: limited.id,
      },
    });

    ownerToken = (
      await api()
        .post("/api/auth/login")
        .send({ email: ownerEmail, password })
    ).body.accessToken;
    limitedToken = (
      await api()
        .post("/api/auth/login")
        .send({ email: limitedEmail, password })
    ).body.accessToken;
  });

  afterAll(async () => {
    await prisma.clientAccount.deleteMany({
      where: { id: { in: [clientAId, clientBId] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [ownerUserId, limitedUserId] } },
    });
    await app.close();
    await prisma.$disconnect();
  });

  it("limited user lists ONLY their own client", async () => {
    const res = await api()
      .get("/api/clients")
      .set("authorization", `Bearer ${limitedToken}`);
    expect(res.status).toBe(200);
    const ids = res.body.map((c: { id: string }) => c.id);
    expect(ids).toContain(clientAId);
    expect(ids).not.toContain(clientBId);
  });

  it("limited user CANNOT read another client (403)", async () => {
    const res = await api()
      .get(`/api/clients/${clientBId}`)
      .set("authorization", `Bearer ${limitedToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("NO_CLIENT_ACCESS");
  });

  it("limited user CAN read their own client (200)", async () => {
    const res = await api()
      .get(`/api/clients/${clientAId}`)
      .set("authorization", `Bearer ${limitedToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(clientAId);
  });

  it("EDITOR cannot create a client (403 insufficient role)", async () => {
    const res = await api()
      .post("/api/clients")
      .set("authorization", `Bearer ${limitedToken}`)
      .send({ name: "Hack" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("INSUFFICIENT_ROLE");
  });

  it("OWNER (admin) sees every client", async () => {
    const res = await api()
      .get("/api/clients")
      .set("authorization", `Bearer ${ownerToken}`);
    expect(res.status).toBe(200);
    const ids = res.body.map((c: { id: string }) => c.id);
    expect(ids).toContain(clientAId);
    expect(ids).toContain(clientBId);
  });

  it("OWNER can read any client (200)", async () => {
    const res = await api()
      .get(`/api/clients/${clientBId}`)
      .set("authorization", `Bearer ${ownerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(clientBId);
  });
});
