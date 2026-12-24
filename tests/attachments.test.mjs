import { fixture,flow } from "./fixture.mjs";
import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { statSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

test("local API stores files, forwards references to both workers and replays messages", { timeout: 20000 }, async t => {
  const interrupted = "chat-" + randomUUID();
  const {api,home,calls}=await fixture(t,({data:triBody,home})=>{
  mkdirSync(join(triBody, "chats"), { recursive: true });
  mkdirSync(join(triBody, "interventions"), { recursive: true });
  const ts = new Date().toISOString();
  writeFileSync(join(triBody, "chats", interrupted + ".json"), JSON.stringify({ id: interrupted, cwd: home,
    pid: 0, timestamp: ts, updated: ts, status: "running", summary: "unused", model: "test" }));
  writeFileSync(join(triBody, "interventions", interrupted + ".jsonl"), JSON.stringify({
    id: randomUUID(), ts, target: "gemini", text: "unused", status: "running" }));
  });
  const workflow=flow("gemini","codex","claude");
    const bytes = readFileSync("public/triad-32.png");
    const { attachment } = await (await api("/api/attachments", {
      mimeType: "image/png", name: "图片.png", dataBase64: bytes.toString("base64")
    })).json();
    assert.equal(relative(home, attachment.path).startsWith(".." + sep), false);
    assert.deepEqual(Buffer.from(await (await api(attachment.url)).arrayBuffer()), bytes);
    const message = { taskId: "demo-attachments", taskType: "event", cwd: home, workflow, target: "gemini", attachments: [attachment] };
    assert.equal((await api("/api/intervene", { ...message, attachments: Array(11).fill(attachment) })).status, 400);
    for (const target of ["codex", "claude"]) {
      const answer = await (await api("/api/intervene", { ...message, text: "@" + target + " review" })).json();
      assert.equal(answer.ok, true, JSON.stringify(answer));
      assert.equal(calls().at(-1).agent,target);
      assert.ok(calls().at(-1).prompt.includes("review") && calls().at(-1).prompt.includes(attachment.path));
    }
    const stream = await (await api("/api/stream/event/demo-attachments")).json();
    assert.deepEqual(stream.blocks.filter(block => block.attachments).map(block => block.attachments), [[attachment], [attachment]]);

    const start = { taskId: "chat-" + randomUUID(), taskType: "event", newChat: true, target: "gemini",
      text: "question", workflow, cwd: "", projectName: "设计稿" };
    const send = data => api("/api/intervene", data);
    const lookup = async id => (await (await api("/api/snapshot")).json()).ledger.find(entry => entry.id === id);
    assert.equal((await lookup(interrupted)).status, "failed");
    assert.equal((await send({ ...start, taskId: interrupted, newChat: false })).status, 200);
    assert.equal((await lookup(interrupted)).status, "completed");
    const automatic = { ...start, taskId: "chat-" + randomUUID(), projectName: "" };
    assert.equal((await send(automatic)).status, 200);
    assert.ok((await lookup(automatic.taskId)).cwd.startsWith(join(home, "Documents", "Triad Studio", "Project ")));
    const root = join(home, "Documents", "Triad Studio", start.projectName);
    assert.equal((await send({ ...start, projectName: "../escape" })).status, 400);
    assert.equal((await send({ ...start, cwd: join(home, "missing") })).status, 400);
    assert.equal((await send(start)).status, 200);
    assert.ok(statSync(root).isDirectory());
    assert.equal((await lookup(start.taskId)).cwd, root);
    assert.equal((await send(start)).status, 409);
    assert.equal((await send({ ...start, newChat: false, cwd: home })).status, 200);
    assert.equal((await lookup(start.taskId)).cwd, root);
    const chat = await (await api("/api/stream/event/" + start.taskId)).json();
    assert.equal(chat.blocks.filter(block => block.type === "user_message").length, 2);
    const second = { ...start, taskId: "chat-" + randomUUID() };
    assert.equal((await send(second)).status, 200);
    assert.equal((await lookup(second.taskId)).cwd, root + " 2");
    const reuse = { ...start, taskId: "chat-" + randomUUID(), cwd: root };
    assert.equal((await send(reuse)).status, 200);
    assert.equal((await lookup(reuse.taskId)).cwd, root);
});
