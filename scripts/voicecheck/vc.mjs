#!/usr/bin/env node
// Voice check entry, the same file in every skill that speaks. Runs the newest copy it can find:
// $VOICE_CHECK_DIR, the installed ai-voice-audio skill (~/.claude/skills/ai-voice-audio/scripts), or the copy next to this file.
// Usage: node vc.mjs scan|apply|check|say|gate|accept|polish|selftest ...   (node vc.mjs for help)
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ver = (f) => { try { return (fs.readFileSync(f, "utf8").match(/export const VERSION = "([\d.]+)"/) || [])[1] || ""; } catch { return ""; } };
const spots = [process.env.VOICE_CHECK_DIR, path.join(os.homedir(), ".claude", "skills", "ai-voice-audio", "scripts"), here]
  .filter(Boolean).map((d) => path.join(d, "check.mjs")).filter((f) => fs.existsSync(f));
const pick = spots.reduce((best, f) => (ver(f) > ver(best) ? f : best), spots[spots.length - 1]);
if (!pick) { console.error("Voice check not found: reinstall this skill (scripts/voicecheck/check.mjs is missing)."); process.exit(1); }
if (process.env.VOICE_CHECK_VERBOSE) console.error(`voice check ${ver(pick)} from ${pick}`);
const { main } = await import(pathToFileURL(pick).href);
process.exit(await main(process.argv.slice(2)));
