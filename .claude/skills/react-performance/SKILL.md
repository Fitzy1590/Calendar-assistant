---
name: react-performance
description: React and JavaScript performance rules (re-renders, rendering, hot loops). Use when writing, reviewing or speeding up components, pages or lib code in this app.
license: MIT
---

# React performance

Rules in `rules/` are copied unchanged from vercel-labs/agent-skills (18e8440), `react-best-practices`, MIT, by Vercel.
Server, Next.js, SSR and SWR rules were left out: this is a Vite + Tauri app. `CLAUDE.md` and `.claude/rules/` win on any conflict.

| Prefix | Covers |
|---|---|
| `rerender-` | state subscriptions, derived state, effects, memo, components defined inside components |
| `rendering-` | long lists, conditional rendering, static JSX, SVG |
| `js-` | Set/Map lookups, caching, loops, immutable sort |
| `client-` | passive listeners, localStorage |

In this app: subscribe with `useStore(selector)`, never `useStore()`. React Compiler is not enabled.
