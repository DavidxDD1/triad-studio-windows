import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fixture,wait} from "./fixture.mjs";

test("Claude settings default to Opus 5.6 and preserve the selected version and effort", async t=>{
  const {port, request} = await fixture(t);
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({reducedMotion:"reduce"});
  page.setDefaultTimeout(5000);
  await page.goto("http://127.0.0.1:"+port+"/");
  const picker = page.getByRole("combobox",{name:"Claude 模型"});
  const open = async () => {
    await page.locator(".sp-settings-trigger").click();
    await picker.waitFor();
  };
  const select = async (field, name) => {
    await field.click();
    await page.getByRole("option",{name,exact:true}).click();
  };
  const save = async () => {
    await page.getByRole("button",{name:"保存设置"}).click();
    await picker.waitFor({state:"detached"});
    return (await request("config"))[1].claude;
  };
  await open();
  assert.equal(await picker.innerText(),"Claude Opus 5.6");
  await select(picker,"Claude Opus 5.5");
  assert.equal((await save()).model,"claude-opus-5-5");
  await open();
  await select(picker,"Claude Opus 5.6");
  await select(page.getByRole("combobox",{name:"Claude 思考程度"}),"高");
  const saved = await save();
  assert.equal(saved.defaultModel,"claude-opus-5-6-high");
  assert.equal(saved.heavyModel,"claude-opus-5-6-high");
  assert.equal(saved.fallbackModel,"claude-sonnet-5-5-medium");
  await page.reload();
  await open();
  assert.equal(await picker.innerText(),"Claude Opus 5.6");
});

// Exercise the built UI against the real API, filesystem and WebSocket.
// Only the provider processes are substituted.
test("Windows workbench creates a project, runs two rounds and continues via Claude", async t=>{
  const {home,port,calls,request}=await fixture(t);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+port+"/");
  const button=name=>page.getByRole("button",{name,exact:true});
  const draft=page.locator(".sp-draft textarea");
  await button("添加项目").first().click();
  await page.locator(".sp-directory-field input").fill("项目 A");
  await draft.fill("two");
  await draft.press("Enter");
  await page.getByRole("dialog").waitFor();
  for (const agent of ["Gemini","Claude","Codex"]) await button("添加 "+agent).click();
  await button("保存并发送").click();
  await page.locator('.sp-stream-status[data-status="completed"]').waitFor();
  await page.getByText("本轮验收未通过。",{exact:true}).waitFor();
  const file=join(home,"Documents","Triad Studio","项目 A",".triad","workflow.json");
  assert.deepEqual(JSON.parse(readFileSync(file,"utf8")).steps.map(st=>st.agent),["gemini","claude","codex"]);
  assert.deepEqual(calls().map(c=>c.agent),["gemini","claude","codex","gemini","claude","codex"]);
  const command=page.locator(".cs-disclosure-row").filter({hasText:"node test.mjs"}).last();
  assert.equal(await command.getAttribute("aria-expanded"),"false");
  await command.click();
  assert.equal(await command.getAttribute("aria-expanded"),"true");
  await button("编辑项目流程").click();
  await page.getByRole("switch",{name:"启用第 1 步"}).click();
  await button("保存流程").click();
  await page.getByRole("dialog").waitFor({state:"detached"});
  assert.equal(JSON.parse(readFileSync(file,"utf8")).steps[0].enabled,false);
  await draft.fill("check");
  await page.locator(".wf-target").selectOption("claude");
  await draft.press("Enter");
  await wait(()=>calls().length===7);
  await wait(async()=>!(await request("health"))[1].busy);
  assert.equal(calls().at(-1).agent,"claude");
  assert.match(calls().at(-1).prompt,/NAV_OK/);
  await page.reload();
  await page.getByText("@claude check",{exact:true}).waitFor();
  assert.equal((await request("snapshot"))[1].ledger.length,1);
  assert.deepEqual(errors,[]);
});
