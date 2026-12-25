# Little Care

A private, Android-first medicine reminder PWA for Lakshu. The goal is to make remembering her own scheduled medicines feel simple and caring.

**Current state: Phase 6 final local-app audit and refinement.** Add, edit, delete and locally save medicines, mark individual due occurrences taken, and use the one-follow-up reminder engine. The foreground schedule refreshes every second. The built app supports standalone installation, an offline shell and opt-in device notification testing. Open the header bell (or Install & notifications) to pause/resume medicine notifications; preference persists locally and elapsed muted reminders are not replayed. Development-only simulation is available at `/?simulator=1`. Real background push, accounts, production security and cloud data remain deferred until Phase 7.

```sh
npm install
npm run dev
npm run lint
npm run test
npm run build
```

Requires Node.js 22.18+ (22.18+ on the 22 line, or 24+ recommended). No credentials needed. Read [the project plan](docs/PROJECT_PLAN.md) and [progress](docs/PROGRESS.md) before starting work. Each next phase requires Ankit's explicit approval.

To test PWA installation/offline/notification setup, run `npm run build` then `npm run preview`. Open the preview URL (normally http://localhost:4173), and choose **Install & notifications**. Service workers are intentionally disabled during Vite development.
