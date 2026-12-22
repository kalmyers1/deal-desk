import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// Layer rules (who may import whom) are enforced by dependency-cruiser.
// This file handles code quality and the "no system clock, no unseeded
// randomness" rule for everything outside the screens.
export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts", "e2e/**/*.ts"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["src/ui/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    files: ["src/engine/**/*.ts", "src/sim/**/*.ts", "src/game/**/*.ts", "src/schema/**/*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "No system clock here. Use CalendarDate from src/engine/calendarDate." },
        { name: "performance", message: "No system clock here." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use a seeded stream from src/sim/rng." },
      ],
    },
  },
  {
    files: ["*.cjs"],
    languageOptions: { globals: { ...globals.node }, sourceType: "commonjs" },
  },
);
