import "vite-plus/test/config";
import { defineConfig } from "vite-plus";
import vibelang from "vibelang-vite";

export default defineConfig({
  plugins: [vibelang()],
  test: { include: ["src/**/*.test.vibe"] },
});
