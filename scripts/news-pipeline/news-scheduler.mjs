#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(SCRIPT_DIR, "../..");
const CONFIG_PATH = path.join(SCRIPT_DIR, "news-scheduler.config.json");
const STATE_PATH = path.join(SCRIPT_DIR, "news-scheduler-state.json");
const PID_PATH = path.join(SCRIPT_DIR, "news-scheduler.pid");
const LOG_PATH = path.join(SCRIPT_DIR, "news-scheduler.log");

let stopping = false;
let timer = null;
let activeChild = null;
let ownsPid = false;

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_PATH, `${line}\n`, "utf8");
  } catch {
    // The scheduler should remain active if the log temporarily cannot be written.
  }
}

function dateParts(date, timeZone) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      calendar: "iso8601",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function dateKey(date, timeZone) {
  const parts = dateParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function zonedTimeToUtc(date, time, timeZone) {
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(date.year, date.month - 1, date.day, hour, minute, 0);
  let candidate = desired;
  for (let attempt = 0; attempt < 4; attempt++) {
    const actual = dateParts(new Date(candidate), timeZone);
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const correction = desired - represented;
    candidate += correction;
    if (correction === 0) break;
  }
  return new Date(candidate);
}

function nextCalendarDate(date) {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function readConfig() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  if (!Array.isArray(config.jobs) || config.jobs.length === 0) throw new Error("Добавьте jobs в scheduler config.");
  new Intl.DateTimeFormat("en", { timeZone: config.timeZone });
  for (const job of config.jobs) {
    if (!job.name || !/^([01]\d|2[0-3]):[0-5]\d$/.test(job.time) || !Array.isArray(job.args)) {
      throw new Error(`Некорректная задача расписания: ${JSON.stringify(job)}`);
    }
  }
  return config;
}

function readState() {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    return state && typeof state === "object"
      ? { lastRunByJob: {}, attemptsByJob: {}, ...state }
      : { lastRunByJob: {}, attemptsByJob: {} };
  } catch {
    return { lastRunByJob: {}, attemptsByJob: {} };
  }
}

function writeState(state) {
  const tempPath = `${STATE_PATH}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, STATE_PATH);
}

function processExists(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function acquirePid() {
  if (fs.existsSync(PID_PATH)) {
    let old;
    try {
      old = JSON.parse(fs.readFileSync(PID_PATH, "utf8"));
    } catch {
      old = {};
    }
    if (processExists(Number(old.pid))) throw new Error(`Планировщик уже работает (PID ${old.pid}).`);
    fs.rmSync(PID_PATH, { force: true });
  }
  fs.writeFileSync(PID_PATH, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), { flag: "wx" });
  ownsPid = true;
}

function releasePid() {
  if (!ownsPid) return;
  try {
    const current = JSON.parse(fs.readFileSync(PID_PATH, "utf8"));
    if (Number(current.pid) === process.pid) fs.rmSync(PID_PATH, { force: true });
  } catch {
    // Nothing to remove.
  }
  ownsPid = false;
}

function formatForZone(date, timeZone) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function findNextJob(config, state, now = new Date()) {
  const today = dateParts(now, config.timeZone);
  const todayKey = dateKey(now, config.timeZone);
  const maxAttempts = Math.max(1, Number(config.maxAttemptsPerJobPerDay) || 2);
  const retryDelayMs = Math.max(1, Number(config.retryDelayMinutes) || 10) * 60_000;
  const candidates = config.jobs.map((job, index) => {
    const targetToday = zonedTimeToUtc(today, job.time, config.timeZone);
    if (targetToday.getTime() > now.getTime()) {
      return { job, index, date: todayKey, target: targetToday };
    }
    if (config.runIfMissedToday && state.lastRunByJob?.[job.name] !== todayKey) {
      const attemptKey = `${job.name}:${todayKey}`;
      const attempts = Number(state.attemptsByJob?.[attemptKey]) || 0;
      if (attempts < maxAttempts) {
        return {
          job,
          index,
          date: todayKey,
          target: new Date(now.getTime() + (attempts ? retryDelayMs : 1000)),
          missed: true,
        };
      }
    }
    const nextDate = nextCalendarDate(today);
    const nextKey = `${nextDate.year}-${String(nextDate.month).padStart(2, "0")}-${String(nextDate.day).padStart(2, "0")}`;
    return {
      job,
      index,
      date: nextKey,
      target: zonedTimeToUtc(nextDate, job.time, config.timeZone),
    };
  });
  return candidates.sort((a, b) => a.target.getTime() - b.target.getTime() || a.index - b.index)[0];
}

function forwardChildOutput(label, chunk) {
  for (const line of chunk.toString("utf8").split(/\r?\n/)) {
    if (line.trim()) log(`${label} ${line}`);
  }
}

async function runJob(config, task) {
  if (stopping) return;
  const state = readState();
  if (state.lastRunByJob?.[task.job.name] === task.date) {
    log(`Задача ${task.job.name} уже запускалась за ${task.date}; повтор пропущен.`);
    return true;
  }
  const attemptKey = `${task.job.name}:${task.date}`;
  const attempts = Number(state.attemptsByJob?.[attemptKey]) || 0;
  const maxAttempts = Math.max(1, Number(config.maxAttemptsPerJobPerDay) || 2);
  if (attempts >= maxAttempts) {
    log(`Для ${task.job.name} исчерпаны попытки за ${task.date}; повтор пропущен.`);
    return false;
  }
  state.attemptsByJob ||= {};
  state.attemptsByJob[attemptKey] = attempts + 1;
  writeState(state);

  const agentPath = path.resolve(SCRIPT_DIR, config.agentScript || "news-agent.mjs");
  if (!fs.existsSync(agentPath)) {
    log(`Не найден скрипт агента: ${agentPath}`);
    return false;
  }
  log(`Запуск ${task.job.name} (${task.date}, ${task.job.time} ${config.timeZone}), попытка ${attempts + 1}/${maxAttempts}: ${task.job.args.join(" ")}`);

  const succeeded = await new Promise((resolve) => {
    const child = spawn(process.execPath, [agentPath, ...task.job.args], {
      cwd: PROJECT_DIR,
      windowsHide: true,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeChild = child;
    child.stdout.on("data", (chunk) => forwardChildOutput("[АГЕНТ]", chunk));
    child.stderr.on("data", (chunk) => forwardChildOutput("[АГЕНТ:ОШИБКА]", chunk));
    let settled = false;
    const finish = (error, code, signal) => {
      if (settled) return;
      settled = true;
      activeChild = null;
      if (error) log(`Не удалось запустить задачу: ${error.message}`);
      else if (code === 0) log(`Задача ${task.job.name} завершилась успешно.`);
      else log(`Задача ${task.job.name} завершилась с ошибкой (код ${code}, сигнал ${signal || "нет"}).`);
      resolve(!error && code === 0);
    };
    child.once("error", (error) => finish(error, null, null));
    child.once("close", (code, signal) => finish(null, code, signal));
  });

  if (succeeded) {
    const completedState = readState();
    completedState.lastRunByJob ||= {};
    completedState.lastRunByJob[task.job.name] = task.date;
    writeState(completedState);
  } else if (attempts + 1 < maxAttempts) {
    log(`Повтор ${task.job.name} запланирован через ${config.retryDelayMinutes || 10} минут.`);
  } else {
    log(`Все попытки ${task.job.name} за ${task.date} исчерпаны.`);
  }
  return succeeded;
}

function scheduleNext(config) {
  if (stopping) return;
  const next = findNextJob(config, readState());
  const delay = Math.max(0, next.target.getTime() - Date.now());
  log(`Следующая задача: ${next.job.name} — ${formatForZone(next.target, config.timeZone)} (${config.timeZone}).`);
  timer = setTimeout(async () => {
    try {
      await runJob(config, next);
    } catch (error) {
      log(`Ошибка планировщика: ${error instanceof Error ? error.message : String(error)}`);
    }
    scheduleNext(config);
  }, delay);
}

function stopRunningScheduler() {
  if (!fs.existsSync(PID_PATH)) {
    console.log("Планировщик не запущен.");
    return;
  }
  let pid = 0;
  try {
    pid = Number(JSON.parse(fs.readFileSync(PID_PATH, "utf8")).pid);
  } catch {
    // Leave pid at zero.
  }
  if (!processExists(pid)) {
    fs.rmSync(PID_PATH, { force: true });
    console.log("Старый PID-файл удалён; процесс не запущен.");
    return;
  }
  process.kill(pid, "SIGTERM");
  console.log(`Команда остановки отправлена (PID ${pid}).`);
}

function showStatus(config) {
  let info = null;
  try {
    info = JSON.parse(fs.readFileSync(PID_PATH, "utf8"));
  } catch {
    // The scheduler is not running.
  }
  if (!info || !processExists(Number(info.pid))) {
    console.log("Планировщик не запущен.");
    return;
  }
  const next = findNextJob(config, readState());
  console.log(`Планировщик работает (PID ${info.pid}), часовой пояс ${config.timeZone}.`);
  console.log(`Следующий запуск: ${next.job.name}, ${formatForZone(next.target, config.timeZone)}.`);
}

function shutdown(reason) {
  if (stopping) return;
  stopping = true;
  if (timer) clearTimeout(timer);
  log(`Остановка: ${reason}.`);
  if (activeChild) {
    activeChild.kill("SIGTERM");
  } else {
    releasePid();
    process.exit(0);
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode === "--stop") return stopRunningScheduler();
  const config = readConfig();
  if (mode === "--status") return showStatus(config);
  if (mode) throw new Error("Используйте --status или --stop.");

  acquirePid();
  log(`Планировщик запущен; часовой пояс ${config.timeZone}; задачи: ${config.jobs.map((job) => `${job.name} ${job.time}`).join(", ")}.`);
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("exit", releasePid);
  scheduleNext(config);
}

main().catch((error) => {
  log(`КРИТИЧЕСКАЯ ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
  releasePid();
  process.exitCode = 1;
});