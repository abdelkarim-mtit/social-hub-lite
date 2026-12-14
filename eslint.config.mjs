import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/*.config.{js,mjs,cjs,ts}",
      "eslint.config.mjs",
      "**/.playwright-mcp/**",
      "packages/database/prisma/migrations/**",
      // Test/tooling artifacts and standalone scripts (not app source).
      "**/.stryker-tmp/**",
      "**/test-results/**",
      "**/playwright-report/**",
      "**/*-snapshots/**",
      "apps/api/scripts/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Backend / shared packages — Node environment.
  {
    files: ["apps/api/**/*.ts", "packages/**/*.ts"],
    languageOptions: { globals: { ...globals.node } },
  },

  // Frontend — browser environment + React hooks rules.
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },

  // Project-wide tweaks: keep the existing codebase green while surfacing hints.
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-empty": ["warn", { allowEmptyCatch: true }],
    },
  },
);
