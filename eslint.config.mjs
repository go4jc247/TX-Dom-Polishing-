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

// A file has at most 500 lines (STATIC-001; Palladium counts newlines, as this does with nothing skipped).
const MAX_LINES = ["error", { max: 500, skipBlankLines: false, skipComments: false }];

function rulesFor(language = JS) {
  return {
    ...(language === TS ? typeRules() : {}),
    ...Object.fromEntries(CONV.map((name) => [name, "error"])),
    // Size and complexity (STATIC-001 to STATIC-006).
    "max-lines": MAX_LINES,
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
    // No shared globals.
    "no-global-assign": "error",
    "no-restricted-syntax": ["error", ...NO_GLOBALS],
  };
}

// No shared globals (ARCH-004, R-020): module state stays behind its own module's functions.
const NO_GLOBALS = [
  {
    selector: "ExportNamedDeclaration > VariableDeclaration[kind!='const']",
    message:
      "An exported `let` is a global every importer shares and can see change. Rule: no shared mutable globals. " +
      "Export a const, or keep the value in its module behind functions that read and change it.",
  },
  {
    selector: "TSModuleDeclaration[kind='global']",
    message:
      "`declare global` adds a global. Rule: no globals; export what other modules need and import it where it's used.",
  },
  {
    selector: "AssignmentExpression > MemberExpression.left[object.name=/^(globalThis|window|self)$/]",
    message:
      "This puts a value on the global object, where any code can read or change it. Rule: no globals; export it " +
      "from a module and import it where it's used.",
  },
];

// The rules engine is pure (ARCHITECTURE.md, src/engine/): no page, network, timers, clock or randomness.
const ENGINE_WHY =
  "Rule: the rules engine (src/engine/) never touches the page, the network, timers, the clock or Math.random, so " +
  "every game replays exactly from its seed and moves. Pass what it needs in as plain data from src/host/.";
const ENGINE_GLOBALS = [
  ["window", "document", "navigator", "location", "localStorage", "sessionStorage", "indexedDB", "self"],
  ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Request", "Response"],
  ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "setImmediate", "clearImmediate"],
  ["requestAnimationFrame", "cancelAnimationFrame", "queueMicrotask", "Date", "performance", "crypto"],
  ["globalThis", "process", "Buffer", "require"],
]
  .flat()
  .map((name) => ({ name, message: `\`${name}\` is outside the engine's reach. ${ENGINE_WHY}` }));
const engineRules = {
  "no-restricted-globals": ["error", ...ENGINE_GLOBALS],
  "no-restricted-properties": [
    "error",
    { object: "Math", property: "random", message: `Math.random is unseeded. ${ENGINE_WHY} Use src/engine/rng.ts.` },
  ],
  "@typescript-eslint/no-restricted-imports": [
    "error",
    {
      patterns: [
        {
          regex: "^(?!\.{1,2}/)",
          message: `The engine imports only its own files, never Node or a package. ${ENGINE_WHY}`,
        },
      ],
    },
  ],
};

// Screens draw and send moves; they never change game state (ARCHITECTURE.md, src/client/screens/).
const SCREENS_WHY =
  "Rule: screens (src/client/screens/) never change game state: they draw what src/client/ui/ decides and send " +
  "the player's moves through the callbacks they are given; only the host (src/host/) applies a move.";
const STATE_CHANGERS = ["apply", "applyHost", "newGame", "applyMoon", "applyMoonHost", "newMoonGame"];
const STATE_CHANGER = `/^(${STATE_CHANGERS.join("|")})$/`;
const screensRules = {
  "no-restricted-syntax": [
    "error",
    ...NO_GLOBALS,
    {
      selector: `MemberExpression[object.object.name='GAMES'][property.name=${STATE_CHANGER}]`,
      message: `A screen may not run a game's ${STATE_CHANGERS.join(", ")}. ${SCREENS_WHY}`,
    },
    {
      selector: `VariableDeclarator[init.object.name='GAMES'] > ObjectPattern > Property[key.name=${STATE_CHANGER}]`,
      message: `A screen may not take a game's ${STATE_CHANGERS.join(", ")}. ${SCREENS_WHY}`,
    },
  ],
  "@typescript-eslint/no-restricted-imports": [
    "error",
    {
      patterns: [
        { regex: "(^|/)host/", message: `A screen may not use the room host. ${SCREENS_WHY}` },
        {
          regex: "(^|/)state/[^/]+\.ts$",
          allowTypeImports: true,
          message: `A screen may read the client state's types, never run its reducer or controller. ${SCREENS_WHY}`,
        },
        {
          regex: "(^|/)engine/",
          importNames: STATE_CHANGERS,
          message: `A screen may not import the engine's moves. ${SCREENS_WHY}`,
        },
      ],
    },
  ],
};

const base = {
  plugins: { sonarjs },
  // Comments can't switch a rule off (R-020); tools/check-rules.ts also fails on any such comment.
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
};
const tsBase = {
  plugins: { sonarjs, "@typescript-eslint": tseslint.plugin },
  linterOptions: base.linterOptions,
  languageOptions: { parser: tseslint.parser, ecmaVersion: "latest", sourceType: "module" },
};
const DECLARATIONS = ["**/*.d.ts", "**/*.d.mts", "**/*.d.cts"];
const TS_FILES = ["**/*.ts", "**/*.mts", "**/*.cts"];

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
  { ...tsBase, files: TS_FILES, ignores: DECLARATIONS, rules: rulesFor(TS) },
  // Declaration files describe code, so only TypeScript's own rules and the file length apply to them.
  { ...tsBase, files: DECLARATIONS, rules: { ...typeRules(), "max-lines": MAX_LINES } },
  { files: ["src/engine/**/*.ts"], rules: engineRules },
  { files: ["src/client/screens/**/*.ts"], rules: screensRules },
];
