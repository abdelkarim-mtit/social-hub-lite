import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { NotificationsService } from "../src/notifications/notifications.service";

describe("Notifications (e2e)", () => {
  let app: INestApplication;
  let notifications: NotificationsService;
  const stamp = Date.now();
  let workspaceId = "";
  let userId = "";
  const ctx = () => ({
    userId,
    email: `n_${stamp}@teste.dev`,
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    notifications = app.get(NotificationsService);

    const ws = await prisma.workspace.create({
      data: { slug: `wsn_${stamp}`, name: "WS Notif" },
    });
    workspaceId = ws.id;
    const user = await prisma.user.create({
      data: {
        email: `n_${stamp}@teste.dev`,
        name: "Notif",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { workspaceId } });
    await prisma.workspaceMember.deleteMany({ where: { workspaceId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("notifies, lists unread, and marks read", async () => {
    await notifications.notify(workspaceId, userId, "post.failed", { platform: "x" });
    await notifications.notify(workspaceId, userId, "message.new");
    // A null recipient is a no-op (no throw, no row).
    await notifications.notify(workspaceId, null, "ignored");

    const before = await notifications.list(ctx());
    expect(before.unread).toBe(2);
    expect(before.items.length).toBe(2);

    await notifications.markRead(ctx(), before.items[0]!.id);
    expect((await notifications.list(ctx())).unread).toBe(1);

    await notifications.markAllRead(ctx());
    expect((await notifications.list(ctx())).unread).toBe(0);
  });
});
