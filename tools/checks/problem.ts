// A broken project rule, as the checks in tools/checks/ report it.

export interface Problem {
  /** The file, relative to the project's top folder. */
  file: string;
  /** The 1-based line the problem is on. */
  line: number;
  /** What is wrong and what the rule is, in plain words, for a reader with no other context. */
  message: string;
}

/** How a problem is printed: where it is, then what is wrong. */
export function formatProblem(problem: Problem): string {
  return `${problem.file}:${problem.line}\n  ${problem.message}`;
}
