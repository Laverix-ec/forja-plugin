import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./helpers.mjs";

const verify = read("src/forja/guides/verify.md");
const report = read("src/forja/guides/report.md");
const checklist = read("src/forja/templates/checklist.md");

// Cuts one step: from its identifier to the next step or the end of the file.
const section = (text, id) => {
  const from = text.indexOf(`**${id}**`);
  assert.ok(from !== -1, `${id} not found`);
  const rest = text.slice(from + 1);
  const next = rest.search(/\n- \*\*[VR]\d\*\*/);
  return next === -1 ? text.slice(from) : text.slice(from, from + 1 + next);
};

const v4 = section(verify, "V4");
const v8 = section(verify, "V8");
const v9 = section(verify, "V9");
const r6 = section(report, "R6");

test("V4 is a check of your own work, not the acceptance test", () => {
  assert.ok(v4.includes("check of your own work"));
  assert.ok(v4.includes("V8"));
  const mentions = v4.match(/acceptance/g) ?? [];
  assert.equal(mentions.length, 1);
  assert.match(v4, /It is not the acceptance\s+test/);
  assert.doesNotMatch(v4, /test them/);
});

test("V8 says the implementer does not run the acceptance test", () => {
  assert.match(v8, /do not run the browser acceptance test/);
  for (const text of [
    "tester",
    "own browser",
    "`read_skill`",
    "`list_skills`",
    "subagent",
    "another session",
    "[SKIP] no screens",
    "[SKIP] no browser-test skill in the Project",
    "pending item",
  ]) {
    assert.ok(v8.includes(text), text);
  }
});

test("V9 shows the result to the developer before delivering", () => {
  for (const text of ["judgment", "developer", "before calling", "`deliver_work_order`"]) {
    assert.ok(v9.includes(text), text);
  }
});

test("R6 uploads the screenshots as evidence of the test", () => {
  for (const text of [
    "`create_evidence_upload`",
    "`record_test_run`",
    "`attachments`",
    "PUT",
    "10 files",
  ]) {
    assert.ok(r6.includes(text), text);
  }
});

test("V8 comes after V7 and V9 after V8", () => {
  const at = (id) => verify.indexOf(`**${id}**`);
  assert.ok(at("V7") !== -1);
  assert.ok(at("V8") > at("V7"));
  assert.ok(at("V9") > at("V8"));
});

test("the checklist has V8, V9 and R6", () => {
  for (const id of ["V8", "V9", "R6"]) {
    assert.match(checklist, new RegExp(`- \\[ \\] ${id} `));
  }
});
