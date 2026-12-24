# AOF honeypot for Cloudflare Workers

[AOF Tracker](https://aoftracker.org/) · [Report API](https://aoftracker.org/docs#reports) · [Go server](https://github.com/AOF-Tracker/aof-honeypot-go) · [Existing-site integration](https://github.com/AOF-Tracker/aof-honeypot-js)

Serve a standalone decoy on a **dedicated hostname** without running a Linux server. A Go WebAssembly module renders a fictional catalog and scores behavior. A Durable Object keeps each host and source window consistent across requests, then expires it after 30 quiet minutes. Search and bookmarks work without external assets.

**Try it privately.** Set `AOF_MODE=shadow` before starting or deploying. This runs the complete detector with uploads disabled, even if a key is present. Without a key, events stay with your collector. See [what qualifies](#what-qualifies) before turning on sharing.

## Install

[Register](https://aoftracker.org/#access), verify your email and wait for approval. Then log in and open [Honeypots](https://aoftracker.org/honeypot). Under **Cloudflare Worker**, select **Set up with Cloudflare**, choose a domain and a new hostname such as `portal.example.org`.

Cloudflare asks you once to approve access. AOF Tracker uses that access to create the Worker, then revokes it and never stores it. The hostname, certificate, key, reporting and [framework identification](#framework-identification) are set up for you. A hostname that is already in use is refused. Run the setup again with the same hostname to upgrade. To remove the honeypot, delete its `aof-honeypot` Worker in Cloudflare, then its key on the Honeypots page.

## Run from source

Install Git, Go 1.25+, Make and Node.js 24 with npm. Local mode starts Wrangler on loopback with an ephemeral signing secret.

```sh
git clone https://github.com/AOF-Tracker/aof-honeypot-cloudflare.git
cd aof-honeypot-cloudflare
AOF_MODE=shadow ./quickstart.sh
```

Open [the local catalog](http://127.0.0.1:8787/). Browse a detail page and inspect the terminal for JSON events at level `observe`. Stop with Ctrl+C. Local development needs no Cloudflare login. The checked-in configuration disables public preview URLs and has no live route.

### Cloudflare deployment

Use Node.js 24, npm, Go 1.25+ and Make and an account with Workers and SQLite-backed Durable Objects. Choose a proxied hostname you control. Reserve the entire hostname for this decoy. The route covers every path on that hostname. Change the Worker name in [wrangler.toml](wrangler.toml) if it is already in use. Use a separate Worker name for each installation.

The script installs the locked tools. The plan command builds a dry run. Replace the example hostname with your own before the live command. Pass just the hostname, without a scheme, path or wildcard.

```sh
# Generate once. Store securely and reuse this value on later deployments.
export AOF_SECRET="$(openssl rand -hex 32)"
# Start in shadow mode with uploads disabled.
export AOF_MODE=shadow
./quickstart.sh plan collection.example.org
./node_modules/.bin/wrangler login
./node_modules/.bin/wrangler whoami
# Live deployment
./quickstart.sh deploy collection.example.org
```

The deploy command passes server secrets through a temporary private file to [Wrangler](https://developers.cloudflare.com/workers/configuration/secrets/). Keep credentials out of `wrangler.toml`. Omitting an existing secret on redeploy retains it. To disable uploads, remove `AOF_API_KEY` with `./node_modules/.bin/wrangler secret delete AOF_API_KEY` and remove it from your deployment environment.

Use `./node_modules/.bin/wrangler tail` to check events. The Worker uses [CF-Connecting-IP](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip) on direct requests and skips reports on marked Worker subrequests. Limit traffic at the edge, monitor Durable Object usage and set appropriate retention for provider logs. The local tests cannot measure your production costs.

## Report alerts to AOF Tracker

[Register](https://aoftracker.org/#access) with the honeypot source type, verify your email and [request API approval](https://aoftracker.org/#keys). After approval, generate a key. Load `AOF_API_KEY` from your server's secret manager before starting or deploying. The account controls the source classification.

Set `AOF_MODE=live` and supply `AOF_API_KEY` to publish qualifying alerts. A configured key defaults to live sharing when the mode is unset. Restart or redeploy to change modes. Shadow events stay local and never enter a replay queue. Check the active mode after a redeploy.

The server sends `POST https://aoftracker.org/api/v1/reports` with bearer authentication. Each observation includes the IP and its type, UTC observation time, detector score as confidence, framework `AOF` and tags `behavioral`, `hunt-only` and `aof-cloudflare`. It also carries the keyed hash described in [framework identification](#framework-identification). The report omits the host site, request path, cookies, user agent and submitted values. The IP itself is shared, so confirm that your deployment allows this before setting the key.

HTTP 202 confirms that AOF Tracker processed the batch. Valid reports publish immediately. Each sensor contributes one sighting per IP in each ten-minute UTC window. Repeat alerts extend the time range. New unique indicators may also appear in the public aoftracker.org VirusTotal collection and LevelBlue OTX pulse. Enable uploads only for observations you can share publicly.

On Cloudflare, a private token derived from the Durable Object namespace and the observed IP lets AOF Tracker distinguish deployments. The token varies by IP. Public records show the sensor type and counts. They omit the token and deployment identity.

An authorized tester can reproduce this behavior. Verify the context in your own telemetry before taking action.

Delivery is best effort. The Worker uses `waitUntil` for background delivery. Failures are logged without request bodies or keys. The sender pauses after HTTP 429. There is no durable retry queue. For HTTP 401, check the approved key and restart or redeploy after replacing it.

## Site selection

| ID | Feature | List | Editorial | Full image |
| --- | --- | --- | --- | --- |
| Prints | 1 Offset | 6 Imprint | 11 Colorfield | 16 Print Union |
| Architecture | 2 Archway | 7 Siteplan | 12 Courtyard | 17 Threshold |
| Events | 3 Dayshift | 8 Local Hour | 13 Interval | 18 Side Stage |
| Workshops | 4 Handwork | 9 Benchroom | 14 Make Space | 19 Studio Index |
| Books | 5 Dogear | 10 Bookfold | 15 Paperback | 20 Flyleaf |

These are five collections combined with four layouts, using 60 original records. Each edition derives its order, identifiers and metadata from the configured key, host and time period. A signed, HTTP-only visit cookie pins the edition and carries a bookmark bit set for two hours from the first page. An old detail link may expire with the edition. Cookies are optional for browsing. Keep one stable secret across restarts to preserve visits. There is no remote content generation.

| Setting | Default | Meaning |
| --- | --- | --- |
| `AOF_SITES` | 20 | Cycle through the first 1–20 combinations. Each host gets a keyed starting position. |
| `AOF_SITE` | 0 | Set 1–20 to pin one combination, overriding the rotation pool. Content still refreshes. |
| `AOF_ROTATE_HOURS` | 24 | Period in hours, 1–8760, aligned to Unix time. Use short periods for dated programs. |
| `AOF_SECRET` | Ephemeral locally | Supply a stable, random 64-character hex value for deployment. |

Edit the non-secret site settings under `[vars]` in `wrangler.toml` before deployment.

## What qualifies

An alert needs **two kinds of evidence from one address within ten minutes**. The client has to use a value it could only have learned by reading a response, and it has to attack something. Scanners attack without reading. Browsers and crawlers do neither.

| Reading | Attacking |
| --- | --- |
| Sent the token found in a script | Rewrote the token's header or claims |
| Sent the record ID found in the unlinked archive | Sent the token somewhere it was not issued for |
| Sent the API key described in `robots.txt` or the API schema | Tried an operator-only action |
| Signed in with the password from the exposed `.env` file | Sent an injection, traversal or similar payload |
| | Requested three or more sensitive files, or failed two sign-ins |

A rewritten token or a sign-in with the exposed password shows both at once and qualifies in a single request.

| Observed behavior | Result |
| --- | --- |
| Page view, script download, HEAD or declared prefetch | No upload |
| Link traversal, repeated misses, an opened decoy file or client error signals | Local context or review, at most 55 points |
| Attack payloads, file sweeps or guessed sign-ins alone | Local review, 70 points |
| Use of an issued value alone | Local review, 75 points |
| Both kinds of evidence | Alert, 90 points. One per address in each ten-minute period. Can report in live mode. |

The collector looks for issued values in headers, cookies, query strings and the first 4 KB of the body, with any method. No value grants access. Restricted actions and sign-ins always fail. A score is a triage weight, not a probability, and no volume of scanner traffic can qualify.

**Issued values are tied to one address.** Each one is derived from `AOF_SECRET`, the host and the connecting address, so nothing is stored and cookies are not required. A value used from another address is logged as `canary_shared` and never counts. Nobody can frame a visitor by sending them a link. An agent that changes address between reading and using a value can be missed.

**A person can trigger an alert too.** Someone testing the site by hand can do everything an agent does. Verify the context before taking action.

The decoy answers at `/robots.txt`, `/sitemap.xml`, `/.env`, `/openapi.json`, `/api`, `/login` and a few common aliases. All content is synthetic. Issued values appear only in prose, never as a schema example, default or form value, because tools replay those automatically.

The [bundled address list](internal/site/crawlers.json) covers published [OpenAI](https://developers.openai.com/api/docs/bots), [Google](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests) and [Bing](https://www.bing.com/toolbox/bingbot.json) crawler ranges. To refresh a pinned installation run `python3 scripts/update-crawlers.py` and rebuild or redeploy. The list has a check date and can go stale. It does not identify every scanner. Requests never trigger an external IP lookup. Set `AOF_EXCLUDE_CIDRS` to a comma-separated list of trusted monitor or test networks to exclude from reporting.

The Worker also holds requests marked as verified bots by Cloudflare when that metadata is available. It skips marked Worker subrequests. Cloudflare secrets persist across deploys. Remove `AOF_EXCLUDE_CIDRS` with Wrangler when you no longer need a previously stored list.

### Reading events

Each JSON event has a `source` that groups one address for up to four hours, or until it is quiet for 30 minutes. `reasons` lists the evidence. `techniques` names broad payload classes such as `sql_injection`. `outcome` is one of these:

| Outcome | Meaning |
| --- | --- |
| `token_accepted` | The issued token was used where it belongs |
| `evidence_incomplete` | An issued value was used, without the other kind of evidence |
| `qualified` | Both kinds of evidence joined |
| `replay` | More evidence in the ten minutes after an alert |
| `suppressed` | The evidence joined, but the source is excluded |

Events never contain addresses, submitted values, paths or user agents. In `AOF_MODE=shadow` the detector makes the same decisions and marks alerts `local_only=true`. Exclusions apply in both modes.

## Framework identification

In live mode the sensor also sends a summary of every request to AOF Tracker's fingerprint service, which compares it with known frameworks. A report starts with the generic `AOF` label and gets a framework's name only when the match is **confirmed**. Most sources are never named.

| Sent | Never sent |
| --- | --- |
| Time, hostname, method and path | IP address |
| Header names, and the values of `User-Agent`, `Accept`, `Accept-Encoding`, `Accept-Language`, `Content-Type`, `Sec-Fetch-Mode` and `Sec-Fetch-Dest` | Query strings, cookies, credentials and every other header value |
| A hash of the TLS cipher list | Request and response bodies |

Each address is replaced by a keyed hash that only your API key can produce. The service deletes the summary within about an hour and keeps the name of a confirmed match. Set `AOF_FINGERPRINT_ENABLED=0` to turn this off. Alerts work the same without it. Shadow mode sends nothing.

## Development

Run `npm ci && make check`. The checks cover Go tests, the Wasm build, local state and alarm setup, linked resources, report filtering and a Wrangler dry run. Miniflare intercepts outgoing report requests. No account credentials are needed. The generated Wasm and runtime glue stay outside Git. The [Go license](GO-LICENSE) covers the Go runtime and [ipaddr.js](IPADDR-LICENSE) checks address ranges. See [security reporting](SECURITY.md).
