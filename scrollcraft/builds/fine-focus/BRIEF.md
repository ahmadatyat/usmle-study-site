# Draft 1: Fine Focus

**Self-authored under explicit creative delegation.** The owner asked for "3 drafts", a "$10K website" scroll
feel, USMLE Step 1 themed, and said "I don't know" to most specifics. No interview answers are quoted;
everything below is an authored decision unless marked as the owner's words.

Owner's words that matter: "I want it to be 3D", "really super nice", "related to the USMLE and step 1".
Owner's explicit dislike: the previous Z-Anatomy thorax hero (`/anatomy/thorax.*`) was "super ugly".
**Do not use any file from `/anatomy/`. No literal anatomy mesh anywhere.**

Facts: see `../FACTS.md`. Only those claims.

## The eight topics (authored)
1. Vibe: dark, clinical, cinematic, precise. References: a pathology lab at night, a microscope eyepiece, Apple product pages' object-under-your-hand feel.
2. Journey: a glass slide on a lightbox, the weight of the syllabus, a quiet moment, dive into the slide under the microscope, the range of subjects, one real task, a calm close.
3. Energy: calm open, rising pressure, a deliberate hush, the loudest moment is the dive, then calmer.
4. Feeling: see curve. The one moment: the slide only comes into focus when you stop scrolling.
5. The thing no site does: a microscope that focuses only when your hand is still.
6. Range: premium-minimal dark, cinematic.
7. Structure: distinct scenes in one arc (filmic one-shot grammar).
8. Assets: none supplied. Everything is code: WebGL/canvas shader for tissue, CSS/SVG for glass and lightbox.

## Grammar: filmic one-shot
Why: the owner's reference ("$10K website" videos) is this genre, and the argument is linear. Drafts 2 and 3
take chaptered editorial and live surface. Continuous world needs pre-rendered video legs; gallery needs 16
matched objects; split stage has no honest two-sided argument; typographic poster drops the 3D feel;
rhythmic cutlist fights the calm the product sells.

## World and tokens
Dark pathology lab at night lit by a lightbox. H&E stain colours (eosin pink #E59AB8-ish, hematoxylin purple
#4B2E83-ish) live ONLY inside the glass slide / eyepiece, never as UI colours.
```
--sc-canvas #0B0E0F; --sc-surface #151A1C; --sc-ink #EEE7DA; --sc-ink-soft #A29E94;
--sc-accent #E5553B; --sc-accent-ink #160A07
Display: Archivo (use condensed widths via font-stretch if available), Text: Geist
```

## Hero: layered planes (no anatomy mesh)
| Plane | What | Motion |
|---|---|---|
| Far | dark wall + soft lightbox glow rectangle behind the slide, grain | 0.7x, slow scale 1 to 1.06 |
| Middle | headline, lead-anchored (left), readable on arrival | 1x, then recedes to ~0.96 as the slide passes in front |
| Subject | a 3D-tilted glass microscope slide (CSS 3D transform, real perspective) whose tissue section is a live WebGL/canvas render of stained lung tissue; frosted label end with handwritten-style label "Lung, H&E" | rotates in 3D (rotateX/rotateY ~ 20-35deg) with scroll, drifts right |
| Near | a cover-slip glare streak / second slide edge, 1px edge highlight | 1.3x upward |
| Atmosphere | dust motes in the lightbox beam (canvas) | independent slow drift |

## Journey, feeling curve, peak
| # | Beat | Feeling | Cause | Span (vh) |
|---|---|---|---|---|
| 1 | Hero | Awe | the slide turning in light under your hand | 2.2 |
| 2 | Weight | Pressure | syllabus size, one line at a time | 1.6 |
| 3 | Hush | Stillness | the slide label alone in the dark: "Pulmonology. 11 study tasks." | 0.8 (flow) |
| 4 | **PEAK: into the slide** | Wonder then focus | iris wipe into an eyepiece, tissue zooms 4x/10x/40x, sharp only when still | **3.6** |
| 5 | Range | Breadth | 16 subjects pan sideways (organ systems row, sciences row, opposite directions) | 2.2 |
| 6 | Clarity | Clarity | one real task with hours and resources | flow |
| 7 | Close | Resolve | the slide at rest under the lightbox, one button | 1.2 |

Peak sentence: "I scrolled into a microscope slide and it only came into focus when I stopped."
Tell-someone: "It's the site where the microscope only focuses when you stop scrolling."
Authored silence: beat 3 (Hush) is deliberately sparse.

## Score
| Beat | Device | Why |
|---|---|---|
| Hero | parallax planes + scroll-driven 3D tilt (pinned short) | object under your hand |
| Weight | pin + kinetic lines | hold the frame, let facts land |
| Hush | flow + in | silence before the peak |
| Peak | reveal (iris) + custom shader zoom + signature | organ becomes tissue: a change of state |
| Range | pan (two rows) | lateral reads as options |
| Clarity | flow + in | information, short |
| Close | pin + spotlight + magnet | page stops moving, starts responding |
drift: ground darkens toward #050607 at the peak, lifts at the close.

## Signature move: fine focus
Full-frame WebGL quad inside a circular eyepiece. Worley/Voronoi noise draws eosin-pink alveolar walls,
hematoxylin-purple nuclei, red blood cells in capillaries, white alveolar air spaces. Scroll progress inside
the peak zooms exponentially (stops labelled 4x, 10x, 40x on the rim; crossfade two noise scales so detail keeps
appearing). Scroll velocity blurs the field; ~260 ms of stillness eases it sharp. Once sharp, HTML labels draw
leader lines to anchor cells: "Type I pneumocyte", "Type II pneumocyte", "Alveolar macrophage". An SVG
fine-focus knob on the eyepiece rim rotates with blur and is a keyboard slider (role="slider"). Reduced motion:
sharp stills, labels visible, iris becomes crossfade. Must work on touch scroll.

## Copy
- H1: "The whole body, one study day at a time."
- Sub: "A USMLE Step 1 planner: choose subjects and resources, set your hours and rest days, and get a daily calendar."
- CTA: Build my study plan. Secondary: Explore as a guest.
- Weight: "16 subjects." / "197 study tasks." / "Videos, First Aid, question practice and flashcards, each with its own order." / "None of them knows your week."
- Hush: "Pulmonology. 11 study tasks."
- Peak: "Organ systems are places." / "Foundational sciences run beneath every one of them." Exit: "step1tasks plans both: 10 organ systems and 6 foundational sciences."
- Range lead: "Sixteen subjects, in your order." Cards: "Cardiovascular. Organ system. 20 study tasks." etc. Tail: "Choose your own sequence, then adjust it as you learn your pace."
- Clarity: "One task, everything attached." / "Endocrine, Task 1: Thyroid gland & disorders. About 2.5 hours with videos and First Aid reading. Question practice and flashcards stay linked to the same topic."
- Close: "A little progress, every day." + button + guest link + small print from FACTS.md.

Future slot (not built): the owner's skeleton-in-a-lab-coat figure would sit in the hero and close of this draft.
