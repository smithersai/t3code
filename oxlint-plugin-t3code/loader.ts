// oxlint loads a JS plugin by path, in a Node process started without loader
// options, so `vp lint` and `vp check` could not read the rules written in
// Vibe. This entry registers the Vibe loader, then imports the plugin.
import "vibelang/register";

const { default: plugin } = await import("./index.ts");

export default plugin;
