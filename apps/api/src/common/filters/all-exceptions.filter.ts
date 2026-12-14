import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";

// Normalizes every error to the shape documented in docs/03-conventions.md:
//   { error: { code, message, details? } }
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exception");

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let message = "Erro interno";
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        message = body;
        code = this.codeFromStatus(status);
      } else if (body && typeof body === "object") {
        const b = body as Record<string, unknown>;
        code = (b.code as string) ?? this.codeFromStatus(status);
        message = (b.message as string) ?? exception.message;
        details = b.details;
      }
    } else if (exception instanceof Error) {
      // Never leak internal error details to the client.
      this.logger.error(exception.message, exception.stack);
    }

    // Friendly, localized message for rate limiting.
    if (status === HttpStatus.TOO_MANY_REQUESTS) {
      code = "RATE_LIMITED";
      message = "Muitas tentativas. Aguarde um momento e tente novamente.";
    }

    res.status(status).json({
      error: { code, message, ...(details ? { details } : {}) },
      path: req.url,
    });
  }

  private codeFromStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return "BAD_REQUEST";
      case HttpStatus.UNAUTHORIZED:
        return "UNAUTHORIZED";
      case HttpStatus.FORBIDDEN:
        return "FORBIDDEN";
      case HttpStatus.NOT_FOUND:
        return "NOT_FOUND";
      case HttpStatus.CONFLICT:
        return "CONFLICT";
      default:
        return "ERROR";
    }
  }
}
