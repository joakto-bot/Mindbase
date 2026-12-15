---
title: Rust PowerShell startup on Windows
type: problem
tags: [rust, windows, terminal]
created: 2026-12-15
updated: 2026-12-15
source: ai
---

During [[Rust editor isolation]] testing, the pseudoconsole opened but PowerShell never showed a prompt. ConPTY requested the inherited cursor location. A formatted write split the response across pipe writes and startup stalled. Sending a complete position report in one write restored the prompt. Test with a real calculation and wait for its result, since an echoed command alone does not demonstrate execution.
