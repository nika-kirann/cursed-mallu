# Putting it online

There are two pieces:

1. **The website** is a folder of files. Cloudflare Pages hosts it for free.
2. **The game server** must run all the time and keep connections open. Cloudflare Pages can't do that, so it needs a
   normal Node.js host.

Nothing has been put online yet. The steps below were tested on this computer with the two pieces on separate addresses,
but not on Render or Cloudflare themselves.

## What the game server needs

- Node.js 22 or newer, WebSocket support, and **exactly one** running copy. Never turn on scaling to 2 or more: each copy
  would be a separate village.
- 512 MB of memory. The load test used about 150 MB for the server and 30 test players together.
- About 0.5 GB of traffic per hour while 30 people are running around.
- A location near Kerala. Singapore is the closest region Render offers; it has none in India.

## Hosts (checked on 31 December 2026)

| | Render free | Render, smallest paid |
| --- | --- | --- |
| Price | $0 | $7 a month |
| Processor | A tenth of one | Half of one |
| Sleeps | After 15 minutes without traffic. The next visitor waits about a minute | No |
| Restarts | "Might restart at any time" | Only for updates and maintenance |
| Hours | 750 a month, enough for one server | Unlimited |
| Traffic included | 5 GB a month for the whole account, then $0.15 per GB | Same account allowance |

Sources: [free plan](https://render.com/docs/free), [prices](https://render.com/pricing), [regions](https://render.com/docs/regions).

5 GB is about **11 hours of a full village per month**. After that, a full village costs roughly 7 cents an hour. That is one
more reason to host the website on Cloudflare, where [requests for static files are free and unlimited](https://developers.cloudflare.com/pages/functions/pricing/).

Koyeb couldn't be checked: its price page refused the request. Look at https://koyeb.com/pricing yourself before choosing it.

A tenth of a processor may not be enough for 30 players. This hasn't been measured there, so raise the number of testers slowly.

**Suggestion:** test with friends on Render free. Before you announce the game on YouTube, move to the paid size so nobody
meets a sleeping server.

## Steps

The settings live in `render.yaml` and `.node-version`, so there is little to type. After step 2 the whole game is
online and playable. Step 3 moves the website to Cloudflare to save traffic.

### 1. Put the code on GitHub

1. Install [Git](https://git-scm.com).
2. On GitHub, create an empty **private** repository named `cursed-mallu`, without a README, .gitignore or licence.
3. Upload this folder to it. `.env` is left out automatically.

**Without Git:** open the empty repository, choose **uploading an existing file**, and drag the files in. GitHub accepts up to
100 files at a time. Leave out `node_modules`, `dist`, `test-results` and `.env` yourself, because nothing does it for you here.

### 2. Put the game on Render

1. Sign in to Render with GitHub and let it see only the `cursed-mallu` repository.
2. Choose **New > Blueprint**, press **Connect** next to the repository, check the summary (free plan, Singapore), then
   **Deploy Blueprint**.
3. When it's done, open the address Render shows, for example `https://cursed-mallu.onrender.com`, and play.
4. Open **Logs** and find the line starting with `[proxy]`. If it suggests another number, change `TRUST_PROXY` in
   `render.yaml`. Compare from two different networks before lowering `MAX_PLAYERS_PER_IP` to about 10.

Render creates `SERVER_SECRET` itself. The region can't be changed later without creating the service again.

### 3. Put the website on Cloudflare Pages

Open **Workers & Pages > Create application > Continue to Pages** (or **Get started**) **> Import an existing Git repository**.
Choose the repository, then **Begin setup**:

| Setting | Value |
| --- | --- |
| Project name | `cursed-mallu` |
| Build command | `npm run build -w @cursed/web` |
| Output folder | `apps/web/dist` |
| Environment variable `VITE_SERVER_URL` | The Render address from step 2 |

Cloudflare recommends its newer Workers product for new projects. Pages still works and is the simpler fit for this site.

### 4. Introduce them to each other

In `render.yaml`, turn on `ALLOWED_ORIGINS` with the website address, for example `https://cursed-mallu.pages.dev`. Separate
several addresses with commas, and add your own domain if you get one. Upload the change.

### 5. Test

Open the website on a computer and on a phone that uses **mobile data**, and check that they see each other move.

### Updating later

Every upload to GitHub updates Render and Cloudflare by themselves. The village restarts for a moment, and players come
back automatically. Changes to only the guides don't restart it.

## If something goes wrong

| What you see | Usual cause |
| --- | --- |
| "The village can't be reached" | Server asleep or stopped, or a wrong `VITE_SERVER_URL`. Change it, then build the website again |
| The site loads but nobody can enter | `ALLOWED_ORIGINS` doesn't exactly match the website address (https, no slash at the end) |
| "Too many players are already connected from your network" | `TRUST_PROXY` is wrong, so everyone looks like one address. The `[proxy]` line in the server log suggests the right number |
| Two friends don't see each other | More than one copy of the server is running |
| No videos | `YOUTUBE_CHANNEL_ID` is missing. It starts with `UC` and isn't the @name |
| The server doesn't start | The log names the setting that is wrong |
