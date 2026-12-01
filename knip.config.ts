import vibelang from "vibelang/knip";
// Lowers every .onto file when this configuration loads, then reads each as its lowered Vibe.
import onto, { ontoEntries } from "./packages/onto/knip.mjs";

// Knip reads .vibe files through VibeLang's compiler. The declaration
// sidecars vibelang writes beside them (x.d.vibe.ts, and x.main.d.ts for an entry script) and
// the JavaScript under .vibelang/js are its output.
const config = {
  $schema: "https://unpkg.com/knip@6/schema.json",
  // Exported types are part of our contracts even before they have consumers.
  rules: { types: "off", nsTypes: "off" },
  // These executables are supplied by the OS or installed separately from npm.
  ignoreBinaries: ["eas", "file", "mkfifo", "pkill", "pkg-config", "plutil", "sips"],
  workspaces: {
    ".": {
      // Keep vendored reference repositories outside the root project.
      project: ["*.{js,mjs,cjs,ts,mts,cts}", ".github/**/*.cjs"],
      entry: [
        // CodeRabbit loads its configuration by filename.
        ".coderabbit.config.ts",
        ".github/scripts/thread-transfer-report.cjs",
      ],
      vite: { entry: [".github/**/*.test.cjs"] },
      vitest: { entry: [".github/**/*.test.cjs"] },
    },
    scripts: {
      // Loaded by path or through a CLI option, which knip does not trace.
      entry: [
        // These fixture scripts are injected into a browser page by path.
        "fixtures/*/*.js",
        "knip-schemas.ts",
        "mobile-native-client.ts",
        "setup-worktree.ts",
        "sign-macos.ts",
        "smoke-desktop-app.ts",
        "verify-windows-desktop-artifact.ts",
      ],
      ignoreDependencies: ["agent-device", "esbuild"],
      // The `t3` npm package's files: copied into the package, never imported.
      // knip-schemas.test.ts writes a throwaway project to .knip-test-*, which a
      // knip run beside it in check:changed must not report.
      ignore: ["npm-launcher/**", ".knip-test-*/**"],
    },
    "apps/server": {
      // Vite+ pack entries and the launcher used by installed background services.
      entry: [
        "src/bin.ts!",
        "src/claude-history-worker.ts!",
        "scripts/cli.vibe",
        "scripts/fetch-expo-schema.ts",
        "scripts/probe-claude-fork-local-rollback-replay.ts",
        "scripts/update-test-shard-weights.ts",
        "scripts/verify-background-live.ts",
        "src/provider/testFixtures/*.mjs",
        // graphqlgen reads its config.
        "graphql.config.ts",
      ],
      // The generated operations export every selection's class.
      ignoreIssues: { "**/*.graphql.ts": ["exports", "types", "namespaceMembers"] },
      // Keep the transitive Effect runtime pinned for standalone npm installs.
      // The Vite+ web build prerequisite.
      // Native and disk-loaded provider packages stay external to the bundle; the
      // CLI archive and desktop sidecar stage them from this manifest.
      ignoreDependencies: ["@effect/platform-node-shared", "@t3tools/web", "@napi-rs/keyring"],
    },
    "apps/desktop": {
      // Electron loads these bundles by filename rather than importing them.
      entry: [
        "gnome-extension/extension.js!",
        "src/electron/WindowsForegroundFocusWorker.ts!",
        "src/snapShot/GlobalShiftShortcutWorker.ts!",
        "src/snapShot/RegionSnapShotWorker.ts!",
        "src/snapShot/SnapShotAccessibilityWorker.ts!",
        "src/boot.ts!",
        "src/compileCache.ts!",
        "src/main.ts!",
        "src/preload.ts!",
        "src/preview-pick-preload.ts!",
        "src/preview-pip-preload.ts!",
        "src/mac-permission-preload.ts!",
        "src/preview/Annotation.css!",
      ],
      // The injected runtime resolves Playwright by string; release tooling runs
      // electron-builder from this workspace, outside its package scripts.
      ignoreDependencies: ["playwright-core", "electron-builder"],
    },
    "apps/web": {
      // Worktree setup (scripts/setup-worktree.ts) runs this directly, and evidence
      // fixtures run under node.
      entry: ["scripts/warm-dep-cache.ts", "test/fixtures/**/*.mjs"],
      // UI component modules are copied and adapted as cohesive sets. Keep their
      // named subcomponents even before they have callers; the file audit still
      // reports an entire component module when nothing imports it.
      ignoreIssues: { "src/components/ui/*.tsx": ["exports", "nsExports", "duplicates"] },
    },
    "apps/marketing": {
      // `astro check` runs from the typecheck task in vite.config.ts, which knip does not read.
      ignoreDependencies: ["@astrojs/check"],
    },
    "apps/mobile": {
      // Expo loads plugins and the fingerprint config by string; Metro embeds the browser entry in the native WebView.
      entry: [
        "index.ts!",
        "fingerprint.config.js",
        "plugins/*.cjs",
        "scripts/generate-device-stream.mts",
        "src/features/devices/device-stream.browser.ts!",
        "src/features/browser/preview-stream.browser.ts!",
      ],
      // Fonts are configured as asset paths; Expo autolinks the native packages.
      ignoreDependencies: [
        "@expo-google-fonts/dm-sans",
        "@t3tools/mobile-highlights-native",
        "@t3tools/mobile-review-diff-native",
        "@t3tools/mobile-terminal-native",
      ],
    },
    "apps/mobile/modules/t3-source-text": {
      // React Native codegen discovers component specifications by filename.
      entry: ["src/*NativeComponent.ts!"],
    },
    "infra/task-cache": {
      ignore: ["vendor/**"],
      // The bootstrap and Vite+ hook are loaded by shell/package configuration.
      entry: [
        "alchemy.run.ts!",
        "scripts/install.ts",
        "scripts/install-ci.ts",
        "src/runHook.ts",
        "src/flush.ts",
        "src/nativeRunHook.js",
        "src/preload.mjs",
      ],
    },
    "infra/relay": {
      entry: ["alchemy.run.ts!", "src/persistence/schema.ts!"],
    },
    "packages/*": {
      // These workspace packages are private to this monorepo.
      includeEntryExports: true,
    },
    "packages/onto": {
      includeEntryExports: true,
      // The example ontology is compiled on its own; the CLI is started by path.
      entry: ["examples/*.onto", "src/cli/Main.vibe"],
      // docs/evidence/bad holds .onto files that are wrong on purpose: text the explainer quotes, not sources.
      project: ["**/*.{js,mjs,cjs,ts,mts,cts,vibe,vibex,onto}", "!docs/evidence/**"],
    },
    "packages/effect-acp": {
      includeEntryExports: true,
      entry: ["test/fixtures/*.ts"],
      // Generated upstream protocol definitions are retained as a complete set.
      ignoreIssues: { "src/_generated/**": ["exports", "types"] },
    },
    "packages/effect-codex-app-server": {
      includeEntryExports: true,
      entry: ["test/fixtures/*.ts"],
      ignoreIssues: { "src/_generated/**": ["exports", "types"] },
    },
    "packages/source-control-github": {
      // graphqlgen reads its config; the generated operations export every selection's class.
      entry: ["graphql.config.ts", "scripts/measure-pr-preview.ts"],
      ignoreIssues: { "**/*.graphql.ts": ["exports", "types", "namespaceMembers"] },
    },
  },
} as { ignore?: string | string[] };

// vibelang/knip 0.0.15 copies an import from a module block (`import { x } from throwing`) into the
// TypeScript it returns, which is not TypeScript, so knip reads none of that module's imports.
// Fixed in vibelang 2830030941af; drop this wrapper with the release that has it.
const BLOCK_IMPORT = /^import\s[^"';]*?\sfrom\s+[A-Za-z_$][\w$]*[ \t]*$/gm;
const vibe = (text: string, path: string): string => vibelang(text, path).replace(BLOCK_IMPORT, "");

type Workspace = { entry?: string[]; includeEntryExports?: boolean };
const workspaces = config.workspaces as Record<string, Workspace>;

// Other modules import an ontology as the Vibe it lowers to, ./x.onto.vibe, which is generated and
// ignored by git: each .onto source is an entry of its workspace. packages/onto names its own above.
for (const [workspace, sources] of Object.entries(
  ontoEntries(import.meta.dirname, ["apps", "packages", "infra"]),
)) {
  if (workspace === "packages/onto") continue;
  const own = workspaces[workspace] ?? { ...workspaces[`${workspace.split("/")[0]}/*`] };
  workspaces[workspace] = { ...own, entry: [...(own.entry ?? []), ...sources] };
}

export default {
  ...config,
  compilers: { vibe, vibex: vibe, onto },
  ignore: [
    ...[config.ignore ?? []].flat(),
    "**/*.d.vibe.ts",
    "**/*.d.vibex.ts",
    ".vibelang/**",
    "**/.vibelang/js/**",
    "**/*.main.d.ts",
  ],
  ignoreDependencies: [
    ...[config.ignoreDependencies ?? []].flat(),
    "vibelang",
    "vibelang-vite",
    "vibelang-unplugin",
    "vibelang-runtime",
    "eslint",
    "typescript-eslint",
  ],
};
