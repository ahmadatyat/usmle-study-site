# Rules for all agents in this repo

This file lives in `.claude/` because each publish replaces every root file except `.claude/`. Claude Code reads it as this repo's rules.

## Approved drafts are built exactly (global rule, 2026-12-19)
When Ahmad approves a draft in HQ (a preview, sample, mockup, design, page, screen, text or anything else shown to him), the finished result must be that exact draft.
- Same layout, text, wording, colors, fonts, sizes, spacing, images, icons, order of items and behavior (what happens on click, tap, hover or scroll).
- No "improvements", no swaps, no reinterpretation, no extra parts, no dropped parts, no "close enough".
- The approved draft is the spec. The work order points to it (link or file + approval date). If no approved draft is linked, do not guess: stop and ask.
- If any part cannot be built exactly (technical limit, clash with existing code, missing asset, screen size), stop and ask HQ/Ahmad before changing anything. Never decide alone and explain afterwards.
- The report-back compares the built result with the approved draft side by side (screenshots at the same sizes) and lists every difference, even tiny ones. Any difference Ahmad did not approve means the order is NOT done.
- This rule applies to every repo, every work order and every agent (Claude Code, sub-agents, Codex), even if a work order forgets to repeat it.
