---
paths: ["src/**/*.tsx", "src/store.ts", "src/lib/recurrence.ts", "src/lib/mail/cache.ts"]
---

# Performance. Detail: `.claude/skills/react-performance/`

- Subscribe with `useStore(selector)`. A page that shows data must subscribe to it itself.
- Define components at file level, never inside another component.
- Load rarely opened pages with `lazy` (see `App.tsx`).
