import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  {
    // docs/labs — байтовое зеркало канона Google Drive (SHA256 сверяется с
    // manifest.json): линтовать/автофиксировать его нельзя — только дословная копия.
    ignores: ["dist/**", "coverage/**", "node_modules/**", "tests/visual/artifacts/**", "docs/labs/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",
      "no-var": "error",
      // Компилятор React не может верифицировать ручной мемо поверх внешних
      // вызовов (loadJSON / normalizeDoc / getPresets) — даёт ложные срабатывания.
      "react-hooks/preserve-manual-memoization": "off",
    },
  },
  {
    // инфраструктурные скрипты — Node-глобалы и console
    files: ["scripts/**/*.mjs", "tests/**/*.mjs", "*.config.js"],
    languageOptions: {
      // document/window используются внутри page.evaluate (браузерный контекст puppeteer)
      globals: {
        console: "readonly",
        process: "readonly",
        URL: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        HTMLCanvasElement: "readonly",
        MutationObserver: "readonly",
        fetch: "readonly",
        document: "readonly",
        window: "readonly",
        navigator: "readonly",
        localStorage: "readonly",
        Event: "readonly",
        Buffer: "readonly",
        Uint8Array: "readonly",
      },
    },
    rules: { "no-console": "off" },
  },
);
