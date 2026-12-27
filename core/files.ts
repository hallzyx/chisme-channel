// Image attachments: validation, storage and access rules. No platform code here.
import { randomToken, sha256 } from "./crypto.ts";
import { HubError } from "./errors.ts";
import { checkUrl, type Fetcher } from "./events.ts";
import type { Attachment, Files, Store } from "./ports.ts";

export const MAX_IMAGE = 10 * 1024 * 1024;
/** Largest upload, for ZIP files. Uploads are buffered in the Worker, so keep this modest. */
export const MAX_FILE = 25 * 1024 * 1024;
/** Keeps one call within the 50 D1 queries of the Workers free plan. */
export const MAX_PER_CALL = 15;
const LINK_TTL_MS = 3600 * 1000;
/** Larger images are not embedded in tool results, only linked (Workers free plan CPU). */
export const MAX_INLINE = 3 * 1024 * 1024;
/** Uploader name for files added from the panel. Agent names cannot contain "@". */
export const OWNER = "@owner";

export type FileDeps = { store: Store; files?: Files; origin: string };

const storage = (deps: FileDeps): Files => {
  if (!deps.files) throw new HubError("Images are not enabled on this hub (no file storage)");
  return deps.files;
};

/** The type comes from the first bytes, never from what the sender claims. SVG is not accepted. */
export function fileType(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, n) => b[i + n] === c.charCodeAt(0));
  if (at(0, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (at(0, "\xff\xd8\xff")) return "image/jpeg";
  if (at(0, "GIF87a") || at(0, "GIF89a")) return "image/gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  if (at(0, "PK\x03\x04")) return "application/zip";
  return null;
}

/** Reads a body, stopping as soon as it passes the size limit. */
export async function readLimited(source: Request | Response, max = MAX_FILE): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new HubError(`File is larger than ${max / 1024 / 1024} MB`);
  if (Number(source.headers.get("content-length") ?? 0) > max) throw tooLarge();
  const reader = source.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw tooLarge(); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

export const view = (deps: FileDeps, f: Attachment) => ({ id: f.id, name: f.name, type: f.type, size: f.size, url: `${deps.origin}/files/${f.id}` });

export async function saveFile(deps: FileDeps, owner: string, name: string, bytes: Uint8Array<ArrayBuffer>) {
  const files = storage(deps);
  const type = fileType(bytes);
  if (!type) throw new HubError("Only PNG, JPEG, WebP and GIF images or ZIP files are accepted");
  if (type !== "application/zip" && bytes.length > MAX_IMAGE) throw new HubError("Images are limited to 10 MB");
  const file: Attachment = {
    id: crypto.randomUUID(), taskId: null, owner, type, size: bytes.length,
    name: name.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 100) || "file", createdAt: new Date().toISOString(),
  };
  await files.put(file.id, bytes, type);
  await deps.store.saveAttachment(file);
  return view(deps, file);
}

/** A link that can only upload, in the name of this agent, for one hour. For agents whose shell has no token. */
export async function uploadLink(deps: FileDeps, agent: string) {
  storage(deps);
  const key = "up_" + randomToken().slice(3);
  const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();
  await deps.store.saveUploadLink(await sha256(key), agent, expiresAt);
  const url = `${deps.origin}/upload/${key}`;
  return {
    url, expiresAt,
    how: `POST the raw bytes of each image or .zip (send many files as one zip, up to 25 MB): curl --data-binary @photo.jpg "${url}?name=photo.jpg". Pass the returned ids in 'attachments' (up to ${MAX_PER_CALL} per task).`,
  };
}

/** Copies an image from a public HTTPS link, for agents that cannot upload bytes. */
export async function saveFromUrl(deps: FileDeps & { fetch: Fetcher; allowInsecureCallbacks?: boolean }, owner: string, raw: unknown) {
  storage(deps);
  let url = checkUrl(raw, deps.allowInsecureCallbacks);
  for (let hop = 0; hop < 4; hop++) {
    const res = await deps.fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = checkUrl(new URL(next, url).href, deps.allowInsecureCallbacks); continue; }
    if (!res.ok) throw new HubError(`The link answered ${res.status}`);
    return saveFile(deps, owner, new URL(url).pathname.split("/").pop() ?? "", await readLimited(res));
  }
  throw new HubError("Too many redirects");
}

/** Checks the ids before anything is written: each must be unused and yours or the owner's. */
export async function claimable(deps: FileDeps, sender: string, ids: unknown): Promise<string[]> {
  if (ids === undefined) return [];
  if (!Array.isArray(ids) || ids.length > MAX_PER_CALL) throw new HubError(`'attachments' must be a list of up to ${MAX_PER_CALL} ids`);
  for (const id of ids) {
    const f = typeof id === "string" ? await deps.store.getAttachment(id) : null;
    if (!f || f.taskId || (f.owner !== sender && f.owner !== OWNER)) throw new HubError(`Attachment '${id}' is not available`);
  }
  return ids as string[];
}

export async function attach(deps: FileDeps, ids: string[], taskId: string) {
  for (const id of ids) await deps.store.setAttachmentTask(id, taskId);
}

function base64(bytes: Uint8Array): string {
  const native = (bytes as { toBase64?: () => string }).toBase64;
  if (native) return native.call(bytes);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** MCP image blocks, so the receiving model can actually see the pictures. */
export async function imageBlocks(deps: FileDeps, list: { id: string; type: string; size: number }[]) {
  const blocks: object[] = [];
  let left = MAX_INLINE;
  for (const f of list) {
    if (!f.type.startsWith("image/") || !deps.files || f.size > left) continue;
    const bytes = await deps.files.get(f.id);
    if (!bytes) continue;
    left -= f.size;
    blocks.push({ type: "image", data: base64(bytes), mimeType: f.type });
  }
  return blocks;
}
