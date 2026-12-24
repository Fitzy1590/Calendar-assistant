---
paths: ["src/components/**/*.tsx", "src/pages/**/*.tsx", "src/styles.css", "src/lib/themes.ts"]
---

# UI design pipeline (run on every UI change)

Run in order. Skills: `design-taste-frontend` (taste), `unslop:unslop`, `impeccable`. If one is not installed, say so and apply the pass by hand.

1. **taste**: pick colour harmony and type pairing from existing tokens first. Allowed families: Outfit, Inter, Space Grotesk, JetBrains Mono (numbers use `--font-num`).
2. **unslop** 9 passes: spacing, color, icons, copy, type, layout, details, visuals, motion. Purge purple/pink gradients, glow blobs, emoji labels, uppercase-tracked labels. 8px grid (`--sp-*`), 44px touch targets.
3. **impeccable**: hover, `:focus-visible`, active press, `1px solid rgba(255,255,255,0.08)` borders on dark themes, empty states, loading skeletons.

Colour, gradient and glow limits stay in `calendar-ui.md`; theme mechanics in `theme-engine.md`. Check 1280 px and 412 px.

## Signature identity
Day Ribbon, optional theme `ribbon` (never the default). Outfit / Inter / JetBrains Mono, navy tokens, cyan accent, 12px radius, no transitions. `components/DayRibbon.tsx` draws today above every page except Settings; maths in `lib/dayRibbon.ts`.
