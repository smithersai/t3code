// @effect-diagnostics-next-line nodeBuiltinImport:off -- Vite config runs before any Effect runtime.
import * as NodeURL from "node:url";

export function sourceAliases(configUrl: string) {
  return {
    "@betteroffice/fonts-cjk": NodeURL.fileURLToPath(
      new URL("./src/components/files/office/fonts-cjk.ts", configUrl),
    ),
  };
}

export function explicitHmrOptions(host: string | undefined, port: number) {
  // Electron needs an explicit target. A wildcard bind lets clients use the page origin.
  if (!host || host === "0.0.0.0" || host === "::") return {};
  return { hmr: { protocol: "ws" as const, host, clientPort: port } };
}
