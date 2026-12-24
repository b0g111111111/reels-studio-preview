import math, statistics, subprocess, shutil
from pathlib import Path
import imageio_ffmpeg

def analyze(path):
    ff=shutil.which('ffmpeg') or imageio_ffmpeg.get_ffmpeg_exe()
    result=subprocess.run([ff,'-v','error','-threads','1','-i',str(path),'-t','20',
        '-vf','fps=4,scale=16:16','-filter_threads','1','-an','-pix_fmt','rgb24',
        '-f','rawvideo','pipe:1'],capture_output=True,timeout=60,check=True)
    data=result.stdout
    size=16*16*3
    frames=[data[i:i+size] for i in range(0,len(data)-size+1,size)]
    if not frames: raise ValueError('No readable video frames.')
    differences=[sum(abs(a-b) for a,b in zip(x,y))/size for x,y in zip(frames,frames[1:])]
    cuts=[(i+1)/4 for i,d in enumerate(differences) if d>32]
    duration=len(frames)/4
    boundaries=[0]+cuts+[duration]
    shot_lengths=[b-a for a,b in zip(boundaries,boundaries[1:]) if b>a]
    shot=statistics.median(shot_lengths) if shot_lengths else duration
    motion=statistics.mean(differences) if differences else 0
    brightness=statistics.mean(sum(f)/size for f in frames)
    pace='fast' if shot<1.5 or motion>22 else 'steady' if shot<3 or motion>10 else 'calm'
    pixels=len(frames)*16*16
    mean_rgb=[sum(sum(f[c::3]) for f in frames)/pixels for c in range(3)]
    accent=[round(165+v*90/255) for v in mean_rgb]
    return {'accent':accent,'duration':round(duration,2),'shotSeconds':round(shot,2),
            'motion':round(motion,2),'brightness':round(brightness,2),
            'cuts':len(cuts),'pace':pace}

