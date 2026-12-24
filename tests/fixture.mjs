import {spawn} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:net";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

export const flow = (...agents) => ({version:1, steps: agents.map((agent, i) => ({agent, enabled:true, id:"s"+i})), maxRounds:3, maxDurationMinutes:30});
export const newChat = () => "chat-" + randomUUID();
export async function wait(check) {
  for (let i=0;i<200;i++) { if (await check()) return; await delay(35); }
  assert.fail("condition timed out");
}

export async function fixture(t, setup = ()=>{}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(),"triad 测试 ")));
  const data = join(home,".triad-studio");
  const cwd = join(home,"project");
  mkdirSync(cwd);
  mkdirSync(data);
  mkdirSync(join(home,"empty-runtime"));
  const session = randomUUID();
  const stub = join(home,"stub.mjs");
  writeFileSync(stub, String.raw`import fs from "node:fs";
import { createInterface } from "node:readline";
const argv = process.argv.slice(2);
const agent = argv[0] === "exec" ? "codex" : argv[0] === "acp" ? "claude" : "gemini";
const home=process.env.HOME;
const emit = msg => console.log(JSON.stringify(msg));
const capture = prompt => {
  fs.appendFileSync(home+"/calls", JSON.stringify({agent,argv,prompt,cwd:process.cwd(),legacy:!!process.env.CLIDEX_API_KEY})+"\n");
  const text = prompt.split("# 用户原始需求\n").at(-1).split("\n")[0];
  const first = prompt.includes("当前第 1 轮");
  if (text.includes("hang")) setInterval(()=>{},1000);
  if (text.includes("fail") && agent==="claude") { console.error("advisor unavailable");process.exit(1); }
  if (prompt.includes("仅判断用户")) return prompt.includes("让 Codex 修复") ? "next codex" : "skip claude";
  if (text.startsWith("question")) return "direct answer\nTRIAD_DIRECT: yes";
  if (text==="unknown") return "unverified";
  if (text==="route" && agent==="gemini") return "reroute\nTRIAD_NEXT: codex,codex";
  if (text==="invalid" && agent==="gemini") return "bad route\nTRIAD_NEXT: claude";
  const answer = agent==="gemini" ? "GEM_OK" : agent==="claude" ? "KEEP_NAV" : "NAV_OK";
  if (text.startsWith("@")) return answer;
  return answer + (prompt.includes("这是本轮最后一步") ? "\nTRIAD_ACCEPTED: " + (text==="never" || first && text==="two" ? "no" : "yes") : "");
};
const delayed = async prompt => {
  const output=capture(prompt);
  const text=prompt.split("# 用户原始需求\n").at(-1).split("\n")[0];
  if (text.includes("hang")) await new Promise(()=>{});
  if (text.startsWith("slow")) await new Promise(done=>setTimeout(done,400));
  return output;
};
if (agent==="gemini") {
  const prompt=JSON.parse(fs.readFileSync(0,"utf8")).message.content[0].text;
  const response=await delayed(prompt);
  emit({event:"step_update",step_update:{step_index:1, state:"DONE",tool_info:{name:"write_file", parameters:{Path:"notes.md"}, output:"ok"}}});
  emit({event:"result",result:{status:"SUCCESS",response}});
} else if(agent==="codex"){
  const prompt=fs.readFileSync(0,"utf8");
  const text=await delayed(prompt);
  emit({type:"thread.started",thread_id:process.env.TEST_SESSION});
  emit({type:"item.completed", item:{type:"command_execution",id:"test",command:"node test.mjs",aggregated_output:"passed",exit_code:0}});
  emit({type:"item.completed", item:{type:"agent_message",phase:"final_answer",text}});
  emit({type:"turn.completed"});
} else {
  let prompt;
  const configured = [];
  createInterface({input:process.stdin}).on("line",async line=>{
    const msg=JSON.parse(line);
    const respond=result=>emit({id:msg.id,jsonrpc:"2.0",result});
    if(msg.method==="initialize") respond({protocolVersion:1});
    if(msg.method==="session/new") respond({sessionId:"test",configOptions:[
      {id:"mode"},{id:"model",options:[{value:"opus",name:"Opus 5.6"},{value:"claude-opus-5-5",name:"Opus 5.5"}]},{id:"effort"}
    ]});
    if(msg.method==="session/set_config_option"){
      configured.push(msg.params.configId);
      if(msg.params.configId==="model" && msg.params.value!=="opus") process.exit(3);
      respond({configOptions:[{id:"model",currentValue:configured.includes("model")?"opus":"default"}]});
    }
    if(msg.method==="session/prompt"){
      if(configured.join()!=="mode,model,effort")process.exit(4);
      prompt=msg.params.prompt[0].text;
      emit({jsonrpc:"2.0",method:"session/request_permission",id:77,params:{options:[{kind:"reject_once",optionId:"no"},{kind:"allow_once",optionId:"yes"}]}});
    }
    if(msg.id===77){
      if(msg.result?.outcome?.optionId!=="yes") process.exit(5);
      const text=await delayed(prompt);
      emit({method:"session/update",params:{update:{sessionUpdate:"agent_message_chunk",content:{type:"text",text}}}});
      emit({id:5+1,result:{stopReason:"end_turn"}});
    }
  });
}
`);
  const serverArgs = [];
  setup({home,cwd,data,session,serverArgs});
  const net=createServer().listen(0,"127.0.0.1");
  await once(net,"listening");
  const port=net.address().port;
  await new Promise(done=>net.close(done));
  const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,USERPROFILE:home,PORT:String(port),
    AGY_BIN:stub,CODEX_BIN:stub,CLIDEX_BIN:stub,TEST_SESSION:session,CLIDEX_API_KEY:"placeholder",
    TRIAD_RUNTIME_DIR:join(home,"empty-runtime")};
  const child=spawn(process.execPath,[...serverArgs,"dist-server/index.js"],{env,windowsHide:true,stdio:["ignore","pipe","inherit"]});
  t.after(async()=>{
    if(child.exitCode===null){child.kill();await once(child,"exit");}
    rmSync(home,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  });
  await once(child.stdout,"data",{signal:AbortSignal.timeout(5000)});
  const api=(url,body,method=body?"POST":"GET")=>fetch("http://127.0.0.1:"+port+url,{method,headers:{"Content-Type":"application/json"},body:body&&JSON.stringify(body)});
  const request=async(url,body,method)=>{const r=await api("/api/"+url,body,method);return [r.status,await r.json()]};
  const calls=()=>existsSync(join(home,"calls"))?readFileSync(join(home,"calls"),"utf8").trim().split("\n").map(JSON.parse):[];
  const start=(text,workflow,extra)=>request("intervene",{taskId:newChat(),taskType:"event",newChat:true,cwd,text,workflow,...extra});
  const run=async id=>(await request("runs/"+id))[1];
  return {home,data,cwd,port,session,api,request,calls,start,run};
}
