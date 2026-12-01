// Lowers every `.onto` file of the project from a tool's configuration file,
// where nothing is asynchronous yet: knip's config, a Vite plugin's start.
import * as NodeChildProcess from "node:child_process";
import * as NodeURL from "node:url";

const bin = NodeURL.fileURLToPath(new URL("./bin/onto.mjs", import.meta.url));

/**
 * Runs `onto compile --all` in `cwd` and waits for it.
 *
 * @param {{ cwd?: string }} [options]
 * @returns {string} What the compiler printed.
 * @throws {Error} With the diagnostics, each as `file.onto:line: message`, when a source is not sound.
 */
export function compileOntoSync(options = {}) {
  const result = NodeChildProcess.spawnSync(process.execPath, [bin, "compile", "--all"], {
    cwd: options.cwd ?? process.cwd(),
    encoding: "utf8",
    // The compiler runs through the Vibe loader on its own; a parent's loader options must not load it twice.
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`onto compile failed:\n${result.stderr.trim() || result.stdout.trim()}`);
  }
  return result.stdout;
}
