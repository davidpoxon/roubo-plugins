# CLAUDE.md

This file holds two things: what to do before a push, and how a `product-dev:deliver-next` run publishes and merges its layers in this repository. For each other rule of `roubo-plugins`, the `CLAUDE.md` of the meta-repository `davidpoxon/roubo-development` is the authority: the commits, the prose and a stack outside a `deliver-next` run. That repository holds this one as a submodule, so its file is one folder above the root of this repository. In a worktree in another place, read it with `gh`.

## Before you push

No hook checks these steps.

1. Run `npm run build`, `npm run lint`, `npm run lint:manifest-defaults`, `npm run typecheck` and `npm run format:check`, and the tests that cover your change.
2. Get a review of the diff against its issue from a fresh reviewer that did not write the change, for example with `/code-review`. Fix each finding that is correct.
3. After a new commit, get a review of the new changes only. A rebase that does not change the diff needs no new review.
4. When a finding is about a layer below yours, do not fix it in your layer. Report it, and push your layer.

## Stacked pull requests in a `deliver-next` run

The kernel decides what a layer builds on and when it moves. The coder makes the GitHub stack, and the operator merges it.

### Publish a layer

Each brief gives the stack position of its unit. For each position, first do these steps:

1. Push your own branch only, after its review.
2. Open the pull request, ready and not draft, with the base that the brief names. Give it a conventional title, such as `fix(codex): keep the sandbox flag`. The title becomes the subject of the squash commit, and `gh stack link` makes a title from the branch name when it opens the pull request itself.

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

  When the command prints nothing, make the stack on the base of the stack that the brief names. Give each open layer in order, from the one whose base is that branch up to yours. `gh pr view <number> --json baseRefName` shows the base of a layer. When the layer below stands on the base of the stack, the list is only that layer and yours:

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

When a link fails, do not try another stack command. Make sure that your pull request still has the base that the brief names. The unit is then complete without the link. Report the words of the failure as a finding with the severity `low`.

`gh stack link` is the only stack command of a `deliver-next` run. Run no other `gh stack` command, also when the `gh-stack` skill tells you to.

### Merge a stack

No agent merges. The merge notice of the kernel names the highest layer to merge from. The operator runs `/review-gate:merge-stack` for the pull request of that layer, and then runs the command that it prints. That command merges the ready layers from the lowest one up. An app writes the commits of a layer, so the command must hold `--signoff`: the maintainer gives the DCO sign-off in each squash commit (see [CONTRIBUTING.md](./CONTRIBUTING.md)).
