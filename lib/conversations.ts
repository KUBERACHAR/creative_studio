import { all, get, run, now, newId } from "./db";
import { HttpError } from "./auth";
import type { AgentResponse, AssetMap, Attachment, ChatMessage, ConversationSummary } from "./types";

export interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  fal_conversation_id: string | null;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  attachments: string;
  fal_response_id: string | null;
  status: string | null;
  phase: string | null;
  snapshot: string | null;
  cost_usd: number;
  created_at: number;
}

function parse<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function toMessage(r: MessageRow): ChatMessage {
  return {
    id: r.id,
    role: r.role,
    content: r.content,
    attachments: parse<Attachment[]>(r.attachments, []),
    responseId: r.fal_response_id,
    status: r.status,
    phase: r.phase,
    snapshot: parse<AgentResponse | null>(r.snapshot, null),
    costUsd: Number(r.cost_usd) || 0,
    createdAt: Number(r.created_at),
  };
}

export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const rows = await all<ConversationRow>(
    "SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200",
    userId,
  );
  return rows.map((c) => ({ id: c.id, title: c.title, updatedAt: Number(c.updated_at) }));
}

export async function getConversation(userId: string, id: string): Promise<ConversationRow> {
  const c = await get<ConversationRow>("SELECT * FROM conversations WHERE id = ? AND user_id = ?", id, userId);
  if (!c) throw new HttpError(404, "Conversation not found");
  return c;
}

export async function createConversation(userId: string, title: string): Promise<ConversationRow> {
  const id = newId();
  const t = now();
  await run(
    "INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    id,
    userId,
    title.slice(0, 80) || "New chat",
    t,
    t,
  );
  return getConversation(userId, id);
}

export async function renameConversation(userId: string, id: string, title: string) {
  await getConversation(userId, id);
  await run("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?", title.slice(0, 80), now(), id);
}

export async function deleteConversation(userId: string, id: string) {
  await getConversation(userId, id);
  // Explicit child cleanup (do not rely on FK cascades, which a hosted DB may not enforce).
  await run("UPDATE assets SET conversation_id = NULL, message_id = NULL WHERE conversation_id = ?", id);
  await run("DELETE FROM messages WHERE conversation_id = ?", id);
  await run("DELETE FROM conversations WHERE id = ?", id);
}

export async function touchConversation(id: string, falConversationId?: string | null) {
  if (falConversationId) {
    await run(
      "UPDATE conversations SET updated_at = ?, fal_conversation_id = COALESCE(fal_conversation_id, ?) WHERE id = ?",
      now(),
      falConversationId,
      id,
    );
  } else {
    await run("UPDATE conversations SET updated_at = ? WHERE id = ?", now(), id);
  }
}

export async function listMessages(conversationId: string): Promise<ChatMessage[]> {
  const rows = await all<MessageRow>(
    "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid",
    conversationId,
  );
  return rows.map(toMessage);
}

export async function assetMapFor(conversationId: string): Promise<AssetMap> {
  const rows = await all<{ id: string; fal_artifact_id: string; local_path: string | null }>(
    "SELECT id, fal_artifact_id, local_path FROM assets WHERE conversation_id = ? AND fal_artifact_id IS NOT NULL",
    conversationId,
  );
  const map: AssetMap = {};
  for (const r of rows) {
    map[r.fal_artifact_id] = { assetId: r.id, localUrl: r.local_path ? `/api/media/${r.id}` : null };
  }
  return map;
}

export async function insertUserMessage(conversationId: string, content: string, attachments: Attachment[]): Promise<ChatMessage> {
  const id = newId();
  const t = now();
  await run(
    `INSERT INTO messages (id, conversation_id, role, content, attachments, created_at, updated_at)
     VALUES (?, ?, 'user', ?, ?, ?, ?)`,
    id,
    conversationId,
    content,
    JSON.stringify(attachments),
    t,
    t,
  );
  return toMessage((await get<MessageRow>("SELECT * FROM messages WHERE id = ?", id))!);
}

export async function insertAssistantPlaceholder(conversationId: string): Promise<string> {
  const id = newId();
  const t = now() + 1; // always sorts after the user message that triggered it
  await run(
    `INSERT INTO messages (id, conversation_id, role, status, phase, created_at, updated_at)
     VALUES (?, ?, 'assistant', 'queued', 'queued', ?, ?)`,
    id,
    conversationId,
    t,
    t,
  );
  return id;
}

export async function markAssistantFailed(messageId: string, message: string) {
  await run(
    "UPDATE messages SET status = 'failed', phase = 'finished', content = ?, updated_at = ? WHERE id = ?",
    message,
    now(),
    messageId,
  );
}

/** Find the assistant message (and its owner) for a fal response id. Enforces ownership. */
export async function findAssistantByResponse(userId: string, responseId: string) {
  const row = await get<{ message_id: string; conversation_id: string; user_id: string }>(
    `SELECT m.id AS message_id, m.conversation_id, c.user_id
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.fal_response_id = ?`,
    responseId,
  );
  if (!row || row.user_id !== userId) throw new HttpError(404, "Response not found");
  return row;
}

export async function lastUserPrompt(conversationId: string): Promise<string> {
  const r = await get<{ content: string }>(
    "SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at DESC, rowid DESC LIMIT 1",
    conversationId,
  );
  return r?.content ?? "";
}

export async function usageForUser(userId: string) {
  const r = await get<{ total: number | null; responses: number }>(
    `SELECT SUM(m.cost_usd) AS total, COUNT(m.fal_response_id) AS responses
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE c.user_id = ? AND m.role = 'assistant'`,
    userId,
  );
  const assets = await get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM assets WHERE user_id = ? AND source = 'generated'",
    userId,
  );
  return {
    totalCostUsd: Number(r?.total ?? 0),
    responses: Number(r?.responses ?? 0),
    generatedAssets: Number(assets?.n ?? 0),
  };
}
