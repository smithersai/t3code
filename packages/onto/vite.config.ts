import "vite-plus/test/config";
import { defineConfig } from "vite-plus";
import vibelang from "vibelang-vite";
import onto from "./vite.mjs";

export default defineConfig({
  plugins: [onto(), vibelang()],
  test: { include: ["src/**/*.test.vibe"] },
});
