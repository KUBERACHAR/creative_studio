import path from "node:path";
import { get, run, now, newId, MEDIA_DIR } from "./db";
import { touchConversation } from "./conversations";
import { usingBlob } from "./storage";
import { artifactsOf, extForMime, mediaTypeFromMime, outputTextOf, type AgentResponse } from "./types";

const MIRROR = (process.env.MIRROR_ASSETS ?? "true").toLowerCase() !== "false";
const MAX_MIRROR_BYTES = 500 * 1024 * 1024;

export interface StreamContext {
  userId: string;
  conversationId: string;
  messageId: string;
  prompt: string;
  /** Background media-mirroring jobs; awaited before the request finishes (needed on serverless). */
  pending?: Promise<void>[];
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
export async function persistSnapshot(ctx: StreamContext, s: AgentResponse) {
  await run(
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
  await touchConversation(ctx.conversationId, s.fal.conversation_id);
  await recordArtifacts(ctx, s);
}

async function recordArtifacts(ctx: StreamContext, s: AgentResponse) {
  for (const a of artifactsOf(s)) {
    const file = a.files?.find((f) => f.role === "primary") ?? a.files?.[0];
    if (!file?.url) continue;
    const exists = await get<{ id: string }>(
      "SELECT id FROM assets WHERE user_id = ? AND fal_artifact_id = ?",
      ctx.userId,
      a.id,
    );
    if (exists) continue;
    const id = newId();
    await run(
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
    if (MIRROR) {
      const job = mirrorAsset(id, file.url, file.mime_type);
      if (ctx.pending) ctx.pending.push(job);
      else void job;
    }
  }
}

/**
 * Copy generated media somewhere permanent so history survives fal URL expiry:
 * Vercel Blob in production, MEDIA_DIR locally. Never throws.
 */
export async function mirrorAsset(assetId: string, url: string, mime?: string | null) {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) return;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > MAX_MIRROR_BYTES) return;
    const type = mime || res.headers.get("content-type") || "application/octet-stream";
    const name = `${assetId}.${extForMime(type)}`;

    if (usingBlob()) {
      const { put } = await import("@vercel/blob");
      const blob = await put(`media/${name}`, res.body, { access: "public", contentType: type, addRandomSuffix: true });
      await run("UPDATE assets SET local_path = ? WHERE id = ?", blob.url, assetId);
      return;
    }

    const fs = await import("node:fs");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_MIRROR_BYTES) return;
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(MEDIA_DIR, name), buf);
    await run("UPDATE assets SET local_path = ? WHERE id = ?", name, assetId);
  } catch (err) {
    console.warn(`[mirror] failed to mirror asset ${assetId}:`, (err as Error).message);
  }
}
