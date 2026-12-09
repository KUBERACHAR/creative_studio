"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import AssistantMessage from "./AssistantMessage";
import Composer, { type ComposerHandle } from "./Composer";
import ModelPanel from "./ModelPanel";
import SkillEditor from "./SkillEditor";
import Markdown from "./Markdown";
import { api, hash, readNdjson, type StreamEvent } from "@/lib/client";
import {
  isSettled,
  type AgentAnswer,
  type AgentResponse,
  type AssetMap,
  type Attachment,
  type ChatMessage,
  type ConversationSummary,
  type ModelOverrides,
} from "@/lib/types";
import type { Skill, Usage } from "./types";
import { FileText, Film, Menu, Music, Pencil, Play, Plus, Trash2 } from "lucide-react";

interface Props {
  user: { id: string; name: string; email: string };
  initialConversationId: string | null;
}

const SUGGESTIONS = [
  "A neon-lit ramen shop in a rainy cyberpunk alley, cinematic, 16:9",
  "Turn a cozy cabin in the snow into a 5 second video with falling snow",
  "Compose a 15 second upbeat synthwave intro jingle",
  "Make a low-poly 3D model of a friendly robot mascot",
];

export default function ChatApp({ user, initialConversationId }: Props) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [assets, setAssets] = useState<AssetMap>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [streaming, setStreaming] = useState<Set<string>>(new Set());
  const [skills, setSkills] = useState<Skill[]>([]);
  const [activeSkill, setActiveSkill] = useState<Skill | null>(null);
  const [editing, setEditing] = useState<Partial<Skill> | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [falConfigured, setFalConfigured] = useState(true);
  const [overrides, setOverrides] = useState<ModelOverrides>({});
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const composer = useRef<ComposerHandle>(null);
  const controllers = useRef(new Map<string, AbortController>());
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  const reconnects = useRef(new Map<string, number>());
  const reattachRef = useRef<(m: ChatMessage) => void>(() => {});
  const [uploadMode, setUploadMode] = useState<"blob" | "server">("server");

  // ---------- bootstrap ----------
  useEffect(() => {
    try {
      const saved = localStorage.getItem("aca:overrides");
      if (saved) setOverrides(JSON.parse(saved));
    } catch {}
    refreshMeta();
    api<{ skills: Skill[] }>("/api/skills").then((d) => setSkills(d.skills)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem("aca:overrides", JSON.stringify(overrides));
  }, [overrides]);

  const refreshMeta = useCallback(async () => {
    api<{ conversations: ConversationSummary[] }>("/api/conversations").then((d) => setConversations(d.conversations)).catch(() => {});
    api<{ usage: Usage; falConfigured: boolean; uploadMode?: "blob" | "server" }>("/api/auth/me")
      .then((d) => {
        setUsage(d.usage);
        setFalConfigured(d.falConfigured);
        if (d.uploadMode) setUploadMode(d.uploadMode);
      })
      .catch(() => {});
    const id = activeRef.current;
    if (id) {
      api<{ assets: AssetMap }>(`/api/conversations/${id}`)
        .then((d) => activeRef.current === id && setAssets(d.assets))
        .catch(() => {});
    }
  }, []);

  // ---------- streaming plumbing ----------
  const applySnapshot = useCallback((messageId: string, snap: AgentResponse) => {
    setMessages((ms) =>
      ms.map((m) => {
        if (m.id !== messageId) return m;
        if (m.snapshot && snap.fal.sequence_number < m.snapshot.fal.sequence_number) return m; // stale
        if (!m.snapshot || snap.fal.sequence_number > m.snapshot.fal.sequence_number) reconnects.current.delete(messageId); // progress made
        const c = snap.usage?.cost;
        return {
          ...m,
          snapshot: snap,
          responseId: snap.id,
          status: snap.status,
          phase: snap.fal.phase,
          costUsd: c?.settled ?? c?.estimated ?? m.costUsd,
        };
      }),
    );
  }, []);

  const consume = useCallback(
    async (messageId: string | null, res: Promise<Response>, ctrl: AbortController, onStart?: (e: Extract<StreamEvent, { type: "start" }>) => string) => {
      let id = messageId;
      const mark = (on: boolean) =>
        id &&
        setStreaming((s) => {
          const n = new Set(s);
          if (on) n.add(id!);
          else n.delete(id!);
          return n;
        });
      mark(true);
      try {
        await readNdjson(await res, (e) => {
          if (e.type === "start" && onStart) {
            id = onStart(e);
            controllers.current.set(id, ctrl);
            mark(true);
          } else if (e.type === "snapshot") {
            applySnapshot(e.messageId, e.snapshot as AgentResponse);
          } else if (e.type === "error") {
            const target = e.messageId ?? id;
            if (target) setErrors((er) => ({ ...er, [target]: e.message }));
            else setBanner(e.message);
          }
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          if (id) setErrors((er) => ({ ...er, [id!]: (err as Error).message }));
          else setBanner((err as Error).message);
        }
      } finally {
        mark(false);
        if (id) controllers.current.delete(id);
        refreshMeta();
        // The server stream can end before the run does (for example at the Vercel
        // function time limit). If the run is still going, re-attach with backoff.
        const msgId = id;
        if (msgId && !ctrl.signal.aborted) {
          const attempt = (reconnects.current.get(msgId) ?? 0) + 1;
          if (attempt <= 30) {
            setTimeout(() => {
              const m = messagesRef.current.find((x) => x.id === msgId);
              if (!m || m.role !== "assistant" || m.status === "failed" || !m.responseId || isSettled(m.snapshot)) return;
              reconnects.current.set(msgId, attempt);
              reattachRef.current(m);
            }, Math.min(1000 * attempt, 10_000));
          }
        }
      }
    },
    [applySnapshot, refreshMeta],
  );

  const reattach = useCallback(
    (m: ChatMessage) => {
      if (!m.responseId || controllers.current.has(m.id)) return;
      setErrors((er) => (er[m.id] ? { ...er, [m.id]: "" } : er));
      const ctrl = new AbortController();
      controllers.current.set(m.id, ctrl);
      void consume(m.id, fetch(`/api/responses/${m.responseId}/stream`, { signal: ctrl.signal }), ctrl);
    },
    [consume],
  );
  reattachRef.current = reattach;

  // ---------- conversation loading ----------
  const loadConversation = useCallback(
    async (id: string | null) => {
      for (const c of controllers.current.values()) c.abort(); // stop local observation only
      controllers.current.clear();
      setStreaming(new Set());
      setErrors({});
      setActiveId(id);
      setSidebarOpen(false);
      window.history.replaceState(null, "", id ? `/studio?c=${id}` : "/studio");
      if (!id) {
        setMessages([]);
        setAssets({});
        return;
      }
      setLoading(true);
      try {
        const d = await api<{ messages: ChatMessage[]; assets: AssetMap }>(`/api/conversations/${id}`);
        if (activeRef.current !== id) return;
        setMessages(d.messages);
        setAssets(d.assets);
        const errs: Record<string, string> = {};
        for (const m of d.messages) {
          if (m.role !== "assistant" || m.status === "failed" || isSettled(m.snapshot)) continue;
          if (m.responseId) reattach(m);
          else if (Date.now() - m.createdAt > 60_000) errs[m.id] = "The connection was lost before the agent started. Try again.";
        }
        setErrors(errs);
      } catch (e) {
        setBanner((e as Error).message);
        setActiveId(null);
        setMessages([]);
      } finally {
        setLoading(false);
      }
    },
    [reattach],
  );

  useEffect(() => {
    if (initialConversationId) loadConversation(initialConversationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, messages[messages.length - 1]?.snapshot?.fal.sequence_number]);

  // ---------- actions ----------
  function send(text: string, attachments: Attachment[], skillId = activeSkill?.id) {
    setBanner(null);
    setActiveSkill(null);
    const ctrl = new AbortController();
    const res = fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: activeRef.current ?? undefined, text, attachments, skillId, overrides }),
      signal: ctrl.signal,
    });
    void consume(null, res, ctrl, (e) => {
      const isNew = activeRef.current !== e.conversation.id;
      if (isNew) {
        activeRef.current = e.conversation.id;
        setActiveId(e.conversation.id);
        window.history.replaceState(null, "", `/studio?c=${e.conversation.id}`);
        setConversations((cs) => [{ id: e.conversation.id, title: e.conversation.title, updatedAt: Date.now() }, ...cs.filter((c) => c.id !== e.conversation.id)]);
      }
      const placeholder: ChatMessage = {
        id: e.assistantMessageId,
        role: "assistant",
        content: "",
        attachments: [],
        responseId: null,
        status: "queued",
        phase: "queued",
        snapshot: null,
        costUsd: 0,
        createdAt: Date.now(),
      };
      setMessages((ms) => [...(isNew ? [] : ms), e.userMessage as ChatMessage, placeholder]);
      return e.assistantMessageId;
    });
  }

  async function answer(m: ChatMessage, inputRequestId: string, ans: AgentAnswer) {
    if (!m.responseId) return;
    setErrors((er) => ({ ...er, [m.id]: "" }));
    controllers.current.get(m.id)?.abort();
    const ctrl = new AbortController();
    controllers.current.set(m.id, ctrl);
    const body = { inputRequestId, answer: ans };
    // Same answer => same key (safe retry); a different answer gets a new key.
    const idempotencyKey = `ans-${inputRequestId}-${hash(JSON.stringify(ans))}`;
    await consume(
      m.id,
      fetch(`/api/responses/${m.responseId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, idempotencyKey }),
        signal: ctrl.signal,
      }),
      ctrl,
    );
  }

  async function cancel(m: ChatMessage) {
    if (!m.responseId) {
      controllers.current.get(m.id)?.abort();
      return;
    }
    try {
      const { snapshot } = await api<{ snapshot: AgentResponse }>(`/api/responses/${m.responseId}/cancel`, { method: "POST" });
      applySnapshot(m.id, snapshot);
    } catch (e) {
      setErrors((er) => ({ ...er, [m.id]: (e as Error).message }));
    }
  }

  function retry(m: ChatMessage) {
    const idx = messages.findIndex((x) => x.id === m.id);
    const prev = [...messages.slice(0, idx)].reverse().find((x) => x.role === "user");
    if (prev) send(prev.content, prev.attachments, undefined);
  }

  async function deleteConversation(id: string) {
    if (!confirm("Delete this conversation and its history?")) return;
    await api(`/api/conversations/${id}`, { method: "DELETE" }).catch((e) => setBanner(e.message));
    setConversations((cs) => cs.filter((c) => c.id !== id));
    if (activeId === id) loadConversation(null);
  }

  async function renameConversation(c: ConversationSummary) {
    const title = prompt("Rename conversation", c.title);
    if (!title?.trim()) return;
    await api(`/api/conversations/${c.id}`, { method: "PATCH", json: { title } }).catch((e) => setBanner(e.message));
    setConversations((cs) => cs.map((x) => (x.id === c.id ? { ...x, title } : x)));
  }

  async function saveSkill(s: Omit<Skill, "id">) {
    if (editing?.id) {
      const { skill } = await api<{ skill: Skill }>(`/api/skills/${editing.id}`, { method: "PATCH", json: s });
      setSkills((ss) => ss.map((x) => (x.id === skill.id ? skill : x)));
    } else {
      const { skill } = await api<{ skill: Skill }>("/api/skills", { method: "POST", json: s });
      setSkills((ss) => [...ss, skill]);
    }
  }

  async function deleteSkill(s: Skill) {
    if (!confirm(`Delete skill “${s.name}”?`)) return;
    await api(`/api/skills/${s.id}`, { method: "DELETE" }).catch((e) => setBanner(e.message));
    setSkills((ss) => ss.filter((x) => x.id !== s.id));
    if (activeSkill?.id === s.id) setActiveSkill(null);
  }

  function pickSkill(s: Skill) {
    if (!s.promptTemplate.includes("{{input}}")) {
      send("", [], s.id); // true one-click
      return;
    }
    setActiveSkill(s);
    composer.current?.focus();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  const running = messages.find((m) => m.role === "assistant" && m.status !== "failed" && !isSettled(m.snapshot) && (streaming.has(m.id) || m.responseId));
  const busy = !!running;

  return (
    <div className={`app ${sidebarOpen ? "sidebar-open" : ""}`}>
      <aside className="sidebar">
        <a href="/" className="brand" title="Home">
          <span className="mark" aria-hidden /> Creative Studio
        </a>
        <button className="primary block" onClick={() => loadConversation(null)}><Plus className="ico" aria-hidden /> New chat</button>

        <div className="section-title">History</div>
        <nav className="conv-list">
          {conversations.length === 0 && <div className="muted small pad">No conversations yet</div>}
          {conversations.map((c) => (
            <div key={c.id} className={`conv ${c.id === activeId ? "active" : ""}`} onClick={() => loadConversation(c.id)}>
              <span className="ellipsis" title={c.title}>{c.title}</span>
              <span className="conv-actions" onClick={(e) => e.stopPropagation()}>
                <button title="Rename" aria-label="Rename" onClick={() => renameConversation(c)}><Pencil className="ico" aria-hidden /></button>
                <button title="Delete" aria-label="Delete" onClick={() => deleteConversation(c.id)}><Trash2 className="ico" aria-hidden /></button>
              </span>
            </div>
          ))}
        </nav>

        <div className="section-title">
          Skills
          <button className="link small" onClick={() => setEditing({})}><Plus className="ico" aria-hidden /> New</button>
        </div>
        <div className="skills">
          {skills.map((s) => (
            <div key={s.id} className={`skill ${activeSkill?.id === s.id ? "active" : ""}`} title={s.description || s.promptTemplate}>
              <button className="skill-main" onClick={() => pickSkill(s)}>
                <span className="skill-icon">{s.icon}</span>
                <span className="ellipsis">{s.name}</span>
              </button>
              <span className="conv-actions">
                <button title="Run now (one click)" onClick={() => send("", [], s.id)} disabled={busy} aria-label="Run now"><Play className="ico" aria-hidden /></button>
                <button title="Edit" aria-label="Edit" onClick={() => setEditing(s)}><Pencil className="ico" aria-hidden /></button>
                <button title="Delete" aria-label="Delete" onClick={() => deleteSkill(s)}><Trash2 className="ico" aria-hidden /></button>
              </span>
            </div>
          ))}
        </div>

        <div className="sidebar-foot">
          <div className="user">
            <div className="ellipsis"><strong>{user.name}</strong></div>
            <div className="muted small ellipsis">{user.email}</div>
            {usage && (
              <div className="muted small">
                Spent ${usage.totalCostUsd.toFixed(2)} · {usage.generatedAssets} assets
              </div>
            )}
          </div>
          <button className="link small" onClick={logout}>Sign out</button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle sidebar"><Menu className="ico" aria-hidden /></button>
          <div className="ellipsis">{conversations.find((c) => c.id === activeId)?.title ?? "New chat"}</div>
        </header>

        {!falConfigured && (
          <div className="warn-box banner">FAL_KEY is not set on the server. Add it to <code>.env.local</code> and restart to enable generation.</div>
        )}
        {banner && (
          <div className="error-box banner">
            {banner} <button className="link small" onClick={() => setBanner(null)}>dismiss</button>
          </div>
        )}

        <section className="thread">
          {loading && <div className="muted center pad">Loading…</div>}
          {!loading && messages.length === 0 && (
            <div className="empty">
              <span className="eyebrow">AI creative studio</span>
              <h1>What do you want to create?</h1>
              <p className="muted">Images, video, music, voice and 3D — describe it and the agent will plan, ask, and generate.</p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="suggestion" onClick={() => send(s, [])}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="msg user">
                <div className="msg-body">
                  {m.attachments.length > 0 && (
                    <div className="user-atts">
                      {m.attachments.map((a, i) =>
                        a.kind === "image" || a.mimeType?.startsWith("image/") ? (
                          <img key={i} src={a.url} alt={a.name ?? ""} />
                        ) : (
                          <span key={i} className="chip">{a.kind === "video" ? <Film className="ico" aria-hidden /> : a.kind === "audio" ? <Music className="ico" aria-hidden /> : <FileText className="ico" aria-hidden />} {a.name ?? a.kind}</span>
                        ),
                      )}
                    </div>
                  )}
                  {m.content && <Markdown text={m.content} />}
                </div>
              </div>
            ) : (
              <AssistantMessage
                key={m.id}
                message={m}
                assets={assets}
                streaming={streaming.has(m.id)}
                error={errors[m.id] || undefined}
                onAnswer={answer}
                onCancel={cancel}
                onReference={(a) => {
                  composer.current?.addAttachment(a);
                  composer.current?.focus();
                }}
                onRetry={retry}
              />
            ),
          )}
          <div ref={bottomRef} />
        </section>

        <footer className="composer-wrap">
          <Composer
            ref={composer}
            busy={busy}
            activeSkill={activeSkill}
            onClearSkill={() => setActiveSkill(null)}
            onSend={(t, a) => send(t, a)}
            onStop={() => running && cancel(running)}
            onSaveAsSkill={(t) => setEditing({ promptTemplate: t, name: t.slice(0, 30), icon: "⭐" })}
            toolbar={<ModelPanel value={overrides} onChange={setOverrides} />}
            uploadMode={uploadMode}
          />
          <div className="muted small center">Generations run on fal and may incur cost. Expensive steps can require your approval.</div>
        </footer>
      </main>

      {editing && <SkillEditor initial={editing} onSave={saveSkill} onClose={() => setEditing(null)} />}
    </div>
  );
}
