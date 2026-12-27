import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./helpers.mjs";

const report = read("src/forja/guides/report.md");
const checklist = read("src/forja/templates/checklist.md");

// Cuts one step: from its identifier to the next step or the end of the file.
const section = (text, id) => {
  const from = text.indexOf(`**${id}**`);
  assert.ok(from !== -1, `${id} not found`);
  const rest = text.slice(from + 1);
  const next = rest.search(/\n- \*\*[SR]\d\*\*/);
  return next === -1 ? text.slice(from) : text.slice(from, from + 1 + next);
};

// R1 with its line breaks collapsed, so a phrase may wrap in the guide.
const r1 = section(report, "R1").replace(/\s*\n\s*/g, " ");

const has = (strings) => {
  for (const s of strings) {
    assert.ok(r1.includes(s), `R1: ${s}`);
  }
};

test("P1 R1 reads the pending items before delivering and answers them", () => {
  has(["get_work_order", "openPendingItems", "previousPending"]);
  assert.ok(
    r1.indexOf("openPendingItems") <
      r1.indexOf("The delivery report and the move to review")
  );
});

test("P2 R1 says what is resolved, what is pending and how it is noted", () => {
  has(["`resolved`", "`pending`", "git rev-parse HEAD", "If in doubt", "developer"]);
});

test("P3 R1 does not repeat a pending item as a new one", () => {
  has(["Do not add it again to", "unless `openPendingItems` already has it"]);
});

test("P4 R1 retries a refused delivery once and then stops", () => {
  has(["nothing is saved", "call once more", "stop"]);
});

test("P5 R1 tells the developer what a person had already closed", () => {
  has(["notApplied", "tell the developer", "Do not deliver again"]);
});

test("P7 R1 does R6 before delivering", () => {
  has(["**R6 before delivering**"]);
  assert.ok(
    r1.indexOf("R6 before delivering") <
      r1.indexOf("The delivery report and the move to review")
  );
});

test("P6 the checklist line of R1 names the earlier pending items", () => {
  assert.ok(
    checklist.includes(
      "- [ ] R1 Report tests, delivery, findings and pull request to Forja, marking the findings you fixed and answering for the earlier pending items\n"
    )
  );
});
