import harperConfig from "@harperdb/code-guidelines/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...harperConfig,
  // The shared config resolves `project: './tsconfig.json'` relative to its own
  // package directory, which doesn't exist there. Point the typed-linting parser
  // at this project's tsconfig instead (resolved from the config file's dir).
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // Integration tests use the node:test API, whose `suite`/`test`/`before`/
  // `after` calls intentionally return unawaited promises managed by the runner.
  {
    files: ["integrationTests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
  // Your custom configuration here
  {
    rules: {
      // Override or add custom rules
    },
  },
]);
