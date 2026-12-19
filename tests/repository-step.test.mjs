import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./helpers.mjs";

const start = read("src/forja/guides/start.md");
const index = (text) => start.indexOf(text);
const s2 = start.slice(index("**S2**"), index("**S3**"));

test("S2 sits after S1 and before the step that lists skills", () => {
  assert.ok(index("**S1**") !== -1);
  assert.ok(index("**S2**") > index("**S1**"));
  assert.ok(index("**S2**") < index("list_skills"));
  assert.ok(index("**S3**") > index("**S2**"));
  assert.ok(index("**S2**") < index("**S7**"));
});

test("S2 names the comparison", () => {
  for (const text of [
    "git remote get-url origin",
    "repository",
    "null",
    ".git",
    "case",
    "https://",
    "git@github.com:",
  ]) {
    assert.ok(s2.includes(text), text);
  }
});

test("S2 forbids taking the Work Order and skips without repository", () => {
  assert.match(s2, /do not call `claim_work_order`/);
  assert.match(s2, /\*\*stop\*\*/);
  assert.ok(s2.includes("[SKIP] no repository"));
});

test("S2 creates nothing", () => {
  assert.ok(!s2.includes(".forja"));
  assert.ok(!s2.includes("worktree"));
});

test("the checklist has the S2 line naming the repository", () => {
  assert.match(read("src/forja/templates/checklist.md"), /- \[ \] S2 .*repository/);
});
