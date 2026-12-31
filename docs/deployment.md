# Deployment

Soporti is designed so that a production deployment needs almost no configuration
up front: the only required secrets at boot time are `JWT_SECRET` and a PostgreSQL
database for the app itself. Everything else — the LLM provider, its API key and
model, the GitHub token, Slack, Notion, Google Drive, Helpjuice, the agent's
read-only query database, sign-in methods — lives in that database and is
configured from the `/admin` panel after the first boot. The exceptions are the
personal ones: each user connects their own Granola and Zendesk accounts from
**Settings → Connections** in the web app instead of `/admin`, and grants Gmail and
Google Calendar access by signing in with Google.

There are two supported deployment shapes:

1. **Single box with Docker Compose** — everything (PostgreSQL, API, frontend)
   on one host behind one origin. The fastest way to run Soporti.
2. **Split deployment** — the client as a static site and the server as a
   container, each on its own service/domain (e.g. DigitalOcean App Platform,
   Railway, Render, Fly.io).

There are also **one-click deploy buttons** in the README for DigitalOcean App
Platform and Render — see [One-click deploys](#one-click-deploys) below.

## First-run flow (both shapes)

1. Boot the server with `JWT_SECRET` and `DATABASE_URL` set. Migrations are
   applied automatically on boot.
2. The server prints a **one-time setup code** in its logs (regenerated on every
   restart while no admin exists):

   ```
   docker compose -f docker-compose.prod.yml logs server | grep -A3 'setup code'
   ```

3. Open `/admin` in the browser. It asks for that setup code and lets you create
   the first admin user (email + password). This self-disables once an admin
   exists, so grab the code before exposing the URL publicly — or right after.
4. Sign in to `/admin` and configure, at minimum, the **LLM** section: pick a
   provider (OpenAI, Anthropic or OpenRouter) and set its API key and model —
   there is no default model, the chat refuses to run until both are set.
5. Optionally configure the rest from the panel: GitHub (token, repo catalog,
   PR-review webhook secret), Slack, Notion, Google Drive, Helpjuice, the
   read-only query Database, Shopify, AWS, sign-in methods and Google domains.
6. Create regular users in `/admin` → Users (there is no self-registration).
   Password sign-in is on by default. Google sign-in and [passkeys](#set-up-passkeys) are off by default.

## Choosing the LLM provider

`/admin` → **LLM** selects which provider the assistant and the PR-review agents
run on. Every provider's credentials are stored side by side, so switching back is
just re-selecting another one — nothing is cleared. Under **Model per channel**,
the chat, bots and routines, MCP and PR review can each run on a provider and
model of their own; a channel left empty follows the active provider.

|                          | OpenAI                                       | Anthropic                                        | OpenRouter                                                          |
| ------------------------ | -------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| Example models           | `gpt-4o`, `gpt-5.2-codex`                     | `claude-opus-5`, `claude-sonnet-5`                | `deepseek/deepseek-chat`, `moonshotai/kimi-k2`, `google/gemini-3-pro` |
| Conversation state       | Kept by OpenAI (Responses API)                | None — the Messages API is stateless              | None — the gateway is stateless                                      |
| Where history lives      | OpenAI, keyed by a stored response id         | This app's `conversation_items` table             | This app's `conversation_items` table                                |
| Context compaction       | Yes, via the Responses compaction session     | Old tool results cleared server-side past 600K input tokens (history kept intact) | None — a long enough thread ends in the model's context limit        |
| Transient-error retries  | The `openai` client retries                   | The agent runner retries (429/5xx and network)    | The agent runner retries (429/5xx and network)                       |

One consequence worth knowing before switching:

- **Conversations created before this version resume with a one-turn model
  transcript under Anthropic or OpenRouter.** While OpenAI held the conversation
  server-side the app only persisted the first turn locally, so there is nothing
  else to replay. The transcript users see in the web UI is stored separately and
  is unaffected, and conversations started from this version on are complete.
  Switching back to OpenAI restores the server-side history.

## Option 1 — Docker Compose (single origin)

`docker-compose.prod.yml` runs PostgreSQL, the server (`server/Dockerfile`) and
the built client served by nginx (`client/Dockerfile`). nginx proxies `/api` to
the server container, so the whole app lives on **one origin**: no CORS setup,
no `VITE_API_URL`.

```bash
cp .env.example .env        # set JWT_SECRET (openssl rand -hex 32)
npm run docker:prod         # = docker compose -f docker-compose.prod.yml up -d --build
```

Open `http://localhost:8080` (override the host port with `APP_PORT`). Then
follow the first-run flow above. Stop with `npm run docker:prod:down`.

Environment variables read by the compose file (all from `.env` or the shell):

| Variable | Required | Description |
|---|---|---|
| `JWT_SECRET` | **Yes** | Session signing secret and the key material for stored credential encryption, e.g. `openssl rand -hex 32`. Changing it makes saved credentials unreadable until they are entered again |
| `POSTGRES_PASSWORD` | No | Internal Postgres password (default `soporti`; the DB is not exposed to the host) |
| `APP_PORT` | No | Host port the app is served on (default `8080`) |
| `VITE_GOOGLE_CLIENT_ID` | No | Only if you enable Google sign-in — baked into the client at build time, must match the client id saved in `/admin` → Authentication |

`DATABASE_URL` is set by the compose file to the internal `db` container.
Postgres data persists in the `pgdata_prod` volume. The optional server tunables
(`SLACK_AUTODIAGNOSE_*`, `REVIEW_*`, …) are also picked up
from `.env` if present. Integration credentials (GitHub, the LLM provider, Sentry, Notion,
Shortcut, Slack, …) are not env vars — configure them from `/admin` after boot, or from
**Settings → Connections** for the per-user ones (Granola, Zendesk, Google).

To rebuild after pulling a new version: `npm run docker:prod` again (it
rebuilds the images; migrations run on boot).

## Option 2 — Split deployment (static client + server container)

This is how the reference production deployment runs on DigitalOcean App
Platform, and it maps 1:1 to Railway/Render/Fly static-site + service pairs.

### Server

Deploy `server/Dockerfile`. The image listens on **8080** (`ENV PORT=8080`);
platforms that inject `PORT` at runtime override it — on DO App Platform set
`http_port: 8080` and the injected `PORT` matches the image.

Required runtime env: `DATABASE_URL` (a managed PostgreSQL), `JWT_SECRET`.

Strongly recommended: set `CORS_ORIGIN` to the client's origin (e.g.
`https://app.example.com`). Without it the API accepts requests from **any**
browser origin — the server logs a warning in production when this is the case.
Keep `TRUST_PROXY=1` (the default) behind the platform's proxy so the login
rate limit keys on the real client IP.

To run the image anywhere else:

```bash
cd server
docker build -t soporti-server .
docker run -p 8080:8080 -e DATABASE_URL=... -e JWT_SECRET=... soporti-server
```

### Client

Two interchangeable options:

- **Static site / buildpack** (what the reference deployment uses): build
  command `npm run build` in `client/`, publish `dist/`. Set the build-time env
  var `VITE_API_URL` to the server's public URL (no trailing slash) — every API
  call the client makes is `${VITE_API_URL}/api/...`. Set `VITE_GOOGLE_CLIENT_ID`
  too if you use Google sign-in.
- **Container**: `client/Dockerfile` builds the app and serves it with nginx.

  ```bash
  cd client
  docker build --build-arg VITE_API_URL=https://api.example.com -t soporti-client .
  docker run -p 8080:80 soporti-client
  ```

  When `VITE_API_URL` is left empty the bundle makes same-origin calls and
  nginx proxies `/api` to `API_PROXY_TARGET` (runtime env, default
  `http://server:8080` to match the compose file) — use this mode to keep a
  single origin even outside compose.

### Webhooks and streaming

- The GitHub PR-review webhook must reach the **server** origin:
  `https://<server>/api/webhooks/github`.
- `/api/chat` streams Server-Sent Events. Any proxy you put in front of the
  server must not buffer responses (the bundled nginx config already sets
  `proxy_buffering off` and a long read timeout).
- `/api/attachments` receives the raw document or image a user attaches to a
  chat, up to 10 MB. A proxy in front of the server must allow a request body
  that big (the bundled nginx config already allows 25 MB). Attached images are
  stored in Postgres as `bytea` alongside a small thumbnail, and an hourly sweep
  deletes them once `CHAT_IMAGE_RETENTION_DAYS` (30 by default) has passed —
  budget database size accordingly if your team attaches large screenshots. Only
  the thumbnail is ever sent back to the browser; the full image leaves the
  server just once, to the model.
- Documents (PDF, Word, Excel and CSV, whether attached in the chat or opened
  from Gmail) are read in a child process with 512 MB of heap, killed after
  `DOCUMENT_PARSE_TIMEOUT_MS`, so a hostile file that expands to gigabytes
  fails on its own instead of taking the server down. Up to
  `DOCUMENT_PARSE_CONCURRENCY` of them run at once: budget that many times
  512 MB on top of the server.
- Images are capped at 7 MB and 8000 px on the long edge, which is what the
  Claude API accepts for a single image (10 MB once base64-encoded). The browser
  downscales anything larger before upload; the server rejects an oversized
  image with a `413` so a non-browser client cannot push one through to the
  provider. The same 7 MB cap applies to an image attached to an email that the
  assistant opens from Gmail; a larger one is not downloaded. On Amazon Bedrock
  or Google Vertex the vendor limit is 5 MB base64 (≈3.75 MB raw) — lower
  `MAX_IMAGE_MB` in `server/src/constants.js` and `client/src/constants.js`
  together if you point the app at either.

## Installable app and notifications

The web app installs as a PWA: a service worker (`/sw.js`) receives push
notifications, handles files shared to Soporti and keeps the last loaded app
shell for offline starts. Nothing needs configuring — the server generates its
VAPID keys and stores them in the database.

- **HTTPS is required** for the service worker and for push (`localhost` is
  exempt, so a local production build works over plain HTTP).
- The client must serve `/sw.js` and `/manifest.webmanifest` from the **root of
  the client origin**. The bundled nginx config does, and sends them and
  `index.html` with `Cache-Control: no-cache` so a deploy reaches installed apps
  right away; on a static host, don't give those three files a long cache life.
- The service worker is registered only by production builds, never under
  `npm run dev`.

## One-click deploys

The README carries two deploy buttons. Each reads a manifest committed in this
repo, and both only work while the GitHub repository is public. In both cases,
keep a **single server instance** — see the operational note on rate limiting.

### DigitalOcean App Platform

The **Deploy to DigitalOcean** button uses
[`.do/deploy.template.yaml`](../.do/deploy.template.yaml) to provision the
whole stack on a single App Platform app:

- **server** — container built from `server/Dockerfile`, routed under `/api`
  (with `preserve_path_prefix`, so the Express routes match unchanged), on a
  2 GiB instance (`apps-s-1vcpu-2gb`) so it can render videos — see
  [Video rendering](#video-rendering).
- **client** — static site built with the Node buildpack (`npm run build` in
  `client/`, publishing `dist/`), served at `/`. Client and API share one
  origin, so no `VITE_API_URL` or CORS setup is needed — the template pins
  `CORS_ORIGIN` to the app's own URL anyway.
- **db** — a development PostgreSQL database, bound to `DATABASE_URL`. Fine to
  start with; for real usage attach a managed production cluster instead.

The only value the creation wizard asks for is `JWT_SECRET` (generate one with
`openssl rand -hex 32`). Once the app is live:

1. Open the **server component → Runtime Logs** and copy the one-time setup
   code.
2. Visit `https://<your-app>.ondigitalocean.app/admin`, enter the code, create
   the admin, and follow the normal
   [first-run flow](#first-run-flow-both-shapes).

> **Forking?** `.do/deploy.template.yaml` hardcodes `repo: reveni-io/soporti`
> twice (the `server` and `client` components). If you deploy from your own
> fork, edit both to `repo: <your-org>/<your-fork>` — otherwise the button
> builds this upstream repository instead of yours.

### Render

The **Deploy to Render** button uses the [`render.yaml`](../render.yaml)
blueprint to provision the split shape:

- **soporti-server** — Docker web service built from `server/Dockerfile`
  (`standard` plan, 2 GB, so it can render videos — see
  [Video rendering](#video-rendering)). `JWT_SECRET` is auto-generated by Render.
- **soporti-client** — static site (`npm ci && npm run build` in `client/`,
  publishing `dist/` with an SPA rewrite). Its build-time `VITE_API_URL` is
  wired to the server's public URL automatically.
- **soporti-db** — managed PostgreSQL (`basic-256mb`), bound to
  `DATABASE_URL`. Switch the plan to `free` for a throwaway trial — free
  databases expire after ~30 days, taking users and config with them.

Client and server live on **different origins** here, and the blueprint does
not wire the client's URL back into the server — so after the first deploy,
set `CORS_ORIGIN` on **soporti-server** to the client's URL (e.g.
`https://soporti-client.onrender.com`). Until then the API accepts requests
from any browser origin (the server logs a warning).

First run: open the server service → **Logs**, copy the one-time setup code,
then visit `https://<client>.onrender.com/admin` and follow the
[first-run flow](#first-run-flow-both-shapes).

## AWS access

`/admin` → AWS lets the assistant read CloudWatch alarms, ECS services and
CloudWatch metrics. It uses the AWS SDK's default credential chain, so where
Soporti runs decides what you configure:

- **On AWS (ECS, EC2, EKS)** — attach the policy below to the task role,
  instance profile or service account Soporti runs with, then turn the switch
  on. No key is stored and the region comes from the environment (ECS and
  Lambda set `AWS_REGION`). Prefer a role of its own over one shared by other
  services.
- **Anywhere else** — create an IAM user with the policy below, save its
  long-term access key and the region in `/admin` → AWS, and turn the switch
  on. The secret is stored encrypted and never returned.

**Test connection** in the same section shows the identity AWS sees and which
of the reads it allows.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SoportiReadAlarmsAndMetrics",
      "Effect": "Allow",
      "Action": ["cloudwatch:DescribeAlarms", "cloudwatch:ListMetrics", "cloudwatch:GetMetricData"],
      "Resource": "*"
    },
    {
      "Sid": "SoportiListEcs",
      "Effect": "Allow",
      "Action": ["ecs:ListClusters", "ecs:ListServices", "ecs:ListTasks"],
      "Resource": "*"
    },
    {
      "Sid": "SoportiDescribeEcs",
      "Effect": "Allow",
      "Action": ["ecs:DescribeClusters", "ecs:DescribeServices", "ecs:DescribeTasks"],
      "Resource": [
        "arn:aws:ecs:<region>:<account-id>:cluster/*",
        "arn:aws:ecs:<region>:<account-id>:service/*/*",
        "arn:aws:ecs:<region>:<account-id>:task/*/*"
      ]
    }
  ]
}
```

To limit it to some clusters, replace the cluster wildcard with their names
(`cluster/prod-cluster`, `service/prod-cluster/*`, `task/prod-cluster/*`).

### Several accounts, through assumed roles

To read more than one account (one per environment, say), give each account a
role with the policy above and list it under **Accounts** in `/admin` → AWS
with a short name (`prod`, `dev`). The assistant picks the account by that name
and says which one each answer comes from; with a single row it is used without
asking.

Soporti assumes each account's role with its own identity, so that role's trust
policy must allow it, and Soporti's identity needs `sts:AssumeRole` on it. When
the account roles trust one central role instead, set that one as **Role to
assume**: Soporti assumes it first and the account roles from it. With a role to
assume and no accounts, Soporti reads the account that role belongs to.

```
Soporti's identity ──sts:AssumeRole──▶ role to assume ──sts:AssumeRole──▶ <account role>
```

The sessions are refreshed on their own before they expire, and **Test
connection** shows the identity each account is read with, or why the role could
not be assumed.

## Video rendering

The server composes and renders videos itself, inside its own container: there
is no separate worker service. A version is ready as soon as it is composed,
and the studio plays its live preview right away. The MP4 is rendered only
when someone exports it (**Export MP4**, or a share link for a version without
one), as a job of its own that never changes the version. `server/Dockerfile` is therefore built on Debian slim
(`node:22-bookworm-slim`; Playwright does not support Alpine's musl) and
carries ffmpeg and Playwright's Chromium headless shell, installed with its
system libraries at the revision `playwright-core` expects, in `/ms-playwright`.

|                            | Before (`node:22-alpine`) | Now (`node:22-bookworm-slim`) |
| -------------------------- | ------------------------- | ----------------------------- |
| Server image, unpacked     | 645 MB                    | 1.96 GB                       |
| Server image, compressed   | 140 MB                    | 491 MB                        |

Most of the growth is ffmpeg with the libraries Debian builds it against, and
the headless shell with its system libraries and fallback fonts (Latin, CJK,
emoji).

**Isolation.** The page a video is drawn from runs code the video agent wrote,
so the render browser is cut off from the network and from the server's
secrets:

- Playwright aborts every HTTP request and WebSocket the page opens, and blocks
  service workers.
- Chromium itself resolves no hostname, sends anything that slips past that to
  a dead proxy, and allows WebRTC only through that proxy; the page also has no
  `RTCPeerConnection`. Assets reach the page as `data:` URLs, which need no
  network.
- Chromium and the render workers start with only `PATH`, `HOME`, `TMPDIR`,
  `PLAYWRIGHT_BROWSERS_PATH` and the locale, time zone, fontconfig and XDG
  variables, never `DATABASE_URL` or `JWT_SECRET`.
- The image runs as the unprivileged `node` user. Chromium's own sandbox stays
  off (`--no-sandbox`) because it needs user namespaces that Docker's default
  seccomp profile does not allow, so a browser escape would still run as the
  same user as the API inside its container.

**Memory.** An MP4 export forks `VIDEO_RENDER_WORKERS` child processes. Each one runs
its own Chromium (~300–500 MB) and an ffmpeg encoder, and the server opens one
more Chromium to synthesize the soundtrack and plan the frames. Give the server
**at least 2 GB of RAM**, and budget about 500 MB per worker on top of what the
API needs. Frames are blended inside the workers, so an export never blocks the
API's event loop.

**Compositions and exports side by side.** The server composes one version and
exports one MP4 at a time, each in its own slot, so a long export never holds
up someone else's composition. A composition spends most of its time waiting
for the model, but its checks and frames open one more Chromium (~450 MB) next
to the export's workers. Measured with the kit example
(`server/src/video/__fixtures__/example-project.js`, 7 s at 30 fps, no model or
network) inside `systemd-run --user --scope -p CPUQuota=100% -p MemoryMax=2G`
pinned to one core, twice. That is a cgroup emulation of a 1 vCPU / 2 GB
instance with one render worker, run on a shared 8-core host, not a measurement
on a real small instance:

| Run | Export | Check + 12-frame sheet | Peak memory |
|---|---|---|---|
| Export alone | 143–150 s | — | 872–879 MB |
| Composition tools alone | — | 1.3 s + 7.2 s | 454 MB |
| Both at once | 154 s | 2.5 s + 22.5 s | 951–966 MB |

Both fit in 2 GB with room to spare, so side by side is the default on the
smallest instance too: the export barely slows down, and while it runs a
composition's checks and frames take about three times longer. The host was
shared with other work during the runs (load average 7–18), so read the times
as a ceiling. If a real small instance runs short of memory, set
`VIDEO_SHARED_SLOT=true` to go back to one job at a time, compositions first.

| Variable | Default | Description |
|---|---|---|
| `VIDEO_RENDER_WORKERS` | `max(1, min(4, CPUs - 1))` | Render processes working in parallel, each with its own Chromium. Lower it on a small instance |
| `VIDEO_MAX_SUBFRAMES` | `16` | Cap on the motion-blur subframes captured per frame |
| `FFMPEG_PATH` | `ffmpeg` | ffmpeg binary that encodes the videos |
| `VIDEO_MAX_TURNS` | `300` | Safety net of agent turns per video version. At the limit the agent wraps up, and the version only succeeds if the last check of its files passed |
| `VIDEO_SHARED_SLOT` | `false` | `true` runs one video job at a time, compositions first, instead of one composition and one MP4 export side by side |

**Export time.** Seeking a frame takes ~3 ms, but each captured subframe (seek +
PNG screenshot at 1080p) costs ~100–150 ms of CPU, and motion blur averages ~3
subframes per frame at 60 fps (measured on the kit example). One worker
therefore renders roughly 2–3 frames per second: a 60 s video at 60 fps (3,600
frames) takes about 20–35 min on one vCPU and about 10 min with 4 workers. At
30 fps it takes half as long.

**Cost.** The one-click manifests ask for 2 GB instances so a fresh deploy can
export MP4s: `apps-s-1vcpu-2gb` on DigitalOcean App Platform ($25/month, up from $5
for the 512 MB `basic-xxs`) and `standard` on Render ($25/month, up from $7 for
the 512 MB `starter`). On one vCPU the default is a single worker, so long
exports take a while, though the video can be watched as soon as it is
composed; each extra vCPU allows one more worker (and ~500 MB more RAM). Prices are those listed when this was written — check each provider's
pricing page.

## Set up passkeys

Passkeys let people sign in to existing accounts without typing an email address or password. Soporti uses WebAuthn and requires user verification on the device. The server stores the public key. The private key stays with the authenticator or passkey provider.

1. Set `PUBLIC_URL` on the server to the exact HTTPS origin people visit, including any nonstandard port, for example `https://soporti.example.com`. Restart the server. When the client and API are on different hosts, use the client origin and also allow it in `CORS_ORIGIN`. For MCP OAuth, the same public origin must serve the app and proxy `/api`.
2. Open that address and enable **Passkeys** in `/admin` → **Authentication**. Keep another sign-in method available for enrollment and recovery. **Users** shows which accounts have a passkey.
3. Sign in with an existing method and open **Settings → Passkeys** in the chat. Enter a name you will recognize, choose **Add passkey** and follow the device prompt. Start registration or remove a passkey within ten minutes of signing in. Once registration starts, you have two minutes to complete the device prompt, even if the ten-minute window closes. Renewing a session does not reset either timer.
4. Sign out and select **Sign in with a passkey**. Use a WebAuthn-capable browser and a device, password manager or security key that supports discoverable credentials and user verification.

For local development use `http://localhost:5173`. This is the passkey default outside production when `PUBLIC_URL` is empty. Change the example value if you copied `.env.example`. For a local Docker deployment, set the exact localhost origin including the published port. Browser requests and WebAuthn responses must match the configured origin. Passkeys are scoped to its hostname, so enroll new ones if you change domains.

### Recovery and access policy

Each account can have up to ten passkeys. If you lose a device, sign in using another passkey or another enabled method. Under **Settings → Passkeys**, choose **Remove** for the lost device and confirm. Removing a passkey blocks future sign-ins with that credential. It leaves existing sessions and any copy in the password manager intact. Keep a second way to sign in before removing your last passkey.

Passkeys work independently of password and Google sign-in. Google domain restrictions apply to Google sign-in only. To pause passkey enrollment and sign-in for everyone, turn off **Passkeys** in **Authentication**. Registered keys stay on file and users can still remove them. Admins with passwords can always sign in at `/admin`. API keys and impersonation sessions cannot manage passkeys.

## Set up Google Sign-In

Google sign-in is **off by default** on fresh installs; password sign-in is on.

1. In the [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), create an **OAuth 2.0 Client ID** of type **Web application**.
2. Under **Authorized JavaScript origins**, add your production origin (and `http://localhost:5173` for local development).
3. Set the generated Client ID as `VITE_GOOGLE_CLIENT_ID` at client **build time** (it is baked into the bundle), save the same value in `/admin` → Authentication, and enable the Google method there. The two must match — the server verifies Google tokens against the value stored in `/admin`.

The allowed Google domains are configured in `/admin` → Authentication (an empty list allows any verified Google account).

### Gmail and Google Calendar

With the OAuth client's **secret** saved as well, the same Google button also asks each user for access to their Gmail and Google Calendar, so the assistant can search their inbox, save email drafts, send email when they ask it to, label their emails with the labels they already have, archive them or mark them as read, and read their events. Nothing else changes: without the secret, sign-in stays identity-only.

1. **Make the app Internal.** In **Google Auth Platform → Audience** ([direct link](https://console.cloud.google.com/auth/audience)), the user type must be **Internal**. `gmail.readonly` is a *restricted* scope: an Internal app (only accounts of your Google Workspace) needs no Google review, while an External one shows an "unverified app" warning, is capped at 100 users and has to pass Google's verification and yearly security assessment. Internal also means only accounts of that Workspace can sign in with Google. The **Make internal** button only appears when the project belongs to your Workspace organization.
2. **Enable the APIs.** In **APIs & Services → Library**, enable the **Gmail API** and the **Google Calendar API**.
3. **Declare the scopes.** In **Google Auth Platform → Data access**, add `https://www.googleapis.com/auth/gmail.readonly`, `https://www.googleapis.com/auth/gmail.compose`, `https://www.googleapis.com/auth/gmail.modify` and `https://www.googleapis.com/auth/calendar.readonly`. `gmail.compose` is what lets the assistant save drafts and send email: replies, new emails and existing drafts, only when the user asks it to send. `gmail.modify` is what lets it put labels on an email and take them off, archive an email and mark it as read; Google's `gmail.labels` scope only manages the labels themselves, not which emails carry them. `gmail.modify` would also allow trashing, but Soporti builds two tools on it and neither deletes: one applies labels the user already created and refuses system labels such as INBOX, UNREAD or TRASH, and the other only takes INBOX (archive) and UNREAD (mark as read) off a conversation. Archiving and marking as read need no new scope: a user who already granted labels can use them without reconnecting.
4. **Paste the client secret** of the same OAuth client (**Credentials** → the client → **Client secrets**; Google only shows a secret when it is created, so add a new one if nobody kept it — the existing sign-in does not use it) into `/admin` → **Authentication** → **Client secret**. It is write-only and stored encrypted. No new redirect URI is needed: the code comes back through Google's popup, from the origins you already authorized.
5. **Check the Workspace API controls.** In the Google Workspace Admin console, **Security → Access and data control → API controls**, keep **Trust internal, domain-owned apps** on. If your organization restricts access to Gmail and that option is off, Google blocks the Gmail scope even for an Internal app.

Each user grants access the next time they sign in with Google; someone whose session is still open connects from **Settings → Connections** → Google instead. Google's authorization-code flow always asks for consent, so its permission screen shows on every Google sign-in, not just the first — sessions last a week and renew with use, so that is rare. The client secret and every refresh token are stored encrypted with a key derived from `JWT_SECRET`, so rotating `JWT_SECRET` means pasting the client secret again in `/admin` and disconnects everyone until they sign in again.

Users who connected Google before drafts or labels existed keep searching and reading their mail, but the assistant cannot save drafts, send email, label, archive or mark emails as read for them until they reconnect from **Settings → Connections** → Google, where the missing permission shows as **Gmail drafts & sending not granted** or **Gmail labels & archiving not granted**.

## Slack ticket auto-diagnose

Soporti can auto-triage support tickets filed in a channel via a request-form workflow that stores each ticket as an item in a [Slack List](https://slack.com/help/articles/27452748828179-Use-lists-in-Slack). It polls the List, and for every item whose diagnosis column is still empty it reads the ticket (and any screenshots), runs an autonomous diagnosis with the full support toolset, and writes the result — preliminary diagnosis, proposed fixes if it looks like a bug, and a recommendation for support — back into that column.

Enabled only when `SLACK_AUTODIAGNOSE_LIST_ID` is set:

```env
SLACK_AUTODIAGNOSE_LIST_ID=F0XXXXXXX
# SLACK_AUTODIAGNOSE_COLUMN_NAME=Diagnosis
```

One-time setup:

1. Add the bot scopes `lists:read`, `lists:write`, `files:read` and reinstall the Slack app.
2. Give the bot access to the List.
3. Add a Text column named like `SLACK_AUTODIAGNOSE_COLUMN_NAME` (default `Diagnosis`). The empty column doubles as the "not yet diagnosed" marker, so a diagnosis is never duplicated and tickets survive restarts.

To avoid diagnosing the whole historical backlog on first activation, archived tickets are always skipped and you can set `SLACK_AUTODIAGNOSE_SKIP_BEFORE` to the go-live timestamp so only tickets created after it are diagnosed. Posting the diagnosis as a list-item *comment* is not possible — the Slack Lists API has no comment-write method — so the diagnosis lands in a field.

## Operational notes

- **Migrations** run automatically on server boot; no separate deploy step.
- **Rotating credentials** (the LLM provider key, GitHub token, Slack tokens, query DB
  connection) takes effect without a restart — they are re-read from the DB.
- **Stored credentials** are encrypted at rest with a key derived from `JWT_SECRET`,
  so changing `JWT_SECRET` makes them unreadable until they are entered again.
  A rollback to a build from before encryption cannot read credentials saved since
  the upgrade, because they are stored as `v1:` ciphertext; every credential saved
  in `/admin` or in the per-user settings must be entered again after the rollback.
- **Rate limiting** is in-memory and per-instance; running several server
  replicas multiplies the effective limits. Run a single server instance unless
  you know what you are doing.
- **PR reviews** waiting or running are stored in the app DB (`review_jobs`) and
  only the process holding the leader lock runs them, so a restart or a deploy
  picks them up again. A review cut short by three restarts is reported as failed
  on the PR.
- **Conversations** are purged 14 days after last use.
- **Notion search index**: with a Notion token configured, the server copies the
  text of every page and database row shared with the integration into the app
  DB (`notion_pages`), refreshes it every 15 minutes and sweeps it fully every
  24 hours. The first run indexes everything at about 2.5 requests per second,
  sharing Notion's rate limit with the assistant (roughly 1–2 hours for 10,000
  pages and rows), so deploy it outside working hours. A release that indexes
  more kinds of content lists everything again on its first run and reads only
  what was left out; unchanged pages are not read again. Only the instance that
  holds the leader lock runs it. Removing the token empties the index.
- The **Slack bot** uses Socket Mode: no public URL needed, works from behind
  NAT, and reconnects when credentials are saved in `/admin`.
