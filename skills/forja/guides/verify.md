# Verify

- **V1** Verify by rounds: format what you touched, run the tests of what
  changed, and run **one** complete verification at the end. The concrete
  commands come from the Project's verification skill (`read_skill`).
- **V2** <!-- AC-DEV-003.3 -->A commit or a push that follows a verification
  **depends on its exit code**: `verify && commit`, or `if verify; then ...; fi`.
  Do not filter the output with `grep`, do not chain with `;`, and remember that
  the line after a heredoc is a new command, outside any `&&` chain. Never call a
  verification good by reading filtered output.
- **V3** Run the tests of the contract (`tests[]` of `get_work_order`) and keep
  each result to report it at the end (see [report](report.md)).
- **V4** If the Work Order has screens, open them yourself in a real browser as
  a check of your own work: the screen loads, with no console errors and no
  hydration errors, and say what you could not check. It is not the acceptance
  test and does not replace it: see V8.
- **V5** <!-- AC-DEV-003.4 -->When the implementation is finished and before
  delivering, review it with your own agents, by dimensions: acceptance
  criteria, Architecture, Project conventions, tests and build, what is visible,
  security. If your tool has subagents, use one per group of files; if not, one
  pass per dimension. The result goes to the delivery report as informative or
  pending items, not to a file of the repository.
- **V6** If verifying needs test data that cannot be guessed, say so in the
  report.
- **V7** <!-- AC-DEV-003.5 -->If the code changes after the complete verification
  of V1 (for example, to apply a review fix), run again the tests that the change
  affects before committing, and say in the delivery report what changed and what
  you ran again (an informative item, see [report](report.md)). It does not
  replace V2: the commit still depends on the exit code.
- **V8** <!-- AC-DEV-003.7 -->If the Work Order has no screens, mark `[SKIP] no screens`.
  If it has, **you, who implemented it, do not run the browser acceptance test**:
  another agent, the tester, runs it with its own browser. You do not lend it
  yours and you do not "run the scenario" for it.
  - What the tester receives: the `workOrder`, its contract (above all the
    scenarios of its "Verification"), its criteria, and the Project's skill for
    browser tests, which the tester reads with `read_skill`. Find it with
    `list_skills` (category Development): the one whose `triggerDescription` says
    it runs tests in a browser. If you read it in S3, it is still the tester's to
    apply, not yours. The tester receives nothing about how it was built: not your
    plan, your diff, your notes or your checklist.
  - Who the tester is: if your tool has subagents, a separate subagent (as in
    V5); if not, another session that the developer opens with that task, and you
    stop and wait for its result.
  - If the Project has no skill for browser tests: tell the developer, do not
    take the test as done, mark V8 as `[SKIP] no browser-test skill in the Project`
    and carry it to the delivery report as a pending item ("browser acceptance
    test not run").
  - If the tester reports a failed scenario, treat it as a failed test: fix it,
    verify again (V1) and ask the tester to repeat the scenarios that failed. You
    do not edit the tester's report.
- **V9** <!-- AC-DEV-003.8 -->When the tester finishes, and **before calling
  `deliver_work_order`**, show the developer in the chat the summary by scenario
  (passed, failed, doubtful or not run, as the skill marks them), where the
  screenshots and the report are, and everything the skill marks as a judgment
  for a person, and wait for the answer. Do not deliver until the developer has
  seen it. The report and the screenshots are where the Project's skill says; if
  it does not say, in `.forja/WO-N/browser-tests/` (outside Git, like the
  checklist). If there was no tester (V8 is `[SKIP]`), mark V9 `[SKIP]` with the
  same reason.
