import torch, time, os, sys, json, urllib.request, subprocess, gc
T0=time.time(); torch.set_num_threads(4); torch.set_grad_enabled(False); os.makedirs('/tmp/out',exist_ok=True); say=lambda *a: print(f'{time.time()-T0:6.0f}s',*a,flush=True)
say('torch',torch.__version__); print([l for l in torch.__config__.show().split('\n') if 'BLAS' in l or 'oneDNN' in l or 'mkldnn' in l.lower() or 'CAPABILITY' in l or 'ACL' in l][:8])
try: say('bf16 fast path',torch.ops.mkldnn._is_mkldnn_bf16_supported())
except Exception as e: say('bf16?',e)
def rate(f,fl):
    f(); t=time.time(); n=0
    while time.time()-t<2.0: f(); n+=1
    return round(fl*n/(time.time()-t)/1e9)
for dt in(torch.float32,torch.bfloat16):
    l=torch.nn.Linear(2048,8192,bias=False).to(dt); x=torch.randn(1,4032,2048,dtype=dt); say('linear',dt,rate(lambda: l(x),2*4032*2048*8192),'GFLOPS')
    q=torch.randn(1,16,4032,128,dtype=dt); say('attention',dt,rate(lambda: torch.nn.functional.scaled_dot_product_attention(q,q,q),4*4032*4032*2048),'GFLOPS')
    c=torch.nn.Conv2d(96,96,3,padding=1).to(dt); y=torch.randn(1,96,384,672,dtype=dt); say('conv',dt,rate(lambda: c(y),2*96*96*9*384*672),'GFLOPS')
HF='https://huggingface.co/'; A=HF+'circlestone-labs/Anima/resolve/main/split_files/'
def get(u):
    p='/tmp/'+u.split('/')[-1]; os.path.exists(p) or subprocess.run(['curl','-sSfL','--retry','5','-o',p,u],check=True); return p
sys.path.insert(0,'/tmp/c'); os.makedirs('/tmp/c',exist_ok=True)
for n in('convert_anima_to_diffusers.py','convert_cosmos_to_diffusers.py'): subprocess.run(['curl','-sSfL','-o','/tmp/c/'+n,'https://raw.githubusercontent.com/huggingface/diffusers/main/scripts/'+n],check=True)
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()): import convert_anima_to_diffusers as K, convert_cosmos_to_diffusers as C
from safetensors.torch import load_file
from diffusers import ModularPipeline
from diffusers.guiders import ClassifierFreeGuidance
f=get(A+'diffusion_models/anima-turbo-v1.2b.safetensors'); tsd,csd=K.split_anima_transformer_checkpoint(load_file(f))
with contextlib.redirect_stdout(io.StringIO()): tr=C.convert_transformer('Cosmos-2.0-Diffusion-2B-Text2Image',state_dict=tsd,weights_only=True).to(torch.bfloat16); tc=K.convert_text_conditioner(csd).to(torch.bfloat16)
pipe=ModularPipeline.from_pretrained('circlestone-labs/Anima-Base-v1.0-Diffusers'); names=list(getattr(pipe,'component_names',[])); say('parts',names)
pipe.load_components(names=[n for n in names if n not in('transformer','text_conditioner')],dtype=torch.bfloat16); pipe.update_components(transformer=tr,text_conditioner=tc,guider=ClassifierFreeGuidance(guidance_scale=1.0)); say('ready')
from PIL import Image
P="masterpiece, best quality, score_7, safe, year 2016, anime screenshot, anime coloring, movie still, purple theme, violet lighting, night, depth of field, bloom, 2boys, mature male, dark-skinned male, afro, buzz cut, thick eyebrows, beard, stubble, jersey, chain necklace, open mouth, shouting, pointing, indoors, crowd. A medium shot of two Nigerian men in their thirties in a crowded football viewing centre at night. The man on the left has a huge fuzzy black afro, a short beard, a wide grin, a faded yellow football jersey and a gold chain; he grips the other man's shoulder and shouts. The man on the right has a buzz cut, thick eyebrows, stubble and a grey sleeveless shirt; he frowns and points forward. Behind them other adults with clearly drawn faces."
t=time.time(); o=pipe(prompt=P,height=768,width=1344,num_inference_steps=8,generator=torch.Generator().manual_seed(3)); im=o.images[0]; im.convert('RGB').save('/tmp/out/turbo8.jpg',quality=95); say('turbo, 8 steps, all in',round(time.time()-t),'s')
import torch.utils.benchmark
lat=torch.randn(1,16,1,96,168,dtype=torch.bfloat16)
for dt in(torch.bfloat16,torch.float32):
    v=pipe.vae.to(dt); t=time.time(); v.decode(lat.to(dt)); say('turn into picture',dt,round(time.time()-t,1),'s')
