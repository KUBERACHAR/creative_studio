# Creative Studio

A conversational, agentic creative studio built on the **fal Agent SDK**
(`@fal-ai/client@1.11.0-alpha.4`). Describe a creative goal in plain language. The agent
plans the work, asks clarifying questions or asks for approval through inline forms,
runs multi-step generations with live progress cards, and shows the resulting **images,
videos, audio and 3D models** right in the chat thread.

See **`DEVELOPMENT_NOTES.txt`** for how the app is built, the database design, and where
each kind of data is stored.

## Versions

### Version 1 (current)

- Chat thread that streams the agent's reasoning and tool calls, replies, progress cards and media as they arrive.
- Inline viewers: an image card (lightbox, download, reuse as a reference), a video player, an audio player.
- Multi-modal input: upload files, drag and drop, paste images, or attach media by URL. Generated media can be reused as a reference for image-to-image, image-to-video, style-reference and similar workflows.
- Human-in-the-loop: the agent's clarification questions and approval requests appear as forms rendered with [OpenUI](https://www.openui.com/). Your answers resume the same agent run.
- Model selection: choose the agent's reasoning model and a preferred model for each task (image, video, music, speech, sound FX, 3D), or leave it on **Auto**. Optionally require approval before every generation.
- Skills: reusable one-click prompt recipes with `{{input}}` placeholders and optional preferred models. Each new account gets four starter skills.
- Accounts and history: email and password login, a per-user sidebar of past conversations (reopen, rename, delete), per-user spend and asset counts.
- Durability: every snapshot is saved to SQLite, and generated media is mirrored to local disk so it survives CDN URL expiry.
- Deployment: runs locally on SQLite and disk storage, or on Vercel with Turso and Vercel Blob.

### Version 2 (upcoming)

- **Video generation:** a dedicated video workflow for text-to-video and image-to-video, with controls for duration, aspect ratio and motion, plus clip previews and longer multi-shot videos.
- **3D model generation:** text-to-3D and image-to-3D with export to common formats (GLB, OBJ), texture options, and an improved in-chat 3D viewer.
- **Image extension:** outpainting to extend an image beyond its borders, change its aspect ratio, or fill in new surroundings that match the original style.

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
| `TURSO_DATABASE_URL` | Vercel | —                | Hosted libSQL (Turso) database URL, e.g. `libsql://name-org.turso.io`. When set, it is used **instead of** the local SQLite file. `DATABASE_URL` with a `libsql://` URL also works. |
| `TURSO_AUTH_TOKEN` | Vercel   | —                | Auth token for that database (`DATABASE_AUTH_TOKEN` also works). |
| `BLOB_READ_WRITE_TOKEN` | Vercel | —             | Vercel Blob token. When set, uploads go straight from the browser to Blob and generated media is copied to Blob instead of `MEDIA_DIR`. |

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

## Deploying to Vercel

The app picks its storage from environment variables:

| | Local development | Vercel |
|---|---|---|
| Database | SQLite file `data/app.db` | Turso (hosted libSQL, same SQL) |
| Generated media copies | `data/media/` | Vercel Blob |
| Uploaded attachments | sent through the server to fal storage | browser uploads straight to Vercel Blob (no 4.5 MB limit) |

1. **Push the project to GitHub** (GitLab or Bitbucket also work).
2. **Import it in Vercel** (Add New → Project):
   - **Root Directory:** `ai-creative-agent` if the repo contains the whole `Gostudio` folder, otherwise `./`.
   - **Framework Preset:** Next.js.
   - **Build and Output Settings:** Build Command `npm run build`. Leave Output Directory and Install Command at their defaults.
3. **Create the database (Turso).** In the Vercel project go to **Storage → Create Database → Turso** (Marketplace) and connect it to the project. This adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` automatically. Or create a database at turso.tech and add those two variables yourself. The tables are created automatically on first use.
4. **Create the media store (Vercel Blob).** **Storage → Create → Blob**, then connect it to the project. This adds `BLOB_READ_WRITE_TOKEN` automatically.
5. **Add `FAL_KEY`** under **Settings → Environment Variables** (the key with the AGENT preset). Optional: `ALLOW_SIGNUP`, `SESSION_TTL_DAYS`, `MAX_UPLOAD_MB`, `MIRROR_ASSETS`. Do **not** set `DATABASE_PATH`, `MEDIA_DIR`, `PORT` or `NEXT_DIST_DIR` on Vercel.
6. **Deploy** (or Redeploy after adding variables; they only apply to new deployments).

Notes:
- Agent streams are capped at 300 seconds per request (the Hobby plan limit). If a run takes longer, the browser reconnects to the same run automatically, and nothing is lost.
- Vercel Blob files are public URLs with random, unguessable names.
- Elsewhere (VM, Docker, Render, Railway or Fly.io) the app also runs without Turso or Blob, using `data/` on a persistent disk. Back that folder up.
- Session cookies are `Secure` in production, so serve the app over HTTPS.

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
components/          React client UI (chat, cards, composer, OpenUI forms via @openuidev/react-lang)
lib/                 server modules: db, schema, auth, fal client, persistence
scripts/next.mjs     cross-platform launcher
data/                SQLite DB + mirrored media (created at runtime, git-ignored)
```
