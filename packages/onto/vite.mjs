// The onto Vite plugin: `vp test`, `vp dev` and `vp build` lower every `.onto`
// file before they read a source, and a running dev server or test watcher
// lowers again when one changes. The lowered `x.onto.vibe` then goes through
// the Vibe plugin like any other Vibe file.
import { compileOntoSync } from "./sync.mjs";

/**
 * @param {{ cwd?: string }} [options] `cwd` is any directory inside the onto project.
 * @returns {import("vite").Plugin}
 */
export default function onto(options = {}) {
  let cwd = options.cwd;
  return {
    name: "onto",
    enforce: "pre",
    config(config) {
      cwd ??= config.root ?? process.cwd();
      compileOntoSync({ cwd });
    },
    configureServer(server) {
      const lowerAgain = (file) => {
        if (!file.endsWith(".onto")) return;
        try {
          compileOntoSync({ cwd });
        } catch (error) {
          server.config.logger.error(error instanceof Error ? error.message : String(error));
        }
      };
      server.watcher.add("**/*.onto");
      server.watcher.on("add", lowerAgain);
      server.watcher.on("change", lowerAgain);
      server.watcher.on("unlink", lowerAgain);
    },
  };
}
