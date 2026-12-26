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
    rules: {
      "playwright/no-wait-for-timeout": "error",
      "playwright/no-focused-test": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout']",
          message: "No fixed sleeps: wait with expect(...) or expect.poll(...).",
        },
      ],
    },
  },
  // The text sizes are the tokens in globals.css (README.md, "Design direction"). The ignored files hold the one-off
  // display sizes: the Wrapped cards, two page titles, the footer's name and the stats.
  {
    files: ["src/**/*.tsx"],
    ignores: [
      "src/components/wrapped/WrappedCardView.tsx",
      "src/app/wrapped/*/page.tsx",
      "src/app/guides/safest-job-subreddits/page.tsx",
      "src/components/SiteFooter.tsx",
      "src/components/JobRow.tsx",
      "src/app/stats/**",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...["Literal[value=/\\btext-\\[(\\d|clamp)/]", "TemplateElement[value.raw=/\\btext-\\[(\\d|clamp)/]"].map((selector) => ({
          selector,
          message: "Use a text size from globals.css (text-small, text-body, text-lead, head, display).",
        })),
      ],
    },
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
