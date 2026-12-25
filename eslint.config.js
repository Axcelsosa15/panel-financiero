// Linter del panel (nivel 5, mantenimiento). Reglas que atrapan errores reales,
// no estilo: variables sin definir, código que nunca corre, hooks mal usados.
//
// `npm run lint` (server/calidad.js) compara con main: falla solo si un archivo
// tiene más problemas de una regla que en main. Lo viejo no frena.
import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  { ignores: ["dist/**", "node_modules/**", "qa-screenshots/**", "data/**", "public/**", "scriptable/**", ".10x/**"] },
  js.configs.recommended,
  {
    files: ["**/*.{js,jsx,mjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
];
