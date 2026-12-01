# Tour narration, 26 November 2026

The published English and French tour videos use existing HeyGen male voices. The English voice is Themba – Warm & Expressive, a South African English voice (`5b80f77e671848498b1bf2ab28bfacf8`). The French voice is Gaston – Warm & Expressive, a France French voice (`010423a487a246789a200c47a8dc27e3`). The existing voices were selected to work within the free plan. No custom voice or subscription upgrade was purchased.

Both scripts were synthesized once, at speed 0.85, with character and word timing enabled. The model was selected by HeyGen and was not reported in its response. The submitted wording follows the tour script, expanding the EN/FR language codes and naming the plus and question-mark symbols aloud.

The final audio plays at 1.0x. The existing guide frames and subtle zoom treatment are timed to the new speech. Captions use the returned character alignment, with phrase groups checked against the complete submitted text.

| Language | Video duration | Loudness | True peak |
|---|---|---|---|
| English | 177.08 seconds | −16.30 LUFS | −1.16 dBTP |
| French | 183.44 seconds | −16.05 LUFS | −1.37 dBTP |

The videos were subsequently rebuilt at 1920×1080, 25 fps, with larger stationary detail views and a higher-quality H.264 encode. Titles are rendered at the final resolution. The existing guide screenshots are 1300 pixels wide, so closer framing improves readability without restoring detail that is absent from those source images. The accepted AAC narration is copied bit for bit, preserving its voice, speed, and timing. The dashboard's existing visual identity is retained.

The H.264/AAC MP4 files include an optional subtitle track. The matching WebVTT files are used by the dashboard player. Full audio/video decode, caption coverage and ordering, chapter boundaries, stream duration, and representative encoded frames were checked. Listening review was not performed in the editing environment, so pronunciation and perceived naturalness still require listening review.

The local delivery folder `deliverables/tour-and-guide/revised-voiceovers/` contains standalone WAV files and the reproducible Python/FFmpeg project, including original narration, timing, scripts and visual inputs. It is not part of the public site.

The sharper videos and their saved frames, accepted audio, caption files and offline rebuild command are in the local delivery folder `deliverables/tour-and-guide/sharp-hd/`.

The original `tools/tour.ts` command generates Mac system voices. Running it replaces these approved recordings and captions. To retain this narration after rebuilding screenshots, use the saved editing project and its accepted audio rather than synthesizing the Mac voices.

## Blue edition, 30 November 2026

After the dashboard moved to the government blue (decision 183) and gained the government's logo (decision 182), both tours were rebuilt from new screenshots with the same project: the same scenes, timings and close-up views (one French close-up of Executive moved down to follow the taller French tiles), on a blue background. The accepted narration and captions are copied unchanged: the audio streams are bit-for-bit those of the accepted videos, and the durations are the same (177.08 seconds in English, 183.44 in French). The build script, frames and scene list are in the local delivery folder `deliverables/tour-and-guide/blue-hd/` (`project/build_blue.py`).

## Logo edition, 30 November 2026

Both tours were rebuilt with the government's logo (decision 185): the emblem, the State line and the programme's name in every frame's header, large on the opening and closing cards, and the tricolour strip along the foot. A 10-second closing card on installing the dashboard as an app follows the narration. It has no voice and no caption, because its words are on screen; the accepted narration and captions are copied unchanged, so the audio ends at 177.08 seconds (English) and 183.44 seconds (French) and the videos run 10 seconds longer. Speaking the install card needs a new HeyGen recording in the same voices. The build script is in the local delivery folder `deliverables/tour-and-guide/logo-hd/` (`project/build_logo.py`).

## Seven-stage edition, 30 November 2026

After the pathway went to seven stages (decision 184), the screenshots of both guides were taken again and the tours rebuilt with `build_logo.py` from them. The Pathway scene and its close-ups now show seven stages, the last being Implementation and institutionalisation. The narration already said "from problem identified to implementation", so it still holds and is copied unchanged.

## Green edition, 1 December 2026

The programme's colours went back to green and the programme's logo, Croissance Verte | RDC, replaced the government's (decision 186). Both tours were rebuilt from new screenshots with `build_green.py` (local delivery folder `deliverables/tour-and-guide/green-hd/`): green background, the logo on a white card in every frame's header and large on the opening and closing cards, no tricolour strip. The narration and captions are copied unchanged.
