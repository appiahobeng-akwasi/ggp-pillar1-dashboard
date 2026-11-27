"""Rebuild the 1080p tours from saved frames and accepted audio. No online services."""
import json,subprocess
from pathlib import Path

HERE=Path(__file__).resolve().parent
OUT=HERE.parent
def run(args):subprocess.run([str(a) for a in args],check=True)
for lang in ('en','fr'):
    work=HERE/lang
    scenes=json.loads((work/'scenes.json').read_text())
    for scene in scenes:
        run(['ffmpeg','-nostdin','-y','-v','error','-loop','1','-framerate','25','-i',work/scene['image'],
             '-frames:v',str(scene['end_frame']-scene['start_frame']),'-an','-c:v','libx264',
             '-preset','medium','-tune','stillimage','-crf','17','-pix_fmt','yuv420p',work/scene['file']])
    (work/'parts.txt').write_text('\n'.join("file '"+s['file']+"'" for s in scenes))
    run(['ffmpeg','-nostdin','-y','-v','error','-f','concat','-safe','0','-i',work/'parts.txt',
         '-i',work/'narration.m4a','-i',OUT/f'tour-{lang}.srt','-map','0:v:0','-map','1:a:0',
         '-map','2:s:0','-c','copy','-c:s','mov_text','-metadata:s:s:0',f'language={"eng" if lang=="en" else "fra"}',
         '-movflags','+faststart',OUT/f'tour-{lang}.mp4'])
