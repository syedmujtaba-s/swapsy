# Review rubric (vertical stack)

Score each section 1-5. Anything under 4 blocks the merge.

## 1. Code quality
- Smallest diff that solves the problem. No speculative abstractions, no dead code, no "for later" scaffolding.
- Reuses what the repo already has (helpers, types, patterns). Name the file it should have copied if it did not.
- Follows repo conventions: naming, folder layout, error handling, test style, commit style.
- Root cause fixed, not the symptom. Every caller of a changed function still works.
- Trust boundaries validated. No secrets in code, no injection, no data-loss path, no accessibility regressions.

## 2. Project vision  (updated 2026-12-23)
- What this product is for: a tiny VS Code extension that switches the Claude Code extension between several
  logged-in accounts from the status bar, one sign-in per account, installable from the VS Code Marketplace (publisher syedmujtaba-s), with the .vsix on GitHub Releases as a fallback.
- Non-negotiables: never deletes or overwrites a login folder; never opens login files and makes no network calls; never drops the user's other
  `claudeCode.environmentVariables`; no personal paths baked into the shipped package; works on a fresh install with no setup.
- Things we deliberately do NOT do: no dependencies or build step (plain extension.js); no login code of our own,
  Claude Code's Sign in screen does it.
- The change moves toward what the request wants, not just what it literally says.
- It does not add scope nobody asked for, and does not quietly narrow the scope that was asked for.

## 3. Behavior
- It actually runs. Evidence attached (test output, screenshot, log), not just a claim.
- Edge cases covered: empty input, failure path, concurrency, and the exact thing that was broken before.
- If user-facing: the full user flow works end to end in the real app, not just in unit tests.
- Performance did not regress on the hot path.
