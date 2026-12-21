// Fails when what people install changes and the version does not go up.
// Claude Code compares the version to decide if there is an update: without a
// new one, an installed plugin keeps the old guides.
//
//   node build/check-version.mjs [base]   base: origin/main by default
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Everything the build generates: what an installed plugin contains.
const DISTRIBUTED = [
  ".agents",
  ".claude-plugin",
  ".codex-plugin",
  ".cursor-plugin",
  "hooks",
  "scripts",
  "skills",
];
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

const parse = (version) => {
  const match = VERSION.exec(version);
  if (!match) {
    throw new Error(`version "${version}" is not MAJOR.MINOR.PATCH`);
  }
  return match.slice(1).map(Number);
};

export const isHigher = (version, base) => {
  const current = parse(version);
  const previous = parse(base);
  const index = current.findIndex((part, i) => part !== previous[i]);
  return index !== -1 && current[index] > previous[index];
};

// Compares HEAD with base; returns the problems found, empty when it is fine.
export const checkVersion = (root, base) => {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const versionAt = (ref) => JSON.parse(git("show", `${ref}:package.json`)).version;

  const changed = git("diff", "--name-only", base, "HEAD", "--", ...DISTRIBUTED)
    .split("\n")
    .filter(Boolean);
  if (changed.length === 0) {
    return [];
  }
  const version = versionAt("HEAD");
  const previous = versionAt(base);
  const problems = [];
  if (!isHigher(version, previous)) {
    problems.push(
      `the plugin changes but its version does not go up (${previous} -> ${version}). ` +
        `Raise "version" in package.json and run "npm run build". Changed: ${changed.join(", ")}`
    );
  }
  if (!git("show", "HEAD:CHANGELOG.md").split(/\r?\n/).includes(`## ${version}`)) {
    problems.push(`CHANGELOG.md has no "## ${version}" section`);
  }
  return problems;
};

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const problems = checkVersion(root, process.argv[2] ?? "origin/main");
  for (const problem of problems) {
    console.error(`check-version: ${problem}`);
  }
  process.exitCode = problems.length === 0 ? 0 : 1;
}
