import fs from "node:fs";
import path from "node:path";
import { get, run, now, newId, MEDIA_DIR } from "./db";
import { touchConversation } from "./conversations";
import { artifactsOf, extForMime, mediaTypeFromMime, outputTextOf, type AgentResponse } from "./types";

const MIRROR = (process.env.MIRROR_ASSETS ?? "true").toLowerCase() !== "false";
const MAX_MIRROR_BYTES = 500 * 1024 * 1024;

export interface StreamContext {
  userId: string;
  conversationId: string;
  messageId: string;
  prompt: string;
}

/** Convert an SDK view (with getters) into the plain wire/storage shape. */
export function plain(view: AgentResponse): AgentResponse {
  return JSON.parse(JSON.stringify(view)) as AgentResponse;
}

function costOf(s: AgentResponse): number {
  const c = s.usage?.cost;
  return c?.settled ?? c?.estimated ?? 0;
}

/** Persist the latest snapshot onto the assistant message and record any new artifacts. */
export function persistSnapshot(ctx: StreamContext, s: AgentResponse) {
  run(
    `UPDATE messages
        SET fal_response_id = ?, status = ?, phase = ?, snapshot = ?, content = ?, cost_usd = ?, updated_at = ?
      WHERE id = ?`,
    s.id,
    s.status,
    s.fal.phase,
    JSON.stringify(s),
    outputTextOf(s),
    costOf(s),
    now(),
    ctx.messageId,
  );
  touchConversation(ctx.conversationId, s.fal.conversation_id);
  recordArtifacts(ctx, s);
}

function recordArtifacts(ctx: StreamContext, s: AgentResponse) {
  for (const a of artifactsOf(s)) {
    const file = a.files?.find((f) => f.role === "primary") ?? a.files?.[0];
    if (!file?.url) continue;
    const exists = get<{ id: string }>(
      "SELECT id FROM assets WHERE user_id = ? AND fal_artifact_id = ?",
      ctx.userId,
      a.id,
    );
    if (exists) continue;
    const id = newId();
    run(
      `INSERT INTO assets (id, user_id, conversation_id, message_id, source, fal_artifact_id, media_type,
                           mime_type, remote_url, url_expires_at, prompt, metadata, created_at)
       VALUES (?, ?, ?, ?, 'generated', ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      ctx.userId,
      ctx.conversationId,
      ctx.messageId,
      a.id,
      a.media_type ?? mediaTypeFromMime(file.mime_type),
      file.mime_type ?? null,
      file.url,
      file.url_expires_at ?? null,
      ctx.prompt.slice(0, 2000),
      JSON.stringify({ kind: a.kind, produced_by: a.produced_by ?? null, metadata: a.metadata ?? null }),
      now(),
    );
    if (MIRROR) void mirrorAsset(id, file.url, file.mime_type);
  }
}

/** Download a copy of generated media into MEDIA_DIR so history survives URL expiry. */
export async function mirrorAsset(assetId: string, url: string, mime?: string | null) {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) return;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > MAX_MIRROR_BYTES) return;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_MIRROR_BYTES) return;
    const name = `${assetId}.${extForMime(mime || res.headers.get("content-type"))}`;
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(MEDIA_DIR, name), buf);
    run("UPDATE assets SET local_path = ? WHERE id = ?", name, assetId);
  } catch (err) {
    console.warn(`[mirror] failed to mirror asset ${assetId}:`, (err as Error).message);
  }
}
