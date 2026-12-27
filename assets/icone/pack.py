from PIL import Image, ImageDraw, ImageFilter
import os
a=Image.open('/tmp/icon/v5.png').convert('RGBA'); a=a.crop(a.getbbox()); P='/tmp/zn3d/public/icons/'; os.makedirs(P,exist_ok=True)
def sq(img,n,k,bg=None,r=0):
    s=int(n*k); f=s/max(img.size); i=img.resize((round(img.width*f),round(img.height*f)),3); W=Image.new('RGBA',(n,n),(0,0,0,0))
    if bg:
        g=Image.new('RGBA',(n,n)); d=g.load()
        top,bot=bg
        for y in range(n):
            t=y/n; c=tuple(round(top[q]+(bot[q]-top[q])*t) for q in range(3))+(255,)
            ImageDraw.Draw(g).line([(0,y),(n,y)],fill=c)
        m=Image.new('L',(n*4,n*4)); ImageDraw.Draw(m).rounded_rectangle((0,0,n*4-1,n*4-1),r*4*n,fill=255); W.paste(g,(0,0),m.resize((n,n),3))
    W.alpha_composite(i,((n-i.width)//2,(n-i.height)//2)); return W
D=((74,58,52),(31,27,25))
for n in (192,512): sq(a,n,.80,D,.22).save(f'{P}zn3d-{n}.png',optimize=False)
sq(a,512,.64,D,0).convert('RGB').save(P+'zn3d-maskable-512.png'); sq(a,180,.8,D,0).convert('RGB').save(P+'apple-touch-icon.png')
sq(a,64,1).save('/tmp/icon/fav.png'); sq(a,256,1).save('/tmp/icon/logo.webp',quality=86); sq(a,72,1).save('/tmp/icon/logo-s.webp',quality=90)
W=Image.new('RGB',(1200,560),'#faf8f5'); W.paste('#1a1816',(900,0,1200,560)); x=10
for f in ('zn3d-512','zn3d-maskable-512'):
    i=Image.open(P+f+'.png').convert('RGBA').resize((400,400),3); W.paste(i,(x,10),i); x+=420
y=20
for n in (96,48,32,24,16):
    i=sq(a,n,1)
    for X in (850,1000): W.paste(i,(X,y),i)
    y+=n+16
W.save('/tmp/icon/s.png'); print({f:os.path.getsize(P+f) for f in os.listdir(P)},[os.path.getsize('/tmp/icon/'+f) for f in ('fav.png','logo.webp','logo-s.webp')])
