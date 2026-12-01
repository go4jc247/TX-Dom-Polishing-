// ESLint config for tx-dom. Copied from Palladium's (release 1.16, technologies/eslint/config/eslint.config.mjs) with
// the rules Palladium turned on for this project written in, and the limits Palladium's systems set (see
// docs/LITE-NOTES.md). Don't weaken a rule or a limit to make the check pass: fix the code.
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

// Bug-prone patterns (Palladium CONV-003).
const CONV = [
  "no-dupe-keys",
  "no-unreachable",
  "no-duplicate-case",
  "no-self-assign",
  "no-self-compare",
  "no-unsafe-finally",
  "use-isnan",
  "valid-typeof",
  "no-cond-assign",
  "no-constant-binary-expression",
  "no-func-assign",
  "no-import-assign",
  "no-dupe-else-if",
  "getter-return",
  "no-compare-neg-zero",
  "no-debugger",
  "no-sparse-arrays",
  "no-unsafe-negation",
];

// Each language's unused-variables rule: TypeScript's knows that types are used.
const JS = { unused: "no-unused-vars" };
const TS = { unused: "@typescript-eslint/no-unused-vars" };

// No `any` (TS-002), no `!` non-null assertions (TS-003).
function typeRules() {
  return {
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-non-null-assertion": "error",
  };
}

function rulesFor(language = JS) {
  return {
    ...(language === TS ? typeRules() : {}),
    ...Object.fromEntries(CONV.map((name) => [name, "error"])),
    // Size and complexity (STATIC-002 to STATIC-006).
    "max-lines-per-function": ["error", { max: 50, skipBlankLines: true, skipComments: true }],
    "sonarjs/cognitive-complexity": ["error", 15],
    "max-depth": ["error", 4],
    complexity: ["error", 10],
    "max-params": ["error", 5],
    // No dead code (STATIC-007).
    [language.unused]: ["error", { vars: "all", args: "after-used", caughtErrors: "none" }],
    "no-unused-private-class-members": "error",
    // No var, no == (JS-001, JS-002; TS-004, TS-005).
    "no-var": "error",
    eqeqeq: ["error", "smart"],
  };
}

const base = {
  plugins: { sonarjs },
  linterOptions: { reportUnusedDisableDirectives: "off" },
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
};
const tsBase = {
  plugins: { sonarjs, "@typescript-eslint": tseslint.plugin },
  linterOptions: base.linterOptions,
  languageOptions: { parser: tseslint.parser, ecmaVersion: "latest", sourceType: "module" },
};
const DECLARATIONS = ["**/*.d.ts", "**/*.d.mts", "**/*.d.cts"];

export default [
  // What git ignores is never linted (node_modules is skipped by ESLint itself).
  { ignores: ["dist/**", "data/**", "test-results/**", ".claude/worktrees/**"] },
  { ...base, files: ["**/*.js", "**/*.mjs"], rules: rulesFor() },
  {
    ...base,
    files: ["**/*.cjs"],
    languageOptions: { ...base.languageOptions, sourceType: "commonjs" },
    rules: rulesFor(),
  },
  { ...tsBase, files: ["**/*.ts", "**/*.mts", "**/*.cts"], ignores: DECLARATIONS, rules: rulesFor(TS) },
  // Declaration files describe code, so only TypeScript's own rules apply to them.
  { ...tsBase, files: DECLARATIONS, rules: typeRules() },
];
