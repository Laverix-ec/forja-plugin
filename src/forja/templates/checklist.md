# Checklist of WO-N

Copy this file to `.forja/WO-N/checklist.md` and replace `WO-N`. Every step ends
as `[x]` (done) or `[SKIP] <reason in one line>`. Do not deliver with steps left
as `[ ]`. Each `[SKIP]` goes to the delivery report as an informative item.

## start
- [ ] S1 Read the Work Order and its contract
- [ ] S2 Check that this checkout is the repository of the Work Order
- [ ] S3 Read the Project skills and the documents of the contract, whole
- [ ] S4 Create the worktree of the Work Order, and .forja/WO-N/ and this checklist in it
- [ ] S5 Prepare the worktree: environment file, dependencies and test database
- [ ] S6 Check the contract against the code of the worktree
- [ ] S7 Take the Work Order, create the branch in the worktree and read the Knowledge Base files it mentions
- [ ] S8 Tell the developer about overlaps with other Work Orders
- [ ] S9 One Work Order at a time

## execute
- [ ] E1 Follow the Plan in order
- [ ] E2 Keep this checklist up to date
- [ ] E3 Stop and escalate on a stop condition
- [ ] E4 Note adjustments against the contract
- [ ] E5 Start a Fix with the failing test

## verify
- [ ] V1 Verify by rounds
- [ ] V2 Commits and pushes depend on the verification
- [ ] V3 Run the tests of the contract
- [ ] V4 Check your own screens in a browser
- [ ] V5 Review your own work by dimensions
- [ ] V6 Say which test data could not be guessed
- [ ] V7 Run again the tests of anything changed after the verification
- [ ] V8 Have a tester run the browser acceptance test, not you
- [ ] V9 Show the tester's result to the developer before delivering

## integrate
- [ ] I1 Bring the branch up to date and verify again
- [ ] I2 Keep both sides of shared registries
- [ ] I3 Renumber your own numbering conflicts
- [ ] I4 Stop on conflicts outside the scope
- [ ] I5 Check the pull request is still open before pushing
- [ ] I6 Open and link the pull request

## report
- [ ] R1 Report tests, delivery, findings and pull request to Forja, marking the findings you fixed and answering for the earlier pending items
- [ ] R2 Update the living documentation
- [ ] R3 Do not complete the Work Order
- [ ] R4 Remove the worktree if it is clean and pushed, and clean up the rest
- [ ] R5 On permission or claim errors, do not retry in a loop
- [ ] R6 Upload the tester's screenshots as evidence
