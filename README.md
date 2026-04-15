<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Editing AI

A React + Python prototype for batch video-edit orchestration. The frontend manages projects and progress, while the backend handles clip ingestion, transcription, visual analysis, classification, edit planning, and subtitle generation.

## Project Layout

- `front-end/` and the root Vite app contain the React UI.
- `back-end/Batch/` stores per-project manifests, metadata, checklists, and final-output descriptors.
- `back-end/Code/` contains the Python pipeline for transcription, vision analysis, classification, editing, and subtitles.
- `back-end/Assets/` and `back-end/Batch/*/Clips/` are local-only media folders preserved in Git with `.gitkeep` files.

## Run Locally

**Prerequisites:** Node.js and Python 3.13+

1. Install frontend dependencies:
   `npm install`
2. Create a local env file from the template:
   `Copy-Item .env.example .env.local`
3. Fill in the values in `.env.local`:
   - `GEMINI_API_KEY`
   - `OPENAI_API_KEY`
4. Start the frontend:
   `npm run dev`
5. Start the backend API:
   `python back-end/server.py`

The backend scripts automatically read `.env.local`, so keys stay local and out of Git.

## GitHub-Safe Defaults

- `.env`, `.env.local`, and similar env files are ignored.
- Audio/video assets such as `.mp3`, `.mp4`, and `.mov` stay local and are not committed.
- Python cache files are ignored.
- `.gitkeep` placeholders preserve the batch and asset folder structure without uploading large media files.
