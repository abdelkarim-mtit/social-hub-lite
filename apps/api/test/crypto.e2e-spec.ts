import "../src/load-env";
import { CryptoService } from "../src/integrations/crypto.service";

describe("CryptoService", () => {
  const crypto = new CryptoService();

  it("round-trips plaintext and does not leak it", () => {
    const plain = JSON.stringify({ accessJwt: "super-secret-token", did: "did:x" });
    const enc = crypto.encrypt(plain);
    expect(enc).not.toContain("super-secret-token");
    expect(crypto.decrypt(enc)).toBe(plain);
  });

  it("uses a random IV (different ciphertext each call)", () => {
    expect(crypto.encrypt("x")).not.toBe(crypto.encrypt("x"));
  });

  it("rejects tampered ciphertext (GCM auth)", () => {
    const enc = crypto.encrypt("hello");
    const [iv, tag] = enc.split(":");
    const tampered = `${iv}:${tag}:${Buffer.from("evil").toString("base64")}`;
    expect(() => crypto.decrypt(tampered)).toThrow();
  });

  it("rejects malformed payloads", () => {
    expect(() => crypto.decrypt("not-a-valid-payload")).toThrow();
  });
});
