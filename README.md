# AOF honeypot for Cloudflare Workers

[AOF Tracker](https://aoftracker.org/) · [Report API](https://aoftracker.org/docs#reports) · [Go server](https://github.com/AOF-Tracker/aof-honeypot-go) · [Existing-site integration](https://github.com/AOF-Tracker/aof-honeypot-js)

Serve a standalone decoy on a **dedicated hostname** without running a Linux server. A Go WebAssembly module renders a fictional catalog and scores behavior. A Durable Object keeps each host and source window consistent across requests, then expires it after ten minutes. Search and bookmarks work without external assets.

## Quickstart

Install Git, Go 1.25+, Make and Node.js 24 with npm. Local mode starts Wrangler on loopback with an ephemeral signing secret.

```sh
git clone https://github.com/AOF-Tracker/aof-honeypot-cloudflare.git
cd aof-honeypot-cloudflare
./quickstart.sh
```

Open [the local catalog](http://127.0.0.1:8787/). Browse a detail page and inspect the terminal for JSON events at level `observe`. Stop with Ctrl+C. Local development needs no Cloudflare login. The checked-in configuration disables public preview URLs and has no live route.

### Cloudflare deployment

Use Node.js 24, npm, Go 1.25+ and Make and an account with Workers and SQLite-backed Durable Objects. Choose a proxied hostname you control. Reserve the entire hostname for this decoy. The route covers every path on that hostname. Change the Worker name in [wrangler.toml](wrangler.toml) if it is already in use. Use a separate Worker name for each installation.

The script installs the locked tools. The plan command builds a dry run. Replace the example hostname with your own before the live command. Pass just the hostname, without a scheme, path or wildcard.

```sh
# Generate once. Store securely and reuse this value on later deployments.
export AOF_SECRET="$(openssl rand -hex 32)"
# Load AOF_API_KEY from your secret manager to enable reporting.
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

**A configured key enables submission by default.** With no key, a fresh installation only logs events. When a source window first reaches **alert** (60 points), the server submits the public source IP for [immediate publication](https://aoftracker.org/docs#reports). Visits, reviews, loopback, private and documentation addresses do not qualify.

The server sends `POST https://aoftracker.org/api/v1/reports` with bearer authentication. Each observation includes the IP and its type, UTC observation time, detector score as confidence, generic framework `AOF` and tags `behavioral`, `hunt-only` and `aof-cloudflare`. The payload omits the host site, request path, cookies, user agent, product claims and visitor identifiers. The IP itself is shared, so confirm that your deployment allows this before setting the key.

HTTP 202 confirms that AOF Tracker processed the batch. Valid reports publish immediately. Each sensor contributes one sighting per IP in each ten-minute UTC window. Repeat alerts extend the time range. New unique indicators may also appear in the public aoftracker.org VirusTotal collection. Enable uploads only for observations you can share publicly.

On Cloudflare, a private token derived from the Durable Object namespace and the observed IP lets AOF Tracker distinguish deployments. The token varies by IP. Public records show the sensor type and counts. They omit the token and deployment identity.

A match can come from a crawler or shared address. Check it against your own telemetry before taking action.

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

## Reading events

The detector uses up to 64 recent dynamic observations in the last 60 seconds of a ten-minute source window. The source ID is keyed and changes each window. Static assets, HEAD and declared prefetch contribute no points. Browser receipts supply context only. The table gives initial heuristic weights, applied once per reason while the evidence is present.

| Evidence | Points | Interpretation |
| --- | ---: | --- |
| inactive_link | 35 | Retrieved an issued reference from an inert HTML fragment |
| script_reference | 35 | Retrieved the issued feed reference in the application script |
| linked_manifest | 35 | Followed a subsequent reference issued by either resource |
| distinct_misses | 30 | Six or more distinct paths returned 404 |
| query_variation | 30 | Eight or more distinct queries on one path, excluding normal controls |
| repeated_rejections | 30 | At least 12 client errors with breadth across paths, queries or methods |
| method_variation | 20 | At least three methods with three or more client errors |
| path_breadth | 15 | At least 16 distinct paths |
| request_burst | 15 | At least 12 requests in five seconds |

Scores are capped at 100. Review starts at 30 and alert starts at 60. The first rise to a new level above the previous window peak sets `escalated`. The score is a triage aid, never a probability or a blocking decision. A crawler or link inspection service can produce an alert. Slow clients, rotating addresses and clients that use only visible features can go unnoticed. Traffic behind a shared address can be combined.

The post-processing function in [attribution.go](internal/site/attribution.go) reads product signatures. It labels explicit Strix, PentAGI and ARTEX product tokens in the client-supplied user agent. Anyone can supply or omit them. The label is saved as `unverified_product`. The app omits the raw user agent, IP, request path, query values, cookies and request bodies from its events. Temporary history uses keyed path and query identifiers. It never runs input, proxies requests or asks for credentials.

## Development

Run `npm ci && make check`. The checks cover Go tests, the Wasm build, local state and alarm setup, linked resources, report filtering and a Wrangler dry run. Miniflare intercepts outgoing report requests. No account credentials are needed. The generated Wasm and runtime glue stay outside Git. The [Go license](GO-LICENSE) covers the Go runtime and [ipaddr.js](IPADDR-LICENSE) checks address ranges. See [security reporting](SECURITY.md).
