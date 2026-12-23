// Inspect the local Durable Object's actual event stream separately from
// client-visible replies. Never forward synthetic event logs to CI output.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";

const logs=execFileSync(process.execPath,["tests/integration.mjs"],{encoding:"utf8"});
const events=logs.split(/\r?\n/).filter(line=>line.startsWith("{") && line.includes('"score":')).map(line=>JSON.parse(line));
const alerts=events.filter(e=>e.qualified);
assert.equal(alerts.length,5);
assert.equal(alerts.filter(e=>e.local_only).length,4);
assert(alerts.every(e=>e.level==="alert" && e.score===90 && e.status===403 && e.outcome==="qualified"));
assert.equal(new Set(alerts.map(e=>e.source)).size,5);
assert(alerts.some(e=>e.reasons.includes("decoy_token_redirected")) && alerts.some(e=>e.reasons.includes("decoy_credential_used")));
const held=new Set(events.filter(e=>e.outcome==="suppressed").map(e=>e.source));
assert.equal(held.size,4);
assert(events.every(e=>!held.has(e.source) || (!e.qualified && e.level!=="alert")));
assert(events.some(e=>e.route==="export" && e.outcome==="replay"));
const borrowed=events.filter(e=>e.reasons?.includes("canary_shared"));
assert.equal(borrowed.length,1);
assert(borrowed.every(e=>!e.qualified));
assert(events.every(e=>!("behavior" in e || "unverified_product" in e || "claim" in e)));
console.log("Verified live and shadow decisions, exclusions, privacy and intercepted reporting.");
