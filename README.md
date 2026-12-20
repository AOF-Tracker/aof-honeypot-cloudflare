# AOF honeypot for Cloudflare Workers

[AOF Tracker](https://aoftracker.org/) · [Report API](https://aoftracker.org/docs#reports) · [Go server](https://github.com/AOF-Tracker/aof-honeypot-go) · [Existing-site integration](https://github.com/AOF-Tracker/aof-honeypot-js)

Serve a standalone decoy on a **dedicated hostname** without running a Linux server. A Go WebAssembly module renders a fictional catalog and scores behavior. A Durable Object keeps each host and source window consistent across requests, then expires it after ten minutes. Search and bookmarks work without external assets.

**Try it privately.** Set `AOF_MODE=shadow` before starting or deploying. This runs the complete detector with uploads disabled, even if a key is present. Without a key, events stay with your collector. See [what qualifies](#what-qualifies) before turning on sharing.

## Quickstart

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

The server sends `POST https://aoftracker.org/api/v1/reports` with bearer authentication. Each observation includes the IP and its type, UTC observation time, detector score as confidence, generic framework `AOF` and tags `behavioral`, `hunt-only` and `aof-cloudflare`. The payload omits the host site, request path, cookies, user agent, product claims and visitor identifiers. The IP itself is shared, so confirm that your deployment allows this before setting the key.

HTTP 202 confirms that AOF Tracker processed the batch. Valid reports publish immediately. Each sensor contributes one sighting per IP in each ten-minute UTC window. Repeat alerts extend the time range. New unique indicators may also appear in the public aoftracker.org VirusTotal collection and LevelBlue OTX pulse. Enable uploads only for observations you can share publicly.

On Cloudflare, a private token derived from the Durable Object namespace and the observed IP lets AOF Tracker distinguish deployments. The token varies by IP. Public records show the sensor type and counts. They omit the token and deployment identity.

An authorized tester or a sophisticated scanner can reproduce this behavior. Verify the context in your own telemetry before taking action.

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

A visit gets a short-lived synthetic catalog token in its script and a separate record ID in the inactive archive. The server binds both to a visit, host, address and ten-minute window. It keeps at most eight challenge sessions per source window. A successful preview points to the archive and names the required headers. It never supplies the record ID. The regular search, bookmark and browsing controls do not exercise the restricted operation.

| Observed behavior | Result |
| --- | --- |
| Page view, script download, HEAD or declared prefetch | No upload |
| Link or manifest traversal, repeated misses or client error signals | Local context or review, at most 55 points |
| Use of the issued token for a preview | Local review, 75 points |
| Attempt at the restricted operation using the same token and an independently obtained record ID within 60 seconds of both discoveries | Always denied with HTTP 403. The first qualifying attempt scores 90 and can report in live mode. |

The JWT-shaped value consists of random synthetic data. It has no signing key, grants no permissions and is never accepted by a production service. The only response to a restricted attempt is a denial. A score is a triage weight, not a probability. No volume of passive requests can qualify. Events with `qualified=true` and `local_only=true` are useful for shadow validation.

The [bundled address list](internal/site/crawlers.json) covers published [OpenAI](https://developers.openai.com/api/docs/bots), [Google](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests) and [Bing](https://www.bing.com/toolbox/bingbot.json) crawler ranges. To refresh a pinned installation run `python3 scripts/update-crawlers.py` and rebuild or redeploy. The list has a check date and can go stale. It does not identify every scanner. Requests never trigger an external IP lookup. Set `AOF_EXCLUDE_CIDRS` to a comma-separated list of trusted monitor or test networks to exclude from reporting.

The Worker also holds requests marked as verified bots by Cloudflare when that metadata is available. It skips marked Worker subrequests. Cloudflare secrets persist across deploys. Remove `AOF_EXCLUDE_CIDRS` with Wrangler when you no longer need a previously stored list.

### Reading shadow results

In `AOF_MODE=shadow`, clients that omit cookies can continue a visit through signed, purpose-specific links. A conflicting visit cookie fails the check. Links cannot restore bookmarks or authorize a real operation. Keep URLs and headers out of proxy logs.

Look for `signed_reference` in the reasons to identify candidates and alerts that needed this fallback. Live mode still requires the visit cookie. A shared IP, a client name or a burst of requests cannot join visits.

When a visit uses its issued token and independently retrieves its record within the same 60-second window, the detector marks one local review event with `shadow_candidate=true`. The two observations can arrive in either order. This event stays at 75 points and can never upload. Retries do not restart the clock.

If that visit later qualifies under the 90-point rule, the alert includes `shadow_confirmed=true`. Count it once under `qualified`. The confirmation flag measures overlap with the earlier reviews. A client that never uses the token or never submits the matching record cannot qualify. Neither flag identifies a particular framework.

Local events can include an `outcome` such as `session_unavailable`, `evidence_incomplete`, `evidence_mismatch`, `evidence_expired`, `replay` or `suppressed`. These codes describe a decision without recording submitted values. The crawler and `AOF_EXCLUDE_CIDRS` exclusions apply to candidates and alerts even when uploads are disabled.

## Attribution stays local

The `behavior` field summarizes first observations of the script, links, manifest, token use and denied action. It records coarse time gaps and a broad client family. A plus sign indicates a client change. The `unverified_product` field is a claim from the client. Neither field affects detection, and neither goes to AOF Tracker. Public reports keep the generic `AOF` label.

To compare local alerts against **independently labeled** lab data, save the JSON events as one object per line and run the optional offline helper. Use non-framework test traffic that exercises the entire decoy as a control.

```sh
python3 scripts/attribute.py ARTEX=lab.jsonl CONTROL=control.jsonl < events.jsonl
```

The helper leaves the candidate unknown unless a fingerprint matches at least three separate labeled sessions, a qualifying control set is present and no other label or control shares that fingerprint. Never use the result alone to attribute an incident. No trained framework profiles ship with the collector.

## Development

Run `npm ci && make check`. The checks cover Go tests, the Wasm build, local state and alarm setup, linked resources, report filtering and a Wrangler dry run. Miniflare intercepts outgoing report requests. No account credentials are needed. The generated Wasm and runtime glue stay outside Git. The [Go license](GO-LICENSE) covers the Go runtime and [ipaddr.js](IPADDR-LICENSE) checks address ranges. See [security reporting](SECURITY.md).
