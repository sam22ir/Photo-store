# Lamsa Studio

Lamsa Studio turns a phone photo of a product into a professional picture. Sellers on Instagram and Facebook upload a photo (or just describe the picture), pick a style or template, and download the result. They can make several versions, retry, edit a picture with a short instruction, and add their own logo and brand colors. Sellers buy credit packs online with EDAHABIA or CIB through Chargily Pay, and credits are added automatically when the payment goes through.

The whole site runs on one Cloudflare Worker. It uses a free-tier database (D1) for accounts and history, a storage bucket (R2) for pictures, and Workers AI for the "Improve my description" button.

> **Already done for you:** the D1 database `lamsa-db` is created (its ID is in `wrangler.toml`), its tables are set up, and the R2 bucket `lamsa-images` is created. Skip steps 1–3 below and start at step 4.

## Setup on Cloudflare

1. **Create the database.** In the Cloudflare dashboard, go to Storage & Databases, then D1. Create a database named `lamsa-db`. Copy its ID and paste it in `wrangler.toml`.
2. **Create the tables.** Open the D1 Console for `lamsa-db`, paste the whole content of `schema.sql`, and run it once. When you pull a newer version, run only the new "Migration" lines at the bottom.
3. **Create the storage bucket.** Go to R2 and create a bucket named `lamsa-images`.
4. **Deploy from GitHub.** Go to Workers & Pages, click Create, then Import a repository. Pick this repository and deploy it. Every push to `main` deploys again.
5. **Add the secrets.** Go to the Worker's Settings, then Variables and Secrets, and add:
   - `IMAGE_API_KEY`: your image provider key.
   - `CHARGILY_SECRET_KEY`: your Chargily Pay live secret key.
   - `TURNSTILE_SECRET_KEY` (optional, recommended): see "Stop fake signups" below.
6. **Become the admin.** Sign up on the site using the email in `ADMIN_EMAIL` (in `wrangler.toml`). That account gets admin access.

## Credits

- 1 credit = 1 picture. Each extra version uses 1 more credit.
- The optional "clean product cutout" runs a second image call, so it uses 1 extra credit per photo. It is off by default.
- Credits are taken before the picture is made and given back automatically if it fails.
- Retries are free up to 5 times every 12 hours, then 1 credit each.
- New accounts get `FREE_CREDITS` free credits, but only the first `FREE_SIGNUPS_PER_IP` accounts from the same internet address in 24 hours. Mobile networks in Algeria often share one address between many people, so raise this number if real customers miss out.

## Stop fake signups (Cloudflare Turnstile)

1. In the Cloudflare dashboard, open Turnstile and add a widget for your site's domain (for example `lamsa-studio.nafaa-store.workers.dev`). Choose "Managed".
2. Copy the **site key** into `wrangler.toml` as `TURNSTILE_SITE_KEY` (it is public, so it is fine in the file).
3. Add the **secret key** as the secret `TURNSTILE_SECRET_KEY`.

Signup shows the check only when both are set.

## Costs

- Cloudflare Workers, D1 and R2 have free tiers that cover a small business to start.
- Each picture costs what your image provider charges for one image. A cutout is one more.
- Credit packs are your income. Price them above your image cost plus Chargily's fee.

## Change the image provider

Only three settings matter: `IMAGE_API_BASE`, `IMAGE_MODEL` (in `wrangler.toml`), and the `IMAGE_API_KEY` secret. The provider must accept OpenAI-style requests at `/images/edits` and `/images/generations`.

## Connect Claude (MCP)

Lamsa has a built-in MCP server, so Claude can make pictures and videos with a customer's own account (same credits, same prices, same safety check and limits as the website).

1. Log in and open `/connect.html`, then press "Make my Claude link". The link looks like `https://<your-site>/mcp/lamsa_mcp_...`. It is shown once; only a hash is stored. One link per account, and making a new one replaces the old one.
2. In Claude go to Settings, then Connectors, then Add custom connector, and paste the link. This works in the Claude app and on claude.ai. Claude Code can use the same link: `claude mcp add --transport http lamsa <link>`.
3. Ask Claude for a picture or a video.

Tools: `lamsa_account`, `lamsa_generate_image` (up to 4 versions, optional reference pictures), `lamsa_edit_image`, `lamsa_list_images`, `lamsa_get_image`, `lamsa_video_options`, `lamsa_create_video` (text, reference pictures, or first/last frame), `lamsa_list_videos` (with a small picture of each finished video), `lamsa_set_favorite` and `lamsa_delete`. Videos follow the site's rules (video access, daily limit, prices). Pictures and videos come back as links that work for one hour. If a picture takes longer than about 40 seconds, Claude is told it is still being made and the Worker finishes it in the background (the credits are taken and refunded by the site as usual); the picture then shows up in `lamsa_list_images`.

The link is a secret: anyone who has it can spend that account's credits. It only works on `/mcp`, never as a website login. A blocked account's link stops working, and "Disconnect Claude" on `/connect.html` removes it.

The code is in `src/mcp.js` (the protocol and the tools, no Cloudflare code) and the "Claude connection (MCP)" section of `src/worker.js`. Check it with `node test/mcp.mjs`.

## Project files

- `src/worker.js` is the server (API, private file access, and a daily cleanup job).
- `src/mcp.js` is the Claude connection (MCP tools for pictures and videos).
- `schema.sql` creates the database tables.
- `public/` holds the website pages and assets.
- `wrangler.toml` holds the Cloudflare settings.
