import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma, WorkspaceRole } from "@shl/database";
import { AppModule } from "../src/app.module";
import { WorkspaceService } from "../src/workspace/workspace.service";

describe("Workspace (e2e)", () => {
  let app: INestApplication;
  let workspace: WorkspaceService;
  const stamp = Date.now();
  let workspaceId = "";
  let ownerId = "";
  const inviteeEmail = `invitee_${stamp}@teste.dev`;
  const ctx = () => ({
    userId: ownerId,
    email: `owner_${stamp}@teste.dev`,
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    workspace = app.get(WorkspaceService);

    const ws = await prisma.workspace.create({
      data: { slug: `ws_${stamp}`, name: "WS Test" },
    });
    workspaceId = ws.id;
    const owner = await prisma.user.create({
      data: {
        email: `owner_${stamp}@teste.dev`,
        name: "Owner",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    ownerId = owner.id;
  });

  afterAll(async () => {
    await prisma.workspaceInvitation.deleteMany({ where: { workspaceId } });
    await prisma.workspaceMember.deleteMany({ where: { workspaceId } });
    await prisma.user.deleteMany({
      where: { email: { in: [`owner_${stamp}@teste.dev`, inviteeEmail] } },
    });
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("invites, lists and accepts an invitation", async () => {
    const inv = await workspace.createInvitation(ctx(), {
      email: inviteeEmail,
      role: "EDITOR",
    });
    expect(inv.token).toBeTruthy();

    const list = await workspace.listInvitations(ctx());
    expect(list.some((i) => i.email === inviteeEmail)).toBe(true);

    await workspace.acceptInvitation({
      token: inv.token,
      name: "Convidado",
      password: "senha12345",
    });
    const members = await workspace.listMembers(ctx());
    expect(members.some((m) => m.email === inviteeEmail)).toBe(true);
  });

  it("changes a member role and deactivates them", async () => {
    const invitee = await prisma.user.findUniqueOrThrow({
      where: { email: inviteeEmail },
    });
    await expect(
      workspace.changeRole(ctx(), invitee.id, WorkspaceRole.ADMIN),
    ).resolves.toEqual({ success: true });
    await expect(
      workspace.deactivateMember(ctx(), invitee.id),
    ).resolves.toEqual({ success: true });
  });

  it("refuses to deactivate yourself", async () => {
    await expect(workspace.deactivateMember(ctx(), ownerId)).rejects.toThrow();
  });

  it("only an OWNER may assign the OWNER role", async () => {
    const editorCtx = { ...ctx(), role: "EDITOR" as const };
    await expect(
      workspace.changeRole(editorCtx, ownerId, WorkspaceRole.OWNER),
    ).rejects.toThrow();
  });

  it("revokes a pending invitation", async () => {
    const inv = await workspace.createInvitation(ctx(), {
      email: `revoke_${stamp}@teste.dev`,
      role: "SUPPORT",
    });
    await expect(
      workspace.revokeInvitation(ctx(), inv.id),
    ).resolves.toEqual({ success: true });
  });
});
