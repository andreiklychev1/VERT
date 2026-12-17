"""CLI for one conversion job. Input and output paths are assigned by the HTTP service."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile


class InputError(Exception):
    pass


def open_pdf(filename):
    import pymupdf

    document = pymupdf.open(filename)
    if not document.is_pdf:
        document.close()
        raise InputError("Содержимое файла не соответствует формату PDF.")
    if document.needs_pass or not document.page_count:
        document.close()
        raise InputError("PDF защищён паролем или в нём нет страниц.")
    if document.page_count > 1000:
        document.close()
        raise InputError("Допустимо не больше 1000 страниц в одном PDF.")
    return document


def page_ranges(value, count):
    if not value:
        if count > 100:
            raise InputError("Укажите диапазоны. За один раз можно получить до 100 PDF.")
        return [(index, index) for index in range(count)]
    items = value.split(",")
    if len(items) > 100:
        raise InputError("Можно указать до 100 диапазонов.")
    ranges = []
    for item in items:
        match = re.fullmatch(r"\s*([0-9]{1,5})(?:\s*[-–]\s*([0-9]{1,5}))?\s*", item)
        if not match:
            raise InputError("Укажите диапазоны через запятую, например 1–3, 5, 8–10.")
        first, last = int(match[1]), int(match[2] or match[1])
        if not 1 <= first <= last <= count:
            raise InputError(f"Допустимые номера страниц: от 1 до {count}.")
        ranges.append((first - 1, last - 1))
    return ranges


def pdf_job(action, files, output, options):
    import pymupdf

    if action == "compress-pdf":
        with open_pdf(files[0]) as document:
            document.rewrite_images(dpi_threshold=180, dpi_target=144, quality=76,
                                    lossless=True, lossy=True, bitonal=False)
            document.save(output, garbage=4, deflate=True, use_objstms=1)
        if output.stat().st_size >= files[0].stat().st_size:
            raise InputError("Этот PDF уже оптимизирован. Уменьшить его выбранным способом не удалось.")
    elif action == "merge-pdf":
        with pymupdf.open() as result:
            for filename in files:
                with open_pdf(filename) as source:
                    if result.page_count + source.page_count > 1000:
                        raise InputError("В итоговом PDF может быть до 1000 страниц.")
                    result.insert_pdf(source)
            result.save(output, garbage=3, deflate=True)
    elif action == "split-pdf":
        with open_pdf(files[0]) as source, zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
            for index, (first, last) in enumerate(page_ranges(options, source.page_count), 1):
                with pymupdf.open() as part:
                    part.insert_pdf(source, from_page=first, to_page=last)
                    archive.writestr(f"{index:03d}-{first + 1}-{last + 1}.pdf", part.tobytes(garbage=3, deflate=True))
    elif action == "jpg-to-pdf":
        from PIL import Image, ImageOps

        with pymupdf.open() as result:
            for filename in files:
                with Image.open(filename) as image:
                    if image.format != "JPEG":
                        raise InputError("Выберите изображения в формате JPG.")
                    image = ImageOps.exif_transpose(image).convert("RGB")
                    landscape = image.width > image.height
                    width, height = (842, 595) if landscape else (595, 842)
                    page = result.new_page(width=width, height=height)
                    from io import BytesIO

                    encoded = BytesIO()
                    image.save(encoded, format="JPEG", quality=92)
                    page.insert_image(page.rect + (24, 24, -24, -24), stream=encoded.getvalue())
            result.save(output, garbage=3, deflate=True)
    elif action == "pdf-to-word":
        from docx import Document
        from docx.shared import Inches
        from io import BytesIO

        with open_pdf(files[0]) as source:
            result = Document()
            if not any(page.get_text().strip() for page in source):
                raise InputError("В PDF не найден текстовый слой. Сначала распознайте скан.")
            for index, page in enumerate(source):
                if index:
                    result.add_page_break()
                for block in page.get_text("dict", sort=True)["blocks"]:
                    if block["type"] == 0:
                        lines = ["".join(span["text"] for span in line["spans"]) for line in block["lines"]]
                        if any(line.strip() for line in lines):
                            result.add_paragraph("\n".join(lines))
                    elif block["type"] == 1 and block.get("image"):
                        from PIL import Image

                        encoded = BytesIO()
                        with Image.open(BytesIO(block["image"])) as image:
                            image.convert("RGB").save(encoded, format="JPEG", quality=90)
                        result.add_picture(BytesIO(encoded.getvalue()), width=Inches(min(6, max(0.5, (block["bbox"][2] - block["bbox"][0]) / 72))))
            result.save(output)
    elif action == "word-to-pdf":
        libreoffice = os.environ.get("OFFICE_BIN", "libreoffice")
        profile = (output.parent / "office-profile").as_uri()
        run([libreoffice, f"-env:UserInstallation={profile}", "--headless", "--convert-to", "pdf",
             "--outdir", str(output.parent), str(files[0])])
        generated = output.parent / (files[0].stem + ".pdf")
        if not generated.is_file():
            raise InputError("Не удалось открыть документ Word.")
        generated.replace(output)


def run(command):
    subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, check=True, timeout=100)


def media_job(action, source, output):
    if action in ("heic-to-jpg", "webp-to-png"):
        from PIL import Image, ImageOps

        if action == "heic-to-jpg":
            from pillow_heif import register_heif_opener

            register_heif_opener()
        with Image.open(source) as image:
            if image.format not in (("HEIF",) if action == "heic-to-jpg" else ("WEBP",)):
                raise InputError("Содержимое файла не соответствует выбранному формату.")
            image = ImageOps.exif_transpose(image)
            if action == "heic-to-jpg":
                image.convert("RGB").save(output, quality=92)
            else:
                image.save(output, format="PNG")
        return

    ffmpeg = os.environ.get("FFMPEG_BIN", "ffmpeg")
    demuxers = {"mp4-to-mp3": "mov", "wav-to-mp3": "wav", "flac-to-mp3": "flac", "mov-to-mp4": "mov"}
    command = [ffmpeg, "-nostdin", "-v", "error", "-protocol_whitelist", "file",
               "-threads", "2", "-f", demuxers[action], "-i", str(source), "-map_metadata", "-1"]
    if action == "mov-to-mp4":
        command += ["-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-threads", "2", "-preset", "fast",
                    "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-movflags", "+faststart"]
    else:
        command += ["-map", "0:a:0", "-vn", "-c:a", "libmp3lame", "-q:a", "2"]
    run(command + [str(output)])


def main():
    job = json.loads(sys.argv[1])
    output = Path(job["output"])
    files = list(map(Path, job["files"]))
    try:
        if job["area"] == "pdf":
            pdf_job(job["action"], files, output, job["options"])
        else:
            media_job(job["action"], files[0], output)
    except InputError as error:
        print(json.dumps({"error": str(error), "status": 422}, ensure_ascii=True))
        return 2
    except (ModuleNotFoundError, FileNotFoundError):
        print(json.dumps({"error": "Обработчик формата временно недоступен.", "status": 503}, ensure_ascii=True))
        return 3
    except subprocess.TimeoutExpired:
        print(json.dumps({"error": "Обработка заняла слишком много времени. Попробуйте меньший файл.", "status": 422}, ensure_ascii=True))
        return 4
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError):
        print(json.dumps({"error": "Не удалось прочитать или преобразовать файл. Проверьте его формат.", "status": 422}, ensure_ascii=True))
        return 5
    return 0


if __name__ == "__main__":
    sys.exit(main())

