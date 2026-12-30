#!/usr/bin/env python3
"""Confronta la stima da foto a 1024 e a 768 px di lato lungo.

Scarica quattro piatti liberi da Wikimedia Commons, li ridimensiona con `sips`
(macOS) e manda a Gemini lo stesso prompt di `src/ai/estimateFromPhoto.ts`,
due volte per foto: dieci richieste della quota giornaliera in tutto.

Uso: python3 -I scripts/misura-foto.py
"""
import base64, json, re, subprocess, tempfile, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "kaltrack-photo-measure/1.0"}
# Categorie e non ricerche: la ricerca di Commons risponde spesso "too busy".
CATEGORIES = ["Spaghetti alla carbonara", "Risotto", "Full breakfast", "Caesar salad"]


def commons_photo(category):
    params = urllib.parse.urlencode({
        "action": "query", "format": "json", "generator": "categorymembers",
        "gcmtitle": "Category:" + category, "gcmtype": "file", "gcmlimit": 30,
        "prop": "imageinfo", "iiprop": "url|size|mime", "iiurlwidth": 1600,
    })
    data = json.load(urllib.request.urlopen(urllib.request.Request(
        "https://commons.wikimedia.org/w/api.php?" + params, headers=UA), timeout=30))
    if "error" in data:
        raise SystemExit(f"Wikimedia: {data['error'].get('info')}")
    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p["title"])
    for page in pages:
        info = page["imageinfo"][0]
        if info.get("mime") == "image/jpeg" and info["width"] >= 1200:
            return page["title"], info["thumburl"]
    return None


def main():
    src = (ROOT / "src/ai/estimateFromPhoto.ts").read_text(encoding="utf-8")
    system = re.search(r"const systemPrompt = \(\): string => `(.*?)`;", src, re.S).group(1)
    system = system.replace("${promptLanguage()}", "Italian")
    model = re.search(r'vision:\s*"([^"]+)"', (ROOT / "src/ai/config.ts").read_text()).group(1)
    key = next(l.split("=", 1)[1].strip() for l in (ROOT / ".env").read_text().splitlines()
               if l.startswith("EXPO_PUBLIC_GEMINI_API_KEY="))
    work = Path(tempfile.mkdtemp())
    runs = []
    for i, category in enumerate(CATEGORIES):
        time.sleep(1)
        found = commons_photo(category)
        if not found:
            print("nessuna foto per", category)
            continue
        title, url = found
        original = work / f"{i}.jpg"
        original.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read())
        for side in (1024, 768):
            out = work / f"{i}_{side}.jpg"
            subprocess.run(["sips", "-Z", str(side), "-s", "format", "jpeg", "-s", "formatOptions", "70",
                            str(original), "--out", str(out)], capture_output=True, check=True)
            runs.append((title, side, out))
    runs += [r for r in runs if r[1] == 1024][:2]
    for title, side, path in runs:
        body = {"model": model, "response_format": {"type": "json_object"}, "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": [
                {"type": "text", "text": "Stima i valori nutrizionali di questo pasto."},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()}},
            ]},
        ]}
        req = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + key, "x-goog-api-key": key})
        started = time.time()
        try:
            res = json.load(urllib.request.urlopen(req, timeout=120))
        except urllib.error.HTTPError as error:
            print(title, side, "HTTP", error.code)
            continue
        items = json.loads(res["choices"][0]["message"]["content"])["items"]
        print(json.dumps({
            "foto": title, "lato": side, "token": res["usage"]["prompt_tokens"],
            "secondi": round(time.time() - started, 1), "kcal": round(sum(x["kcal"] for x in items)),
            "voci": [f'{x["label"]} {x["quantityG"]}g' for x in items],
        }, ensure_ascii=False))


if __name__ == "__main__":
    main()
