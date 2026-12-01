#!/usr/bin/env node
// Runs the onto CLI from its Vibe source through the Vibe loader.
import "vibelang/register";
await import("../src/cli/Main.vibe");
