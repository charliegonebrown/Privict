# One machine: draws or animates the items of its list, and hands each back as soon as it is ready.
import json, os, sys, subprocess, shutil, time, traceback
sys.path.insert(0,'pictures'); WHO=sys.argv[1]; JOB=json.load(open('pictures/jobs.json'))[WHO]; OUT=f'/tmp/out/{WHO}/'; os.makedirs(OUT,exist_ok=True)
def back(files):
    for i in range(16):
        subprocess.run('git fetch -q origin voice-tmp && git reset -q --hard origin/voice-tmp',shell=True); os.makedirs(f'pics/{WHO}',exist_ok=True); [shutil.copy(f,f'pics/{WHO}/') for f in files]
        r=subprocess.run('git config user.name "picture job"; git config user.email "pictures@users.noreply.github.com"; git add -f pics && git commit -qm "Pictures: %s" && git push -q origin HEAD:voice-tmp'%WHO,shell=True)
        if r.returncode==0: return
        time.sleep(3+i)
stills=[x for x in JOB if x['kind'] in('draw','part')]; moves=[x for x in JOB if x['kind']=='move']; bigs=[x for x in JOB if x['kind']=='big']
if stills:
    import anima, gc
    p=anima.load()
    for x in stills:
        for s in x.get('seeds',[1]):
            try: im=anima.redraw(p,x['prompt'],x['src'],x['crop'],x['box'],s,x.get('steps',12),x.get('strength',.8)) if x['kind']=='part' else anima.draw(p,x['prompt'],x.get('w',1344),x.get('h',768),x.get('steps',10),s,src=x.get('src'),crop=x.get('crop'),strength=x.get('strength',.45)); f=f"{OUT}{x['name']}_{s}.jpg"; im.save(f,quality=96,subsampling=0); back([f])
            except Exception: traceback.print_exc()
    del p; gc.collect()
if moves:
    import move; move.main(moves,OUT,back)

if bigs:
    import move, torch, numpy as np; from PIL import Image
    move.quick(); n=move.sharp(4); torch.set_grad_enabled(False)
    for x in bigs:
        try: y=n(np.asarray(Image.open(x['image']).convert('RGB'))[None]); f=f"{OUT}{x['name']}_big.jpg"; Image.fromarray(y[0]).resize((x.get('w',3360),round(x.get('w',3360)*y.shape[1]/y.shape[2])),Image.LANCZOS).save(f,quality=95,subsampling=0); back([f])
        except Exception: traceback.print_exc()

clips=[x for x in JOB if x['kind']=='sharp']
if clips:
    import move, torch, numpy as np; torch.set_num_threads(4); torch.set_grad_enabled(False); os.makedirs('/tmp/t',exist_ok=True); n=move.sharp(2)
    for x in clips:
        try: r=subprocess.run(['ffmpeg','-v','error','-i',x['clip'],'-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True); y=np.frombuffer(r.stdout,np.uint8).reshape(-1,x.get('h',544),x.get('w',960),3); f=f"{OUT}{x['name']}.mp4"; move.film(n(y),f); back([f])
        except Exception: traceback.print_exc()
