"""A picture of the presenter for HeyGen Avatar 6 (make.py --image): no avatar has to be set up in HeyGen.

usage: look.py --photo me1.jpg [--photo me2.jpg ...] --outfit "navy knit polo" --place "a bright studio with a plant" --out ~/Videos/looks/navy.png
       look.py --invent "a woman in her 40s with short grey hair and round glasses" --place "a small bright office" --out ~/Videos/looks/host.png
       --photo              the user's own photos (2 to 4): a new picture of them, other clothes or another room
       --invent "..."       an invented presenter who is not a real person: for a test, a brand host or a faceless channel
       --edit               (with --photo) the first photo stays as it is and only the room and clothes change (keeps the face best)
       --framing waist-up | close-up | seated     --aspect 16:9 | 9:16 | 1:1
       --engine nano | openai    Nano Banana 3 (GEMINI_API_KEY, default, about $0.05) or GPT Image 2.5 Sunburst (OPENAI_API_KEY, 5-10 cents)
       --dry-run            print the prompt and spend nothing
Writes the picture and, with --photo, a side-by-side with the first photo (<name>_check.jpg) to compare the face.
"""
import argparse, base64, json, mimetypes, pathlib, sys, urllib.error, urllib.request, uuid
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import fail, key
sys.stdout.reconfigure(encoding="utf-8")
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--photo", action="append", default=[]); p.add_argument("--invent", default="")
p.add_argument("--outfit", default=""); p.add_argument("--place", default="a calm modern room, softly out of focus")
p.add_argument("--out", required=True); p.add_argument("--edit", action="store_true")
p.add_argument("--framing", choices=["waist-up", "close-up", "seated"], default="waist-up")
p.add_argument("--aspect", choices=["16:9", "9:16", "1:1"], default="16:9")
p.add_argument("--engine", choices=["nano", "openai"])
p.add_argument("--quality", choices=["high", "xhigh"], default="high", help="openai only")
p.add_argument("--dry-run", action="store_true")
a = p.parse_args()
if bool(a.photo) == bool(a.invent):
    fail("Give either --photo (the user's own photos) or --invent \"a description\" (an invented presenter)")
for f in a.photo:
    pathlib.Path(f).is_file() or fail(f"No photo at {f}")

FR = {"waist-up": "Framed from the waist up, head in the upper third with space above it.", "close-up": "Framed from mid-chest up.",
      "seated": "Seated, seen from the knees up, space above the head."}
talk = ("Looks straight into the lens, mouth closed and relaxed, teeth not visible, hands low and apart from the face and body, "
        "nothing in front of the face or neck, even soft light on both sides of the face, sharp focus on the face. "
        "Real photo, natural skin with pores. No text, no logos.")
wear = f" They wear {a.outfit}." if a.outfit else (" They wear the same clothes as in the photo." if a.photo else " They wear simple everyday clothes.")
if a.invent:
    prompt = (f"A photo of an invented presenter, not any real or famous person: {a.invent}.{wear} Place: {a.place}. "
              f"{FR[a.framing]} An adult with an ordinary, friendly look. {talk}")
elif a.edit:
    prompt = (f"Edit the first photo. Keep the person completely unchanged: face, hair, skin, body, age and expression. "
              f"Change only this: the room is {a.place}.{wear} Match the light on them to the room. {talk}")
else:
    prompt = ("A new photo of the person in the reference photos. A true likeness of this exact person, not a lookalike: "
              "same face shape, nose, eyes, brows, hairline, hair, skin marks, lines, age, body and build. "
              f"Do not beautify, slim, smooth or make younger.{wear} Place: {a.place}. {FR[a.framing]} {talk}")

engine = a.engine or ("nano" if key("GEMINI_API_KEY") or not key("OPENAI_API_KEY") else "openai")
if a.dry_run:
    print(json.dumps({"engine": engine, "prompt": prompt, "photos": a.photo[:4], "aspect": a.aspect}, ensure_ascii=False, indent=2)); sys.exit()


def post(url, data, headers, who):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=600) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        fail(f"{who} answered {e.code}: {e.read().decode(errors='replace')[:300]}",
             "401/403: copy the key again (creator.py keys). 400 about safety: change the wording or the photo")
    except urllib.error.URLError as e:
        fail(f"No connection to {who} ({e.reason})")


if engine == "nano":
    k = key("GEMINI_API_KEY") or fail("GEMINI_API_KEY is missing", "get a key at aistudio.google.com/apikey (billing on), then run creator.py keys")
    parts = [{"type": "text", "text": prompt}] + [
        {"type": "image", "mime_type": mimetypes.guess_type(f)[0] or "image/jpeg", "data": base64.b64encode(pathlib.Path(f).read_bytes()).decode()}
        for f in a.photo[:4]]
    body = {"model": "gemini-nano-banana-3", "input": parts,
            "response_format": {"type": "image", "mime_type": "image/png", "image_size": "2K", "aspect_ratio": a.aspect}}
    j = post("https://generativelanguage.googleapis.com/v1beta/interactions", json.dumps(body).encode(),
             {"content-type": "application/json", "x-goog-api-key": k}, "Gemini")
    found = []

    def walk(o):   # the last image that is not a "thought" draft
        if isinstance(o, list):
            for v in o: walk(v)
        elif isinstance(o, dict) and o.get("type") != "thought":
            if o.get("type") == "image" and o.get("data"):
                found.append(o["data"]); return
            for v in o.values(): walk(v)
    walk(j.get("steps") or j.get("outputs") or j)
    found or fail(f"Nano Banana 3 sent no picture: {json.dumps(j)[:300]}", "try again, or change the wording")
    raw = base64.b64decode(found[-1])
else:
    k = key("OPENAI_API_KEY") or fail("OPENAI_API_KEY is missing", "get a key at platform.openai.com/api-keys, then run creator.py keys")
    size = {"16:9": "2048x1152", "9:16": "1152x2048", "1:1": "1536x1536"}[a.aspect]
    fields = {"model": "gpt-image-2.5-sunburst", "prompt": prompt, "size": size, "quality": a.quality}
    b = uuid.uuid4().hex
    if a.photo:
        data = b""
        for n, v in fields.items():
            data += f'--{b}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n'.encode()
        for f in a.photo[:4]:
            data += (f'--{b}\r\nContent-Disposition: form-data; name="image[]"; filename="photo{pathlib.Path(f).suffix}"\r\n'
                     f'Content-Type: {mimetypes.guess_type(f)[0] or "image/jpeg"}\r\n\r\n').encode() + pathlib.Path(f).read_bytes() + b"\r\n"
        j = post("https://api.openai.com/v1/images/edits", data + f"--{b}--\r\n".encode(),
                 {"Authorization": f"Bearer {k}", "Content-Type": f"multipart/form-data; boundary={b}"}, "OpenAI")
    else:
        j = post("https://api.openai.com/v1/images/generations", json.dumps(fields).encode(),
                 {"Authorization": f"Bearer {k}", "Content-Type": "application/json"}, "OpenAI")
    raw = base64.b64decode(j["data"][0]["b64_json"])

out = pathlib.Path(a.out).expanduser(); out.parent.mkdir(parents=True, exist_ok=True); out.write_bytes(raw)
res = {"file": str(out), "engine": engine}
if a.photo:
    from PIL import Image, ImageOps
    x, y = (ImageOps.exif_transpose(Image.open(f)).convert("RGB") for f in (a.photo[0], out)); h = 800
    x, y = (i.resize((round(i.width * h / i.height), h)) for i in (x, y))
    m = Image.new("RGB", (x.width + y.width + 12, h), "white"); m.paste(x, (0, 0)); m.paste(y, (x.width + 12, 0))
    c = out.with_name(out.stem + "_check.jpg"); m.save(c, quality=90); res["compare"] = str(c)
print(json.dumps(res, ensure_ascii=False))
