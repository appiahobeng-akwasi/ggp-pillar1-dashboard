import hashlib,json,math,shutil,subprocess,textwrap
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageFilter

ROOT=Path('/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC/deliverables/tour-and-guide/revised-voiceovers')
SHOTS=Path('/private/tmp/ggp-tour-release/docs/manuals/walkthrough')
OUT=Path('/private/tmp/ggp-charter/sharp-hd')
OUT.mkdir(exist_ok=True)
W,H,FPS=1920,1080,25
FONT='/System/Library/Fonts/Supplemental/Arial.ttf'
BG='#28483c'
NAMES=[None,'05-shell','10-my-items','13-update-card-form','20-approvals','30-executive','32-pathway','35-risks','41-governance','26-notices',None]

def run(args,log):
    with open(log,'w') as f:subprocess.run([str(a) for a in args],check=True,stdout=f,stderr=f)

def frame(title,lang,shot=None,box=None):
    im=Image.new('RGB',(W,H),BG);d=ImageDraw.Draw(im)
    d.ellipse((64,42,78,56),fill='#e6eee9')
    label='Component 1 Policy Reform Dashboard' if lang=='en' else 'Tableau de bord des réformes de la Composante 1'
    d.text((92,35),label,font=ImageFont.truetype(FONT,22),fill='#d3e2d9')
    right='GGP Component 1' if lang=='en' else 'GGP Composante 1'
    f=ImageFont.truetype(FONT,22);bbox=d.textbbox((0,0),right,font=f)
    d.text((W-64-(bbox[2]-bbox[0]),35),right,font=f,fill='#d3e2d9')
    d.line((64,78,W-64,78),fill='#759485',width=1)
    f=ImageFont.truetype(FONT,44 if shot else 66)
    y=103 if shot else 410
    for line in textwrap.wrap(title,width=74 if shot else 48):
        d.text((64,y),line,font=f,fill='white');y+=56 if shot else 82
    if shot:
        image=Image.open(shot).convert('RGB')
        if box:image=image.crop(box)
        avail=(W-128,H-202)
        ratio=min(avail[0]/image.width,avail[1]/image.height)
        image=image.resize((round(image.width*ratio),round(image.height*ratio)),Image.Resampling.LANCZOS)
        image=image.filter(ImageFilter.UnsharpMask(radius=.65,percent=65,threshold=3))
        im.paste(image,((W-image.width)//2,180+(avail[1]-image.height)//2))
    else:
        d.text((68,y+30),'GETTING STARTED' if lang=='en' else 'PRISE EN MAIN',font=ImageFont.truetype(FONT,26),fill='#bfd4c7')
    return im

for lang in ('en','fr'):
    work=OUT/'project'/lang;work.mkdir(parents=True,exist_ok=True)
    previous=ROOT/'project'/lang
    timeline=json.loads((previous/'timeline.json').read_text())
    alignment=json.loads((previous/'alignment.json').read_text())
    text=(previous/'script.txt').read_text();chars=alignment['original_characters']
    scenes=[]
    def anchor(c,phrase):
        a=text.find(phrase,c['char_start'],c['char_end']);assert a>=0,phrase
        return round(chars[a]['start_time']*FPS)
    for i,c in enumerate(timeline['chapters']):
        shot=SHOTS/('shots' if lang=='en' else 'shots-fr')/f'{NAMES[i]}.jpg' if NAMES[i] else None
        start,end=c['start_frame'],c['end_frame']
        phases=[(start,None)]
        # Readable, stationary detail views change at the words that introduce them.
        if i==2:
            phases += [(anchor(c,'My items lists' if lang=='en' else 'Mes éléments liste'),(235,260,1300,840)),
                       (anchor(c,'Open an item' if lang=='en' else 'Ouvrez un élément'),(235,675,1300,1016))]
        elif i==3:
            phases += [(anchor(c,'On an item' if lang=='en' else 'Sur un élément'),(270,0,1190,480)),
                       (anchor(c,'Change the status' if lang=='en' else 'Modifiez le statut'),(270,430,1190,914))]
        elif i==4:
            phases += [(anchor(c,'Read what changed' if lang=='en' else 'Lisez ce qui a changé'),(215,240,1300,650))]
        elif i==5:
            phases += [(anchor(c,'Executive shows' if lang=='en' else 'La synthèse montre'),(235,290,1300,800)),
                       (anchor(c,'Every number' if lang=='en' else 'Chaque chiffre'),(235,650,1300,1016))]
        elif i==6:
            phases += [(anchor(c,'Each reform' if lang=='en' else 'Chaque réforme'),(235,260,1300,770)),
                       (anchor(c,'Pathway shows' if lang=='en' else 'Le parcours montre'),(235,650,1300,1178))]
        elif i==7:
            phases += [(anchor(c,'Risks lists' if lang=='en' else 'Risques liste'),(235,250,1300,914))]
        elif i==8:
            phases += [(anchor(c,'Decisions and actions records' if lang=='en' else 'Décisions et actions enregistre'),(235,250,1300,914))]
        for k,(at,box) in enumerate(phases):
            until=phases[k+1][0] if k+1<len(phases) else end
            assert start<=at<until<=end
            png=work/f'frame-{i:02}-{k}.png';frame(c['title'],lang,shot,box).save(png)
            part=work/f'scene-{i:02}-{k}.mp4';count=until-at
            run(['ffmpeg','-nostdin','-y','-v','error','-loop','1','-framerate',str(FPS),'-i',png,'-frames:v',str(count),'-an','-c:v','libx264','-preset','medium','-tune','stillimage','-crf','17','-pix_fmt','yuv420p',part],work/f'encode-{i:02}-{k}.log')
            scenes.append({'file':part.name,'image':png.name,'start_frame':at,'end_frame':until,'chapter':c['title'],'source':str(shot) if shot else None,'crop':box})
        print(f'{lang}: {i+1}/11 screens rebuilt',flush=True)
    (work/'scenes.json').write_text(json.dumps(scenes,ensure_ascii=False,indent=2))
    (work/'parts.txt').write_text('\n'.join("file '"+s['file']+"'" for s in scenes))
    run(['ffmpeg','-nostdin','-y','-v','error','-f','concat','-safe','0','-i',work/'parts.txt','-i',ROOT/f'tour-{lang}.mp4','-map','0:v:0','-map','1:a:0','-map','1:s:0','-c','copy','-movflags','+faststart',OUT/f'tour-{lang}.mp4'],work/'mux.log')
    for ext in ('vtt','srt'):shutil.copy2(ROOT/f'tour-{lang}.{ext}',OUT/f'tour-{lang}.{ext}')
    print(f'{lang}: 1080p export complete',flush=True)

shutil.copy2(__file__,OUT/'project'/'build_sharp.py')
