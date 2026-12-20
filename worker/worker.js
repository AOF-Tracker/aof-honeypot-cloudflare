import { submit, held, enabled } from "./tracker.js";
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

export class Source extends DurableObject {
  async dispatch(input, agent) {
    const env = this.env;
    const storage = this.ctx.storage;
    const previous = await storage.get("state.v1");
    const result = go(JSON.stringify({...input, Peer:this.ctx.id.toString(), Shadow:env.AOF_MODE==="shadow"}),
      env.AOF_SECRET ?? "", env.AOF_SITES ?? "", env.AOF_SITE ?? "",
      env.AOF_ROTATE_HOURS ?? "", JSON.stringify(previous?.State ?? {}), agent);
    if (!result) throw new Error("Unable to initialize the site. Check its configuration.");
    const {Reply, State, Expires} = result;
    const writes = [storage.put("state.v1", {State,Expires})];
    if (previous?.Expires !== Expires) writes.push(storage.setAlarm(Expires));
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
    catch { return new Response("Invalid path", {status:400}); }
    const Method = request.method;
    let reply;
    if (Path.startsWith("/images/") || Path.startsWith("/favicon.") || Path === "/assets/site.css")
      reply = go(JSON.stringify({Method,Path}))?.Reply;
    if (!reply) {
      const ip = headers.get("cf-connecting-ip");
      if (!ip) return new Response("Address unavailable", {status:503});
      const source = env.SOURCES.get(env.SOURCES.idFromName(u.host+"|"+ip));
      const input = {
        Method, Path, Host:u.host,
        Excluded: held(request,env,ip),
        Canary: headers.get("x-catalog-token") ?? "", Record: headers.get("x-record-id") ?? "", Query:u.search.slice(1), Secure:u.protocol==="https:",
        Cookie:headers.get("cookie")?.match(/(?:^|;\s*)visit=([^;]*)/)?.[1] ?? "",
        Prefetch:/prefetch/i.test([headers.get("sec-purpose"),headers.get("purpose")].join(" "))
      };
      reply = await source.dispatch(input, headers.get("user-agent") ?? "");
      if (enabled(env) && reply.Event?.qualified && !input.Excluded) {
        ctx.waitUntil(submit(env.AOF_API_KEY, ip, reply.Event, "aof-cloudflare", fetch, env.SOURCES));
      }
      delete reply.Event;
    }
    return new Response(Method === "HEAD" || reply.Status === 204 ? null : reply.Body,
      {status:reply.Status, headers:reply.Headers});
  }
};
