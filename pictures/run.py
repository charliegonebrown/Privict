# Draws the pictures listed in jobs.json for one machine, and hands each one back as soon as it is done.
import json, os, subprocess, sys, time, glob, shutil, urllib.request, re
WHO=sys.argv[1]; JOB=json.load(open('pictures/jobs.json'))[WHO]; M='/tmp/m/'; os.makedirs(M,exist_ok=True); OUT=f'/tmp/out/{WHO}/'; os.makedirs(OUT,exist_ok=True); HF='https://huggingface.co/'
def get(url,name=None):
    p=M+(name or url.split('/')[-1])
    if not os.path.exists(p):
        t=time.time(); subprocess.run(['curl','-sSfL','--retry','5','--retry-delay','4','-o',p+'.part',url],check=True); os.replace(p+'.part',p); print('fetched',os.path.basename(p),round(os.path.getsize(p)/1e9,2),'GB in',round(time.time()-t),'s',flush=True)
    return p
def pick(repo,pat):
    t=json.load(urllib.request.urlopen(HF+'api/models/'+repo+'/tree/main?recursive=true')); names=[x['path'] for x in t if x['type']=='file']; k=[n for n in names if re.search(pat,n,re.I)]; print(repo,names,flush=True); return HF+repo+'/resolve/main/'+k[0]
def tool(kind):
    if kind=='anima':
        a=HF+'circlestone-labs/Anima/resolve/main/split_files/'; return ['--diffusion-model',get(a+'diffusion_models/'+JOB.get('model','anima-turbo-v1.2.safetensors')),'--llm',get(a+'text_encoders/qwen_3_06b_base.safetensors'),'--vae',get(a+'vae/qwen_image_vae.safetensors')]
    if kind=='klein': return ['--diffusion-model',get(HF+'leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q8_0.gguf'),'--llm',get(HF+'unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q8_0.gguf'),'--vae',get(HF+'Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors')]
    if kind=='fastwan': return ['--diffusion-model',get(pick('Green-Sky/FastWan2.2-TI2V-5B-FullAttn-GGUF',r'q8_0.*gguf|q8.*gguf'),'fastwan.gguf'),'--t5xxl',get(HF+'city96/umt5-xxl-encoder-gguf/resolve/main/umt5-xxl-encoder-Q8_0.gguf'),'--vae',get(HF+'Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/vae/wan2.2_vae.safetensors')]
def run(a,name,limit=None):
    import threading
    t=time.time(); print('\n###',name,flush=True); p=subprocess.Popen(['bin/sd-cli']+a,stdout=subprocess.PIPE,stderr=subprocess.STDOUT); last=[0]; buf=b''
    if limit: threading.Timer(limit,p.kill).start()
    while True:
        c=p.stdout.read1(4096)
        if not c: break
        buf+=c; parts=re.split(rb'[\r\n]',buf); buf=parts.pop()
        for l in parts:
            l=l.decode('utf8','replace').strip()
            if not l: continue
            bar='|' in l and '/' in l
            if bar and time.time()-last[0]<12: continue
            if bar: last[0]=time.time()
            print(f'{time.time()-t:6.0f}s',l[:230],flush=True)
    p.wait(); print(name,'took',round(time.time()-t),'s','exit',p.returncode,flush=True); return p.returncode==0
def back(files):
    for i in range(14):
        subprocess.run('git fetch -q origin voice-tmp && git reset -q --hard origin/voice-tmp',shell=True); os.makedirs(f'pics/{WHO}',exist_ok=True); [shutil.copy(f,f'pics/{WHO}/') for f in files]
        r=subprocess.run('git config user.name "picture job"; git config user.email "pictures@users.noreply.github.com"; git add -f pics && git commit -qm "Pictures: %s" && git push -q origin HEAD:voice-tmp'%WHO,shell=True)
        if r.returncode==0: return
        time.sleep(3+i)
def main():
    from PIL import Image
    for it in JOB['items']:
        k=it['tool']; n=it['name']; done=[]; seeds=it.get('seeds',[it.get('seed',1)])
        for sd in seeds:
            nm=n if len(seeds)==1 else f'{n}_{sd}'; png=OUT+nm+'.png'; base=tool(k)
            if k in('anima','klein'):
                a=base+['-p',it['prompt'],'-W',str(it.get('w',1344)),'-H',str(it.get('h',768)),'--steps',str(it.get('steps',10 if k=='anima' else 4)),'--cfg-scale',str(it.get('cfg',1.0)),'--sampling-method',it.get('method','euler'),'-s',str(sd),'-o',png,'-t','4']+(['-n',it['negative']] if it.get('negative') else [])
                for q in it.get('refs',[]): a+=['-r',q if os.path.exists(q) else OUT+q]
                if it.get('init'): a+=['-i',it['init'] if os.path.exists(it['init']) else OUT+it['init'],'--strength',str(it.get('strength',.6))]
                if it.get('type'): a+=['--type',it['type']]
                if run(a+it.get('more',[]),nm,it.get('limit')) and os.path.exists(png): j=OUT+nm+'.jpg'; Image.open(png).convert('RGB').save(j,quality=96,subsampling=0); done.append(j)
            else:
                src=it['image'] if os.path.exists(it['image']) else OUT+it['image']; d=OUT+nm+'_f/'; os.makedirs(d,exist_ok=True); W,H=it.get('w',960),it.get('h',544); im=Image.open(src).convert('RGB'); s=max(W/im.width,H/im.height); im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS); x,y=(im.width-W)//2,(im.height-H)//2; im.crop((x,y,x+W,y+H)).save(OUT+nm+'_in.png')
                a=['-M','vid_gen']+base+['-i',OUT+nm+'_in.png','-p',it['prompt'],'--sampling-method','lcm','--steps','3','--cfg-scale','1','--sigmas','1,0.757,0.522,0','-W',str(W),'-H',str(H),'--video-frames',str(it.get('frames',49)),'--fps','24','-s',str(sd),'-o',d+'f_%03d.png','-t','4']+it.get('more',[])
                if run(a,nm):
                    v=OUT+nm+'.mp4'; print(len(glob.glob(d+'*.png')),'frames'); subprocess.run(['ffmpeg','-y','-v','error','-framerate','24','-i',d+'f_%03d.png','-c:v','libx264','-crf','10','-preset','slow','-pix_fmt','yuv444p',v]); os.path.exists(v) and done.append(v)
        if done: back(done)
main()
