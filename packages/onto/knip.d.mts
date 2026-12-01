/**
 * The knip compiler for `.onto`: the text of the lowered file, read as Vibe.
 * Importing this module lowers every source first.
 *
 * @throws {Error} When the Vibe compiler cannot read the lowered file.
 */
export default function onto(source: string, path: string): string;
