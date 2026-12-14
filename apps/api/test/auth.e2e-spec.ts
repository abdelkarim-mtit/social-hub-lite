import "../src/load-env"; // load .env before AppModule reads it
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/all-exceptions.filter";
import { AuthService } from "../src/auth/auth.service";

describe("Auth (e2e)", () => {
  let app: INestApplication;
  let auth: AuthService;
  let accessToken = "";
  const email = `e2e_${Date.now()}@teste.dev`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    auth = app.get(AuthService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
    await prisma.$disconnect();
  });

  it("registers a user and returns tokens", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email, password: "senha12345", name: "E2E" });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(email);
    expect(typeof res.body.accessToken).toBe("string");
    expect(typeof res.body.refreshToken).toBe("string");
    accessToken = res.body.accessToken;
  });

  it("rejects GET /me without a token", async () => {
    const res = await request(app.getHttpServer()).get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns the current user on GET /me with a token", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(res.body.memberships.length).toBeGreaterThan(0);
  });

  it("rejects a weak password with a structured validation error", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email: "weak@teste.dev", password: "123", name: "Weak" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.fieldErrors.password).toBeDefined();
  });

  it("changes the password and lets the user log in with the new one", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await auth.changePassword(user.id, "senha12345", "novaSenha123");
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: "novaSenha123" });
    expect([200, 201]).toContain(res.status);
  });

  it("rejects a wrong current password on change", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await expect(
      auth.changePassword(user.id, "errada", "outraSenha123"),
    ).rejects.toThrow();
  });

  it("resets the password via a reset token", async () => {
    const req = await auth.requestPasswordReset(email);
    expect(req.devToken).toBeTruthy();
    await auth.resetPassword(req.devToken!, "resetada123");
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: "resetada123" });
    expect([200, 201]).toContain(res.status);
  });

  it("refreshes a session then revokes it on logout", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: "resetada123" });
    const refreshed = await auth.refresh(login.body.refreshToken);
    expect(refreshed.accessToken).toBeTruthy();

    await auth.logout(refreshed.refreshToken);
    await expect(auth.refresh(refreshed.refreshToken)).rejects.toThrow();
  });
});
