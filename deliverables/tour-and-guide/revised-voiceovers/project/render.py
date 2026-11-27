import json, math, re, shutil, subprocess, textwrap
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = Path('/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC')
ARCHIVED = (HERE / 'en' / 'alignment.json').exists()
OUT = HERE.parent if ARCHIVED else HERE / 'revised-voiceovers'
FPS = 25
OUT.mkdir(exist_ok=True)

def run(args, log):
    with open(log, 'w') as f:
        subprocess.run([str(a) for a in args], check=True, stdout=f, stderr=f)

def stamp(t, sep='.'):
    ms = round(t * 1000)
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f'{h:02}:{m:02}:{s:02}{sep}{ms:03}'

scripts = json.loads((HERE / 'scripts.json').read_text())
voices = {'en': ('Themba - Warm & Expressive', '5b80f77e671848498b1bf2ab28bfacf8', 'en-ZA'),
          'fr': ('Gaston - Warm & Expressive', '010423a487a246789a200c47a8dc27e3', 'fr-FR')}

for lang in ('en', 'fr'):
    print(f'{lang}: preparing alignment', flush=True)
    work = OUT / 'project' / lang
    work.mkdir(parents=True, exist_ok=True)
    data = json.loads((work / 'alignment.json' if ARCHIVED else HERE / f'response-{lang}.json').read_text())
    text = scripts[lang]['text']
    chars = data['original_characters']
    assert ''.join(c['text'] for c in chars) == text
    assert all(0 <= c['start_time'] <= c['end_time'] <= data['duration'] + .01 for c in chars)
    assert all(a['start_time'] <= b['start_time'] for a,b in zip(chars, chars[1:]))
    source = work / 'original-narration.wav' if ARCHIVED else HERE / f'narration-{lang}.wav'
    if not ARCHIVED:
        shutil.copy2(source, work / 'original-narration.wav')
    (work / 'script.txt').write_text(text)
    (work / 'alignment.json').write_text(json.dumps({k:v for k,v in data.items() if k != 'audio_url'}, ensure_ascii=False, indent=2))
    if not ARCHIVED:
        shutil.copy2(HERE / f'original-{lang}.vtt', work / 'original-captions.vtt')
    length = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(source)], text=True))
    assert abs(length - data['duration']) < .01

    chapters = scripts[lang]['chapters']
    offset = 0
    for c in chapters:
        assert text[offset:offset+len(c['text'])] == c['text']
        c['char_start'] = offset
        c['char_end'] = offset + len(c['text'])
        c['spoken_start'] = chars[offset]['start_time']
        last = c['char_end'] - 1
        while not text[last].isalnum(): last -= 1
        c['spoken_end'] = chars[last]['end_time']
        offset += len(c['text']) + 2
    boundaries = [0]
    for prev, c in zip(chapters, chapters[1:]):
        boundaries.append(round(((prev['spoken_end']+c['spoken_start'])/2)*FPS))
    boundaries.append(math.ceil(length*FPS))
    for i,c in enumerate(chapters):
        c['start_frame'],c['end_frame'] = boundaries[i:i+2]
        c['sequence_start'],c['sequence_end'] = boundaries[i]/FPS,boundaries[i+1]/FPS
        c['asset'] = f'frame-{i:02}.png'
        if not ARCHIVED:
            shutil.copy2(REPO/'node_modules'/'.cache'/f'tour-{lang}'/f'{i}.png',work/c['asset'])
    (work / 'timeline.json').write_text(json.dumps({'fps':FPS,'units':'seconds and integer frames','audio_speed':1,'chapters':chapters},ensure_ascii=False,indent=2))

    cues=[]
    for c in chapters:
        words = list(re.finditer(r'\S+', text[c['char_start']:c['char_end']]))
        group=[]
        def emit():
            if not group: return
            a=c['char_start']+group[0].start(); b=c['char_start']+group[-1].end()
            end=b-1
            while end>a and not text[end].isalnum():end-=1
            cues.append({'start':chars[a]['start_time'],'end':chars[end]['end_time'],'text':text[a:b]})
            group.clear()
        for w in words:
            candidate=' '.join([g.group() for g in group]+[w.group()])
            if group and (len(candidate)>82 or chars[c['char_start']+w.end()-1]['end_time']-chars[c['char_start']+group[0].start()]['start_time']>5.5):
                emit()
            group.append(w)
            span=chars[c['char_start']+w.end()-1]['end_time']-chars[c['char_start']+group[0].start()]['start_time']
            if w.end()==len(c['title'])+1 or (re.search(r'[.!?]$',w.group()) and span>=1) or (re.search(r'[,;:]$',w.group()) and span>=2.3):
                emit()
        emit()
    phrase_file=HERE/'caption_phrases.json'
    if phrase_file.exists():
        phrases=json.loads(phrase_file.read_text())[lang]
        cues=[]
        cursor=0
        for phrase in phrases:
            a=text.find(phrase,cursor)
            assert a>=0 and not text[cursor:a].strip()
            b=a+len(phrase)-1
            while b>a and not text[b].isalnum():b-=1
            cues.append({'start':chars[a]['start_time'],'end':chars[b]['end_time'],'text':phrase})
            cursor=a+len(phrase)
        assert not text[cursor:].strip()
    for i,cue in enumerate(cues):
        next_start = cues[i+1]['start'] if i+1<len(cues) else length
        cue['end']=min(max(cue['end']+.18,cue['start']+.8),next_start,length)
        assert cue['start']<cue['end']
        assert i==0 or cues[i-1]['end']<=cue['start']+.001
    assert re.sub(r'\s+',' ',' '.join(c['text'] for c in cues)) == re.sub(r'\s+',' ',text)
    for ext,sep in [('vtt','.'),('srt',',')]:
        lines=['WEBVTT',''] if ext=='vtt' else []
        for i,c in enumerate(cues):
            if ext=='srt': lines.append(str(i+1))
            lines.extend([f"{stamp(c['start'],sep)} --> {stamp(c['end'],sep)}",textwrap.fill(c['text'],width=42,break_long_words=False,break_on_hyphens=False),''])
        (OUT/f'tour-{lang}.{ext}').write_text('\n'.join(lines))
    (work/'caption-cues.json').write_text(json.dumps(cues,ensure_ascii=False,indent=2))

    loud=json.loads((work/'loudness.json' if ARCHIVED else HERE/f'loudness-{lang}.json').read_text())
    (work/'loudness.json').write_text(json.dumps(loud,indent=2))
    audio_filter=(f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={loud['input_i']}:measured_TP={loud['input_tp']}:"
                  f"measured_LRA={loud['input_lra']}:measured_thresh={loud['input_thresh']}:offset={loud['target_offset']}:linear=true")
    run(['ffmpeg','-nostdin','-y','-v','error','-i',source,'-af',audio_filter,'-ar','44100','-c:a','pcm_s16le',OUT/f'voiceover-{lang}.wav'],work/'audio.log')
    parts=[]
    for i,c in enumerate(chapters):
        frames=c['end_frame']-c['start_frame']
        part=work/f'scene-{i:02}.mp4'
        run(['ffmpeg','-nostdin','-y','-v','error','-i',work/c['asset'],'-vf',
             f"scale=2560:1440,zoompan=z='min(1+on/{frames}*0.05,1.05)':x='iw/2-(iw/zoom/2)':y=0:d={frames}:s=1280x720:fps=25",
             '-frames:v',str(frames),'-an','-c:v','libx264','-preset','fast','-crf','23','-pix_fmt','yuv420p',part],work/f'scene-{i:02}.log')
        parts.append(part)
        print(f'{lang}: screen {i+1}/{len(chapters)}',flush=True)
    (work/'parts.txt').write_text('\n'.join("file '"+p.name+"'" for p in parts))
    run(['ffmpeg','-nostdin','-y','-v','error','-f','concat','-safe','0','-i',work/'parts.txt','-i',OUT/f'voiceover-{lang}.wav','-i',OUT/f'tour-{lang}.srt',
         '-map','0:v:0','-map','1:a:0','-map','2:s:0','-c:v','copy','-c:a','aac','-b:a','128k','-c:s','mov_text','-metadata:s:a:0',f'language={"eng" if lang=="en" else "fra"}',
         '-metadata:s:s:0',f'language={"eng" if lang=="en" else "fra"}','-movflags','+faststart',OUT/f'tour-{lang}.mp4'],work/'mux.log')
    name,voice_id,locale=voices[lang]
    meta={'voice_name':name,'voice_id':voice_id,'locale':locale,'speed_requested':.85,'model_requested':None,'model_returned':None,'duration':length,
          'source':'HeyGen speech synthesis, stock voice','source_visuals':'Existing dashboard tour PNG frames, unchanged design','listening_review':'not_performed',
          'timing_review':'Returned character alignment matches submitted text. Picture changes follow chapter speech boundaries. Audio plays at 1.0x.',
          'pronunciation_adaptations':'EN/FR language codes expanded and plus/question-mark symbols named aloud. Meaning and instructions preserved.'}
    (work/'provenance.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
    print(f'{lang}: complete, {length:.3f} seconds',flush=True)

if not ARCHIVED:
    shutil.copy2(__file__,OUT/'project'/'render.py')
    shutil.copy2(HERE/'scripts.json',OUT/'project'/'scripts.json')
    if (HERE/'caption_phrases.json').exists():
        shutil.copy2(HERE/'caption_phrases.json',OUT/'project'/'caption_phrases.json')
