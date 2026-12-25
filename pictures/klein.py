# Repairs a marked part of a finished drawing (a face, a head), looking at the drawing itself and, if asked, at a second drawing for who the person is.
import time, gc, os, copy, torch, traceback
from PIL import Image, ImageDraw
R='black-forest-labs/FLUX.2-klein-4B'; T0=time.time()
def say(*a): print(f'{time.time()-T0:6.0f}s',*a,flush=True)
def main(items,OUT,back):
    torch.set_num_threads(4); torch.set_grad_enabled(False); B=torch.bfloat16
    from diffusers import Flux2KleinPipeline as K, Flux2KleinInpaintPipeline as I
    p=K.from_pretrained(R,transformer=None,vae=None,torch_dtype=B); E={}
    for x in items:
        if x['prompt'] not in E: E[x['prompt']]=p.encode_prompt(prompt=x['prompt'],device='cpu')[0].to(B).clone()
    del p; gc.collect(); say('words ready',len(E))
    p=K.from_pretrained(R,text_encoder=None,tokenizer=None,torch_dtype=B); parts=dict(scheduler=p.scheduler,vae=p.vae,text_encoder=None,tokenizer=None,transformer=p.transformer,is_distilled=True); q=I(**parts); v=copy.deepcopy(p.vae).to(torch.float32); say('model ready')
    def one(z,how):                                               # numbers back to a picture, in one of three ways; the program's fast way mixes up the rows on this kind of processor
        if how=='short': y=p.vae.decode(z.to(B),return_dict=False)[0]
        else:
            n=torch.get_num_threads(); torch.set_num_threads(1 if how=='one' else n)
            try:
                with torch.backends.mkldnn.flags(enabled=False): y=v.decode(z.float(),return_dict=False)[0]
            finally: torch.set_num_threads(n)
        y=y.float(); r=p.vae.encode(y.clamp(-1,1).to(B)).latent_dist.mode().float(); return y,float(torch.corrcoef(torch.stack([r.flatten(),z.float().flatten()]))[0,1])
    def show(z):
        best=None
        for how in('plain','short','one'):
            t=time.time(); y,c=one(z,how); say('  picture made the',how,'way, right by',round(c,3),'in',round(time.time()-t),'s'); best=(c,y) if best is None or c>best[0] else best
            if c>.9: break
        return q.image_processor.postprocess(best[1],output_type='pil')[0]
    for x in items:
        for s in x.get('seeds',[1]):
            try:
                t=time.time(); w,h=x.get('w',832),x.get('h',832); g=torch.Generator().manual_seed(s); a=Image.open(x['src']).convert('RGB').resize((w,h),Image.LANCZOS); refs=[Image.open(r).convert('RGB') for r in x.get('refs',[])]; refs=[r.resize((x.get('rw',768),round(x.get('rw',768)*r.height/r.width/16)*16),Image.LANCZOS) for r in refs]; k=dict(prompt_embeds=E[x['prompt']],num_inference_steps=x.get('steps',4),guidance_scale=1.0,generator=g,output_type='latent')
                if x.get('box'):
                    m=Image.new('L',(w,h),0); d=ImageDraw.Draw(m); [d.rounded_rectangle((b[0]*w,b[1]*h,b[2]*w,b[3]*h),radius=.12*w,fill=255) for b in x['box']]; z=q(image=a,mask_image=m,image_reference=refs[0] if refs else None,strength=x.get('strength',1.0),**k).images
                else: z=p(image=([] if x.get('blank') else [a])+refs,height=h,width=w,**k).images
                f=f"{OUT}{x['name']}_{s}.jpg"; show(z).save(f,quality=96,subsampling=0); say(x['name'],s,'took',round(time.time()-t),'s'); back([f])
            except Exception: traceback.print_exc()
