import sys,json,subprocess
import numpy as np
from faster_whisper import WhisperModel
m=WhisperModel("base.en",device="cpu",compute_type="int8",cpu_threads=4)
for f in sys.argv[1:]:
    segs,_=m.transcribe(np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ar','16000','-ac','1','-f','f32le','-'],capture_output=True,check=True).stdout,np.float32),word_timestamps=True,language="en",condition_on_previous_text=False)
    w=[{"w":x.word.strip(),"s":round(float(x.start),2),"e":round(float(x.end),2)} for s in segs for x in s.words]
    json.dump(w,open(f.replace('.wav','.words.json'),'w')); print(f.split('/')[-1]); print(' '.join(f"{x['w']}@{x['s']}" for x in w))
