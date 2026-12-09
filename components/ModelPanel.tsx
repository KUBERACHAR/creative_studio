"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { GENERATION_TASKS, type ModelOverrides } from "@/lib/types";
import type { ModelCatalog } from "./types";
import { ShieldCheck, SlidersHorizontal } from "lucide-react";

interface Props {
  value: ModelOverrides;
  onChange: (v: ModelOverrides) => void;
}

/** Model selection: agent reasoning model + preferred media model per task ("Auto" = agent decides). */
export default function ModelPanel({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || catalog) return;
    api<ModelCatalog>("/api/models").then(setCatalog).catch((e) => setErr(e.message));
  }, [open, catalog]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pinned = Object.values(value.preferredModels ?? {}).filter(Boolean).length + (value.agentModel ? 1 : 0);

  return (
    <div className="model-panel" ref={ref}>
      <button className={`chip-btn ${pinned ? "on" : ""}`} onClick={() => setOpen((o) => !o)} title="Choose models">
        <SlidersHorizontal className="ico" aria-hidden /> Models{pinned ? ` · ${pinned} pinned` : " · Auto"}
      </button>
      {value.reviewBeforeGenerating && <span className="chip-btn on" title="Agent asks for approval before generating"><ShieldCheck className="ico" aria-hidden /> Review</span>}
      {open && (
        <div className="popover">
          <div className="popover-title">Generation settings</div>
          {err && <div className="error small">{err}</div>}
          {catalog?.errors.length ? <div className="muted small">Some model lists could not be loaded; you can still type an endpoint id.</div> : null}

          <label>
            Agent (reasoning) model
            <select value={value.agentModel ?? ""} onChange={(e) => onChange({ ...value, agentModel: e.target.value || undefined })}>
              <option value="">Auto (default)</option>
              {catalog?.agentModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                  {m.tag ? ` (${m.tag})` : ""}
                </option>
              ))}
            </select>
          </label>

          {GENERATION_TASKS.map(({ task, label }) => {
            const list = catalog?.mediaModels[task] ?? [];
            return (
              <label key={task}>
                {label} model
                <input
                  list={`models-${task}`}
                  placeholder="Auto — let the agent choose"
                  value={value.preferredModels?.[task] ?? ""}
                  onChange={(e) => {
                    const pm = { ...(value.preferredModels ?? {}) };
                    if (e.target.value.trim()) pm[task] = e.target.value.trim();
                    else delete pm[task];
                    onChange({ ...value, preferredModels: pm });
                  }}
                />
                <datalist id={`models-${task}`}>
                  {list.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </datalist>
              </label>
            );
          })}

          <label className="row">
            <input
              type="checkbox"
              checked={!!value.reviewBeforeGenerating}
              onChange={(e) => onChange({ ...value, reviewBeforeGenerating: e.target.checked || undefined })}
            />
            Ask for my approval before each generation
          </label>
          <button className="link small" onClick={() => onChange({})}>Reset to Auto</button>
        </div>
      )}
    </div>
  );
}
