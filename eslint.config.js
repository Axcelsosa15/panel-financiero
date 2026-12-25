// Linter del panel (nivel 5, mantenimiento). Reglas que atrapan errores reales,
// no estilo: variables sin definir, código que nunca corre, hooks mal usados.
//
// Lo que ya existía el 25 dic 2026 está congelado en eslint-suppressions.json:
// `npm run lint` falla solo con problemas NUEVOS. Al arreglar uno viejo, corre
// `npm run lint:podar` para sacarlo de la lista. Nunca agregues a la lista a mano.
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
