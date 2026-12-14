import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { MediaService } from "../src/media/media.service";

// A minimal but real PNG header (magic bytes + padding ≥ 12 bytes) so sniffMime
// detects image/png from the bytes, not a declared content-type.
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);
const fakeFile = (buf: Buffer) =>
  ({ buffer: buf, size: buf.length, originalname: "foto.png" }) as Express.Multer.File;

describe("Media (e2e)", () => {
  let app: INestApplication;
  let media: MediaService;
  const stamp = Date.now();
  let workspaceId = "";
  let clientId = "";
  const ctx = () => ({
    userId: "00000000-0000-0000-0000-000000000000",
    email: `m_${stamp}@teste.dev`,
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    media = app.get(MediaService);

    const ws = await prisma.workspace.create({
      data: { slug: `wsm_${stamp}`, name: "WS Media" },
    });
    workspaceId = ws.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: "Media Client" },
    });
    clientId = client.id;
  });

  afterAll(async () => {
    await prisma.mediaAsset.deleteMany({ where: { workspaceId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("uploads a PNG detected by magic bytes, lists and removes it", async () => {
    const asset = await media.upload(ctx(), clientId, fakeFile(PNG));
    expect(asset.type).toBe("IMAGE");

    const list = await media.list(ctx(), clientId);
    expect(list.some((m) => m.id === asset.id)).toBe(true);

    // Public lookup (used by the signed media route) finds it by id.
    const pub = await media.findByIdPublicOrThrow(asset.id);
    expect(pub.mimeType).toBe("image/png");

    await media.remove(ctx(), clientId, asset.id);
    const after = await media.list(ctx(), clientId);
    expect(after.some((m) => m.id === asset.id)).toBe(false);
  });

  it("rejects an empty upload", async () => {
    await expect(media.upload(ctx(), clientId, undefined)).rejects.toThrow();
  });

  it("rejects an unsupported file type", async () => {
    const junk = Buffer.from("this is definitely not an image at all!!");
    await expect(media.upload(ctx(), clientId, fakeFile(junk))).rejects.toThrow();
  });
});
