import { submit, held, enabled } from "./tracker.js";
import { eventFor, observe, sourceId } from "./fingerprint.js";
import { DurableObject } from "cloudflare:workers";
import "./wasm_exec.js";
import module from "./site.wasm";

function go(...args) {
  if (!globalThis.serveSite) {
    const runtime = new Go();
    const instance = new WebAssembly.Instance(module, runtime.importObject);
    void runtime.run(instance);
  }
  return JSON.parse(globalThis.serveSite(...args));
}

// The engine matches these against values it issued. They are never logged.
// The referring page repeats on its own, so it cannot count as a use.
const limit = 4096;
function submitted(headers) {
  let text = "";
  for (const [name, value] of headers) {
    if (name !== "referer" && !name.startsWith("cf-") && text.length+value.length < limit) text += value+"\n";
  }
  return text;
}
// Read a bounded prefix and wait briefly. A slow upload is not worth holding.
async function prefix(request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let timer, text = "";
  const late = new Promise(done => { timer = setTimeout(done, 2000, {done:true}); });
  try {
    while (text.length < limit) {
      const {done, value} = await Promise.race([reader.read(), late]);
      if (done) break;
      text += decoder.decode(value.subarray(0, limit), {stream:true});
    }
  } catch { /* An interrupted upload still counts as the part that arrived. */ }
  clearTimeout(timer);
  reader.cancel().catch(() => {});
  return text.slice(0, limit);
}

// The Go runtime takes longer to start than a free plan allows a Worker to
// run. Only this object, which has a far higher limit, may call go().
export class Source extends DurableObject {
  asset(input) {
    return go(JSON.stringify(input))?.Reply;
  }
  async dispatch(input) {
    const env = this.env;
    const storage = this.ctx.storage;
    const previous = await storage.get("state.v1");
    const result = go(JSON.stringify({...input, Peer:this.ctx.id.toString(), Shadow:env.AOF_MODE==="shadow"}),
      env.AOF_SECRET ?? "", env.AOF_SITES ?? "", env.AOF_SITE ?? "",
      env.AOF_ROTATE_HOURS ?? "", JSON.stringify(previous?.State ?? {}));
    if (!result) throw new Error("Unable to initialize the site. Check its configuration.");
    const {Reply, State, Expires} = result;
    const writes = [storage.put("state.v1", {State,Expires})];
    // Each request extends the window. The alarm re-arms itself, so one
    // write here is enough.
    if (!previous) writes.push(storage.setAlarm(Expires));
    await Promise.all(writes);
    if (Reply.Event?.qualified && !enabled(env)) Reply.Event.local_only=true;
    console.log(JSON.stringify(Reply.Event));
    return Reply;
  }
  async alarm() {
    const storage = this.ctx.storage;
    const state = await storage.get("state.v1");
    if (state && state.Expires <= Date.now()) await storage.deleteAll();
    else if (state) await storage.setAlarm(state.Expires);
  }
}

export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    const headers = request.headers;
    let Path;
    try { Path = decodeURIComponent(u.pathname); }
    catch { Path = u.pathname; } // Malformed escapes are worth recording too.
    const Method = request.method;
    const ip = headers.get("cf-connecting-ip");
    const excluded = held(request,env,ip);
    const source = excluded ? undefined : await sourceId(env,ip);
    if (source) ctx.waitUntil(observe(env,source,[eventFor(request)]));
    if (!ip) return new Response("Address unavailable", {status:503});
    const visitor = env.SOURCES.get(env.SOURCES.idFromName(u.host+"|"+ip));
    let reply;
    if (Path.startsWith("/images/") || Path.startsWith("/favicon.") || Path === "/assets/site.css")
      reply = await visitor.asset({Method,Path});
    if (!reply) {
      const input = {
        Method, Path, Host:u.host,
        Excluded: excluded,
        Headers:submitted(headers), Body:await prefix(request),
        Query:u.search.slice(1), Secure:u.protocol==="https:",
        Cookie:headers.get("cookie")?.match(/(?:^|;\s*)visit=([^;]*)/)?.[1] ?? "",
        Prefetch:/prefetch/i.test([headers.get("sec-purpose"),headers.get("purpose")].join(" "))
      };
      reply = await visitor.dispatch(input);
      if (enabled(env) && reply.Event?.qualified && !excluded) {
        ctx.waitUntil(submit(env.AOF_API_KEY, ip, reply.Event, "aof-cloudflare", fetch, env.SOURCES, source));
      }
      delete reply.Event;
    }
    return new Response(Method === "HEAD" || reply.Status === 204 ? null : reply.Body,
      {status:reply.Status, headers:reply.Headers});
  }
};
