import { Injectable } from "@nestjs/common";
import { MastodonAdapter } from "./mastodon.adapter";

// Pixelfed is Mastodon-API-compatible, so it reuses the whole Mastodon adapter;
// only the key differs. Pixelfed is photo-first, so posts should carry an image
// (its capability flags that in the catalog).
@Injectable()
export class PixelfedAdapter extends MastodonAdapter {
  override readonly key = "pixelfed";
}
