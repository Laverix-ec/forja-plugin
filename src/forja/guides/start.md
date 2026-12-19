# Start a Work Order

Do this before changing any code. Mark each step in the checklist. You work each
Work Order in a worktree of its own, never in the developer's checkout (S4).

- **S1** Call `get_work_order` with `workOrder` ("WO-12" or "12"). Read the
  description, `executionContract`, the criteria (`requirements[].criteria[]`),
  the tests (`tests[]`: `key`, `testFile`, `status`, `lastRun`), `touches`, the
  `context`, the `repository` (`owner/name`, or `null`), the `claim` and the
  comments.
  <!-- AC-DEV-002.1 -->
  If `executionContract` is `null`, **do not implement it**. Tell the developer
  that the Work Order has no execution contract (Forja does not let anyone take
  it either) and stop.
- **S2** <!-- AC-DEV-002.7 -->Before going on, check that this checkout is the
  repository of the Work Order. This step creates and deletes nothing.
  - If `repository` is `null` or the field is missing, mark S2 as
    `[SKIP] no repository` and go on to S3.
  - Otherwise run `git remote get-url origin` in the checkout where the
    developer started you (only `origin`, no other remote). If the command fails
    (not a repository, or no `origin`), you cannot confirm it: do not take the
    Work Order, tell the developer and stop.
  - Normalize the result to `owner/name`: take what follows the host, without
    the leading slash, the trailing slash and the `.git` suffix. It works for
    HTTPS (also with credentials) and SSH. Never repeat credentials when you
    talk to the developer.
  - Compare it with `repository` ignoring case (the host is not compared). A
    fork has another owner, so it does not match.

  | `git remote get-url origin` | Normalized |
  |---|---|
  | `https://github.com/Acme/Widgets.git` | `Acme/Widgets` |
  | `https://user:secret@github.com/Acme/Widgets` | `Acme/Widgets` |
  | `git@github.com:Acme/Widgets.git` | `Acme/Widgets` |
  | `ssh://git@github.com/Acme/Widgets.git` | `Acme/Widgets` |
  | `https://github.com/acme/widgets.git` | `acme/widgets`, equal to `Acme/Widgets` ignoring case |

  If they do not match, **do not call `claim_work_order`** and do not create
  anything else. Tell the developer in one sentence which
  repository the Work Order belongs to (`repository`) and which one this
  checkout is (the `origin`, without credentials), and to open a checkout of
  that repository. Leave S2 as `[ ]` and **stop**.
- **S3** <!-- AC-DEV-002.2 -->Before touching code, read the whole contract and
  the Project's skills: call `list_skills` (General and Development always;
  pass `category` "task" too) and `read_skill` with `skill` for each one whose
  `triggerDescription` applies, and for each one whose `triggerDescription` is
  `null` (its "Use when" section is missing: read it to decide). At least read
  the Git and the verification ones.
- **S4** <!-- AC-DEV-002.8 --><!-- AC-DEV-002.9 -->Create the worktree of this
  Work Order, from `origin` and not from the state of the developer's checkout,
  and work only there. In the developer's checkout do not run `checkout`,
  `switch`, `reset`, `pull` or `stash`, and do not edit or delete anything: the
  only thing you touch is the shared repository data (the remote reference that
  `fetch` brings and the worktree metadata).
  1. <!-- AC-DEV-002.18 -->Choose the branch to start from, in this order:
     - The Work Order already has a branch in `origin` (another round after the
       review, or a resumed Work Order): `claim.branch` of `get_work_order` if
       `claim` is not `null` and `claim.byYou` is true; otherwise the name that
       the branch name rule of the Project's Git skill gives, confirmed with
       `git ls-remote --heads origin <branch>` (the output is not empty). That
       branch is the one to start from: tell the developer which branch you
       resume. If `get_work_order` shows a linked pull request (`pullRequests`)
       and you do not find the branch, **ask the developer** instead of starting
       from the base branch.
     - Otherwise, the base branch of the repository, from: the one that the
       "starting state" of the contract names (when it is a branch not yet
       integrated, that one and not the main one); the Git skill;
       `git symbolic-ref refs/remotes/origin/HEAD` (the output is
       `refs/remotes/origin/<base>`; if the command fails, go to the next
       source); asking the developer. No tool returns it.
  2. From the checkout, without entering the worktree, run
     `git fetch origin <branch>` and then
     `git worktree add --detach <path> origin/<branch>`. There is no local
     branch yet (S7 creates it), so a Work Order that stops before it is taken
     leaves no branch behind.
  3. The `<path>` is a sibling directory of the checkout:
     `<parent of the checkout>/<repository>-wo-<N>`, for example
     `/work/acme-app-wo-12`, where `<repository>` is the `name` of `repository`
     (`owner/name`) or, if it is `null`, the folder name of the checkout.
     It is never inside the checkout (it would show up as untracked content), unless the
     Project's skills say another path.
  4. <!-- AC-DEV-002.15 -->If something fails (the branch does not exist in
     `origin`, the path already exists, there is no network, a permission
     denies it), **stop**: tell the developer which command failed and why. Do
     not reuse or delete an existing path and do not go on in the developer's
     checkout. If it was a block, rule A2 applies.
  5. With the worktree created, everything that follows runs there (`git -C
     <path>` or with that working path). Create `.forja/WO-N/` in it, copy
     [the checklist](../templates/checklist.md) to `.forja/WO-N/checklist.md`,
     and make sure `.forja/` is excluded: if it is missing, add it to the file
     that `git rev-parse --git-path info/exclude` gives when run in the worktree
     (the `info/exclude` of the shared repository, never `.gitignore`). As the
     checklist is born here, mark S1, S2 and S3 with what happened (`[x]` or
     `[SKIP] <reason>`).
  6. Tell the developer the path of the worktree and the branch it started from.
- **S5** <!-- AC-DEV-002.11 --><!-- AC-DEV-002.12 --><!-- AC-DEV-002.13 --><!-- AC-DEV-002.14 --><!-- AC-DEV-002.19 -->Prepare
  the worktree. Three things, in it:
  1. Environment file: if the contract or the Project's skills say that the
     Project needs one to run (its name and where it goes), ask the developer to
     copy it to that exact path of the worktree and **wait** for the
     confirmation. You do not read it, do not copy it, do not check that it exists
     and do not list the environment files (rule A1). Do not run anything that
     needs it before the confirmation. If neither the contract nor the skills
     say it is needed, do not ask; if later a command fails for missing
     configuration, stop and tell the developer (rule A2).
  2. Dependencies: install the dependencies in the worktree with the command that the
     Project's skills or the contract give. If neither says it, ask the
     developer; do not guess it from the package manager you see.
  3. Test database: when the Project's tests use a database (the verification
     skill or the contract say it), **before running the suite** check that they
     use one of their own and not the developer's development one, with what
     the verification skill or the contract say about how to recognize it (which
     setting fixes the test database and what the own one is called). Do not
     deduce it by reading the environment file. If neither says it, ask the
     developer ("do the tests of this worktree use a database other than your
     development one?") and do not run the suite until the answer. If the
     answer or the check says they would use the development one, do not run the
     suite and tell the developer. Meanwhile S5 stays `[ ]`. If the tests use no
     database, mark that part `[x]` without asking.
- **S6** <!-- AC-DEV-002.3 --><!-- AC-DEV-002.4 --><!-- AC-DEV-002.10 -->Check the
  contract against the code of the worktree, never against the developer's
  checkout: the reference commit of its "starting state" and the files in its
  "read first" list.
  - If it does not match and the adjustment does not change the scope (moved
    files, renamed names, a newer commit), apply it and note it for the
    delivery report.
  - If the adjustment changes the scope (adds or removes a capability,
    contradicts a criterion), **stop** and ask with `comment_work_order`
    (`workOrder`, `body`). Do not continue.
- **S7** <!-- AC-DEV-002.5 -->Take the Work Order with `claim_work_order`
  (`workOrder` and `branch`; the paths it touches are already in Forja, no tool
  writes them). The branch name rule comes from the Git skill. The worktree is
  on a detached HEAD at `origin/<starting branch>`; create the branch there.
  - New branch: `git switch -c <branch>` in the worktree. If it fails because a
    local branch of that name already exists and `origin` does not have it,
    **stop** and tell the developer; do not overwrite it.
  - Resumed branch (S4 chose a branch of `origin`): if there is no local branch
    of that name, `git switch -c <branch> --track origin/<branch>`. If it exists
    and `git merge-base --is-ancestor <branch> origin/<branch>` exits 0 (it has
    nothing that `origin` lacks), `git switch -C <branch> --track
    origin/<branch>`. If it exists and it is not an ancestor (it has commits
    that `origin` lacks), **stop** and tell the developer.
  - This is the only step that changes a branch, and it is the one of the
    worktree.
- **S8** <!-- AC-DEV-002.6 -->If `claim_work_order` answers with `overlaps`
  (other taken Work Orders touching the same paths), **tell the developer before
  going on** and wait. If the developer decides not to continue, call
  `release_work_order` (`workOrder`).
- **S9** One Work Order at a time per agent; two in parallel only if
  independent. Each one already has its own worktree, and each one needs its
  own test database and port.
