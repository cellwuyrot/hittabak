const path = require("node:path");
const { readdirSync } = require("node:fs");
const {
  cleanupDatabase,
  createIsolatedDatabase,
  runNodeScript,
} = require("./isolated-sqlite-runner.cjs");

const projectRoot = process.cwd();
const isolated = createIsolatedDatabase({
  projectRoot,
  prefix: "security-test",
});
const env = {
  ...process.env,
  DATABASE_URL: isolated.databaseUrl,
  NODE_ENV: "test",
  JWT_SECRET: process.env.JWT_SECRET || "local-security-tests-only-secret-32-chars-minimum",
};

let exitCode = 1;
let activeChild = null;
const handleSignal = (signal) => {
  if (activeChild && !activeChild.killed) activeChild.kill(signal);
};
process.once("SIGINT", () => handleSignal("SIGINT"));
process.once("SIGTERM", () => handleSignal("SIGTERM"));

async function main() {
  const testDirectory = path.join(projectRoot, "tests", "security");
  const testFiles = readdirSync(testDirectory)
    .filter((name) => name.endsWith(".test.ts"))
    .sort()
    .map((name) => path.join("tests", "security", name));

  if (testFiles.length === 0) {
    throw new Error("No security test files were found in tests/security");
  }

  const prismaStatus = await runNodeScript({
    projectRoot,
    relativeScript: "node_modules/prisma/build/index.js",
    args: ["db", "push", "--force-reset"],
    env,
    onChild: (child) => { activeChild = child; },
  });
  activeChild = null;
  if (prismaStatus !== 0) return prismaStatus;

  const testStatus = await runNodeScript({
    projectRoot,
    relativeScript: "node_modules/tsx/dist/cli.mjs",
    args: ["--test", "--test-concurrency=1", ...testFiles],
    env,
    onChild: (child) => { activeChild = child; },
  });
  activeChild = null;
  return testStatus;
}

main()
  .then((status) => { exitCode = status; })
  .catch((error) => {
    console.error("Security test runner failed:", error instanceof Error ? error.message : error);
    exitCode = 1;
  })
  .finally(() => {
    activeChild = null;
    if (!cleanupDatabase(isolated.databasePath)) exitCode = 1;
    process.exitCode = exitCode;
  });
