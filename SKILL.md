---
name: twin-studio
description: The user's own digital twin, or an invented presenter. Makes a video of a presenter speaking any script, using the user's HeyGen avatar, or any picture made to talk with HeyGen Avatar 6 (a new photo of the user, or an invented presenter made with Nano Banana 3), in their cloned voice or a ready-made ElevenLabs voice, in any format. Outputs include a designed talking clip with captions that light up word by word and a name tag (16:9, 9:16, 1:1 or 4:5, in their brand colours), a transparent presenter for an editor or another video skill, and a plain talking head. Use it for an explainer about their job or service, a course or lesson intro, a welcome or onboarding video, a product or offer explanation, a personal message to clients, an FAQ answer, a LinkedIn or YouTube talking clip, or "make my twin say X". Hebrew first-class; works in any language. First run sets up a profile (avatar, voice, name, colours) that is shared with twin-reel-studio. For a full motion-design reel with graphics, use twin-reel-studio instead.
---

# Twin Studio: your digital twin

A clip is made in four steps:
1. Your script.
2. Narration in your cloned voice, or a ready-made voice (ElevenLabs `eleven_v4`).
3. The presenter lip-synced to the narration: your HeyGen twin (on a transparent background), or a picture made to talk with HeyGen Avatar 6.
4. A designed frame: a background in your colours, captions word by word, your name tag, and a title.

The result is an MP4 ready to post or send.

`S` below is this skill's folder (`~/.claude/skills/twin-studio`). Run Python with `-I -X utf8`.

## What it makes

| Ask | Command | Result |
|---|---|---|
| "Make my twin say this" | `make.py --text-file script.txt --out <folder>` | A designed clip in the profile's default frame |
| An explainer about my job / service | `make.py ... --frame side --title "..."` | You on a colour panel, the title beside you, captions |
| A vertical clip for Instagram, TikTok or a WhatsApp status | `make.py ... --aspect 9:16` | 1080×1920 |
| A transparent presenter for an editor, Canva, CapCut or another video skill | `make.py ... --presenter` | `.webm` with alpha plus a ProRes 4444 `.mov` |
| Just me talking, no design | `make.py ... --frame plain` | HeyGen's own render plus captions |
| My own recording, lip-synced to my twin | `make.py --audio rec.mp3 --out ...` | Same frames, in your real voice |
| A presenter with no HeyGen avatar (a test, a brand host) | `look.py --invent "..."`, then `make.py ... --image host.png` | A talking clip from one picture (Avatar 6), plain frame |

**Frames:**

| Frame | Look | Notes |
|---|---|---|
| `studio` | Light | Off-white background, a big brand-colour disc behind you, a thin frame |
| `spotlight` | Dark | A dark stage with a soft light behind you and an accent line |
| `side` | Split | You on a brand-colour panel and a big title beside you. On 9:16 the title sits above you. The best frame for an explainer. |
| `image` | Your background | Your own background image, e.g. your office or a branded wall: `--bg-image` or `clip.bg_image` |
| `plain` | No design | Only captions and the name tag |

**Aspects:** `16:9` (YouTube, a website, a course), `9:16` (reels, stories, status), `1:1` and `4:5` (feed posts).

**Longer explainers** (2–5 minutes, with graphics, screenshots or slides): make the twin with `--presenter`, then build the video around it in the user's video tool. If the club's `motion-studio` skill is installed, use it, with the transparent twin as the presenter layer. Two minutes of twin costs about $15 in HeyGen credits, so plan the script first.

## 0. Install and first run (the user pasted the install prompt)

Speak the user's language (usually Hebrew), one step at a time, in plain words. Wait for them after every step that
needs their hands. The user may not be technical: never ask them to type commands, run them yourself.

**Step 1: free tools.** Install whatever is missing, without asking. All of it is free.

| Tool | Check | Windows (winget) | Mac (Homebrew) |
|---|---|---|---|
| git | `git --version` | `winget install --id Git.Git -e --silent --accept-source-agreements --accept-package-agreements` | `xcode-select --install` |
| Python 3.10+ | `python --version` (Mac: `python3`) | `winget install --id Python.Python.3.12 -e --silent --accept-source-agreements --accept-package-agreements` | `brew install python@3.12` |
| ffmpeg | `ffmpeg -version` | setup.py installs it | setup.py installs it |

- On a Mac without Homebrew, install it first (https://brew.sh), and tell the user the Mac may ask for their password.
- After a winget install, the new tool is often not on PATH in this session. Call it by its full path, e.g.
  `%LOCALAPPDATA%\Programs\Python\Python312\python.exe`, or ask the user to restart Claude Code and paste the prompt again.
- On Windows, if `python` opens the Microsoft Store or prints nothing, that is the Store stub: use the full path above.

**Step 2: the skill.** Clone the repo into `~/.claude/skills/twin-studio`, or `git pull` there if it already exists.

**Step 3: setup.** `python -I -X utf8 S/scripts/setup.py`. It installs the Python packages and ffmpeg, downloads the
Whisper model for captions (about 1.5 GB, once), creates the profile, tests the keys and ends with READY or NOT READY.
It is safe to run again. Fix every `[!!]` line it prints, then run it again.

**Step 4: keys.** Keys live in `~/.twin-studio/.env` (or in environment variables).
- Run `creator.py keys`. It opens that file in Notepad / TextEdit with an empty line per key. The user pastes the keys
  there and saves. This way a key never passes through the chat.
- Then run `creator.py check`. It tests each key against its service (free) and shows the HeyGen API wallet.
- If the user pastes a key into the chat anyway, write it into the `.env` file for them, and tell them in one line that
  next time the file is the safer place.
- Never print a key back.

| Key | Needed | Where |
|---|---|---|
| `HEYGEN_API_KEY` | Required | HeyGen → Settings → API. The API wallet is separate from the HeyGen plan: Add funds ($10–15 to start). |
| `ELEVENLABS_API_KEY` | Recommended | ElevenLabs → Developers → API Keys. Cloning a voice needs Starter or higher; ready-made voices work on any plan. Without it, the HeyGen voice is used. The older name `ELEVEN_API_KEY` still works. |
| `GEMINI_API_KEY` | Optional | aistudio.google.com/apikey, billing on. Presenter pictures with Nano Banana 3 (`look.py`, about $0.05 each). |
| `OPENAI_API_KEY` | Optional | platform.openai.com/api-keys. The other engine for `look.py` (GPT Image 2.5 Sunburst). |

CLIs: on Mac and Linux the official HeyGen CLI can hold the HeyGen key instead of the file
(`curl -fsSL https://static.heygen.ai/cli/install.sh | bash`, then `heygen auth login` and paste the API key; the
scripts read `~/.heygen/credentials`). Its `--oauth` login bills the plan, not the API wallet, and the scripts can't use
it. On Windows (no HeyGen CLI yet) use the key file. The ElevenLabs CLI (`npm i -g @elevenlabs/cli`) is handy for
trying voices; the scripts call ElevenLabs and Gemini with their keys directly.

**Step 5: the twin and the voice.**
- `creator.py looks` lists the user's own avatars. Offer them in one AskUserQuestion (names, not IDs) and save the choice.
  - Empty list: the user creates the twin in HeyGen first (Avatars → Create avatar). A twin from a video needs a short
    consent recording: they read a code to the camera, in good light, face to the camera. A photo avatar needs no consent.
    It takes a few minutes to be ready. Then run `looks` again.
  - Prefer a landscape look framed from the chest up.
  - **No HeyGen avatar, or a quick test?** Use a picture instead (section "Picture presenters"): `creator.py set heygen.image=<path>`.
    HeyGen Avatar 6 makes it talk, with no avatar setup and no consent video.
- `creator.py voices` lists their cloned voices (ElevenLabs first; `--stock` adds ElevenLabs' ready-made voices, for a
  test or an invented presenter). Same: offer them, save the choice.
  - No ElevenLabs clone: Voices → Add voice → Instant voice clone, 1–2 minutes of clean speech. Or use the HeyGen voice
    that came with the twin: `voice.provider=heygen` + `heygen.voice_id`.

**Step 6: the rest** in one AskUserQuestion round:
- The name shown on screen, and a short role line, e.g. "Mortgage advisor".
- The language.
- Brand colours: `ink` (dark), `paper` (light) and `accent`, as 6-digit hex. If they have none, offer black, off-white and red.
- The default frame and aspect.
- Captions on or off.
- Where clips go (a folder they can find, e.g. `Documents/twin-clips`).

Save everything with one `creator.py set` call (it rejects a bad colour or option and says why):
```bash
python -I -X utf8 S/scripts/creator.py set name="דנה כהן" role="יועצת משכנתאות" language=he direction=rtl \
  heygen.look_id=<id> voice.provider=elevenlabs voice.voice_id=<id> \
  brand.ink=#1B1B1B brand.paper=#FAF7F2 brand.accent=#2F6BFF \
  clip.frame=side clip.aspect=16:9 clip.captions=true projects_root=~/Documents/twin-clips
```
- Use `direction=ltr` for any language that isn't written right to left.
- The user's own rules ("always address both genders", "never say cheap") go in `rules` as a JSON list. Read them before you write any script.

**Step 7: prove it.** Run `setup.py` once more until it says READY, then `scripts/selftest.py --out <projects_root>/selftest`.
It builds a 4-second clip with a stand-in figure in the user's colours and name tag, with no HeyGen cost. Show the user
the files. Then offer the first real clip (section 1), price first.

The profile (`~/.twin-studio/profile.json`) is shared with `twin-reel-studio`. If it already exists, keep it and fill in
only what's missing. Don't ask these questions again later: a change is one `creator.py set` call.

**Errors** come out as one `[!!]` line plus a `fix:` line. Explain them in plain words and do the fix yourself when you can.

## 1. Making a clip

1. **The script.**
   - If the user gives one, keep their words. Fix only obvious typos, and show any change.
   - If they give a topic, write it for them, in their language and their voice.
   - Write it to be heard, not read: short sentences, one idea each.
   - Separate paragraphs with a blank line. Each paragraph is voiced on its own, and the gap between paragraphs is a natural pause.
   - Write English terms in Latin letters. Spell a risky word the way it should sound.
   - **Clear for a stranger:** say what a thing is before talking about it.
   - **Length:** about 2.4 spoken words per second. 30–60 s suits a social clip; 60–120 s suits an explainer.
2. **Price check first.**
   - Run `make.py ... --dry-run`. It prints the estimated length and HeyGen cost (late-2026 list prices per second from the HeyGen API wallet: twin on Avatar V $0.12, Avatar 6 from a picture $0.10, Avatar 6 Turbo $0.05), plus `ready` and any `blockers` (a missing key, avatar or voice). Fix the blockers first: a real run refuses to start while any remain, so nothing is spent on a run that would fail.
   - Show it with the script, and wait for the OK before the first render of a new script.
3. **Run it.**
   - Example: `python -I -X utf8 S/scripts/make.py --text-file script.txt --out <projects_root>/<clip-name> [--frame ...] [--aspect ...] [--title "..."]`.
   - The HeyGen render takes about 1–3 minutes for every 10 seconds of video. Run long ones in the background.
   - **Voice check first, automatically.** Before the paid HeyGen render, `make.py` checks the narration with the shared Sparta voice check. It is the same check in every Sparta skill that speaks (`scripts/voicecheck/`, details in `VOICE-CHECK.md` there; it runs the `ai-voice-audio` copy when that one is newer). It listens back (ElevenLabs Scribe v3, or Gemini with only `GEMINI_API_KEY`), shows a table `line | wrote | heard | problem | fix`, retakes only the failing lines (2 rounds at most), and saves the spelling that fixed a word to `~/.voice-check/pronunciation.json`, so it comes out right next time. Rows marked (listen) pass but need one listen (two readings, stress). Add a spelling by hand with `vc.mjs say "word=spelling"`; keep a flagged take the user listened to with `vc.mjs accept --audio <file>`. Not Hebrew: `--lang en` still catches wrong, missing and extra words. Cost: under $0.01 for a 45 s film. The narration is voiced with your saved spellings and the free polish. If it still fails after the retakes, `make.py` stops before HeyGen: show the table, fix the word with `node S/scripts/voicecheck/vc.mjs say "word=spelling"` and run again, or add `--skip-voice-check` if the user listened and keeps it.
4. **Check before you hand it over.**
   - Look at 2–3 frames: `frame.py --twin <folder>/clip_twin.webm --out check.png --still 3 ...`. The same flags give a different layout without a new HeyGen render.
   - Check the captions against the script.
5. **Report:** the file path, the length, and what it cost.

**Re-styling is free.** The twin render (`clip_twin.webm`) and `narration.wav` stay in the folder. A new frame, aspect, title or caption setting is one `frame.py` call and costs no new HeyGen render:

```bash
python -I -X utf8 S/scripts/frame.py --twin <f>/clip_twin.webm --audio <f>/narration.wav --script <f>/script.txt \
  --out <f>/clip_square.mp4 --frame spotlight --aspect 1:1
```

**Changing one sentence:** re-voice only that paragraph, render only its segment with `twin.py --audio`, and join it at the paragraph pause. A full re-render costs the full price again.

## Picture presenters (HeyGen Avatar 6)

`make.py --image <picture>` makes one picture talk with HeyGen Avatar 6: no avatar has to be set up in HeyGen and no
consent video is needed. `scripts/look.py` makes that picture with Nano Banana 3 (default, `GEMINI_API_KEY`) or GPT Image
2.5 Sunburst (`--engine openai`). Two kinds:

- **An invented presenter** (a test, a brand host, a faceless channel): `look.py --invent "a man in his 50s with a
  short beard and a denim shirt" --place "a bright workshop" --aspect 16:9 --out <projects_root>/looks/host.png`.
  It is nobody real: never describe a real or famous person. Pair it with a ready-made voice (`creator.py voices --stock`).
- **The user in other clothes or another room**: ask for 2 to 4 sharp, recent photos (front and three-quarter, good
  light, no sunglasses or filters). They go to Google or OpenAI and to HeyGen: say so first.
  `look.py --photo a.jpg --photo b.jpg --outfit "navy knit polo" --place "a quiet office" --out .../navy.png`. Add
  `--edit` when a photo already has the right pose: only the room and clothes change, and the face stays closest.
  Open the `_check.jpg` yourself (face shape, nose, eyes, hairline, age, build). If it drifted, try `--edit` or better
  photos. Then show the user. **Only they decide whether it looks like them.**

Then: `make.py --text-file script.txt --image <picture> --aspect 16:9 --out ... --dry-run` shows the price. After the OK,
run it without `--dry-run`, and make the first clip short. `--model heygen-avatar-6-turbo` (or profile
`heygen.a6_model`) halves the price. If it stops after "submitted video_id=...", run `twin.py --resume <id> --out ...`:
never resubmit, it's already paid. Make the picture in the same shape as the clip: it fills the frame. A picture clip
keeps its background, so it uses the plain frame; transparent clips and the designed frames need a HeyGen look.

**Limits:** a real person only with their agreement, and only adults. Everyday clothes and ordinary rooms. Don't change
a real person's face, body or age. Don't place anyone at a real event or a recognisable place they weren't at, or beside
a real person. When a clip could be mistaken for a filmed recording, suggest a short "made with AI" note.

## 2. The scripts

| Script | What it does |
|---|---|
| `scripts/setup.py` | One-time install and check: packages, ffmpeg, the Whisper model, the profile, the keys. READY / NOT READY. |
| `scripts/selftest.py` | A free end-to-end test with a stand-in figure: no HeyGen, no keys |
| `scripts/creator.py` | The profile and keys: `doctor`, `init`, `keys`, `check`, `looks`, `voices`, `set`, `show` |
| `scripts/look.py` | A presenter picture for Avatar 6: an invented presenter (`--invent`) or the user in other clothes or another room (`--photo`). Nano Banana 3 or GPT Image 2.5. |
| `scripts/make.py` | The whole chain in one command: voice → twin → frame |
| `scripts/voice.py` | Narration in the cloned voice, one call per paragraph: sped up ×1.2 (`clip.tempo`), silences trimmed, joined into one file |
| `scripts/twin.py` | The HeyGen v3 API: lip-syncs your twin to an audio file (`--audio`) or has it speak a script (`--script`). Takes `--webm` (transparent), `--aspect`, `--dry-run`. `--image` (+ `--model`, `--resume`) makes a picture talk with Avatar 6. |
| `scripts/frame.py` | Builds the frame. It finds where you are in the render, places and scales you, draws the background in your brand colours, and adds a soft shadow, captions (`faster-whisper` timing with the script's spelling), the name tag and the title. `--still <sec>` renders a single preview frame. |
| `fonts/` | Rubik (Medium and ExtraBold, OFL licence). It covers Hebrew and Latin. |

## 3. Rules

- Render the avatar with `avatar_v`, the default. `avatar_iv` tends to grin with a wall of teeth.
- Always pass the voice explicitly. A HeyGen look's own default voice is a stock voice, not the user's.
- Never spend HeyGen credits without the user's OK on the script and the price.
- Save clips under `projects_root`. Keep each clip in its own folder.
- The user's twin, voice, photos and keys are personal. Never upload them anywhere except HeyGen, ElevenLabs and the image service they agreed to.

Part of Sparta by Guyaga (https://guyaga.club). If you copy or adapt this skill, keep this credit.
