/**
 * Declarative form schema for the agent's questions and approvals, rendered
 * with OpenUI (https://www.openui.com/).
 *
 * The agent never ships UI code; it emits structured `fal.input_request` items.
 * We translate those into this small schema (fields + actions), compile it to
 * OpenUI Lang with `toOpenUILang()`, render that with OpenUI's <Renderer/> (see
 * <SchemaForm/>), read the submitted OpenUI form state back with
 * `valuesFromFormState()`, and convert it into the exact `AgentAnswer` shape
 * the fal Agent SDK expects.
 */
import type { AgentAnswer, AgentInputRequest } from "@/lib/types";

export interface UIOption {
  value: string;
  label: string;
  description?: string;
}

export type UIField = {
  type: "choice";
  id: string;
  label: string;
  multiple: boolean;
  options: UIOption[];
  allowText: boolean;
  textPlaceholder?: string;
  required: true;
};

export interface UIAction {
  id: string;
  label: string;
  variant: "primary" | "secondary" | "danger";
  /** Actions that submit without validating fields (e.g. reject). */
  skipValidation?: boolean;
}

export interface UIForm {
  id: string;
  kind: "clarification" | "approval";
  title: string;
  description?: string;
  fields: UIField[];
  actions: UIAction[];
  expiresAt?: string;
}

export type UIValues = Record<string, { selected: string[]; text: string }>;

export function formFromInputRequest(req: AgentInputRequest): UIForm {
  if (req.kind === "clarification") {
    return {
      id: req.id,
      kind: "clarification",
      title: req.prompt || "The agent has a few questions",
      expiresAt: req.expires_at,
      fields: req.questions.map((q) => ({
        type: "choice",
        id: q.id,
        label: q.text,
        multiple: q.multiple,
        options: q.options.map((o) => ({ value: o.id, label: o.label, description: o.description })),
        allowText: q.allow_text,
        textPlaceholder: q.options.length ? "Or type your own answer…" : "Type your answer…",
        required: true,
      })),
      actions: [{ id: "submit", label: "Continue", variant: "primary" }],
    };
  }
  const labels: Record<string, UIAction> = {
    approve: { id: "approve", label: "Approve & run", variant: "primary" },
    reject: { id: "reject", label: "Reject", variant: "danger", skipValidation: true },
  };
  return {
    id: req.id,
    kind: "approval",
    title: req.prompt || "Approval required",
    description: "The agent is waiting for your go-ahead before running this step.",
    expiresAt: req.expires_at,
    fields: [],
    actions: (req.accepted_answers?.length ? req.accepted_answers : ["approve", "reject"]).map((a) => labels[a]),
  };
}

export function initialValues(form: UIForm): UIValues {
  return Object.fromEntries(form.fields.map((f) => [f.id, { selected: [], text: "" }]));
}

/** Returns an error message per invalid field (empty object when valid). */
export function validate(form: UIForm, values: UIValues): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of form.fields) {
    const v = values[f.id] ?? { selected: [], text: "" };
    if (v.selected.length === 0 && !v.text.trim()) errors[f.id] = "Pick an option or type an answer";
    else if (!f.multiple && v.selected.length > 1) errors[f.id] = "Choose only one option";
    else if (v.text.length > 2000) errors[f.id] = "Answer is too long (max 2000 characters)";
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* OpenUI Lang compilation                                              */
/* ------------------------------------------------------------------ */

/** Name of the OpenUI Form; its fields are reported under this key. */
export const OPENUI_FORM_NAME = "agent_input";

// Field names inside the OpenUI form are index-based so arbitrary agent ids
// (spaces, quotes, dots) can never break the program or collide.
const choiceName = (i: number) => `q${i}`;
const textName = (i: number) => `q${i}_text`;
const checkName = (j: number) => `o${j}`;

/** OpenUI Lang string literal (double-quoted, backslash-escaped). */
const str = (s: string) => JSON.stringify(s);

/**
 * Compile a UIForm into an OpenUI Lang program for the built-in
 * `openuiLibrary` (Card, Form, FormControl, RadioGroup, CheckBoxGroup, Input,
 * Buttons, Button). Every button fires `@ToAssistant` with `{action: <id>}`
 * as context, which <Renderer onAction> receives.
 */
export function toOpenUILang(form: UIForm): string {
  const lines: string[] = [];
  const controls: string[] = [];

  const subtitle = [form.description, form.expiresAt ? `Expires ${new Date(form.expiresAt).toLocaleString()}` : ""]
    .filter(Boolean)
    .join(" · ");
  lines.push(`header = CardHeader(${str(form.title)}${subtitle ? `, ${str(subtitle)}` : ""})`);

  form.fields.forEach((f, i) => {
    const hasOptions = f.options.length > 0;
    if (hasOptions) {
      const items = f.options.map((o, j) => {
        const id = `q${i}o${j}`;
        lines.push(
          f.multiple
            ? `${id} = CheckBoxItem(${str(o.label)}, ${str(o.description ?? "")}, ${str(checkName(j))})`
            : `${id} = RadioItem(${str(o.label)}, ${str(o.description ?? "")}, ${str(o.value)})`,
        );
        return id;
      });
      // Required only when there is no free-text alternative; the
      // "option OR text" rule is enforced by validate() on submit.
      const rules = f.allowText ? "null" : "{required: true}";
      const input = f.multiple
        ? `CheckBoxGroup(${str(choiceName(i))}, [${items.join(", ")}], ${rules})`
        : `RadioGroup(${str(choiceName(i))}, [${items.join(", ")}], null, ${rules})`;
      const hint = f.multiple ? "Choose any that apply" : "Choose one";
      lines.push(`c${i} = FormControl(${str(f.label)}, ${input}, ${str(hint)})`);
      controls.push(`c${i}`);
    }
    if (f.allowText || !hasOptions) {
      const rules = hasOptions ? "{maxLength: 2000}" : "{required: true, maxLength: 2000}";
      const label = hasOptions ? "Your own answer (optional)" : f.label;
      lines.push(
        `t${i} = FormControl(${str(label)}, Input(${str(textName(i))}, ${str(f.textPlaceholder ?? "")}, "text", ${rules}))`,
      );
      controls.push(`t${i}`);
    }
  });

  const buttons = form.actions.map((a, k) => {
    // Primary buttons validate the OpenUI form before firing; secondary
    // ones (e.g. Reject) don't — matching `skipValidation`.
    const variant = a.variant === "primary" && !a.skipValidation ? "primary" : "secondary";
    const type = a.variant === "danger" ? "destructive" : "normal";
    lines.push(`b${k} = Button(${str(a.label)}, @ToAssistant(${str(a.label)}, {action: ${str(a.id)}}), ${str(variant)}, ${str(type)})`);
    return `b${k}`;
  });
  lines.push(`btns = Buttons([${buttons.join(", ")}])`);
  lines.push(`frm = Form(${str(OPENUI_FORM_NAME)}, btns, [${controls.join(", ")}])`);
  lines.push(`card = Card([header, frm])`);

  return [`root = Stack([card])`, ...lines].join("\n");
}

/** Unwrap OpenUI's `{ value, componentType }` field wrapper. */
function fieldValue(v: unknown): unknown {
  if (v && typeof v === "object" && !Array.isArray(v) && "value" in v) return (v as { value: unknown }).value;
  return v;
}

/** Map OpenUI form state (from an action event) back into UIValues. */
export function valuesFromFormState(form: UIForm, formState: Record<string, unknown> | undefined): UIValues {
  const raw = formState?.[OPENUI_FORM_NAME];
  const fields = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const values = initialValues(form);
  form.fields.forEach((f, i) => {
    const choice = fieldValue(fields[choiceName(i)]);
    let selected: string[] = [];
    if (f.multiple && choice && typeof choice === "object") {
      const checked = choice as Record<string, boolean>;
      selected = f.options.filter((_, j) => checked[checkName(j)]).map((o) => o.value);
    } else if (typeof choice === "string" && f.options.some((o) => o.value === choice)) {
      selected = [choice];
    }
    const text = fieldValue(fields[textName(i)]);
    values[f.id] = { selected, text: typeof text === "string" ? text : "" };
  });
  return values;
}

/**
 * Inverse of valuesFromFormState: OpenUI `initialState` that pre-fills the
 * form with earlier answers (used when the user steps Back to a question).
 */
export function formStateFromValues(form: UIForm, values: UIValues): Record<string, unknown> {
  const fields: Record<string, { value: unknown; componentType: string }> = {};
  form.fields.forEach((f, i) => {
    const v = values[f.id];
    if (!v) return;
    if (f.options.length && v.selected.length) {
      fields[choiceName(i)] = f.multiple
        ? {
            componentType: "CheckBoxGroup",
            value: Object.fromEntries(f.options.map((o, j) => [checkName(j), v.selected.includes(o.value)])),
          }
        : { componentType: "RadioGroup", value: v.selected[0] };
    }
    if (v.text) fields[textName(i)] = { componentType: "Input", value: v.text };
  });
  return { [OPENUI_FORM_NAME]: fields };
}

/** Sent as the text of a skipped question that accepts free text. */
export const SKIPPED_TEXT = "(Skipped by the user — use your best judgment.)";

export function toAgentAnswer(
  form: UIForm,
  values: UIValues,
  actionId: string,
  skipped: ReadonlySet<string> = new Set(),
): AgentAnswer {
  if (form.kind === "approval") {
    return { kind: "approval", decision: actionId === "reject" ? "reject" : "approve" };
  }
  return {
    kind: "answers",
    answers: form.fields.map((f) => {
      if (skipped.has(f.id)) {
        return { question_id: f.id, selected_option_ids: [], ...(f.allowText ? { text: SKIPPED_TEXT } : {}) };
      }
      const v = values[f.id] ?? { selected: [], text: "" };
      const text = f.allowText ? v.text.trim() : "";
      return {
        question_id: f.id,
        selected_option_ids: Array.from(new Set(v.selected)),
        ...(text ? { text } : {}),
      };
    }),
  };
}
