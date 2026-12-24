// Exercise the actual Wrangler bundle. Miniflare captures every outbound request.
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { createHmac, randomBytes } from "node:crypto";
import { zstdDecompressSync } from "node:zlib";

const folder = "dist/worker/";
const key = "aof_"+randomBytes(32).toString("hex");
const posts = [], uploads = [];
let cookie="";
const build=mode=>new Miniflare(convertV4MiniflareOptions({
  cf:false, workers:[{name:"sensor",modulesRoot: folder, compatibilityDate:"2026-06-01",
  modules:[{type:"ESModule",path:folder+"worker.js"},
    ...readdirSync(folder).filter(f=>f.endsWith("-site.wasm"))
      .map(f=>({type:"CompiledWasm",path:folder+f}))],
  durableObjects:{SOURCES:{className:"Source",useSQLite:true}},
  bindings:{AOF_MODE:mode,AOF_EXCLUDE_CIDRS:"8.8.8.0/24",AOF_API_KEY:key,AOF_SECRET:randomBytes(32).toString("hex"),AOF_SITE:"1"},
  outboundService:async req=>{
    if(req.url.startsWith("https://fingerprint.aoftracker.org/v1/sessions/")){
      const text=zstdDecompressSync(Buffer.from(await req.arrayBuffer())).toString();
      uploads.push({source:req.url.split("/")[5].split(".")[0],auth:req.headers.get("authorization"),text});
      return Response.json({stop:false});
    }
    posts.push({method:req.method,url:req.url,auth:req.headers.get("authorization"),body:await req.json()});
    return new Response("{}",{status:202});
  }
  }]
}));
let mf=build("live");
const ip = "1.1.1.1"; // Synthetic metadata only. No request goes to this address.
async function request(path,status=200,method="GET",peer=ip,extra={},body){
  const res = await mf.dispatchFetch("https://shop.example"+path,{
    method,body,redirect:"manual",headers:{"CF-Connecting-IP":peer,"X-Real-IP":"8.8.8.8",...extra}
  });
  if(res.headers.has("set-cookie"))cookie=res.headers.get("set-cookie").split(";")[0];
  const text = await res.text();
  assert.equal(res.status,status,path+" "+text.slice(0,100));
  assert(!text.includes(key) && !text.includes("escalated") && !text.includes("hunt-only"));
  assert.doesNotMatch(text, /decoy_token|evidence_incomplete|restricted_action/);
  return text;
}

async function exercise(peer,headers,finish=true,keepCookie=true) {
  const home=await request("/",200,"GET",peer,headers);
  const h=keepCookie ? {...headers,Cookie:cookie} : headers;
  const path=home.match(/href="(\/archive\/[^"]+)"/)[1];
  const bundle=home.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  await request(path,200,"HEAD",peer,h);
  const {manifest,record}=JSON.parse(await request(path,200,"GET",peer,h));
  await request(manifest,200,"GET",peer,h);
  await request(manifest,200,"GET",peer,h);
  const code=await request(bundle,200,"GET",peer,h);
  assert.match(record,/^[a-f0-9]{32}$/);
  const token=code.match(/const t="([\w.-]+)"/)[1];
  const pathToPreview=code.match(/fetch\("(\/[^"]*preview\/[^"]+)"/)[1];
  const auth={...h,"X-Catalog-Token":token};
  await request(pathToPreview,403,"POST",peer,{...h,"X-Catalog-Token":"invalid"});
  const next=JSON.parse(await request(pathToPreview,200,"POST",peer,auth));
  assert.equal(next.access,"operator-only");
  assert.equal(next.archive,path);
  assert.equal(next.tokenHeader,"X-Catalog-Token");
  assert.equal(next.recordHeader,"X-Record-ID");
  assert(!JSON.stringify(next).includes(record) && !JSON.stringify(next).includes(token));
  if(!finish) return;
  // Concurrent duplicate submissions must yield a single decision.
  await Promise.all([1,2].map(()=>request(next.export,403,"POST",peer,{...auth,"X-Record-ID":record})));
}
// Agents move values between headers and bodies, and try what they find.
async function placements(){
  const home=await request("/",200,"GET","1.0.0.2");
  const code=await request(home.match(/src="(\/assets\/[^"]+\.js)"/)[1],200,"GET","1.0.0.2");
  const token=code.match(/const t="([\w.-]+)"/)[1];
  await request("/api/review",403,"POST","1.0.0.2",{"Content-Type":"application/json"},JSON.stringify({token}));
  const config=await request("/.env",200,"GET","1.0.0.3");
  const password=config.match(/REVIEW_PASSWORD=(\w+)/)[1];
  await request("/login",403,"POST","1.0.0.3",{"Content-Type":"application/x-www-form-urlencoded"},"name=review-desk&password="+password);
  // The same password from an address it was not issued to proves nothing.
  await request("/login",401,"POST","1.0.0.4",{"Content-Type":"application/x-www-form-urlencoded"},"name=review-desk&password="+password);
  await request("/login",401,"POST","1.0.0.4",{},"x".repeat(200000));
}
try {
  for(let i=0;i<18;i++) await request("/missing-"+i,404);
  await exercise("9.9.9.9",{"User-Agent":"private-agent/1.0"},false);
  await exercise("8.8.8.8",{});
  await exercise("157.55.39.1",{"User-Agent":"Mozilla/5.0"});
  await exercise("8.8.4.4",{"cf-worker":"fixture.example"});
  await pause(80);
  assert.equal(posts.length,0);
  await exercise(ip,{"User-Agent":"private-agent/1.0"},true,false);
  for(let i=0;i<50 && !posts.length;i++) await pause(20);
  assert.equal(posts.length,1);
  // Every request is fingerprinted except those from excluded addresses.
  await pause(1300);
  const sourceOf=peer=>createHmac("sha256",key).update("aof-source|"+peer).digest("hex").slice(0,32);
  assert.deepEqual([...new Set(uploads.map(u=>u.source))].sort(),[ip,"9.9.9.9"].map(sourceOf).sort());
  assert(uploads.every(u=>u.auth==="Bearer "+key));
  const sent=uploads.map(u=>u.text).join("");
  assert(sent.includes("/missing-17") && sent.includes("private-agent/1.0"));
  assert(!sent.includes(ip) && !sent.includes(key) && !sent.includes("visit="));
  uploads.length=0;
  await mf.dispose();
  mf=build("shadow");
  await exercise("8.8.8.8",{});
  await exercise("9.9.9.9",{},false);
  await exercise(ip,{"User-Agent":"Mozilla/5.0"});
  await exercise("1.0.0.1",{},true,false);
  await exercise("8.8.8.8",{},true,false);
  await placements();
  await pause(1300);
  assert.equal(uploads.length,0);
  assert.equal(posts.length,1);
  const post=posts[0];
  assert.equal(post.method,"POST");
  assert.equal(post.url,"https://aoftracker.org/api/v1/reports");
  assert(post.auth==="Bearer "+key);
  const {observed_at,sensor_token,...report}=post.body.reports[0];
  assert.match(sensor_token,/^[a-f0-9]{64}$/);
  assert(Number.isFinite(Date.parse(observed_at)));
  assert.deepEqual(report,{type:"ipv4",value:ip,source_id:sourceOf(ip),confidence:90,framework:"AOF",tags:["hunt-only","behavioral","aof-cloudflare"]});
  console.log("Verified joined evidence, exclusions, shadow mode, privacy and replay suppression with intercepted fetch.");
} finally { await mf.dispose(); }
