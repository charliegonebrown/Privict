import os, subprocess, shutil, time, numpy as np
T0=time.time()
def say(*a): print(f'{time.time()-T0:6.0f}s',*a,flush=True)
def back(who,files):
    for i in range(16):
        subprocess.run('git fetch -q origin voice-tmp && git reset -q --hard origin/voice-tmp',shell=True); os.makedirs(f'pics/{who}',exist_ok=True); [shutil.copy(f,f'pics/{who}/') for f in files]
        r=subprocess.run('git config user.name "picture job"; git config user.email "pictures@users.noreply.github.com"; git add -f pics && git commit -qm "Pictures: %s" && git push -q origin HEAD:voice-tmp'%who,shell=True)
        if r.returncode==0: return
        time.sleep(3+i)
def video(y,f,fps=25,crf=9):   # y: frames, height, width, 3 (red green blue)
    p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{y.shape[2]}x{y.shape[1]}','-r',str(fps),'-i','-','-c:v','libx264','-crf',str(crf),'-preset','medium','-pix_fmt','yuv444p',f],stdin=subprocess.PIPE); p.stdin.write(y.tobytes()); p.stdin.close(); p.wait()
def sound(f,sr=16000): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,np.float32).copy()
def flat3d():   # the three-dimensional sums done as flat ones: ordinary processors have quick code only for those
    import torch, torch.nn as nn, torch.nn.functional as F
    old=nn.Conv3d._conv_forward
    def fw(self,x,w,b):
        if self.groups!=1 or any(d!=1 for d in self.dilation) or isinstance(self.padding,str): return old(self,x,w,b)
        p=self.padding
        if any(p): x=F.pad(x,(p[2],p[2],p[1],p[1],p[0],p[0]),mode={'zeros':'constant','replicate':'replicate','reflect':'reflect','circular':'circular'}[self.padding_mode])
        k,s=w.shape[2],self.stride[0]; T=x.shape[2]; n=(T-k)//s+1; B,C=x.shape[:2]; H,W=x.shape[3:]; y=None
        for i in range(k):
            a=F.conv2d(x[:,:,i:i+(n-1)*s+1:s].transpose(1,2).reshape(B*n,C,H,W),w[:,:,i],None,self.stride[1:]); y=a if y is None else y.add_(a)
        y=y.view(B,n,*y.shape[1:]).transpose(1,2); return y if b is None else y+b.view(1,-1,1,1,1)
    nn.Conv3d._conv_forward=fw
def crop(im,box,size):   # box: centre x, centre y, side, turn in degrees; outside the picture the edge is repeated
    import cv2; cx,cy,s,a=(list(box)+[0])[:4]; k=size/s; M=cv2.getRotationMatrix2D((cx,cy),a,k); M[0,2]+=size/2-cx; M[1,2]+=size/2-cy; big=im
    if k<.75: big=cv2.GaussianBlur(im,(0,0),.45/k)
    return cv2.warpAffine(big,M,(size,size),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE),M
