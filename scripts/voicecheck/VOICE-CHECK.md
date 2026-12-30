# Voice check (shared by every Sparta skill that speaks)

A copy of the voice check from the `ai-voice-audio` skill. `vc.mjs` runs the newest copy it finds: `$VOICE_CHECK_DIR`,
the installed voice skill (`~/.claude/skills/ai-voice-audio/scripts`), or this folder. Node 18+ and ffmpeg, no installs.
Do not edit these files here: they are replaced on update. The full guide is the voice skill's `references/voice-check.md`.

## The loop (run it before any paid step: avatar, lip-sync, video render, final mix)

```bash
VC="node <this skill>/scripts/voicecheck/vc.mjs"
$VC scan  --script lines/                         # free: English names, numbers, acronyms, words with two readings
$VC apply --file lines/s1.txt -o s1.say.txt       # free: the text with your saved spellings; voice THIS, keep the original
# ... voice the lines with the skill's own TTS, then (optional, free) $VC polish --file s1_raw.wav -o s1.wav
$VC check --script lines/ --audio lines/ --regen --regen-cmd "<the skill's TTS command with {text} and {out}>"
$VC gate  --audio lines/                          # GO = this exact audio passed; STOP = check it first
```

- `--script`: a folder of `<id>.txt` paired with `<id>.wav|.mp3`, or one file of `id: text` lines, or one text for one file.
- The check listens back (ElevenLabs Scribe v3 with `ELEVENLABS_API_KEY` or the `elevenlabs` CLI; otherwise Gemini with
  `GEMINI_API_KEY`) and prints `line | wrote | heard | problem | fix`. Exit 0 = pass, 2 = fix needed.
- `--regen` retakes only the failing lines (2 rounds at most): saved spellings, the Hebrew spelling of a misread English term,
  a pause tag, then a split at the weak pause. Retakes get the free polish (EQ, de-ess, -16 LUFS).
  `--regen-cmd` takes any TTS: `{text}` is a UTF-8 file with the line, `{out}` the audio to write (also `{id}` `{voice}` `{lang}`).
  Without `{out}` the command must rewrite the line's own audio file. ElevenLabs users can pass `--voice <voice_id>` instead.
- A spelling that made a line pass is saved to `~/.voice-check/pronunciation.json`, so the word comes out right next time,
  in every skill. Add one by hand: `$VC say "ChatGPT=צ'אט ג'י פי טי"` (add `--here` to keep it in this project only).
- Rows marked `(listen)` pass, but a transcript can't prove them (two readings, stress): give them one listen.
  If the user listened and is happy with a take the check flags: `$VC accept --audio <file>`.
- Other languages: `--lang en` (or `ja`, ...). It still catches wrong, missing and extra words.
- Songs: check the words only: `--min-stop 0 --min-comma 0`.
- Cost: Scribe about $0.22 an hour of audio (a 45 s film is under $0.01); the Gemini fallback is a fraction of a cent.
