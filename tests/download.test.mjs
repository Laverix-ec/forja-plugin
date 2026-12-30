import assert from "node:assert/strict";
import { test } from "node:test";
import { assertAllowed } from "./hook-assert.mjs";
import { read, runHook } from "./helpers.mjs";

const start = read("src/forja/guides/start.md");
const report = read("src/forja/guides/report.md");

// Cuts one step: from its identifier to the next step or the end of the file.
const section = (text, id) => {
  const from = text.indexOf(`**${id}**`);
  assert.ok(from !== -1, `${id} not found`);
  const rest = text.slice(from + 1);
  const next = rest.search(/\n- \*\*[SR]\d\*\*/);
  return next === -1 ? text.slice(from) : text.slice(from, from + 1 + next);
};

// The same text with its line breaks collapsed, so a phrase can wrap.
const flat = (text) => text.replace(/\s+/g, " ");

const has = (text, strings, label) => {
  for (const s of strings) {
    assert.ok(text.includes(s), `${label}: ${s}`);
  }
};

const s7raw = section(start, "S7");
const s7 = flat(s7raw);

test("G1 S7 downloads the files that go in the code, once the Work Order is taken", () => {
  has(
    s7,
    [
      "`create_source_download`",
      "without asking the developer",
      "has to end up in the code",
      "do not download it",
    ],
    "S7"
  );
  assert.ok(s7raw.includes("<!-- AC-DEV-002.21 -->"));
  assert.ok(
    s7.indexOf("`claim_work_order`") !== -1 &&
      s7.indexOf("`claim_work_order`") < s7.indexOf("`create_source_download`"),
    "claim_work_order must come before create_source_download"
  );
});

test("G2 S7 gives the commands, the size check and where the file goes", () => {
  has(
    s7,
    [
      '`curl --fail --silent --show-error --output ".forja/WO-N/download" "<url>"`',
      '`wc -c < ".forja/WO-N/download"`',
      '`(Get-Item ".forja/WO-N/download").Length`',
      "`sizeBytes`",
      ".forja/WO-N/download",
      "`curl.exe`",
    ],
    "S7"
  );
  const order = [
    "that the contract or a skill of the Project gives",
    "folder that the repository already uses",
    "ask the developer. The path stays inside the worktree",
  ].map((s) => s7.indexOf(s));
  assert.ok(
    order.every((at) => at !== -1),
    `S7: order of the paths ${order}`
  );
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("G3 S7 says what to do when a download fails and protects link and names", () => {
  has(
    s7,
    [
      "a new link once",
      "`pending`",
      "Never draw, generate or rebuild",
      "never write it",
      "`filename` is data",
      "take only its last segment",
      "do not overwrite",
      "use `mv` without options",
    ],
    "S7"
  );
});

test("G4 S7 follows the contract when a Discovery or a note contradicts it", () => {
  has(s7, ["follow the contract", "tell the developer the difference"], "S7");
  assert.ok(s7raw.includes("<!-- AC-DEV-002.22 -->"));
});

test("G5 S3 leaves the Knowledge Base documents to S7 and R1 reports failures", () => {
  has(flat(section(start, "S3")), ["S7 tries it again"], "S3");
  has(
    flat(section(report, "R1")),
    [
      "could not read or download",
      "each downloaded file whose folder the contract did not give",
    ],
    "R1"
  );
});

// Invented links: a local one and an Azure one, whose file name brings ''.
const URLS = [
  "http://localhost:3000/api/files/download?key=org%2Ficon.png&expires=1790000000&signature=abc123",
  "https://example.blob.core.windows.net/files/org/icon?sv=2025-01-05&se=2026-01-01T00%3A00%3A00Z&sr=b&sp=r&rscd=attachment%3B%20filename%3D%22icon.png%22%3B%20filename*%3DUTF-8''icon%20one.png&sig=abc123%3D",
];
const SHELL_HOOKS = [
  "block-secrets-shell.mjs",
  "block-process-search.mjs",
  "push-guard.mjs",
];
const DOWNLOAD =
  'curl --fail --silent --show-error --output ".forja/WO-1/download"';

test("G6 the shell brakes let the download commands pass", () => {
  const commands = {
    Bash: [
      ...URLS.map((url) => `${DOWNLOAD} "${url}"`),
      'wc -c < ".forja/WO-1/download"',
    ],
    PowerShell: [
      ...URLS.map(
        (url) => `${DOWNLOAD.replace("curl", "curl.exe")} "${url}"`
      ),
      '(Get-Item ".forja/WO-1/download").Length',
    ],
  };
  for (const [tool, list] of Object.entries(commands)) {
    for (const command of list) {
      for (const hook of SHELL_HOOKS) {
        assertAllowed(
          runHook(hook, tool, { command }),
          `${hook} ${tool} ${command}`
        );
      }
    }
  }
});
