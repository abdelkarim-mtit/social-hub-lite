// One-off cleanup: remove ONLY the fake "Fulano" conversation that the test
// adapter created (contact handle fulano.bsky.social / name "Fulano"). Keeps all
// real data (e.g. the "Dilma" conversation) and the existing users untouched.
//
// Run from the repo root with the env loaded:
//   set -a && . .env && set +a && pnpm --filter @shl/database exec tsx scripts/clean-test-data.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const fakes = await prisma.conversation.findMany({
    where: {
      OR: [
        { contactHandle: "fulano.bsky.social" },
        { contactName: "Fulano" },
      ],
    },
    select: { id: true, contactName: true },
  });

  if (fakes.length === 0) {
    console.log("No fake 'Fulano' conversation found — nothing to remove.");
    return;
  }

  const ids = fakes.map((c) => c.id);
  const msgs = await prisma.message.deleteMany({ where: { conversationId: { in: ids } } });
  const convos = await prisma.conversation.deleteMany({ where: { id: { in: ids } } });
  console.log(
    `Removed ${convos.count} fake conversation(s) and ${msgs.count} message(s): ` +
      fakes.map((c) => c.contactName).join(", "),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
