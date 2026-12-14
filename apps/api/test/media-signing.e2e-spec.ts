import "../src/load-env";
import { MediaSigningService } from "../src/media/media-signing.service";

describe("MediaSigningService", () => {
  const svc = new MediaSigningService();

  it("verifies a fresh signature", () => {
    const { exp, sig } = svc.sign("media-1");
    expect(svc.verify("media-1", exp, sig)).toBe(true);
  });

  it("rejects a tampered signature", () => {
    const { exp } = svc.sign("media-1");
    expect(svc.verify("media-1", exp, "deadbeef")).toBe(false);
  });

  it("rejects a signature meant for another media id", () => {
    const { exp, sig } = svc.sign("media-1");
    expect(svc.verify("media-2", exp, sig)).toBe(false);
  });

  it("rejects an expired signature", () => {
    const { exp, sig } = svc.sign("media-1", -1000); // already expired
    expect(svc.verify("media-1", exp, sig)).toBe(false);
  });
});
