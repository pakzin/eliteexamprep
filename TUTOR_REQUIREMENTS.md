# AI Tutor — requirements (from questionnaire, 2026-12-08)

User answers recorded verbatim in intent below. This doc is the
build brief for the tutor front end. It supersedes the earlier
partners'-scope note for the AI study assistant as far as the tutor
front end goes.

## Answers

1. **Tutor's main job: fully personalized preparation and assistance.**
   Not just Q&A and not just a study guide: the tutor personalizes
   the whole preparation — what to study, in what order, with help
   matched to the student's own mastery, mistakes, reviews and
   assignments.
2. **AI provider key: build the front end now, add the key later (2b).**
   No LLM key has been supplied. The chat must be wired to the
   server AI gateway and honestly off until a key is configured.
   Never fake AI answers with canned responses presented as
   understanding.
3. **Language: English only (3a).**
4. **Teacher visibility: deprioritized.** The user's answer
   reframed the question: the main thing is the working UI and how
   the user connects with preparation through AI. Teacher
   supervision views are NOT in this round; the student-facing
   tutor experience comes first.
5. **Exam setup: super admin only (5a).** Only the super admin
   sets up an institute's exams (via grants: qualification, board,
   subject). No institute self-serve exam setup in this round.
6. **Help policy depends on context (6):**
   - In a **quiz**: little or no hint. The quiz stays an honest
     assessment; the tutor does not give the answer away.
   - In a **lecture or notes**: full solution/explanation is fine.
     Teaching content may explain completely.
   - After a quiz is submitted/graded, explanations may be shown
     (existing quiz feedback behaviour).
7. **Time pressure (7): "a long way to create this, but less time
   to go."** Scope this round to the smallest working end-to-end
   tutor experience. Cut everything that is not the core student
   path. Speed over completeness; no new surfaces beyond the tutor
   tab and its connections to existing pages.

## Scope for this round (student-facing only)

- **Tutor tab** in the student app (grouped nav: under Learn or as
  its own main tab if it earns it — prefer a main tab only if the
  tab count stays calm; otherwise a prominent entry from Today).
- **Personalized preparation panel** (no LLM needed, computed from
  existing data): weakest topics, reviews due, overdue/ upcoming
  assignments, mistakes to revisit, and one clear "do this next"
  action that deep-links into study/practice. Scoped to the
  student's granted exams only (org grants: qualification + board
  + subject).
- **Tutor chat UI**, wired to the server AI gateway
  (`src/lib/ai-gateway.ts` pattern: server-side only, per-student
  daily rate limit, Zod validation, leak check so answer keys are
  never revealed). When no `AI_API_KEY` is configured, the chat
  states plainly that the tutor is not switched on for the
  institute yet and the rest of the tab still works. When a key
  exists, context sent to the gateway is limited to the student's
  granted content and the current study context; quiz answers are
  never included.
- **Context-aware help:** the tutor's behaviour follows rule 6 —
  inside quiz screens the AI hint affordance stays minimal/off;
  inside lecture/notes the tutor may explain fully and link the
  exact note/lecture/quiz it is talking about.
- **No teacher view, no org self-serve setup, no new schema
  version** in this round. Reuse: grants, mastery, review items,
  mistake log, assignments, learning-content documents, aiRequests
  logging.

## Out of scope (unchanged)

Exam simulation, revision planner, mock exam builder, video,
gamification, formula sheets, voice tutor, offline mode, payments,
broader AI mistake analysis beyond the narrow hint gateway,
Better Auth / Neon managed Auth, stack changes.

## Definition of done

Typecheck clean, Vitest green with exact counts (pure tutor logic
in `src/lib` with tests), production build clean, Playwright
journey for the tutor tab (guidance panel renders from seeded
data; chat shows the not-configured state without a key),
honest ITERATION_LOG.md section stating the LLM chat was NOT
exercised live (no key), no push without the user's approval.
