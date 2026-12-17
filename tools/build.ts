// Builds the client into dist/ (or the folder given): `node tools/build.ts [outDir]`.
//
// - index.html: the template with the bundled script and styles inline and a version stamp (tools/page.ts). The script
//   carries the bot worker's own bundle as a string, which it starts as a Web Worker (src/client/web/bot-thread.ts),
//   and the bot tournament's worker's the same way (src/client/web/tourney-thread.ts).
// - assets/<name>-<hash>.<ext>: images and sounds the client imports, named by content and cached for good. Files
//   from earlier builds are kept, so a page saved on a phone still finds what it refers to.
// - study.html: John's Tennessee 51 study page (src/study/), built the same way with its own worker; not linked from
//   the game. Installable: study.webmanifest and its own service worker, study-sw.js, for that page only.
// - table-3d.html: John's 3D table scene, copied as it is (assets/table-3d/), a page of its own for now.
// - bracket-preview.html: the tournament screen on its own (src/preview/), its script and styles inline; not linked
//   from the game.
// - sw.js, the service worker; manifest.json and icons/, at fixed addresses, checked on every load.
//
// Every file is written whole and renamed into place, and the page last, so it never refers to files not yet written.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildOptions, OutputFile } from "esbuild";
import { build as bundle } from "esbuild";
import { assemblePage, versionLabel } from "./page.ts";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "..");
const WEB = join(ROOT, "src/client/web");
/** The commit John took the rebuilt app over at: the version number counts the changes since. */
const HANDOVER = "be1d19da2343e90413fdec00c1c8d7ba36ed2f5d";

/** Icons at fixed addresses, from the old game's images: [from, to]. */
const ICONS: readonly (readonly [string, string])[] = [
  ["assets/images/manifest-icon-192.png", "icons/icon-192.png"],
  ["assets/images/manifest-icon-512.png", "icons/icon-512.png"],
  ["assets/images/icon-180.png", "icons/apple-touch-icon.png"],
];

/** John's 3D table scene (2026-12-16), a page of its own until it draws the real game, and the domino set it carves from: [from, to]. */
const PAGES: readonly (readonly [string, string])[] = [
  ["assets/table-3d/table-scene.html", "table-3d.html"],
  ["assets/table-3d/domino-kit.html", "domino-kit.html"],
];

/** A page of PAGES with its version label and, where it asks for it, the engine for the 3D table (src/table3d/). */
function pageOf(html: string, label: string, engine: string): string {
  return html.replaceAll("{{label}}", label).replace("<!--tx42-engine-->", () => `<script>${engine}</script>`);
}

const COMMON: BuildOptions = {
  bundle: true,
  write: false,
  format: "iife",
  target: ["es2022", "safari16"],
  minify: true,
  legalComments: "none",
  charset: "utf8",
  logLevel: "silent",
};

export interface Built {
  readonly version: string;
  /** Every file written, relative to the output folder. */
  readonly files: readonly string[];
}

/** Writes a whole file and then renames it into place, so the server never reads half of one. */
function write(outDir: string, path: string, contents: string | Uint8Array): void {
  const file = join(outDir, path);
  const temp = `${file}.${process.pid}.tmp`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(temp, contents);
  renameSync(temp, file);
}

/** Size of a file already written, or -1 if there is none. */
function sizeOf(file: string): number {
  return existsSync(file) ? statSync(file).size : -1;
}

function only(outputs: readonly OutputFile[], outDir: string, path: string): string {
  const found = outputs.find((o) => relative(outDir, o.path).replaceAll("\\", "/") === path);
  return found?.text ?? "";
}

/** Bundles the page's bot thread (R-043), which the page carries as BOT_WORKER_SOURCE and starts from a Blob. */
async function bundleBotWorker(outDir: string): Promise<string> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    entryPoints: [join(WEB, "bot-worker.ts")],
    outfile: join(outDir, "bot-worker.js"),
  });
  const code = outputFiles[0]?.text ?? "";
  if (code === "") throw new Error("the bot worker's bundle came out empty");
  return code;
}

/** Bundles the bot tournament's thread (R-099), which the page carries as TOURNEY_WORKER_SOURCE. */
async function bundleTourneyWorker(outDir: string): Promise<string> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    entryPoints: [join(WEB, "tourney-worker.ts")],
    outfile: join(outDir, "tourney-worker.js"),
  });
  const code = outputFiles[0]?.text ?? "";
  if (code === "") throw new Error("the tournament worker's bundle came out empty");
  return code;
}

/** Bundles the page's script and styles, and names each file they import by its content. */
async function bundlePage(outDir: string): Promise<{ script: string; style: string; assets: readonly OutputFile[] }> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    define: {
      BOT_WORKER_SOURCE: JSON.stringify(await bundleBotWorker(outDir)),
      TOURNEY_WORKER_SOURCE: JSON.stringify(await bundleTourneyWorker(outDir)),
    },
    entryPoints: [join(ROOT, "src/client/main.ts")],
    outdir: outDir,
    entryNames: "[name]",
    assetNames: "assets/[name]-[hash]",
    publicPath: "/",
    loader: { ".png": "file", ".jpg": "file", ".mp3": "file" },
  });
  const assets = outputFiles.filter((o: OutputFile) =>
    relative(outDir, o.path).replaceAll("\\", "/").startsWith("assets/"),
  );
  return { script: only(outputFiles, outDir, "main.js"), style: only(outputFiles, outDir, "main.css"), assets };
}

/** One script bundled on its own, as text. */
async function bundleOne(
  entry: string,
  outfile: string,
  define: Record<string, string> = {},
  globalName?: string,
): Promise<string> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    define,
    entryPoints: [entry],
    outfile,
    ...(globalName === undefined ? {} : { globalName }),
  });
  const code = outputFiles[0]?.text ?? "";
  if (code === "") throw new Error(`the bundle of ${entry} came out empty`);
  return code;
}

/**
 * The study page (src/study/): its template with the version label filled in and its script, carrying its worker's
 * bundle as STUDY_WORKER_SOURCE, added just before `</body>`. The template has no marks inside tags, so prettier can
 * format it.
 */
async function buildStudy(outDir: string, label: string): Promise<string> {
  const study = join(ROOT, "src/study");
  const worker = await bundleOne(join(study, "worker.ts"), join(outDir, "study-worker.js"));
  const script = await bundleOne(join(study, "page.ts"), join(outDir, "study.js"), {
    STUDY_WORKER_SOURCE: JSON.stringify(worker),
  });
  if (/<\/script|<!--/i.test(script)) throw new Error("the study page's script would end its element early");
  const template = readFileSync(join(study, "study.html"), "utf8").replace("{{label}}", label);
  const [head, tail] = template.split("</body>");
  if (head === undefined || tail === undefined) throw new Error("the study page's template has no </body>");
  return `${head}<script>${script}</script>\n  </body>${tail}`;
}

/** The tournament screen's preview page (src/preview/): its template with its script and styles inline. */
async function buildPreview(outDir: string): Promise<string> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    entryPoints: [join(ROOT, "src/preview/bracket.ts")],
    outdir: join(outDir, "preview"),
    entryNames: "[name]",
  });
  const script = only(outputFiles, outDir, "preview/bracket.js");
  const style = only(outputFiles, outDir, "preview/bracket.css");
  if (script === "") throw new Error("the preview page's bundle came out empty");
  if (/<\/script|<!--/i.test(script)) throw new Error("the preview page's script would end its element early");
  if (/<\/style/i.test(style)) throw new Error("the preview page's styles would end their element early");
  const template = readFileSync(join(ROOT, "src/preview/bracket.html"), "utf8");
  const [head, tail] = template.split("</body>");
  if (head === undefined || tail === undefined) throw new Error("the preview page's template has no </body>");
  const withStyle = head.replace("</head>", `<style>${style}</style>\n  </head>`);
  return `${withStyle}<script>${script}</script>\n  </body>${tail}`;
}

async function bundleWorker(outDir: string): Promise<string> {
  const { outputFiles = [] } = await bundle({
    ...COMMON,
    entryPoints: [join(WEB, "sw.ts")],
    outfile: join(outDir, "sw.js"),
  });
  return outputFiles[0]?.text ?? "";
}

/**
 * The rebuilt app's changes so far: the commits since John took it over from Josh (be1d19d, 2026-12-04), counted by
 * git. Null where git can't count them (no git, or a shallow clone without that commit): the page then has no label.
 */
function changesSinceHandover(): number | null {
  try {
    const count = execFileSync("git", ["rev-list", "--count", `${HANDOVER}..HEAD`], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return Number.parseInt(count.trim(), 10);
  } catch {
    return null;
  }
}

export async function buildClient(outDir: string): Promise<Built> {
  const { script, style, assets } = await bundlePage(outDir);
  if (script === "") throw new Error("the page's bundle came out empty");
  const label = versionLabel(changesSinceHandover());
  const page = assemblePage(readFileSync(join(WEB, "index.html"), "utf8"), script, style, label);
  const files: string[] = [];
  for (const asset of assets) {
    const path = relative(outDir, asset.path).replaceAll("\\", "/");
    // Same name, same content; one of another size is a write an earlier build never finished.
    if (sizeOf(asset.path) !== asset.contents.byteLength) write(outDir, path, asset.contents);
    files.push(path);
  }
  write(outDir, "sw.js", await bundleWorker(outDir));
  write(outDir, "manifest.json", readFileSync(join(WEB, "manifest.json")));
  for (const [from, to] of ICONS) write(outDir, to, readFileSync(join(ROOT, from)));
  const engine = await bundleOne(join(ROOT, "src/table3d/engine.ts"), join(outDir, "table3d-engine.js"), {}, "TX42");
  for (const [from, to] of PAGES) write(outDir, to, pageOf(readFileSync(join(ROOT, from), "utf8"), label, engine));
  write(outDir, "study-sw.js", await bundleOne(join(ROOT, "src/study/sw.ts"), join(outDir, "study-sw.js")));
  write(outDir, "study.webmanifest", readFileSync(join(ROOT, "src/study/study.webmanifest")));
  write(outDir, "study.html", await buildStudy(outDir, label));
  write(outDir, "bracket-preview.html", await buildPreview(outDir));
  write(outDir, "index.html", page.html);
  files.push(
    "study-sw.js",
    "study.webmanifest",
    "study.html",
    "bracket-preview.html",
    "sw.js",
    "manifest.json",
    ...ICONS.map(([, to]) => to),
    ...PAGES.map(([, to]) => to),
    "index.html",
  );
  return { version: page.version, files };
}

// Run as a command, not imported by a test.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === HERE) {
  const outDir = resolve(process.argv[2] ?? join(ROOT, "dist"));
  const { version, files } = await buildClient(outDir);
  console.log(`built ${files.length} files into ${outDir}, version ${version}`);
}
