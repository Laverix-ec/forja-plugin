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

// Only the point of R1 about fixed findings: other points of R1 repeat some
// phrases, so they must not make these tests pass.
const point = () => {
  const from = r1.indexOf("**Findings you fixed**");
  assert.ok(from !== -1, "R1: no point about fixed findings");
  const to = r1.indexOf("- The pull request", from);
  assert.ok(to !== -1, "R1: the pull request point is not after it");
  return r1.slice(from, to);
};

const has = (strings) => {
  const text = point();
  for (const s of strings) {
    assert.ok(text.includes(s), `R1: ${s}`);
  }
};

test("F1 R1 marks fixed findings before delivering, without being asked", () => {
  has(["`mark_finding_fixed`", "without being asked"]);
  assert.ok(
    r1.indexOf("`mark_finding_fixed`") <
      r1.indexOf("The delivery report and the move to review")
  );
});

test("F2 R1 marks only a complete fix that is committed, with its full SHA", () => {
  has(["fixes completely", "committed and checked", "40-character", "git log"]);
});

test("F3 R1 says which findings and to read each one whole", () => {
  has(["Do not search the Project", "`list_findings`", "`read_document`"]);
});

test("F4 R1 leaves the findings of a fix Work Order to Forja", () => {
  has([
    "Do not mark the ones in `findings`",
    "Forja marks them when the Work Order is completed",
  ]);
});

test("F5 R1 says what it does not mark", () => {
  has([
    "fixes only part",
    "informative item",
    "A discarded finding is not touched",
    "does not widen the contract",
    "If a skill of the Project says",
  ]);
});

test("F6 R1 says what to do with each answer", () => {
  has([
    "`changed`",
    "only a person can change it",
    "do not retry",
    "call once more",
    "never stops the delivery",
  ]);
});

test("F7 the checklist line of R1 names the fixed findings", () => {
  assert.ok(
    checklist.includes(
      "- [ ] R1 Report tests, delivery, findings and pull request to Forja, marking the findings you fixed and answering for the earlier pending items\n"
    )
  );
});
