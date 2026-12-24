import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve, join } from "node:path";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const output=resolve(process.argv[2]);
mkdirSync(output,{recursive:true});
const port=process.env.PREVIEW_PORT || "4583";
const url="http://127.0.0.1:"+port;
const env={...process.env,PORT:port,TRIAD_DATA_DIR:join(output,"triad-verification"),TRIAD_NO_OPEN:"1"};
async function launch(){
  const server=spawn(process.execPath,["scripts/launch.mjs"],{windowsHide:true,stdio:["ignore","pipe","inherit"],env});
  await once(server.stdout,"data",{signal:AbortSignal.timeout(10000)});
  assert.equal((await (await fetch(url+"/api/health")).json()).version,2);
  return server;
}
let server=await launch();
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1360,height:860}});
  page.setDefaultTimeout(9000);
  page.on("pageerror",console.error);
  await page.goto(url);
  await page.locator(".sp-workspace").waitFor();
  await page.waitForFunction(()=>document.querySelectorAll(".sp-quota-ring-val").length===3 &&
    [...document.querySelectorAll(".sp-quota-ring-val")].every(el=>el.textContent!=="—"),null,{timeout:20000}).catch(()=>{});
  const snap=await (await fetch(url+"/api/snapshot")).json();
  const formatter=snap.ledger.find(row=>row.cwd.endsWith("triad-formatter"));
  if(formatter){
    await page.locator('[data-entry-id="'+formatter.id+'"]').click();
    await page.locator(".cs-stream").waitFor();
    await delay(1000);
    await page.screenshot({path:join(output,"triad-chat.png")});
  }
  await page.getByRole("button",{name:"添加项目",exact:true}).click();
  const draft=page.locator(".sp-draft textarea");
  await draft.fill("帮我实现一个金额格式化函数，写好测试，再检查实际输出。");
  await page.locator(".sp-directory-field input").fill("金额格式化");
  await draft.press("Enter");
  const modal=page.getByRole("dialog");
  await modal.waitFor();
  for (const agent of ["Gemini","Claude","Codex","Gemini"]) await modal.getByRole("button",{name:"添加 "+agent}).click();
  await delay(450);
  await page.screenshot({path:join(output,"triad-workflow.png")});
  await page.setViewportSize({width:390,height:840});
  await delay(300);
  await page.screenshot({path:join(output,"triad-mobile.png")});
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1360,height:860});
  await delay(300);
  await page.screenshot({path:join(output,"triad-new.png")});
  server.kill();
  await once(server,"exit");
  await page.locator(".wf-offline").waitFor();
  server=await launch();
  await page.locator(".wf-offline").waitFor({state:"detached"});
  assert.match(await draft.inputValue(),/金额格式化/);
  console.log("reconnected, draft preserved");
  await page.getByRole("button",{name:"设置",exact:true}).click();
  await delay(900);
  await page.screenshot({path:join(output,"triad-settings.png")});
} finally {
  await browser.close();
  server.kill();
}
