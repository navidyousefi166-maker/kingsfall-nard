import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  { ignores: ["dist/**", "site/**", "node_modules/**", "android/**"] },
  {
    files: ["src/**/*.tsx", "src/**/*.ts"],
    languageOptions: { parser: ts.parser },
    plugins: { "@typescript-eslint": ts.plugin },
    rules: {
      ...js.configs.recommended.rules,
      "no-undef": "off",
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": ["error", { args: "none" }],
    },
  },
  {
    files: ["*.js", "src/*.js", "tests/*.js"],
    rules: { ...js.configs.recommended.rules, "no-undef": "off" },
  },
];
