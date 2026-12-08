"use client";
import { useState } from "react";
import { GENERATION_TASKS } from "@/lib/types";
import type { Skill } from "./types";

interface Props {
  initial: Partial<Skill>;
  onSave: (s: Omit<Skill, "id">) => Promise<void>;
  onClose: () => void;
}

export default function SkillEditor({ initial, onSave, onClose }: Props) {
  const [name, setName] = useState(initial.name ?? "");
  const [icon, setIcon] = useState(initial.icon ?? "✨");
  const [description, setDescription] = useState(initial.description ?? "");
  const [promptTemplate, setTemplate] = useState(initial.promptTemplate ?? "");
  const [models, setModels] = useState<Record<string, string>>(initial.preferredModels ?? {});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const pm = Object.fromEntries(Object.entries(models).filter(([, v]) => v.trim()));
      await onSave({ name, icon, description, promptTemplate, preferredModels: pm });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={save}>
        <h3>{initial.id ? "Edit skill" : "New skill"}</h3>
        <div className="row">
          <label style={{ width: 70 }}>
            Icon
            <input value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} />
          </label>
          <label style={{ flex: 1 }}>
            Name
            <input value={name} required maxLength={60} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <label>
          Description
          <input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Prompt template
          <textarea
            rows={5}
            required
            value={promptTemplate}
            onChange={(e) => setTemplate(e.target.value)}
            placeholder="e.g. Create a watercolor poster of {{input}} in 2:3 aspect ratio"
          />
          <span className="muted small">
            Use <code>{"{{input}}"}</code> where your message text should go. Without it, your text is appended.
          </span>
        </label>
        <details>
          <summary className="small">Preferred models (optional)</summary>
          {GENERATION_TASKS.map(({ task, label }) => (
            <label key={task}>
              {label}
              <input
                placeholder="Auto"
                value={models[task] ?? ""}
                onChange={(e) => setModels((m) => ({ ...m, [task]: e.target.value }))}
              />
            </label>
          ))}
        </details>
        {err && <div className="error">{err}</div>}
        <div className="ui-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save skill"}</button>
        </div>
      </form>
    </div>
  );
}
