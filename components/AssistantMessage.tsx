"use client";
import { useMemo, useState } from "react";
import Markdown from "./Markdown";
import MediaCard from "./MediaCard";
import SchemaForm from "./openui/SchemaForm";
import { formFromInputRequest, toAgentAnswer } from "./openui/schema";
import { Check, ChevronDown, ChevronRight, CircleHelp, Lightbulb, ListChecks, ShieldCheck, Square, Wrench, X } from "lucide-react";
import {
  isSettled,
  type AgentActivity,
  type AgentAnswer,
  type AgentArtifact,
  type AgentBlock,
  type AgentInputRequest,
  type AgentOperation,
  type AssetMap,
  type Attachment,
  type ChatMessage,
} from "@/lib/types";

interface Props {
  message: ChatMessage;
  assets: AssetMap;
  streaming: boolean;
  error?: string;
  onAnswer: (message: ChatMessage, inputRequestId: string, answer: AgentAnswer) => Promise<void>;
  onCancel: (message: ChatMessage) => void;
  onReference: (a: Attachment) => void;
  onRetry: (message: ChatMessage) => void;
}

const STATUS_LABEL: Record<string, string> = {
  queued: "Queued",
  running: "Working",
  waiting_for_input: "Waiting for you",
  cancelling: "Cancelling",
  finished: "Done",
};

export default function AssistantMessage({ message, assets, streaming, error, onAnswer, onCancel, onReference, onRetry }: Props) {
  const s = message.snapshot;
  const settled = isSettled(s) || message.status === "failed";
  const artifactsById = useMemo(() => {
    const m = new Map<string, AgentArtifact>();
    for (const i of s?.output ?? []) if (i.type === "fal.artifact") m.set(i.id, i);
    return m;
  }, [s]);

  if (!s) {
    return (
      <div className="msg assistant">
        <div className="avatar"><span className="mark sm" aria-hidden /></div>
        <div className="msg-body">
          {message.status === "failed" ? (
            <div className="error-box">
              {message.content || error || "The agent could not start."}
              <button className="secondary small" onClick={() => onRetry(message)}>Retry</button>
            </div>
          ) : error ? (
            <div className="error-box">{error}</div>
          ) : (
            <div className="thinking"><span className="dots" /> Starting the agent…</div>
          )}
        </div>
      </div>
    );
  }

  const phase = s.fal.phase;
  const activities = s.fal.activities ?? [];

  return (
    <div className="msg assistant">
      <div className="avatar"><span className="mark sm" aria-hidden /></div>
      <div className="msg-body">
        {activities.length > 0 && <Activities items={activities} live={!settled} />}

        {s.output.map((item) => {
          switch (item.type) {
            case "message":
              return (
                <div key={item.id} className="agent-text">
                  {item.content.map((c, j) =>
                    c.type === "output_text" ? (
                      <Markdown key={j} text={c.text} />
                    ) : (
                      <Block key={j} block={c} />
                    ),
                  )}
                </div>
              );
            case "fal.operation":
              return <OperationCard key={item.id} op={item} artifacts={artifactsById} />;
            case "fal.artifact":
              return (
                <MediaCard key={item.id} artifact={item} localUrl={assets[item.id]?.localUrl} onReference={onReference} />
              );
            case "fal.input_request":
              return (
                <InputRequest
                  key={item.id}
                  req={item}
                  live={phase === "waiting_for_input"}
                  onAnswer={(answer) => onAnswer(message, item.id, answer)}
                />
              );
            default:
              return null;
          }
        })}

        {s.fal.pending_submission && (
          <div className="warn-box">
            Your last answer was saved but could not resume the run ({s.fal.pending_submission.error.message}). Submit the
            form again to retry.
          </div>
        )}
        {s.status === "failed" && <div className="error-box">{s.error?.message ?? "The agent run failed."}</div>}
        {s.status === "incomplete" && <div className="warn-box">The agent stopped before finishing{ s.error ? `: ${s.error.message}` : "."}</div>}
        {s.status === "cancelled" && <div className="muted small">Cancelled.</div>}
        {error && <div className="error-box">{error}</div>}

        <div className="msg-foot">
          {!settled && (
            <>
              <span className="thinking"><span className="dots" /> {STATUS_LABEL[phase] ?? phase}…</span>
              <button className="secondary small" onClick={() => onCancel(message)}>Stop</button>
            </>
          )}
          {!streaming && !settled && <span className="muted small">(reconnecting…)</span>}
          {message.costUsd > 0 && <span className="muted small">${message.costUsd.toFixed(3)}</span>}
        </div>
      </div>
    </div>
  );
}

function Activities({ items, live }: { items: AgentActivity[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  const running = items.filter((a) => a.status === "running").length;
  const latest = items[items.length - 1];
  return (
    <div className="activities">
      <button className="link" onClick={() => setOpen((o) => !o)}>
        {open ? <ChevronDown className="ico" aria-hidden /> : <ChevronRight className="ico" aria-hidden />} {live && running ? `${latest?.label ?? "Thinking"}…` : `Reasoning & tool calls (${items.length})`}
      </button>
      {(open || (live && running > 0)) && (
        <ul>
          {(open ? items : items.slice(-3)).map((a) => (
            <li key={a.id} className={a.status}>
              <span className="act-icon">{a.kind === "tool" ? <Wrench className="ico" aria-hidden /> : <Lightbulb className="ico" aria-hidden />}</span>
              <span className="act-label">{a.label}</span>
              {a.kind === "tool" && a.name && <code className="small">{a.name}</code>}
              {a.duration_ms != null && <span className="muted small">{(a.duration_ms / 1000).toFixed(1)}s</span>}
              {open && a.kind === "reasoning" && a.content && <div className="act-content">{a.content}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Block({ block }: { block: AgentBlock }) {
  if (block.kind === "plan") {
    const data = block.data as { title?: string; steps?: Array<{ id: string; label: string; detail?: string; endpoint_id?: string; requires_approval?: boolean }> };
    return (
      <div className="plan">
        <div className="plan-title"><ListChecks className="ico" aria-hidden /> {data.title ?? "Plan"}</div>
        <ol>
          {(data.steps ?? []).map((st) => (
            <li key={st.id}>
              {st.label}
              {st.endpoint_id && <code className="small"> {st.endpoint_id}</code>}
              {st.requires_approval && <span className="badge">needs approval</span>}
              {st.detail && <div className="muted small">{st.detail}</div>}
            </li>
          ))}
        </ol>
      </div>
    );
  }
  return <Markdown text={block.fallback_text} />;
}

function OperationCard({ op, artifacts }: { op: AgentOperation; artifacts: Map<string, AgentArtifact> }) {
  const p = op.progress;
  const pct = p?.total ? Math.min(100, Math.round((p.completed / p.total) * 100)) : null;
  const active = op.status === "queued" || op.status === "in_progress";
  const done = op.status === "completed";
  const missing = op.artifact_ids.filter((id) => !artifacts.has(id)).length;
  return (
    <div className={`op-card ${op.status}`}>
      <div className="op-head">
        <span className="op-icon">{active ? <span className="spinner" /> : done ? <Check className="ico" aria-hidden /> : op.status === "failed" ? <X className="ico" aria-hidden /> : <Square className="ico" aria-hidden />}</span>
        <span className="op-name">{op.name}</span>
        <span className="badge">{op.kind}</span>
        <span className="spacer" />
        <span className={`status ${op.status}`}>{op.status.replace("_", " ")}</span>
      </div>
      {active && (
        <div className="progress">
          <div className={`bar ${pct == null ? "indeterminate" : ""}`} style={pct == null ? undefined : { width: `${pct}%` }} />
        </div>
      )}
      {p?.message && active && <div className="muted small">{p.message}</div>}
      {done && missing > 0 && <div className="muted small">{missing} output(s) loading…</div>}
      {op.error && <div className="error small">{op.error.message}</div>}
    </div>
  );
}

function InputRequest({ req, live, onAnswer }: { req: AgentInputRequest; live: boolean; onAnswer: (a: AgentAnswer) => Promise<void> }) {
  const form = useMemo(() => formFromInputRequest(req), [req]);
  if (req.status !== "pending") {
    const label: Record<string, string> = {
      answered: req.kind === "approval" ? "Approved" : "Answered",
      rejected: "Rejected",
      expired: "Expired",
      cancelled: "Cancelled",
    };
    return (
      <div className="input-done muted small">
        {req.kind === "approval" ? <ShieldCheck className="ico" aria-hidden /> : <CircleHelp className="ico" aria-hidden />} {req.prompt} — <strong>{label[req.status] ?? req.status}</strong>
      </div>
    );
  }
  return (
    <SchemaForm
      form={form}
      disabled={!live}
      onSubmit={(values, actionId, skipped) => onAnswer(toAgentAnswer(form, values, actionId, skipped))}
    />
  );
}
