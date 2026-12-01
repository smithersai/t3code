# The onto train

`onto/train` is the trunk (`vibe-ontology`) plus every area branch, in one linear history, conflicts resolved and checks run. Area lanes rebase onto it. This file is its state: what was copied, what every lane must adopt, what was checked, and what is red.

Last pass: 4 (round 2), 2026-12-01. Toolchain: npm `vibelang*@0.0.15` tarballs in `.vibelang-toolchain/0.0.15-21ea99419129/tarballs/` (`npm pack vibelang@0.0.15 vibelang-runtime@0.0.15 vibelang-vite@0.0.15 vibelang-unplugin@0.0.15`), Node 24.22.2, pnpm 12.14.0, 4 vCPU Linux x64.

**The train is append-only from `9ce1c7d48535` on** (lead's ruling, 07:40 UTC). It is the trunk; `vibe-ontology` is retired at `c284ec8e3312`, which is on the train. Nothing below that commit was rewritten in pass 4 and nothing will be: merge `onto/train@origin` into your branch, never rebase onto it. The train copies your non-merge commits it does not hold yet, by description and diff.

## Copied up to

Pass 4, in the order the commits sit on the train after `9ce1c7d48535`. Earlier passes: see this file's history.

| Order | Branch             | Copied up to   | Commits | Notes |
| ----- | ------------------ | -------------- | ------- | ----- |
| 1     | `vibe-ontology`    | `c284ec8e3312` | 2       | its last round; `t3code-ontology.json` and `.svg` regenerated from the merged ontology |
| 2     | `onto/providers`   | `5ee2f4768007` | 6       | clean. The 1,115 generated `.d.ts` files of `6fb2432c5c26` and `ProviderReleases.d.ts` of `13d8a7a8267b` are left out |
| 3     | `onto/persistence` | `33d33fbcfb41` | 10      | key rule merged with the clients lane's (below); then the train's property test |
| 4     | `onto/tooling`     | `bff303482e1d` | 6       | clean. Its tree no longer differs from the train's in `apps/web` or `apps/mobile`: the 19 conflicting files are gone |
| 5     | `onto/server`      | `3e64c33779c3` | 5       | clean |
| 6     | `onto/web`         | `1f1dc6865c20` | 9       | `--with`, `base` and the `with` key are removed here; one import conflict in `tooling/Project.vibe` |
| 7     | `onto/core`        | `ead934b8c549` | 1       | |
| 8     | `onto/providers`   | `7ec3c3f8893c` | 6       | one conflict in `tooling/Project.vibe` (the named-alias loop, kept without `base`) |
| 9     | `onto/persistence` | `aa9e9fb4d716` | 2       | |
| 10    | `onto/web`         | `c64033626918` | 1       | |
| 11    | `onto/core`        | `a2af54ba8f0e` | 3       | its documents taken whole; `language.md` and `SKILL.md` merged (decision 12) |
| 12    | `onto/providers`   | `a8a5bfe4968f` | 1       | |
| 13    | `onto/persistence` | `eb71e3fddc3b` | 4       | |
| 14    | `onto/server`      | `dfd3a337ec0d` | 3       | |
| 15    | `onto/clients`     | `b175e6dc25ff` | 3       | its key rule replaces the train's wording (decision 13); then the train's one-check fix |
| 16    | `onto/contracts`   | `d3a4ada4c9c7` | 1       | |
| 17    | `onto/providers`   | `64f13204292e` | 1       | |
| 18    | `onto/clients`     | `934a66717b6a` | 1       | |
| 19    | `onto/tooling`     | `b456a616a215` | 5       | three formatting commits and two documents; where a formatting commit met a later change the train's text is kept (14 files, decision 14) |

## Decisions every lane adopts

1. **Lowered files are generated, never committed.** `*.onto.vibe` and `*.onto.d.ts` are ignored by git; `onto compile --all` writes them, inside `onto run -- <command>`, the Vite plugin, `build:declarations` and the pre-commit hook. A lane that still commits one gets it untracked here on the next pass. Never hand-merge one.
2. **A package that owns a `.onto` file runs its scripts under `onto run`.** Done here for `packages/contracts`, `packages/client-runtime` and `apps/web`; `apps/server`, `packages/onto` and `apps/desktop` already do. `apps/mobile` imports `serverUpdate.onto.vibe` and still runs plain `vibelang --noEmit` (clients lane).
3. **The shared ontology lives in contracts.** `apps/server/src/ontology/t3code.onto` is now `packages/contracts/src/ontology/t3code.onto`. Import the lowered module as `@t3tools/contracts/ontology` from every package and app. **Edit the ontology at the new path**: a commit that changes the old path is ported by hand on the train. Inside the ontology, contract types come from `../index.ts`.
4. **The old path is a re-export.** `apps/server/src/ontology/t3code.onto.vibe` is a hand-written one line, `export * from "@t3tools/contracts/ontology"`, the only tracked file with that suffix (`.gitignore` and `onto.config.json` `exclude` name it). The server's `use … from "../ontology/t3code.onto"` lines, `providers.onto`'s import, `audit.vibe` and the orchestrator all still resolve through it. `apps/server/src/ontology/t3code.onto.test.ts` stays in the server, because the trunk made it a test of the server's `audit.vibe`.
5. **No app keeps a copy of the lowered ontology.** `apps/web/src/ontology/t3code.onto.vibe` is deleted; `offers.vibe` and `web.onto.test.ts` import `@t3tools/contracts/ontology`. The web test that compared the web's copy with the server's now asserts there is no copy.
6. **Referring to another file's ontology: `use` and `uses`. `--with` is removed** (lead's ruling 1; done by the web lane's `696b028a8b77`).
   - `use Project, Thread from "./x.onto"`, in the file, lowers to a type import: how a file names another file's objects.
   - `uses` (alias to `Description`, `LowerOptions.uses`): for forms that read the other ontology's lifecycles and actions (`translate … in T3`, a screen's `offers`). The alias is an import in the file; `onto.config.json` names its `.onto` when it is not beside the import or is a package export.
   - `analyze(source, uses = {})`, `lower(source, { uses })`. There is no `base` argument, no `--with` option and no `with` key.
7. **`onto.config.json`**: `uses`, per file, alias to `.onto` path (`providers.onto` and `web.onto` read `T3`); `runtime`, per file, the runtime module. An import of `./x.onto.vibe` with `x.onto` beside it needs no entry.
8. **One routine lowers a source for the project**: `Project.lowerSource(project, file)` in `packages/onto/src/tooling/Project.vibe`, used by `onto compile --all`, `onto check --all` (through `inputsOf`) and `compiler/Pinned.test.vibe`, which now pins every source the project finds. The single-file CLI (`onto check <file>`) still discovers `uses` only beside the import: for `providers.onto` use `--all`.
9. **Shared compiler lines.** `KINDS` in `compiler/Model.vibe` and the `HEADER` alternation in `compiler/Scan.vibe`: the train takes the union in arrival order; add your keyword at the end. The tooling lane reformatted `compiler/*.vibe`, `runtime/*.vibe` and `docs/language.md` (multi-line imports, aligned tables): a lane that edits a line there conflicts on every copy until it rebases onto the train.
10. **Generated documents** (`docs/t3code-ontology.{json,md,svg}`, `docs/explainer.html`): on conflict the train keeps the destination's copy and regenerates what a command writes whole. `t3code-ontology.json` and `.svg` are regenerated here from the merged ontology (`onto describe`, `onto graph`). `t3code-ontology.md` and `explainer.html` hold hand-written text around generated tables and are stale (open, below).
11. **Where the trunk and tooling both restyled a comment**, the trunk's text is kept (`compiler/Lower.vibe`, `compiler/Model.vibe`, `runtime/Onto.vibe`, `SKILL.md`, `docs/t3code-ontology.md`).

12. **The core lane owns `docs/language.md` and `SKILL.md` as one reference.** Its rewrite (`a2af54ba8f0e`) was written without the sections other lanes had added since. The train kept the rewrite and put each lane's added text after the section it belongs to (the refusal's object, screens, JSON columns and documents, effect projections, provider capabilities, `as`/`at`/`through`). Core lane: fold those into the reference's one shape. Other lanes: add a section, do not restyle.
13. **The key rule** (lead's ruling 3; `compiler/Check.vibe`). A singleton has no key; any other object has one or more. The missing-key message is the clients lane's: ``object X needs a key, and has none; or write `singleton`. Mark the property that identifies it: `key id: XId`.`` One check refuses a link to a composite key, the clients lane's (`link L ends at X, whose key is composite (a, b). …`); the persistence lane's duplicate is removed. `compiler/KeyRule.test.vibe` is the property test (seed 20261201, 300 runs: 0 to 4 keys, with and without `singleton`).
14. **Formatting is run, not merged.** A formatting commit that meets a later change loses on those files, and the train runs the formatters on the merged head instead. Never commit generated files: `*.onto.vibe`, `*.onto.d.ts`, the `.d.ts` the declarations build writes beside each `.vibe`, `.d.vibe.ts` sidecars. The declarations build leaves about 1,100 untracked `.d.ts` files that `.gitignore` does not name: check `jj diff --summary` before every commit (two lanes committed them; the train strips them).
15. **`audit.vibe` and its test stay in the server** (lead's ruling 2).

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

After pass 3, on the newest trunk: `apps/mobile`, `scripts` and `evals` type-check exit 0 (each was exit 2), and the declarations build has no error line in any package. Also: `onto check --all` green, 21 sources; onto tests green, 17 files, 104 tests; `apps/server` type-check exit 0. The other rows were not re-run after pass 3.

Pass 1 results that pass 2 did not repeat (same trunk reds expected): every other package's type-check exited 0; the root `vp run -r typecheck` and `pnpm install`'s `prepare` stop at `scripts` and `evals`; `vp fmt --check`, `vibelang-format --check`, oxlint, ESLint and `vp run knip:check` were red, mostly on the trunk's files. The tooling, contracts, persistence, server and web lanes have each pushed style and lint commits since: not re-measured.

Not run in this container: `vp run build:desktop`, the Electron, Playwright, mobile and release jobs of `.github/workflows/ci.yml`, the whole server suite, the web app's whole unit project (it stalled in pass 1 after 59 files; not retried since the web app compiles).

## Open reds, by owner

### Cross-lane (the train's)

- **Composite keys against `singleton`** (persistence `05a6beb8e8` against clients `d8345af476`). Both rewrite the key rule in `compiler/Check.vibe`: clients allows no key on a `singleton` and keeps "needs exactly one key … or write `singleton`"; persistence allows two or more and says "needs a key, and has none". The merged rule is clear (a singleton has none, anything else has one or more), but each lane's tests assert its own message and clients' refuse two keys. The two lanes agree the sentence; persistence then rebases onto the train.
- **The providers lane's new `providers.onto` does not check against the trunk's ontology.** `onto check --all`: `providers.onto:11: translate ProviderEvent: AdoptRun is run by provider, and no provider event causes it` (also `ReopenRun`, `ReportSubagentState`). The lane dropped those causes on the pass-1 train, whose trunk was five commits older (it lacks `09a3e7ca51` to `1c7a1366c0`). Adding them back makes the check pass and fails the lane's own `providers.onto.test.ts > says in one line what Codex sending a turn snapshot does`. Providers lane: rebase onto the train and decide which events cause the three.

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

- None left from the no-throw work: with the web lane's and the clients lane's repairs and the evals and scripts part of tooling's, `apps/mobile`, `apps/web`, `scripts` and `evals` type-check (exit 0) and the declarations build reports no error in any package. The trunk alone still fails there.
