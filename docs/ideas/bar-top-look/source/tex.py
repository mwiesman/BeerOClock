import numpy as np, sys
from PIL import Image
from scipy.ndimage import gaussian_filter as B, map_coordinates
from scipy.spatial import cKDTree
L=np.array([-.22,-.78,.62]);L/=np.linalg.norm(L);H=L+[0,0,1];H/=np.linalg.norm(H)
C=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)])**2.2
def ss(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def ramp(st,t):c=np.array([C(x) for _,x in st]);return np.stack([np.interp(t,[s for s,_ in st],c[:,i]) for i in range(3)],-1)
def noise(h,w,cy,cx,o,seed):
    r=np.random.default_rng(seed);out=np.zeros((h,w));a=1.
    for k in range(o):
        ny,nx=max(3,int(cy*2**k)),max(3,int(cx*2**k));out+=a*map_coordinates(r.standard_normal((ny+3,nx+3)),np.meshgrid(np.linspace(1,ny+1,h),np.linspace(1,nx+1,w),indexing='ij'),order=3,mode='nearest');a*=.5
    return out/out.std()
def nrm(h):gy,gx=np.gradient(h);n=np.stack([-gx,-gy,np.ones_like(h)],-1);return n/np.linalg.norm(n,axis=-1,keepdims=True)
mat=lambda n:np.clip(n@L,0,1);spc=lambda n,p:np.clip(n@H,0,1)**p
def save(i,n,a=None):
    i=np.clip(i,0,1)**(1/2.2)
    if a is not None:i=np.concatenate([i,a[...,None]],-1)
    Image.fromarray((i*255+.5).astype('uint8')).save(n)
def leather(w,h,name,tone,lit=(1.35,.75),seed=4,stitch=None):
    y,x=np.mgrid[0:h,0:w].astype(float);r=np.random.default_rng(seed);pts=r.uniform([-20,-20],[h+20,w+20],(int(w*h/26),2))
    d,_=cKDTree(pts).query(np.stack([y+1.6*noise(h,w,h/22,w/22,2,1),x+1.6*noise(h,w,h/22,w/22,2,2)],-1).reshape(-1,2),k=2,workers=-1);cr=(d[:,1]-d[:,0]).reshape(h,w)
    ht=1.15*ss(0,3.6,cr)+.9*noise(h,w,h/90,w/90,3,5)
    if stitch is not None: ht-=5*np.exp(-((y-stitch)/3.6)**2)
    n=nrm(B(ht,.9)*.55);i=ramp(tone,np.clip(.5+.16*noise(h,w,h/300+1,w/300+1,4,7),0,1))*(.2+1.05*mat(n))[...,None]*(.74+.26*ss(0,4,cr))[...,None]+(spc(n,22)*.09)[...,None];i*=np.linspace(*lit,h)[:,None,None]
    if stitch is not None:
        ph=(x/19)%1-.5;gap=np.clip(abs(ph)-.29,0,1)*19;dd=np.hypot(gap,y-stitch)-2.7;m=np.clip(.5-dd,0,1);i*=(1-.65*np.roll(B(m,1.6),2,0))[...,None];sn=nrm(np.sqrt(np.clip(9-np.clip(dd+2.7,0,3)**2,0,None)));tw=.78+.22*np.sin(x*1.5+(y-stitch)*1.2);i=i*(1-m[...,None])+C('#E2BE82')*((.25+.95*mat(sn))*tw*m)[...,None]
    save(i,name)
SAD=[(0,'#3A1709'),(.5,'#6B3214'),(1,'#8A4A20')]
def wood(w,h,name):
    y,x=np.mgrid[0:h,0:w].astype(float);Y=y/w*2;s=h/w
    wp=noise(h,w,3*s,1.6,4,3)*.05;rg=np.sin((Y+wp)*40+noise(h,w,5*s,1,3,4)*1.3);f=noise(h,w,190*s,5,3,5);po=np.clip(noise(h,w,300*s,14,2,8)-1.35,0,1)
    i=ramp([(0,'#24100A'),(.35,'#3F1C0D'),(.65,'#592B12'),(1,'#733C1A')],np.clip(.48+.15*rg+.12*f,0,1))*(1-.5*po)[...,None]
    pl=w*.36;sm=np.abs((y+pl*.45)%pl-pl/2);i*=(1-.8*np.exp(-(sm/2.2)**2))[...,None];i+=.03*np.exp(-((((y+pl*.45)%pl-pl/2)-4)/1.6)**2)[...,None]
    i*=(np.interp(y/h,[0,.35,1],[1.35,1.0,.5])*(1-.34*((x/w-.5)*2)**2))[...,None];save(i,name)
def paper(n,name,base,amp=1.):
    a=noise(n,n,150,150,3,1);fi=noise(n,n,30,200,2,2)+noise(n,n,200,30,2,3);nn=nrm(B(a+.35*fi,.7)*.075*amp);i=C(base)*(.34+.82*mat(nn)/L[2]*.80)[...,None]*(1+.012*noise(n,n,4,4,3,4))[...,None];save(i,name)
def brand(k):
    g=1-np.asarray(Image.open(f'g-{k}.png').convert('L')).astype(float)/255;n=320;y,x=np.mgrid[0:n,0:n].astype(float);dx,dy=x-160,y-160;r=np.hypot(dx,dy);th=np.arctan2(dy,dx);sd=abs(hash(k))%1000 if 0 else sum(map(ord,k))
    R=136+2.6*np.sin(th*3+sd)+1.8*np.sin(th*7+sd*2)+1.2*np.sin(th*13)
    rg=np.sin((np.hypot(dx-9,dy+6)*(1+.02*np.sin(th*2+sd)))*.42+noise(n,n,4,4,3,sd)*1.1);i=ramp([(0,'#B98048'),(.5,'#D8A566'),(1,'#EAC58C')],np.clip(.55+.2*rg+.09*noise(n,n,90,90,2,sd+1),0,1))
    b=ss(-13,-9,r-R);bk=ramp([(0,'#2E170B'),(1,'#6B4226')],np.clip(.45+.25*noise(n,n,24,24,3,sd+2),0,1));i=i*(1-b[...,None])+bk*b[...,None]
    ht=4.5*np.sqrt(np.clip(1-ss(-10,1,r-R),0,1))-3.4*B(g,1.8)+.35*b*noise(n,n,30,30,2,9);nn=nrm(B(ht,1));halo=np.clip(B(g,9)*1.1-.0,0,1);i*=(1-.55*halo[...,None]*np.array([.7,.95,1.]))
    ch=np.clip(B(g,1.1),0,1);i=i*(1-ch[...,None]*.94)+C('#1A0B05')*(ch*(.9+.25*noise(n,n,70,70,2,3)))[...,None]
    i=i*(.30+1.0*mat(nn)/L[2]*.72)[...,None]+(spc(nn,30)*.05)[...,None];m=np.clip(.5-(r-R),0,1);sh=np.roll(B(m,6),8,0)*.6;a=m+(1-m)*sh;i=i*(m/np.clip(a,1e-6,None))[...,None]**2.2
    save(i,f'i-{k}.png',a)
j=sys.argv[1]
if j=='nav':leather(780,176,'nav.png',SAD,stitch=163)
if j=='btn':leather(700,110,'btn-leather.png',SAD,(1.5,.75),9)
if j=='wood':wood(780,1688,'wood.png')
if j=='paper':paper(512,'paper.png','#F7EAC8');paper(512,'pulp.png','#EFDDB4',2.2)
if j=='brand':[brand(k) for k in('burger','steak','chicken','fish','hotdog','ribs','corn')]
