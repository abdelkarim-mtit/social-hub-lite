import { Injectable } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";

// Signs short-lived public URLs for media assets. Used so external platforms
// (Instagram) can fetch an image by URL without our auth — the HMAC
// signature + expiry is the authorization, so nothing else is exposed.
@Injectable()
export class MediaSigningService {
  private secret(): string {
    const s = process.env.MEDIA_SIGNING_SECRET || process.env.AUTH_JWT_SECRET;
    if (!s) {
      throw new Error("MEDIA_SIGNING_SECRET ou AUTH_JWT_SECRET ausente");
    }
    return s;
  }

  private hmac(mediaId: string, exp: number): string {
    return createHmac("sha256", this.secret())
      .update(`${mediaId}.${exp}`)
      .digest("hex");
  }

  // Returns the query params for a signed URL valid for `ttlMs` (default 1h).
  sign(mediaId: string, ttlMs = 3_600_000): { exp: number; sig: string } {
    const exp = Date.now() + ttlMs;
    return { exp, sig: this.hmac(mediaId, exp) };
  }

  verify(mediaId: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Date.now()) return false;
    const expected = this.hmac(mediaId, exp);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
