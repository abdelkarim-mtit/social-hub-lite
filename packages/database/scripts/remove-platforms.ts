import { PrismaClient } from "@prisma/client";

// Remove platforms that were dropped from the project (free project — these
// require paid APIs or don't fit the model). They were never enabled, so no
// real data should reference them. The script skips any platform that still
// has a connection, rather than cascade-deleting real data.
const KEYS_TO_REMOVE = ["x", "whatsapp", "youtube", "tiktok", "threads"];

const prisma = new PrismaClient();

async function main() {
  for (const key of KEYS_TO_REMOVE) {
    const platform = await prisma.socialPlatform.findUnique({ where: { key } });
    if (!platform) {
      console.log(`- ${key}: not found (already gone).`);
      continue;
    }
    const refs = await prisma.socialConnection.count({
      where: { platformId: platform.id },
    });
    if (refs > 0) {
      console.error(
        `- ${key}: SKIPPED — ${refs} connection(s) still reference it. ` +
          "Disconnect them first.",
      );
      process.exitCode = 1;
      continue;
    }
    await prisma.socialPlatform.delete({ where: { id: platform.id } });
    console.log(`- ${key}: removed.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
