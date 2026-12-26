import { Injectable } from "@nestjs/common";
import type {
  ConnectInput,
  ConnectionRef,
  ConnectionResult,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
} from "../platform-adapter";

interface TelegramCreds {
  token: string;
  chatId: string;
}

// Telegram integration via the Bot API. `handle` is the target chat (@channel or
// numeric id), `appPassword` the bot token (from @BotFather). The bot must be an
// admin of the channel it posts to.
@Injectable()
export class TelegramAdapter implements PlatformAdapter {
  readonly key = "telegram";
  readonly maxImages = 1;
  private base(token: string): string {
    return `https://api.telegram.org/bot${token}`;
  }
  private creds(ref: ConnectionRef): TelegramCreds {
    return JSON.parse(ref.credentials) as TelegramCreds;
  }

  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const token = input.appPassword.trim();
    const chatId = input.handle.trim();

    const res = await fetch(`${this.base(token)}/getMe`);
    const data = (await res.json()) as {
      ok: boolean;
      result?: { id: number; username?: string; first_name?: string };
    };
    if (!res.ok || !data.ok || !data.result) {
      throw new Error("Invalid bot token");
    }

    return {
      externalId: chatId,
      handle: chatId,
      displayName: data.result.username
        ? `@${data.result.username} → ${chatId}`
        : chatId,
      credentials: JSON.stringify({ token, chatId }),
    };
  }

  async verify(ref: ConnectionRef): Promise<boolean> {
    try {
      const { token } = this.creds(ref);
      const res = await fetch(`${this.base(token)}/getMe`);
      const data = (await res.json()) as { ok: boolean };
      return res.ok && data.ok;
    } catch {
      return false;
    }
  }

  async publish(
    ref: ConnectionRef,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    try {
      const { token, chatId } = this.creds(ref);
      const images = (payload.media ?? []).filter((m) =>
        m.mimeType.startsWith("image/"),
      );

      let res: Response;
      if (images.length === 0) {
        res = await fetch(`${this.base(token)}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: payload.text }),
        });
      } else {
        const img = images[0]!;
        const form = new FormData();
        form.append("chat_id", chatId);
        if (payload.text) form.append("caption", payload.text);
        form.append("photo", new Blob([img.bytes], { type: img.mimeType }), "photo");
        res = await fetch(`${this.base(token)}/sendPhoto`, {
          method: "POST",
          body: form,
        });
      }

      const data = (await res.json()) as {
        ok: boolean;
        description?: string;
        result?: { message_id: number };
      };
      if (!res.ok || !data.ok) {
        return {
          status: "FAILED",
          error: data.description ?? `Erro do Telegram (HTTP ${res.status})`,
        };
      }
      return {
        status: "PUBLISHED",
        externalId: String(data.result?.message_id ?? ""),
      };
    } catch (err) {
      return {
        status: "FAILED",
        error: err instanceof Error ? err.message : "Erro ao publicar no Telegram",
      };
    }
  }
}
