import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checkVersion, isHigher } from "../build/check-version.mjs";

const GUIDE = "skills/forja/guides/start.md";

// A repository with version 0.3.0 in its first commit and `files` in the second.
const check = (files) => {
  const root = mkdtempSync(join(tmpdir(), "forja-plugin-version-"));
  const git = (...args) =>
    execFileSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args],
      { cwd: root, stdio: "pipe" }
    );
  const commit = (content) => {
    for (const [path, text] of Object.entries(content)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "change");
  };
  try {
    git("init", "-q");
    commit({
      "package.json": '{"version":"0.3.0"}',
      "CHANGELOG.md": "# Changelog\n\n## 0.3.0\n",
      "README.md": "old",
      [GUIDE]: "old",
    });
    commit(files);
    return checkVersion(root, "HEAD^1");
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
};

test("a changed guide without a new version fails", () => {
  const problems = check({ [GUIDE]: "new" });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /0\.3\.0 -> 0\.3\.0/);
  assert.match(problems[0], /guides\/start\.md/);
});

test("a changed guide with a new version and its CHANGELOG section passes", () => {
  assert.deepEqual(
    check({
      [GUIDE]: "new",
      "package.json": '{"version":"0.4.0"}',
      "CHANGELOG.md": "# Changelog\n\n## 0.4.0\n\n## 0.3.0\n",
    }),
    []
  );
});

test("a new version without its CHANGELOG section fails", () => {
  const problems = check({ [GUIDE]: "new", "package.json": '{"version":"0.4.0"}' });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /CHANGELOG/);
});

test("a lower version fails", () => {
  const problems = check({
    [GUIDE]: "new",
    "package.json": '{"version":"0.2.9"}',
    "CHANGELOG.md": "## 0.2.9\n",
  });
  assert.match(problems[0], /does not go up/);
});

test("a change that is not distributed needs no new version", () => {
  assert.deepEqual(check({ "README.md": "new" }), []);
});

test("versions are compared by number, not by text", () => {
  assert.ok(isHigher("0.10.0", "0.9.0"));
  assert.ok(isHigher("1.0.0", "0.9.9"));
  assert.ok(!isHigher("0.4.0", "0.4.0"));
  assert.ok(!isHigher("0.3.9", "0.4.0"));
});
