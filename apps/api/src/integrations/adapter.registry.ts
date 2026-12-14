import { BadRequestException, Injectable } from "@nestjs/common";
import { BlueskyAdapter } from "./adapters/bluesky.adapter";
import { MastodonAdapter } from "./adapters/mastodon.adapter";
import { PixelfedAdapter } from "./adapters/pixelfed.adapter";
import { TelegramAdapter } from "./adapters/telegram.adapter";
import { MetaAdapter } from "./adapters/meta.adapter";
import { InstagramAdapter } from "./adapters/instagram.adapter";
import { LinkedInAdapter } from "./adapters/linkedin.adapter";
import { PinterestAdapter } from "./adapters/pinterest.adapter";
import { DevToAdapter } from "./adapters/devto.adapter";
import { HashnodeAdapter } from "./adapters/hashnode.adapter";
import type { PlatformAdapter } from "./platform-adapter";

// Maps a platform key to its adapter. Only implemented platforms are registered;
// asking for an unimplemented one fails honestly (no fake connection).
@Injectable()
export class AdapterRegistry {
  private readonly adapters = new Map<string, PlatformAdapter>();

  constructor(
    bluesky: BlueskyAdapter,
    mastodon: MastodonAdapter,
    pixelfed: PixelfedAdapter,
    telegram: TelegramAdapter,
    meta: MetaAdapter,
    instagram: InstagramAdapter,
    linkedin: LinkedInAdapter,
    pinterest: PinterestAdapter,
    devto: DevToAdapter,
    hashnode: HashnodeAdapter,
  ) {
    this.register(bluesky);
    this.register(mastodon);
    this.register(pixelfed);
    this.register(telegram);
    this.register(meta);
    this.register(instagram);
    this.register(linkedin);
    this.register(pinterest);
    this.register(devto);
    this.register(hashnode);
  }

  private register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.key, adapter);
  }

  has(key: string): boolean {
    return this.adapters.has(key);
  }

  get(key: string): PlatformAdapter {
    const adapter = this.adapters.get(key);
    if (!adapter) {
      throw new BadRequestException({
        code: "PLATFORM_CAPABILITY_UNSUPPORTED",
        message: `A plataforma "${key}" ainda não está disponível`,
      });
    }
    return adapter;
  }
}
