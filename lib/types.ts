/**
 * Types shared by server and browser. Agent types are type-only imports from
 * the fal SDK, so nothing from the SDK runtime ends up in the client bundle.
 */
import type {
  AgentArtifact,
  AgentGenerationTask,
  AgentInputRequest,
  AgentResponse,
} from "@fal-ai/client";

export type {
  AgentArtifact,
  AgentGenerationTask,
  AgentInputRequest,
  AgentResponse,
  AgentOutputItem,
  AgentOperation,
  AgentMessage,
  AgentActivity,
  AgentAnswer,
  AgentBlock,
  AgentQuestion,
} from "@fal-ai/client";

export type AttachmentKind = "image" | "video" | "audio" | "file" | "artifact";

export interface Attachment {
  kind: AttachmentKind;
  url: string;
  mimeType?: string;
  name?: string;
  /** Reference to a previously generated fal artifact (re-use without re-upload). */
  artifactId?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  responseId: string | null;
  status: string | null;
  phase: string | null;
  snapshot: AgentResponse | null;
  costUsd: number;
  createdAt: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: number;
}

export interface ModelOverrides {
  /** Reasoning model for the agent itself (agent.models.listAgentModels()). */
  agentModel?: string;
  /** Preferred media model per generation task, e.g. {"text-to-image": "fal-ai/flux/dev"}. */
  preferredModels?: Partial<Record<AgentGenerationTask, string>>;
  /** Ask the agent to request approval before running generations. */
  reviewBeforeGenerating?: boolean;
}

/** Local mirror info for generated assets, keyed by fal artifact id. */
export type AssetMap = Record<string, { assetId: string; localUrl: string | null }>;

export const GENERATION_TASKS: Array<{ task: AgentGenerationTask; label: string }> = [
  { task: "text-to-image", label: "Image" },
  { task: "text-to-video", label: "Video (text)" },
  { task: "image-to-video", label: "Video (image)" },
  { task: "music", label: "Music" },
  { task: "text-to-speech", label: "Speech" },
  { task: "sound-effects", label: "Sound FX" },
  { task: "image-to-3d", label: "3D" },
];

export const TERMINAL_STATUSES = ["completed", "incomplete", "failed", "cancelled"];

/** A snapshot is "settled" when the stream ends: terminal, or paused for the user. */
export function isSettled(s: Pick<AgentResponse, "status" | "fal"> | null | undefined) {
  if (!s) return false;
  return TERMINAL_STATUSES.includes(s.status) || s.fal?.phase === "waiting_for_input";
}

/** Recompute SDK-derived views (they are getters and are dropped by JSON). */
export function artifactsOf(s: AgentResponse | null): AgentArtifact[] {
  return (s?.output ?? []).filter((i): i is AgentArtifact => i.type === "fal.artifact");
}
export function pendingInputsOf(s: AgentResponse | null): AgentInputRequest[] {
  return (s?.output ?? []).filter(
    (i): i is AgentInputRequest => i.type === "fal.input_request" && i.status === "pending",
  );
}
export function outputTextOf(s: AgentResponse | null): string {
  const parts: string[] = [];
  for (const item of s?.output ?? []) {
    if (item.type === "message") {
      for (const c of item.content) if (c.type === "output_text") parts.push(c.text);
    }
  }
  return parts.join("\n\n");
}

export function mediaTypeFromMime(mime?: string | null): "image" | "video" | "audio" | "3d" | "file" {
  if (!mime) return "file";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("model/") || /gltf|glb|obj|fbx|usd/i.test(mime)) return "3d";
  return "file";
}

const EXT_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  obj: "model/obj",
  pdf: "application/pdf",
};

export function guessMimeFromUrl(url: string): string | undefined {
  try {
    const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
    return EXT_MIME[ext];
  } catch {
    return undefined;
  }
}

export function extForMime(mime?: string | null): string {
  if (!mime) return "bin";
  const hit = Object.entries(EXT_MIME).find(([, m]) => m === mime);
  return hit ? hit[0] : mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin";
}
