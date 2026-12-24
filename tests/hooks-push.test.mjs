import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, test } from "node:test";
import { assertAllowed } from "./hook-assert.mjs";
import { readJson, root } from "./helpers.mjs";

// Everything lives in a temporary directory. The remotes are never contacted
// and gh is always the fake one: PATH has nothing else.
const base = realpathSync(mkdtempSync(join(tmpdir(), "forja-push-")));
after(() => rmSync(base, { recursive: true, force: true }));

const gitPath = process.env.PATH.split(delimiter)
  .map((directory) => join(directory, "git"))
  .find((path) => existsSync(path));
const withGh = join(base, "bin");
const withoutGh = join(base, "bin-without-gh");
for (const directory of [withGh, withoutGh]) {
  mkdirSync(directory);
  symlinkSync(gitPath, join(directory, "git"));
}

// The fake gh writes each call to GH_LOG and answers with the pull requests of
// GH_PULLS ({ head: { branch: [...] }, base: [branches] }), or as GH_MODE says.
writeFileSync(
  join(withGh, "gh"),
  `#!${process.execPath}
const { appendFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(process.env.GH_LOG, JSON.stringify({ args, cwd: process.cwd() }) + "\\n");
const mode = process.env.GH_MODE;
const value = (name) => args[args.indexOf(name) + 1];
if (mode?.startsWith("fail")) {
  process.exit(Number(mode.slice(4)));
} else if (mode === "garbage") {
  console.log("not json");
} else if (mode === "slow") {
  setTimeout(() => console.log("[]"), 30000);
} else {
  const pulls = JSON.parse(process.env.GH_PULLS);
  const list = args.includes("--base")
    ? (pulls.base ?? []).includes(value("--base")) ? [{ number: 1 }] : []
    : pulls.head?.[value("--head")] ?? [];
  console.log(JSON.stringify(list));
}
`
);
chmodSync(join(withGh, "gh"), 0o755);

const home = join(base, "home");
mkdirSync(home);
const cleanEnv = {
  HOME: home,
  GIT_CONFIG_GLOBAL: join(base, "gitconfig"),
  GIT_CONFIG_NOSYSTEM: "1",
};
writeFileSync(cleanEnv.GIT_CONFIG_GLOBAL, "");

const git = (cwd, ...args) =>
  execFileSync(gitPath, args, { cwd, env: cleanEnv, stdio: "pipe" });

const createRepository = (path, branch) => {
  mkdirSync(path);
  git(path, "init", "-q", "-b", branch);
  git(
    path,
    ...["-c", "user.name=Test", "-c", "user.email=test@example.com"],
    ...["commit", "-q", "--allow-empty", "-m", "first"]
  );
  git(path, "remote", "add", "origin", "git@github.com:acme/demo.git");
  git(path, "remote", "add", "fork", "git@github.com:someone/demo.git");
  git(path, "tag", "v1");
  if (branch !== "other") {
    git(path, "branch", "other");
  }
  return path;
};
const main = createRepository(join(base, "main"), "feature/main");
const work = createRepository(join(base, "work"), "feature/work");
const plain = join(base, "plain");
mkdirSync(plain);

const pull = (state, number = 7, extra = {}) => ({
  number,
  state,
  isCrossRepository: false,
  url: `https://github.com/acme/demo/pull/${number}`,
  ...extra,
});
const everywhere = (...pulls) => ({
  head: Object.fromEntries(
    ["feature/main", "feature/work", "other", "a", "b", "c", "d"].map((name) => [
      name,
      pulls,
    ])
  ),
});

let calls = 0;
// Runs the brake as Claude Code does. Returns the result and the calls to gh.
const push = (
  command,
  { pulls = {}, cwd = main, tool = "Bash", mode, path = withGh, env, input } = {}
) => {
  calls += 1;
  const log = join(base, `gh-${calls}.log`);
  const started = Date.now();
  const result = spawnSync(
    process.execPath,
    [join(root, "src", "hooks", "scripts", "push-guard.mjs")],
    {
      encoding: "utf8",
      env: {
        ...cleanEnv,
        PATH: path,
        GH_LOG: log,
        GH_PULLS: JSON.stringify(pulls),
        ...(mode && { GH_MODE: mode }),
        ...env,
      },
      input:
        input ??
        JSON.stringify({
          hook_event_name: "PreToolUse",
          tool_name: tool,
          tool_input: { command },
          cwd,
        }),
    }
  );
  result.elapsed = Date.now() - started;
  result.gh = existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line))
    : [];
  return result;
};

const assertBlocked = (result, { branch, number = 7, state }, label) => {
  assert.equal(result.status, 2, `${label} should be denied: ${result.stdout}`);
  assert.equal(result.stdout, "", label);
  assert.ok(
    result.stderr.includes(
      `(rule I5): this push goes to branch "${branch}", whose pull request #${number} is ${state}.`
    ),
    `${label}: ${result.stderr}`
  );
};

const assertNotice = (result, reason, label) => {
  assert.equal(result.status, 0, `${label} should not be denied`);
  assert.equal(result.stderr, "", label);
  assert.notEqual(result.stdout, "", `${label} should tell the agent`);
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, "PreToolUse", label);
  assert.ok(
    hookSpecificOutput.additionalContext.includes(`(${reason})`),
    `${label}: ${hookSpecificOutput.additionalContext}`
  );
  assert.match(hookSpecificOutput.additionalContext, /Rule I5 still applies/);
  assert.equal("permissionDecision" in hookSpecificOutput, false, label);
};

const COMMIT_WITH_HEREDOC = `git commit -m "$(cat <<'EOF'
fix: don't lose the user's "draft"; git push origin nothing

EOF
)" && git push`;

// [command, branch it goes to, directory where gh runs]
const PUSHES = [
  ["git push", "feature/main", main],
  ["git push origin", "feature/main", main],
  ["git push origin other", "other", main],
  ["git push -u origin HEAD", "feature/main", main],
  ["git push origin @", "feature/main", main],
  ["git push origin HEAD:refs/heads/other", "other", main],
  ["git push --force-with-lease origin +HEAD:other", "other", main],
  ["git push -o ci.skip origin other", "other", main],
  ["git push -fo ci.skip origin other", "other", main],
  ["git push git@github.com:acme/demo.git other", "other", main],
  ["git push --repo origin", "feature/main", main],
  [`git -C ${work} push`, "feature/work", work],
  ["git -C .. -C work push", "feature/work", work],
  [`git -c a.b=c --no-pager -C '${work}' push`, "feature/work", work],
  [`cd ${work} && git push`, "feature/work", work],
  [`cd "${work}"\ngit push`, "feature/work", work],
  ["cd ../work; git push", "feature/work", work],
  [`(cd ${work} && git push)`, "feature/work", work],
  [`(cd ${work} && npm test) && git push`, "feature/main", main],
  [`cd ${work} | cat; git push`, "feature/main", main],
  [`cd ${work} & git push`, "feature/main", main],
  [`cd "$X"; cd ${work} && git push`, "feature/work", work],
  ["npm test && git push 2>&1 | tail -5", "feature/main", main],
  ["npm test &&\n  git push", "feature/main", main],
  ["git push >log 2>/dev/null", "feature/main", main],
  ["git push &> log", "feature/main", main],
  ["git push # origin other", "feature/main", main],
  ["git push \\\n  origin other", "other", main],
  ["FOO=1 git push", "feature/main", main],
  ["timeout 60 git push", "feature/main", main],
  ["timeout -k 5 60 env FOO=1 git push", "feature/main", main],
  ["if true; then git push; fi", "feature/main", main],
  ["{ git push; }", "feature/main", main],
  ['out="$(git push 2>&1)"', "feature/main", main],
  [COMMIT_WITH_HEREDOC, "feature/main", main],
  [COMMIT_WITH_HEREDOC.replace("\n)", ")"), "feature/main", main],
  ["cat <<EOF > notes\nit's\nEOF\ngit push", "feature/main", main],
  ["git push origin :old other", "other", main],
  ["git push origin v1 other", "other", main],
  ["git push origin other --tags", "other", main],
  ["git push --follow-tags", "feature/main", main],
  ["git push --dry-run; git push", "feature/main", main],
  ["git checkout other && git push -u origin HEAD:other", "other", main],
  ["git checkout other && git push; git push origin other", "other", main],
];

test("a push to a branch whose pull request is closed or merged is denied (AC-DEV-006.4)", () => {
  for (const state of ["CLOSED", "MERGED"]) {
    for (const [command, branch, cwd] of PUSHES) {
      const result = push(command, { pulls: everywhere(pull(state)) });
      const label = `${state}: ${command}`;
      assertBlocked(result, { branch, state: state.toLowerCase() }, label);
      assert.deepEqual(
        result.gh.map((call) => [call.args[2], call.args[3], call.cwd]),
        [
          ["--base", branch, cwd],
          ["--head", branch, cwd],
        ],
        label
      );
    }
  }
});

test("~ and cd without arguments go to the home directory", () => {
  createRepository(join(home, "repo"), "other");
  for (const command of [
    "cd ~/repo && git push",
    "cd && cd repo && git push",
    "git -C ~/repo push",
  ]) {
    const result = push(command, { pulls: everywhere(pull("CLOSED")) });
    assertBlocked(result, { branch: "other", state: "closed" }, command);
    assert.equal(result.gh[0].cwd, join(home, "repo"));
  }
});

test("PowerShell: the backslash does not escape, and its forms are read", () => {
  const pulls = everywhere(pull("CLOSED"));
  for (const [command, branch] of [
    [`Set-Location -Path '${work}'; git push`, "feature/work"],
    ['Write-Output "C:\\demo\\"; git push', "feature/main"],
    ["if ($?) { git push }", "feature/main"],
    ["git commit -m @'\nit's done; git push origin x\n'@; git push", "feature/main"],
    ['Write-Output "a `" b"; git push', "feature/main"],
  ]) {
    const result = push(command, { pulls, tool: "PowerShell" });
    assertBlocked(result, { branch, state: "closed" }, command);
  }
});

test("push.default upstream uses the name of the upstream branch", () => {
  const repository = createRepository(join(base, "upstream"), "local");
  git(repository, "config", "push.default", "upstream");
  git(repository, "config", "branch.local.remote", "origin");
  git(repository, "config", "branch.local.merge", "refs/heads/other");
  const options = { cwd: repository, pulls: everywhere(pull("MERGED")) };
  assertBlocked(
    push("git push", options),
    { branch: "other", state: "merged" },
    "upstream"
  );
  git(repository, "config", "push.default", "matching");
  const result = push("git push", options);
  assertNotice(result, "the branch of the push is not known", "matching");
});

test("the branch is the one of the command, not the one of the session (AC-DEV-006.4)", () => {
  const pulls = {
    head: { "feature/main": [pull("MERGED")], "feature/work": [pull("OPEN", 8)] },
  };
  for (const command of [`cd ${work} && git push`, `git -C ${work} push`]) {
    assertAllowed(push(command, { pulls }), command);
  }
  for (const command of [`cd ${main} && git push`, `git -C ${main} push`]) {
    const result = push(command, { pulls, cwd: work });
    assertBlocked(result, { branch: "feature/main", state: "merged" }, command);
  }
});

test("a branch that is the base of a pull request is left out (AC-DEV-006.4)", () => {
  const pulls = { ...everywhere(pull("MERGED")), base: ["other"] };
  const result = push("git push origin other", { pulls });
  assertAllowed(result, "base branch");
  assert.equal(result.gh.length, 1);
  assertBlocked(
    push("git push origin other a", { pulls }),
    { branch: "a", state: "merged" },
    "work branch"
  );
  const failed = push("git push origin other", { pulls, mode: "fail1" });
  assertNotice(failed, "gh failed", "the base query fails");
  assert.equal(failed.gh.length, 1);
});

test("an open pull request, or none that counts, does not deny (AC-DEV-006.4)", () => {
  const cases = {
    open: [pull("OPEN")],
    none: [],
    "used again": [pull("MERGED", 3), pull("OPEN", 9)],
    "an open one and a later merged one": [pull("OPEN", 3), pull("MERGED", 9)],
    "only from a fork": [
      pull("CLOSED", 5, {
        isCrossRepository: true,
      }),
    ],
    "only of another repository": [
      pull("CLOSED", 5, { url: "https://github.com/upstream/demo/pull/5" }),
    ],
  };
  for (const [label, pulls] of Object.entries(cases)) {
    const result = push("git push", { pulls: everywhere(...pulls) });
    assertAllowed(result, label);
    assert.equal(result.gh.length, 2, label);
  }
  assertAllowed(
    push("git push fork other", { pulls: everywhere(pull("CLOSED")) }),
    "a push to the fork"
  );
});

test("with several closed pull requests the message names the highest number", () => {
  const pulls = everywhere(
    pull("CLOSED", 4),
    pull("MERGED", 12),
    pull("CLOSED", 9),
    pull("OPEN", 20, { isCrossRepository: true })
  );
  assertBlocked(
    push("git push", { pulls }),
    { branch: "feature/main", number: 12, state: "merged" },
    "several"
  );
});

test("the remote comes from the configuration when the command has none", () => {
  const repository = createRepository(join(base, "remotes"), "other");
  const options = { cwd: repository, pulls: everywhere(pull("CLOSED")) };
  git(repository, "config", "branch.other.remote", "fork");
  assertAllowed(push("git push", options), "branch.other.remote");
  git(repository, "config", "remote.pushDefault", "origin");
  const expected = { branch: "other", state: "closed" };
  assertBlocked(push("git push", options), expected, "remote.pushDefault");
  git(repository, "config", "branch.other.pushRemote", "fork");
  assertAllowed(push("git push", options), "branch.other.pushRemote");
});

test("what does not push a branch never asks gh (AC-DEV-006.4)", () => {
  const pulls = everywhere(pull("CLOSED"));
  for (const command of [
    "git push origin --delete other",
    "git push -d origin other",
    "git push -fd origin other",
    "git push origin :other",
    "git push --tags",
    "git push origin --tags",
    "git push origin tag v1",
    "git push origin v1",
    "git push origin refs/tags/v1",
    "git push origin 'refs/heads/*'",
    "git push --all",
    "git push --branches origin",
    "git push --mirror",
    "git push --dry-run",
    "git push -n",
    'echo "git push"',
    "echo 'a && git push'",
    "git status",
    "git pull",
    "git pushx",
    "git stash push",
    "git log --grep push",
    "command -v git push",
    "true # && git push",
    "cat > notes.md <<EOF\nthen git push\ngit push\nEOF",
    "cat <<-'EOF'\n\tgit push\n\tEOF",
    'cat <<< "x; git push"',
  ]) {
    const result = push(command, { pulls });
    assertAllowed(result, command);
    assert.equal(result.gh.length, 0, command);
  }
  const detached = createRepository(join(base, "detached"), "other");
  git(detached, "checkout", "-q", "--detach");
  const result = push("git push", { pulls, cwd: detached });
  assertAllowed(result, "detached HEAD");
  assert.equal(result.gh.length, 0);
});

test("when gh cannot answer, the push goes on and the agent knows (AC-DEV-006.4)", () => {
  const pulls = everywhere(pull("CLOSED"));
  assertNotice(
    push("git push", { pulls, path: withoutGh }),
    "gh is not installed",
    "without gh"
  );
  for (const mode of ["fail1", "fail4"]) {
    assertNotice(push("git push", { mode }), "gh failed", mode);
  }
  assertNotice(
    push("git push", { mode: "garbage" }),
    "gh returned something unexpected",
    "garbage"
  );
  assertNotice(
    push("git push", { pulls: everywhere(pull("DRAFTED")) }),
    "gh returned something unexpected",
    "another state"
  );
  assertNotice(
    push("git push", {
      pulls: everywhere(
        ...Array.from({ length: 100 }, (_, index) => pull("CLOSED", index + 1))
      ),
    }),
    "gh returned something unexpected",
    "a list that may be cut"
  );
  const slow = push("git push", {
    mode: "slow",
    env: { FORJA_PUSH_GUARD_TIMEOUT_MS: "500" },
  });
  assertNotice(slow, "gh did not answer in time", "slow");
  assert.ok(slow.elapsed < 5000, `took ${slow.elapsed} ms`);
});

test("when the directory or the branch is not known, the push goes on (AC-DEV-006.4)", () => {
  const pulls = everywhere(pull("CLOSED"));
  const directory = "the directory of the push is not known";
  const branch = "the branch of the push is not known";
  for (const [command, reason] of [
    ['cd "$X" && git push', directory],
    ["cd $(git rev-parse --show-toplevel) && git push", directory],
    ["cd wor* && git push", directory],
    ["cd - && git push", directory],
    ["cd missing && git push", directory],
    [`pushd ${work} && git push`, directory],
    ['git -C "$X" push', directory],
    [`git --git-dir=${work}/.git push`, directory],
    [`git --git-dir ${work}/.git push origin other`, directory],
    [`GIT_DIR=${work}/.git git push`, directory],
    [`export GIT_DIR=${work}/.git; git push`, directory],
    ["git checkout y && git push", branch],
    ["git switch -c y && git push -u origin HEAD", branch],
    ["git branch -m y; git push", branch],
    ["gh pr checkout 5 && git push", branch],
    ['git push origin "$BRANCH"', branch],
    ["git push origin HEAD:$(cat name)", branch],
    ["git push $ARGS", branch],
    ['git push && echo "not closed', "the command could not be read"],
    ['git push "$REMOTE" other', "the repository of the push is not known"],
    ["git push nowhere other", "the repository of the push is not known"],
  ]) {
    assertNotice(push(command, { pulls }), reason, command);
  }
  assertNotice(push("git push", { pulls, cwd: plain }), branch, "not a repository");
  assertNotice(
    push("git push", { pulls, cwd: join(base, "missing") }),
    directory,
    "a session directory that does not exist"
  );
  assertAllowed(push('echo "not closed', { pulls }), "unreadable, not a push");
});

test("at most three branches are checked in a command", () => {
  const result = push("git push origin a b c d");
  assertNotice(result, "too many refspecs", "four branches");
  assert.match(result.stdout, /branch \\"d\\"/);
  assert.equal(result.gh.length, 6);
  assertAllowed(push("git push origin a b c"), "three branches");
});

test("a push that is denied wins over one that could not be checked", () => {
  assertBlocked(
    push('git push origin "$X"; git push origin other', {
      pulls: everywhere(pull("CLOSED")),
    }),
    { branch: "other", state: "closed" },
    "both"
  );
});

test("unreadable input is an error that does not deny; without a command there is no output", () => {
  assert.equal(push("", { input: "not json" }).status, 1);
  assertAllowed(push("", { input: "{}" }), "no tool_input");
  assertAllowed(
    push("", { input: '{"tool_input":{"command":["git push"]}}' }),
    "command is not text"
  );
});

test("the message gives the rule and tells the agent to stop (AC-DEV-006.5)", () => {
  const { stderr } = push("git push", { pulls: everywhere(pull("CLOSED")) });
  assert.match(stderr, /rule I5/);
  assert.match(stderr, /pull request #7 is closed/);
  assert.match(stderr, /Stop and tell the developer/);
  assert.doesNotMatch(stderr, /--no-verify|on purpose/);
});

test("the brake is declared for Bash and PowerShell with a timeout of 15 seconds", () => {
  const entry = readJson("src/hooks/hooks.json").hooks.PreToolUse.find(
    ({ matcher }) => matcher === "Bash|PowerShell"
  );
  const hook = entry.hooks.find(({ command }) => command.includes("push-guard.mjs"));
  assert.equal(hook.timeout, 15);
});
