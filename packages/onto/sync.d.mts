/**
 * Runs `onto compile --all` in `cwd` (default: the current directory) and waits for it.
 * Returns what the compiler printed.
 *
 * @throws {Error} With the diagnostics, each as `file.onto:line: message`, when a source is not sound.
 */
export declare function compileOntoSync(options?: { readonly cwd?: string }): string;
