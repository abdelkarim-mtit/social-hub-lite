import "../src/load-env";
import fc from "fast-check";
import { CryptoService } from "../src/integrations/crypto.service";
import { sniffMime } from "../src/common/file-sniff";
import { MediaSigningService } from "../src/media/media-signing.service";

// Property-based tests: instead of a few hand-picked inputs, assert invariants
// hold across hundreds of generated inputs (round-trip, totality, tamper-safety).
describe("Property-based (fast-check)", () => {
  const crypto = new CryptoService();
  const signing = new MediaSigningService();

  it("crypto round-trips any string", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        expect(crypto.decrypt(crypto.encrypt(s))).toBe(s);
      }),
    );
  });

  it("sniffMime is total — never throws, returns null or a string", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        const r = sniffMime(Buffer.from(bytes));
        expect(r === null || typeof r === "string").toBe(true);
      }),
    );
  });

  it("sniffMime detects a PNG regardless of trailing bytes", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 4, maxLength: 32 }), (rest) => {
        const buf = Buffer.concat([png, Buffer.from(rest)]);
        expect(sniffMime(buf)).toBe("image/png");
      }),
    );
  });

  it("media signatures verify for any id and reject tampering", () => {
    fc.assert(
      fc.property(fc.string(), (id) => {
        const { exp, sig } = signing.sign(id);
        expect(signing.verify(id, exp, sig)).toBe(true);
        expect(signing.verify(id, exp, sig + "0")).toBe(false);
      }),
    );
  });
});
