import { sniffMime } from "../src/common/file-sniff";

function magic(bytes: number[], len = 12): Buffer {
  const b = Buffer.alloc(len);
  bytes.forEach((v, i) => (b[i] = v));
  return b;
}

function ascii(pairs: [number, string][], len = 12): Buffer {
  const b = Buffer.alloc(len);
  for (const [offset, text] of pairs) b.write(text, offset, "ascii");
  return b;
}

describe("sniffMime", () => {
  it("detects JPEG", () => {
    expect(sniffMime(magic([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
  });
  it("detects PNG", () => {
    expect(sniffMime(magic([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
  });
  it("detects GIF", () => {
    expect(sniffMime(magic([0x47, 0x49, 0x46]))).toBe("image/gif");
  });
  it("detects WEBP", () => {
    expect(sniffMime(ascii([[0, "RIFF"], [8, "WEBP"]]))).toBe("image/webp");
  });
  it("detects MP4", () => {
    expect(sniffMime(ascii([[4, "ftyp"], [8, "isom"]]))).toBe("video/mp4");
  });
  it("detects QuickTime", () => {
    expect(sniffMime(ascii([[4, "ftyp"], [8, "qt  "]]))).toBe("video/quicktime");
  });
  it("returns null for an unknown/text file", () => {
    expect(sniffMime(Buffer.from("this is just text, not media"))).toBeNull();
  });
  it("returns null for a too-short buffer", () => {
    expect(sniffMime(Buffer.from([1, 2, 3]))).toBeNull();
  });
});
