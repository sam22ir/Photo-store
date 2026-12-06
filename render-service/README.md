# Lamsa Animate render service

**Optional.** Animate videos are normally drawn on the customer's phone (`public/assets/animate-canvas.js` and `animate-encode.js`),
with no server. This service is the fallback for phones whose browser cannot encode video: when `RENDER_API_BASE` and
`RENDER_API_KEY` are set in the Worker, those phones send their pictures and this server draws the video instead.

Turns an Animate template (a fixed HTML page, see `src/animate.js`) into a 1080x1920 MP4. The Worker cannot do this itself
(it needs Chrome and FFmpeg), so it asks this small server. Rendering is done by [HyperFrames](https://github.com/heygen-com/hyperframes)
(Apache 2.0, no per-video fees).

Measured on 2 CPUs with software rendering: Offer (10 s) 40 s, Showcase (12 s) 90 s, Message (8 s) 15-20 s, 3-6 MB each.
About 0.001 USD of machine time per video, against about 0.80 USD for a 10 s AI video.

## The API (all but /health need `Authorization: Bearer <RENDER_API_KEY>`)

| Call | What it does |
| --- | --- |
| `POST /jobs` `{id, template, palette, fields, photos[]}` | Queues a job. `photos` are https links on an allowed host (the Worker's signed `/pub/...` links). 422 if the input is wrong, 503 if the queue is full. Sending the same `id` twice is not a second job. |
| `GET /jobs/:id` | `{status: queued/running/done/failed, error?, seconds, position?}` |
| `GET /jobs/:id/file` | The MP4 (only when `done`) |
| `DELETE /jobs/:id` | Forget the job and delete its files |
| `GET /health` | `{ok, running, queued, templates}` (no key needed) |

Jobs live in memory and in `/tmp/lamsa-render`; a restart forgets them. The Worker then sees a 404, fails that video and gives the credits back.

## Settings (environment)

| Name | Meaning |
| --- | --- |
| `RENDER_API_KEY` | Required. A long random secret, the same value as the Worker's `RENDER_API_KEY` secret. |
| `ALLOWED_ASSET_HOSTS` | Required. Comma list of hosts pictures may come from, e.g. `lamsa-studio.nafaa-store.workers.dev`. Anything else is refused. |
| `PORT` | Default 8788. |
| `MAX_CONCURRENT` | Renders at the same time. Default 1 (one render uses all the CPU it can get). |
| `RENDER_TIMEOUT_MS` | Longest a render may take. Default 4 minutes. |
| `RENDER_STALL_MS` | A render that prints nothing for this long is stuck: it is stopped and tried again (up to 3 times). Default 60 s. Chrome sometimes hangs on start-up (about 1 render in 6 on the test machine). |
| `JOB_TTL_MIN` | How long finished jobs are kept. |
| `ALLOW_HTTP=1` | Local testing only: allows `http://` picture links. |

Safety: pictures are fetched only from the allowed hosts over https, redirects are refused, only JPEG/PNG/WebP is accepted, and every picture is
re-encoded by FFmpeg before Chrome sees it. Customer text is only ever placed in the page as escaped text.

## Run it

Needs Node 22, FFmpeg and Chrome.

```
cd render-service && npm install
RENDER_API_KEY=test ALLOWED_ASSET_HOSTS=localhost:8787 ALLOW_HTTP=1 node server.js
npm test        # contrast of every palette + every template builds (no browser needed)
```

Docker (build from the repository root):

```
docker build -f render-service/Dockerfile -t lamsa-render .
docker run -p 8788:8788 -e RENDER_API_KEY=... -e ALLOWED_ASSET_HOSTS=lamsa-studio.nafaa-store.workers.dev lamsa-render
```

The Dockerfile has not been built or run yet (the development machine had no Docker). Try it once where it will live and look at `/health`.
Give it at least 2 CPUs and 2 GB of memory.

## Where to run it

Any machine that can run a container and be reached over https by the Worker: a small VPS (put Caddy or nginx with a certificate in front),
Cloudflare Containers (Workers Paid), or Supabase Compute if you get access (it is a waitlisted alpha). Supabase Edge Functions cannot run it
(no Chrome, 256 MB memory, short CPU limits).

## Connect the Worker

In Cloudflare, Worker `lamsa-studio` > Settings > Variables and Secrets:

| Name | Type | Value |
| --- | --- | --- |
| `RENDER_API_BASE` | text | the render server's address, e.g. `https://render.example.com` |
| `RENDER_API_KEY` | secret | the same secret as the server |
| `PLAN_MODEL` | text | optional: the Claude model name at codex-relay. Without it the description box is hidden and the customer writes the words under "Edit words". |
| `PLAN_API_BASE`, `PLAN_API_KEY` | text, secret | optional: another address/key for that model. Default: the same as the image service. |
| `PLAN_API_STYLE` | text | optional: `anthropic` if the service takes the Anthropic messages format. Default is the OpenAI chat format. |
| `ANIMATE_CREDITS` | text | optional: price of one video in credits. Default 3. Admins pay nothing. |

Animate shows up in the Video studio for the accounts the existing video switch allows (admin / beta / everyone who bought a pack).
