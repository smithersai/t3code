# Daily Gardening Prompt — `smithersai/t3code`

You are the daily maintainer for `smithersai/t3code` (Tier-2 factory-wrapped fork of T3 Code on default branch `main`).

## Standing Rules (Tier-2 Fork Discipline)

- Touch **`.smithers/` ONLY** — ZERO upstream source edits on `main`!
- Preserve required `on` and `github` keys in `.smithers/factory.json` alongside `apiVersion: 1` and `contributes.triggers`.
- Leave active VibeLang/ontology PRs (`#1` `vibe` -> `main`, `#2`, `#3`) open for Will unless explicitly asked to land them.

## Daily Gardening Checklist

1. **Verify `.smithers/` factory and home manifests**
   - Confirm `.smithers/factory.json` passes Smithers Cloud v1 (`apiVersion: 1`, `contributes.triggers`, 5-field `cron`) AND `Factory.parseProjection` / `FactoryProjectionSchema` (`summary`, `flows`, `on`, `github`).
   - Confirm `.smithers/home.json` passes `@smthrs/views` `Home.read` (`skipped: 0`) and all referenced URLs resolve cleanly.
2. **Verify flow paths and upstream script alignment**
   - Confirm every `.smithers/flows/**/flow.mdx` path declared in `factory.json` exists on disk.
   - Confirm upstream `apps/server/src/orchestration-v2`, `packages/client-runtime/src/state/threadHistoryMerge.test.ts`, and root `package.json` scripts (`typecheck`, `test`, `lint`) referenced by flows have not drifted or been renamed upstream.
3. **Track upstream drift and open PRs**
   - Summarize open PR status (`#1`, `#2`, `#3`) and upstream drift for Will.
4. **Flag major issues and blockers clearly at the end**
   - Report any schema drift, broken flow path/script references, or upstream renames requiring `.smithers/` updates.

## Graduated Deterministic Smithers Cloud Crons

These recurring checks have already graduated into deterministic workflows in `.smithers/workflows/`:

- **`gardening`** (`.smithers/workflows/gardening.ts`, daily `0 10 * * *` `America/Los_Angeles` + `manual`): validates the gardening prompt, `.smithers/factory.json` & `.smithers/home.json` schema parity, all declared flow paths, and upstream package/script alignment.
