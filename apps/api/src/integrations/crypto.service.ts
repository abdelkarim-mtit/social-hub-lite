import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";

// AES-256-GCM encryption for platform credentials at rest. Key comes from
// APP_ENCRYPTION_KEY (32 bytes, base64). Format: ivB64:tagB64:cipherB64.
@Injectable()
export class CryptoService {
  private key(): Buffer {
    const b64 = process.env.APP_ENCRYPTION_KEY;
    if (!b64) throw new Error("APP_ENCRYPTION_KEY is not set");
    const key = Buffer.from(b64, "base64");
    if (key.length !== 32) {
      throw new Error("APP_ENCRYPTION_KEY must decode to 32 bytes");
    }
    return key;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [
      iv.toString("base64"),
      tag.toString("base64"),
      enc.toString("base64"),
    ].join(":");
  }

  decrypt(payload: string): string {
    // Exactly iv:tag:data. data may be empty (ciphertext of an empty string).
    const parts = payload.split(":");
    if (parts.length !== 3 || !parts[0] || !parts[1]) {
      throw new Error("Malformed encrypted payload");
    }
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key(),
      Buffer.from(ivB64, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  }
}
