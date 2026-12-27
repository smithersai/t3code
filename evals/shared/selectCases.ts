/** Repeated and comma-separated --case flags select each fixture once, in suite order. */
export function selectCases<A extends { readonly id: string }>(
  cases: ReadonlyArray<A>,
  flags: ReadonlyArray<string> | undefined,
): ReadonlyArray<A> {
  if (flags === undefined) return cases;
  const requested = new Set(flags.flatMap((value) => value.split(",").map((id) => id.trim())));
  if (requested.size === 0 || requested.has("")) throw new Error("--case needs a case ID.");
  const known = new Set(cases.map((entry) => entry.id));
  const unknown = [...requested].filter((id) => !known.has(id));
  if (unknown.length > 0) throw new Error(`Unknown --case: ${unknown.join(", ")}.`);
  return cases.filter((entry) => requested.has(entry.id));
}
