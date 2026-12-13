import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["**/dist/**", "**/.wrangler/**", "apps/web/**", "contracts/**"]),
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.strict],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
]);
