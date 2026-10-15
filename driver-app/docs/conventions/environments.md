# Environments & Secrets

## App variants

Three build profiles (eas.json), each with its own update channel and EAS
environment:

| Profile     | Channel     | Purpose                              |
| ----------- | ----------- | ------------------------------------ |
| development | development | dev client, local work, E2E          |
| preview     | preview     | internal QA builds + PR OTA previews |
| production  | production  | stores                               |

The app identity does NOT vary by profile: every build is named `Dépose` and
ships as `com.linky.driver` on iOS and Android (one id since 2026-10-13, one
name since 2026-10-15). A dev or preview build therefore replaces the
installed app instead of sitting beside it. To tell builds apart, use
`EXPO_PUBLIC_APP_ENV` at runtime. See `app.config.ts`.

## Environment variables

- Client-visible config: `EXPO_PUBLIC_*` only, validated at startup by
  `src/shared/lib/env.ts` (Zod). Add a var ⇒ update the schema + `.env.example`
  in the same PR. **Anything `EXPO_PUBLIC_` is public — never a secret.**
- Local: `.env` (git-ignored), seeded from `.env.example`.
- CI/EAS: EAS environment variables per profile (`environment:` field in
  eas.json); GitHub Actions secrets for workflow credentials.

## Secrets inventory (GitHub Actions)

| Secret                                             | Used by                            |
| -------------------------------------------------- | ---------------------------------- |
| `EXPO_TOKEN`                                       | EAS build/update workflows         |
| `CLAUDE_CODE_OAUTH_TOKEN` (or `ANTHROPIC_API_KEY`) | AI review, ship report, agentic QA |
| `NOTION_TOKEN` + variable `NOTION_PARENT_PAGE_ID`  | What’s-new Notion page             |

Runtime version policy is `fingerprint`: JS-only changes ship OTA via EAS
Update; native-affecting changes (new native dep, config plugin change)
automatically require a new store build — CI detects this via the fingerprint
workflows, you don't decide manually. Setup steps:
[../runbooks/repo-setup.md](../runbooks/repo-setup.md).
