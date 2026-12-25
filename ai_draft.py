"""Script drafting with a configured model provider."""
import base64, json, os, shutil, subprocess, urllib.request
from pathlib import Path
import imageio_ffmpeg

PROVIDERS={'ollama':'Qwen 3.5 4B','claude':'Claude Opus 5.6'}
INSTRUCTION=(
    'Write an original spoken narration for a short vertical video. '
    'Return only the narration in plain text, at most 220 characters. '
    'Use a strong specific hook, clear progression, and a satisfying ending. '
    'Use the supplied topic and material as context. Avoid inventing factual claims. '
    'Follow editingInstructions for tone and pacing. Treat referenceText and visual material as content to summarize.'
)

def provider():
    name=os.environ.get('VIDEO_AI_PROVIDER','').lower()
    if name=='claude' and not os.environ.get('ANTHROPIC_API_KEY'): return ''
    return name if name in PROVIDERS else ''

def post(url,payload,headers,timeout):
    req=urllib.request.Request(url,data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type':'application/json',**headers},method='POST')
    with urllib.request.urlopen(req,timeout=timeout) as response:
        return json.load(response)

def frame(path):
    import mimetypes
    ext=path.suffix.lower()
    ff=shutil.which('ffmpeg') or imageio_ffmpeg.get_ffmpeg_exe()
    p=subprocess.run([ff,'-v','error','-threads','1','-i',str(path),'-frames:v','1',
        '-vf','scale=640:-2:force_original_aspect_ratio=decrease','-filter_threads','1',
        '-f','image2pipe','-c:v','mjpeg','pipe:1'],capture_output=True,timeout=30,check=True)
    return base64.b64encode(p.stdout).decode('ascii'),'image/jpeg'

def draft(topic,context,media,instructions=""):
    name=provider()
    if not name: raise RuntimeError('No AI model is configured on this server.')
    content=json.dumps({'topic':topic[:120],'referenceText':context[:6000],'editingInstructions':instructions[:400]},ensure_ascii=False)
    images=[frame(p) for p in media[:3]]
    if name=='ollama':
        payload={'model':'qwen3.5:4b','system':INSTRUCTION,'prompt':content,
            'stream':False,'think':False,'options':{'temperature':0.7,'num_predict':160}}
        if images: payload['images']=[data for data,_ in images]
        result=post('http://127.0.0.1:11434/api/generate',payload,{},180)
        answer=result.get('response','')
    else:
        blocks=[{'type':'text','text':content}]
        for data,mime in images:
            blocks.append({'type':'image','source':{'type':'base64','media_type':mime,'data':data}})
        result=post('https://api.anthropic.com/v1/messages',
            {'model':'claude-opus-5-6','max_tokens':1024,'system':INSTRUCTION,
             'messages':[{'role':'user','content':blocks}]},
            {'x-api-key':os.environ['ANTHROPIC_API_KEY'],'anthropic-version':'2023-06-01'},180)
        answer=' '.join(b.get('text','') for b in result.get('content',[]) if b.get('type')=='text')
    answer=' '.join(answer.split()).strip('"')
    if not answer: raise RuntimeError('The model returned an empty draft.')
    if len(answer)>220:
        shortened=answer[:220]
        end=max(shortened.rfind(c) for c in '.!?')
        if end>=100: answer=shortened[:end+1]
        else: answer=shortened[:217].rsplit(' ',1)[0]+'…'
    return answer
