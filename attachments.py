from pathlib import Path
import shutil, subprocess, zipfile, xml.etree.ElementTree as ET
import imageio_ffmpeg

IMAGES={'.jpg','.jpeg','.png','.webp'}
VIDEOS={'.mp4','.mov','.webm','.m4v'}
TEXT={'.txt','.md','.csv','.json','.py','.js','.html','.css'}
DOCS={'.pdf','.docx'}

def extract_text(path):
    ext=path.suffix.lower()
    if ext in TEXT:
        return path.read_text(encoding='utf-8-sig',errors='replace')[:12000]
    if ext=='.pdf':
        from pypdf import PdfReader
        reader=PdfReader(str(path))
        return '\n'.join(page.extract_text() or '' for page in reader.pages[:10])[:12000]
    if ext=='.docx':
        with zipfile.ZipFile(path) as z:
            root=ET.fromstring(z.read('word/document.xml'))
        return ' '.join(node.text or '' for node in root.iter() if node.tag.endswith('}t'))[:12000]
    raise ValueError('Unsupported document.')

def image_profile(path):
    ff=shutil.which('ffmpeg') or imageio_ffmpeg.get_ffmpeg_exe()
    result=subprocess.run([ff,'-v','error','-threads','1','-i',str(path),'-vf','scale=16:16',
        '-filter_threads','1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
        capture_output=True,timeout=30,check=True)
    data=result.stdout
    if len(data)!=768: raise ValueError('Could not read image.')
    rgb=[sum(data[c::3])/256 for c in range(3)]
    return {'accent':[round(165+v*90/255) for v in rgb],'brightness':round(sum(data)/len(data),2),
            'shotSeconds':4,'motion':0,'cuts':0,'duration':0,'pace':'calm'}

def montage_args(ff,sources,duration,crop_position,start_seconds):
    args=[ff,'-hide_banner','-loglevel','error','-y']
    filters=[]
    segment=duration/len(sources)
    for i,source in enumerate(sources):
        if source.suffix.lower() in IMAGES:
            args+=['-threads','1','-loop','1','-i',str(source)]
        else:
            args+=['-threads','1','-stream_loop','-1','-ss',str(start_seconds),'-i',str(source)]
        filters.append(f"[{i}:v]trim=duration={segment:.4f},setpts=PTS-STARTPTS,"
            f"crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)':x='(iw-ow)*{crop_position/100}':y='(ih-oh)/2',"
            f"scale=540:960,setsar=1,fps=20,format=yuv420p[v{i}]")
    filters.append(''.join(f'[v{i}]' for i in range(len(sources)))+
        f'concat=n={len(sources)}:v=1:a=0,ass=captions.ass[out]')
    return args, ';'.join(filters)

