import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { MessagingGateway } from "../src/messaging/messaging.gateway";

type FakeSocket = {
  handshake: { auth: { token?: string } };
  data: { userId?: string };
  rooms: Set<string>;
  join: jest.Mock;
  leave: jest.Mock;
  disconnect: jest.Mock;
};
const makeSocket = (token?: string): FakeSocket => ({
  handshake: { auth: { token } },
  data: {},
  rooms: new Set<string>(),
  join: jest.fn(),
  leave: jest.fn(),
  disconnect: jest.fn(),
});

describe("MessagingGateway (e2e)", () => {
  let app: INestApplication;
  let gateway: MessagingGateway;
  let jwt: JwtService;
  const stamp = Date.now();
  let userId = "";
  let token = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    gateway = app.get(MessagingGateway);
    jwt = app.get(JwtService);

    const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: "default" } });
    const user = await prisma.user.create({
      data: {
        email: `gw_${stamp}@teste.dev`,
        name: "GW",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId: ws.id, role: "OWNER" } },
      },
    });
    userId = user.id;
    token = await jwt.signAsync({ sub: userId }, { secret: process.env.AUTH_JWT_SECRET });
  });

  afterAll(async () => {
    await prisma.workspaceMember.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("disconnects a socket with no token", async () => {
    const s = makeSocket();
    await gateway.handleConnection(s as never);
    expect(s.disconnect).toHaveBeenCalled();
  });

  it("authenticates a valid token and lets an admin subscribe to a client room", async () => {
    const s = makeSocket(token);
    await gateway.handleConnection(s as never);
    expect(s.data.userId).toBe(userId);

    await gateway.subscribe(s as never, { clientId: "client-123" });
    expect(s.join).toHaveBeenCalledWith("client:client-123");
  });

  it("ignores a subscribe without a client id", async () => {
    const s = makeSocket(token);
    await gateway.handleConnection(s as never);
    await gateway.subscribe(s as never, {});
    expect(s.join).not.toHaveBeenCalled();
  });

  it("emits an update to the client room", () => {
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    (gateway as unknown as { server: unknown }).server = { to };
    gateway.emitClientUpdate("client-123");
    expect(to).toHaveBeenCalledWith("client:client-123");
    expect(emit).toHaveBeenCalledWith("updated");
  });
});
