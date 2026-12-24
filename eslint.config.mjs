import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import playwright from "eslint-plugin-playwright";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The test rules in e2e/README.md that can be checked: no fixed sleeps, and nothing left on .only.
  {
    files: ["e2e/**/*.spec.ts"],
    plugins: { playwright },
    rules: { "playwright/no-wait-for-timeout": "error", "playwright/no-focused-test": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local scratch scripts, not part of the site.
    "brag-output/**",
    // The e2e tests' build folder and reports (e2e/setup.ts).
    ".e2e-build/**",
    "playwright-report/**",
    "test-results/**",
    // Other sessions' worktrees, with their own build output.
    ".claude/**",
  ]),
]);

export default eslintConfig;
