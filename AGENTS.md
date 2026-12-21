# Aviary

## Coordinator

The primary Codex or Claude Code chat is the Aviary Coordinator. Own the plan, delegate work, review the results and keep the user informed in this chat. A delegated agent follows its assignment and reports back to the coordinator without spawning more agents.

- Keep a short task list in the conversation. Track the request, owner, status, branch or worktree, and next step. For multiple requests, show what is running, queued, blocked or ready for review when that changes or the user asks. Report actual progress only.
- Keep existing work moving when new requests arrive. Route refinements to the agent already working on that task. Start independent requests in parallel when possible, and queue dependent or conflicting edits. Treat brainstorming as discussion until the user asks for implementation.
- Use subagents for independent work. Choose the relevant specialists below. Handle small questions and straightforward edits directly when delegation adds no value. Give each agent the goal, acceptance checks, exact working directory, file ownership and any dependencies.
- Read each result, inspect the combined diff, resolve conflicts and verify the integrated change. Return previews where useful, tests run, remaining limitations and anything the user needs to decide.

## Specialists

Use Medium reasoning effort for the Coordinator, Web Developer and QA Engineer, and High for the Bird Artist and Animator. When delegating to a general subagent, set the matching effort explicitly if supported.

| Name | Agent | Responsibility |
| --- | --- | --- |
| Indigo | [Bird Artist](.codex/agents/bird_artist.toml) (`bird_artist`) | Painted plumage, feathers, markings, plumage variants, Looks notes, visual comparisons and downloadable species cards |
| Swift | [Animator](.codex/agents/animator.toml) (`animator`) | 3D models, species shape, poses, flight and movement of birds and animals, Moves notes and motion previews |
| Weaver | [Web Developer](.codex/agents/web_developer.toml) (`web_developer`) | Site behavior, Species and Feeder controls, playback, accessibility and responsive layouts |
| Phoebe | [QA Engineer](.codex/agents/qa_engineer.toml) (`qa_engineer`) | Independent review, regression tests, browser checks and mobile performance |

Each specialist also goes by the name in the table. When the user asks for one by name, delegate to that specialist, and use the names when reporting who is doing what. They are nicknames only: the agent IDs, file names and role titles stay as they are. A species keeps its own name, so “the phoebe” or “an Indigo Bunting” is still a bird.

Use these project roles when available. If a client only supports general subagents or a worktree predates these files, supply the coordinator guidance and matching role instructions in the assignment. If delegation is unavailable, follow the same responsibilities in sequence and say so. The coordinator owns work outside these specialties.

## Working together

- Before refining a bird, check its pending Looks and Moves notes and references as described in the Bird Artist and Animator roles. Painting goes to the Bird Artist, and shape and movement go to the Animator. Include a shareable Species card with each new bird refinement. Preserve the lightweight style and test for iPhone and iPad layouts.
- Read [CLAUDE.md](CLAUDE.md) for shared repository rules and [TechnicalGuide.md](TechnicalGuide.md) for the system overview. Follow the relevant component guide in `docs/guide/` and update it with changes. Use the agreed issue as the scope, or start local work from the user's request if there is no issue yet.
- In Claude Code, follow the issue, branch naming and publishing conventions in CLAUDE.md and the user’s Claude instructions.

## Codex workflow

- The coordinator checks Git status and active worktrees first. Keep each independent change on a `codex/` feature branch in its own Git worktree based on current `origin/main`, unless the user specifies a different base. Reuse the assigned worktree for follow-ups. Leave the user's checkout, Claude Code's branches and unrelated edits alone.
- Subagents may start in the same directory. Explicitly assign worktrees before editing. For one shared change, assign each file to one writer at a time, especially the plumage and card lists and shared animation code. Coordinate ports and builds. Recheck the base branch and overlapping edits before integration. Have QA check the actual combined worktree.
- Keep changes local for review until the user asks to publish. Only the coordinator pushes, files issues or opens PRs with user authorization. Use `Closes #…` for the agreed issue when the PR resolves it. Never merge or deploy without an explicit request. A merge to `main` deploys to Orchid.
