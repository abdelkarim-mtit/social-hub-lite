import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();

// Shape mirrors PlatformCapability in docs/05-integrations.md. Values describe what
// each PLATFORM supports — not whether our adapter is implemented yet. Whether a
// platform is connectable today is gated by `isEnabled`.
type Capabilities = Prisma.InputJsonValue;

type PlatformSeed = {
  key: string;
  name: string;
  isEnabled: boolean;
  capabilities: Capabilities;
};

const platforms: PlatformSeed[] = [
  {
    key: "bluesky",
    name: "Bluesky",
    isEnabled: true, // 1st real integration (AT Protocol)
    capabilities: {
      post: { text: true, image: true, video: false, carousel: true },
      maxTextLength: 300,
      story: false,
      reel: false,
      schedulingNative: false, // we schedule via BullMQ
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: false, reply: false }, // Chat API em fase posterior
      media: {
        image: { maxSizeMb: 1, formats: ["jpg", "png", "webp"], maxCount: 4 },
      },
    },
  },
  {
    key: "mastodon",
    name: "Mastodon",
    isEnabled: true, // API aberta, token de acesso (sem App Review)
    capabilities: {
      post: { text: true, image: true, video: false, carousel: true },
      maxTextLength: 500,
      story: false,
      reel: false,
      schedulingNative: false, // agendamos via BullMQ
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: true, reply: true }, // DMs via /api/v1/conversations
      media: {
        image: { maxSizeMb: 10, formats: ["jpg", "png", "webp", "gif"], maxCount: 4 },
      },
    },
  },
  {
    key: "pixelfed",
    name: "Pixelfed",
    isEnabled: true, // Mastodon-compatible API, access token
    capabilities: {
      post: { text: false, image: true, video: false, carousel: true },
      maxTextLength: 500,
      story: false,
      reel: false,
      schedulingNative: false,
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: false, reply: false },
      media: {
        image: { maxSizeMb: 15, formats: ["jpg", "png", "webp", "gif"], maxCount: 4 },
      },
    },
  },
  {
    key: "telegram",
    name: "Telegram",
    isEnabled: true, // Bot API, token do @BotFather
    capabilities: {
      post: { text: true, image: true, video: false, carousel: false },
      maxTextLength: 4096,
      story: false,
      reel: false,
      schedulingNative: false,
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: false, reply: false },
      media: { image: { maxSizeMb: 10, formats: ["jpg", "png", "webp"] } },
    },
  },
  {
    key: "meta_instagram",
    name: "Instagram",
    isEnabled: true, // token-paste (user's access token), no app in .env
    capabilities: {
      post: { text: true, image: true, video: true, carousel: true },
      maxTextLength: 2200,
      story: true,
      reel: true,
      schedulingNative: false,
      autoPublish: true, // depende de elegibilidade + App Review
      assistedPublish: true,
      messaging: { read: true, reply: true },
      media: {
        image: { maxSizeMb: 8, formats: ["jpg", "png"] },
        video: { maxSizeMb: 100, formats: ["mp4"], aspectRatios: ["9:16", "1:1", "4:5"] },
      },
    },
  },
  {
    key: "meta_facebook",
    name: "Facebook",
    isEnabled: true, // token-paste (user's User/Page token), no app in .env
    capabilities: {
      post: { text: true, image: true, video: true, carousel: true },
      maxTextLength: 5000,
      story: true,
      reel: true,
      schedulingNative: true,
      autoPublish: true,
      assistedPublish: true,
      messaging: { read: true, reply: true },
      media: {
        image: { maxSizeMb: 10, formats: ["jpg", "png"] },
        video: { maxSizeMb: 1024, formats: ["mp4", "mov"] },
      },
    },
  },
  {
    key: "linkedin",
    name: "LinkedIn",
    isEnabled: true, // token-paste (user's access token), no app in .env
    capabilities: {
      post: { text: true, image: true, video: true, carousel: true },
      maxTextLength: 3000,
      story: false,
      reel: false,
      schedulingNative: false,
      autoPublish: true,
      assistedPublish: true,
      messaging: { read: false, reply: false },
      media: { image: { maxSizeMb: 10, formats: ["jpg", "png"] } },
    },
  },
  {
    key: "pinterest",
    name: "Pinterest",
    isEnabled: true, // token-paste (user's access token), no app in .env
    capabilities: {
      post: { text: true, image: true, video: true, carousel: false },
      maxTextLength: 500,
      story: false,
      reel: false,
      schedulingNative: true,
      autoPublish: true,
      assistedPublish: true,
      messaging: { read: false, reply: false },
      media: { image: { maxSizeMb: 20, formats: ["jpg", "png"] } },
    },
  },
  {
    key: "dev_to",
    name: "DEV (dev.to)",
    isEnabled: true, // token-paste: API key pasted in the panel, no App Review
    capabilities: {
      // Long-form article platform — not a short social post.
      post: { text: false, image: false, video: false, carousel: false },
      article: { markdown: true, tags: true, canonical: true, coverImage: true, maxTags: 4 },
      story: false,
      reel: false,
      schedulingNative: false, // we schedule via BullMQ
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: false, reply: false },
      media: {},
    },
  },
  {
    key: "hashnode",
    name: "Hashnode",
    isEnabled: true, // token-paste: Personal Access Token, no App Review
    capabilities: {
      post: { text: false, image: false, video: false, carousel: false },
      article: { markdown: true, tags: true, canonical: true, coverImage: true, maxTags: 5 },
      story: false,
      reel: false,
      schedulingNative: false,
      autoPublish: true,
      assistedPublish: false,
      messaging: { read: false, reply: false },
      media: {},
    },
  },
];

async function main() {
  // Platform catalog (idempotent upsert by key).
  for (const p of platforms) {
    await prisma.socialPlatform.upsert({
      where: { key: p.key },
      update: { name: p.name, isEnabled: p.isEnabled, capabilities: p.capabilities },
      create: p,
    });
  }
  console.log(`✓ Seeded ${platforms.length} platforms`);

  // Prune platforms that were dropped from the catalog, unless a connection
  // still references one (then it is kept so no real data breaks).
  const keep = platforms.map((p) => p.key);
  const stale = await prisma.socialPlatform.findMany({
    where: { key: { notIn: keep } },
    include: { _count: { select: { connections: true } } },
  });
  for (const s of stale) {
    if (s._count.connections > 0) {
      console.warn(`• kept "${s.key}" — ${s._count.connections} connection(s) use it`);
      continue;
    }
    await prisma.socialPlatform.delete({ where: { id: s.id } });
    console.log(`• pruned stale platform "${s.key}"`);
  }

  // Default internal workspace (single-tenant usage).
  const workspace = await prisma.workspace.upsert({
    where: { slug: "default" },
    update: {},
    create: {
      name: "Social Hub",
      slug: "default",
      timezone: process.env.DEFAULT_TIMEZONE ?? "UTC",
    },
  });
  console.log(`✓ Default workspace: ${workspace.name} (${workspace.id})`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
