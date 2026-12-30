import assert from "node:assert/strict";
import { test } from "node:test";
import { read, readJson } from "./helpers.mjs";

const start = read("src/forja/guides/start.md");
const checklist = read("src/forja/templates/checklist.md");
const skill = read("src/forja/SKILL.md");
const readme = read("README.md");

// Cuts one step: from its identifier to the next step or the end of the file.
const section = (text, id) => {
  const from = text.indexOf(`**${id}**`);
  assert.ok(from !== -1, `${id} not found`);
  const rest = text.slice(from + 1);
  const next = rest.search(/\n- \*\*[SR]\d\*\*/);
  return next === -1 ? text.slice(from) : text.slice(from, from + 1 + next);
};

// The same step with its line breaks collapsed, so a phrase can wrap.
const flat = (text) => text.replace(/\s+/g, " ");

const has = (text, strings, label) => {
  for (const s of strings) {
    assert.ok(text.includes(s), `${label}: ${s}`);
  }
};

const s3 = flat(section(start, "S3"));
const s7 = flat(section(start, "S7"));

// The 17 tools of PLUGIN_REQUIRED_TOOLS in Forja, in its order: a copy.
const REQUIRED = [
  "get_work_order",
  "claim_work_order",
  "release_work_order",
  "record_test_run",
  "create_evidence_upload",
  "deliver_work_order",
  "list_findings",
  "report_finding",
  "mark_finding_fixed",
  "link_pull_request",
  "comment_work_order",
  "list_skills",
  "read_skill",
  "search_project",
  "read_document",
  "read_source",
  "create_source_download",
];

test("D1 S3 reads each document of the contract whole with read_document", () => {
  has(
    s3,
    [
      "`read_document`",
      "`documentId`",
      "forja://document/",
      "`search_project`",
      "`part`",
      "`parts`",
      "`chars`",
      "part 1",
      "until `part` equals `parts`",
    ],
    "S3"
  );
});

test("D2 S3 tells the developer what it cannot read and does not take it as read", () => {
  has(
    s3,
    [
      "Document not found",
      "do not take it as read",
      "pending",
      "Tell the developer",
      "R1",
    ],
    "S3"
  );
});

test("D3 the documents point is inside S3, next to the skills", () => {
  const from = start.indexOf("**S3**");
  const to = start.indexOf("**S4**");
  const at = start.indexOf("Documents of the contract");
  assert.ok(from !== -1 && to > from, "S3 and S4 in order");
  assert.ok(at > from && at < to, "documents point outside S3");
  has(s3, ["`list_skills`", "`read_skill`"], "S3");
});

test("D4 S7 reads the Knowledge Base files of the Work Order once it is taken", () => {
  has(
    s7,
    [
      "`read_source`",
      "`sourceId`",
      "forja://kb-source/",
      "`parts`",
      "Do not look for other sources",
      "not-found",
    ],
    "S7"
  );
  assert.ok(
    s7.indexOf("`claim_work_order`") !== -1 &&
      s7.indexOf("`claim_work_order`") < s7.indexOf("`read_source`"),
    "claim_work_order must come before read_source"
  );
});

test("D5 the markers are in their step", () => {
  const s3raw = section(start, "S3");
  const s7raw = section(start, "S7");
  assert.ok(s3raw.includes("<!-- AC-DEV-002.16 -->"));
  assert.ok(s3raw.includes("<!-- AC-DEV-002.17 -->"));
  assert.ok(s7raw.includes("<!-- AC-DEV-002.20 -->"));
  assert.ok(!s7raw.includes("<!-- AC-DEV-002.16 -->"));
  assert.ok(!s3raw.includes("<!-- AC-DEV-002.20 -->"));
});

test("D6 the checklist lines of S3 and S7", () => {
  has(
    checklist,
    [
      "- [ ] S3 Read the Project skills and the documents of the contract, whole",
      "- [ ] S7 Take the Work Order, create the branch in the worktree and read the Knowledge Base files it mentions",
    ],
    "checklist"
  );
});

test("D7 the 17 tools are in required-tools.json, SKILL.md and the README", () => {
  assert.deepEqual(readJson("src/forja/required-tools.json").tools, REQUIRED);
  for (const [name, text] of [
    ["SKILL.md", skill],
    ["README.md", readme],
  ]) {
    assert.match(text, /\b17\b/, `${name} says 17`);
    has(
      text,
      ["`read_document`", "`read_source`", "`create_source_download`"],
      name
    );
  }
});
