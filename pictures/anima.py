# Draws anime pictures on an ordinary processor. Loads the fast version of the model once, then draws a list.
import os, sys, io, time, json, subprocess, contextlib, torch
HF='https://huggingface.co/'; A=HF+'circlestone-labs/Anima/resolve/main/split_files/'; T0=time.time()
def say(*a): print(f'{time.time()-T0:6.0f}s',*a,flush=True)
def get(u,d='/tmp/m/'):
    os.makedirs(d,exist_ok=True); p=d+u.split('/')[-1]
    if not os.path.exists(p): subprocess.run(['curl','-sSfL','--retry','5','-o',p+'.part',u],check=True); os.replace(p+'.part',p)
    return p
def load(name='anima-turbo-v1.2b.safetensors'):
    torch.set_num_threads(4); torch.set_grad_enabled(False); sys.path.insert(0,'/tmp/c'); os.makedirs('/tmp/c',exist_ok=True)
    for n in('convert_anima_to_diffusers.py','convert_cosmos_to_diffusers.py'): subprocess.run(['curl','-sSfL','-o','/tmp/c/'+n,'https://raw.githubusercontent.com/huggingface/diffusers/main/scripts/'+n],check=True)
    with contextlib.redirect_stdout(io.StringIO()): import convert_anima_to_diffusers as K, convert_cosmos_to_diffusers as C
    from safetensors.torch import load_file
    from diffusers import ModularPipeline
    from diffusers.guiders import ClassifierFreeGuidance
    sd=load_file(get(A+'diffusion_models/'+name)); k=[x for x in sd if 'blocks.0.' in x][0]; pre=k[:k.index('blocks.0.')]; pre=pre[:-len('llm_adapter.')] if pre.endswith('llm_adapter.') else pre; say('keys start with',repr(pre),len(sd),list(sd)[:3])
    sd={('net.'+x[len(pre):] if x.startswith(pre) else x):v for x,v in sd.items()}; tsd,csd=K.split_anima_transformer_checkpoint(sd)
    with contextlib.redirect_stdout(io.StringIO()): tr=C.convert_transformer('Cosmos-2.0-Diffusion-2B-Text2Image',state_dict=tsd,weights_only=True).to(torch.bfloat16); tc=K.convert_text_conditioner(csd).to(torch.bfloat16)
    pipe=ModularPipeline.from_pretrained('circlestone-labs/Anima-Base-v1.0-Diffusers'); names=list(pipe.component_names); say('parts',names)
    pipe.load_components(names=[n for n in names if n not in('transformer','text_conditioner')],dtype=torch.bfloat16); pipe.update_components(transformer=tr,text_conditioner=tc,guider=ClassifierFreeGuidance(guidance_scale=1.0)); say('ready'); return pipe
def draw(pipe,prompt,w=1344,h=768,steps=10,seed=1,src=None,crop=None,strength=.45,**k):
    t=time.time()
    if src:      # closer: part of a finished drawing, drawn again at full size
        from PIL import Image; im=Image.open(src).convert('RGB'); im=im.crop(crop) if crop else im; k.update(image=im.resize((w,h),Image.LANCZOS),strength=strength)
    o=pipe(prompt=prompt,height=h,width=w,num_inference_steps=steps,generator=torch.Generator().manual_seed(seed),**k); im=o.images[0] if hasattr(o,'images') else o.get('images')[0]; say('drawn in',round(time.time()-t),'s'); return im.convert('RGB')

def redraw(pipe,prompt,src,crop,box,seed=1,steps=12,strength=.8,size=1024):   # draws only one small part again (a mouth, the eyes); everything around it stays as it was
    from PIL import Image; import numpy as np; t0=time.time(); im=Image.open(src).convert('RGB').crop(crop).resize((size,size),Image.LANCZOS); x=torch.from_numpy(np.asarray(im).copy()).permute(2,0,1)[None,:,None].float()/127.5-1; v=pipe.vae; z=v.encode(x.to(v.dtype)).latent_dist.mode().float(); c=v.config; z=(z-torch.tensor(c.latents_mean).view(1,-1,1,1,1))/torch.tensor(c.latents_std).view(1,-1,1,1,1)
    n=size//8; yy,xx=torch.meshgrid(torch.arange(n)+.5,torch.arange(n)+.5,indexing='ij'); m=torch.zeros(n,n)
    for x0,y0,x1,y1 in box: f=lambda q,a,b: (((q-a*n)/1.5+.5).clamp(0,1)*((b*n-q)/1.5+.5).clamp(0,1)); m=torch.maximum(m,f(xx,x0,x1)*f(yy,y0,y1))
    m=m.view(1,1,1,n,n); g=torch.Generator().manual_seed(seed+100); N=torch.randn(z.shape,generator=g); sch=pipe.scheduler; old=sch.step
    def step(out,t,lat,*a,**k): r=old(out,t,lat,*a,**k); q=float(sch.sigmas[sch.step_index]); y=r[0]; return (y*m.to(y)+((1-q)*z+q*N).to(y)*(1-m.to(y)),)
    sch.step=step
    try: o=pipe(prompt=prompt,image=im,strength=strength,height=size,width=size,num_inference_steps=steps,generator=torch.Generator().manual_seed(seed)); r=o.images[0] if hasattr(o,'images') else o.get('images')[0]
    finally: sch.step=old
    say('redrawn in',round(time.time()-t0),'s'); return r.convert('RGB')
