# 07 — UI rules (complete)

The UI is an **operational tool**, not a feed. Top priority: speed and simplicity.
Target flow: **sign in → pick client → posts or messages → execute**.
References: Linear, Buffer, Metricool, Stripe Dashboard.

---

## 1. Philosophy

- Low visual density, plenty of breathing room, clear hierarchy.
- Each screen has **one** obvious primary action.
- No distractions: no feed, infinite timeline, recommendations, news,
  advertising, marketing metrics or decorative charts.
- If an element doesn't help publish or reply, it doesn't belong.

---

## 2. Design tokens

Define them as CSS variables on `:root` and override them in dark mode. Tailwind
consumes the tokens; do **not** use loose hex colors in components.

### Colors (semantic, not literal)
- `--bg`, `--bg-subtle`, `--surface`, `--surface-hover`
- `--border`, `--border-strong`
- `--text`, `--text-muted`, `--text-subtle`
- `--primary`, `--primary-hover`, `--primary-foreground`
- State: `--success`, `--warning`, `--danger`, `--info` (+ `-foreground`)
- **Per platform:** `--platform-bluesky`, `--platform-instagram`, etc. — used only
  as an identification accent/badge, never as a screen background color.

Color rules:
- Define tokens on `:root`; redefine them in `@media (prefers-color-scheme: dark)`
  guarded by `:root:not([data-theme="light"])` and also in `:root[data-theme="dark"]`.
- `body` always with an explicit background.
- Minimum AA contrast (normal text 4.5:1, large 3:1).

### Typography
- A single modern sans family (e.g. Inter) via Google Fonts.
- Scale: `xs 12 · sm 13 · base 14 · md 15 · lg 18 · xl 22 · 2xl 28`. **The app's base
  is 14px** (tool density, not a marketing site).
- Weights: 400 body, 500 labels/buttons, 600 titles. Avoid overusing 700+.
- Comfortable `line-height` (1.4–1.6 for body).

### Spacing
- 4px scale: `4 · 8 · 12 · 16 · 24 · 32 · 48`. Consistency over flourish.
- Minimum 16px side gutter; content never touches the edge.

### Radius and shadow
- Radius: `sm 6 · md 8 · lg 12`. Soft corners, not giant pills.
- Subtle shadow (low elevation). Prefer a border over a shadow to separate.

---

## 3. Layout (shell)

```
┌───────────┬──────────────────────────────────────────────┐
│  SIDEBAR  │  HEADER (client · networks · notif · user)   │
│           ├──────────────────────────────────────────────┤
│  [logo]   │                                              │
│ [client▼] │              MAIN AREA                       │
│           │        (active section content)              │
│ Overview  │                                              │
│ Posts     │                                              │
│ Messages  │                                              │
│ Calendar  │                                              │
│ Library   │                                              │
│ Team      │                                              │
│ Settings  │                                              │
└───────────┴──────────────────────────────────────────────┘
```

- **Fixed sidebar on the left** on desktop; width ~240px. Icon (Lucide) + label.
- **Header**: name/avatar of the selected client, badges of the connected networks,
  notifications bell, user menu.
- **Main area**: at most one primary action visible per screen.

### Client selector (critical rule)
- Sits at the top of the sidebar. Switching client **switches the entire context**:
  posts, messages, media, connections, dashboard — everything reloads for the chosen client.
- It must be instant and unambiguous: the user always knows which client they are in.
  Also show the current client in the header to avoid publishing to the wrong profile.
- Never mix data from different clients on the same screen.

---

## 4. Components (shadcn/ui base)

- Use shadcn/ui as the base; style it through the tokens. Don't reinvent primitives.
- **Buttons:** primary (1 per screen), secondary, ghost, destructive. Every action with
  an effect has a loading state (spinner + disable) and result feedback.
- **Cards:** compact, soft border, title + content. No heavy shadow.
- **Platform badges:** icon + the network's accent color, small size,
  consistent across the whole app (connection list, targets, conversations).
- **Status pill:** semantic color by post status (`PUBLISHED`=success,
  `FAILED`=danger, `REQUIRES_MANUAL_ACTION`=warning, `SCHEDULED/QUEUED`=info,
  `DRAFT`=muted). Text + color, never color alone (accessibility).
- **Forms:** label always visible, inline error below the field, Zod
  validation. Submit button disabled while invalid/submitting.
- **Modals:** only for focused actions (create client, confirm deletion). Destructive
  deletions require explicit confirmation.
- **Toasts:** success/error feedback for actions; short, auto-dismiss, with retry
  when it makes sense.

---

## 5. Mandatory states

Every screen/list that consumes data implements all four:
- **Loading:** skeleton (not a full-screen spinner in lists).
- **Error:** clear message + a try-again button. Never a blank screen.
- **Empty:** a useful empty state — explains and offers the action (e.g. "No connection.
  Connect a network").
- **Success:** the content.

No dead buttons. Every control has a real action or does not exist.

---

## 6. Light/dark theme

- Full support for both. Default follows the system; override via `data-theme`
  on `:root` (`light`/`dark`), persisted via `localStorage` with try/catch.
- Test contrast and platform badges in both themes.

---

## 7. Responsiveness

- **Desktop:** fixed sidebar + 2/3 columns (e.g. inbox: list · conversation · info).
- **Tablet:** contact info collapses; inbox becomes 2 columns.
- **Mobile:** sidebar becomes bottom navigation or a compact menu; inbox and editor
  stay functional — list and conversation become stacked screens with a back button.
- No horizontal page scroll. 16px gutter. Touch targets ≥ 44px.
- Standard Tailwind breakpoints; design mobile-first in the operational modules.

---

## 8. Modules — specific guidelines

- **Dashboard:** compact cards (clients, connected networks, scheduled posts, pending
  messages, integration status). No charts in this phase.
- **Post editor:** the user creates a post, picks networks and publishes **without
  navigating across several screens**. Platform selection by icons; preview; caption
  field; upload; optional per-platform customization. Only show types/options
  that the platform's capability supports.
- **Stories/Reels:** vertical preview in a smartphone frame (9:16).
- **Inbox:** 3 columns (conversations · conversation · contact). Each item shows avatar,
  name, platform badge, last message, time, unread indicator.
  Filter by platform and by pending. Everything within the selected client.
- **Media library:** grid, search, reuse; separated by client.
- **Calendar:** monthly/weekly/list; scheduled posts with a platform badge.

---

## 9. Motion

- **Subtle** and fast animations (120–200ms, ease-out). Hover transitions, toast
  entrance, modal opening. No animation that slows down the task.
- Respect `prefers-reduced-motion`.

---

## 10. Icons and identity

- **Lucide** for interface icons. Platform brand icons only in the network
  identification badges.
- Discreet Social Hub logo at the top of the sidebar.
- Consistent icon→meaning across the whole app.

---

## 11. Accessibility (non-negotiable)

- Keyboard navigable; visible focus; logical tab order.
- Labels on inputs; `aria-*` where needed; correct roles.
- Color is never the only carrier of information (status has text + icon).
- AA contrast in both themes.
