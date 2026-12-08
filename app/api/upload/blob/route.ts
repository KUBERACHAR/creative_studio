import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { HttpError, requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { usingBlob } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 100);

/**
 * Issues short-lived tokens so the browser can upload attachments DIRECTLY to
 * Vercel Blob. The file never passes through this function, which avoids
 * Vercel's ~4.5 MB request-body limit. Only used when BLOB_READ_WRITE_TOKEN is set.
 */
export const POST = handle(async (req: Request) => {
  if (!usingBlob()) throw new HttpError(400, "Vercel Blob is not configured");
  const body = (await req.json()) as HandleUploadBody;
  const result = await handleUpload({
    body,
    request: req,
    onBeforeGenerateToken: async () => {
      const user = await requireUser();
      return {
        allowedContentTypes: ["image/*", "video/*", "audio/*"],
        maximumSizeInBytes: MAX_MB * 1024 * 1024,
        addRandomSuffix: true,
        tokenPayload: JSON.stringify({ userId: user.id }),
      };
    },
    // The asset row is written by POST /api/upload once the browser finishes.
    onUploadCompleted: async () => {},
  });
  return NextResponse.json(result);
});
