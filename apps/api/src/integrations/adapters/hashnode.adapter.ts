import { Injectable } from "@nestjs/common";
import type {
  ArticlePayload,
  ArticleResult,
  ConnectInput,
  ConnectionRef,
  ConnectionResult,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
} from "../platform-adapter";

const GQL = "https://gql.hashnode.com/";

interface HashnodeCreds {
  token: string;
  publicationId: string;
}

// Hashnode via its GraphQL API and a pasted Personal Access Token (created in
// Hashnode account settings → Developer). No App Review. An ARTICLE platform:
// it implements publishArticle(); the social publish() returns unsupported.
@Injectable()
export class HashnodeAdapter implements PlatformAdapter {
  readonly key = "hashnode";
  readonly maxImages = 0;

  private creds(ref: ConnectionRef): HashnodeCreds {
    return JSON.parse(ref.credentials) as HashnodeCreds;
  }

  private async gql<T>(token: string, query: string, variables?: unknown): Promise<T> {
    const res = await fetch(GQL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: token },
      body: JSON.stringify({ query, variables }),
    });
    const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (!res.ok || json.errors?.length) {
      throw new Error(json.errors?.[0]?.message ?? `Hashnode error (HTTP ${res.status})`);
    }
    return json.data as T;
  }

  private slug(tag: string): string {
    return tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  // The user pastes a Personal Access Token (as appPassword).
  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const token = input.appPassword.trim();
    let data: {
      me: {
        id: string;
        username?: string;
        profilePicture?: string;
        publications: { edges: { node: { id: string } }[] };
      };
    };
    try {
      data = await this.gql(
        token,
        `query { me { id username profilePicture publications(first: 1) { edges { node { id } } } } }`,
      );
    } catch {
      throw new Error("Invalid Hashnode token");
    }
    const publicationId = data.me.publications.edges[0]?.node.id;
    if (!publicationId) {
      throw new Error("No Hashnode publication found for this account");
    }
    return {
      externalId: data.me.id,
      displayName: data.me.username,
      handle: data.me.username,
      avatarUrl: data.me.profilePicture,
      credentials: JSON.stringify({ token, publicationId }),
    };
  }

  async verify(ref: ConnectionRef): Promise<boolean> {
    try {
      const { token } = this.creds(ref);
      await this.gql(token, `query { me { id } }`);
      return true;
    } catch {
      return false;
    }
  }

  // Hashnode is an article platform, not a short social post network.
  async publish(_ref: ConnectionRef, _payload: PublishPayload): Promise<PublishResult> {
    return {
      status: "FAILED",
      error: "Hashnode is an article platform — use the Articles tab (publishArticle).",
    };
  }

  async publishArticle(ref: ConnectionRef, article: ArticlePayload): Promise<ArticleResult> {
    const { token, publicationId } = this.creds(ref);
    const input: Record<string, unknown> = {
      publicationId,
      title: article.title,
      contentMarkdown: article.bodyMarkdown,
      tags: (article.tags ?? [])
        .slice(0, 5)
        .map((t) => ({ slug: this.slug(t), name: t }))
        .filter((t) => t.slug.length > 0),
    };
    if (article.canonicalUrl) input.originalArticleURL = article.canonicalUrl;
    if (article.coverImageUrl) {
      input.coverImageOptions = { coverImageURL: article.coverImageUrl };
    }
    try {
      const data = await this.gql<{ publishPost: { post: { id: string; url?: string } } }>(
        token,
        `mutation Publish($input: PublishPostInput!) {
          publishPost(input: $input) { post { id url } }
        }`,
        { input },
      );
      const post = data.publishPost.post;
      return { status: "PUBLISHED", externalId: post.id, externalUrl: post.url };
    } catch (err) {
      return {
        status: "FAILED",
        error: err instanceof Error ? err.message : "Failed to publish on Hashnode",
      };
    }
  }
}
