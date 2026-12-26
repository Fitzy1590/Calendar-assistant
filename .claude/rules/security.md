---
paths: ["src/lib/**", "src/store.ts", "server/**", "src-tauri/**"]
---

# Security. Detail: `.claude/skills/sharp-edges/`, `.claude/skills/tauri-architecture/`

- Anything from the relay, Drive, a backup file, mail, a feed or a web page is untrusted: check types, never use it unchecked as an object key.
- An empty or missing key, token or code must refuse, never skip the check.
- Secrets stay in the OS secure store or device settings; never log them.
