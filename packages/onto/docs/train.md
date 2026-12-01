# The onto train

`onto/train` is the trunk (`vibe-ontology`) plus every area branch, in one linear history, conflicts resolved and checks run. Area lanes rebase onto it. This file is its state: what was copied, what every lane must adopt, what was checked, and what is red.

Last pass: 2, 2026-12-01. Toolchain: npm `vibelang*@0.0.15` tarballs in `.vibelang-toolchain/0.0.15-21ea99419129/tarballs/`, Node 24.22.2, pnpm 12.14.0, 4 vCPU Linux x64.

**Pass 2 rebuilt the train.** The trunk moved from `66575e8dd800` to `1c7a1366c0a0` and six lanes rewrote their history onto it, so every earlier copy was dropped and copied afresh. Commit ids of pass 1 (`…7086b993a4bf`) are gone from the branch: rebase onto the new head, not onto an old id.

## Copied up to

In this order. A lane's commits are those after its fork point from the trunk.

| Order | Branch                      | Copied up to   | Commits | Notes                                                       |
| ----- | --------------------------- | -------------- | ------- | ----------------------------------------------------------- |
| 0     | `vibe-ontology`             | `1c7a1366c0a0` | trunk   |                                                             |
| 1     | `onto/tooling`              | `ef66a123f40d` | 12      | forked at `f967f39346`, three commits behind the trunk      |
| 2     | `onto/contracts`            | `bb9e634a6b1a` | 8       |                                                             |
| 3     | `onto/providers`            | `ff69160cf900` | 6       |                                                             |
| 4     | `onto/persistence`          | `2a954c7c997d` | 13      |                                                             |
| 5     | `onto/server`               | `6f7288acd8fe` | 14      |                                                             |
| 6     | `onto/web`                  | `5bb3b19d5d67` | 9       |                                                             |
| 7     | `onto/clients`, first part  | `793322f21645` | 7       | the commits it had before it rebased onto the train         |
| 8     | the train's own two commits |                | 2       | the trunk and providers fix, then the ontology move (below) |
| 9     | `onto/clients`, second part | `7023f6e21925` | 11      | written on the train, so they come after the move           |

## Decisions every lane adopts

1. **Lowered files are generated, never committed.** `*.onto.vibe` and `*.onto.d.ts` are ignored by git; `onto compile --all` writes them, inside `onto run -- <command>`, the Vite plugin, `build:declarations` and the pre-commit hook. A lane that still commits one gets it untracked here on the next pass. Never hand-merge one.
2. **A package that owns a `.onto` file runs its scripts under `onto run`.** Done here for `packages/contracts`, `packages/client-runtime` and `apps/web`; `apps/server`, `packages/onto` and `apps/desktop` already do. `apps/mobile` imports `serverUpdate.onto.vibe` and still runs plain `vibelang --noEmit` (clients lane).
3. **The shared ontology lives in contracts.** `apps/server/src/ontology/t3code.onto` is now `packages/contracts/src/ontology/t3code.onto`. Import the lowered module as `@t3tools/contracts/ontology` from every package and app. **Edit the ontology at the new path**: a commit that changes the old path is ported by hand on the train. Inside the ontology, contract types come from `../index.ts`.
4. **The old path is a re-export.** `apps/server/src/ontology/t3code.onto.vibe` is a hand-written one line, `export * from "@t3tools/contracts/ontology"`, the only tracked file with that suffix (`.gitignore` and `onto.config.json` `exclude` name it). The server's `use … from "../ontology/t3code.onto"` lines, `providers.onto`'s import, `audit.vibe` and the orchestrator all still resolve through it. `apps/server/src/ontology/t3code.onto.test.ts` stays in the server, because the trunk made it a test of the server's `audit.vibe`.
5. **No app keeps a copy of the lowered ontology.** `apps/web/src/ontology/t3code.onto.vibe` is deleted; `offers.vibe` and `web.onto.test.ts` import `@t3tools/contracts/ontology`. The web test that compared the web's copy with the server's now asserts there is no copy.
6. **Referring to another file's ontology: three forms arrived, `use` plus `uses` stay, `--with` goes.**
   - Server: `use Project, Thread from "./x.onto"`, in the file, lowers to a type import. It is the only one written in the source and needs no option. It stays, and is how a file names another file's objects.
   - Providers: `import * as T3 from "./x.onto.vibe"` with `translate … in T3`, given to the compiler as `LowerOptions.uses` (alias to `Description`). It stays for forms that must read the other ontology's lifecycles and actions, which a type import cannot give.
   - Web: `LowerOptions.base`, the CLI's `--with <base.onto> [--with-module <module>]`, a fixed alias `Base` and a parsed `Ontology`. It is `uses` with one ontology and no name in the file. **Web lane: port `screen` to an import plus `uses`** (read `Description`, name the alias in the file); then `base`, `--with` and the `with` key are deleted.
   - Until then both work: `analyze(source, uses = {}, base?)`, `lower(source, { uses, base })`. Calls of `analyze(source, base)` are now `analyze(source, {}, base)`; the web lane's five are changed here.
7. **`onto.config.json` names what `onto compile --all` cannot find beside a file.** `with`: per file, `{ base, module }`, what `--with` says (the web's screens against the shared ontology). `uses`: per file, alias to `.onto` path, for an import whose `.onto` is not beside the lowered module (`providers.onto` reads `T3` through the server re-export). An import of `./x.onto.vibe` with `x.onto` beside it needs no entry. `runtime` lists `orchestrationV2Objects.onto` with `./ontoRuntime.ts`.
8. **One routine lowers a source for the project**: `Project.lowerSource(project, file)` in `packages/onto/src/tooling/Project.vibe`, used by `onto compile --all`, `onto check --all` (through `inputsOf`) and `compiler/Pinned.test.vibe`, which now pins every source the project finds. The single-file CLI (`onto check <file>`) still discovers `uses` only beside the import: for `providers.onto` use `--all`.
9. **Shared compiler lines.** `KINDS` in `compiler/Model.vibe` and the `HEADER` alternation in `compiler/Scan.vibe`: the train takes the union in arrival order; add your keyword at the end. The tooling lane reformatted `compiler/*.vibe`, `runtime/*.vibe` and `docs/language.md` (multi-line imports, aligned tables): a lane that edits a line there conflicts on every copy until it rebases onto the train.
10. **Generated documents** (`docs/t3code-ontology.{json,md,svg}`, `docs/explainer.html`): on conflict the train keeps the destination's copy and regenerates what a command writes whole. `t3code-ontology.json` and `.svg` are regenerated here from the merged ontology (`onto describe`, `onto graph`). `t3code-ontology.md` and `explainer.html` hold hand-written text around generated tables and are stale (open, below).
11. **Where the trunk and tooling both restyled a comment**, the trunk's text is kept (`compiler/Lower.vibe`, `compiler/Model.vibe`, `runtime/Onto.vibe`, `SKILL.md`, `docs/t3code-ontology.md`).

## Checks

Run one at a time on `00e7934282b2` (the head before this file), after `onto compile --all` and the declarations build (`pnpm -r --no-bail --workspace-concurrency=1 exec node scripts/build-vibelang-declarations.mjs --package`). The tooling lane's [pipeline.md](pipeline.md) lists every check of the repository with its result on `onto/tooling` alone.

| Check                                | Command                                                                                                                                                                                                                                                                                                               | Result                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Ontologies sound                     | `node packages/onto/bin/onto.mjs check --all`                                                                                                                                                                                                                                                                         | green: 20 sources                                                                                                                |
| Ontologies formatted                 | `node packages/onto/bin/onto.mjs fmt --check --all`                                                                                                                                                                                                                                                                   | red, server: `apps/server/src/auth/auth.onto: not formatted`                                                                     |
| In-place compile                     | `node packages/onto/bin/onto.mjs compile --all`                                                                                                                                                                                                                                                                       | green: 20 lowered                                                                                                                |
| onto tests                           | `cd packages/onto && onto run -- vp test run`                                                                                                                                                                                                                                                                         | green: 16 files, 102 tests (trunk: 2 files, 18 tests)                                                                            |
| contracts tests                      | `cd packages/contracts && onto run -- vp test run --config ../../vite.config.ts --dir .`                                                                                                                                                                                                                              | green: 30 files, 259 tests                                                                                                       |
| client-runtime tests                 | `cd packages/client-runtime && onto run -- vp test run`                                                                                                                                                                                                                                                               | green: 143 files, 1458 tests                                                                                                     |
| server tests, the lanes' directories | `cd apps/server && onto run -- vp test run src/ontology src/guest src/peer src/scheduledTasks src/persistence src/auth src/preview src/project src/provider/providers.onto.test.ts src/orchestration-v2/projections.onto.test.ts src/orchestration-v2/outbox.onto.test.ts` plus the ten files of `evidence/tests.txt` | 97 of 99 files, 836 tests pass, 18 skipped, 1 fails (below)                                                                      |
| web ontology test                    | `cd apps/web && onto run -- vp test run --project unit src/ontology`                                                                                                                                                                                                                                                  | green: 1 file, 13 tests                                                                                                          |
| desktop tests                        | `cd apps/desktop && onto run -- vp test run --passWithNoTests`                                                                                                                                                                                                                                                        | 110 of 112 files, 892 tests pass; `scripts/browser-secret-native.test.mjs` fails (needs libsecret, not in this container)        |
| Type-check                           | `cd <package> && onto run -- vibelang --noEmit`                                                                                                                                                                                                                                                                       | exit 0: `packages/onto`, `packages/contracts`, `packages/client-runtime`, `apps/server`                                          |
| Declarations                         | the command above                                                                                                                                                                                                                                                                                                     | 32 packages build. Errors only in `apps/mobile` (90), `evals` (17), `scripts` (7): trunk. `apps/web` and `apps/desktop` are at 0 |
| Shared ontology at run time (pass 1) | `node --import vibelang/register` importing `@t3tools/contracts/ontology` and the old server path from `apps/server`                                                                                                                                                                                                  | green: the same module through both                                                                                              |

Pass 1 results that pass 2 did not repeat (same trunk reds expected): every other package's type-check exited 0; the root `vp run -r typecheck` and `pnpm install`'s `prepare` stop at `scripts` and `evals`; `vp fmt --check`, `vibelang-format --check`, oxlint, ESLint and `vp run knip:check` were red, mostly on the trunk's files. The tooling, contracts, persistence, server and web lanes have each pushed style and lint commits since: not re-measured.

Not run in this container: `vp run build:desktop`, the Electron, Playwright, mobile and release jobs of `.github/workflows/ci.yml`, the whole server suite, the web app's whole unit project (it stalled in pass 1 after 59 files; not retried since the web app compiles).

## Open reds, by owner

### Cross-lane (the train's)

- **`--with` beside `uses`** (decision 6): open until the web lane ports `screen`.
- **Two documents are stale** (decision 10): `docs/t3code-ontology.md` and `explainer.html` describe the trunk's ontology, not the merged one (ProviderTurn's lifecycle is in neither). The trunk lane owns their text.
- **Fixed on the train**: the trunk declared `ReopenRuntimeRequest` (`by provider`) after the providers lane forked, and `translate ProviderEvent` refused it: `providers.onto:11: ReopenRuntimeRequest is run by provider, and no provider event causes it`. `"runtime_request.updated"` now causes it. Providers lane: keep that line when you rebase.

### server

- `onto fmt --check --all`: `apps/server/src/auth/auth.onto: not formatted`.
- `src/project/ProjectService.test.ts > returns the deleted project when a completed delete is retried`: `AssertionError`, the retried delete returns `repositoryIdentity` and `faviconPath` filled where the first returned `null`. No lane changed `ProjectService.vibe`; the test uses `workspaceRoot: "/work/delete-retry"` and this checkout is under `/work`, so it may be this container. Not run on the trunk alone.
- `src/preview/ServerBrowserPage.test.ts`: needs Playwright's Chromium, not installed here.

### clients

- `apps/mobile` has no `onto run` in `typecheck` or `test`.

### tooling

- Forked three trunk commits back: its reformatting of `SKILL.md` and `docs/t3code-ontology.md` and its comment restyling lost to the trunk's newer text here (decision 11). Rebase onto the train and re-run the formatters.

### trunk (`vibe-ontology`)

- The no-throw repairs are not finished in `apps/mobile` (90), `scripts` (7) and `evals` (17), so `pnpm install`'s `prepare`, the root `typecheck` and the declarations build fail there.
