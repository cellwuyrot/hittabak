const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  copyFileSync,
} = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const sourceRoot = path.resolve(__dirname, "../..");

function makeFixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "hittabak-ci-runner-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of ["scripts", "tests/security", "node_modules/prisma/build", "node_modules/tsx/dist", "node_modules/next/dist/bin"]) {
    mkdirSync(path.join(root, directory), { recursive: true });
  }
  for (const filename of ["isolated-sqlite-runner.cjs", "run-security-tests.cjs", "run-isolated-build.cjs"]) {
    copyFileSync(path.join(sourceRoot, "scripts", filename), path.join(root, "scripts", filename));
  }
  writeFileSync(path.join(root, "tests/security/smoke.test.ts"), "// fixture\n");
  const productionDb = path.join(root, "production.db");
  writeFileSync(productionDb, "PRODUCTION_DATABASE_SENTINEL");
  const log = path.join(root, "runner-log.jsonl");
  return { root, productionDb, log };
}

function fakeCli(phase, envExpected, esm = false) {
  const testsPathMarker = `${path.sep}tests${path.sep}.`;
  return [
    esm ? 'import fs from "node:fs";' : 'const fs = require("node:fs");',
    'const url = process.env.DATABASE_URL || "";',
    'if (!url.startsWith("file:")) process.exit(41);',
    'const db = decodeURIComponent(url.slice(5).split("?")[0]);',
    `if (!db.includes(${JSON.stringify(testsPathMarker)})) process.exit(42);`,
    `if (process.env.NODE_ENV !== ${JSON.stringify(envExpected)}) process.exit(43);`,
    `fs.writeFileSync(db, ${JSON.stringify(`ISOLATED_${phase}`)});`,
    `fs.appendFileSync(process.env.TEST_RUN_LOG, JSON.stringify({ phase: ${JSON.stringify(phase)}, url, db, args: process.argv.slice(2), nodeEnv: process.env.NODE_ENV }) + "\\n");`,
    "",
  ].join("\n");
}

function runFixture(root, scriptName, databaseUrl, log) {
  return spawnSync(process.execPath, [path.join(root, "scripts", scriptName)], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: databaseUrl, TEST_RUN_LOG: log },
  });
}

function readLog(file) {
  return readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

test("security test runner uses an isolated SQLite file and removes it", (t) => {
  const fixture = makeFixture(t);
  writeFileSync(path.join(fixture.root, "node_modules/prisma/build/index.js"), fakeCli("prisma", "test"));
  writeFileSync(path.join(fixture.root, "node_modules/tsx/dist/cli.mjs"), fakeCli("tsx", "test", true));

  const result = runFixture(fixture.root, "run-security-tests.cjs", "file:./production.db", fixture.log);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(readFileSync(fixture.productionDb, "utf8"), "PRODUCTION_DATABASE_SENTINEL");

  const entries = readLog(fixture.log);
  assert.deepEqual(entries.map((entry) => entry.phase), ["prisma", "tsx"]);
  assert.equal(entries[0].url, entries[1].url);
  assert.match(entries[0].db, /\/tests\/\.security-test-/);
  assert.ok(entries[1].args.includes("tests/security/smoke.test.ts"));
  assert.equal(entries[0].args[0], "db");
  assert.equal(entries[0].args[1], "push");
  assert.equal(entries[0].args[2], "--force-reset");
  assert.deepEqual(readdirSync(path.join(fixture.root, "tests", "security")), ["smoke.test.ts"]);
});

test("production build runner never touches the configured application database", (t) => {
  const fixture = makeFixture(t);
  writeFileSync(path.join(fixture.root, "node_modules/prisma/build/index.js"), fakeCli("prisma", "production"));
  writeFileSync(path.join(fixture.root, "node_modules/next/dist/bin/next"), fakeCli("next", "production"));

  const result = runFixture(fixture.root, "run-isolated-build.cjs", "file:./production.db", fixture.log);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(readFileSync(fixture.productionDb, "utf8"), "PRODUCTION_DATABASE_SENTINEL");

  const entries = readLog(fixture.log);
  assert.deepEqual(entries.map((entry) => entry.phase), ["prisma", "next"]);
  assert.equal(entries[0].url, entries[1].url);
  assert.match(entries[0].db, /\/tests\/\.ci-build-/);
  assert.deepEqual(entries[1].args, ["build", "--webpack"]);
  assert.deepEqual(readdirSync(path.join(fixture.root, "tests")), ["security"]);
});

test("runner fails closed when a local CLI is missing and still removes its database", (t) => {
  const fixture = makeFixture(t);
  writeFileSync(path.join(fixture.root, "node_modules/prisma/build/index.js"), fakeCli("prisma", "production"));

  const result = runFixture(fixture.root, "run-isolated-build.cjs", "file:./production.db", fixture.log);
  assert.equal(result.status, 127);
  assert.match(result.stderr, /Required local CLI is missing/);
  assert.equal(readFileSync(fixture.productionDb, "utf8"), "PRODUCTION_DATABASE_SENTINEL");
  assert.deepEqual(readdirSync(path.join(fixture.root, "tests")), ["security"]);
});
