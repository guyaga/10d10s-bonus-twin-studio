// Shared helpers for the ai-voice-audio skill: key lookup, the ElevenLabs CLI (first choice)
// and the plain REST API (fallback). No npm dependencies, Node 18+.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";

export const SKILL_DIR = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
export const API = process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io";
const IS_WIN = process.platform === "win32";

// ---------- key ----------
// Order: ELEVENLABS_API_KEY, then the old ELEVEN_API_KEY, then a .env in the working folder or the skill folder.
// The key is never printed.
function readDotEnv(file) {
  try {
    const out = {};
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/);
      if (m) out[m[1]] = m[2].trim();
    }
    return out;
  } catch {
    return {};
  }
}

// Windows: a key saved with setx lives in the User environment, which a terminal opened earlier does not see yet.
function winUserEnv(name) {
  if (!IS_WIN) return "";
  const r = spawnSync("reg", ["query", "HKCU\\Environment", "/v", name], { encoding: "utf8", windowsHide: true });
  const m = (r.stdout || "").match(new RegExp(`${name}\\s+REG_(?:EXPAND_)?SZ\\s+(.+)`));
  return m ? m[1].trim() : "";
}

const good = (v) => v && !/your-api-key|^xi-\.\.\.$/i.test(v);
export function findKey() {
  if (good(process.env.ELEVENLABS_API_KEY)) return { key: process.env.ELEVENLABS_API_KEY, source: "ELEVENLABS_API_KEY" };
  if (good(process.env.ELEVEN_API_KEY)) return { key: process.env.ELEVEN_API_KEY, source: "ELEVEN_API_KEY (old name, still works)" };
  for (const dir of [process.cwd(), SKILL_DIR]) {
    const env = readDotEnv(path.join(dir, ".env"));
    for (const name of ["ELEVENLABS_API_KEY", "ELEVEN_API_KEY"]) {
      if (good(env[name])) return { key: env[name], source: `${name} in ${path.join(dir, ".env")}` };
    }
  }
  for (const name of ["ELEVENLABS_API_KEY", "ELEVEN_API_KEY"]) {
    const v = winUserEnv(name);
    if (good(v)) return { key: v, source: `${name} (Windows user environment)` };
  }
  return { key: "", source: "" };
}

// Any other key (GEMINI_API_KEY for the check's fallback): environment, .env, Windows user environment.
export function envKey(name) {
  if (good(process.env[name])) return process.env[name];
  for (const dir of [process.cwd(), SKILL_DIR]) { const v = readDotEnv(path.join(dir, ".env"))[name]; if (good(v)) return v; }
  return winUserEnv(name);
}

// ---------- CLI ----------
// On Windows npm puts a .cmd shim on PATH; we look for the real elevenlabs.exe so arguments with
// spaces and Hebrew pass through safely (no shell).
function onPath(names) {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch {}
  }
  return "";
}

function findExeUnder(dir, depth = 0) {
  if (depth > 5) return "";
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return ""; }
  for (const e of entries) if (e.isFile() && e.name.toLowerCase() === "elevenlabs.exe") return path.join(dir, e.name);
  for (const e of entries) if (e.isDirectory()) {
    const hit = findExeUnder(path.join(dir, e.name), depth + 1);
    if (hit) return hit;
  }
  return "";
}

let cliCache;
export function findCli() {
  if (cliCache !== undefined) return cliCache;
  let bin = "";
  if (process.env.ELEVENLABS_CLI && fs.existsSync(process.env.ELEVENLABS_CLI)) bin = process.env.ELEVENLABS_CLI;
  else if (IS_WIN) {
    bin = onPath(["elevenlabs.exe"]);
    if (!bin) {
      const shim = onPath(["elevenlabs.cmd"]);
      if (shim) bin = findExeUnder(path.join(path.dirname(shim), "node_modules", "@elevenlabs"));
    }
  } else bin = onPath(["elevenlabs"]);
  let version = "";
  if (bin) {
    const r = spawnSync(bin, ["--version"], { encoding: "utf8", windowsHide: true });
    version = (r.stdout || "").trim();
    if (r.status !== 0) bin = "";
  }
  cliCache = bin ? { bin, version } : null;
  return cliCache;
}

// Run the CLI. `body` goes in on stdin as JSON (safe for Hebrew on every OS).
export function cli(args, { body, key, binary = false } = {}) {
  const c = findCli();
  if (!c) throw new Error("ElevenLabs CLI not found");
  const env = { ...process.env, ELEVENLABS_TELEMETRY: process.env.ELEVENLABS_TELEMETRY || "off" };
  if (key) env.ELEVENLABS_API_KEY = key; // maps the old ELEVEN_API_KEY name for the CLI
  const full = body !== undefined ? [...args, "--json", "-"] : args;
  const r = spawnSync(c.bin, full, {
    input: body !== undefined ? JSON.stringify(body) : undefined,
    env,
    encoding: binary ? "buffer" : "utf8",
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
  });
  if (r.status !== 0) {
    const err = (r.stderr || "").toString().trim() || (r.stdout || "").toString().trim();
    throw new Error(`elevenlabs ${args.slice(0, 2).join(" ")} failed: ${err.slice(0, 800)}`);
  }
  return r.stdout;
}

export function cliLoggedIn() {
  const c = findCli();
  if (!c) return false;
  const r = spawnSync(c.bin, ["auth", "status", "--format", "json"], { encoding: "utf8", windowsHide: true });
  return /"logged_in"\s*:\s*true/.test(r.stdout || "");
}

// ---------- REST ----------
export async function api(method, p, { key, json, form, query } = {}) {
  if (!key) throw new Error("No ElevenLabs key for the API route");
  const qs = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null)).toString() : "";
  const headers = { "xi-api-key": key };
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json; charset=utf-8";
    body = JSON.stringify(json);
  } else if (form) body = form;
  const r = await fetch(API + p + qs, { method, headers, body });
  if (!r.ok) {
    const t = await r.text();
    const e = new Error(`ElevenLabs ${r.status}: ${t.slice(0, 600)}`);
    e.status = r.status;
    throw e;
  }
  const ct = r.headers.get("content-type") || "";
  if (ct.includes("application/json")) return { json: await r.json(), headers: r.headers };
  return { buffer: Buffer.from(await r.arrayBuffer()), headers: r.headers };
}

// ---------- ffprobe ----------
export function probeDuration(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nokey=1", file], { encoding: "utf8", windowsHide: true });
  const d = parseFloat((r.stdout || "").trim());
  return Number.isFinite(d) ? d : null;
}

export function hasTool(name) {
  const r = spawnSync(name, ["-version"], { encoding: "utf8", windowsHide: true });
  return r.status === 0;
}

// ---------- timing ----------
// Turn ElevenLabs character alignment into words. Audio tags like [warm] or [quick, light pace]
// are performed, not spoken, so they are left out of the word list.
export function wordsFromAlignment(al) {
  if (!al || !Array.isArray(al.characters)) return [];
  const words = [];
  let cur = null;
  let depth = 0;
  const flush = () => { if (cur && cur.text.trim()) words.push({ text: cur.text, start: r3(cur.start), end: r3(cur.end) }); cur = null; };
  al.characters.forEach((ch, i) => {
    const s = al.character_start_times_seconds[i];
    const e = al.character_end_times_seconds[i];
    if (ch === "[") { flush(); depth++; return; }
    if (ch === "]") { depth = Math.max(0, depth - 1); return; }
    if (depth > 0) return;
    if (/\s/.test(ch)) { flush(); return; }
    if (!cur) cur = { text: "", start: s, end: e };
    cur.text += ch;
    cur.end = e;
  });
  flush();
  return words;
}

const r3 = (n) => Math.round(n * 1000) / 1000;
export { r3 };
