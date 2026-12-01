// Installs the project's git hooks on `npm install` (package.json's "prepare"): points git at the tracked .githooks/
// folder, whose pre-commit hook runs `npm run check`. Does nothing outside a git checkout of this folder (a download
// without git, or the project inside another repository), and leaves a hooks setup it didn't make alone, saying how to
// add the check to it.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "..");
export const HOOKS_PATH = ".githooks";

/** What git says about the folder npm installed in. */
export interface GitState {
  /** The folder's path inside its git checkout ("" at the top), or null outside git or with no git installed. */
  prefix: string | null;
  /** git's core.hooksPath, or null when it isn't set. */
  hooksPath: string | null;
  /** Whether git's own hooks folder already holds a pre-commit hook. */
  ownPreCommit: boolean;
}

export type HookAction = { kind: "nothing" } | { kind: "install" } | { kind: "leave"; note: string };

/** What to do about the hooks: install them only in a checkout of this folder with no hooks of its own. */
export function hookAction(git: GitState): HookAction {
  if (git.prefix !== "" || git.hooksPath === HOOKS_PATH) return { kind: "nothing" };
  if (git.hooksPath !== null || git.ownPreCommit) {
    return {
      kind: "leave",
      note: `git hooks: left this checkout's own hooks alone; to check each commit, run ${HOOKS_PATH}/pre-commit from its pre-commit hook`,
    };
  }
  return { kind: "install" };
}

function git(args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function readGitState(): GitState {
  const hookFile = git(["rev-parse", "--git-path", "hooks/pre-commit"]);
  return {
    prefix: git(["rev-parse", "--show-prefix"]),
    hooksPath: git(["config", "--get", "core.hooksPath"]),
    ownPreCommit: hookFile !== null && existsSync(resolve(ROOT, hookFile)),
  };
}

// Run as a command, not imported by a test.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === HERE) {
  const action = hookAction(readGitState());
  if (action.kind === "install") {
    git(["config", "core.hooksPath", HOOKS_PATH]);
    console.log(`git hooks: ${HOOKS_PATH}/pre-commit runs \`npm run check\` before each commit`);
  }
  if (action.kind === "leave") console.log(action.note);
}
