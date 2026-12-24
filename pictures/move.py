# Makes a still picture move, on an ordinary processor: three steps of a fast video model, first frame fixed.
import os, sys, time, gc, glob, json, subprocess, numpy as np, torch
from PIL import Image
T0=time.time(); R='FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers'
def say(*a): print(f'{time.time()-T0:6.0f}s',*a,flush=True)
def main(items,OUT,back):
    torch.set_num_threads(4); torch.set_grad_enabled(False)
    from huggingface_hub import snapshot_download
    d=snapshot_download(R,ignore_patterns=['*.mp4','*.png','*.gif','*.jpg']); say('fetched',os.listdir(d)); print(json.load(open(d+'/model_index.json'))); print(open(d+'/scheduler/scheduler_config.json').read()[:900] if os.path.exists(d+'/scheduler/scheduler_config.json') else '')
    from transformers import AutoTokenizer, UMT5EncoderModel
    from diffusers import AutoencoderKLWan, WanTransformer3DModel
    tok=AutoTokenizer.from_pretrained(d+'/tokenizer'); te=UMT5EncoderModel.from_pretrained(d+'/text_encoder',torch_dtype=torch.bfloat16,low_cpu_mem_usage=True); say('words loaded'); E=[]
    for x in items:
        q=tok([x['prompt']],padding='max_length',max_length=512,truncation=True,return_tensors='pt'); n=int(q.attention_mask.sum()); h=te(q.input_ids,attention_mask=q.attention_mask).last_hidden_state; h=h.clone(); h[:,n:]=0; E.append(h.to(torch.bfloat16)); say('words',n)
    del te; gc.collect()
    vae=AutoencoderKLWan.from_pretrained(d+'/vae',torch_dtype=torch.bfloat16); tr=WanTransformer3DModel.from_pretrained(d+'/transformer',torch_dtype=torch.bfloat16,low_cpu_mem_usage=True); say('model loaded',{k:tr.config[k] for k in('num_layers','in_channels','patch_size') if k in tr.config},'z',vae.config.z_dim); print(os.popen('free -g | sed -n 2p').read())
    z=vae.config.z_dim; mean=torch.tensor(vae.config.latents_mean).view(1,z,1,1,1); std=torch.tensor(vae.config.latents_std).view(1,z,1,1,1); sf=getattr(vae.config,'scale_factor_spatial',16) or 16; tf=getattr(vae.config,'scale_factor_temporal',4) or 4
    for x,e in zip(items,E):
        try:
            W,H,F=x.get('w',960),x.get('h',544),x.get('frames',49); src=x['image'] if os.path.exists(x['image']) else OUT+x['image']; im=Image.open(src).convert('RGB'); s=max(W/im.width,H/im.height); im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS); a,b=(im.width-W)//2,(im.height-H)//2; im=im.crop((a,b,a+W,b+H)); px=torch.from_numpy(np.asarray(im).copy()).permute(2,0,1)[None,:,None].float()/127.5-1
            c=vae.encode(px.to(torch.bfloat16)).latent_dist.mode().float(); c=(c-mean)/std; say('first frame in',tuple(c.shape))
            for sd in x.get('seeds',[1]):
                t=time.time(); g=torch.Generator().manual_seed(sd); L=torch.randn(1,z,(F-1)//tf+1,c.shape[3],c.shape[4],generator=g); m=torch.ones(1,1,L.shape[2],L.shape[3],L.shape[4]); m[:,:,0]=0; lat=(1-m)*c+m*L; sig=x.get('sigmas',[1.0,.757,.522]); sig=sig+[0.0]
                for i in range(len(sig)-1):
                    ts=(m[0][0][:,::2,::2]*sig[i]*1000).flatten()[None]; v=tr(hidden_states=lat.to(torch.bfloat16),timestep=ts,encoder_hidden_states=e,return_dict=False)[0].float(); x0=lat-sig[i]*v; n=torch.randn(L.shape,generator=g); lat=(1-sig[i+1])*x0+sig[i+1]*n if sig[i+1]>0 else x0; lat=(1-m)*c+m*lat; say('step',i+1,round(time.time()-t),'s')
                t=time.time(); y=vae.decode((lat*std+mean).to(torch.bfloat16),return_dict=False)[0].float(); y=((y[0].clamp(-1,1)+1)*127.5).round().byte().permute(1,2,3,0).numpy(); say('frames out',y.shape,round(time.time()-t),'s')
                f=f"{OUT}{x['name']}_{sd}.mp4"; p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{y.shape[2]}x{y.shape[1]}','-r','24','-i','-','-c:v','libx264','-crf','9','-preset','medium','-pix_fmt','yuv444p',f],stdin=subprocess.PIPE); p.stdin.write(y.tobytes()); p.stdin.close(); p.wait(); back([f])
        except Exception:
            import traceback; traceback.print_exc()
