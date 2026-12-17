@echo off
cd /d "%~dp0"
set PYTHON_BIN=%~dp0.local\venv\Scripts\python.exe
set FFMPEG_BIN=%~dp0.local\ffmpeg.exe
node service\server.mjs
