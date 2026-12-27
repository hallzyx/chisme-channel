import type { Files } from "../../core/ports.ts";

export class R2Files implements Files {
  private bucket: R2Bucket;
  constructor(bucket: R2Bucket) { this.bucket = bucket; }
  async put(key: string, bytes: Uint8Array<ArrayBuffer>, type: string) { await this.bucket.put(key, bytes, { httpMetadata: { contentType: type } }); }
  async get(key: string) {
    const object = await this.bucket.get(key);
    return object ? new Uint8Array(await object.arrayBuffer()) : null;
  }
  async delete(keys: string[]) { await this.bucket.delete(keys); }
}
