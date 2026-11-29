import js from "@eslint/js";
import globals from "globals";
import svelte from "eslint-plugin-svelte";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs["flat/recommended"],
  {
    files: ["src/**"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["*.config.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    // Excepción aprobada por el usuario (R2): el HTML sale de `renderMarkdown`, que desactiva el HTML
    // crudo (`html: false`) y limita los esquemas de enlace a una lista blanca (cubierto por sus tests).
    files: ["src/lib/chat/MessageBubble.svelte"],
    rules: { "svelte/no-at-html-tags": "off" },
  },
);
