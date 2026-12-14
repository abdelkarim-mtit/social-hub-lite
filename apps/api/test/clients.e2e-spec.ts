import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { ClientsService } from "../src/clients/clients.service";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);
const file = { buffer: PNG, size: PNG.length, originalname: "logo.png" } as Express.Multer.File;

describe("Clients (e2e)", () => {
  let app: INestApplication;
  let clients: ClientsService;
  const stamp = Date.now();
  let workspaceId = "";
  let memberUserId = "";
  const ctx = () => ({
    userId: "00000000-0000-0000-0000-000000000000",
    email: `c_${stamp}@teste.dev`,
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    clients = app.get(ClientsService);

    const ws = await prisma.workspace.create({
      data: { slug: `wsc_${stamp}`, name: "WS Clients" },
    });
    workspaceId = ws.id;
    const member = await prisma.user.create({
      data: {
        email: `member_${stamp}@teste.dev`,
        name: "Member",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "EDITOR" } },
      },
    });
    memberUserId = member.id;
  });

  afterAll(async () => {
    await prisma.clientMember.deleteMany({ where: { workspaceId } });
    await prisma.clientAccount.deleteMany({ where: { workspaceId } });
    await prisma.workspaceMember.deleteMany({ where: { workspaceId } });
    await prisma.user.deleteMany({ where: { id: memberUserId } });
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("creates, gets, updates and sets an avatar", async () => {
    const created = await clients.create(ctx(), { name: "Acme" });
    expect(created.name).toBe("Acme");

    const got = await clients.get(ctx(), created.id);
    expect(got.id).toBe(created.id);

    const updated = await clients.update(ctx(), created.id, { description: "cliente top" });
    expect(updated.description).toBe("cliente top");

    await clients.setAvatar(ctx(), created.id, file);
    const key = await clients.getAvatarKey(ctx(), created.id);
    expect(key).toContain(created.id);

    const list = await clients.list(ctx(), undefined);
    expect(list.some((c) => c.id === created.id)).toBe(true);
  });

  it("adds, lists and removes a client member", async () => {
    const created = await clients.create(ctx(), { name: "Beta" });
    await clients.addMember(ctx(), created.id, memberUserId);
    const members = await clients.listMembers(ctx(), created.id);
    expect(members.some((m) => m.userId === memberUserId)).toBe(true);

    await clients.removeMember(ctx(), created.id, memberUserId);
    const after = await clients.listMembers(ctx(), created.id);
    expect(after.some((m) => m.userId === memberUserId)).toBe(false);
  });

  it("removes a client and then 404s on get", async () => {
    const created = await clients.create(ctx(), { name: "Gamma" });
    await clients.remove(ctx(), created.id);
    await expect(clients.get(ctx(), created.id)).rejects.toThrow();
  });
});
