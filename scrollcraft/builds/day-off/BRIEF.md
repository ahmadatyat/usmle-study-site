# Draft 3: Day Off

**Self-authored under explicit creative delegation.** Owner asked for 3 drafts, "$10K website" feel,
USMLE Step 1 themed; said "I don't know" to most specifics. Everything below is an authored decision.
Do not use `/anatomy/` (owner disliked it) or `/first-aid/` scans (copyright).

Facts: see `../FACTS.md`. Only those claims.

## The eight topics (authored)
1. Vibe: calm, clinical, capable, quietly impressive. References: a well-made calendar app, a hospital whiteboard at shift change, Linear-style product pages.
2. Journey: the app floating apart then settling, choose your setup, weeks fill, take a day off and watch everything adjust, today's one task, tick it, start.
3. Energy: curious open, building momentum, a relieved peak, calm, satisfied, ready.
4. Feeling: see curve. One moment: adding one rest day makes every later task step forward.
5. No site does: the landing page IS the planner, and taking a day off visibly re-flows your plan.
6. Range: dense, product-forward.
7. Structure: distinct states of one surface.
8. Assets: none. Real HTML, Lucide-style inline SVG icons.

## Grammar: live surface
The honest pitch is "watch what it does". Bans: marketing chrome, background photos, scrims, kinetic headline
stacks, huge display headings, scrub, spotlight, drift past two stops. Copy speaks in the app's idiom (labels, help
panel, status line). Honesty rule: every panel is operable markup computing from data arrays in the page, and the
status bar says "Sample plan, computed in your browser".

## World and tokens
The product refined: dense, calm, clinical teal (continues the live site's green family).
```
--sc-canvas #F2F5F4; --sc-surface #FFFFFF; --sc-ink #12201D; --sc-ink-soft #4E605B;
--sc-accent #0B7A63; --sc-accent-ink #F2FBF8
UI + headings: Instrument Sans. Data (hours, dates, task numbers): Geist Mono.
```
Nav = app chrome: left sidebar (step1tasks wordmark, Dashboard, Calendar, Subjects, Settings) that highlights the
current state and jumps when clicked; bottom status bar "Guest · Sample plan, computed in your browser". Phones: bottom tab bar.

## Hero: the app exploded into layers (real HTML)
| Plane | What | Motion |
|---|---|---|
| Far | month grid, dimmed, translateZ(-160px), slight blur | slowest |
| Middle | week lane with task chips | ~-60px |
| Subject | Today panel: "Thyroid gland & disorders · Endocrine, Task 1 · about 2.5 h", raised | front |
| Near | resource popover (Videos · First Aid reading · Question practice · Flashcards) overlapping the Today panel edge | +80px |
| Atmosphere | faint dot grid | least |
Help panel holds H1 + sub + CTA at app scale (~2.25rem). Stack starts tilted ~12deg and flattens into the working
surface as the first screen scrolls. Desktop pointer adds up to ~3deg of tilt (never the only way to see it).

## Journey, feeling curve, peak
| # | State | Feeling | Cause | Span |
|---|---|---|---|---|
| 1 | Hero | Curiosity | app floats apart, settles as you scroll | ~1.0 |
| 2 | Choose | Agency | four fields step into focus (subjects, resources, hours, rest days); task total answers | 2.0 pin |
| 3 | Fill | Momentum | weeks slide past sideways, filling with tasks sized by estimates | 2.0 pan |
| 4 | **PEAK: Day off** | Relief | "Thursday: something came up." one rest day, every later task steps forward | **3.0 pin** |
| 5 | Today | Calm | one task, its hours, its resources | flow |
| 6 | Progress | Satisfaction | tick it; the dashboard counts it | reveal |
| 7 | Close | Readiness | a real date field with a cursor in it | flow, last element |
Peak opens with ~15% stillness: calendar holds, only the status line speaks (authored silence).

Peak sentence: "I gave myself a day off and watched every task after it shuffle forward."
Tell-someone: "It's the site where you take a day off and the whole plan moves over for you."

## Score
| State | Device | Why |
|---|---|---|
| Hero | parallax (scroll-progress driven, not pinned) | depth resolving into the tool |
| Choose | pin + live total | surface holds while state advances |
| Fill | pan across weeks | lateral = timeline |
| Day off | pin + custom cascade | biggest change, most room |
| Today | flow + in | quiet after peak |
| Progress | reveal (route-change wipe) + count of real done tasks in the sample | change of state |
| Close | real form input | a tool ends as a tool |

## Signature move: the rest-day cascade
Every calendar day is a button. Making it a rest day re-runs a real scheduler in the page: walk tasks in order, pack
estimated minutes into study days at the chosen hours (split long tasks), skip weekly days off and rest dates. Then
FLIP-animate each chip from old to new position with a staggered domino delay (transform only, ease-out). Inside the
peak, crossing ~32% of scroll applies a default rest day (the visible Thursday); scrolling back removes it. Clicking
any other day does the same on demand. Status line is aria-live. Reduced motion: instant re-render plus brief
highlight of moved chips.

Data: Use real task names where you can find them in the repo (`/home/user/usmle-study-site/subjects/*/index.html`
list tasks per subject; check). Per-task hour estimates beyond the three Endocrine ones in FACTS.md are NOT known:
for the sample, use the three real Endocrine estimates and a clearly labelled sample estimate for the rest (e.g.
"sample estimate" in the help panel). Never present invented hours as the product's real numbers.

## Copy
- H1: "A Step 1 plan you can live with."
- Sub: "Pick subjects and resources, set daily hours and rest days. This sample plan runs in your browser."
- CTA: Build my study plan. Secondary: Explore as a guest.
- Choose: "Subjects: 16 selected · 197 tasks". Help: "Start with the subjects you need now, in the order you want." Fields: Resources (Videos, First Aid reading, Question practice, Flashcards) / Hours per study day (1,2,3,4,6) / Rest days.
- Fill: "Tasks land on your calendar in order, sized by their study estimates."
- Day off: status "Thursday: something came up." then "Rest day added. Every task after it moved one study day later." Help: "Take the day. The plan makes room."
- Today: "Today: Thyroid gland & disorders. Endocrine, Task 1. About 2.5 h with videos and First Aid reading." Help: "Study the next unfinished resource, then mark it complete."
- Progress: "Done. Your dashboard keeps the count." Small: "Task completion records work done, not mastery or exam readiness."
- Close: "When do you start?" date field + Build my study plan. Note: "Guests save a simple plan in this browser. An access code unlocks study tools."
