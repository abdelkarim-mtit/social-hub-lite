import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app-setup";

// Black-box tests over the real HTTP layer: global prefix, guards, Zod pipe,
// exception filter and JSON serialization — the parts service-level tests skip.
describe("HTTP API (e2e, supertest)", () => {
  let app: INestApplication;
  const stamp = Date.now();
  const email = `http_${stamp}@teste.dev`;
  const password = "senha12345";
  let accessToken = "";

  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  let clientId = "";
  const auth = () => `Bearer ${accessToken}`;

  afterAll(async () => {
    await prisma.clientAccount.deleteMany({ where: { name: "HTTP Cliente" } });
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
    await prisma.$disconnect();
  });

  it("registers over HTTP and returns tokens without leaking the password hash", async () => {
    const res = await request(server())
      .post("/api/auth/register")
      .send({ email, name: "HTTP Tester", password });
    expect([200, 201]).toContain(res.status);
    expect(res.body.accessToken).toBeTruthy();
    accessToken = res.body.accessToken;
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password"/i);
  });

  it("serves the public health check (smoke)", async () => {
    const res = await request(server()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.db).toBe(true);
  });

  it("rejects a protected route without a token (401)", async () => {
    const res = await request(server()).get("/api/clients");
    expect(res.status).toBe(401);
  });

  it("rejects a forged/garbage token (401)", async () => {
    const res = await request(server())
      .get("/api/clients")
      .set("authorization", "Bearer not.a.real.jwt");
    expect(res.status).toBe(401);
  });

  it("accepts a valid token on a protected route (200)", async () => {
    const res = await request(server())
      .get("/api/clients")
      .set("authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("validates the body via the Zod pipe (400 with an error shape)", async () => {
    const res = await request(server())
      .post("/api/auth/login")
      .send({ email: "not-an-email", password: "" });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  it("serves @Public routes without auth (bad media signature → 403, not 401)", async () => {
    const res = await request(server()).get("/api/public/media/whatever?exp=1&sig=bad");
    expect(res.status).toBe(403);
  });

  it("never leaks secrets in /auth/me", async () => {
    const res = await request(server())
      .get("/api/auth/me")
      .set("authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|encryptedCredentials/i);
  });

  // ── Authenticated journey over real HTTP (controllers + services + guards) ──

  it("promotes the test user to OWNER (setup)", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: "default" } });
    await prisma.workspaceMember.updateMany({
      where: { userId: user.id, workspaceId: ws.id },
      data: { role: "OWNER" },
    });
  });

  it("creates and lists a client", async () => {
    const create = await request(server())
      .post("/api/clients")
      .set("authorization", auth())
      .send({ name: "HTTP Cliente" });
    expect([200, 201]).toContain(create.status);
    clientId = create.body.id;
    expect(clientId).toBeTruthy();

    const list = await request(server()).get("/api/clients").set("authorization", auth());
    expect(list.status).toBe(200);
    expect(list.body.some((c: { id: string }) => c.id === clientId)).toBe(true);
  });

  it("serves every client-scoped collection", async () => {
    for (const sub of ["connections", "media", "posts", "conversations"]) {
      const res = await request(server())
        .get(`/api/clients/${clientId}/${sub}`)
        .set("authorization", auth());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    }
  });

  it("serves dashboard, workspace, notifications and platforms", async () => {
    const dash = await request(server()).get("/api/dashboard").set("authorization", auth());
    expect(dash.status).toBe(200);
    expect(dash.body).toHaveProperty("clients");

    const members = await request(server())
      .get("/api/workspace/members")
      .set("authorization", auth());
    expect(members.status).toBe(200);
    expect(members.body.some((m: { email: string }) => m.email === email)).toBe(true);

    const notifs = await request(server())
      .get("/api/notifications")
      .set("authorization", auth());
    expect(notifs.status).toBe(200);
    expect(notifs.body).toHaveProperty("unread");

    const platforms = await request(server())
      .get("/api/platforms")
      .set("authorization", auth());
    expect(platforms.status).toBe(200);
    expect(platforms.body.length).toBeGreaterThanOrEqual(9);
  });

  it("deletes the client", async () => {
    const res = await request(server())
      .delete(`/api/clients/${clientId}`)
      .set("authorization", auth());
    expect(res.status).toBe(200);
  });

  it("rate-limits auth routes with 429 once throttling is active", async () => {
    // Throttling is skipped under NODE_ENV=test; flip it just for this check.
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "ratelimit";
    try {
      let got429 = false;
      for (let i = 0; i < 10; i++) {
        const res = await request(server())
          .post("/api/auth/login")
          .send({ email, password: "wrong-on-purpose" });
        if (res.status === 429) {
          got429 = true;
          break;
        }
      }
      expect(got429).toBe(true);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
