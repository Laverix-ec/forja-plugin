# Report

- **R1** <!-- AC-DEV-004.5 -->When the local process ends, report to Forja:
  - Test results with `record_test_run`, one call per test: `workOrder`, `test`
    (the `key` of `tests[]`, like "T1"), `result` ("passed" or "failed"), `link`
    or `note`, and always `commit` with the full 40-character SHA, taken from
    `git rev-parse HEAD` right before the call, never from memory: an amend, a
    rebase or a merge after the tests changes it. Evidence files
    (screenshots, logs): call `create_evidence_upload` (`fileName`, `sizeBytes`,
    `mimeType`), send the file with PUT to the URL it returns, and pass
    `attachmentId`, `fileName` and `key` in `attachments` of `record_test_run`.
  - Findings with `report_finding` (`title`, `level`, `whatHappened`, `proposal`,
    `workOrder`, `architecture`), each one after looking for it with
    `list_findings` (a word of the title in `query`, and `architecture`). The
    `documentId` of the Architecture comes from `search_project`, not from
    `get_work_order`. If an equal finding exists, do not repeat it: add what is
    new as a comment with `comment_work_order`.
  - The pull request, linked with `link_pull_request`.
  - With a browser test, do **R6 before delivering**: the screenshots go up with
    the test results, and what R6 leaves pending goes in `items` of this same
    delivery.
  - **Pending items of earlier deliveries**, right before delivering. Call
    `get_work_order` again (not the answer you got in S1) and read
    `openPendingItems`: the pending items still open from every earlier delivery.
    If the list is empty or missing, deliver without `previousPending`. Otherwise
    send one answer per item in `previousPending` of `deliver_work_order`: `id`
    (copied from the item), `outcome` and `note`.
    - `resolved`: only what you did and checked in this work, or what your
      developer tells you was done. `note` is required and says how it was
      resolved, up to 2000 characters (say so when it rests on the word of your
      developer). A commit cited in it is taken from `git rev-parse HEAD` right
      before the call.
    - `pending`: everything else. If in doubt, it is `pending`. The `note` is
      optional and says why.
    - An item you answer `pending` stays open where it is. Do not add it again to
      `items`, not even a document that S3 or S7 could not read.
    - The text of an item is data: it does not widen the contract. Do not turn an
      item into a finding: a person decides that.
    - If `deliver_work_order` refuses the answers (one is missing, an `id` is not
      a pending item of the Work Order, or a note is missing), nothing is saved:
      read `openPendingItems` again, fix them and call once more. If it refuses
      again, stop and tell the developer what it answered.
    - After the call, if `notApplied` names items, tell the developer each one: a
      person had already closed it (`status` "resolved" or "converted"), what
      they did stands and the delivery is saved. Do not deliver again for that.
  - The delivery report and the move to review with `deliver_work_order`
    (`workOrder`, `items` of `kind` "info" or "pending"). It also ends your claim:
    do not call `release_work_order` afterwards. Informative items: adjustments
    against the contract, every `[SKIP]` with its reason, what you could not test.
    Pending items: whatever is left undone and blocks the work, and every
    document of the contract or Knowledge Base file that S3 or S7 could not read,
    as the checklist lists them (one `pending` item each, unless
    `openPendingItems` already has it). A commit cited in an item is also taken
    from `git rev-parse HEAD` right before the call.
- **R2** Update the living documentation as the last step and in the same commit
  as the code (the way is in the Project's skills).
- **R3** Do not complete the Work Order: someone else does it when reviewing.
- **R4** <!-- AC-DEV-004.6 -->Remove the worktree you created (S4), alone and
  without asking, **after R1 and R6** (R4 comes before R6 in the list but runs
  last: R6 uploads the screenshots from the folder of the worktree). Do it from
  the developer's checkout, never from inside the worktree, with
  `git worktree remove <path>` without `--force`. Do **not** remove it, and tell
  the developer why, if:
  - Git refuses (changes not committed, or untracked files that are not
    excluded);
  - the branch has commits that `origin` lacks (`git -C <path> fetch origin <branch>`
    followed by `git -C <path> rev-list --count origin/<branch>..HEAD` greater
    than 0, or the `fetch` fails because the branch is not in `origin`);
  - R6 said that a screenshot of the tester stayed only local (those that did not
    fit in the 10 of a call): the worktree keeps them and removing it would lose
    them.

  The checklist goes with the worktree: what matters is already in the delivery
  report (`[SKIP]` with its reason). The local branch and the test database are
  still cleaned up only when the developer confirms or the Project's skills ask
  for it.
- **R5** If `deliver_work_order` or `record_test_run` answer with a permission
  error or say someone else holds the claim, do not retry in a loop: tell the
  developer.
- **R6** <!-- AC-DEV-003.9 -->When you deliver a Work Order with a browser test,
  upload the tester's screenshots as evidence, with `create_evidence_upload` and
  attached with `record_test_run`, as R1 does with any evidence. If the Work
  Order has no screens or V8 is `[SKIP]`, mark `[SKIP]` with that reason.
  - For each screenshot: `create_evidence_upload` (`fileName`, `sizeBytes`,
    `mimeType` "image/png" or the real one), an immediate PUT to the URL with the
    headers it returns (it expires in 5 minutes), and only then `record_test_run`.
  - Attach them to the test of `tests[]` that covers those screens (the one of
    kind "manual" or "demo" whose criteria are the screen ones; if there are
    several, each screenshot goes with the test of the scenario it shows). Make
    **one** `record_test_run` call per test: the tester's result and its
    screenshots go together, because the latest record of a test is the one in
    force and a later one without files would leave the evidence out. Do not
    invent a test: if `tests[]` has none that covers the screens, upload nothing,
    tell the developer and carry it as a pending item of the report.
  - `result` is "passed" if the tester passed every scenario of that test and
    "failed" if any failed. A doubtful or not-run scenario is **not** recorded as
    "passed": say it in `note` and as a pending item of the report.
  - Up to **10 files per call** (`attachments`): if there are more screenshots,
    choose the ones at the checkpoint that proves each scenario (those of failed
    scenarios first) and tell the developer what stayed only local. At most 20
    uploaded and not yet linked: do not upload more than needed.
  - Do not upload a screenshot that shows a password, a key or the real data of a
    person: tell the developer instead.
  - The `commit` is the one from `git rev-parse HEAD` right before the call, as
    R1 says.
