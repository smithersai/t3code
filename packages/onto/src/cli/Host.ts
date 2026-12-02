/** The host calls the CLI needs that no Effect service covers. */

/**
 * The command-line arguments after the script path.
 *
 * @throws {never}
 */
export const argv = (): ReadonlyArray<string> => process.argv.slice(2);

/**
 * Sets the exit code the process ends with once the program finishes.
 *
 * @throws {never}
 */
export const exitCode = (code: number): void => {
  process.exitCode = code;
};

/**
 * The directory the command was started in.
 *
 * @throws {never}
 */
export const cwd = (): string => process.cwd();
