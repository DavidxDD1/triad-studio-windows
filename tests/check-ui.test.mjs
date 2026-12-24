import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, copyFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";

test("UI guard accepts neutrals and stage icons, rejects leaked hues, extra palette entries and fixed SVGs", () => {
  const cwd = mkdtempSync(resolve(".ui-test-"));
  const write = (file, value) => writeFileSync(join(cwd, file), value);
  const run = () => spawnSync(process.execPath, [resolve("scripts/check-ui.mjs")], { cwd, encoding: "utf8" });
  try {
    for (const dir of ["public", "src/ui/brand/vendor", "src/ui/tokens"]) mkdirSync(join(cwd, dir), { recursive: true });
    const tokens = "src/ui/tokens/tokens.css";
    copyFileSync(tokens, join(cwd, tokens));
    write("index.html", "");
    write("src/ui/brand/vendor/official.svg", '<svg viewBox="0 0 24 24" fill="#f00" />');
    write("src/ui/theme.css", ".triad-stage svg { width: var(--icon-stage); color: rgb(0 12 24 / .4); }");
    const clean = run();
    assert.equal(clean.status, 0, clean.stderr);
    write("src/ui/invalid.css", `
      .triad-stage svg, .other svg { width: var(--icon-stage); }
      .x { color: #0f08; background: linear-gradient(#fff, #bb00ffaa); }
      .y { border: 1px solid rgba(0, 25, 0, .65); box-shadow: 0 0 3px rgb(20% 0% 0% / .5); }
    `);
    write("src/ui/Fixed.tsx", '<svg viewBox="0 0 24 24" width="24" />');
    appendFileSync(join(cwd, tokens), ":root[data-theme='light'] { --hue-fourth: #ee33ee; }");
    const bad = run();
    assert.notEqual(bad.status, 0);
    for (const expected of ["--icon-stage", "#0f08", "#bb00ffaa", "rgba(0, 25", "rgb(20%", 'width="24"', "--hue-fourth"]) {
      assert.ok(bad.stderr.includes(expected), bad.stderr);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
