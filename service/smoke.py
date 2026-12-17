"""Run against the local HTTP service and inspect the resulting files."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import shutil
import subprocess
import urllib.error
import urllib.request
from zipfile import ZipFile

from PIL import Image
import pymupdf


BASE = "http://127.0.0.1:4100"
FFMPEG = os.environ.get("FFMPEG_BIN") or shutil.which("ffmpeg")


def call(path, host, files=None, ranges=""):
    headers = {"Host": host}
    body = None
    if files:
        boundary = "2hours-smoke-test"
        headers["Content-Type"] = "multipart/form-data; boundary=" + boundary
        parts = [
            (f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="{file.name}"\r\n'
             "Content-Type: application/octet-stream\r\n\r\n").encode() + file.read_bytes() + b"\r\n"
            for file in files
        ]
        parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="ranges"\r\n\r\n'
                      f'{ranges}\r\n--{boundary}--\r\n').encode())
        body = b"".join(parts)
    request = urllib.request.Request(BASE + path, data=body, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def convert(action, files, area="pdf", ranges=""):
    result, body = call("/api/" + action, area + ".2hours.online", files, ranges)
    assert result == 200, (action, result, body)
    print(action, len(body), "bytes")
    return body


def media_fixtures(directory):
    if not FFMPEG:
        return
    def ffmpeg(*args):
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", *map(str, args)], check=True)

    for ext in ("wav", "flac"):
        ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:duration=1", directory / ("audio." + ext))
    for ext in ("mov", "mp4"):
        ffmpeg("-f", "lavfi", "-i", "color=c=blue:s=64x64:d=1", "-f", "lavfi",
               "-i", "sine=frequency=440:duration=1", "-c:v", "libx264", "-c:a", "aac",
               directory / ("video." + ext))
    for action, source, output in (
        ("mp4-to-mp3", "video.mp4", "mp3"), ("wav-to-mp3", "audio.wav", "mp3"),
        ("flac-to-mp3", "audio.flac", "mp3"), ("mov-to-mp4", "video.mov", "mp4")
    ):
        result = directory / (action + "." + output)
        result.write_bytes(convert(action, [directory / source], "convert"))
        ffmpeg("-i", result, "-f", "null", "-")


def main():
    for area, routes in {
        "convert": ("mp4-to-mp3","wav-to-mp3","heic-to-jpg","webp-to-png","mov-to-mp4","flac-to-mp3"),
        "pdf": ("compress-pdf","merge-pdf","split-pdf","pdf-to-word","word-to-pdf","jpg-to-pdf"),
    }.items():
        host = area + ".2hours.online"
        for route in routes:
            status, html = call("/" + route, host)
            assert status == 200 and b'lang="ru"' in html and f'https://{host}/{route}'.encode() in html
        assert call("/sitemap.xml", host)[1].count(b"<loc>") == 7
    assert call("/merge-pdf", "convert.2hours.online")[0] == 404

    with TemporaryDirectory() as temp:
        directory = Path(temp)
        jpg = directory / "photo.jpg"
        webp = directory / "transparency.webp"
        Image.effect_noise((1100, 900), 64).convert("RGB").save(jpg, quality=100)
        Image.new("RGBA", (30, 20), (100, 100, 200, 64)).save(webp)
        png = convert("webp-to-png", [webp], "convert")
        with Image.open(BytesIO(png)) as image:
            assert image.format == "PNG" and image.getpixel((0, 0))[3] < 255

        pdf = directory / "original.pdf"
        with pymupdf.open() as document:
            page = document.new_page()
            page.insert_text((76, 80), "Annual report")
            page.insert_image(pymupdf.Rect(76, 96, 260, 242), filename=jpg)
            document.new_page().insert_text((76, 80), "Second page")
            document.save(pdf)

        compressed = convert("compress-pdf", [pdf])
        assert len(compressed) < pdf.stat().st_size
        with pymupdf.open(stream=compressed, filetype="pdf") as document:
            assert len(document) == 2 and "Annual report" in document[0].get_text()
        with pymupdf.open(stream=convert("merge-pdf", [pdf, pdf]), filetype="pdf") as document:
            assert len(document) == 4
        with ZipFile(BytesIO(convert("split-pdf", [pdf], ranges="2, 1"))) as archive:
            assert len(archive.namelist()) == 2
            with pymupdf.open(stream=archive.read(archive.namelist()[0]), filetype="pdf") as document:
                assert "Second page" in document[0].get_text()
        with ZipFile(BytesIO(convert("pdf-to-word", [pdf]))) as archive:
            assert b"Annual report" in archive.read("word/document.xml")
        with pymupdf.open(stream=convert("jpg-to-pdf", [jpg, jpg]), filetype="pdf") as document:
            assert len(document) == 2
        status, problem = call("/api/split-pdf", "pdf.2hours.online", [pdf], ranges="3")
        assert status == 422 and json.loads(problem)["error"]
        assert call("/api/merge-pdf", "pdf.2hours.online", [pdf])[0] == 400
        media_fixtures(directory)
        if os.environ.get("TEST_DOCKER_ENGINES") == "1":
            from docx import Document
            from pillow_heif import register_heif_opener

            register_heif_opener()
            heic = directory / "photo.heic"
            Image.open(jpg).save(heic, format="HEIF")
            with Image.open(BytesIO(convert("heic-to-jpg", [heic], "convert"))) as image:
                assert image.format == "JPEG"
            docx = directory / "note.docx"
            document = Document()
            document.add_paragraph("Annual report from Word")
            document.save(docx)
            with pymupdf.open(stream=convert("word-to-pdf", [docx]), filetype="pdf") as document:
                assert "Annual report from Word" in document[0].get_text()


if __name__ == "__main__":
    main()

