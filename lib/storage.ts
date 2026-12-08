/**
 * Where binary media goes:
 *  - Vercel Blob when BLOB_READ_WRITE_TOKEN is set (production / Vercel)
 *  - the local MEDIA_DIR folder otherwise (development)
 */
export function usingBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/** Stored copies are either a local file name or a full Blob URL. */
export function isRemoteStored(localPath: string | null | undefined): localPath is string {
  return !!localPath && /^https?:\/\//.test(localPath);
}
