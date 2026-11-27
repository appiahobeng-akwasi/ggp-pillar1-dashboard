# Sharper English and French dashboard tours

These replacements use 1920×1080 frames at 25 fps and a higher-quality H.264 encode. The title text is newly rendered at the final resolution. Stationary close views show the relevant controls and figures at their spoken cues. The dashboard's existing visual identity is retained.

The accepted English and French narration is copied without re-encoding or changing speed. Audio bitstream hashes match the earlier accepted videos. Runtime and caption timing remain the same: 177.08 seconds in English and 183.44 seconds in French.

The source dashboard screenshots are the existing 1300-pixel-wide guide images. Detail is made easier to read through framing; the exports do not restore detail absent from those screenshots. New screenshots would be needed for a fully native high-resolution recapture.

Full audio/video decode and stream geometry passed. `verification.json` records the checks. The earlier audio listening review limitation still applies because the audio is unchanged.

Run `python3 project/rebuild.py` with Python 3, FFmpeg and ffprobe installed to rebuild these videos using the saved frames and audio. It consumes no generation credits and overwrites the generated videos in this directory.
