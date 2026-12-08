# Draft 2: Contents

**Self-authored under explicit creative delegation.** Owner asked for 3 drafts, "$10K website" feel,
USMLE Step 1 themed; said "I don't know" to most specifics. Everything below is an authored decision.
Owner disliked the earlier Z-Anatomy thorax hero: do not use `/anatomy/`. Do not use `/first-aid/` scans (copyright).

Facts: see `../FACTS.md`. Only those claims.

## The eight topics (authored)
1. Vibe: printed, precise, calm, a little delightful. References: a well-set textbook contents page, a highlighter on fresh paper, Swiss technical manuals.
2. Journey: a title page, the problem in prose, the contents page that turns into a calendar, a sentence you can edit, the pieces of one task, a colophon.
3. Energy: quiet open, quiet recognition, loud peak, playful, trustworthy, quiet close.
4. Feeling: see curve. One moment: the contents dots pour into the calendar.
5. No site does: the dot leaders of a table of contents are the data (one dot per task) and they become your calendar.
6. Range: editorial.
7. Structure: distinct chapters with hard cuts.
8. Assets: none. All CSS/SVG.

## Grammar: chaptered editorial
Step 1 is a reading culture (First Aid, page references, highlighters). Contents pages are native to print.
Forbids: full-bleed scrub hero, continuous drift gradient (hard ground change per chapter), pinned crossfade type acts,
spotlight, magnet, centred hero copy, media under type. No fixed bar: a running head in the margin (chapter title,
never a number) plus one highlighter thumb-tab sliding down the right edge (clickable to jump chapters).
"Sign in" is a plain text link in the running head.

## World and tokens
Cool uncoated paper, graphite ink, one fluorescent highlighter, SVG line diagrams. NOT cream-and-brass.
```
--sc-canvas #EEF0EC; --sc-surface #F8F9F6; --sc-ink #1C1F1E; --sc-ink-soft #545A57;
--sc-accent #E6F04B (highlighter: only a swipe BEHIND ink on paper; may be text colour on dark chapters);
--sc-accent-ink #1C1F1E
Dark chapters: ground #1C1F1E, ink #EEF0EC (restate `color` on the subtree, see taste.md).
Display + body: Newsreader (optical sizes). Data only: IBM Plex Mono (running heads, hours, task counts).
```

## Hero (title page; no media above the fold)
| Plane | What | Motion |
|---|---|---|
| Far | book block: stacked page edges bottom-right (CSS gradients), soft shadow | 0.85x |
| Middle | paper sheet with faint baseline grid, title large Newsreader, left-aligned | 1x |
| Subject | highlighter swipe under "study days" (SVG roughened edge, multiply), drawn L to R on load | with title |
| Near | translucent tissue (glassine) sheet printed with the subhead, overlapping bottom of title, headline still readable | lifts 1.3x with ~8deg curl and growing shadow |
| Atmosphere | raking-light gradient across the paper | shifts with scroll |

## Journey, feeling curve, peak
| # | Chapter | Feeling | Cause | Span |
|---|---|---|---|---|
| 1 | Title page | Anticipation | clean first page, tissue lifts | ~1.0 |
| 2 | Before the plan (dark) | Recognition | clinical-story epigraph, then dense prose on the mismatch between resources and your week | flow |
| 3 | **PEAK: Contents** | Wonder then relief | pinned two-page spread; 197 dots pour across the gutter into a year grid | **3.4** |
| 4 | Try the numbers | Play, agency | an editable sentence doing real arithmetic | flow |
| 5 | The pieces | Trust | a line drawing of one task and its four resources; caveats printed plainly | flow |
| 6 | Colophon (dark) | Quiet resolve | small type; the CTA is a sentence | short |
Total about 9 viewport-heights. The contents spread holds perfectly still for its first 15% (authored silence).

Peak sentence: "The dots in the table of contents fell off the page and became my calendar."
Tell-someone: "It's the site where the table of contents turns into your study calendar."

## Score
| Chapter | Device | Why |
|---|---|---|
| Title | parallax | depth from paper layers |
| Before | flow + in (stagger) | reading pace, quiet before peak |
| Contents | pin + custom pour | the one held frame, spent on the transformation |
| Try numbers | count (real values) + inline selects | real values only |
| Pieces | reveal at chapter edge + parallax inside the diagram column | chapter turn |
| Colophon | flow + in; highlighter draws under the CTA sentence | quiet ending |

## Signature move: the contents pour
Each contents row (16 real subjects) has a dot leader of exactly N dots (N = task count), spaced evenly so density
encodes the number. 197 dots total. In the pinned spread each dot gets its own window and flies in an arc across the
gutter into a year-at-a-glance grid (columns = weeks, rows = weekdays, Sundays shaded as rest days), one task per date
(the simple plan guests can save). As a row's dots leave, its leader empties. Measure positions after fonts load and on
resize; animate with transform only. Phones: spread stacks, grid goes vertical, dots fall downward. Reduced motion:
finished state side by side.

## Copy
- H1: "Your Step 1 study days, set in order."
- Sub (on tissue): "Choose subjects and resources, set your hours and rest days, and step1tasks places the tasks on your calendar."
- CTA: Build my study plan (underlined text link). Secondary: Explore as a guest.
- Before the plan, epigraph (written for this page, not an exam item): "A 34-year-old woman has weight loss, heat intolerance, a diffusely enlarged thyroid and proptosis." Body: "Questions arrive as stories. The reading behind this one sits in Endocrine, Task 1: Thyroid gland & disorders." / "Your videos, your First Aid and your question bank each keep their own order. Your week has one too, and there is no single duration that fits every student."
- Contents: heading "Contents", 16 real rows. After the pour: "One dot for each of the 197 tasks, placed one per date with Sundays off. Guests can save a plan like this in their browser."
- Try the numbers: "At [3 hours] a day with [videos and First Aid reading], the first three [Endocrine] tasks take about [3] study days." Lines: "Thyroid gland & disorders 2.5 h. Adrenal glands & disorders 2.5 h. The endocrine pancreas & diabetes 2.1 h." Caption: "Illustrative first-read estimates. Your saved plan also uses your edition, familiarity, resources and days off." Only make the hours selector live (1,2,3,4,6): days = ceil(7.1 / hours) study days, label honestly. Keep subject and resource fixed (shown as set text) since we only have real numbers for Endocrine with videos + First Aid.
- Pieces: "Every task keeps its pieces together: linked video lessons, First Aid references for your edition, UWorld question practice and Mnemosyne flashcards." / "Missing or unverified page mappings are labeled, so you can check them against your own book. Mark what you finish and your dashboard shows the next task."
- Colophon: "A little progress, every day." / "Build my study plan, or explore as a guest first." + small print from FACTS.md.
