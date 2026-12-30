# Changelog

## 0.7.0

- Guide `start`: once the Work Order is taken, read the Discoveries and working
  notes it mentions with `read_document`, and download with
  `create_source_download` the files that have to end up in the code, into the
  worktree, checking their size; the link is not written anywhere. If a
  Discovery or a note contradicts the contract, the contract wins and the
  developer is told (Forja WO-502).
- The plugin now needs 17 tools: `create_source_download` is added. It needs
  Forja 0.22.0 or later: with an older one, step 0 stops.

## 0.6.0

- Guide `report`: before delivering again, answer for each pending item still
  open from earlier deliveries (`openPendingItems`, `previousPending`), without
  repeating it, and tell the developer about the ones a person had already
  closed (Forja WO-463).
- Guide `report`: with a browser test, upload the screenshots (R6) before
  delivering, so what is left pending goes in the same delivery.
- Guide `report`: when the committed work fixes all of a finding, mark it with
  `mark_finding_fixed`, without being asked, and name it in the delivery report;
  a partial fix is reported and left open (Forja WO-482).
- The plugin now needs 16 tools: `mark_finding_fixed` is added. It needs Forja
  0.20.0 or later: with an older one, step 0 stops.

## 0.5.0

- Claude Code brake: `git push` is denied when the pull request of the branch is
  closed or merged; it is not denied when the state cannot be checked (rule I5,
  Forja WO-303).

## 0.4.0

The version stayed at 0.3.0 while these changes were merged, so a plugin already
installed at 0.3.0 may not have them. Update to get them all.

- Guides `verify` and `report`: the browser acceptance test of a Work Order with
  screens is run by a tester agent, other than the one that implemented it and
  with its own browser; the developer sees the result before delivery; the
  tester's screenshots are uploaded as evidence to the Work Order (Forja WO-301).
- Claude Code brakes (hooks/PreToolUse): deny reading secrets files with Read,
  Grep, Glob and shell commands, and pkill/pgrep with -f (Forja WO-302).
- Shell brake: a word ending in the key-file suffix is denied only if it has a
  path, starts with ~ or is a file in the working directory, so code such as
  event.key passes (Forja WO-343).
- Guides `start` and `report`: each Work Order is worked in a worktree of its own,
  created from `origin` (from its branch when it already has one), without
  changing the developer's branch or touching their changes; the developer copies
  the environment file, the agent installs the dependencies and checks that the
  tests use a database of their own before running them, `start` steps are
  renumbered S1 to S9, and `report` R4 removes the worktree when it is clean and
  pushed (Forja WO-454).
- Guide `start`: read each document of the Project that the contract names, whole,
  with `read_document`, and note as pending the ones that cannot be read; once the
  Work Order is taken, read the Knowledge Base files it mentions with
  `read_source`. The plugin now needs 15 tools: `read_document` and `read_source`
  are added (Forja WO-455).
- CI fails when what people install changes and the version does not go up.

## 0.3.0

- Guide `safety` (new): rules that apply at every step: do not read secrets
  files, do not get around a block, add files to a commit by exact path, stop
  only your own processes (Forja WO-300).
- Guide `verify` V7: run again the tests of what changed after the complete
  verification and say so in the delivery report.
- Guide `execute` E5: in a Fix, the first commit is the test that fails.

## 0.2.0

- Guide `start`: before taking a Work Order, compare its `repository` with the
  `origin` of the checkout; if they differ, do not take it and tell the
  developer where it goes (Forja WO-140). A Work Order without `repository`
  goes on as before.

## 0.1.1

- Guide `start`: a skill listed with `triggerDescription: null` (no "Use when"
  section in its current version, Forja WO-136) is read to decide whether it
  applies.

## 0.1.0

- First version: router skill `forja`, guides `start`, `execute`, `verify`,
  `integrate` and `report`, and the checklist.
- Manifests for Claude Code, Cursor and Codex generated from one source;
  Antigravity reads the same `skills/forja` folder.
- CI that validates manifests, links and traceability to the criteria.
- MIT license.
