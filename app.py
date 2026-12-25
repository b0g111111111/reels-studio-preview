import asyncio, os, shutil, subprocess, tempfile, threading, time, uuid, io
from pathlib import Path
import edge_tts, imageio_ffmpeg
from flask import Flask, request, jsonify, render_template, send_file, send_from_directory

ROOT=Path(__file__).resolve().parent
app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=32*1024*1024
VOICES=['en-US-AndrewNeural','en-US-GuyNeural','en-US-BrianNeural','en-US-AriaNeural','en-US-JennyNeural']
jobs={}
busy=threading.Lock()
def timestamp(t):
    cs=max(0,round(t*100))
    return f'{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}'
async def speech(script,voice,path):
    words=[]
    with path.open('wb') as f:
        async for event in edge_tts.Communicate(script,voice,rate='+10%',boundary='WordBoundary').stream():
            if event['type']=='audio': f.write(event['data'])
            elif event['type']=='WordBoundary':
                a=event['offset']/10000000
                words.append((a,a+event['duration']/10000000,event['text']))
    return words
def write_captions(path,words,pace="steady",accent=(255,220,165)):
    header='''[Script Info]
ScriptType: v4.00+
PlayResX: 540
PlayResY: 960
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Reel,Liberation Sans,38,&H00FFFFFF,&H0000D7FF,&H00151515,&H80000000,-1,0,0,0,100,100,0,0,1,3,2,2,35,35,190,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
    rows=[]
    count={"fast":2,"steady":3,"calm":4}.get(pace,3)
    for i in range(0,len(words),count):
        group=words[i:i+count]
        clean=lambda t:t.replace('\\','').replace('{','').replace('}','').replace('\n',' ')
        first=clean(group[0][2])
        rest=' '.join(clean(w[2]) for w in group[1:])
        color=f'{accent[2]:02X}{accent[1]:02X}{accent[0]:02X}'
        fade,scale,settle={'fast':(25,90,75),'steady':(50,94,120),'calm':(90,98,180)}.get(pace,(50,94,120))
        tags=rf'{{\fad({fade},{fade})\fscx{scale}\fscy{scale}\t(0,{settle},\fscx100\fscy100)\c&H{color}&}}'
        text=first+(r'{\c&HFFFFFF&} '+rest if rest else '')
        rows.append(f'Dialogue: 0,{timestamp(group[0][0])},{timestamp(group[-1][1]+.06)},Reel,,0,0,0,,'+tags+text)
    path.write_text(header+'\n'.join(rows),encoding='utf-8-sig')
def run_job(key,folder,source,script,voice,crop_position,pace,accent,attachments=None):
    try:
        jobs[key]['status']='Generating narration'
        audio=folder/'voice.mp3'
        words=asyncio.run(speech(script,voice,audio))
        if not words: raise ValueError('No speech timing was returned.')
        duration=min(20,words[-1][1]+.5)
        write_captions(folder/'captions.ass',words,pace,accent)
        jobs[key]['status']='Rendering video'
        ff=shutil.which('ffmpeg') or imageio_ffmpeg.get_ffmpeg_exe()
        crop="crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)':x='(iw-ow)*CROPPOS':y='(ih-oh)/2',scale=540:960,setsar=1,fps=20,ass=captions.ass"
        crop=crop.replace("CROPPOS",str(crop_position/100))
        if attachments:
            from attachments import montage_args
            args,filters=montage_args(ff,attachments,duration,crop_position)
            args+=['-i',str(audio),'-filter_complex_threads','1','-filter_complex',filters,
                   '-map','[out]','-map',str(len(attachments))+':a']
        else:
            args=[ff,'-hide_banner','-loglevel','error','-y','-threads','1','-stream_loop','-1','-i',str(source),
                  '-i',str(audio),'-map','0:v','-map','1:a','-vf',crop,'-filter_threads','1','-t',str(duration),
                  '-c:v','libx264','-threads','1','-preset','ultrafast','-crf','25','-pix_fmt','yuv420p',
                  '-c:a','aac','-b:a','96k','-movflags','+faststart',str(folder/'reel.mp4')]
        if attachments:
            args+=['-t',str(duration),'-c:v','libx264','-threads','1','-preset','ultrafast',
                   '-crf','25','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k',
                   '-movflags','+faststart',str(folder/'reel.mp4')]
        subprocess.run(args,cwd=folder,check=True,capture_output=True,timeout=600)
        jobs[key].update(status='Ready',finished=time.time())
    except Exception:
        jobs[key].update(status='Failed',error='Rendering failed. Try a shorter script or another clip.',finished=time.time())
    finally:
        if source.parent==folder: source.unlink(missing_ok=True)
        busy.release()
def cleanup():
    for key,item in list(jobs.items()):
        if item.get('finished',0) and time.time()-item['finished']>3600:
            shutil.rmtree(item['folder'],ignore_errors=True)
            jobs.pop(key,None)
@app.get('/')
def home(): return render_template('index.html')
@app.post('/generate')
def generate():
    script=request.form.get('script','').strip()
    voice=request.form.get('voice',VOICES[0])
    if not script or len(script)>220 or voice not in VOICES:
        return jsonify(error='Enter a script of up to 220 characters and choose a voice.'),400
    try:
        crop_position=float(request.form.get('crop_position',50))
        if not 0<=crop_position<=100: raise ValueError()
    except ValueError: return jsonify(error='Invalid framing settings.'),400
    pace=request.form.get('pace','steady')
    if pace not in ('fast','steady','calm'): return jsonify(error='Invalid caption pace.'),400
    try:
        accent=tuple(int(v) for v in request.form.get('accent','255,220,165').split(','))
        if len(accent)!=3 or any(v<165 or v>255 for v in accent): raise ValueError()
    except ValueError: return jsonify(error='Invalid caption color.'),400
    from attachments import IMAGES, VIDEOS
    extra=request.files.getlist('attachments')
    if len(extra)>6 or any(Path(f.filename or '').suffix.lower() not in IMAGES|VIDEOS for f in extra):
        return jsonify(error='Choose up to 6 photos or videos.'),400
    upload=request.files.get('file')
    if upload and Path(upload.filename or '').suffix.lower() not in ('.mp4','.mov','.webm','.m4v'):
        return jsonify(error='Choose an MP4, MOV, WebM or M4V file.'),400
    if not busy.acquire(blocking=False): return jsonify(error='A reel is rendering. Try again when it finishes.'),409
    folder=Path(tempfile.mkdtemp(prefix='reels-preview-'))
    try:
        cleanup()
        key=uuid.uuid4().hex
        source=ROOT/'demo-obby.mp4'
        if upload:
            source=folder/('source'+Path(upload.filename).suffix.lower())
            upload.save(source)
        media=[]
        for i,f in enumerate(extra):
            path=folder/('attachment-'+str(i)+Path(f.filename).suffix.lower())
            f.save(path)
            media.append(path)
        jobs[key]={'status':'Starting','folder':folder}
        threading.Thread(target=run_job,args=(key,folder,source,script,voice,crop_position,pace,accent,media),daemon=True).start()
        return jsonify(id=key)
    except Exception:
        shutil.rmtree(folder,ignore_errors=True)
        busy.release()
        return jsonify(error='Could not start the render.'),500
@app.get('/job/<key>')
def job(key):
    item=jobs.get(key)
    if not item: return jsonify(error='This render is no longer available.'),404
    return jsonify({k:v for k,v in item.items() if k!='folder'})
@app.get('/video/<key>')
def video(key):
    item=jobs.get(key)
    if not item or item.get('status')!='Ready': return '',404
    return send_file(item['folder']/'reel.mp4',mimetype='video/mp4',conditional=True)

@app.get('/studio-ui.js')
def studio_ui():
    return send_from_directory(ROOT,'studio-ui.js',mimetype='text/javascript')

@app.get('/voice-preview/<voice>')
def voice_preview(voice):
    if voice not in VOICES: return '',400
    async def sample():
        data=bytearray()
        async for event in edge_tts.Communicate("One wrong jump and it's over. Can we reach the final platform?",voice,rate='+10%').stream():
            if event['type']=='audio': data.extend(event['data'])
        return bytes(data)
    try:
        return send_file(io.BytesIO(asyncio.run(sample())),mimetype='audio/mpeg')
    except Exception: return '',503

@app.post('/analyze-reference')
def analyze_reference():
    from reference_style import analyze
    upload=request.files.get('file')
    if not upload or Path(upload.filename or '').suffix.lower() not in ('.mp4','.mov','.webm','.m4v'):
        return jsonify(error='Choose an MP4, MOV, WebM or M4V file.'),400
    if not busy.acquire(blocking=False): return jsonify(error='Studio is busy. Try again shortly.'),409
    try:
        with tempfile.TemporaryDirectory(prefix='reference-') as folder:
            path=Path(folder)/('clip'+Path(upload.filename).suffix.lower())
            upload.save(path)
            return jsonify(analyze(path))
    except Exception:
        return jsonify(error='Could not analyze this clip. Try a shorter video.'),400
    finally: busy.release()

@app.get('/studio-db.js')
def studio_db():
    return send_from_directory(ROOT,'studio-db.js',mimetype='text/javascript')

@app.get('/neural-style.js')
def neural_style():
    return send_from_directory(ROOT,'neural-style.js',mimetype='text/javascript')

@app.get('/reel-history.js')
def reel_history():
    return send_from_directory(ROOT,'reel-history.js',mimetype='text/javascript')

@app.post('/inspect-attachment')
def inspect_attachment():
    from attachments import IMAGES, VIDEOS, TEXT, DOCS, extract_text, image_profile
    from reference_style import analyze
    upload=request.files.get('file')
    ext=Path(upload.filename or '').suffix.lower() if upload else ''
    if ext not in IMAGES|VIDEOS|TEXT|DOCS:
        return jsonify(error='Unsupported attachment type.'),400
    if not busy.acquire(blocking=False): return jsonify(error='Studio is busy. Try again shortly.'),409
    try:
        with tempfile.TemporaryDirectory(prefix='attachment-') as folder:
            path=Path(folder)/('file'+ext)
            upload.save(path)
            if ext in TEXT|DOCS: return jsonify(kind='document',text=extract_text(path))
            if request.form.get('learn')=='yes':
                profile=image_profile(path) if ext in IMAGES else analyze(path)
                return jsonify(kind='media',profile=profile)
            return jsonify(kind='media')
    except Exception:
        return jsonify(error='Could not read this attachment.'),400
    finally: busy.release()

@app.get('/attachment-ui.js')
def attachment_ui():
    return send_from_directory(ROOT,'attachment-ui.js',mimetype='text/javascript')

@app.get('/ai-status')
def ai_status():
    from ai_draft import provider, PROVIDERS
    name=provider()
    return jsonify(provider=name,label=PROVIDERS.get(name,'Template drafting'))

@app.post('/ai-draft')
def ai_draft():
    from ai_draft import draft, provider
    from attachments import IMAGES, VIDEOS
    if not provider(): return jsonify(error='No AI model is configured on this server.'),503
    topic=request.form.get('topic','').strip()[:120]
    context=request.form.get('context','')[:6000]
    instructions=request.form.get('instructions','')[:400]
    files=request.files.getlist('media')[:3]
    if not topic: return jsonify(error='Enter a topic first.'),400
    if any(Path(f.filename or '').suffix.lower() not in IMAGES|VIDEOS for f in files):
        return jsonify(error='Choose photos or videos for visual context.'),400
    if not busy.acquire(blocking=False): return jsonify(error='Studio is busy. Try again shortly.'),409
    try:
        with tempfile.TemporaryDirectory(prefix='draft-') as folder:
            paths=[]
            for i,f in enumerate(files):
                path=Path(folder)/(str(i)+Path(f.filename).suffix.lower())
                f.save(path)
                paths.append(path)
            return jsonify(script=draft(topic,context,paths,instructions))
    except Exception:
        return jsonify(error='The AI model could not complete this draft. Try again.'),502
    finally: busy.release()
