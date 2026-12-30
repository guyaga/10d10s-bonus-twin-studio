// Voice check: listen back to narration and compare it with the script, before it goes into a video.
// Shared by every skill that speaks (video pack, explainer, twin, papercuts, gemini-tts, cartesia, happy-wan, lip-sync...).
// Node 18+, ffmpeg. Other skills carry a copy in scripts/voicecheck/ and run this file from the installed voice skill when it is newer.
//
//   vc.mjs scan    --script lines.txt|dir/                    free, offline: risky words + suggested spellings BEFORE you generate
//   vc.mjs apply   --text "..." | --file in.txt [-o out.txt]  free: the text with the saved pronunciations applied (feed THIS to the TTS)
//   vc.mjs check   --script lines.txt|dir/ --audio dir/|file [--lang he] [--fixes fixes.json]
//                  [--regen --voice <id> | --regen --regen-cmd "<tts command with {text} {out}>"]   retake only the failing lines
//   vc.mjs say     "ChatGPT=צ'אט ג'י פי טי" [...] [--script dir/] [--here]   save a spelling for the voice (project + your list)
//   vc.mjs gate    --audio dir/|file                          exit 0 only if this exact audio passed (or was accepted): run before paid steps
//   vc.mjs accept  --audio dir/|file                          the user listened and accepts the audio as it is
//   vc.mjs polish  --file in.wav -o out.wav                   free, local: the default subtle EQ / de-ess / -16 LUFS polish
//   vc.mjs selftest                                           offline test of the word matcher (free)
//
// Three checks per line:
//   1. words  - Scribe v3 (ElevenLabs CLI or API; Gemini when there is no ElevenLabs) hears the audio; the words are matched
//               to the script ignoring nikud, final letters, vav/yod spelling, digits vs words, English terms and acronyms.
//   2. pauses - silence measured at every period, colon, question/exclamation mark and comma inside a line:
//               under 0.35 s at a full stop or under 0.15 s at a comma is flagged.
//   3. risky  - words with two readings, English terms, numbers, acronyms: listed with a suggested spelling. A transcript can
//               "correct" a wrong reading, so these are "listen" rows (they pass unless --strict).
// Output: a table (line, wrote, heard, problem, fix), voice_check.json next to the audio, exit 0 = pass, 2 = fix needed.
// Pronunciations: fixes.json next to the script (this project) + ~/.voice-check/pronunciation.json (every project, every skill).
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findKey, findCli, cli, api, envKey, probeDuration } from "./lib.mjs";

export const VERSION = "2026.12.30";   // bump on every change: copies in other skills defer to a newer installed voice skill
export const LIMITS = { stop: 0.35, comma: 0.15 };
const SCRIBE_PER_HOUR = 0.22;     // ElevenLabs Scribe v3 list price, Dec 2026 (about)
const MAX_ROUNDS = 2;

// ---------------------------------------------------------------- Hebrew text
const NIKUD = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
const FINALS = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
// letters that sound the same in modern Hebrew: a transcript may pick either (מפית = מפיט)
const SAME_SOUND = { "ט": "ת", "ק": "כ", "ח": "כ", "ע": "א" };
const SPLIT = /[^\s\-\u05BE\u2013\u2014/]+/g;
const HEB = /[\u05D0-\u05EA]/;
const LAT = /[A-Za-z]/;
const PREFIX = "והבלמשכ";
const TAG = /\[[^\]]*\]/g;

const LETTERS = { a: "איי", b: "בי", c: "סי", d: "די", e: "אי", f: "אף", g: "ג'י", h: "אייץ'", i: "איי", j: "ג'יי", k: "קיי", l: "אל",
  m: "אם", n: "אן", o: "או", p: "פי", q: "קיו", r: "אר", s: "אס", t: "טי", u: "יו", v: "וי", w: "דאבליו", x: "אקס", y: "וואי", z: "זי" };

// English terms as they are said in Hebrew (the suggested respelling, and how a transcript may write them)
const TERMS = {
  chatgpt: "צ'אט ג'י פי טי", gpt: "ג'י פי טי", openai: "אופן איי איי", claude: "קלוד", anthropic: "אנתרופיק", gemini: "ג'מיני",
  google: "גוגל", ai: "איי איי", api: "איי פי איי", iphone: "אייפון", apple: "אפל", microsoft: "מייקרוסופט", copilot: "קופיילוט",
  nvidia: "אנבידיה", python: "פייתון", github: "גיטהאב", whatsapp: "וואטסאפ", instagram: "אינסטגרם", tiktok: "טיקטוק",
  youtube: "יוטיוב", facebook: "פייסבוק", linkedin: "לינקדאין", excel: "אקסל", zoom: "זום", prompt: "פרומפט", prompts: "פרומפטים",
  heygen: "הייג'ן", elevenlabs: "אילבן לאבס", midjourney: "מידג'רני", canva: "קנבה", notion: "נושן", figma: "פיגמה",
  netflix: "נטפליקס", tesla: "טסלה", amazon: "אמזון", meta: "מטא", grok: "גרוק", perplexity: "פרפלקסיטי", cursor: "קרסר",
  codex: "קודקס", sora: "סורה", veo: "ויאו", llm: "אל אל אם", saas: "סאס", seo: "אס אי או", ceo: "סי אי או", pdf: "פי די אף",
  usb: "יו אס בי", wifi: "וויי פיי", app: "אפ", email: "אימייל", online: "אונליין", startup: "סטארטאפ", gmail: "ג'ימייל",
  chrome: "כרום", windows: "ווינדוס", mac: "מק", android: "אנדרואיד", chatbot: "צ'אטבוט", bot: "בוט", code: "קוד",
  agent: "אייג'נט", agents: "אייג'נטים", seedance: "סידנס", kling: "קלינג", happy: "האפי", wan: "וואן", sparta: "ספרטה",
  higgsfield: "היגספילד", runway: "ראנוויי", pika: "פיקה", suno: "סונו",
};
// Hebrew acronyms: how they are said
const HE_ACRONYMS = { 'מנכ"ל': "מַנְכָּל", 'צה"ל': "צַהַל", 'ארה"ב': "אַרְצוֹת הַבְּרִית", 'בע"מ': "בְּעֵרָבוֹן מֻגְבָּל", 'עו"ד': "עוֹרֵךְ דִּין",
  'ת"א': "תֵּל אָבִיב", 'ד"ר': "דּוֹקְטוֹר", 'סמנכ"ל': "סַמַנְכָּל", 'רו"ח': "רוֹאֵה חֶשְׁבּוֹן" };
// Words a voice often reads the wrong way. Nikud is only a suggestion to test: in Dec 2026 tests nikud on מַפִּית made one voice
// WORSE (heard as מפיות, plain was exact) and fixed another (plain was heard as מפת). Never add nikud automatically.
const HOMOGRAPHS = {
  "ספר": "סֵפֶר (book) / סַפָּר (barber) / סִפֵּר (told)", "בוקר": "בֹּקֶר (morning) / בּוֹקֵר (cowboy)",
  "מספר": "מִסְפָּר (number) / מְסַפֵּר (tells)", "חלב": "חָלָב (milk) / חֵלֶב (fat)", "דבר": "דָּבָר (thing) / דִּבֵּר (spoke)",
  "עבר": "עָבַר (passed) / עָבָר (past)", "שמן": "שֶׁמֶן (oil) / שָׁמֵן (fat)", "ערב": "עֶרֶב (evening) / עָרֵב (guarantor)",
  "שבע": "שֶׁבַע (seven) / שָׂבֵעַ (full)", "קרב": "קְרָב (battle) / קָרַב (came near)", "זמן": "זְמַן (time) / זִמֵּן (summoned)",
  "מלך": "מֶלֶךְ (king) / מָלַךְ (reigned)", "כתב": "כָּתַב (wrote) / כְּתָב (writing) / כַּתָּב (reporter)",
  "חשב": "חָשַׁב (thought) / חַשָּׁב (accountant)", "אוכל": "אֹכֶל (food) / אוֹכֵל (eats) / אוּכַל (I can)",
  "חדש": "חָדָשׁ (new) / חֹדֶשׁ (month)", "מדבר": "מִדְבָּר (desert) / מְדַבֵּר (talks)", "מחשב": "מַחְשֵׁב (computer) / מְחַשֵּׁב (calculates)",
  "מפתח": "מַפְתֵּחַ (key) / מְפַתֵּחַ (developer)", "מורה": "מוֹרֶה / מוֹרָה (teacher, by gender)", "שמונה": "שְׁמוֹנֶה / שְׁמוֹנָה (by gender)",
  "יפה": "יָפֶה / יָפָה (by gender)", "מפית": "מַפִּית (napkin); heard as מפיות or מפת. Test plain and with nikud: it differs per voice",
  "מפה": "מַפָּה (map / tablecloth)",
};

let HOMO_N;
function norm(tok) {
  let t = String(tok).normalize("NFC").replace(NIKUD, "");
  t = [...t].filter((c) => /[\p{L}\p{N}]/u.test(c)).join("").toLowerCase();
  return t.replace(/[ךםןףץ]/g, (c) => FINALS[c]).replace(/[טקחע]/g, (c) => SAME_SOUND[c]);
}
HOMO_N = new Set(Object.keys(HOMOGRAPHS).map(norm));
const mapKeys = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [norm(k), v]));
const UNITS = mapKeys({ "אפס": 0, "אחד": 1, "אחת": 1, "שתיים": 2, "שניים": 2, "שתי": 2, "שני": 2, "שלוש": 3, "שלושה": 3, "שלושת": 3, "ארבע": 4,
  "ארבעה": 4, "ארבעת": 4, "חמש": 5, "חמישה": 5, "חמשת": 5, "שש": 6, "שישה": 6, "ששת": 6, "שבע": 7, "שבעה": 7, "שבעת": 7, "שמונה": 8,
  "שמונת": 8, "תשע": 9, "תשעה": 9, "תשעת": 9 });
const TENS = mapKeys({ "עשר": 10, "עשרה": 10, "עשרת": 10, "עשרים": 20, "שלושים": 30, "ארבעים": 40, "חמישים": 50, "שישים": 60, "שבעים": 70,
  "שמונים": 80, "תשעים": 90, "מאה": 100, "מאת": 100, "מאתיים": 200, "אלף": 1000, "אלפיים": 2000 });
const MULT = mapKeys({ "מאות": 100, "אלפים": 1000, "אלפי": 1000, "מיליון": 1e6, "מיליונים": 1e6, "מיליארד": 1e9 });
const N_TEN = new Set([norm("עשר"), norm("עשרה")]), N_THOU = new Set([norm("אלף"), norm("אלפיים")]);
const TENS20 = new Set(["עשרים", "שלושים", "ארבעים", "חמישים", "שישים", "שבעים", "שמונים", "תשעים"].map(norm));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isNum = (w) => has(UNITS, w) || has(TENS, w) || has(MULT, w);

// spelling variants: without vav and yod (מילה = מלה), and the near-silent ה after a prefix (שהמנכל = שמנכל)
// Not for words with two readings: there a lost or added yod/vav IS the error (מפית heard as מפיות or מפת).
const VARIANTS = [[/מוסיכ/g, "מוזיכ"]];   // in normal form (ק is כ)
const skel = (s) => VARIANTS.reduce((t, [a, b]) => t.replace(a, b), s).replace(new RegExp(`^([${PREFIX}])ה`), "$1").replace(/[וי]/g, "");
// English terms written in Hebrew letters: a vowel alef comes and goes (ספרטה = ספארטה)
const alef = (s) => skel(s).replace(/(?<=.)א/g, "");
const twoReadings = (tok) => { const w = norm(tok); return [w, PREFIX.includes(w[0]) ? w.slice(1) : ""].some((k) => k && HOMO_N.has(k)); };

function numWord(t) {
  t = norm(t);
  for (let i = 0; i < 3; i++) {
    const pre = t.slice(0, i), w = t.slice(i);
    if ([...pre].every((c) => PREFIX.includes(c)) && isNum(w)) return [pre, w];
  }
  return null;
}
function continues(prev, nxt) {
  if (has(UNITS, prev)) return has(MULT, nxt) || N_TEN.has(nxt);
  if (TENS20.has(prev)) return has(UNITS, nxt);
  if (N_TEN.has(prev) || prev === norm("עשרת")) return has(MULT, nxt);
  return true;
}
function numValue(words) {
  let total = 0, cur = 0;
  words.forEach((w, i) => {
    if (has(MULT, w)) {
      if (MULT[w] === 100) cur = (cur || 1) * 100;
      else { total += (cur || 1) * MULT[w]; cur = 0; }
    } else if (N_TEN.has(w) && i && cur % 10 > 0 && has(UNITS, words[i - 1])) cur += 10;
    else if (N_THOU.has(w)) { total += cur ? cur * 1000 : TENS[w]; cur = 0; }
    else cur += has(UNITS, w) ? UNITS[w] : (TENS[w] || 0);
  });
  return total + cur;
}

const HE_ONES = ["", "אחת", "שתיים", "שלוש", "ארבע", "חמש", "שש", "שבע", "שמונה", "תשע"];
const HE_TEENS = ["עשר", "אחת עשרה", "שתים עשרה", "שלוש עשרה", "ארבע עשרה", "חמש עשרה", "שש עשרה", "שבע עשרה", "שמונה עשרה", "תשע עשרה"];
const HE_TENS = ["", "", "עשרים", "שלושים", "ארבעים", "חמישים", "שישים", "שבעים", "שמונים", "תשעים"];
const HE_HUND = ["", "מאה", "מאתיים", ...["שלוש", "ארבע", "חמש", "שש", "שבע", "שמונה", "תשע"].map((w) => `${w} מאות`)];
const HE_THOU = { 1: "אלף", 2: "אלפיים", 3: "שלושת אלפים", 4: "ארבעת אלפים", 5: "חמשת אלפים", 6: "ששת אלפים", 7: "שבעת אלפים", 8: "שמונת אלפים", 9: "תשעת אלפים", 10: "עשרת אלפים" };
export function heNumber(n) {
  if (n === 0) return "אפס";
  const parts = [];
  if (n >= 1000) { const th = Math.floor(n / 1000); parts.push(HE_THOU[th] || `${heNumber(th)} אלף`); n %= 1000; }
  if (n >= 100) { parts.push(HE_HUND[Math.floor(n / 100)]); n %= 100; }
  if (n >= 10 && n < 20) parts.push(HE_TEENS[n - 10]);
  else if (n) { if (n >= 20) parts.push(HE_TENS[Math.floor(n / 10)]); if (n % 10) parts.push(HE_ONES[n % 10]); }
  if (parts.length > 1) parts[parts.length - 1] = "ו" + parts[parts.length - 1];
  return parts.join(" ");
}

export const clean = (text) => String(text).replace(TAG, " ").replace(/\s+/g, " ").trim();
const tokens = (text) => (clean(text).match(SPLIT) || []).filter((t) => norm(t));

function stripPrefix(t) {
  const n = norm(t);
  const m = n.match(new RegExp(`^([${PREFIX}]{1,2})([a-z0-9].*)$`));
  return m ? [m[1], m[2]] : ["", n];
}

// Built-in terms plus the project's fixes file: { "say": { "word": "how to say it" }, "ok": ["word heard right"] }
class Lexicon {
  constructor(fixes = {}) {
    this.say = fixes.say || {};
    this.ok = new Set((fixes.ok || []).map(norm));
    this.sayN = Object.fromEntries(Object.entries(this.say).map(([k, v]) => [norm(k), v]));
    this.equiv = Object.fromEntries(Object.entries(TERMS).map(([k, v]) => [k, norm(tokens(v).join(""))]));
    for (const [k, v] of Object.entries(this.say))
      if ((!v.trim().startsWith("/") && LAT.test(k)) || /^\d+$/.test(k)) this.equiv[norm(k)] = norm(tokens(v).join(""));
  }
  key(tok, rules = true) {
    const [pre, n] = stripPrefix(tok);
    const say = rules ? (this.sayN[n] || this.sayN[norm(tok)]) : null;
    if (say && !say.trim().startsWith("/"))
      return (has(this.sayN, n) ? pre : "") + canon(tokens(say).map((t) => [t]), this, false, false).map((x) => x[0]).join("");
    const clock = tok.match(/(\d{1,2}):(\d{2})/);
    if (clock) return pre + "#" + Number(clock[1]) + (Number(clock[2]) ? "#" + Number(clock[2]) : "");
    if (/^\d+$/.test(n)) return pre + "#" + Number(n);
    if (LAT.test(n) && !HEB.test(n)) {
      if (has(this.equiv, n)) return pre + this.equiv[n];
      const raw = tok.replace(/[^A-Za-z]/g, "");
      if ((raw === raw.toUpperCase() && raw.length >= 2 && raw.length <= 6) || n.length === 1)
        return pre + norm([...n].map((c) => LETTERS[c] || "").join(""));
    }
    return n;
  }
  handled(tok) {
    const [, n] = stripPrefix(tok);
    return has(this.sayN, n) || has(this.sayN, norm(tok)) || this.ok.has(n) || this.ok.has(norm(tok));
  }
}

// [[display,...]] -> [[key, first, last]]; runs of number words become one #value token
function canon(words, lex, loose = false, rules = true) {
  const out = [];
  let i = 0;
  while (i < words.length) {
    const run = [];
    while (i + run.length < words.length && numWord(words[i + run.length][0])) {
      const nxt = numWord(words[i + run.length][0]);
      if (run.length && !continues(run[run.length - 1][1], nxt[1])) break;
      run.push(nxt);
    }
    if (run.length && (loose || !(run.length === 1 && ["שני", "שתי", "אחד", "אחת", "שש", "שבע"].map(norm).includes(run[0][1])))) {
      const pre = run[0][0].length > 1 ? run[0][0].replace(/^ו+/, "") : run[0][0];
      out.push([pre + "#" + numValue(run.map((r) => r[1])), i, i + run.length - 1]);
      i += run.length;
      continue;
    }
    out.push([lex.key(words[i][0], rules), i, i]);
    i++;
  }
  return out;
}

// Why a word is risky even when the transcript matches it. Returns [why, fix] or null.
export function risk(tok, lex) {
  if (lex.handled(tok) || /[\u0591-\u05C7]/.test(tok)) return null;
  const [, n] = stripPrefix(tok);
  const raw = tok.replace(/[^A-Za-z]/g, "");
  if (/\d/.test(tok)) {
    const clock = tok.match(/(\d{1,2}):(\d{2})/);
    if (clock) { const h = Number(clock[1]), m = Number(clock[2]); return ["number", `write it in words: ${heNumber(h)}${m ? " ו" + heNumber(m) : ""}`]; }
    const v = tok.replace(/\D/g, "");
    return ["number", v && v.length <= 7 ? `write it in words, in the gender of the noun: ${heNumber(Number(v))}` : "write it in words"];
  }
  if (raw && raw === raw.toUpperCase() && raw.length >= 2) return ["acronym", `write it as said: ${TERMS[raw.toLowerCase()] || [...raw.toLowerCase()].map((c) => LETTERS[c]).join(" ")}`];
  if (raw) { const said = TERMS[n]; return ["English term", said ? `if it sounds wrong, write it in Hebrew letters: ${said}` : "if it sounds wrong, write it in Hebrew letters as it is said"]; }
  if (/[\u05D0-\u05EA]["\u05F4][\u05D0-\u05EA]/.test(tok)) {
    const c = tok.replace(/\u05F4/g, '"').replace(/^[.,!?:;]+|[.,!?:;]+$/g, "");
    for (let i = 0; i < 3; i++) if (has(HE_ACRONYMS, c.slice(i)) && [...c.slice(0, i)].every((x) => PREFIX.includes(x))) return ["acronym", `write it as said: ${c.slice(0, i) + HE_ACRONYMS[c.slice(i)]}`];
    return ["acronym", "write it as said: in full words"];
  }
  const w = norm(tok);
  for (const k of [w, PREFIX.includes(w[0]) ? w.slice(1) : null]) {
    const hit = k && Object.keys(HOMOGRAPHS).find((h) => norm(h) === k);
    if (hit) return ["two readings", `listen; to steer it try nikud and verify by ear: ${HOMOGRAPHS[hit]}`];
  }
  return null;
}

// LCS diff -> difflib-style opcodes [op, a1, a2, b1, b2] (non-equal runs merged into one "replace")
function opcodes(A, B) {
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0, si = 0, sj = 0;
  const flush = () => { if (i > si || j > sj) ops.push(["replace", si, i, sj, j]); };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush();
      ops.push(["equal", i, i + 1, j, j + 1]);
      i++; j++; si = i; sj = j;
    } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) j++;
    else i++;
  }
  flush();
  return ops;
}

// script line + heard words -> { rows, map } (map: script token index -> [first heard index, last heard index])
export function compare(id, text, heard, lex) {
  const sw = tokens(text).map((t) => [t]);
  const hw = heard.filter((w) => norm(w.text)).map((w) => [w.text, w.start, w.end]);
  const S = canon(sw, lex), H = canon(hw, lex);
  const rows = [], map = {};
  const listen = (i, hi) => {
    const r = risk(sw[i][0], lex);
    if (r) rows.push({ kind: "listen", line: id, wrote: sw[i][0], heard: hi.map((j) => hw[j][0]).join(" "), t: hw[hi[0]]?.[1] ?? 0, problem: r[0], fix: r[1] });
  };
  for (const [op, a1, a2, b1, b2] of opcodes(S.map((x) => x[0]), H.map((x) => x[0]))) {
    if (op === "equal") {
      const hi = []; for (let j = H[b1][1]; j <= H[b1][2]; j++) hi.push(j);
      for (let i = S[a1][1]; i <= S[a1][2]; i++) { map[i] = [hi[0], hi[hi.length - 1]]; listen(i, hi); }
      continue;
    }
    const sIdx = S.slice(a1, a2).flatMap((x) => range(x[1], x[2])), hIdx = H.slice(b1, b2).flatMap((x) => range(x[1], x[2]));
    const js = S.slice(a1, a2).map((x) => x[0]).join(""), jh = H.slice(b1, b2).map((x) => x[0]).join("");
    const jl = canon(hIdx.map((j) => hw[j]), lex, true).map((x) => x[0]).join("");
    const loose = !sIdx.some((i) => twoReadings(sw[i][0])), eng = sIdx.some((i) => LAT.test(sw[i][0]));
    if (sIdx.length && hIdx.length && (js === jh || (loose && skel(js) === skel(jh)) || (eng && alef(js) === alef(jh)) || js === jl)) {
      for (const i of sIdx) { map[i] = [hIdx[0], hIdx[hIdx.length - 1]]; listen(i, hIdx); }
      continue;
    }
    const pairs = sIdx.length && sIdx.length === hIdx.length && sIdx.length > 1 ? sIdx.map((i, k) => [[i], [hIdx[k]]]) : [[sIdx, hIdx]];
    for (const [si, hi] of pairs) {
      const ks = si.map((i) => lex.key(sw[i][0])).join(""), kh = hi.map((j) => lex.key(hw[j][0])).join("");
      const kl = canon(hi.map((j) => hw[j]), lex, true).map((x) => x[0]).join("");
      if (si.length && hi.length && (ks === kh || (!si.some((i) => twoReadings(sw[i][0])) && skel(ks) === skel(kh)) || (si.some((i) => LAT.test(sw[i][0])) && alef(ks) === alef(kh)) || ks === kl)) { for (const i of si) map[i] = [hi[0], hi[hi.length - 1]]; continue; }
      const r = si.map((i) => risk(sw[i][0], lex)).find(Boolean);
      let kind, fix;
      if (!si.length) { kind = "extra"; fix = "a word the script does not have: retake the line"; }
      else if (!hi.length) { kind = "missing"; fix = "the voice skipped it: retake the line, or respell the word"; }
      else if (si.every((i) => LAT.test(sw[i][0]) && !HEB.test(sw[i][0])) && hi.every((j) => LAT.test(hw[j][0]) && !HEB.test(hw[j][0]))) {
        kind = "listen"; fix = r ? r[1] : "listen; if it sounds wrong, write it in Hebrew letters as it is said";   // English heard as English: spelling can't judge it
      }
      else {
        kind = "mismatch";
        fix = r && r[0] === "two readings" ? `put a spelling in fixes.json ({"say": {"${si.map((i) => sw[i][0].replace(/[.,:;!?]/g, "")).join(" ")}": "with nikud"}}) and --regen; the check decides if it helped`
          : r ? r[1] : "retake the line; if it repeats, respell the word the way it is said (fixes.json)";
      }
      const t = hi.length ? hw[hi[0]][1] : (H.length ? hw[H[Math.min(b1, H.length - 1)][1]][1] : 0);
      rows.push({ kind, line: id, wrote: si.map((i) => sw[i][0]).join(" ") || "-", heard: hi.map((j) => hw[j][0]).join(" ") || "-", t, problem: kind === "listen" ? "English term, the transcript spells it its own way" : r ? `heard differently (${r[0]})` : "heard differently", fix });
    }
  }
  return { rows: rows.sort((a, b) => a.t - b.t), map, sw, hw };
}
function cjkCompare(id, text, heard) {
  const A = [...norm(clean(text))], B = [...heard.map((w) => norm(w.text)).join("")];
  const L = Array.from({ length: A.length + 1 }, () => new Int32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ratio = A.length + B.length ? (2 * L[0][0]) / (A.length + B.length) : 1;
  const row = { line: id, wrote: clean(text), heard: heard.map((w) => w.text).join(""), t: 0 };
  const rows = ratio >= 0.85 ? (ratio < 1 ? [{ ...row, kind: "listen", problem: `${Math.round(ratio * 100)}% the same (kanji / kana can differ)`, fix: "listen to the line" }] : [])
    : [{ ...row, kind: "mismatch", problem: `only ${Math.round(ratio * 100)}% the same`, fix: "retake the line; if it repeats, write the word in kana" }];
  return { rows, map: {}, sw: [], hw: [] };
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

// ---------------------------------------------------------------- pauses
// Silent stretches in the file (ffmpeg silencedetect), used to measure the pause between two words.
// The threshold follows the file's level (35 dB under its peak, between -50 and -30 dB), so raw and polished takes measure alike.
export function silences(file, db = null, min = 0.04) {
  if (db === null) {
    const v = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8", windowsHide: true });
    const peak = Number(((v.stderr || "").match(/max_volume: (-?[\d.]+) dB/) || [, "-3"])[1]);
    db = Math.max(-50, Math.min(-30, peak - 35));
  }
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `silencedetect=n=${db}dB:d=${min}`, "-f", "null", "-"], { encoding: "utf8", windowsHide: true });
  const out = [], txt = r.stderr || "";
  let s = null;
  for (const m of txt.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === "start") s = Number(m[2]);
    else if (s !== null) { out.push([s, Number(m[2])]); s = null; }
  }
  return out;
}
function pauseRows(id, cmp, sil, limits) {
  const { sw, hw, map } = cmp, rows = [];
  for (let i = 0; i < sw.length - 1; i++) {
    const tok = sw[i][0];
    const kind = /(\.\.\.|…|[.:?!])["'״]?$/.test(tok) ? "stop" : /[,،]$/.test(tok) ? "comma" : null;
    if (!kind || !map[i] || !map[i + 1]) continue;
    const a = hw[map[i][1]], b = hw[map[i + 1][0]];
    if (!a || !b) continue;
    const lo = (a[1] + a[2]) / 2, hi = (b[1] + b[2]) / 2;
    let quiet = 0;
    for (const [s, e] of sil) quiet += Math.max(0, Math.min(e, hi) - Math.max(s, lo));
    const gap = Math.max(0, b[1] - a[2]);
    const pause = sil.length ? quiet : gap;
    const need = limits[kind];
    if (pause < need)
      rows.push({ kind: "pause", line: id, wrote: `${tok} | ${sw[i + 1][0]}`, heard: `${pause.toFixed(2)} s`, t: a[2], problem: `${kind === "stop" ? "full stop" : "comma"} pause under ${need} s`,
        fix: kind === "stop" ? "retake with a pause tag after the stop, or split the line there" : "retake (a comma pause tag or '...'), or split the line there", at: i, mark: kind });
  }
  return rows;
}

// ---------------------------------------------------------------- transcribers
async function scribe(file, lang) {
  const { key } = findKey();
  const c = findCli();
  // temperature 0 and a fixed seed: the same audio gives the same transcript, so a pass or fail can be repeated
  const fields = { model_id: "scribe_v3", language_code: lang, timestamps_granularity: "word", numbers_format: "words", tag_audio_events: "false", temperature: "0", seed: "7" };
  if (c && key) {
    try {
      const out = cli(["speech-to-text", "convert", "--model-id", "scribe_v3", "--file", path.resolve(file), "--language-code", lang, "--timestamps-granularity", "word",
        "--numbers-format", "words", "--tag-audio-events", "false", "--temperature", "0", "--seed", "7", "--format", "json"], { key });
      return { data: JSON.parse(out), engine: "ElevenLabs Scribe v3 (CLI)" };
    } catch (e) { console.error(`  [--] the elevenlabs CLI failed (${String(e.message).slice(0, 160)}); trying the API`); }
  }
  if (!key) throw new Error("no ElevenLabs key");
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("file", new Blob([fs.readFileSync(file)]), path.basename(file));
  return { data: (await api("POST", "/v1/speech-to-text", { key, form })).json, engine: "ElevenLabs Scribe v3 (API)" };
}

// Fallback with no ElevenLabs: Gemini Helium (GEMINI_API_KEY), asked for a verbatim transcript with word times.
async function geminiWords(file, lang) {
  const key = envKey("GEMINI_API_KEY");
  const mime = /\.mp3$/i.test(file) ? "audio/mpeg" : "audio/wav";
  const prompt = `Transcribe this ${lang} narration VERBATIM, word by word, exactly as it is pronounced. Do not correct grammar and do not fix ` +
    "mispronounced words to the likely intended word: if a word is said wrong, write what was actually said. Write numbers in words. " +
    'Answer with JSON only: [{"text": "word", "start": 0.00, "end": 0.00}, ...] with times in seconds.';
  const base = "https://generativelanguage.googleapis.com/v1beta/interactions", headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
  const body = { model: "gemini-helium", input: [{ type: "audio", mime_type: mime, data: fs.readFileSync(file).toString("base64") }, { type: "text", text: prompt }] };
  let r = await fetch(base, { method: "POST", headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  let d = await r.json();
  while (d.status === "in_progress") {
    await new Promise((ok) => setTimeout(ok, 3000));
    d = await (await fetch(`${base}/${d.id}`, { headers })).json();
  }
  const text = (d.steps || d.outputs || []).flatMap((x) => (x && x.content) || [x]).map((c) => (c && c.text) || "").join("\n");
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) throw new Error("Gemini gave no word list: run the check again, or set ELEVENLABS_API_KEY for Scribe");
  return { data: { words: JSON.parse(m[0]).map((w) => ({ type: "word", ...w })) }, engine: "Gemini Helium" };
}

function engineFor(a) {
  const want = a.engine;
  if (want === "gemini") return envKey("GEMINI_API_KEY") ? "gemini" : null;
  if (findKey().key) return "scribe";
  if (want !== "scribe" && envKey("GEMINI_API_KEY")) return "gemini";
  return null;
}

// ---------------------------------------------------------------- inputs
// --script: a folder of <id>.txt, or one file with "id: text" / "id|text" lines, or plain lines (paired in order).
// --audio: a folder (paired by file name, newest of .wav/.mp3 wins, *_raw ignored) or one file.
export function readScript(p) {
  if (!p || !fs.existsSync(p)) die("Give the script with --script lines.txt (or a folder of <id>.txt)");
  if (fs.statSync(p).isDirectory())
    return fs.readdirSync(p).filter((f) => /\.txt$/i.test(f) && !/\.(wav|mp3|m4a|flac|ogg)\.|\.say\.txt$|\.original\.txt$/i.test(f)).sort(natural).map((f) => ({ id: f.replace(/\.txt$/i, ""), text: fs.readFileSync(path.join(p, f), "utf8").replace(/^\uFEFF/, "").trim(), file: path.join(p, f) })).filter((l) => l.text);
  const lines = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return lines.map((l, i) => {
    const m = l.match(/^([A-Za-z0-9_.-]{1,24})\s*[:|]\s*(.+)$/);
    return m ? { id: m[1], text: m[2] } : { id: String(i + 1), text: l, plain: true };
  });
}
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
function pairAudio(lines, p) {
  if (!p || !fs.existsSync(p)) die("Give the audio with --audio <folder or file>");
  if (!fs.statSync(p).isDirectory()) {
    // one narration file for the whole script: the lines are checked as one text (pauses between lines included)
    return [{ id: path.basename(p).replace(/\.[^.]+$/, ""), text: lines.map((l) => l.text).join(" "), audio: p }];
  }
  const files = fs.readdirSync(p).filter((f) => /\.(wav|mp3|m4a|flac|ogg)$/i.test(f) && !/_raw\.[^.]+$/i.test(f));
  const byStem = {};
  for (const f of files) {
    const stem = f.replace(/\.[^.]+$/, ""), full = path.join(p, f);
    if (!byStem[stem] || fs.statSync(full).mtimeMs > fs.statSync(byStem[stem]).mtimeMs) byStem[stem] = full;
  }
  if (lines.every((l) => l.plain)) {
    const stems = Object.keys(byStem).sort(natural);
    if (stems.length !== lines.length) die(`${lines.length} script lines but ${stems.length} audio files: name them, e.g. "s1: text"`);
    return lines.map((l, i) => ({ ...l, id: stems[i], audio: byStem[stems[i]] }));
  }
  return lines.map((l) => {
    if (!byStem[l.id]) die(`No audio for line ${l.id} in ${p}`);
    return { ...l, audio: byStem[l.id] };
  });
}
// Your pronunciation list: every project and every skill that speaks reads it (twin-reel-studio's list is read too).
export const USER_LIST = path.join(process.env.VOICE_CHECK_HOME || path.join(os.homedir(), ".voice-check"), "pronunciation.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return {}; } };
const projectFixes = (a, scriptPath) => a.fixes || path.join(scriptPath && fs.existsSync(scriptPath) && fs.statSync(scriptPath).isDirectory() ? scriptPath : path.dirname(scriptPath || "x"), "fixes.json");
function readFixes(a, scriptPath) {
  const f = projectFixes(a, scriptPath);
  const lists = [path.join(os.homedir(), ".twin-studio", "pronunciation.json"), USER_LIST, f].filter((x) => fs.existsSync(x));
  const fixes = { say: {}, ok: [] };
  for (const x of lists) { const d = readJson(x); Object.assign(fixes.say, d.say || {}); fixes.ok.push(...(d.ok || [])); }   // the project wins
  return { fixes, file: fs.existsSync(f) ? f : null, lists };
}
// Save spellings for the voice: to the project's fixes.json and (unless --here) to your list for next time.
export function saveFixes(rules, a = {}, scriptPath = a.script) {
  const files = [projectFixes(a, scriptPath), ...(a.here ? [] : [USER_LIST])];
  for (const f of files) {
    const d = fs.existsSync(f) ? readJson(f) : {};
    d.say = { ...(d.say || {}), ...rules };
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(d, null, 1));
  }
  return files;
}
// The text with the saved spellings applied: feed this to the TTS, keep the original as the script the check compares with.
export function respell(text, say) {
  const rules = Object.entries(say || {}).filter(([, v]) => !String(v).trim().startsWith("/"));
  return String(text).split(/(\s+)/).map((t) => {
    for (const [k, v] of rules) {
      if (norm(t) === norm(k)) return t.replace(/[^\s.,:;!?"'()]+/, v);
      const [pre, n] = stripPrefix(t);   // ב-ChatGPT, וה-API
      if (pre && n === norm(k)) return t.replace(/[A-Za-z0-9][^\s.,:;!?"'()]*/, v);
    }
    return t;
  }).join("");
}
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

// ---------------------------------------------------------------- output
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ");
export function table(rows) {
  if (!rows.length) return "  (nothing flagged)";
  const out = ["| line | wrote | heard | problem | fix |", "|---|---|---|---|---|"];
  for (const r of rows) out.push(`| ${cell(r.line)} | ${cell(r.wrote)} | ${cell(r.heard)} | ${cell(r.problem)}${r.kind === "listen" ? " (listen)" : ""} | ${cell(r.fix)} |`);
  return out.join("\n");
}
function die(msg, hint) { console.error(`\n✗ ${msg}`); if (hint) console.error(`  → ${hint}`); process.exit(1); }

// ---------------------------------------------------------------- commands
export async function cmdScan(a) {
  const lines = readScript(a.script);
  const { fixes } = readFixes(a, a.script);
  const lex = new Lexicon(fixes);
  const rows = [];
  for (const l of lines) {
    for (const t of tokens(l.text)) { const r = risk(t, lex); if (r) rows.push({ kind: "listen", line: l.id, wrote: t, heard: "-", problem: r[0], fix: r[1] }); }
    const tags = l.text.match(TAG) || [];
    if (tags.length > 1) rows.push({ kind: "tags", line: l.id, wrote: tags.join(" "), heard: "-", problem: `${tags.length} audio tags`, fix: "keep at most one tag per line (or none)" });
  }
  console.log(`Scan (free, before generating): ${lines.length} lines, ${rows.length} to look at.\n`);
  console.log(table(rows));
  console.log("\nNikud is a suggestion to try and verify by ear, never automatic (it can make a word worse).");
  return 0;
}

export async function cmdCheck(a) {
  if (a.selftest) return selftest();
  const lang = a.lang || "he";
  const limits = { stop: Number(a["min-stop"] || LIMITS.stop), comma: Number(a["min-comma"] || LIMITS.comma) };
  const lines = pairAudio(readScript(a.script), a.audio);
  const { fixes, file: fixFile } = readFixes(a, a.script);
  const lex = new Lexicon(fixes);
  const eng = engineFor(a);
  if (!eng) die("No speech-to-text for the check.", "set ELEVENLABS_API_KEY (best for Hebrew), or sign in: npm i -g @elevenlabs/cli then elevenlabs auth login; no ElevenLabs: GEMINI_API_KEY");
  const reportFile = path.resolve(a.report || path.join(fs.statSync(a.audio).isDirectory() ? a.audio : path.dirname(a.audio), "voice_check.json"));
  const prev = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, "utf8")) : {};
  const only = a.only ? new Set(String(a.only).split(",")) : null;
  const todo = lines.filter((l) => !only || only.has(l.id));
  const secs = todo.reduce((s, l) => s + (probeDuration(l.audio) || 0), 0);
  let cost = eng === "scribe" ? (secs / 3600) * SCRIBE_PER_HOUR : 0.002 * todo.length;
  console.log(`Voice check: ${todo.length} lines, ${secs.toFixed(1)} s of audio, ${eng}, about $${cost.toFixed(4)}.${fixFile ? ` Fixes: ${fixFile}` : ""}`);
  const results = { ...(prev.lines || {}) };
  await Promise.all(todo.map(async (l) => {
    const { data, engine } = eng === "scribe" ? await scribe(l.audio, lang) : await geminiWords(l.audio, lang);
    const heard = (data.words || []).filter((w) => (w.type || "word") === "word");
    // Japanese and Chinese have no spaces and two ways to write a word (kanji / kana): compare the letters, not words
    const cjk = /^(ja|zh)/.test(lang);
    const cmp = cjk ? cjkCompare(l.id, l.text, heard) : compare(l.id, l.text, heard, lex);
    const rows = [...cmp.rows, ...(cjk ? [] : pauseRows(l.id, cmp, silences(l.audio), limits))];
    const bad = rows.filter((r) => r.kind !== "listen" || a.strict);
    results[l.id] = { id: l.id, text: l.text, audio: l.audio, engine, status: bad.length ? "fail" : "pass", heard: heard.map((w) => w.text).join(" "),
      words: heard.map((w) => [w.text, +Number(w.start).toFixed(3), +Number(w.end).toFixed(3)]), rows, duration: probeDuration(l.audio), sha256: sha(l.audio) };
  }));
  const ordered = lines.map((l) => results[l.id]).filter(Boolean);
  const rows = ordered.flatMap((r) => r.rows);
  const failing = ordered.filter((r) => r.status === "fail").map((r) => r.id);
  const report = { schema: "voice-check/1", checked_at: new Date().toISOString(), lang, limits, round: a._round || 0, status: failing.length ? "fail" : "pass", failing,
    cost_usd: +cost.toFixed(5), spent_usd: +((prev.spent_usd || 0) + cost).toFixed(5), lines: results };
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 1));
  // spellings that made a failing line pass go to your list, so the same word comes out right next time
  const learned = {};
  const known = readJson(USER_LIST).say || {};
  for (const [id, rules] of Object.entries(a._used || {})) if (results[id]?.status === "pass") for (const [k, v] of Object.entries(rules)) if (known[k] !== v) learned[k] = v;
  if (Object.keys(learned).length) console.log(`Saved for next time: ${Object.entries(learned).map(([k, v]) => `${k} = ${v}`).join(", ")} -> ${saveFixes(learned, a).join(", ")}`);
  for (const r of ordered) console.log(`  ${r.status === "pass" ? "PASS" : "FAIL"}  ${r.id}: ${r.heard}`);
  console.log("\n" + table(rows) + "\n");
  console.log(failing.length ? `FIX NEEDED: ${failing.join(", ")}. Regenerate only those lines (--regen does it, max ${MAX_ROUNDS} rounds), then check again.` : "PASS. Rows marked (listen) are risky words a transcript can't prove: give them one listen.");
  console.log(`Report: ${reportFile}`);
  if (failing.length && a.regen) return regen(a, lines.filter((l) => failing.includes(l.id)), report, reportFile, rows);
  return failing.length ? 2 : 0;
}

// Retake only the failing lines: saved spellings, an automatic Hebrew spelling for a misread English term (Hebrew only),
// a pause tag (round 1) or a split with real silence (round 2), polish, check again.
// Any TTS works: ElevenLabs with --voice, or any command with --regen-cmd "... {text} ... {out}" ({text} = a UTF-8 file with
// the line, {out} = the audio file to write, also {id} {voice} {lang}). Example for gemini-tts:
//   --regen-cmd "python -X utf8 ~/.claude/skills/gemini-tts/scripts/tts.py --text-file {text} --voice Kore -o {out}"
async function regen(a, lines, report, reportFile, rows) {
  const round = (a._round || 0) + 1;   // up to 2 rounds per --regen run
  if (round > MAX_ROUNDS) { console.log(`Still failing after ${MAX_ROUNDS} rounds: ask the user (respell with: vc.mjs say "word=spelling", another voice, or accept as it is).`); return 2; }
  const el = path.join(path.dirname(fileURLToPath(import.meta.url)), "el.mjs");
  const cmd = a["regen-cmd"] && a["regen-cmd"] !== true ? String(a["regen-cmd"]) : null;
  if (!cmd && !a.voice) die("--regen needs a voice: --voice <ElevenLabs voice_id>, or any TTS: --regen-cmd \"<command with {text} and {out}>\"");
  if (!cmd && !fs.existsSync(el)) die("--voice needs the ai-voice-audio skill (ElevenLabs).", "use --regen-cmd with this skill's own TTS command instead");
  const { fixes } = readFixes(a, a.script);
  const used = { ...(a._used || {}) };
  for (const l of lines) {
    const dir = path.dirname(l.audio), base = path.join(dir, l.id);
    // a misread English term or acronym gets its Hebrew spelling automatically (saved to your list if the line then passes)
    const say = { ...(fixes.say || {}) }, mine = {};
    if ((a.lang || "he") === "he")
      for (const r of rows.filter((r) => r.line === l.id && (r.kind === "mismatch" || r.kind === "missing")))
        for (const w of r.wrote.split(/\s+/)) {
          const [, n] = stripPrefix(w), raw = w.replace(/[^A-Za-z]/g, "");
          if (!raw || HEB.test(n) || has(say, raw) || Object.keys(say).some((k) => norm(k) === n)) continue;
          const v = TERMS[n] || (raw === raw.toUpperCase() && raw.length <= 6 ? [...n].map((c) => LETTERS[c]).join(" ") : null);
          if (v) say[raw] = v;
        }
    for (const [k, v] of Object.entries(say)) if (tokens(l.text).some((t) => norm(t) === norm(k) || stripPrefix(t)[1] === norm(k))) mine[k] = v;
    if (Object.keys(mine).length) used[l.id] = { ...(used[l.id] || {}), ...mine };
    const pauses = rows.filter((r) => r.line === l.id && r.kind === "pause");
    const q = (x) => `"${String(x).replace(/"/g, '\\"')}"`;
    const tts = (text, out) => {
      const tf = out.replace(/\.wav$/, ".txt.tmp");
      fs.writeFileSync(tf, text);
      let r;
      if (cmd) {
        const line = cmd.replace(/\{text\}/g, q(tf)).replace(/\{out\}/g, q(out)).replace(/\{id\}/g, l.id).replace(/\{voice\}/g, a.voice || "").replace(/\{lang\}/g, a.lang || "he");
        r = spawnSync(line, { shell: true, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
      } else {
        const args = [el, "tts", "--file", tf, "--voice", a.voice, "--lang", a.lang || "he", "--stability", String(a.stability || 0.6), "-o", out];
        if (a.model) args.push("--model", a.model);
        r = spawnSync(process.execPath, args, { encoding: "utf8" });
      }
      fs.rmSync(tf, { force: true });
      if (r.status !== 0 || !fs.existsSync(out)) die(`tts failed for ${l.id}: ${((r.stderr || "") + (r.stdout || "")).slice(-400)}`);
    };
    const respellLine = (text) => respell(text, say);
    const stopTag = a["pause-tag"] && a["pause-tag"] !== true ? a["pause-tag"] : cmd ? "..." : "[pause]";   // [pause] is an Eleven v4 tag; other engines get "..."
    const raw = `${base}_raw.wav`;
    if (cmd && !cmd.includes("{out}")) {
      // the skill's own command rewrites the line's audio in place (it reads its own script): a plain retake
      const tf = `${base}.txt.tmp`;
      // one narration file from a plain script: hand over the whole script, paragraphs and all
      const whole = !fs.statSync(a.audio).isDirectory() && fs.existsSync(a.script) && !fs.statSync(a.script).isDirectory() && readScript(a.script).every((x) => x.plain);
      fs.writeFileSync(tf, respellLine(whole ? fs.readFileSync(a.script, "utf8").replace(/^\uFEFF/, "") : l.text));
      const line = cmd.replace(/\{text\}/g, q(tf)).replace(/\{id\}/g, l.id).replace(/\{voice\}/g, a.voice || "").replace(/\{lang\}/g, a.lang || "he");
      const r = spawnSync(line, { shell: true, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
      fs.rmSync(tf, { force: true });
      if (r.status !== 0) die(`retake failed for ${l.id}: ${((r.stderr || "") + (r.stdout || "")).slice(-400)}`);
      console.log(`  retake ${l.id} (round ${round}, by the skill's own command)`);
      continue;
    }
    if (pauses.length && round >= 2) {
      // round 2: split at every stop and comma inside the line, voice the parts, join them with real silence
      const sw = tokens(l.text), markOf = (t) => (/(\.\.\.|…|[.:?!])["'״]?$/.test(t) ? "stop" : /[,،]$/.test(t) ? "comma" : null);
      const cuts = new Set(sw.map((t, i) => (i < sw.length - 1 && markOf(t) ? i : -1)).filter((i) => i >= 0));
      const lead = (l.text.match(/^\s*(\[[^\]]*\])/) || [, ""])[1];
      const parts = []; let cur = [];
      sw.forEach((t, i) => { cur.push(t); if (cuts.has(i)) { parts.push([cur.join(" "), markOf(t)]); cur = []; } });
      if (cur.length) parts.push([cur.join(" "), null]);
      const inputs = [], filters = [];
      parts.forEach(([txt, mark], k) => {
        const pf = `${base}_part${k}_raw.wav`;
        tts(respellLine(`${lead} ${txt}`.trim()), pf);
        inputs.push("-i", pf);
        filters.push(`[${k}:a]aresample=48000,silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse${mark ? `,apad=pad_dur=${mark === "stop" ? 0.45 : 0.25}` : ""}[p${k}]`);
      });
      const g = filters.join(";") + ";" + parts.map((_, k) => `[p${k}]`).join("") + `concat=n=${parts.length}:v=0:a=1[o]`;
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", g, "-map", "[o]", "-c:a", "pcm_s16le", raw]);
      if (r.status !== 0) die(`ffmpeg could not join the parts of ${l.id}`);
      parts.forEach((_, k) => fs.rmSync(`${base}_part${k}_raw.wav`, { force: true }));
    } else {
      // round 1: a pause tag right after each weak mark (v4 has no <break>), plus a fresh take for word slips
      let text = l.text;
      if (pauses.length) {
        const sw = tokens(text);
        let pos = 0, out = "";
        sw.forEach((t, i) => { const at = text.indexOf(t, pos); out += text.slice(pos, at + t.length); pos = at + t.length; if (pauses.some((p) => p.at === i)) out += pauses.find((p) => p.at === i).mark === "stop" ? ` ${stopTag}` : " ..."; });
        text = out + text.slice(pos);
      }
      tts(respellLine(text), raw);
    }
    if (a.polish !== "no" && !a["no-polish"]) polishFile(raw, `${base}.wav`);
    else spawnSync("ffmpeg", ["-v", "error", "-y", "-i", raw, `${base}.wav`]);
    console.log(`  retake ${l.id} (round ${round})${pauses.length ? (round >= 2 ? ": split at its stops and commas" : ": pause tag added") : ""}`);
  }
  const rep = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  rep.round = round;
  fs.writeFileSync(reportFile, JSON.stringify(rep, null, 1));
  // one narration file: the retake is a new file next to it, so check that one
  const single = !fs.statSync(a.audio).isDirectory() && !(cmd && !cmd.includes("{out}"));
  return cmdCheck({ ...a, _round: round, _used: used, only: lines.map((l) => l.id).join(","), ...(single ? { audio: path.join(path.dirname(lines[0].audio), `${lines[0].id}.wav`) } : {}) });
}

// ---------------------------------------------------------------- polish (free, local)
// The default polish (picked in a blind test, Dec 2026): high-pass 80 Hz, a little warmth at 200 Hz, a gentle cut of 3-6 kHz
// harshness, a light de-esser, light compression, then two-pass loudness to -16 LUFS (true peak -1.5). Timing is untouched.
export const POLISH = "highpass=f=80:p=2,equalizer=f=200:t=o:w=1.2:g=1.5,equalizer=f=4500:t=o:w=1.4:g=-2.5,deesser=i=0.25:m=0.5:f=0.5,acompressor=threshold=-20dB:ratio=2.2:attack=8:release=120:makeup=1.5";
export function polishFile(input, out, lufs = -16) {
  const ln = `loudnorm=I=${lufs}:TP=-1.5:LRA=7`;
  // loudnorm needs about 3 s to measure: a short line is padded with silence for the measurement, then cut back
  const dur = probeDuration(input) || 0, short = dur > 0 && dur < 3.5;
  const pre = short ? `apad=whole_dur=4,${POLISH}` : POLISH, post = short ? `,atrim=0:${dur.toFixed(3)}` : "";
  const m = spawnSync("ffmpeg", ["-hide_banner", "-i", input, "-af", `${pre},${ln}:print_format=json`, "-f", "null", "-"], { encoding: "utf8", windowsHide: true });
  const j = JSON.parse(((m.stderr || "").match(/\{[^{}]*"input_i"[^{}]*\}/) || ["null"])[0]);
  if (!j) die("ffmpeg could not read the file (is ffmpeg installed?)");
  const second = `${ln}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", input, "-af", `${pre},${second},aresample=48000${post}`, "-c:a", "pcm_s24le", out], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) die("ffmpeg failed: " + (r.stderr || "").slice(0, 300));
  return out;
}

// ---------------------------------------------------------------- gate, accept, say, apply
// Which report covers this audio: voice_check.json next to it (or --report)
function reportFor(a) {
  if (!a.audio || !fs.existsSync(a.audio)) die("Give the audio with --audio <folder or file>");
  const f = path.resolve(a.report || path.join(fs.statSync(a.audio).isDirectory() ? a.audio : path.dirname(a.audio), "voice_check.json"));
  return { f, rep: fs.existsSync(f) ? readJson(f) : null };
}
function covered(a, rep) {
  const lines = Object.values(rep.lines || {});
  if (fs.statSync(a.audio).isDirectory()) return lines;
  const want = path.resolve(a.audio);
  return lines.filter((l) => path.resolve(l.audio || "") === want);
}
// Run before any paid step (avatar, lip-sync, video render, final mix): exit 0 only for audio that passed or was accepted,
// byte for byte (a retake or an edit after the check needs a new check).
export function cmdGate(a) {
  const { f, rep } = reportFor(a);
  const no = (why) => { console.log(`STOP: ${why}\n  -> run the voice check first: vc.mjs check --script <script> --audio ${a.audio}`); return 2; };
  if (!rep) return no("this audio was never checked (no voice_check.json next to it).");
  const lines = covered(a, rep);
  if (!lines.length) return no("the report does not cover this file.");
  for (const l of lines) {
    if (!fs.existsSync(l.audio)) return no(`${l.audio} is gone.`);
    if (l.sha256 && l.sha256 !== sha(l.audio)) return no(`${path.basename(l.audio)} changed after the check.`);
    if (!["pass", "accepted"].includes(l.status)) return no(`line ${l.id} did not pass (${(l.rows || []).filter((r) => r.kind !== "listen").map((r) => `${r.wrote} -> ${r.heard}`).join("; ")}).`);
  }
  console.log(`GO: ${lines.length} line(s) checked (${lines.map((l) => l.status).join(", ")}). Report: ${f}`);
  return 0;
}
export function cmdAccept(a) {
  const { f, rep } = reportFor(a);
  if (!rep) die("Check the audio first; accept is for audio the user listened to after a check.");
  const lines = covered(a, rep);
  for (const l of lines) { const now = sha(l.audio); l.status = l.status === "pass" && l.sha256 === now ? "pass" : "accepted"; l.sha256 = now; l.accepted_at = new Date().toISOString(); }
  rep.status = Object.values(rep.lines).every((l) => ["pass", "accepted"].includes(l.status)) ? "accepted" : rep.status;
  fs.writeFileSync(f, JSON.stringify(rep, null, 1));
  console.log(`Accepted by ear: ${lines.map((l) => l.id).join(", ")}. The gate will let this exact audio through.`);
  return 0;
}
export function cmdSay(a) {
  const rules = {};
  for (const r of a._) { const m = String(r).match(/^(.+?)=(.+)$/); if (!m) die(`Write each spelling as word=how-to-say-it (got "${r}")`); rules[m[1].trim()] = m[2].trim(); }
  if (!Object.keys(rules).length) { const { fixes, lists } = readFixes(a, a.script); console.log(JSON.stringify(fixes, null, 1)); console.log(`From: ${lists.join(", ") || "(none yet)"}`); return 0; }
  console.log(`Saved ${Object.keys(rules).length} spelling(s) to ${saveFixes(rules, a).join(" and ")}. Retake the lines with them: check ... --regen`);
  return 0;
}
export function cmdApply(a) {
  const { fixes } = readFixes(a, a.script || a.file);
  const text = a.text && a.text !== true ? String(a.text) : a.file ? fs.readFileSync(a.file, "utf8").replace(/^\uFEFF/, "") : die("Give --text \"...\" or --file in.txt");
  const out = respell(text, fixes.say);
  if (a.out) fs.writeFileSync(a.out, out); else process.stdout.write(out + "\n");
  return 0;
}

// ---------------------------------------------------------------- command line
function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "-o") { a.out = argv[++i]; continue; }
    if (t.startsWith("--")) { const nxt = argv[i + 1]; if (nxt === undefined || nxt.startsWith("--") || nxt === "-o") a[t.slice(2)] = true; else { a[t.slice(2)] = nxt; i++; } }
    else a._.push(t);
  }
  return a;
}
export async function main(argv) {
  const [cmd, ...rest] = argv, a = parseArgs(rest);
  const C = { scan: cmdScan, check: cmdCheck, gate: cmdGate, accept: cmdAccept, say: cmdSay, apply: cmdApply, selftest: () => selftest(),
    polish: (x) => { if (!x.file) die("Give --file in.wav -o out.wav"); console.log(polishFile(x.file, x.out || x.file.replace(/(\.[^.]+)?$/, "_polish.wav"), Number(x.lufs || -16))); return 0; },
    version: () => { console.log(VERSION); return 0; } };
  if (!C[cmd]) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(0, 15).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); return cmd ? 1 : 0; }
  return C[cmd](a);
}

// ---------------------------------------------------------------- selftest (offline, free)
export function selftest() {
  const lex = new Lexicon({ say: { GPT: "ג'י פי טי" } });
  const W = (s) => s.split(" ").map((w, i) => ({ text: w, start: i * 0.4, end: i * 0.4 + 0.3 }));
  const S = 'בבוקר פתחתי את ChatGPT ושאלתי 3 שאלות על ה-API של מנכ"ל.';
  const cases = [
    [S, "בבוקר פתחתי את צ'אט ג'י פי טי ושאלתי שלוש שאלות על האיי פי איי של מנכ\"ל", false],
    [S, "בבוקר פתחתי את ChatGPT ושאלתי 3 שאלות על ה API של מנכל", false],
    [S, "בבוקר פתחתי את צ'אט גי פי טי ושאלתי 13 שאלות על האיי פי איי של מנכ\"ל", true],
    ["כל סרט מתחיל ככה: שרבוט על מפית.", "כל סרט מתחיל ככה שרבוט על מפיות", true],
    ["כל סרט מתחיל ככה: שרבוט על מַפִּית.", "כל סרט מתחיל ככה שרבוט על מפית", false],
    ["ואז קול, מוזיקה וכתוביות.", "ואז קול מוסיקה וכתוביות", false],
    ["מרעיון על מפית, לסרט גמור.", "מרעיון על מפת לסרט גמור", true],
    ["חבילת הווידאו של Sparta.", "חבילת הוידאו של ספארטה", false],
    ["מרעיון על מפית, לסרט גמור.", "מרעיון על מפיט לסרט גמור", false],
  ];
  let ok = true;
  for (const [s, h, wantBad] of cases) {
    const bad = compare("1", s, W(h), lex).rows.some((r) => r.kind !== "listen");
    ok &&= bad === wantBad;
    console.log(`[${bad === wantBad ? "OK" : "!!"}] ${h.slice(0, 40)}... -> ${bad ? "mismatch" : "match"}`);
  }
  const cmp = compare("2", "אז קודם מתכננים. מה הסרט אומר", [{ text: "אז", start: 0, end: 0.2 }, { text: "קודם", start: 0.3, end: 0.6 }, { text: "מתכננים", start: 0.7, end: 1.6 }, { text: "מה", start: 1.7, end: 1.8 }, { text: "הסרט", start: 1.9, end: 2.2 }, { text: "אומר", start: 2.3, end: 2.6 }], lex);
  const pr = pauseRows("2", cmp, [[1.62, 1.68]], LIMITS);
  const checks = [[norm("מִסְפָּר"), "מספר"], [skel(norm("מילה")), skel(norm("מלה"))], [numValue(["אלפיים", "עשרים", "שש"].map(norm)), 2026],
    [heNumber(2026), "אלפיים עשרים ושש"], [lex.key("GPT"), lex.key("ג'יפיטי")], [pr.length, 1], [risk("מפית", lex)?.[0], "two readings"]];
  for (const [got, want] of checks) { ok &&= got === want; console.log(`[${got === want ? "OK" : "!!"}] ${JSON.stringify(got)} == ${JSON.stringify(want)}`); }
  console.log("SELFTEST " + (ok ? "PASSED" : "FAILED"));
  return ok ? 0 : 1;
}
