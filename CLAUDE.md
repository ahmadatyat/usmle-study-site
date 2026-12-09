# Notes for Claude

## "UI skills"

When the user says **"UI skills"** (for example "use the UI skills" or "use all UI skills"),
they mean every skill below, all installed in `.claude/skills/`. When the user just mentions
**UI** work, pick the most relevant skills from this list on your own and use them; the user
does not need to type `/skill-name`.

If a task calls for many of them, don't load all of them into one context. Group them by
job (build / typography / UX review / motion / accessibility / final review) and use
sub-agents with 1–3 skills each.

### Design principles and reviews (from wondelai/skills, MIT)
- `refactoring-ui`: visual hierarchy, spacing, color, depth
- `web-typography`: typeface choice, pairing, type scale, line height
- `ux-heuristics`: Nielsen/Krug usability audit
- `design-everyday-things`: affordances, signifiers, feedback, mental models
- `ios-hig-design`: Apple Human Interface Guidelines
- `microinteractions`: triggers, rules, feedback, loops and modes
- `top-design`: Awwwards-level immersive web experiences
- `lean-ux`: hypotheses and quick experiments
- `steve-jobs-design-review`: ruthless simplicity and focus review

### Building and styling UI
- `impeccable`
- `design-taste-frontend`
- `frontend-ui-engineering`
- `ui-ux-pro-max`
- `ui-styling`
- `design-system`
- `design`
- `emil-design-eng`
- `apple-design`
- `brand`
- `banner-design`
- `scroll-craft`
- `frontend-design:frontend-design` (plugin)

### Motion and interaction
- `animate`
- `choreograph`
- `gestures`
- `review-animations`
- `improve-animations`
- `find-animation-opportunities`
- `remove-animations`
- `animation-performance`
- `animation-vocabulary`
- `vercel-react-view-transitions`

### Quality, accessibility and robustness
- `accessibility`
- `accessibility-engineering`
- `break-ui`
- `fix-layout-shift`
