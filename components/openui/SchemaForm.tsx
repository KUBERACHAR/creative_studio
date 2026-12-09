"use client";
import { useMemo, useState } from "react";
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { openuiLibrary } from "@openuidev/react-ui/genui-lib";
import {
  formStateFromValues,
  initialValues,
  toOpenUILang,
  validate,
  valuesFromFormState,
  type UIAction,
  type UIForm,
  type UIValues,
} from "./schema";

interface Props {
  form: UIForm;
  disabled?: boolean;
  /** Called once, with every answer, after the last question (or an approval decision). */
  onSubmit: (values: UIValues, actionId: string, skipped: ReadonlySet<string>) => void | Promise<void>;
}

const BACK: UIAction = { id: "back", label: "Back", variant: "secondary", skipValidation: true };
const SKIP: UIAction = { id: "skip", label: "Skip", variant: "secondary", skipValidation: true };

/**
 * Renders the agent's question / approval form with OpenUI.
 *
 * Clarifications are asked one question at a time: Next (or Skip) moves to the
 * following question, and the agent receives all the answers together after
 * the last one, as the fal Agent SDK expects a single answer per request.
 */
export default function SchemaForm({ form, disabled, onSubmit }: Props) {
  const total = form.fields.length;
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<UIValues>(() => initialValues(form));
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const field = form.fields[step];
  const isLast = step >= total - 1;

  // The form shown right now: the current question only, or the whole approval.
  const view = useMemo<UIForm>(() => {
    if (!field) return form;
    const progress = total > 1 ? `Question ${step + 1} of ${total}` : "";
    return {
      ...form,
      description: [progress, form.description].filter(Boolean).join(" · ") || undefined,
      fields: [field],
      actions: [
        ...(step > 0 ? [BACK] : []),
        SKIP,
        { id: isLast ? "submit" : "next", label: isLast ? "Continue" : "Next", variant: "primary" },
      ],
    };
  }, [form, field, step, total, isLast]);

  const program = useMemo(() => toOpenUILang(view), [view]);
  // Pre-fill the question with its earlier answer when the user comes back to it.
  const initialState = useMemo(() => formStateFromValues(view, values), [view, values]);

  async function submit(all: UIValues, actionId: string, skips: ReadonlySet<string>) {
    setBusy(true);
    try {
      await onSubmit(all, actionId, skips);
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(event: ActionEvent) {
    if (disabled || busy || event.type !== "continue_conversation") return;
    const ctx = event.params.context as { action?: unknown } | undefined;
    const action = view.actions.find((a) => a.id === ctx?.action);
    if (!action) return;
    setErrors([]);

    // Approval: a single decision, no questions.
    if (!field) return submit(values, action.id, skipped);

    if (action.id === "back") {
      setStep((s) => Math.max(0, s - 1));
      return;
    }

    const nextSkipped = new Set(skipped);
    let nextValues = values;
    if (action.id === "skip") {
      nextSkipped.add(field.id);
      nextValues = { ...values, [field.id]: { selected: [], text: "" } };
    } else {
      const answer = valuesFromFormState(view, event.formState);
      const errs = validate(view, answer);
      if (errs[field.id]) {
        setErrors([errs[field.id]]);
        return;
      }
      nextSkipped.delete(field.id);
      nextValues = { ...values, ...answer };
    }
    setValues(nextValues);
    setSkipped(nextSkipped);

    if (isLast) await submit(nextValues, "submit", nextSkipped);
    else setStep((s) => s + 1);
  }

  return (
    <div className={`ui-form ui-form-${form.kind}`} aria-busy={busy}>
      {total > 1 && (
        <div className="ui-steps" aria-hidden="true">
          {form.fields.map((f, i) => (
            <span key={f.id} className={`ui-step ${i < step ? "done" : ""} ${i === step ? "on" : ""} ${skipped.has(f.id) ? "skipped" : ""}`} />
          ))}
        </div>
      )}
      {/* key: a fresh OpenUI form per question, so answers never carry over. */}
      <Renderer
        key={field ? step : "approval"}
        response={program}
        library={openuiLibrary}
        initialState={initialState}
        isStreaming={disabled || busy}
        onAction={handleAction}
      />
      {errors.map((e) => (
        <div key={e} className="error small">
          {e}
        </div>
      ))}
      {busy && <div className="muted small">Sending…</div>}
    </div>
  );
}
