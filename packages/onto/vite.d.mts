import type { Plugin } from "vite-plus";

/**
 * The onto Vite plugin: lowers every `.onto` file when the configuration loads
 * and again when a dev server or test watcher sees one change. `cwd` is any
 * directory inside the onto project (default: the Vite root).
 *
 * @throws {never}
 */
export default function onto(options?: { readonly cwd?: string }): Plugin;
