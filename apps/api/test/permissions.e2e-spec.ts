import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { hash as argonHash } from "@node-rs/argon2";
import { prisma, WorkspaceRole } from "@shl/database";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/all-exceptions.filter";

// Verifies that role restrictions are enforced on the backend (not just hidden
// in the UI): EDITOR cannot manage the team or clients; SUPPORT cannot publish.
describe("Role permissions (e2e)", () => {
  let app: INestApplication;
  const stamp = Date.now();
  const editorEmail = `editor_${stamp}@teste.dev`;
  const supportEmail = `support_${stamp}@teste.dev`;
  const password = "senha12345";
  let editorToken = "";
  let supportToken = "";
  let clientId = "";
  let editorId = "";
  let supportId = "";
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

    const editor = await prisma.user.create({
      data: {
        email: editorEmail,
        name: "Editor",
        passwordHash,
        workspaceMemberships: {
          create: { workspaceId: workspace.id, role: WorkspaceRole.EDITOR },
        },
      },
    });
    editorId = editor.id;
    const support = await prisma.user.create({
      data: {
        email: supportEmail,
        name: "Support",
        passwordHash,
        workspaceMemberships: {
          create: { workspaceId: workspace.id, role: WorkspaceRole.SUPPORT },
        },
      },
    });
    supportId = support.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId: workspace.id, name: `Perm Client ${stamp}` },
    });
    clientId = client.id;

    editorToken = (
      await api().post("/api/auth/login").send({ email: editorEmail, password })
    ).body.accessToken;
    supportToken = (
      await api().post("/api/auth/login").send({ email: supportEmail, password })
    ).body.accessToken;
  });

  afterAll(async () => {
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.user.deleteMany({ where: { id: { in: [editorId, supportId] } } });
    await app.close();
    await prisma.$disconnect();
  });

  it("EDITOR can list clients", async () => {
    const res = await api()
      .get("/api/clients")
      .set("authorization", `Bearer ${editorToken}`);
    expect(res.status).toBe(200);
  });

  it("EDITOR cannot view the team (admin only)", async () => {
    const res = await api()
      .get("/api/workspace/members")
      .set("authorization", `Bearer ${editorToken}`);
    expect(res.status).toBe(403);
  });

  it("EDITOR cannot create a client (admin only)", async () => {
    const res = await api()
      .post("/api/clients")
      .set("authorization", `Bearer ${editorToken}`)
      .send({ name: "Não permitido" });
    expect(res.status).toBe(403);
  });

  it("SUPPORT cannot publish a post", async () => {
    const res = await api()
      .post(`/api/clients/${clientId}/posts`)
      .set("authorization", `Bearer ${supportToken}`)
      .send({
        connectionIds: ["00000000-0000-0000-0000-000000000000"],
        text: "oi",
      });
    expect(res.status).toBe(403);
  });
});
