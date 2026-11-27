# Revised dashboard tour narration

English uses Themba, a stock South African male voice. French uses Gaston, a stock male voice from France. These are existing HeyGen voices. No subscription upgrade or custom voice purchase was made.

Both recordings were synthesized with speed 0.85. The edited audio plays at 1.0x. The guide wording is preserved, with language codes and plus/question-mark symbols expanded for pronunciation. Screen changes follow the returned speech alignment. The original dashboard frames and their subtle zoom treatment are reused.

## Deliverables

- `tour-en.mp4` and `tour-fr.mp4` contain the revised narration and an optional embedded subtitle track.
- `tour-en.vtt`, `tour-fr.vtt`, and the SRT files contain synchronized captions for external players.
- `voiceover-en.wav` and `voiceover-fr.wav` are the finished standalone narration tracks.
- `project/` retains the exact scripts, original generated audio, returned character and word timing, chapter mapping, original visual frames, voice provenance, and rendering code.

## Review

Character alignment exactly matches each submitted script. Caption coverage, timestamp order, chapter alignment, stream durations, and full audio/video decode are checked. Representative encoded frames are inspected. Loudness and true peak measurements are saved in `project/verification.json`.

Listening review was not performed in this environment. Pronunciation, perceived age, accent, and naturalness therefore need your listening review. The French stock voice has a France accent.

## Rebuilding

With Python 3 and FFmpeg/ffprobe installed, run `python3 project/render.py` from this directory. This rebuilds the videos from the saved assets without calling HeyGen or consuming generation credits. It overwrites the generated deliverables in this directory. The original generated audio and visual inputs are retained.

The earlier guide videos elsewhere in your project remain available. These replacement files have not been deployed to a live site.
