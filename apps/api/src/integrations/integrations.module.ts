import { Global, Module } from "@nestjs/common";
import { CryptoService } from "./crypto.service";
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
import { AdapterRegistry } from "./adapter.registry";

// Global so connections and publishing can inject the registry + crypto anywhere.
@Global()
@Module({
  providers: [
    CryptoService,
    BlueskyAdapter,
    MastodonAdapter,
    PixelfedAdapter,
    TelegramAdapter,
    MetaAdapter,
    InstagramAdapter,
    LinkedInAdapter,
    PinterestAdapter,
    DevToAdapter,
    HashnodeAdapter,
    AdapterRegistry,
  ],
  exports: [CryptoService, AdapterRegistry],
})
export class IntegrationsModule {}
