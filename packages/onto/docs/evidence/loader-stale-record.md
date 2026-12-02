# A stale loader record makes every spawned child compile the whole project

For VibeLang. Measured 2026-12-01 on `vibelang@0.0.15` (the npm tarball T3 Code installs), Node 24.22.2, Linux x64, 4 vCPU. No T3 Code code is needed: the project below is 401 generated `.vibe` modules.

## What happens

`vibelang/register` gets a project's compiled modules from, in order: the compile cache (default `$(tmpdir)/vibelang-cache-<user>`), then the committed loader record (`.vibelang/js/.loader/<config>.json`), then a whole-project compile. When any input has changed since the record was written, the record misses, so a process whose cache is empty compiles the whole project. Two common cases leave the cache empty:

1. **A child with its own `TMPDIR`.** The default cache lives under `tmpdir()`, so a child that tests give a private temporary directory never sees the parent's or a sibling's cache. Every such child compiles everything.
2. **Children started together.** Nothing serializes the compile. Children that miss at the same moment all compile, each while the others compete for the CPU (1.5 s alone became 4.5 s each with four at once).

In T3 Code's server (about 1,900 modules), one compile is about 25 s and 4 GB, and the suite spawns many children under `--import vibelang/register` (`scripts/acp-mock-agent.ts`, token helpers and the like). With a stale record, `AcpAdapterV2.test.ts` alone took 17 minutes in pass 4, and the whole suite did not finish in 25 minutes. A type error anywhere in the project has the same effect, because no record is written at all (`writeLoaderRecord` returns `{ errors }`).

## Reproduction

```sh
mkdir -p /tmp/loader-repro/src && cd /tmp/loader-repro
printf '{ "name": "loader-repro", "private": true, "type": "module" }\n' > package.json
printf '{ "compilerOptions": { "target": "ES2022", "module": "NodeNext", "moduleResolution": "NodeNext", "strict": true, "rewriteRelativeImportExtensions": true, "allowImportingTsExtensions": true, "noEmit": true, "types": ["node"] }, "include": ["src"] }\n' > tsconfig.json
# node_modules: vibelang@0.0.15, effect@4.1.1, typescript, @types/node (here symlinked from a T3 Code install)
N=400; : > src/main.vibe
for i in $(seq 0 $((N-1))); do
  printf 'import * as Effect from "effect/Effect"\nimport * as Schema from "effect/Schema"\nexport const Item%d = Schema.Struct({ id: Schema.Number, name: Schema.String })\nexport const value%d = (n: number): number => n * %d + 1\nexport const load%d = (n: number) => Effect.succeed(value%d(n))\n' $i $i $i $i $i > src/m$i.vibe
  printf 'import { value%d } from "./m%d.vibe"\n' $i $i >> src/main.vibe
done
printf 'export const total = %s\n' "$(seq 0 $((N-1)) | sed 's/.*/value&(1)/' | paste -sd+)" >> src/main.vibe
node --input-type=module -e 'import {writeLoaderRecord} from "vibelang/project"; console.log(writeLoaderRecord({project: process.cwd()+"/tsconfig.json"}).modules)'
```

Each child is `node --import vibelang/register --input-type=module -e 'const m = await import("./src/main.vibe"); console.log(m.total)'` run with `VIBELANG_REGISTER_DEBUG=1`; the last column is the loader's own debug line. Two drivers: one runs children one after another, each with a fresh `TMPDIR` from `mkdtemp`, or with one shared `TMPDIR`. The other starts N children at once with one shared `TMPDIR`. Both are below, saved as `/tmp/loader-run.mjs` and `/tmp/loader-par.mjs`.

```js
// /tmp/loader-run.mjs
// Spawns `count` children, each importing src/child.vibe under vibelang/register with
// its own TMPDIR (as tests that isolate their temp files do), and prints each one's time.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
const [root, count = "3", shared] = process.argv.slice(2);
const sharedTmp = shared ? mkdtempSync("/tmp/loader-shared-") : undefined;
for (let i = 0; i < Number(count); i++) {
  const tmp = sharedTmp ?? mkdtempSync("/tmp/loader-child-");
  const started = performance.now();
  const run = spawnSync(
    process.execPath,
    [
      "--import",
      "vibelang/register",
      "--input-type=module",
      "-e",
      'const m = await import("./src/main.vibe"); console.log(m.total)',
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, TMPDIR: tmp, VIBELANG_REGISTER_DEBUG: "1" },
    },
  );
  const debug = (run.stderr.match(
    /(from its loader record|from the cache|compiled \S+ in [^(]*\([^)]*\))/,
  ) ?? ["?"])[0];
  console.log(
    `child ${i}: exit ${run.status}, ${((performance.now() - started) / 1000).toFixed(1)} s, stdout ${run.stdout.trim()}; ${debug}`,
  );
}
```

```js
// /tmp/loader-par.mjs
// Starts `count` children at once, sharing one TMPDIR (one cache), each importing src/main.vibe
// under vibelang/register, and prints how each one got the project.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
const [root, count = "3"] = process.argv.slice(2);
const tmp = mkdtempSync("/tmp/loader-par-");
const started = performance.now();
await Promise.all(
  Array.from(
    { length: Number(count) },
    (_, i) =>
      new Promise((done) => {
        const child = spawn(
          process.execPath,
          [
            "--import",
            "vibelang/register",
            "--input-type=module",
            "-e",
            'const m = await import("./src/main.vibe"); console.log(m.total)',
          ],
          { cwd: root, env: { ...process.env, TMPDIR: tmp, VIBELANG_REGISTER_DEBUG: "1" } },
        );
        let out = "",
          err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("close", (status) => {
          const how = (err.match(
            /(from its loader record|from the cache|compiled \S+ in [^(]*\([^)]*\))/,
          ) ?? ["?"])[0];
          console.log(
            `child ${i}: exit ${status}, ${((performance.now() - started) / 1000).toFixed(1)} s, stdout ${out.trim()}; ${how}`,
          );
          done();
        });
      }),
  ),
);
```

## Results

Record written in 1.5 s, 401 modules.

| Case                                                                           | Children | Each child                                                                                      |
| ------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------- |
| A. Record fresh, own `TMPDIR` each, one after another                          | 3        | 0.7 to 0.9 s, `from its loader record`                                                          |
| B. `src/m7.vibe` edited after the record, own `TMPDIR` each, one after another | 3        | 2.1 to 2.2 s, `compiled … in 1536ms (no entry; record: …/src/m7.vibe changed)`, **every child** |
| C. Same tree, one shared `TMPDIR`, one after another                           | 3        | first 2.1 s `compiled …`; then 0.7 and 0.6 s `from the cache`                                   |
| D. Same tree, one shared `TMPDIR`, **4 at once**                               | 4        | 5.3 to 5.5 s, all four `compiled … in 4518 to 4704ms (no entry; record: …m7.vibe changed)`      |
| E. m7 restored (record fresh), 4 at once                                       | 4        | 0.9 to 1.1 s, `from its loader record`                                                          |

`checkLoaderRecord` after the edit: `{"miss":"/tmp/loader-repro/src/m7.vibe changed"}`.

Commands: `node /tmp/loader-run.mjs $PWD 3` (A, B), `node /tmp/loader-run.mjs $PWD 3 shared` (C), `node /tmp/loader-par.mjs $PWD 4` (D, E).

## What would fix it (for VibeLang to decide)

- One compile per project and input set across processes: a lock file beside the cache entry, so concurrent misses wait for the first instead of compiling again (D).
- A cache location that does not follow `TMPDIR` by default, or a child that inherits the parent's cache directory (`VIBELANG_CACHE_DIR`) when the loader set it up (B).
- Or a loud failure: when the record misses and the process is a child (`NODE_OPTIONS` carries `vibelang/register`), say so once on stderr with the miss, so a test run that crawls names its cause.

T3 Code's workaround until then, in [train.md](../train.md): refresh the records before a test run (`pnpm -r --workspace-concurrency=1 exec node "$PWD/scripts/build-vibelang-declarations.mjs" --record`, then `--check-record`).
