// Brake I5 (AC-DEV-006.4): denies a "git push" to a branch that has pull
// requests and none of them is open. It is the only brake that uses the
// network (through gh). When it cannot check, it does not deny: it tells the
// agent, and the written rule still applies.
import { spawnSync } from "node:child_process";
import { block, readInput } from "./lib/hook.mjs";
import { findPushes } from "./lib/shell.mjs";

const TOTAL_MS = 8000;
const GIT_MS = 2000;
const MAX_BRANCHES = 3;
const MAX_PULL_REQUESTS = 100;

const REASONS = {
  missing: "gh is not installed",
  failed: "gh failed",
  slow: "gh did not answer in time",
  unexpected: "gh returned something unexpected",
  tooMany: "too many refspecs",
  directory: "the directory of the push is not known",
  branch: "the branch of the push is not known",
  repository: "the repository of the push is not known",
  unreadable: "the command could not be read",
};

// "It could not be checked", with one of the reasons above.
class Unchecked extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

const limit = Number(process.env.FORJA_PUSH_GUARD_TIMEOUT_MS);
const deadline =
  performance.now() + (limit > 0 ? Math.min(limit, TOTAL_MS) : TOTAL_MS);

const run = (program, args, cwd, max, env) => {
  const left = Math.floor(Math.min(deadline - performance.now(), max));
  if (left <= 0) {
    return { error: { code: "ETIMEDOUT" } };
  }
  return spawnSync(program, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
    killSignal: "SIGKILL",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: left,
    windowsHide: true,
  });
};

// The output of a git command without its last newline; null when it fails.
const git = (dir, ...args) => {
  const result = run("git", args, dir, GIT_MS);
  return result.error || result.status !== 0
    ? null
    : result.stdout.replace(/\r?\n$/, "");
};

const listPullRequests = (dir, ...filters) => {
  const result = run("gh", ["pr", "list", ...filters], dir, TOTAL_MS, {
    GH_NO_UPDATE_NOTIFIER: "1",
    GH_PROMPT_DISABLED: "1",
    NO_COLOR: "1",
  });
  if (result.error?.code === "ENOENT") {
    throw new Unchecked(REASONS.missing);
  }
  if (result.error?.code === "ETIMEDOUT") {
    throw new Unchecked(REASONS.slow);
  }
  if (result.error || result.status !== 0) {
    throw new Unchecked(REASONS.failed);
  }
  let list;
  try {
    list = JSON.parse(result.stdout);
  } catch {
    throw new Unchecked(REASONS.unexpected);
  }
  if (!Array.isArray(list)) {
    throw new Unchecked(REASONS.unexpected);
  }
  return list;
};

// Options of "git push" that take the next word as their value.
const VALUE_OPTIONS = [
  "--repo",
  "--push-option",
  "--receive-pack",
  "--exec",
  "--recurse-submodules",
];
// With these the push does not update a branch, or updates all of them.
const SKIP_OPTIONS = ["--delete", "--dry-run", "--all", "--branches", "--mirror"];

// Reads the arguments of a push: { remote, refspecs, tags }, as words. Returns
// null when there is nothing to check.
const readArguments = (args) => {
  const positional = [];
  let repo = null;
  let tags = false;
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index];
    const { text } = word;
    if (text === "--") {
      positional.push(...args.slice(index + 1));
      break;
    }
    if (SKIP_OPTIONS.includes(text)) {
      return null;
    }
    if (VALUE_OPTIONS.includes(text)) {
      index += 1;
      if (text === "--repo") {
        repo = args[index] ?? null;
      }
    } else if (text.startsWith("--repo=")) {
      repo = { ...word, text: text.slice("--repo=".length) };
    } else if (text === "--tags") {
      tags = true;
    } else if (/^-[^-]/.test(text)) {
      // Grouped short options; "o" takes the rest of the word, or the next one.
      const value = text.indexOf("o");
      const flags = value === -1 ? text : text.slice(0, value);
      if (/[dn]/.test(flags)) {
        return null;
      }
      if (value === text.length - 1) {
        index += 1;
      }
    } else if (!text.startsWith("-")) {
      positional.push(word);
    }
  }
  return { remote: positional[0] ?? repo, refspecs: positional.slice(1), tags };
};

const CURRENT = Symbol("the current branch");
const UNKNOWN = Symbol("a branch that is not known");

// The destination of each refspec: { branch, names }. names are the short names
// to look up as local tags. Deletions, tags and wildcards are left out.
const readRefspecs = (refspecs) => {
  const targets = [];
  for (let index = 0; index < refspecs.length; index += 1) {
    const { text, dynamic } = refspecs[index];
    if (text === "tag") {
      index += 1;
      continue;
    }
    const refspec = text.replace(/^\+/, "");
    if (refspec.startsWith(":") || refspec.includes("*")) {
      continue;
    }
    const colon = refspec.indexOf(":");
    const source = colon === -1 ? refspec : refspec.slice(0, colon);
    const destination = colon === -1 ? refspec : refspec.slice(colon + 1);
    if (dynamic && /[$`]|<\(/.test(destination)) {
      targets.push({ branch: UNKNOWN, names: [] });
    } else if (destination === "HEAD" || destination === "@") {
      targets.push({ branch: CURRENT, names: [] });
    } else if (destination.startsWith("refs/heads/")) {
      targets.push({ branch: destination.slice("refs/heads/".length), names: [] });
    } else if (
      destination !== "" &&
      !destination.startsWith("refs/") &&
      !source.startsWith("refs/tags/")
    ) {
      targets.push({
        branch: destination,
        names: [...new Set([source, destination])],
      });
    }
  }
  return targets;
};

const isTag = (dir, name) =>
  git(dir, "show-ref", "--verify", "--quiet", `refs/tags/${name}`) !== null &&
  git(dir, "show-ref", "--verify", "--quiet", `refs/heads/${name}`) === null;

const currentBranch = (dir) => {
  const branch = git(dir, "branch", "--show-current");
  if (branch === null) {
    throw new Unchecked(REASONS.branch);
  }
  return branch;
};

// The branch a push without refspec updates; "" when HEAD is detached.
const defaultBranch = (dir) => {
  const branch = currentBranch(dir);
  const mode = branch && git(dir, "config", "--get", "push.default");
  if (mode === "matching") {
    throw new Unchecked(REASONS.branch);
  }
  if (mode === "upstream" || mode === "tracking") {
    const merge = git(dir, "config", "--get", `branch.${branch}.merge`);
    return merge ? merge.replace(/^refs\/heads\//, "") : branch;
  }
  return branch;
};

// "owner/repo" of a URL, a path or an SSH address, to compare; null if none.
const repositoryOf = (address) => {
  const parts = address
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
    .split(/[/:]/)
    .filter(Boolean);
  return parts.length < 2 ? null : parts.slice(-2).join("/").toLowerCase();
};

// The repository that receives the push; null when it is not known.
const pushRepository = (dir, remote) => {
  if (remote?.dynamic) {
    return null;
  }
  let name = remote?.text;
  if (!name) {
    const branch = currentBranch(dir);
    name =
      git(dir, "config", "--get", `branch.${branch}.pushRemote`) ||
      git(dir, "config", "--get", "remote.pushDefault") ||
      git(dir, "config", "--get", `branch.${branch}.remote`) ||
      "origin";
  }
  const url = git(dir, "remote", "get-url", "--push", name);
  if (url) {
    return repositoryOf(url);
  }
  return /[/:]/.test(name) ? repositoryOf(name) : null;
};

const pullRequestRepository = (url) => {
  try {
    return new URL(url).pathname.split("/").slice(1, 3).join("/").toLowerCase();
  } catch {
    throw new Unchecked(REASONS.unexpected);
  }
};

// The pull request that stops a push to a branch, or null.
const closedPullRequest = (dir, remote, branch) => {
  // A branch that is the base of a pull request receives work from others: its
  // own merged pull requests do not mean that a push is lost.
  const asBase = listPullRequests(
    dir,
    ...["--base", branch, "--state", "all", "--limit", "1", "--json", "number"]
  );
  if (asBase.length > 0) {
    return null;
  }
  const all = listPullRequests(
    dir,
    ...["--head", branch, "--state", "all", "--limit", String(MAX_PULL_REQUESTS)],
    ...["--json", "number,state,isCrossRepository,url"]
  );
  if (all.some((item) => typeof item?.isCrossRepository !== "boolean")) {
    throw new Unchecked(REASONS.unexpected);
  }
  const own = all.filter((item) => !item.isCrossRepository);
  if (own.length > 0) {
    const repository = pushRepository(dir, remote);
    if (!repository) {
      throw new Unchecked(REASONS.repository);
    }
    const counted = own.filter(
      ({ url }) => pullRequestRepository(url) === repository
    );
    if (
      counted.some(
        ({ number, state }) =>
          !Number.isInteger(number) || !["OPEN", "CLOSED", "MERGED"].includes(state)
      )
    ) {
      throw new Unchecked(REASONS.unexpected);
    }
    if (counted.some(({ state }) => state === "OPEN")) {
      return null;
    }
    if (counted.length > 0 && all.length < MAX_PULL_REQUESTS) {
      return counted.reduce((a, b) => (b.number > a.number ? b : a));
    }
  }
  if (all.length >= MAX_PULL_REQUESTS) {
    // The list may be cut: an open one could be missing from it.
    throw new Unchecked(REASONS.unexpected);
  }
  return null;
};

// Checks the pushes in order. Returns { denied } with the first one to deny, or
// { notices } with what could not be checked.
const checkPushes = (pushes) => {
  const notices = [];
  const seen = new Set();

  const checkTarget = ({ dir, branchKnown }, remote, target, isDefault) => {
    let branch = typeof target.branch === "string" ? target.branch : null;
    try {
      if (dir === null) {
        throw new Unchecked(REASONS.directory);
      }
      if (target.branch === UNKNOWN || (target.branch === CURRENT && !branchKnown)) {
        throw new Unchecked(REASONS.branch);
      }
      if (target.branch === CURRENT) {
        branch = isDefault ? defaultBranch(dir) : currentBranch(dir);
      }
      if (!branch || target.names.some((name) => isTag(dir, name))) {
        return null;
      }
      const key = JSON.stringify([dir, remote?.text, branch]);
      if (seen.has(key)) {
        return null;
      }
      if (seen.size >= MAX_BRANCHES) {
        throw new Unchecked(REASONS.tooMany);
      }
      seen.add(key);
      const pullRequest = closedPullRequest(dir, remote, branch);
      return pullRequest && { branch, ...pullRequest };
    } catch (error) {
      if (!(error instanceof Unchecked)) {
        throw error;
      }
      const object = branch ? `branch "${branch}"` : "this push";
      notices.push(notice(object, error.reason));
      return null;
    }
  };

  for (const push of pushes) {
    const parsed = readArguments(push.args);
    if (!parsed || (parsed.tags && parsed.refspecs.length === 0)) {
      continue;
    }
    const isDefault = parsed.refspecs.length === 0;
    let targets = readRefspecs(parsed.refspecs);
    if (isDefault) {
      // An unknown word may hold the refspec, or an option.
      targets = [{ branch: parsed.remote?.dynamic ? UNKNOWN : CURRENT, names: [] }];
    }
    for (const target of targets) {
      const denied = checkTarget(push, parsed.remote, target, isDefault);
      if (denied) {
        return { denied };
      }
    }
  }
  return { notices };
};

const notice = (object, reason) =>
  `Forja plugin: could not check the pull request of ${object} (${reason}), so this push is not blocked. ` +
  "Rule I5 still applies: check that the pull request is open before pushing.";

const report = (notices) => {
  if (notices.length > 0) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: [...new Set(notices)].join("\n"),
        },
      })
    );
  }
};

const guard = ({ command, cwd, powershell }) => {
  if (!(command.includes("git") && command.includes("push"))) {
    return;
  }
  const pushes = findPushes(command, cwd, { powershell });
  if (pushes === null) {
    report([notice("this push", REASONS.unreadable)]);
    return;
  }
  const { denied, notices } = checkPushes(pushes);
  if (denied) {
    block(
      `Blocked by the Forja plugin (rule I5): this push goes to branch "${denied.branch}", ` +
        `whose pull request #${denied.number} is ${denied.state.toLowerCase()}. ` +
        "Commits pushed there would not reach the base branch and nobody would notice. " +
        "Do not push. Stop and tell the developer which branch and pull request this is; " +
        "the developer decides what to do. This brake only checks the state with gh; " +
        "it does not replace rule I5."
    );
    return;
  }
  report(notices);
};

const data = await readInput();
if (data) {
  const command = data.tool_input?.command;
  if (typeof command === "string") {
    try {
      guard({
        command,
        cwd: typeof data.cwd === "string" ? data.cwd : process.cwd(),
        powershell: data.tool_name === "PowerShell",
      });
    } catch (error) {
      // A failure of the brake itself never blocks a push.
      process.stderr.write(`forja-plugin push guard failed: ${error?.name}\n`);
    }
  }
}
