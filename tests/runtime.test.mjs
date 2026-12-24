import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync, writeFileSync, mkdirSync} from "node:fs";
import {join} from "node:path";
import {fixture, flow, newChat, wait} from "./fixture.mjs";
import {validateWorkflow} from "../dist-server/workflow.js";
import {parseDecision} from "../dist-server/workflowRunner.js";

test("first message requires an enabled workflow and does not overwrite damaged settings",async t=>{
  const {start,home,cwd,calls,request,port} = await fixture(t);
  assert.equal((await fetch("http://127.0.0.1:"+port+"/api/config",{headers:{Origin:"http://127.0.0.1:9999"}})).status,403);
  assert.equal((await start("hello"))[0],409);
  assert.equal((await start("hello",flow()))[0],400);
  assert.equal((await start("@claude hello",flow("codex")))[0],400);
  assert.equal((await start("@claude hello",flow("codex"),{cwd:"",projectName:"Invalid"}))[0],400);
  assert.equal(existsSync(join(home,"Documents","Triad Studio","Invalid")),false);
  assert.equal(existsSync(join(cwd,".triad")),false);
  for (const value of [{maxRounds:9},{maxDurationMinutes:4},{version:2},{steps:[{agent:"x"}]},
    {steps:[{id:"x",agent:"gemini"},{id:"x",agent:"claude"}]}, {steps:[{agent:"codex",enabled:false}]}]) {
    assert.equal(validateWorkflow({...flow("codex"),...value}).ok,false);
  }
  mkdirSync(join(cwd,".triad"));
  writeFileSync(join(cwd,".triad/workflow.json"),"oops");
  assert.equal((await request("projects/workflow",{cwd,workflow:flow("codex")},"PUT"))[0],400);
  assert.equal(readFileSync(join(cwd,".triad/workflow.json"),"utf8"),"oops");
  assert.equal(calls().length,0);
  assert.equal((await request("projects/provider",{cwd,provider:"clidex"},"PUT"))[0],404);
  assert.equal((await request("claude/terminal",{cwd}))[0],404);
});

test("three providers exchange notes and the final step verifies, agy Orchestrator has no effort suffix",async t=>{
  const {request,start,run,calls,cwd}=await fixture(t);
  await request("config",{gemini:{model:"gemini-pro-orchestrator-neon",effort:"high"},codex:{defaultProvider:"clidex"}},"PUT");
  const [code, result] = await start("Build my menu", flow("gemini","claude","codex","gemini"));
  assert.equal(code,200,JSON.stringify(result));
  assert.equal(result.reply,"GEM_OK");
  const r=await run(result.runId);
  assert.equal(r.status,"completed");
  assert.equal(r.events.at(-1).verdict,"yes");
  assert.deepEqual(calls().map(c=>c.agent),["gemini","claude","codex","gemini"]);
  assert.ok(calls()[0].argv.includes("gemini-pro-orchestrator-neon"));
  assert.ok(calls().every(c=>c.cwd===cwd));
  const codex=calls()[2];
  assert.equal(codex.legacy,false);
  assert.ok(codex.argv.includes("--ignore-user-config") && codex.argv.includes("--dangerously-bypass-approvals-and-sandbox") && codex.argv.includes('model_provider="openai"'));
  assert.match(codex.prompt,/KEEP_NAV/);
  assert.match(codex.prompt,/Build my menu/);
  assert.match(calls()[3].prompt,/NAV_OK/);
  assert.equal((await request("config"))[1].codex.defaultProvider,undefined);
  const stream=(await request("stream/event/"+r.taskId))[1];
  assert.deepEqual(stream.blocks.filter(b=>b.type==="final_markdown").map(b=>b.agent),["gemini","claude","codex","gemini"]);
  assert.equal(stream.blocks.filter(b=>b.type==="command").length,3);
  assert.ok(stream.blocks.every(b=>!b.live));
  assert.equal((await request("snapshot"))[1].ledger.length,1);
});

test("disabled Gemini is never routed, including validation, controls and long titles", async t=>{
  const {start,run,calls,request}=await fixture(t);
  const workflow=flow("gemini","claude","codex");
  workflow.steps[0].enabled=false;
  const [,answer]=await start("two",workflow);
  assert.equal(answer.ok,true,JSON.stringify(answer));
  const r=await run(answer.runId);
  assert.deepEqual(r.events.map(e=>e.round),[1,1,2,2]);
  assert.match(calls()[2].prompt,/NAV_OK/);
  assert.equal(calls()[3].argv[1],"resume");
  assert.equal((await start("@gemini hi"))[0],400);
  assert.equal((await start("@Claude hi"))[0],200);
  assert.equal((await start("question "+"title ".repeat(30)))[0],200);
  const ledger = (await request("snapshot"))[1].ledger;
  assert.ok(ledger.every(row=>row.from!=="gemini" && !row.participants.includes("gemini")));
  assert.deepEqual(calls().map(c=>c.agent),["claude","codex","claude","codex","claude","claude"]);
});

test("no false completion on missing verdict, exhausted rounds, upstream failure or invalid route",async t=>{
  const {start,run,calls}=await fixture(t);
  const [code,invalid]=await start("invalid", {...flow("gemini","codex"),maxRounds:2});
  assert.equal(code,500);
  assert.equal(calls().length,1);
  assert.equal((await run(invalid.runId)).status,"failed");
  const [,r]=await start("never");
  assert.equal((await run(r.runId)).events.length,4);
  assert.match(r.error,/2 轮/);
  const [,u]=await start("unknown");
  assert.match(u.error,/明确/);
  assert.equal(parseDecision("TRIAD_ACCEPTED: yes\nthen no").verdict,undefined);
  const [,route]=await start("route");
  assert.deepEqual((await run(route.runId)).events.map(e=>e.agent),["gemini","codex","codex"]);
  const [,fail]=await start("fail",flow("claude","codex"),{cwd:(await fixture(t)).cwd});
  assert.match(fail.error,/advisor unavailable/);
  assert.equal(calls().at(-1).agent,"claude");
});

test("same project serializes chats, freezes configuration and stops a running subprocess",async t=>{
  const {start,request,run,calls,cwd}=await fixture(t);
  const [,first]=await start("hang",flow("codex"),{respondAsync:true});
  await wait(()=>calls().length===1);
  const [,second]=await start("second",undefined,{respondAsync:true});
  assert.equal((await run(second.runId)).status,"queued");
  await request("projects/workflow",{cwd,workflow:flow("claude")},"PUT");
  assert.equal(calls().length,1);
  const post=action=>request("runs/"+first.runId+"/control",{action});
  await post("pause");
  await wait(async()=>(await run(first.runId)).events[0].status==="cancelled");
  assert.equal((await run(first.runId)).status,"paused");
  assert.equal((await request("health"))[1].busy,true);
  await post("resume");
  await wait(()=>calls().length===2);
  await post("stop");
  await wait(async()=>(await run(second.runId)).status==="completed");
  assert.equal((await run(first.runId)).status,"cancelled");
  assert.equal(calls().at(-1).agent,"codex");
  const [,third]=await start("@claude hello");
  assert.equal((await run(third.runId)).events.length,1);
  assert.equal(calls().at(-1).agent,"claude");
});

test("natural control at a step boundary skips the requested model",async t=>{
  const {start,request,run,calls}=await fixture(t);
  const taskId=newChat();
  const [,first]=await start("slow",flow("gemini","claude","codex"),{taskId,respondAsync:true});
  await wait(()=>calls().length>0);
  await request("intervene",{taskId,taskType:"event",text:"请跳过 Claude"});
  await wait(async()=>(await run(first.runId)).status==="completed");
  assert.deepEqual(calls().map(c=>c.agent),["gemini","gemini","codex"]);
  assert.equal((await request("stream/event/"+taskId))[1].blocks.filter(b=>b.type==="user_message").length,2);
});

test("skipping the final step switches verifier, or stops if no eligible verifier remains",async t=>{
  for(const alternative of [true,false]){
    const {start,request,run,calls}=await fixture(t);
    const taskId=newChat();
    const workflow=alternative ? flow("gemini","claude") : flow("claude");
    const [,first]=await start("slow",workflow,{taskId,respondAsync:true});
    await wait(()=>calls().length>0);
    await request("intervene",{taskId,taskType:"event",text:"跳过 Claude"});
    await wait(async()=>["completed","failed"].includes((await run(first.runId)).status));
    const final=await run(first.runId);
    if (alternative) {
      assert.deepEqual(calls().map(c=>c.agent),["gemini","gemini","gemini"]);
      assert.equal(final.events.at(-1).verdict,"yes");
    } else {
      assert.match(final.error,/没有其他启用的模型/);
      assert.equal(calls().length,1);
    }
  }
});

test("deadline aborts a hung CLI and releases the project queue",async t=>{
  const {start,run,calls}=await fixture(t,({home,serverArgs})=>{
    const clock=join(home,"clock.cjs");
    writeFileSync(clock,'const real = setTimeout; global.setTimeout=(fn,ms,...args)=>real(fn,ms===300000 ? 1200 : ms,...args);');
    serverArgs.push("--require",clock);
  });
  const [,first]=await start("hang",{...flow("codex"),maxDurationMinutes:5},{respondAsync:true});
  await wait(()=>calls().length===1);
  const [,next]=await start("second",undefined,{respondAsync:true});
  await wait(async()=>(await run(next.runId)).status==="completed");
  const failed=await run(first.runId);
  assert.equal(failed.status,"failed");
  assert.equal(failed.events[0].status,"cancelled");
  assert.match(failed.error,/超过 5 分钟/);
  assert.equal(calls().length,2);
});

test("a natural-language repair request advances Codex without dropping the verifier",async t=>{
  const {start,request,run,calls}=await fixture(t);
  const taskId=newChat();
  const [,first]=await start("slow",flow("gemini","claude","codex","gemini"),{taskId,respondAsync:true});
  await wait(()=>calls().length>0);
  await request("intervene",{taskId,taskType:"event",text:"让 Codex 修复"});
  await wait(async()=>(await run(first.runId)).status==="completed");
  assert.deepEqual(calls().map(c=>c.agent),["gemini","gemini","codex","claude","gemini"]);
  assert.match(calls()[2].prompt,/让 Codex 修复/);
  assert.equal((await run(first.runId)).events.at(-1).verdict,"yes");
});
