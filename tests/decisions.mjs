// Inspect the local Durable Object's actual event stream separately from
// client-visible replies. Never forward synthetic event logs to CI output.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";

const logs=execFileSync(process.execPath,["tests/integration.mjs"],{encoding:"utf8"});
const events=logs.split(/\r?\n/).filter(line=>line.startsWith("{") && line.includes('"score":')).map(line=>JSON.parse(line));
const candidates=events.filter(e=>e.shadow_candidate);
const alerts=events.filter(e=>e.qualified);
assert.equal(candidates.length,3);
assert(candidates.every(e=>e.local_only && e.level==="review" && e.score===75 && !e.qualified));
assert.equal(alerts.length,3);
assert.equal(alerts.filter(e=>e.local_only).length,2);
const confirmed=events.filter(e=>e.shadow_confirmed);
assert.equal(confirmed.length,2);
assert(confirmed.every(e=>e.qualified && e.local_only && e.status===403 && e.score===90));
assert.equal(confirmed.filter(e=>e.reasons.includes("signed_reference")).length,1);
assert.equal(new Set(confirmed.map(e=>e.source)).size,2);
assert(confirmed.every(alert=>candidates.some(e=>e.source===alert.source)));
assert(events.some(e=>e.outcome==="suppressed"));
assert.equal(events.filter(e=>e.route==="export" && e.outcome==="replay").length,8);
assert(events.every(e=>e.outcome!=="suppressed" || !(e.qualified || e.shadow_candidate)));
console.log("Verified live and shadow decisions, exclusions, privacy and intercepted reporting.");
