declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    AMAZON_ENCRYPTION_KEY?: string;
    BUCKET?: R2Bucket;
  }
}
