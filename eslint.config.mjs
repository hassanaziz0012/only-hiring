import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local scratch scripts, not part of the site.
    "brag-output/**",
    // The auth tests' build folder and reports (e2e/setup.ts).
    ".e2e-build/**",
    "playwright-report/**",
    "test-results/**",
    // Other sessions' worktrees, with their own build output.
    ".claude/**",
  ]),
]);

export default eslintConfig;
