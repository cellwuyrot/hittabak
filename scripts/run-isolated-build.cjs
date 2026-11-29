const {
  cleanupDatabase,
  createIsolatedDatabase,
  runNodeScript,
} = require("./isolated-sqlite-runner.cjs");

const projectRoot = process.cwd();
const isolated = createIsolatedDatabase({
  projectRoot,
  prefix: "ci-build",
});
const env = {
  ...process.env,
  DATABASE_URL: isolated.databaseUrl,
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
};

let exitCode = 1;
let activeChild = null;
const handleSignal = (signal) => {
  if (activeChild && !activeChild.killed) activeChild.kill(signal);
};
process.once("SIGINT", () => handleSignal("SIGINT"));
process.once("SIGTERM", () => handleSignal("SIGTERM"));

async function main() {
  // Build-time database work is always isolated. No seed is run, so test/demo
  // accounts, sample products, or sample legal details cannot enter build output.
  const prismaStatus = await runNodeScript({
    projectRoot,
    relativeScript: "node_modules/prisma/build/index.js",
    args: ["db", "push", "--force-reset"],
    env,
    onChild: (child) => { activeChild = child; },
  });
  activeChild = null;
  if (prismaStatus !== 0) return prismaStatus;

  const buildStatus = await runNodeScript({
    projectRoot,
    relativeScript: "node_modules/next/dist/bin/next",
    args: ["build", "--webpack"],
    env,
    onChild: (child) => { activeChild = child; },
  });
  activeChild = null;
  return buildStatus;
}

main()
  .then((status) => { exitCode = status; })
  .catch((error) => {
    console.error("Isolated production build failed:", error instanceof Error ? error.message : error);
    exitCode = 1;
  })
  .finally(() => {
    activeChild = null;
    if (!cleanupDatabase(isolated.databasePath)) exitCode = 1;
    process.exitCode = exitCode;
  });
