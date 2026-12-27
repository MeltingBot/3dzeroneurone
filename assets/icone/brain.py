# Cerveau en volume : ellipsoïde plissé par un bruit filtré, dont les lignes de niveau dessinent les sillons
import numpy as np
from scipy.ndimage import gaussian_filter as G, map_coordinates as M
rng=np.random.default_rng(7); n=190; L=1.75; u=n/(2*L)
v=rng.standard_normal((n,n,n)).astype('f4'); s=.082*u
for k in range(7): v=G(v,s)-G(v,s*1.45); v/=v.std(); v=np.tanh(v*1.3)
v/=v.std()
def smp(p): return M(v,((p+L)*u).T,order=3)
def mesh(shape,nu,nv,name):
    a=np.linspace(0,2*np.pi,nu,endpoint=False); b=np.linspace(1e-3,np.pi-1e-3,nv); A,B=np.meshgrid(a,b); d=np.stack([np.cos(B),np.sin(B)*np.cos(A),np.sin(B)*np.sin(A)],-1).reshape(-1,3)
    p,c=shape(d); i=np.arange(nv-1)[:,None]*nu; j=np.arange(nu)[None]; q=i+j; r=i+(j+1)%nu; ix=np.stack([q,q+nu,r,r,q+nu,r+nu],-1).reshape(-1)
    np.concatenate([p,c[:,None]],1).astype('<f4').tofile(name+'.v'); ix.astype('<u4').tofile(name+'.i'); print(name,p.min(0),p.max(0))
def cortex(d):
    p=d*np.array([1.27,.98,.93]); x,y,z=p.T
    # lobe frontal un peu plus bas, occiput plus fin, dessous aplati
    y=y+.07*np.cos(x*1.5); y=np.where(y<-.35,-.35+(y+.35)*.55,y); z=z*(1-.10*np.clip(-x-.3,0,1)); p=np.stack([x,y,z],-1)
    # joues temporales
    t=np.exp(-(((x-.35)/.55)**2+((y+.42)/.25)**2)); p[:,2]+=np.sign(z)*t*.10*np.clip(np.abs(z)*3,0,1)
    f=smp(p*1.0); t=np.clip(np.abs(f)/1.25,0,1); g=1-np.sqrt(1-(1-t)**2); fis=np.exp(-(z/.055)**2)*np.clip((y+.3)*3,0,1)
    syl=np.exp(-((y+.12-.32*(x-.1)*-1-.0)/.05)**2)*0
    dep=.17*g+.0*syl; puff=.04*(1-g); q=p*(1-dep+puff)[:,None]; q=q-d*(fis*.17)[:,None]
    return q,np.clip(1-np.clip(g*1.7-.12,0,1)-fis,0,1)
def cereb(d):
    p=d*np.array([.50,.33,.62]); w=np.abs(np.sin((p[:,1]+.25*p[:,0])*30)); g=np.exp(-(w/.38)**2); return p*(1-.10*g)[:,None]+np.array([-.72,-.66,0]),1-g*.8
def stem(d):
    p=d*np.array([.17,.40,.17]); p[:,0]+=-.22*(p[:,1]+.5); return p+np.array([-.15,-.74,0]),np.ones(len(d))
mesh(cortex,1100,900,'cortex'); mesh(cereb,500,500,'cereb'); mesh(stem,80,80,'stem')
