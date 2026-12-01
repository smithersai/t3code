# The onto train

`onto/train` is the trunk (`vibe-ontology`) plus every area branch, in one linear history, conflicts resolved and checks run. Area lanes rebase onto it. This file is its state: what was copied, what every lane must adopt, what was checked, and what is red.

Last pass: 6 (round 3), 2026-12-01. Toolchain: npm `vibelang*@0.0.15` tarballs in `.vibelang-toolchain/0.0.15-21ea99419129/tarballs/` (`npm pack vibelang@0.0.15 vibelang-runtime@0.0.15 vibelang-vite@0.0.15 vibelang-unplugin@0.0.15`), Node 24.22.2, pnpm 12.14.0, 4 vCPU Linux x64.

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
| 20    | `onto/tooling`     | `7a1d7d6e8ffd` | 7       | pass 5. Its divider edit to `apps/server/src/provider/providers.onto` is dropped: the providers lane moved that file |
| 21    | `onto/contracts`   | `c39b11f9b9ee` | 1       | pass 5 |
| 22    | `onto/providers`   | `377b40707d9d` | 4       | pass 5. `forms/providers/Providers.test.vibe`: the lane's text over tooling's formatting |
| 23    | `onto/clients`     | `d783c4bc2201` | 3       | pass 5 |
| 24    | `onto/core`        | `98cf1feeb45f` | 1       | pass 5. Its folded `language.md`, `t3code-ontology.md`, script and explainer taken whole; then the train's commit: the ruled key sentence, the provider capabilities section the fold lacked, the moved `providers.onto` path, the explainer rebuilt |
| 25    | `onto/core`        | `8ff0f64a6de9` | 1       | pass 6. Its record of a hang on the train is answered below (ProviderSwitch) |
| 26    | `onto/clients`     | `7dc5784f4f31` | 3       | pass 6. Clean |
| 27    | `onto/tooling`     | `ef24bd9617e9` | 3       | pass 6. Clean. Its merge `1fc1a41eee0d` ("run the formatters on the merged head") is a merge, not copied: the train runs the formatters itself (decision 14) |
| 28    | `onto/core`        | `c1cb5856d522` | 2       | pass 6. Clean |
| 29    | `onto/web`         | `dfba375de7cc` | 3       | pass 6. Clean |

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
16. **The `.d.ts` beside a `.vibe` is ignored** (lead's round-3 ruling; `4b4f8b53b340`). `.gitignore` ignores `*.d.ts` under `apps/`, `packages/`, `infra/`, `evals/`, `scripts/` and `oxlint-plugin-t3code/`, and names the nine hand-written declarations (no `.vibe` beside them) as exceptions. A new hand-written `.d.ts` there needs its own `!` line. `audit.d.ts` and `ProviderEventMoves.d.ts`, committed by the providers lane, are untracked. `scripts/generated-declarations-ignored.node-test.mjs` holds the rule (fast-check, seed 20261201, 300 runs, plus every `.d.ts` on disk with a `.vibe` beside it).
17. **Provider lifecycles are observed, never enforced, until a replay-wide refusal count is zero** (lead's round-3 ruling). `ProviderTurnStatus` stays observed: the census does not cover provider switching. Providers lane: before you enforce it, extend `ProviderLifecycleCensus` to the switching cases; `providers.onto.test.ts` "every provider turn snapshot flows on" will then need your change with it.

## Checks

Pass 4, one at a time, after `onto compile --all`. Head is the commit named in each row's last column.

| Check | Command | Result | On |
| ----- | ------- | ------ | -- |
| Ontologies sound | `node packages/onto/bin/onto.mjs check --all` | green: 21 sources | `ea80b80b` (every lane on) |
| onto tests | `cd packages/onto && node bin/onto.mjs run -- vp test run` | green: 22 files, 145 tests (pass 3: 17 files, 104) | `ea80b80b` |
| Type-check, every package | `node packages/onto/bin/onto.mjs compile --all && node scripts/build-vibelang-declarations.mjs` | exit 0, no error line in any package | `ea80b80b`; also on `a127196a` and `fa9d1f80` |
| Server type-check | `cd apps/server && onto run -- vibelang --noEmit` | exit 0 | `a522181a` |
| onto type-check | `cd packages/onto && onto run -- vibelang --noEmit` | exit 0 | `2bf0fb31` |
| Providers' tests | `cd apps/server && onto run -- vp test run src/provider/providers.onto.test.ts src/orchestration-v2/testkit/ProviderLifecycleCensus.integration.test.ts src/ontology` | green: 3 files, 159 tests | `fa9d1f80` |
| Persistence's tests | `cd apps/server && onto run -- vp test run src/persistence src/orchestration-v2/projections.onto.test.ts src/orchestration-v2/outbox.onto.test.ts src/orchestration-v2/ProjectionStore` | green: 31 files, 117 tests | `b36070a3` |
| Web ontology tests | `cd apps/web && onto run -- vp test run --project unit src/ontology` | green: 2 files, 22 tests | `a522181a` |
| Whole server suite | `cd apps/server && onto run -- vp test run` under `timeout 1500` | **did not finish in 25 minutes** (exit 124). Failures seen before the stop, in 4 files, listed under "server" and "providers" below | `a0b33da3` |
| Ontologies formatted | `node packages/onto/bin/onto.mjs fmt --check --all` | red on `2bf0fb31`: five sources (`auth.onto`, `persistence.onto`, `desktop.onto`, `orchestrationV2Objects.onto`, `examples/job.onto`); tooling's `9f1974c62d52` formatted them, `persistence.onto` lost to a later change. Not re-run | |

Pass 6, on `970d01e1` (rows 25 to 29 and the train's fixes), after rewriting every loader record:

| Check | Command | Result |
| ----- | ------- | ------ |
| `pnpm install --frozen-lockfile`, clean clone | `npm pack` the four `vibelang*@0.0.15` tarballs into `.vibelang-toolchain/0.0.15-21ea99419129/tarballs/`, then `pnpm install --frozen-lockfile` | exit 0, 8 min 07 s (Node 24.22.2; engines asks 26.12.1) |
| Loader records | `pnpm -r --workspace-concurrency=1 exec node "$PWD/scripts/build-vibelang-declarations.mjs" --record`, then `--check-record` | exit 0, both (red before `ff7d044a`: the server failed to type-check) |
| onto tests | `cd packages/onto && onto run -- vp test run` | green: 23 files, 148 tests |
| **Whole server suite** | `cd apps/server && timeout 2400 onto run -- vp test run --reporter=verbose` | **finished for the first time**: 445 files (440 passed, 5 failed); 5,333 tests passed, 5 failed, 24 skipped; 2,047 s. Failures under "server" and "providers" below |
| Web unit project | `cd apps/web && timeout 900 onto run -- vp test run --project unit --reporter=verbose` | green: 323 files, 5,056 tests, 251 s. Earlier stalls: most likely the stale loader record (above), not proven |
| Mobile tests | `cd apps/mobile && timeout 600 onto run -- vp test run --project unit --project react` (its `test` script) | green: 256 files, 3,037 tests, 177 s |
| `build:desktop` | `timeout 700 pnpm run build:desktop` | web and server build (2 of 3). Was red on a web-lane artifact: `vite.config.ts` aliased `@betteroffice/fonts-cjk` to `fonts-cjk.ts`, which `c72ffe0a` moved to `fonts-cjk.vibe` (`UNLOADABLE_DEPENDENCY`); the alias is fixed on the train. The desktop step fails in this container only: the Linux browser-import helper needs `pkg-config` and `libsecret-1-dev` |
| Not run in pass 6 | the three formatters, oxlint, ESLint, knip | not reached in this pass's time. Next pass, in that order |

Pass 5 (16 commits, rows 20 to 24) was checked only with `onto check --all` (21 sources sound) and the onto tests (22 files, 145 pass); its type-check was not run.

Not run in pass 4 (the container's two hours ended in the server suite): the web unit project, mobile, `pnpm install` end to end on a clean clone (here: `pnpm install --no-frozen-lockfile --ignore-scripts`, then the declarations build by hand, both exit 0), `vp run build:desktop`, and `vp fmt --check`, `vibelang-format --check`, oxlint, ESLint and knip. The tooling lane's [pipeline.md](pipeline.md) has its own round-two numbers for the lint and format rows on its branch.

## Open reds, by owner

### Cross-lane (the train's)

- **Formatting on the merged head is not run yet** (decision 14). 14 files kept the train's text where tooling's three formatting commits met later changes: `apps/server/src/orchestration-v2/EffectOutbox.vibe`, `persistence/AuthPairingLinks.vibe`, `persistence/AuthSessions.vibe`, `persistence/persistence.onto`, `provider/ProviderEventMoves.vibe`, `provider/providers.onto.test.ts`, `apps/web/src/ontology/web.onto.test.ts`, `packages/onto/docs/language.md`, `packages/onto/src/cli/Main.vibe`, `compiler/Check.vibe`, `compiler/Lower.vibe`, `forms/web/Screen.vibe`, `forms/web/Screen.test.vibe`, `tooling/Project.vibe`. Next pass: `vp fmt`, `vibelang-format --write`, `onto fmt --all`, as one train commit.
- Closed in pass 6: `tooling/Project.vibe` `inputsOf` read a named alias twice; the second loop is removed (`970d01e1974a`).
- Closed in pass 6: **the server stopped type-checking on the merged head** (`auth.onto.vibe` TS2739: `RedeemSeededPairingGrantReads` lacks what `holding` takes). Core's partial deciders (`0f26a6cfd79b`) pass `Reads` to the derived function; the clients lane's derived values take the whole object when they read nothing; `auth.onto`'s `holding = "held"` reads nothing. Fixed in `Partial.vibe` (`ff7d044a`): such a lifecycle's `Reads` is the whole object. Property test in `forms/clients/Partial.test.vibe`. Core's lowering also added `partial: {…}` to screens without updating the web lane's `Screen.test.vibe`; its expected line is updated (`54e67d17`).
- **A stale loader record makes the server suite crawl.** When any source changes after `pnpm install`, the server's loader record is stale and every child process the tests spawn (`acp-mock-agent.ts` and the like) recompiles the whole server under `vibelang/register`: about 25 s and 4 GB each; `AcpAdapterV2.test.ts` alone took 17 minutes. A type error anywhere in the server has the same effect, because the record is not written. Before the suite: `pnpm -r --workspace-concurrency=1 exec node "$PWD/scripts/build-vibelang-declarations.mjs" --record`, then `--check-record`. This is likely why pass 4's run did not finish. Tooling lane: consider failing the test run on a stale record instead of recompiling per process.
- **The explainer's prose counts** ("96 actions", "94 actions" in the evidence files it quotes) are the core lane's last round; the merged ontology has 108 actions, 14 objects, 18 links, 7 lifecycles, 41 events, 6 derived values, and the generated tables and the description say so.
- **`docs/language.md`**: the core lane folded the additions (`98cf1feeb45f`); decision 12 holds for what arrives after it. Core lane: your `build-explainer.py` must read `packages/provider-core/src/server/providers.onto`, and your fold lacked provider capabilities and the ruled key sentence; both are on the train.

### server

- Pass 6, whole suite (finished): the same four as below fail again: `ProjectService` delete retry, both `cli/theme.test.ts` cases, and `storageCleanup` "compares the checked-out branch without a full status" (`GitCommandError` in `StorageCleanup.branchChanged`). Nothing else in the server fails.
- Whole suite, before the stop: `src/project/ProjectService.test.ts > returns the deleted project when a completed delete is retried` (also red in pass 3; the checkout is under `/work` and the test uses `/work/delete-retry`); `src/cli/theme.test.ts > refuses to write when the settings file cannot be read` and `> restores the previous theme when a re-publish fails to set` (the container runs as root, which reads any file: likely this container); `src/storageCleanup.test.ts > compares the checked-out branch without a full status`. None was run on a lane alone.
- `src/preview/ServerBrowserPage.test.ts`: 18 skipped, needs Playwright's Chromium.

### providers

- **Answered: the `ProviderSwitch.integration.test.ts` hang** (core lane's `8ff0f64a6de9`, exit 124 after `"provider_turn.updated" cannot move ProviderTurn from new to completed`). Cause: this lane's `61c7442a03` (train id) enforced `ProviderTurnStatus`; the session manager drops a snapshot an enforced lifecycle refuses, so the completed turn Codex reports after a switch never reached the orchestrator and every switch case waited past its timeout, whose scope could not close. The lane's own `532db58064` (declares `new -> completed by OpenProviderTurn`, keeps the turn lifecycle observed) fixed it; core measured on `a522181a`, between the two. Reproduced here by putting both back (exit 124, same message). Held by `f585a9f20680`: `ProviderSessionManager.test.ts` "forwards a turn first reported completed" (fails in 10 s on the bug, instead of hanging) and two tests in `providers.onto.test.ts` (the declared move, and the seeded property that no turn snapshot is dropped). On `f585a9f2`: `vp test run src/orchestration-v2/ProviderSessionManager.test.ts src/orchestration-v2/testkit/ProviderSwitch.integration.test.ts` 2 files, 88 passed; `ProviderSwitch` alone 42 passed in 123 s.

- `src/provider/CodexManagedRuntime.test.ts > managed Codex primary account shares home state without routing owned tokens through ambient CLI overrides`: red again in pass 6. First lines: `expected { stdout: 'dummy-owned-access', … } to deeply equal { stdout: 'dummy-owned-access', stderr: '', code: 0 }`; the actual stderr is `vibelang/register: …/CodexManagedTokenProtocol.vibe:84:7 - warning EK4837: ProtocolError extends Schema.TaggedError; …`. The helper child compiles the moved Vibe module and prints its warnings. Write `ProtocolError` as a `schema error` declaration, or keep the helper's stderr free of loader notes.
- Earlier note: it failed in the pass 4 whole-suite run. The lane's `64f13204292e` moved `codexLaunchArgs` to Vibe just before; not confirmed as the cause.
- Do not commit the `.d.ts` beside a moved module (`ProviderReleases.d.ts`, `codexLaunchArgs.d.ts`, `CodexDeveloperInstructions.d.ts` were stripped here).

### core

- `packages/onto/docs/build-explainer.py` read `apps/server/src/provider/providers.onto`; the providers lane moved it to `packages/provider-core/src/server/`. Fixed on the train; keep the new path.
