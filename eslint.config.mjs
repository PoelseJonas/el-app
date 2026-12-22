import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // shadcn's CLI writes this import in new components; ours also knows theme.css.
    files: ["src/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { name: "cn", message: 'Use "@/lib/utils/cn" instead.' },
      ],
    },
  },
  // Turns off ESLint rules that conflict with Prettier. Must come last.
  prettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright output (reports and traces).
    "test-results/**",
    "playwright-report/**",
    // Worktrees of parallel agents, which run their own checks.
    ".claude/**",
  ]),
]);

export default eslintConfig;
