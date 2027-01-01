import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyShared, findFunctions, run } from "./sync.mjs";

const shared = findFunctions("function a() {\n  return 2;\n}\n");

test("replaces a stale copy and leaves the rest alone", () => {
  const out = applyShared("// keep\nfunction a() {\n  return 1;\n}\nconst x = 1;\n", shared, ["a"]);
  assert.equal(out.text, "// keep\nfunction a() {\n  return 2;\n}\nconst x = 1;\n");
  assert.deepEqual(out.changed, ["a"]);
});

test("identical copy is not a change", () => {
  assert.deepEqual(applyShared("function a() {\n  return 2;\n}\n", shared, ["a"]).changed, []);
});

test("a missing function is an error", () => {
  assert.throws(() => applyShared("const a = 1;\n", shared, ["a"]), /not found/);
});

test("the repository is in sync", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  assert.deepEqual(run({ root: resolve(dir, "..", ".."), dir, check: true }).stale, []);
});
