import "../src/load-env";
import { prisma } from "@shl/database";

// DB/migration + seed sanity. Verifies the schema is applied and the platform
// catalog is seeded, and that the seed's upserts are idempotent (no duplicates).
describe("Schema + seed", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("core tables are queryable (migrations applied)", async () => {
    await expect(prisma.workspace.count()).resolves.toBeGreaterThanOrEqual(1);
    await expect(prisma.socialConnection.count()).resolves.toBeGreaterThanOrEqual(0);
    await expect(prisma.post.count()).resolves.toBeGreaterThanOrEqual(0);
  });

  it("seeds the platform catalog with text limits", async () => {
    const count = await prisma.socialPlatform.count();
    expect(count).toBeGreaterThanOrEqual(9);
    const bsky = await prisma.socialPlatform.findUniqueOrThrow({
      where: { key: "bluesky" },
    });
    expect((bsky.capabilities as { maxTextLength?: number }).maxTextLength).toBe(300);
  });

  it("is idempotent — re-upserting a platform does not duplicate it", async () => {
    const before = await prisma.socialPlatform.count();
    const bsky = await prisma.socialPlatform.findUniqueOrThrow({
      where: { key: "bluesky" },
    });
    await prisma.socialPlatform.upsert({
      where: { key: "bluesky" },
      update: { name: bsky.name },
      create: { key: "bluesky", name: "Bluesky", isEnabled: true, capabilities: {} },
    });
    const after = await prisma.socialPlatform.count();
    expect(after).toBe(before);
  });
});
