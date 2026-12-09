"use client";
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { api } from "@/lib/client";
import { guessMimeFromUrl, type Attachment } from "@/lib/types";
import type { Skill } from "./types";
import { ArrowUp, FileText, Film, Link2, Music, RotateCcw, Square, Star, Upload, X } from "lucide-react";

export interface ComposerHandle {
  addAttachment: (a: Attachment) => void;
  focus: () => void;
}

interface Props {
  busy: boolean;
  activeSkill: Skill | null;
  onClearSkill: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onSaveAsSkill: (text: string) => void;
  toolbar?: React.ReactNode;
  /** "blob": upload straight from the browser to Vercel Blob; "server": via /api/upload. */
  uploadMode?: "blob" | "server";
}

type Pending = Attachment & { uploading?: boolean; error?: string; key: string };

const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { busy, activeSkill, onClearSkill, onSend, onStop, onSaveAsSkill, toolbar, uploadMode = "server" },
  ref,
) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<Pending[]>([]);
  const [urlMode, setUrlMode] = useState(false);
  const [url, setUrl] = useState("");
  const [drag, setDrag] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    addAttachment: (a) => setItems((s) => [...s, { ...a, key: crypto.randomUUID() }]),
    focus: () => taRef.current?.focus(),
  }));

  async function uploadFiles(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      const key = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      const kind: Attachment["kind"] = file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
          ? "video"
          : file.type.startsWith("audio/")
            ? "audio"
            : "file";
      setItems((s) => [...s, { key, kind, url: preview, mimeType: file.type, name: file.name, uploading: true }]);
      try {
        let attachment: Attachment;
        if (uploadMode === "blob") {
          // Direct browser -> Vercel Blob upload (bypasses the serverless body-size limit).
          const { upload } = await import("@vercel/blob/client");
          const safeName = file.name.replace(/[^\w.-]+/g, "_") || "upload";
          const blob = await upload(`uploads/${safeName}`, file, {
            access: "public",
            handleUploadUrl: "/api/upload/blob",
            multipart: file.size > 8 * 1024 * 1024,
          });
          ({ attachment } = await api<{ attachment: Attachment }>("/api/upload", {
            method: "POST",
            json: { url: blob.url, uploaded: true, mimeType: file.type || undefined, name: file.name },
          }));
        } else {
          const fd = new FormData();
          fd.append("file", file);
          ({ attachment } = await api<{ attachment: Attachment }>("/api/upload", { method: "POST", body: fd }));
        }
        setItems((s) => s.map((it) => (it.key === key ? { ...attachment, key } : it)));
      } catch (e) {
        setItems((s) => s.map((it) => (it.key === key ? { ...it, uploading: false, error: (e as Error).message } : it)));
      }
    }
  }

  async function addUrl(u: string) {
    const key = crypto.randomUUID();
    const mime = guessMimeFromUrl(u);
    setItems((s) => [...s, { key, kind: mime?.startsWith("image/") ? "image" : "file", url: u, mimeType: mime, name: u, uploading: true }]);
    try {
      const { attachment } = await api<{ attachment: Attachment }>("/api/upload", { method: "POST", json: { url: u } });
      setItems((s) => s.map((it) => (it.key === key ? { ...attachment, key } : it)));
    } catch (e) {
      setItems((s) => s.map((it) => (it.key === key ? { ...it, uploading: false, error: (e as Error).message } : it)));
    }
  }

  const uploading = items.some((i) => i.uploading);
  const ready = items.filter((i) => !i.uploading && !i.error);
  const canSend = !busy && !uploading && (text.trim().length > 0 || ready.length > 0 || !!activeSkill);

  function send() {
    if (!canSend) return;
    onSend(text, ready.map(({ key: _k, uploading: _u, error: _e, ...a }) => a));
    setText("");
    setItems([]);
  }

  return (
    <div
      className={`composer ${drag ? "drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
      }}
    >
      {(items.length > 0 || activeSkill) && (
        <div className="attachments">
          {activeSkill && (
            <span className="chip skill-chip">
              {activeSkill.icon} {activeSkill.name}
              <button onClick={onClearSkill} title="Remove skill" aria-label="Remove skill"><X className="ico" aria-hidden /></button>
            </span>
          )}
          {items.map((it) => (
            <span key={it.key} className={`chip att ${it.error ? "bad" : ""}`} title={it.error ?? it.name}>
              {it.kind === "image" || (it.kind === "artifact" && it.mimeType?.startsWith("image/")) ? (
                <img src={it.url} alt="" />
              ) : (
                <span className="att-icon">{it.kind === "video" ? <Film className="ico" aria-hidden /> : it.kind === "audio" ? <Music className="ico" aria-hidden /> : it.kind === "artifact" ? <RotateCcw className="ico" aria-hidden /> : <FileText className="ico" aria-hidden />}</span>
              )}
              <span className="ellipsis">{it.uploading ? "Uploading…" : it.error ? "Failed" : it.name ?? it.kind}</span>
              <button onClick={() => setItems((s) => s.filter((x) => x.key !== it.key))} title="Remove" aria-label="Remove"><X className="ico" aria-hidden /></button>
            </span>
          ))}
        </div>
      )}

      {urlMode && (
        <form
          className="url-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) addUrl(url.trim());
            setUrl("");
            setUrlMode(false);
          }}
        >
          <input autoFocus placeholder="https://example.com/image.png" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="secondary small">Attach</button>
          <button type="button" className="link small" onClick={() => setUrlMode(false)}>Cancel</button>
        </form>
      )}

      <textarea
        ref={taRef}
        rows={1}
        value={text}
        placeholder={
          activeSkill
            ? activeSkill.promptTemplate.includes("{{input}}")
              ? `What should “${activeSkill.name}” be about?`
              : "Optional extra instructions…"
            : "Describe what you want to create… (drop or paste images to use as references)"
        }
        onChange={(e) => {
          setText(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = Math.min(e.target.scrollHeight, 240) + "px";
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files);
          if (files.length) {
            e.preventDefault();
            uploadFiles(files);
            return;
          }
          const t = e.clipboardData.getData("text").trim();
          if (/^https?:\/\/\S+$/.test(t) && guessMimeFromUrl(t)) {
            e.preventDefault();
            addUrl(t);
          }
        }}
      />

      <div className="composer-bar">
        <button
          className="icon-btn upload-btn"
          title="Upload image, video or audio"
          aria-label="Upload image, video or audio"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="ico" aria-hidden />
          <span>Upload</span>
        </button>
        <button className="icon-btn" title="Attach media by URL" aria-label="Attach media by URL" onClick={() => setUrlMode((m) => !m)}><Link2 className="ico" aria-hidden /></button>
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          accept="image/*,video/*,audio/*"
          onChange={(e) => {
            if (e.target.files) uploadFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {toolbar}
        <span className="spacer" />
        {text.trim() && (
          <button className="link small" onClick={() => onSaveAsSkill(text)} title="Save this prompt as a reusable skill">
            <Star className="ico" aria-hidden /> Save as skill
          </button>
        )}
        {busy ? (
          <button className="danger" onClick={onStop}><Square className="ico" aria-hidden /> Stop</button>
        ) : (
          <button className="primary" disabled={!canSend} onClick={send}>Send <ArrowUp className="ico" aria-hidden /></button>
        )}
      </div>
    </div>
  );
});

export default Composer;
