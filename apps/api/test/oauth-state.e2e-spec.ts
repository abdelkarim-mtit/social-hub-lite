import "../src/load-env";
import { JwtService } from "@nestjs/jwt";
import { OAuthStateService } from "../src/connections/oauth-state.service";

describe("OAuthStateService", () => {
  const svc = new OAuthStateService(new JwtService());
  const state = {
    userId: "u1",
    workspaceId: "w1",
    clientId: "c1",
    platformKey: "meta_facebook",
  };

  it("signs and verifies state round-trip", async () => {
    const token = await svc.sign(state);
    const back = await svc.verify(token);
    expect(back).toMatchObject(state);
  });

  it("returns null for a tampered/invalid state", async () => {
    expect(await svc.verify("not-a-valid-token")).toBeNull();
  });
});
