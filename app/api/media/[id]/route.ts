import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { HttpError, requireUser } from "@/lib/auth";
import { get, MEDIA_DIR } from "@/lib/db";
import { handle } from "@/lib/http";
import { isRemoteStored } from "@/lib/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Serve a locally mirrored copy of a generated asset (owner only). */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const row = await get<{ local_path: string | null; mime_type: string | null; remote_url: string }>("SELECT local_path, mime_type, remote_url FROM assets WHERE id = ? AND user_id = ?",
    id,
    user.id,
  );
  if (!row) throw new HttpError(404, "Asset not found");
  if (!row.local_path) return Response.redirect(row.remote_url, 302);
  if (isRemoteStored(row.local_path)) return Response.redirect(row.local_path, 302); // Vercel Blob copy
  const file = path.join(MEDIA_DIR, path.basename(row.local_path));
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat) return Response.redirect(row.remote_url, 302);

  const type = row.mime_type || "application/octet-stream";
  const range = req.headers.get("range");
  const download = new URL(req.url).searchParams.has("download");
  const baseHeaders: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=31536000, immutable",
    ...(download ? { "Content-Disposition": `attachment; filename="${path.basename(row.local_path)}"` } : {}),
  };

  // Byte-range support so <video>/<audio> can seek.
  const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
    }
    const stream = fs.createReadStream(file, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = fs.createReadStream(file);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: { ...baseHeaders, "Content-Length": String(stat.size) },
  });
});
