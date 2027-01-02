<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Work Log Documentation Rules

- Maintain `docs/WORK_LOG.md` as the single ongoing work log for **Yash Yuvraj Chavan** (`Role: Software Development Intern`, `Project: Academic Calendar`).
- Immediately after completing any feature, bug fix, UI improvement, optimization, or merge conflict resolution, append a concise entry under the current `## YYYY-MM-DD` heading using this format:
  - `### Task NN — Task Name`
  - `- **Requirement:**` What was required.
  - `- **Implementation:**` How it was implemented (briefly mention important technical changes; no unnecessary code snippets).
  - `- **Files Modified:**` Relevant file names.
  - `- **Outcome:**` What functionality was achieved.
  - `- **Status:**` `Completed` / `In Progress` / `Pending Verification`.
- Keep entries chronological, short, and suitable for team lead and internship manager review.
- Record only Yash's verified contributions; never duplicate previously documented tasks, delete previous work history, or invent tasks, dates, or test results.

## Personal Git & Push Rules

- Never commit or push `Employee-Work-Documentation/` or `docs/` (including `docs/WORK_LOG.md` and all reports/docs inside `docs/`).
- Keep `Employee-Work-Documentation/` and `docs/` exclusions in `.git/info/exclude` only; never add them to the shared `.gitignore`.
- Keep updating `docs/WORK_LOG.md` locally while preserving local files if untracking (`git rm --cached`) is ever needed.
- Always inspect `git status`, `git diff --cached --name-only`, and `git log --stat @{u}..HEAD` (or `upstream/main..HEAD`) before every push; if any files from `docs/` or `Employee-Work-Documentation/` appear in staged files or outgoing commits, stop the push and inform the user immediately.
