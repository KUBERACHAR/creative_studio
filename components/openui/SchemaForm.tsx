"use client";
import { useState } from "react";
import { initialValues, validate, type UIForm, type UIValues } from "./schema";

interface Props {
  form: UIForm;
  disabled?: boolean;
  onSubmit: (values: UIValues, actionId: string) => void | Promise<void>;
}

/** Generic renderer for the OpenUI-style form schema. */
export default function SchemaForm({ form, disabled, onSubmit }: Props) {
  const [values, setValues] = useState<UIValues>(() => initialValues(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  function toggle(fieldId: string, value: string, multiple: boolean) {
    setValues((v) => {
      const cur = v[fieldId] ?? { selected: [], text: "" };
      const selected = multiple
        ? cur.selected.includes(value)
          ? cur.selected.filter((s) => s !== value)
          : [...cur.selected, value]
        : cur.selected[0] === value
          ? []
          : [value];
      return { ...v, [fieldId]: { ...cur, selected } };
    });
    setErrors((e) => ({ ...e, [fieldId]: "" }));
  }

  async function act(actionId: string, skipValidation?: boolean) {
    if (!skipValidation) {
      const errs = validate(form, values);
      setErrors(errs);
      if (Object.values(errs).some(Boolean)) return;
    }
    setBusy(actionId);
    try {
      await onSubmit(values, actionId);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={`ui-form ui-form-${form.kind}`}>
      <div className="ui-form-head">
        <span className="ui-form-icon">{form.kind === "approval" ? "🛡️" : "❓"}</span>
        <div>
          <div className="ui-form-title">{form.title}</div>
          {form.description && <div className="muted small">{form.description}</div>}
          {form.expiresAt && <div className="muted small">Expires {new Date(form.expiresAt).toLocaleString()}</div>}
        </div>
      </div>

      {form.fields.map((f) => {
        const v = values[f.id] ?? { selected: [], text: "" };
        return (
          <fieldset key={f.id} className="ui-field" disabled={disabled || !!busy}>
            <legend>
              {f.label}
              {f.multiple && <span className="muted small"> · choose any</span>}
            </legend>
            {f.options.length > 0 && (
              <div className="ui-options" role={f.multiple ? "group" : "radiogroup"}>
                {f.options.map((o) => {
                  const on = v.selected.includes(o.value);
                  return (
                    <button
                      type="button"
                      key={o.value}
                      role={f.multiple ? "checkbox" : "radio"}
                      aria-checked={on}
                      className={`ui-option ${on ? "on" : ""}`}
                      onClick={() => toggle(f.id, o.value, f.multiple)}
                      title={o.description}
                    >
                      <span className="ui-check">{on ? (f.multiple ? "☑" : "◉") : f.multiple ? "☐" : "○"}</span>
                      <span>
                        {o.label}
                        {o.description && <span className="ui-option-desc">{o.description}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {f.allowText && (
              <input
                className="ui-text"
                placeholder={f.textPlaceholder}
                value={v.text}
                maxLength={2000}
                onChange={(e) => {
                  const text = e.target.value;
                  setValues((s) => ({ ...s, [f.id]: { ...(s[f.id] ?? { selected: [] }), text } }));
                  setErrors((er) => ({ ...er, [f.id]: "" }));
                }}
              />
            )}
            {errors[f.id] && <div className="error small">{errors[f.id]}</div>}
          </fieldset>
        );
      })}

      <div className="ui-actions">
        {form.actions.map((a) => (
          <button
            key={a.id}
            type="button"
            className={a.variant}
            disabled={disabled || !!busy}
            onClick={() => act(a.id, a.skipValidation)}
          >
            {busy === a.id ? "Sending…" : a.label}
          </button>
        ))}
      </div>
    </div>
  );
}
