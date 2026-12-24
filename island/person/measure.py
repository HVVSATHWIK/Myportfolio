from playwright.sync_api import sync_playwright
import json
from PIL import Image,ImageDraw
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for n in('blue','jacket'):
        g=b.new_page(); g.on('pageerror',lambda e:print('ERR',e)); g.goto('http://localhost:3222/measure.html'); r=g.evaluate("s=>run(s)",n+'.jpg'); json.dump(r,open(n+'.json','w')); print(n,r['w'],r['h'],len(r['p'] or []))
        im=Image.open(n+'.jpg').convert('RGB'); d=ImageDraw.Draw(im); k=max(im.width/600,.6)
        for x,y,z in r['p']: x*=im.width;y*=im.height; d.ellipse((x-k,y-k,x+k,y+k),fill=(0,255,80))
        xs=[q[0]*im.width for q in r['p']]; ys=[q[1]*im.height for q in r['p']]; m=(max(xs)-min(xs))*.5; im.crop((int(min(xs)-m),int(min(ys)-m*1.3),int(max(xs)+m),int(max(ys)+m*.8))).resize((800,1000)).save(n+'_lm.jpg')
    b.close()
a=Image.new('RGB',(1600,1000)); a.paste(Image.open('blue_lm.jpg'),(0,0)); a.paste(Image.open('jacket_lm.jpg'),(800,0)); a.save('points.jpg')
