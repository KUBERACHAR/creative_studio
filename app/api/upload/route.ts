import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/auth";
import { newId, now, run } from "@/lib/db";
import { fal } from "@/lib/fal";
import { handle } from "@/lib/http";
import { guessMimeFromUrl, mediaTypeFromMime, type Attachment } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 100);

function kindFor(mime?: string): Attachment["kind"] {
  const t = mediaTypeFromMime(mime);
  return t === "image" || t === "video" || t === "audio" ? t : "file";
}

/**
 * Two modes:
 *  - multipart/form-data with `file`: uploaded to fal storage (server-side, FAL_KEY stays private)
 *  - JSON {url}: an external media URL the user pasted; validated and recorded as-is
 *  - JSON {url, uploaded: true, mimeType, name}: a file the browser already uploaded
 *    straight to Vercel Blob (see /api/upload/blob); just recorded
 * Either way an `assets` row is written and an Attachment is returned.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { url?: string; uploaded?: boolean; mimeType?: string; name?: string };
    let parsed: URL;
    try {
      parsed = new URL(String(body.url));
    } catch {
      throw new HttpError(400, "Invalid URL");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new HttpError(400, "Only http(s) URLs are supported");

    if (body.uploaded) {
      if (!parsed.hostname.endsWith(".blob.vercel-storage.com")) throw new HttpError(400, "Not a Vercel Blob URL");
      const mime = body.mimeType || guessMimeFromUrl(parsed.href);
      const attachment: Attachment = { kind: kindFor(mime), url: parsed.href, mimeType: mime, name: body.name?.slice(0, 300) || "upload" };
      await record(user.id, "upload", attachment);
      return NextResponse.json({ attachment });
    }

    let mime = guessMimeFromUrl(parsed.href);
    if (!mime) {
      const head = await fetch(parsed.href, { method: "HEAD" }).catch(() => null);
      mime = head?.headers.get("content-type")?.split(";")[0] || undefined;
    }
    const attachment: Attachment = { kind: kindFor(mime), url: parsed.href, mimeType: mime, name: parsed.pathname.split("/").pop() || parsed.host };
    await record(user.id, "url", attachment);
    return NextResponse.json({ attachment });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) throw new HttpError(400, "No file provided");
  if (file.size > MAX_MB * 1024 * 1024) throw new HttpError(413, `File exceeds ${MAX_MB} MB`);
  const name = (file as File).name || "upload";
  const url = await fal().storage.upload(file);
  const attachment: Attachment = { kind: kindFor(file.type), url, mimeType: file.type || undefined, name };
  await record(user.id, "upload", attachment);
  return NextResponse.json({ attachment });
});

async function record(userId: string, source: "upload" | "url", a: Attachment) {
  await run(`INSERT INTO assets (id, user_id, source, media_type, mime_type, remote_url, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    userId,
    source,
    a.kind,
    a.mimeType ?? null,
    a.url,
    JSON.stringify({ name: a.name ?? null }),
    now(),
  );
}
