import os,subprocess,sys,json
from faster_whisper import WhisperModel
os.chdir(os.path.dirname(os.path.abspath(__file__)))
ids=[]
for line in open('ids.txt'):
    acct,*rest=line.split()
    for r in rest:
        c,v=r.rsplit(':',1); ids.append((acct,c,v))
text="";m=WhisperModel("small",device="cpu",compute_type="int8")
for acct,c,v in ids:
    if os.path.exists(f"tx/{c}.txt"): continue
    os.makedirs("tx",exist_ok=True); os.makedirs("frames/"+c,exist_ok=True)
    if not os.path.exists(c+".mp4"):
        subprocess.run([sys.executable,"-m","yt_dlp","-q","--no-warnings","-f","b","--write-info-json","-o",f"{c}.%(ext)s",f"https://www.instagram.com/reel/{c}/"])
    if not os.path.exists(c+".mp4"): print("FAIL",c,flush=True); continue
    subprocess.run(["ffmpeg","-v","error","-y","-i",c+".mp4","-vf","fps=1/3,scale=270:-1,tile=6x3","-frames:v","1",f"frames/{c}/sheet.jpg"])
    import numpy as np
    raw=subprocess.run(["ffmpeg","-v","error","-i",c+".mp4","-f","s16le","-ac","1","-ar","16000","-"],capture_output=True).stdout
    if not raw: text="(no audio)"; segs=[]
    else: segs,_=m.transcribe(np.frombuffer(raw,np.int16).astype(np.float32)/32768,vad_filter=True)
    text=text if not segs else " ".join(s.text.strip() for s in segs)
    cap=""
    try: cap=json.load(open(c+".info.json",encoding="utf-8")).get("description","") or ""
    except Exception: pass
    open(f"tx/{c}.txt","w",encoding="utf-8").write(f"{acct} {c} views={v}\nCAPTION: {cap}\nSPEECH: {text}\n")
    print("ok",c,flush=True)
