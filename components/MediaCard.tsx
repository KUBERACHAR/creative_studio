"use client";
import { useState } from "react";
import { mediaTypeFromMime, type AgentArtifact, type Attachment } from "@/lib/types";
import { Download, ExternalLink, FileText, Headphones, RotateCcw } from "lucide-react";

interface Props {
  artifact: AgentArtifact;
  localUrl?: string | null;
  onReference?: (a: Attachment) => void;
}

/** Inline renderer for a generated artifact: image, video, audio, 3D or file. */
export default function MediaCard({ artifact, localUrl, onReference }: Props) {
  const [zoom, setZoom] = useState(false);
  const [broken, setBroken] = useState(false);
  const file = artifact.files?.find((f) => f.role === "primary") ?? artifact.files?.[0];

  if (!file) {
    if (artifact.data == null) return null;
    return (
      <div className="media-card">
        <div className="media-meta">
          <span className="badge">{artifact.kind}</span>
        </div>
        <pre className="data">{JSON.stringify(artifact.data, null, 2)}</pre>
      </div>
    );
  }

  const type = artifact.media_type ?? mediaTypeFromMime(file.mime_type);
  // Prefer the locally mirrored copy (survives fal URL expiry); fall back to the CDN URL.
  const src = !broken && localUrl ? localUrl : file.url;
  const downloadHref = localUrl ? `${localUrl}?download=1` : file.url;
  const expired = file.url_expires_at && !localUrl && new Date(file.url_expires_at) < new Date();
  const title = (artifact.metadata?.title as string | undefined) ?? (artifact.metadata?.prompt as string | undefined);

  const reference = () =>
    onReference?.({
      kind: "artifact",
      artifactId: artifact.id,
      url: file.url,
      mimeType: file.mime_type,
      name: `${type} ${artifact.id.slice(0, 6)}`,
    });

  return (
    <div className={`media-card media-${type}`}>
      {type === "image" && (
        <img src={src} alt={title ?? "Generated image"} loading="lazy" onClick={() => setZoom(true)} onError={() => setBroken(true)} />
      )}
      {type === "video" && <video src={src} controls playsInline preload="metadata" onError={() => setBroken(true)} />}
      {type === "audio" && (
        <div className="audio-wrap">
          <span className="audio-icon"><Headphones className="ico" aria-hidden /></span>
          <audio src={src} controls preload="metadata" onError={() => setBroken(true)} />
        </div>
      )}
      {type === "3d" && (
        <model-viewer
          src={src}
          camera-controls=""
          auto-rotate=""
          shadow-intensity="1"
          style={{ width: "100%", height: 360, background: "var(--panel-2)", borderRadius: 10 }}
        />
      )}
      {type === "file" && (
        <a className="file-link" href={src} target="_blank" rel="noreferrer">
          <FileText className="ico" aria-hidden /> {file.mime_type || "file"}
        </a>
      )}

      <div className="media-meta">
        <span className="badge">{type}</span>
        {title && <span className="muted small ellipsis">{title}</span>}
        {expired && <span className="error small">URL expired</span>}
        <span className="spacer" />
        <a className="icon-btn" href={src} target="_blank" rel="noreferrer" title="Open in new tab" aria-label="Open in new tab"><ExternalLink className="ico" aria-hidden /></a>
        <a className="icon-btn" href={downloadHref} download title="Download" aria-label="Download"><Download className="ico" aria-hidden /></a>
        {onReference && (type === "image" || type === "video" || type === "audio") && (
          <button className="icon-btn" onClick={reference} title="Use as reference in the next message">
            <RotateCcw className="ico" aria-hidden /> Reuse
          </button>
        )}
      </div>

      {zoom && type === "image" && (
        <div className="lightbox" onClick={() => setZoom(false)}>
          <img src={src} alt="" />
        </div>
      )}
    </div>
  );
}
