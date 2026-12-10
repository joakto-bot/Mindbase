---
name: code-review-checklist
description: Code review checklist for Mindbase projects. Use when the user asks for a code review, a review of changes, or a cleanup pass.
---

# Code review checklist

1. Settle the scope: `git diff HEAD` for changes since the last commit, otherwise the files named in the request.
2. Read PROJECT.md and run `memory_search` for the names of the changed modules: the review must respect earlier decisions.
3. Look for, in this order: logic bugs, missing error handling, security (input handling, secrets), performance, readability.
4. For every finding give file:line, what is wrong, a concrete failure scenario, and a proposed fix.
5. Do not report anything you cannot back with a failure scenario.
6. At the end write a memory note of type `problem` for every significant finding (memory_write), with a `relates_to` link to the module.
7. Reply with a table: priority, location, problem, fix.
