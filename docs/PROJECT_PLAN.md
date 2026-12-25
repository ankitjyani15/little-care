# Little Care — project plan

## Scope

Private mobile-first PWA for Lakshu: today/tomorrow schedules sorted by time, personalized greeting, daily progress, card states and empty states. Add/edit/delete medicines with daily, selected weekday or once recurrence and optional multiple times. Mark each occurrence independently. Initial reminder plus one automatic follow-up after ten minutes if not marked taken; optional snooze. Android install, offline shell, explicit notification permission and secure backend dispatch. No prescription or dosage advice, tracking, pharmacy, social features, rankings, reports to others, or conventional signup screen unless required. Device pairing and consent are still required for production.

## Phases and gates

| Phase | Work | Acceptance gate |
|---|---|---|
| 1 Foundation | Scaffold React/TypeScript/Vite/Tailwind/Lucide; types, service boundaries, tokens, lint/tests, docs | Runs locally; no credentials; documented architecture |
| 2 Homepage | Static fictional today/tomorrow cards, greeting, progress, all states, empty state, mobile components | Visually inspect 360/390/412px; no overflow; touch usability |
| 3 Management | Add/edit/delete sheet, validation, repeat options, multiple times, local persistence, calendar generation | CRUD and reload work; correct today/tomorrow; history preserved |
| 4 Reminder engine | Completion, occurrence status, initial/follow-up/snooze, templates, controllable clock and dev-only simulator | Deterministic tests, no duplicate jobs, taken cancels follow-up |
| 5 PWA | Original icon and maskable icon, manifest, offline shell, service worker, install hint, opt-in permissions, prepared push handlers | Supported Android installation, standalone and offline behavior; capability handling |
| 6 Audit | Visual refinement, accessibility, responsive, end-to-end demo, full regression and cleanup | Build/lint/type/tests pass, Android checklist, limitations documented |
| 7 Production | Credential checklist first; Supabase/RLS/private pairing, secure FCM, server scheduler, deployment and device test | Real authorized data, closed-app push under supported conditions, idempotency, secure secrets; no silent demo fallback |

After every phase update PROGRESS and TESTING, report results and stop until explicit approval. Phase 7 additionally requires verification of official provider documentation, quotas, costs and security; never commit credentials.

## Product requirements

- Header: Little Care heart, top-right add button; greeting varies by time, date and supportive text.
- Today: upcoming/due/taken/overdue; mark due/overdue occurrence taken; progress based on today's occurrences. Tomorrow: read-only lightweight list. All-done message: “That's all for today. Proud of you, Laado ❤️”.
- Add: name, time, every day/specific weekdays/once, optional extra times; validate blanks, duplicates and dates. Edit future schedules; confirm deletion, cancel future jobs, preserve history.
- Notifications: affectionate templates in a central config, initial “Lakshu ❤️” / “It's time to take your {medicine_name}.”; follow-up “Ladduu 🥺❤️” / “Please {medicine_name} lelo na. Apna khayal rakha kro ❤️”. Taken / Remind me in 10 min where supported, otherwise open relevant occurrence. Avoid pressure and never instruct extra doses.
- Default Asia/Kolkata; local dates and UTC instants carefully separated. Demo entries must be fictional and never seeded into production. Developer simulation panel must not appear in production.
- Privacy: explicit consent, scoped and expiring notification action authorization, RLS, private device access, safe revocation, no health data in URLs/logs, consider hidden lock-screen names.

### Phase 6 user refinement

Persistent app-level notification pause/resume is required. Show accessible state and clear re-enable, keep the medicine schedule and manual Taken active while paused, prevent replay of elapsed reminders, and preserve preference across reloads. Production scheduler must implement the same semantics with current profile/device authorization. Actual OS permission remains independent.
