# Makes a still picture move, on an ordinary processor: three steps of a fast video model, first frame fixed.
import os, sys, time, gc, glob, json, subprocess, numpy as np, torch
from PIL import Image
T0=time.time(); R='FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers'
def say(*a): print(f'{time.time()-T0:6.0f}s',*a,flush=True)
def fast3d(m):   # the same sums, done as flat pictures: this processor has quick code for those only
    import types, torch.nn.functional as F
    def fw(self,x,cache_x=None):
        p=list(self._padding)
        if cache_x is not None and p[4]>0: x=torch.cat([cache_x.to(x),x],2); p[4]-=cache_x.shape[2]
        if p[4]>0: x=torch.cat([x.new_zeros(x.shape[0],x.shape[1],p[4],x.shape[3],x.shape[4]),x],2)
        B,C,T,H,W=x.shape; k=self.weight.shape[2]; o=T-k+1; y=None
        for i in range(k):
            a=F.conv2d(x[:,:,i:i+o].transpose(1,2).reshape(B*o,C,H,W),self.weight[:,:,i],None,self.stride[1:],(p[2],p[0])); y=a if y is None else y.add_(a)
        y=y.view(B,o,*y.shape[1:]).transpose(1,2); return y if self.bias is None else y+self.bias.view(1,-1,1,1,1)
    n=0
    for q in m.modules():
        if type(q).__name__=='WanCausalConv3d' and q.stride[0]==1 and q.groups==1: q.forward=types.MethodType(fw,q); n+=1
    return n
def quick():
    U='https://raw.githubusercontent.com/madebyollin/taehv/main/'; os.makedirs('/tmp/t',exist_ok=True)
    for f in('taehv.py','taew2_2_super.pth'): subprocess.run(['curl','-sSfL','--retry','5','-o','/tmp/t/'+f,U+f],check=True)
    sys.path.insert(0,'/tmp/t'); from taehv import TAEHV; return TAEHV('/tmp/t/taew2_2_super.pth').eval()
def sharp(k=2):   # a small network made for cartoons: doubles the size and keeps the lines clean
    import torch.nn as nn, torch.nn.functional as F
    class Net(nn.Module):
        def __init__(s,f=64,n=16,up=4):
            super().__init__(); s.up=up; b=[nn.Conv2d(3,f,3,1,1),nn.PReLU(num_parameters=f)]
            for _ in range(n): b+=[nn.Conv2d(f,f,3,1,1),nn.PReLU(num_parameters=f)]
            s.body=nn.ModuleList(b+[nn.Conv2d(f,3*up*up,3,1,1)])
        def forward(s,x):
            o=x
            for q in s.body: o=q(o)
            return F.pixel_shuffle(o,s.up)+F.interpolate(x,scale_factor=s.up,mode='nearest')
    p='/tmp/t/e.pth'; subprocess.run(['curl','-sSfL','--retry','5','-o',p,'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-animevideov3.pth'],check=True); n=Net(); n.load_state_dict(torch.load(p,map_location='cpu',weights_only=True)['params']); n.eval()
    def go(y):
        o=np.empty((len(y),y.shape[1]*k,y.shape[2]*k,3),np.uint8)
        for i,f in enumerate(y): z=n(torch.from_numpy(f).permute(2,0,1)[None].float()/255); o[i]=((F.avg_pool2d(z,4//k) if k<4 else z)[0].clamp(0,1)*255).round().byte().permute(1,2,0).numpy()
        return o
    return go
def film(y,f):
    p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{y.shape[2]}x{y.shape[1]}','-r','24','-i','-','-c:v','libx264','-crf','11','-preset','medium','-pix_fmt','yuv444p',f],stdin=subprocess.PIPE); p.stdin.write(y.tobytes()); p.stdin.close(); p.wait()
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
    vae=AutoencoderKLWan.from_pretrained(d+'/vae',torch_dtype=torch.float32); say('flat',fast3d(vae)); tiny=quick(); big=sharp(); tr=WanTransformer3DModel.from_pretrained(d+'/transformer',torch_dtype=torch.bfloat16,low_cpu_mem_usage=True); say('model loaded',{k:tr.config[k] for k in('num_layers','in_channels','patch_size') if k in tr.config},'z',vae.config.z_dim); print(os.popen('free -g | sed -n 2p').read())
    z=vae.config.z_dim; mean=torch.tensor(vae.config.latents_mean).view(1,z,1,1,1); std=torch.tensor(vae.config.latents_std).view(1,z,1,1,1); sf=getattr(vae.config,'scale_factor_spatial',16) or 16; tf=getattr(vae.config,'scale_factor_temporal',4) or 4
    for x,e in zip(items,E):
        try:
            W,H,F=x.get('w',960),x.get('h',544),x.get('frames',49); src=x['image'] if os.path.exists(x['image']) else OUT+x['image']; im=Image.open(src).convert('RGB'); s=max(W/im.width,H/im.height); im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS); a,b=(im.width-W)//2,(im.height-H)//2; im=im.crop((a,b,a+W,b+H)); px=torch.from_numpy(np.asarray(im).copy()).permute(2,0,1)[None,:,None].float()/127.5-1
            t=time.time(); still=x.get('still'); q=vae.encode(px.repeat(1,1,13,1,1) if still else px).latent_dist.mode().float(); q=(q-mean)/std; c=q[:,:,:1]; say('first frame in',tuple(q.shape),round(time.time()-t),'s')
            if still: n=(F-1)//tf+1; base=torch.cat([q]+[q[:,:,-1:]]*max(0,n-q.shape[2]),2)[:,:,:n]      # the drawing itself, held still for the whole shot: movement starts from it, so its look stays
            for sd in x.get('seeds',[1]):
                t=time.time(); g=torch.Generator().manual_seed(sd); L=torch.randn(1,z,(F-1)//tf+1,c.shape[3],c.shape[4],generator=g); m=torch.ones(1,1,L.shape[2],L.shape[3],L.shape[4]); m[:,:,0]=0; sig=x.get('sigmas',[1.0,.757,.522])+[0.0]; lat=(1-m)*c+m*((1-sig[0])*base+sig[0]*L if still else L)
                for i in range(len(sig)-1):
                    ts=(m[0][0][:,::2,::2]*sig[i]*1000).flatten()[None]; v=tr(hidden_states=lat.to(torch.bfloat16),timestep=ts,encoder_hidden_states=e,return_dict=False)[0].float(); x0=lat-sig[i]*v; n=torch.randn(L.shape,generator=g); lat=(1-sig[i+1])*x0+sig[i+1]*n if sig[i+1]>0 else x0; lat=(1-m)*c+m*lat; say('step',i+1,round(time.time()-t),'s')
                t=time.time(); q=tiny.decode_video(lat.transpose(1,2),parallel=False,show_progress_bar=False)[0].clamp(0,1); q=(q*255).round().byte().permute(0,2,3,1).numpy(); say('quick frames out',q.shape,round(time.time()-t),'s'); f=f"{OUT}{x['name']}_{sd}_q.mp4"; film(q,f); back([f])
                if x.get('big',1): t=time.time(); q=big(q); say('sharpened',q.shape,round(time.time()-t),'s'); f=f"{OUT}{x['name']}_{sd}.mp4"; film(q,f); back([f])
                if x.get('full',0):
                    t=time.time(); y=vae.decode(lat*std+mean,return_dict=False)[0].float(); y=((y[0].clamp(-1,1)+1)*127.5).round().byte().permute(1,2,3,0).numpy(); say('frames out',y.shape,round(time.time()-t),'s'); f=f"{OUT}{x['name']}_{sd}.mp4"; film(y,f); back([f])
        except Exception:
            import traceback; traceback.print_exc()
