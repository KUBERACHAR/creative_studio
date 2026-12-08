/**
 * OpenUI-style declarative form schema.
 *
 * The agent never ships UI code; it emits structured `fal.input_request` items.
 * We translate those into this small, renderer-agnostic schema (fields +
 * actions), render it with <SchemaForm/>, and translate the submitted values
 * back into the exact `AgentAnswer` shape the fal Agent SDK expects.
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

export function toAgentAnswer(form: UIForm, values: UIValues, actionId: string): AgentAnswer {
  if (form.kind === "approval") {
    return { kind: "approval", decision: actionId === "reject" ? "reject" : "approve" };
  }
  return {
    kind: "answers",
    answers: form.fields.map((f) => {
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
