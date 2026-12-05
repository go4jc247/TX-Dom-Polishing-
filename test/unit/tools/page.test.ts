import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblePage, stamp, versionLabel } from "../../../tools/page.ts";

const TEMPLATE = `<meta name="tx42-version" content="{{version}}"><style>{{style}}</style><script>{{script}}</script>`;

test("the script and styles go in their places and the version is stamped", () => {
  const { html, version } = assemblePage(TEMPLATE, "go()", "b{}");
  assert.match(version, /^[0-9a-f]{16}$/);
  assert.equal(html, `<meta name="tx42-version" content="${version}"><style>b{}</style><script>go()</script>`);
});

test("the version changes when the script or the styles change, and not otherwise", () => {
  const first = assemblePage(TEMPLATE, "go()", "b{}").version;
  assert.equal(assemblePage(TEMPLATE, "go()", "b{}").version, first);
  assert.notEqual(assemblePage(TEMPLATE, "go(1)", "b{}").version, first);
  assert.notEqual(assemblePage(TEMPLATE, "go()", "i{}").version, first);
});

test("dollar patterns in the bundle are copied as written", () => {
  const script = "a.replace(/x/,'$&$1$$')+`$'`";
  assert.ok(assemblePage(TEMPLATE, script, "").html.includes(`<script>${script}</script>`));
});

test("a script that would end its element or open a comment is refused", () => {
  assert.throws(() => assemblePage(TEMPLATE, "s='</script>'", ""), /script/);
  assert.throws(() => assemblePage(TEMPLATE, "s='</SCRIPT '", ""), /script/);
  assert.throws(() => assemblePage(TEMPLATE, "s='<!--'", ""), /script/);
});

test("styles that would end their element are refused", () => {
  assert.throws(() => assemblePage(TEMPLATE, "", "b{content:'</style>'}"), /style/);
});

test("a template missing a mark, or holding one twice, is refused", () => {
  assert.throws(() => assemblePage(TEMPLATE.replace("{{script}}", ""), "", ""), /\{\{script\}\} exactly once/);
  assert.throws(() => assemblePage(`${TEMPLATE}{{style}}`, "", ""), /\{\{style\}\} exactly once, not 2 times/);
});

test("the stamp is the first 16 hex digits of the SHA-256", () => {
  assert.equal(stamp(""), "e3b0c44298fc1c14");
});

test("the version number people read counts the changes since the handover, as 15.N", () => {
  assert.equal(versionLabel(0), "15.0");
  assert.equal(versionLabel(12), "15.12");
  assert.equal(versionLabel(null), "");
  assert.equal(versionLabel(-1), "");
  assert.equal(versionLabel(Number.NaN), "");
});

test("the label goes where the template asks for it and changes the stamp; templates without it are fine", () => {
  const labelled = `<meta name="tx42-label" content="{{label}}">${TEMPLATE}`;
  const page = assemblePage(labelled, "go()", "b{}", "15.3");
  assert.ok(page.html.startsWith('<meta name="tx42-label" content="15.3">'));
  assert.notEqual(assemblePage(labelled, "go()", "b{}", "15.4").version, page.version);
  assert.equal(assemblePage(TEMPLATE, "go()", "b{}", "15.3").version, assemblePage(TEMPLATE, "go()", "b{}").version);
  assert.throws(() => assemblePage(labelled, "go()", "b{}", '1"><script>'), /digits and dots/);
});
