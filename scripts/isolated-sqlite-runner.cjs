const { spawn } = require("node:child_process");
const { closeSync, existsSync, mkdirSync, openSync, realpathSync, unlinkSync } = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

function pathIsInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative !== "" && !relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative);
}

function configuredSqlitePath(databaseUrl, projectRoot) {
  if (typeof databaseUrl !== "string" || !/^file:/i.test(databaseUrl)) return null;

  let rawPath = databaseUrl.slice(5).split("?")[0];
  if (rawPath.startsWith("//")) {
    try {
      rawPath = new URL(databaseUrl).pathname;
    } catch {
      throw new Error("DATABASE_URL contains an invalid SQLite file URL");
    }
  }
  try {
    rawPath = decodeURIComponent(rawPath);
  } catch {
    throw new Error("DATABASE_URL contains invalid percent-encoding");
  }
  if (!rawPath) return null;
  return path.resolve(projectRoot, rawPath);
}

function createIsolatedDatabase({ projectRoot, prefix, originalDatabaseUrl = process.env.DATABASE_URL }) {
  const testsDirectory = path.resolve(projectRoot, "tests");
  mkdirSync(testsDirectory, { recursive: true });
  const canonicalTestsDirectory = realpathSync(testsDirectory);
  let databasePath;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const filename = `.${prefix}-${process.pid}-${randomBytes(12).toString("hex")}.db`;
    const candidate = path.resolve(canonicalTestsDirectory, filename);
    if (!pathIsInside(canonicalTestsDirectory, candidate)) {
      throw new Error("Refusing to create an isolated database outside tests/");
    }
    try {
      const descriptor = openSync(candidate, "wx", 0o600);
      closeSync(descriptor);
      databasePath = candidate;
      break;
    } catch (error) {
      if (error && error.code === "EEXIST") continue;
      throw error;
    }
  }

  if (!databasePath) throw new Error("Could not allocate a unique isolated SQLite database");

  try {
    const configuredPath = configuredSqlitePath(originalDatabaseUrl, projectRoot);
    if (configuredPath && path.resolve(configuredPath) === path.resolve(databasePath)) {
      throw new Error("The isolated database unexpectedly matches the configured application database");
    }
    return {
      databasePath,
      databaseUrl: `file:${databasePath}`,
      testsDirectory: canonicalTestsDirectory,
    };
  } catch (error) {
    cleanupDatabase(databasePath);
    throw error;
  }
}

function cleanupDatabase(databasePath) {
  let cleanupFailed = false;
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    const file = `${databasePath}${suffix}`;
    if (!existsSync(file)) continue;
    try {
      unlinkSync(file);
    } catch (error) {
      cleanupFailed = true;
      console.error(`Could not remove temporary database file ${file}:`, error);
    }
  }
  return !cleanupFailed;
}

function runNodeScript({ projectRoot, relativeScript, args = [], env, onChild }) {
  const scriptPath = path.resolve(projectRoot, relativeScript);
  if (!pathIsInside(projectRoot, scriptPath) || !existsSync(scriptPath)) {
    console.error(`Required local CLI is missing: ${relativeScript}. Run npm ci before running CI commands.`);
    return Promise.resolve(127);
  }

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: projectRoot,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    if (onChild) onChild(child);
    child.once("error", (error) => {
      console.error(`Could not start ${relativeScript}:`, error.message);
      resolve(1);
    });
    child.once("close", (code, signal) => {
      if (signal) {
        console.error(`${relativeScript} stopped by signal ${signal}`);
        resolve(128 + (signal === "SIGINT" ? 2 : signal === "SIGTERM" ? 15 : 1));
      } else {
        resolve(code ?? 1);
      }
    });
  });
}

module.exports = {
  cleanupDatabase,
  configuredSqlitePath,
  createIsolatedDatabase,
  pathIsInside,
  runNodeScript,
};
