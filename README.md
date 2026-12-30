# Twin Studio: a Claude Code skill

**Write what to say and get a video of a presenter saying it: your HeyGen twin, or just a picture made to talk with
HeyGen Avatar 6, in your cloned voice or a ready-made voice, with captions that light up word by word, a name tag and
your brand colours. 16:9, 9:16, 1:1 or 4:5. Hebrew first-class, any language works.**

![cover](assets/cover.jpg)
*The `side` frame with an invented AI presenter. Your clips star your own twin, in your colours.*

1. **Script**: yours, or Claude writes it from a topic, in your language
2. **Voice**: your cloned voice or a ready-made voice on ElevenLabs v4 (or HeyGen's voice)
3. **Presenter**: your HeyGen avatar lip-synced on a transparent background, or one picture made to talk with Avatar 6
   (a new photo of you, or an invented presenter made with Nano Banana 3)
4. **Frame**: `studio`, `spotlight`, `side` (best for explainers), `image` (your own background) or `plain`, with
   captions, a name tag and a title
5. **Re-styling is free**: another frame or aspect from the same render costs nothing

## At a glance

- **What it makes:** an MP4 of a presenter saying your script (your HeyGen twin, or one picture made to talk with Avatar 6), in a designed frame with word-by-word captions, a name tag and your colours, in 16:9, 9:16, 1:1 or 4:5. It can also give the presenter alone on a transparent background.
- **Good for:** a short clip explaining what you do; the same script as a 9:16 status or story; a test clip with an invented presenter; a transparent twin layer for your own editor.
- **Models and tools:** HeyGen (your avatar, or Avatar 6 from a picture), ElevenLabs Eleven v4 voice (recommended, or HeyGen's voice), Whisper for captions, ffmpeg. Optional: Nano Banana 3 or GPT Image 2.5 for presenter pictures.
- **What you need:** a HeyGen account with `HEYGEN_API_KEY` and money in the API wallet ($10-15 to start); recommended `ELEVENLABS_API_KEY`; optional `GEMINI_API_KEY` or `OPENAI_API_KEY`. On Mac/Linux the HeyGen CLI can hold the key: `curl -fsSL https://static.heygen.ai/cli/install.sh | bash`, then `heygen auth login`. Python 3.10+, git and ffmpeg are installed for you; setup downloads the Whisper model (about 1.5 GB) once. The selftest runs free with no keys.
- **Cost:** about $1.50-4 of HeyGen for 30 seconds (twin $0.12/s, Avatar 6 from a picture $0.10/s, Turbo $0.05/s), plus about $0.05 per presenter picture and a few cents of ElevenLabs. `make.py --dry-run` shows the price before every render; re-styling the same render is free.
- **Time:** the HeyGen render takes about 1-3 minutes for every 10 seconds of video; the frame and captions are then made on your computer.
- **Works with:** twin-reel-studio (shares the same profile and keys), ai-voice-audio, nano-banano-pro, gpt2-image, motion-studio.
- **Voice check:** before the paid HeyGen render, the voice is heard back and compared with the script (the shared Sparta voice check): a table of written / heard / fix, retakes of only the failing lines, and fixes saved to your pronunciation list for next time. Uses your ElevenLabs key (Scribe) or your Gemini key, under $0.01 a film.
- **Install:** Members: copy the install prompt from the skill's page at guyaga.club. Or by hand: `git clone https://github.com/guyaga/10d10s-bonus-twin-studio ~/.claude/skills/twin-studio`

## What you need

| | Needed | Notes |
|---|---|---|
| A HeyGen account + `HEYGEN_API_KEY` + money in the **API wallet** | Required | HeyGen → Settings → API. The API wallet is separate from the HeyGen plan: Add funds, $10–15 to start. |
| Your presenter | Required | Your own HeyGen avatar (Avatars → Create avatar; a twin from a short video looks best), **or just a picture**: HeyGen Avatar 6 makes it talk, no avatar setup. |
| `ELEVENLABS_API_KEY` + a voice | Recommended | ElevenLabs → Developers → API Keys. Your own clone needs Starter or higher; ready-made voices work on any plan. (`ELEVEN_API_KEY` from older setups still works.) |
| `GEMINI_API_KEY` | Optional | aistudio.google.com/apikey, billing on. Makes presenter pictures with Nano Banana 3. `OPENAI_API_KEY` (GPT Image 2.5) works too. |
| Python 3.10+, git, ffmpeg | Installed for you | Claude installs them (winget on Windows, Homebrew on Mac). `setup.py` also downloads the Whisper model for captions (about 1.5 GB, once). |

Keys go in `~/.twin-studio/.env` (`creator.py keys` opens it in a text editor, so a key never passes through the chat)
or in environment variables. On Mac/Linux the official HeyGen CLI can hold the HeyGen key instead:
`curl -fsSL https://static.heygen.ai/cli/install.sh | bash`, then `heygen auth login` (paste the API key).
`creator.py check` tests every key for free and shows your HeyGen API wallet.

**What it costs** (HeyGen list prices, late 2026, per second of video): your digital twin $0.12, a picture with Avatar 6
$0.10 (Turbo $0.05). So 30 seconds is about $1.50–4 of HeyGen, plus about $0.05 per presenter picture and a few cents
of ElevenLabs. `make.py --dry-run` shows the price before every render, and the skill asks before it spends. The frame
and captions run on your computer for free.

## Install

Paste into Claude Code:

```
Install the Twin Studio skill: clone https://github.com/guyaga/10d10s-bonus-twin-studio into ~/.claude/skills/twin-studio (git pull there if it already exists). Install any free tool that is missing on this computer (git, Python 3.12, ffmpeg) yourself. Then run python -I -X utf8 ~/.claude/skills/twin-studio/scripts/setup.py and follow the skill's "Install and first run" section step by step: talk to me in Hebrew, in plain words, and wait for me after each step. Never ask me to paste an API key into this chat: run creator.py keys so I can paste them into the key file. Don't spend anything (HeyGen, Gemini, ElevenLabs) without asking me first. When setup says READY, run the free selftest and show me the result.
```

Already installed? `git pull` in `~/.claude/skills/twin-studio`. Your profile and keys stay where they are.

## First requests to try

- *"Make me a one-minute clip where my twin explains what I do, side frame with a title."*
- *"The same script as a 9:16 clip for a WhatsApp status."*
- *"I have no HeyGen avatar yet. Invent a friendly presenter and make a 10-second test clip with a ready-made voice."*
- *"Give me my twin on a transparent background for my editor."*

## Privacy

Use only your own face and voice, or an invented presenter. Never clone someone else, and never describe a real or
famous person for an invented presenter.

## The scripts

| Script | What it does |
|---|---|
| `scripts/setup.py` | one-time install and check: packages, ffmpeg, the Whisper model, the profile, the keys; ends with READY or what to fix |
| `scripts/selftest.py` | a free end-to-end test with a stand-in figure: no HeyGen, no keys |
| `scripts/creator.py` | the profile and keys: `doctor`, `keys`, `check`, `looks`, `voices [--stock]`, `set`, `show` |
| `scripts/look.py` | a presenter picture for Avatar 6: an invented presenter, or you in other clothes or another room |
| `scripts/make.py` | one command: script → voice → presenter → frame (`--dry-run` shows the price and anything missing) |
| `scripts/frame.py` | the design: background, placement, captions, name tag, title; `--still` for a preview frame |

The profile (`~/.twin-studio/profile.json`) is shared with the `twin-reel-studio` skill: set up once, use both.

---

Made by Guy Aga for **Sparta by Guyaga**, the Hebrew-first AI club at https://guyaga.club. Members get the step-by-step video for this skill, the courses, hourly AI news and the community.
