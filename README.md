# AI Creative Agent

A conversational, agentic creative studio built on the **fal Agent SDK**
(`@fal-ai/client@1.11.0-alpha.4`). Describe a creative goal in plain language. The agent
plans the work, asks clarifying questions or asks for approval through inline forms,
runs multi-step generations with live progress cards, and shows the resulting **images,
videos, audio and 3D models** right in the chat thread.

See **`DEVELOPMENT_NOTES.txt`** for how the app is built, the database design, and where
each kind of data is stored.

## Features

- Landing page at `/`, with sign-in at `/login` and the chat studio at `/studio` (sign-in required).

- Chat thread that streams the agent's reasoning and tool calls, replies, progress cards and media as they arrive.
- Inline viewers: an image card (lightbox, download, reuse as a reference), a video player, an audio player, and a 3D viewer (`<model-viewer>`).
- Multi-modal input: upload files (📎), drag and drop, paste images, or attach media by URL (🔗). Generated media can be reused as a reference (↺ Reuse) for image-to-image, image-to-video, style-reference and similar workflows.
- Human-in-the-loop: the agent's clarification questions and approval requests appear as schema-driven (OpenUI-style) forms. Your answers resume the same agent run.
- Model selection: choose the agent's reasoning model and a preferred model for each task (image, video, music, speech, sound FX, 3D), or leave it on **Auto**. Optionally require approval before every generation.
- Skills: reusable one-click prompt recipes with `{{input}}` placeholders and optional preferred models. Each new account gets four starter skills.
- Accounts and history: email and password login, a per-user sidebar of past conversations (reopen, rename, delete), per-user spend and asset counts.
- Durability: every snapshot is saved to SQLite, an in-flight run re-attaches after a page reload, and generated media is mirrored to local disk so it survives CDN URL expiry.

## Requirements

- **Node.js 22.12 or newer.** The app uses Node's built-in SQLite (`node:sqlite`), so there are no native modules to compile.
- A **fal API key** with the **AGENT** permission preset and test credits: <https://fal.ai/dashboard/keys>

## Local setup

```bash
cd ai-creative-agent
npm install
cp .env.example .env.local        # Windows: copy .env.example .env.local
# edit .env.local and set FAL_KEY=...
npm run dev
```

Open <http://localhost:3000> to see the landing page. Click **Get started** to create an account, and you will be taken to the studio (`/studio`).

## Environment variables

| Variable           | Required | Default          | Description |
|--------------------|----------|------------------|-------------|
| `FAL_KEY`          | **yes**  | —                | fal API key (`key_id:key_secret`) with the AGENT preset. It is read only on the server and never sent to the browser. |
| `DATABASE_PATH`    | no       | `./data/app.db`  | Path of the SQLite database file. It is created automatically. |
| `MEDIA_DIR`        | no       | `./data/media`   | Folder for local mirrors of generated media. |
| `MIRROR_ASSETS`    | no       | `true`           | `false` turns off local mirroring, so only fal CDN URLs are kept. |
| `MAX_UPLOAD_MB`    | no       | `100`            | Maximum size of an uploaded attachment. |
| `SESSION_TTL_DAYS` | no       | `30`             | How long a login session lasts. |
| `ALLOW_SIGNUP`     | no       | `true`           | `false` blocks new account creation. |
| `PORT`             | no       | `3000`           | HTTP port, used by `next dev` and `next start`. |

The authentication secret needs no separate setting. Session tokens are random 256-bit
values, and only their SHA-256 hashes are stored in the database.

## Commands

| Command             | Purpose |
|---------------------|---------|
| `npm run dev`       | Development server with hot reload (http://localhost:3000) |
| `npm run build`     | Production build |
| `npm start`         | Run the production build (`PORT=8080 npm start` to change the port) |
| `npm run typecheck` | TypeScript type check |

All scripts go through `scripts/next.mjs`. It adds `--experimental-sqlite` to every
Next.js process, which Node 22.12 needs and which does nothing on newer versions.

## Deployment notes

- The app needs a **long-running Node server** with a writable disk for `data/`, such as a VM, Docker, Render, Railway or Fly.io. Serverless platforms with read-only or temporary file systems are not a good fit for SQLite.
- Put it behind HTTPS in production. Session cookies are `Secure` when `NODE_ENV=production`.
- Back up the `data/` folder. It holds the database and the mirrored media.

## Project layout

```
app/                 Next.js App Router pages + API routes (server)
  page.tsx           landing page (landing.css)
  login/             sign in / create account
  studio/            the chat app (requires sign-in)
  api/chat           start an agent run (NDJSON stream of snapshots)
  api/responses/[id] answer | stream (re-attach) | cancel
  api/upload         file → fal storage, or external URL
  api/models         reasoning + media model catalogs
  api/skills         CRUD for one-click skills
  api/conversations  history CRUD
  api/media/[id]     serve mirrored media (owner only, range requests)
components/          React client UI (chat, cards, composer, OpenUI forms)
lib/                 server modules: db, schema, auth, fal client, persistence
scripts/next.mjs     cross-platform launcher
data/                SQLite DB + mirrored media (created at runtime, git-ignored)
```
