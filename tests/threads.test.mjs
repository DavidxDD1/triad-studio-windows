import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { groupThreads } from "../dist-server/threads.js";

test("legacy Claude → Claude → Codex stays together without merging unrelated jobs", () => {
  const ts = new Date().toISOString();
  const entries = new Map(["root", "advisor", "worker", "independent"].map(id => [id, {
    id, timestamp: ts, summary: "same", cwd: "/same", status: "completed", channel: id === "advisor" ? "claude" : "codex",
    detailSource: { type: id === "advisor" ? "consult" : "codex-job", id }
  }]));
  const records = new Map([["root", [{ id: "q", target: "claude", ts, resultTs: ts, replyMarkdown: "answer" }]],
    ["advisor", [{ id: "r", target: "codex", ts, linkedJobId: "worker" }]]]);
  const { threads, root } = groupThreads(entries, [], records, (id, answer) => id === "advisor" && answer === "answer");
  assert.equal(root("worker"), "root");
  assert.equal(threads.size, 2);
  assert.equal(threads.get("root").turns.length, 2);
  assert.equal(groupThreads(entries, [], records, () => false).threads.size, 3);
});

import {fixture,flow,wait,newChat} from "./fixture.mjs";
test("queued edits receive the completed response, preserve original Codex session and one chat",async t=>{
  const {request,start,run,calls,session}=await fixture(t);
  const taskId=newChat();
  const [,first]=await start("slow begin",flow("codex","claude"),{taskId,respondAsync:true});
  const [,second]=await request("intervene",{taskId,taskType:"event",respondAsync:true,text:"@codex edit"});
  const stream=async()=>(await request("stream/event/"+taskId))[1];
  assert.ok((await stream()).blocks.some(b=>b.title==="排队"));
  await wait(async()=>(await run(first.runId)).agent==="claude");
  const snap=(await request("snapshot"))[1];
  assert.equal(snap.ledger.length,1);
  assert.equal(snap.activeRuns.length,1);
  assert.equal(snap.activeRuns[0].conversationId,taskId);
  await wait(async()=>(await run(second.runId)).status==="completed");
  assert.deepEqual(calls().at(-1).argv.slice(-2),[session,"-"]);
  assert.match(calls().at(-1).prompt,/KEEP_NAV/);
  const blocks=(await stream()).blocks;
  assert.deepEqual(blocks.filter(b=>b.type==="user_message").map(b=>b.text),["slow begin","@codex edit"]);
  assert.deepEqual(blocks.filter(b=>b.type==="final_markdown").map(b=>b.agent),["codex","claude","codex"]);
  assert.ok(blocks.every(b=>b.type!=="job_link" && b.type!=="brief"));
  assert.equal((await request("snapshot"))[1].ledger[0].status,"completed");
});

test("old records resume exact official threads, migrate Clidex by summary, and keep parallel ownership",async t=>{
  const {request,calls,cwd,session,data}=await fixture(t);
  function job(id,provider,status="completed",studioTurnId){
    const dir=join(data,"jobs",id);
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,"meta.json"),JSON.stringify({id,cwd,provider,summary:id,status,studioTurnId,pid:process.pid,startedAt:new Date().toISOString()}));
    writeFileSync(join(dir,"output.txt"),"ORIGINAL_ANSWER");
    if(id!=="missing") writeFileSync(join(dir,"codex.log"),"session id: "+session+"\nuser\nold question\ncodex\nORIGINAL_ANSWER\n");
  }
  job("old","official"); job("other","clidex");
  const send=(taskId,workerId)=>request("intervene",{taskId,taskType:"codex-job",text:"@codex continue",workflow:flow("codex"),workerId});
  assert.equal((await send("old","other"))[0],400);
  const [code,r]=await send("old","old");
  assert.equal(code,200,JSON.stringify(r));
  assert.deepEqual(calls()[0].argv.slice(-2),[session,"-"]);
  assert.equal((await send("other"))[0],200);
  assert.ok(!calls()[1].argv.includes("resume"));
  assert.match(calls()[1].prompt,/ORIGINAL_ANSWER/);
  assert.ok((await request("stream/codex-job/other"))[1].blocks.some(b=>b.markdown?.includes("旧 Clidex")));
  job("one","official","running",r.interventionId);
  job("missing","official","running",r.interventionId);
  const active=(await request("snapshot"))[1];
  assert.equal(active.ledger.length,2);
  assert.equal(active.projects[0].counts.running,1);
  assert.equal(active.activeRuns.length,2);
  assert.ok(active.activeRuns.every(a=>a.conversationId==="old"));
  job("one","official","completed",r.interventionId);
  job("missing","official","completed",r.interventionId);
  const [failed,error]=await send("old","missing");
  assert.equal(failed,500);
  assert.match(error.error,/原 Codex 会话/);
  assert.equal(calls().length,2);
});
