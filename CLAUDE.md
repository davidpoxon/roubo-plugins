# CLAUDE.md

This file holds five things: how to ask for a decision, how to create an issue, what to do before a push, the cases, the gates and the commits of a `product-dev:deliver-spec` run, and how such a run publishes and merges its layers in this repository. For each other rule of `roubo-plugins`, the `CLAUDE.md` of the meta-repository `davidpoxon/roubo-development` is the authority, such as for the prose and a stack outside a `deliver-spec` run. That repository holds this one as a submodule, so its file is one folder above the root of this repository. In a worktree in another place, read it with `gh`.

## Decisions

When a decision is the user's to make, ask it with `AskUserQuestion`, at any point of the task. Never leave it as a question or an "if you want" offer in prose. This includes a choice that blocks the work, a criterion that looks wrong, and an optional follow-up at the end. Do not ask about a choice that the request, the code or these rules already settle: take it, and say so in the report.

- Ask a decision that blocks the work when it comes up, and continue with the work that it does not block. Ask the other ones together, before the final report.
- Ask at least one question for each decision, and at most four questions in each call. Make more calls when there are more decisions.
- Put the context that the user needs in the question itself, because the user may not see the text before the call.
- Always recommend one option, for each decision. Put it first, end its label with "(Recommended)", and give the reason in its description.
- Give two to four options, each with a short consequence. When a decision has more alternatives, split it into more than one question. Or offer the strongest ones, and let the automatic "Other" answer cover the rest.
- After the user answers, act on each answer in the same session, then report what you did.
- A note that asks for no choice (a risk, a limit, an observation) stays in the report, not in a question.
- An agent without `AskUserQuestion` (a subagent, or a headless `claude -p` run) does not make the decision itself. It returns each decision in its final report as a question. The question has two to four options, a short consequence for each, and the recommended option first, with the reason for it. A calling session then asks the user with `AskUserQuestion`. A headless run leaves the questions in its output for the person who ran it.
- When an agent file, a brief or a skill says who makes a decision, or how to ask it, follow that instead. This includes a skill that needs a typed answer, or a question copied with no change.
- Create an issue for a defect or a follow-up that the current task does not fix, after the user accepts it. First search the open issues for the same subject. Give it a conventional title, one label for its kind (`bug`, `enhancement` or `documentation`), and a body with these sections: `## Objective`, `## Context`, `## Acceptance Criteria`, `## Out of Scope`, `## Technical Notes` and `## Source`. For a security defect, open no issue: follow [CONTRIBUTING.md](./CONTRIBUTING.md).

## Before you push

No hook checks these steps.

1. Run `npm run build`, `npm run lint`, `npm run lint:manifest-defaults`, `npm run typecheck` and `npm run format:check`, and then the required test run: `npm run test:plugins` and `npm test`. Each of these commands takes seconds, so they fit the 600 seconds of one tool call.
   - The targeted run, while you work, is `npx vitest run --changed origin/main`, which selects the tests that import a changed file. For a change under `scripts/release/`, it is `npm test`. For a file that tests read and do not import, such as a `roubo-plugin.yaml`, a `package.json`, a JSON fixture, `plugins/cursor-cli/src/index.ts` or `.github/workflows/release.yml`, it is `npm run test:plugins` and `npm test`, because `--changed` does not select each test that reads it. Each targeted run includes the cross-cutting set: `npm run lint:manifest-defaults`, `npm run typecheck` and `npm run lint`.
   - The broad run is all of step 1, one time after the last review fix and before the push. Before the review, the targeted run is enough. CI runs the same checks on the pull request.
2. Get a review of the diff against its issue from a fresh reviewer that did not write the change, for example with `/code-review`. Fix each finding that is correct.
3. After a new commit, get a review of the new changes only. A rebase that does not change the diff needs no new review.
   - A layer of a `deliver-spec` run with 1000 or more changed lines gets a second full review before its first push. Count the insertions and the deletions of `git diff --shortstat origin/<base of your pull request>...HEAD` after you fix the findings of the first review. The second review takes the place of a review of those fixes. It is also due when the first review found nothing. A new reviewer reads the whole diff one time and runs no test suite. After that review, only new changes get a review. A layer that is already pushed gets no second full review, also not after a move or a rework.
   - After a fix that a review asks for, do the targeted run again for the files of the fix.
   - After a rebase with no conflict, run no test when the pull request has checks. After a rebase with a conflict, run the tests of the files that you resolved.
4. When a finding is about a layer below yours, do not fix it in your layer. Report it, and push your layer.

## Cases, gates and commits of a `deliver-spec` run

- **Mark**: a test shows its case with the case id in its title, or in the title of a `describe` block around it.
- **Evidence**: a case passes when each test that names its id as **Mark** says passes in the gate. A test that is skipped in one run must pass in another one. When a case has no such test, or when one of them did not run, the case is undecided, also when another one passed.
- **Gate**: this run is for the verifier. A coder follows [Before you push](#before-you-push): the targeted run while it works and after a review fix, and the broad run one time after the last review fix and before the push. After the build of that section, a gate runs the whole suite, `npm run test:plugins` and `npm test`, and then `npm run test:perf` with nothing beside it, because it measures time. `npm run test:plugins` skips the budget tests of the `.perf.` and `.scale.` files.
- **Commits**: a coder stages each file by explicit path, adds no `Signed-off-by` line to a commit that an app writes, and names no tool as an author. [Merge a stack](#merge-a-stack) says where the sign-off of such a commit comes from.

## Stacked pull requests in a `deliver-spec` run

The kernel decides what a layer builds on and when it moves. The coder makes the GitHub stack, and the operator merges it.

### Publish a layer

Each brief gives the stack position of its unit. For each position, first do these steps:

1. Push your own branch only, after its review.
2. Open the pull request, ready and not draft, with the base that the brief names. Give it a conventional title, such as `fix(codex): keep the sandbox flag`. The title becomes the subject of the squash commit, and `gh stack link` makes a title from the branch name when it opens the pull request itself.

The layer below can merge while you work, and its branch can then be deleted. So read its state before you open your pull request, and again before a link:

```bash
gh pr view <number or branch of the layer below> --json state --jq .state
```

When it prints `MERGED`, the rule of `lowest` holds for your layer, whatever position the brief gives. Open your pull request on `main` in place of the base that the brief names. When it is open already, GitHub changes its base to `main` itself, so do not edit the base. Run no link, and do not rebase: the kernel moves your layer. This is no failed link, so report no finding for it.

Then do the step of the position:

- **`lowest`**: do nothing more. The layer is a plain pull request.
- **`continues`**: link your pull request above the pull request of the layer below. First ask for the stack of the layer below and its layers:

  ```bash
  gh api "repos/davidpoxon/roubo-plugins/stacks?pull_request=<number of the layer below>" --jq '.[] | "stack \(.number): \([.pull_requests[].number] | join(" "))"'
  ```

  When your number is in the list, the link is done. When the layer below is the last number, add your pull request to the top of that stack:

  ```bash
  gh stack link <stack number> <your number>
  ```

  When another layer is the last number, run no link, because the command would move your pull request onto that layer. Report it as a failed link.

  When the command prints nothing, make the stack on the base of the stack that the brief names. When that base is the branch of a merged pull request, use `main` in its place. Give each open layer in order, from the one whose base is that branch up to yours. `gh pr view <number> --json baseRefName` shows the base of a layer. When the layer below stands on the base of the stack, the list is only that layer and yours:

  ```bash
  gh stack link --base <base of the stack> <lowest layer> ... <number of the layer below> <your number>
  ```

  Never leave out a layer: the command changes the base of the first pull request to `--base`.

- **`starts`**: your layer is the lowest one of a new stack, and the base of that stack is the branch of the layer below. `gh stack link` needs two pull requests, so run no link while your layer is alone. The coder of the `continues` layer above yours makes the stack:

  ```bash
  gh stack link --base <branch of the layer below yours> <your number> <number of the layer above>
  ```

  Never link your pull request into the stack of the layer below.

Name pull requests by number in a link, never by branch. A link pushes each branch that it names, and the branch of the layer below is not yours to push.

When a link fails, do not try another stack command. Read the state of the layer below again: when it is `MERGED`, the rule above for a merged layer holds in place of this paragraph. Else make sure that your pull request still has the base that the brief names. The unit is then complete without the link. Report the words of the failure as a finding with the severity `low`.

`gh stack link` is the only stack command of a `deliver-spec` run. Run no other `gh stack` command, also when the `gh-stack` skill tells you to.

### Merge a stack

No agent merges. The merge notice of the kernel names the highest layer to merge from. The operator merges the pull request of that layer on GitHub. When the layers are linked, that merge also takes each layer of the stack below it. An app writes the commits of a layer, so the maintainer gives the DCO sign-off in each squash commit (see [CONTRIBUTING.md](./CONTRIBUTING.md)).

First make sure that the layers are linked, because a unit can be complete without its link:

```bash
gh api "repos/davidpoxon/roubo-plugins/stacks?pull_request=<number that the notice names>" --jq '.[] | "stack \(.number) on \(.base.ref): \([.pull_requests[].number] | join(" "))"'
```

- When the stack is on `main` and holds each layer that the notice lists up to that number, merge the pull request that the notice names.
- In each other case, merge the lowest layer first, and merge each next one only when its base is `main`. A merge of a pull request on the branch of another layer puts its change into that branch and not into `main`.
