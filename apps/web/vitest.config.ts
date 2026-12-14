import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": resolve(__dirname, "./src") },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // Bootstrap, config and pure type files have no logic worth testing.
      exclude: [
        "src/main.tsx",
        "src/types.ts",
        "src/lib/queryClient.ts",
        "src/**/*.test.{ts,tsx}",
        "src/test/**",
      ],
      // Gate: fail the build if coverage regresses below these levels.
      thresholds: { lines: 84, statements: 84, functions: 78, branches: 70 },
    },
  },
});
