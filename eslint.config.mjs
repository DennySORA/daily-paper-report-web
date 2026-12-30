import path from "node:path";
import react from "@eslint-react/eslint-plugin";
import eslint from "@eslint/js";
import tailwind from "eslint-plugin-better-tailwindcss";
import a11y from "eslint-plugin-jsx-a11y-x";
import hooks from "eslint-plugin-react-hooks";
import refresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const TYPED = [
  "switch-exhaustiveness-check",
  "consistent-type-imports",
  "consistent-type-exports",
  "no-import-type-side-effects",
  "require-array-sort-compare",
  "prefer-readonly",
  "strict-boolean-expressions",
  "no-unsafe-type-assertion",
  "strict-void-return",
];

export default defineConfig(
  globalIgnores(["dist", "docs"]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      hooks.configs.flat["recommended-latest"],
      react.configs["strict-type-checked"],
      refresh.configs.vite,
      a11y.configs.strict,
    ],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { tailwind },
    settings: {
      "better-tailwindcss": {
        entryPoint: path.join(import.meta.dirname, "src/index.css"),
        detectComponentClasses: true,
      },
    },
    rules: {
      ...Object.fromEntries(TYPED.map((rule) => [`@typescript-eslint/${rule}`, "error"])),
      "preserve-caught-error": "error",
      // Undefined on a page that another machine opens over plain http.
      "no-restricted-properties": [
        "error",
        { object: "navigator", property: "clipboard", message: "Copy with ui/clipboard.ts." },
      ],
      "tailwind/no-unknown-classes": ["error", { ignore: ["group", "group/.+"] }],
      "tailwind/no-conflicting-classes": "error",
      "tailwind/no-duplicate-classes": "error",
      "tailwind/no-deprecated-classes": "error",
    },
  },
  // typescript-eslint misreads the node types of three.
  {
    files: ["src/scenes/**", "src/pro/orbit-engine.ts"],
    rules: { "@typescript-eslint/no-unsafe-class-instance-assignment": "off" },
  },
);
