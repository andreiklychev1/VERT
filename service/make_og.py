"""Рисует превью для соцсетей (1200x630) для каждого инструмента и каталога: service/public/og/*.png.

Запуск: python service/make_og.py  (нужен Pillow; список инструментов берётся из tools.mjs).
"""
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "service" / "public" / "og"
FONT = str(ROOT / "static" / "fonts" / "InterTight.woff")
MONO = str(ROOT / "static" / "fonts" / "JetBrainsMono.woff")
W, H = 1200, 630

# Палитры: фон (3 цвета градиента), два свечения, акцент плашек.
PALETTES = {
    "audio": dict(bg=("#0a2340", "#0e4468", "#0c6479"), glow=("#2dd4bf", "#7c4dff"), chip=("#12b5a6", "#1e88e5"), sub="#cfe8f2", eyebrow="#86f2df"),
    "video": dict(bg=("#1a1043", "#3b2a8c", "#7a2f9e"), glow=("#b04dff", "#ff5fa2"), chip=("#7c4dff", "#b04dff"), sub="#e0d8f5", eyebrow="#d9c8ff"),
    "image": dict(bg=("#3a1226", "#8a2a3f", "#c0532f"), glow=("#ff9a3d", "#f43f9a"), chip=("#ff9a3d", "#ff5f6d"), sub="#ffe3d6", eyebrow="#ffd0b0"),
    "pdf": dict(bg=("#17153b", "#272a7a", "#6b2a7c"), glow=("#3b82f6", "#ff4f7b"), chip=("#ff4f7b", "#8b5cf6"), sub="#d7d9f5", eyebrow="#ffb4c6"),
}
KIND = {"Аудио": "audio", "Видео": "video", "Изображения": "image"}


def font(path, size, weight=None):
    f = ImageFont.truetype(path, size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


def hexa(value, alpha=255):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4)) + (alpha,)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size, stops, angle_diag=True):
    w, h = size
    small = Image.new("RGB", (64, 64))
    px = small.load()
    cols = [hexa(c)[:3] for c in stops]
    for y in range(64):
        for x in range(64):
            t = (x / 63 * w + y / 63 * h) / (w + h) if angle_diag else y / 63
            seg = min(int(t * (len(cols) - 1)), len(cols) - 2)
            px[x, y] = lerp(cols[seg], cols[seg + 1], t * (len(cols) - 1) - seg)
    return small.resize(size, Image.BICUBIC)


def glow(img, center, radius, color, alpha):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse((center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius), fill=hexa(color, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.45))
    img.alpha_composite(layer)


def fit(draw, text, path, start, max_width, weight=None):
    size = start
    while size > 40:
        f = font(path, size, weight)
        if draw.textlength(text, font=f) <= max_width:
            return f
        size -= 4
    return font(path, 40, weight)


def wrap(draw, text, f, max_width, lines=2):
    words, rows, row = text.split(), [], ""
    for word in words:
        trial = (row + " " + word).strip()
        if draw.textlength(trial, font=f) <= max_width:
            row = trial
        else:
            rows.append(row)
            row = word
    rows.append(row)
    if len(rows) > lines:
        rows = rows[:lines]
        rows[-1] = rows[-1].rstrip(".,") + "…"
    return rows


def gradient_pill(img, box, colors, radius):
    x0, y0, x1, y1 = box
    fill = gradient((x1 - x0, y1 - y0), colors)
    mask = Image.new("L", fill.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, fill.width - 1, fill.height - 1), radius=radius, fill=255)
    img.paste(fill, (x0, y0), mask)


def draw_card(slug, title, sub, eyebrow, kind, badges, host):
    pal = PALETTES[kind]
    img = gradient((W, H), pal["bg"]).convert("RGBA")
    glow(img, (1080, -40), 360, pal["glow"][0], 120)
    glow(img, (-40, 700), 380, pal["glow"][1], 110)
    d = ImageDraw.Draw(img)

    # бренд-плашка как в шапке сайта
    brand_font = font(FONT, 46, 500)
    bw = int(d.textlength("2часа", font=brand_font)) + 44
    gradient_pill(img, (64, 54, 64 + bw, 54 + 70), pal["chip"], 20)
    d.text((64 + 22, 54 + 10), "2часа", font=brand_font, fill="white")

    d.text((64, 170), eyebrow.upper(), font=font(MONO, 22), fill=pal["eyebrow"])
    title_font = fit(d, title, FONT, 132, W - 128, 500)
    d.text((64, 206), title, font=title_font, fill="white")
    title_h = title_font.getbbox("Ay")[3]
    sub_font = font(FONT, 34, 400)
    y = 206 + title_h + 26
    for row in wrap(d, sub, sub_font, W - 200):
        d.text((64, y), row, font=sub_font, fill=pal["sub"])
        y += 46

    # плашки форматов
    x, by = 64, 486
    chip_font = font(FONT, 34, 600)
    arrow_font = font(FONT, 40, 500)
    for item in badges:
        if item == "->":
            d.text((x + 4, by + 8), "→", font=arrow_font, fill="white")
            x += 66
            continue
        tw = int(d.textlength(item, font=chip_font))
        gradient_pill(img, (x, by, x + tw + 52, by + 68), pal["chip"], 18)
        d.text((x + 26, by + 12), item, font=chip_font, fill="white")
        x += tw + 52 + 14

    host_font = font(MONO, 26)
    d.text((W - 64 - d.textlength(host, font=host_font), 76), host, font=host_font, fill=pal["sub"])
    img.convert("RGB").save(OUT / f"{slug}.png", optimize=True)


def main():
    raw = subprocess.run(
        ["node", "-e", "import('./tools.mjs').then(m=>console.log(JSON.stringify({tools:m.tools,areas:m.areas})))"],
        cwd=ROOT / "service", capture_output=True, text=True, encoding="utf-8", check=True).stdout
    data = json.loads(raw)
    OUT.mkdir(parents=True, exist_ok=True)
    for slug, t in data["tools"].items():
        area = data["areas"][t["area"]]
        kind = "pdf" if t["area"] == "pdf" else "audio"  # две палитры: конвертер и PDF
        ins = [e.upper() for e in t["input"]][:2]
        badges = ["/".join(ins), "->", t["output"].upper()]
        sub = t["description"].split(". ")[0].rstrip(".") + "."
        draw_card(slug, t["title"], sub, f'{area["title"]} · {t["family"]}', kind, badges, area["host"])
    draw_card("convert", "Файлы в нужном формате", "Видео, аудио и изображения. Загрузите файл и скачайте результат.",
              "Конвертер файлов", "audio", ["MP4", "WAV", "HEIC", "WEBP", "MOV", "FLAC"], data["areas"]["convert"]["host"])
    draw_card("pdf", "Всё для работы с PDF", "Сжимайте, объединяйте и разделяйте PDF, меняйте формат на Word и JPG.",
              "Инструменты PDF", "pdf", ["PDF", "DOCX", "JPG", "ZIP"], data["areas"]["pdf"]["host"])
    print("готово:", len(list(OUT.glob("*.png"))), "картинок")


if __name__ == "__main__":
    main()
