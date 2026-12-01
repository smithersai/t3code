// The test that pins a lowered ontology to its source reads both as text.
declare module "*.onto?raw" {
  const source: string;
  export default source;
}

declare module "*.onto.vibe?raw" {
  const source: string;
  export default source;
}
