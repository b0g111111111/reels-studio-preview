# Reels Studio public preview

A small public preview designed for a free Render web service. It renders up to 20 seconds at 540 × 960 using Edge TTS and FFmpeg. Visitors can use the included original 3D obby demo or upload their own clip up to 32 MB. Scripts are limited to 220 characters. Captions use Edge TTS word timings.

The local studio remains unchanged. This preview omits local Qwen drafting, Whisper and HyperFrames rendering to fit the free instance. Speech text is sent to the Edge TTS service. Rendered files are temporary and can disappear on restart. Download a finished reel promptly.

## Deploy

Create a repository containing only the files in this folder. In Render, create a Web Service from that repository, select Docker and the Free instance. Review the deployment settings and any usage limits before deploying. Render provides a public onrender.com address after a successful build.

Do not upload the parent Reels-Studio directory. It contains local media, environments and other project files.

## Run with Docker

Build the image from this folder and run it with port 10000 mapped to 10000. The server reads the PORT environment variable when provided.
