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

## "Web dev skills"

When the user says **"web dev skills"** (or "dev skills"), they mean the skills below plus
the UI skills above. Like the UI skills, pick the right ones yourself from the task. Don't
load them all at once: use the 2–4 that fit the current step, and use sub-agents per area for
big jobs.

### Plan before building
- `grill-me`: interview the user hard about a plan until it holds up
- `spec-driven-development`: write a spec before code
- `planning-and-task-breakdown`: turn a spec into small, ordered tasks
- `improve-codebase-architecture`: find deeper, cleaner module boundaries

### Build
- `api-and-interface-design`: API routes, contracts, errors, versioning
- `react-best-practices`: React/Next.js performance rules (Vercel)
- `vercel-composition-patterns` (folder `composition-patterns`): React component composition
- `web-design-guidelines`: Vercel's web interface guidelines review
- `frontend-design`: Anthropic's distinctive front-end design skill
- `supabase`, `supabase-postgres-best-practices`: database, auth, RLS
- `stripe-best-practices`: payments, subscriptions, webhooks (official Stripe)

### Test, debug, verify
- `test-driven-development`: red/green/refactor
- `systematic-debugging`: find the root cause before fixing
- `debugging-and-error-recovery`
- `verification-before-completion`: prove it works before saying "done"
- `webapp-testing`: Playwright testing of the running site
- `browser-testing-with-devtools`

### Review and quality
- `code-review-and-quality`
- `code-simplification`
- `differential-review`: security-focused diff review (Trail of Bits)

### Security
- `security-and-hardening`: OWASP-style hardening, auth, secrets, headers
- `supply-chain-risk-auditor`: audit npm dependencies (Trail of Bits; makes network calls to
  public vulnerability databases)
- `security-best-practices`

### Ship, operate, observe
- `ci-cd-and-automation`: GitHub Actions pipelines
- `git-workflow-and-versioning`
- `shipping-and-launch`: pre-launch checklist, rollout, rollback
- `observability-and-instrumentation`: logging, metrics, error tracking
- `vercel-optimize`: Vercel cost/performance audit (needs the Vercel CLI)
- `vercel:deployments-cicd` (Vercel plugin)
- `cloudflare`, `wrangler`: Cloudflare Workers/Pages, if used
- `performance`, `performance-optimization`, `core-web-vitals`

### Docs, SEO and growth
- `documentation-and-adrs`: READMEs, architecture decision records
- `seo-audit`, `seo`, `schema`, `site-architecture`
- `cro`: conversion-rate optimization
- `signup`, `onboarding`, `pricing`: signup flow, first-run experience, pricing page

AI integration is intentionally not planned for now. Don't add AI features unless asked.
