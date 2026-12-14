import type { INestApplication } from "@nestjs/common";
import helmet from "helmet";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";

// Shared HTTP wiring applied by both the real server (main.ts) and the HTTP e2e
// tests, so tests exercise the same global prefix, filters and security headers.
export function configureApp(app: INestApplication): void {
  app.use(helmet());
  app.setGlobalPrefix("api");
  app.useGlobalFilters(new AllExceptionsFilter());
}
