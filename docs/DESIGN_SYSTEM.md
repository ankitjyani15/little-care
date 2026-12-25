# Design system

Warm, minimal, personal and feminine without a hospital/dashboard look. Mobile-first. Semantic CSS/Tailwind tokens in `src/styles/globals.css` are the source of truth.

| Token | Color |
|---|---|
| canvas | #FAF8F5 |
| brand / brand-dark | #B87F8B / #925B68 |
| blush | #F8E8EC |
| ink | #292526 |
| muted / muted-soft | #746B6E / #8A8184 |
| success / success-soft | #56856A / #E9F4EC |
| warning | #B98A45 |
| overdue-soft | #FCE8E7 |
| surface / divider | #FFFFFF / #EDE7E5 |

Use muted for readable body copy; softer colors are accents, not small essential text. Use brand-dark for readable primary-action text or background. DM Sans preferred; system stack fallback until a font is available locally. No remote font requirement. 4px spacing grid; target 16–24px gutters, 16–24px radii, restrained shadows, 44px+ interactive targets. No glassmorphism, excessive gradients, decorative badges or generic filler. Lucide icons with accessible text labels; statuses not communicated by color alone. Keep visible keyboard focus and reduced-motion support.

## Phase 2 implemented components

- App shell: centered single column (max 512px), 20px mobile gutters, 16px at 360px, safe-area-aware padding. Header with heart logomark and 44px add button. Greeting shows actual date and local time-of-day text.
- Daily progress: accessible native progress element with 6px track; blush styling and green all-complete state.
- Today card: 18px radius, medicine icon, name, status icon/text and right-aligned tabular time. Taken uses green ink, due uses amber, overdue uses restrained warm red, upcoming remains neutral. Phase 3 refined the due/overdue CTA to a compact right-aligned green pill with a circle-check icon, soft success background, dark success text, 44px minimum height and subtle press feedback. Active medicine cards include a 44px overflow control.
- Tomorrow: quiet compact list with icons and times only, no completion actions. Empty state uses gentle calendar icon and text; Today offers Add.
- Visual QA at 360/390/412px and desktop passed; keyboard/reduced-motion and physical Android review continue in Phase 6. Brand-dark on blush 4.53:1, on white 5.36:1; muted on canvas 4.87:1; success ink on success-soft 5.51:1. Additional semantic state colors/borders/tracks live in CSS tokens.

## Phase 3 management UI

Native modal dialog styled as rounded bottom sheet on mobile and centered on desktop, with visible title/close, modal focus containment, backdrop, safe-area-aware padding and scrollable content. Form has 48px name/time/date fields, segmented repeat labels, selectable weekdays with clear selected state, optional extra time rows, inline validation, and rose Save action. Native time entry respects device locale while an unfocused field displays 12-hour AM/PM. At 360px weekdays wrap to maintain touch targets. Header Manage accesses all active definitions, including those with no occurrence today/tomorrow; card ellipsis provides direct edit/delete, and deletion requires confirmation.

## Phase 4 reminder UI

Floating bottom reminder card with soft rose icon, clear title and affectionate message, visible Simulated reminder label and accessible actions. Taken uses dark success green, Snooze blush and dark brand text, close a dedicated icon button. Responsive layout maintains 44px action height and reserves bottom scroll space. Dev-only simulator has separate manual clock, advance/reset actions, counters and collapsible delivery log. Production builds omit developer controls.

## Phase 5 PWA UI

The app icon uses solid dark rose with an ivory hand-shaped heart outline and check; standard rounded corners and a separate full-bleed maskable background keep essential marks inside the safe circle. A compact rose-tinted Install & notifications footer pill opens the existing sheet pattern (native dialog). Setup uses three clear install, notification and offline groups with readable status text, one relevant action per group, 44px minimum touch height and subtle green success indicators. Offline status appears near the schedule in a warm amber strip only when disconnected. Keep the schedule itself unchanged; no intrusive permission prompt or installation banner.

## Phase 6 polish

Use the same original app icon in header and notification surface. The header bell becomes BellOff when paused. A simple date line and small monochrome heart preserve the personal greeting without decorative icon clutter. One grouped surface for today's chronological rows, thin dividers and subtle due/overdue left indicators; tomorrow is a neutral compact list. White progress card and green progress fill. Retain compact green Mark as taken action and readable status/time type. Empty views use a quiet solid border; tomorrow empty is a compact row.

The reminder shows Little Care, in-app reminder delivery time, the original affectionate title/body, dismiss control and two clear actions: green Taken and neutral Remind me in 10 min. Measured height reserves scrolling space for wrapped content, not a fixed assumption. No app-generated alert sound or push delivery. The settings sheet puts the accessible medicine notifications switch first, followed by device permission/install/offline rows; pause state uses a gray switch track, muted bell and one-tap Turn on inline action. Avoid excess icon tiles, gradients, badges and generic marketing content. Keep 44px targets and system reduced motion.
