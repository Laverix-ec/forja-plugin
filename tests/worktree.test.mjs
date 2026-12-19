import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./helpers.mjs";

const start = read("src/forja/guides/start.md");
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

const has = (text, strings, label) => {
  for (const s of strings) {
    assert.ok(text.includes(s), `${label}: ${s}`);
  }
};

test("W1 start has S1 to S9 in order and the checklist has their lines", () => {
  let last = -1;
  for (let n = 1; n <= 9; n += 1) {
    const at = start.indexOf(`**S${n}**`);
    assert.ok(at > last, `S${n} out of order`);
    last = at;
  }
  assert.ok(!start.includes("**S10**"));
  for (const line of [
    "- [ ] S1 Read the Work Order and its contract",
    "- [ ] S2 Check that this checkout is the repository of the Work Order",
    "- [ ] S3 Read the Project skills",
    "- [ ] S4 Create the worktree of the Work Order, and .forja/WO-N/ and this checklist in it",
    "- [ ] S5 Prepare the worktree: environment file, dependencies and test database",
    "- [ ] S6 Check the contract against the code of the worktree",
    "- [ ] S7 Take the Work Order and create the branch in the worktree",
    "- [ ] S8 Tell the developer about overlaps with other Work Orders",
    "- [ ] S9 One Work Order at a time",
    "- [ ] R4 Remove the worktree if it is clean and pushed, and clean up the rest",
  ]) {
    assert.ok(checklist.includes(line), line);
  }
});

test("W2 S4 creates the worktree from origin in a sibling path", () => {
  has(
    section(start, "S4"),
    [
      "git fetch origin",
      "git worktree add --detach",
      "origin/",
      "never inside",
      "claim.branch",
      "git ls-remote --heads origin",
      "git symbolic-ref refs/remotes/origin/HEAD",
      "git rev-parse --git-path info/exclude",
    ],
    "S4"
  );
});

test("W3 S4 leaves the checkout alone and stops when it cannot create the worktree", () => {
  const s4 = section(start, "S4");
  for (const command of ["checkout", "switch", "reset", "pull", "stash"]) {
    assert.ok(s4.includes(`\`${command}\``), command);
  }
  assert.match(s4, /do not run/i);
  assert.match(s4, /\*\*stop\*\*/);
  assert.match(s4, /do\s+not\s+go\s+on\s+in\s+the\s+developer's\s+checkout/i);
});

test("W4 S5 asks the developer for the environment file and checks the test database", () => {
  const s5 = section(start, "S5");
  has(
    s5,
    [
      "environment file",
      "wait",
      "do not read",
      "A1",
      "dependencies",
      "test database",
      "do not run the suite",
      "development",
    ],
    "S5"
  );
});

test("W5 S6 reads the code of the worktree and S7 creates the branch there", () => {
  assert.ok(section(start, "S6").includes("worktree"));
  has(section(start, "S7"), ["git switch -c", "--track", "git merge-base --is-ancestor"], "S7");
});

test("W6 S9 gives each Work Order its test database and port", () => {
  const s9 = section(start, "S9");
  has(s9, ["worktree", "test database", "port"], "S9");
});

test("W7 R4 removes the worktree only when clean and pushed", () => {
  const r4 = section(report, "R4");
  has(r4, ["git worktree remove", "after R1 and R6", "commits", "only local", "<!-- AC-DEV-004.6 -->"], "R4");
  assert.doesNotMatch(r4.replace(/without `--force`|never `--force`|no `--force`/g, ""), /--force/);
  assert.match(r4, /local\s+branch\s+and\s+the\s+test\s+database/);
  assert.match(r4, /confirm/);
});

test("W8 SKILL says one Work Order, one worktree", () => {
  assert.ok(read("src/forja/SKILL.md").includes("One Work Order, one worktree"));
});

test("W9 verify cites S3 and not S4", () => {
  const verify = read("src/forja/guides/verify.md");
  assert.ok(verify.includes("If you read it in S3"));
  assert.ok(!verify.includes("in S4"));
});
