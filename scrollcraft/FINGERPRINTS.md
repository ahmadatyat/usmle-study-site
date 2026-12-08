# Fingerprints

Every site you build with **scroll-craft** gets one row here, appended after it
ships. The registry exists so your next build can prove it is a different page
rather than a re-skin of one you already made.

This file is **yours**. It starts empty on purpose: the gate is about not
repeating *yourself*, so it has nothing to say until you have built something.

The rules and the gate live in the skill's
`references/uniqueness.md`. Short version:

**A new build must differ from EVERY row below on at least 4 of the 6
dimensions.** Four against each row individually, not four on average across the
table. If a planned build fails, change the plan. Never edit a row to make room
for it.

The six dimensions are: **grammar**, **nav treatment**, **hero device**,
**act-sequence shape**, **close pattern**, **signature move**.

Dimension 6 is free, because a signature move is unique by definition. So the
gate really asks for three more out of the remaining five, and a build that
changes only grammar and world will fail it.

---

## The registry

| Build | Grammar | Nav treatment | Hero device | Act-sequence shape | Close pattern | Signature move | World | Port |
|---|---|---|---|---|---|---|---|---|

*(empty: your first build has nothing to clear, so build whatever the interview
points at. From the second onwards, this table is the constraint.)*

---

## What is taken

Add a bullet here whenever a build claims something a later build should avoid
reusing: a grammar, a nav treatment, a close pattern, a signature move, an
act-count-and-length band. The shared columns are what the next build inherits
as a constraint, so writing them down is the whole point.

Nothing is taken yet.

---

## Appending a row

After shipping, add one line to the table and one bullet to **What is taken** if
the build claimed something new. Fill every column. Say what the build shares
with existing rows.

Rows are append-only. A build that has been superseded stays in the table,
because the space it occupies is still occupied.

---

## Worked example

The skill's author kept a registry of twelve builds across eight page grammars.
If you want to see what a filled-in table looks like, and which shapes tend to
collide, read `EXAMPLES.md` in the scroll-craft repository. Treat it as
illustration only: those rows are somebody else's builds and they do **not**
constrain yours.

## Registry

| Build | Grammar | Nav | Hero device | Act sequence | Close | Signature move | World |
|---|---|---|---|---|---|---|---|
| fine-focus | Filmic one-shot | Fixed minimal bar, wordmark + CTA | 3D-tilted glass slide on a lightbox, layered planes, headline lead-anchored | parallax-pin, pin+kinetic, flow (hush), reveal(iris)+shader peak, pan (2 rows), flow, pin close; 7 acts | Pinned slide at rest, spotlight + magnet CTA | Microscope that sharpens only when scrolling stops | Dark pathology lab, procedural H&E |
| contents | Chaptered editorial | No bar: margin running head + highlighter thumb tab | Typographic title page, tissue sheet lifting off | parallax, flow, pin+custom pour (peak), count, reveal+parallax, flow; 6 chapters ~9vh | Dark colophon, CTA as running text | Contents dot leaders (1 dot per task) pour into a year calendar | Paper, graphite, highlighter |
| day-off | Live surface | App chrome: sidebar + status bar (tab bar on phones) | Real app panels exploded in 3D, flattening on scroll | parallax, pin+live total, pan weeks, pin+cascade (peak), flow, reveal+count, form; 7 states | Real date input, first setup step | Rest-day cascade re-runs a scheduler, chips domino forward | Clinical teal product UI |

Shared: fine-focus and contents both use parallax heroes; day-off and fine-focus both run 7 acts with a pan before/after the peak.
