# VibeLang Zig pilot for t3code

The [manifest](../vibelang-zig.json) describes 1 region on [the baseline](https://github.com/smithersai/t3code/tree/0f43908b428c8740c82230143530b7868412ae84). Each declaration expands into the existing Zig at the specified lines. This is an opt-in experiment. The ordinary build still uses the tracked Zig directly.

## Reproduce

Use Python 3.9+ and a checkout of [VibeLang Zig at 41eb0f7f](https://github.com/smithersai/vibelang-zig/tree/41eb0f7f1dfc2427eae6dc1be5583203c5cd0396). Access to the toolkit is required. Set `KIT` to that checkout and run these commands at the root of this project.

```sh
export PYTHONPATH="$KIT"
python3 -m vibelang_zig check vibelang-zig.json
python3 -m vibelang_zig recover vibelang-zig.json
python3 -m vibelang_zig render vibelang-zig.json apps/web/scripts/ghostty-write-pty.zig | cmp - apps/web/scripts/ghostty-write-pty.zig
(cd "$KIT" && npm ci --ignore-scripts)
python3 -m vibelang_zig measure vibelang-zig.json | node "$KIT/count.cjs"
```

## Evidence

- `apps/web/scripts/ghostty-write-pty.zig` passed Zig 0.17.1 `ast-check`.

Both forward and reverse passes reproduced the sampled code byte for byte. A repeat pass gave the same declarations. The checks cover syntax and generation. Run the normal project tests before switching a build to generated code.

| o200k_base tokens        | Raw | Without source comments |
| ------------------------ | --: | ----------------------: |
| Original regions         |  79 |                      79 |
| Unique declaration files |   6 |                       6 |
| Project manifest         | 198 |                     198 |

The authored input including the manifest uses **125 more tokens**. Counts use js-tiktoken 1.0.21. They exclude these notes, tooling, prompts and generated output. Checking both representations into this branch increases repository size.

## Checks and next test

- Forms with uniqueness checks — ptyBridge.
- Reference checks — No cross-form links declared.

Test the exported function against an independent WebAssembly signature fixture. This bridge is too small to recover the manifest cost by itself.

To roll back the experiment, remove `vibelang-zig.json` and this pilot directory. No project build changes are needed.
