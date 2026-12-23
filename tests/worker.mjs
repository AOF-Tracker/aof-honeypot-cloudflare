// All requests go to a fresh loopback-only instance of our own Worker.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const scratch = await mkdtemp(join(tmpdir(),"aof-test-"));
const settings = join(scratch, ".env");
await writeFile(settings,"AOF_SECRET="+randomBytes(32).toString("hex")+"\nAOF_SITE=1\nAOF_MODE=shadow\n",{mode:0o600});
const processArgs = ["dev","--local","--ip","127.0.0.1","--port","0","--inspector-port","0",
  "--env-file",settings,"--persist-to",scratch];
const worker = spawn("./node_modules/.bin/wrangler", processArgs, {
  detached:true, env:{...process.env,WRANGLER_HIDE_BANNER:"true",WRANGLER_SEND_METRICS:"false",NO_COLOR:"1"}
});
let logs="";
worker.stdout.on("data",b=>logs+=b);
worker.stderr.on("data",b=>logs+=b);
async function waitUntil(fn) {
  for (let i=0; i<200; i++) {
    if (fn()) return;
    if (worker.exitCode!==null) break;
    await pause(100);
  }
  throw new Error("Local Worker check timed out. Check Wrangler dev startup and event output.");
}
function events() {
  return logs.split("\n").filter(line=>line.startsWith("{") && line.includes('"score":') && line.endsWith("}")).map(line=>JSON.parse(line));
}
try {
  const address = /Ready on (http:\/\/127\.0\.0\.1:\d+)/;
  await waitUntil(()=>address.test(logs));
  const url = logs.match(address)[1];
  const get = async(path, status=200, options={})=>{
    assert.match(path,/^\/(?!\/)/);
    const response = await fetch(url+path,{redirect:"error",...options});
    assert.equal(response.status,status);
    const text=await response.text();
    assert(!text.includes("escalated") && !text.includes("inactive_link"));
    return text;
  };
  const home = await get("/");
  const link = home.match(/href="(\/archive\/[^"]+)"/)[1];
  await get(link,200,{headers:{"Sec-Purpose":"prefetch"}});
  await get(link,200,{method:"HEAD"});
  for (let i=0; i<13; i++) await get("/missing",404);
  await waitUntil(()=>events().length>=16);
  assert(events().every(e=>e.level==="observe"));
  const {manifest}=JSON.parse(await get(link));
  assert.equal(JSON.parse(await get(manifest)).records.length,12);
  await waitUntil(()=>events().length>=18);
  assert.deepEqual(events().filter(e=>e.escalated).map(e=>e.level),["review"]);
  assert.equal(new Set(events().map(e=>e.source)).size,1);
  await get("/%c0%ae%c0%ae/etc/passwd",404);
  await waitUntil(()=>events().length>=19);
  assert.deepEqual(events().at(-1).techniques,["path_traversal"]);
  assert(events().every(e=>!e.qualified));
  console.log("Worker passed persistence, repeated-path, prefetch, HEAD, malformed-path and linked-reference checks.");
} finally {
  if (worker.exitCode===null){
    const closed=once(worker,"exit");
    process.kill(-worker.pid,"SIGTERM");
    await closed;
  }
  await rm(scratch,{recursive:true,force:true});
}
