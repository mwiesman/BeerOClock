"""
Packs the web build into a folder that runs from any address, with nothing
loaded from elsewhere, so it can be put on a shareable page.

    pnpm exec expo export -p web --output-dir dist/web
    python3 scripts/share-page.py        # writes dist/share/
"""
import re, gzip, base64, shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
W,O=ROOT/'dist/web',ROOT/'dist/share'
shutil.rmtree(O,ignore_errors=True); (O/'img').mkdir(parents=True); (O/'js').mkdir()
js={p.name:p.read_text() for p in (W/'_expo/static/js/web').glob('*.js')}
short={n:re.sub(r'-[0-9a-f]{32}','',n).lstrip('_') for n in js}
used=set()
def img(m):
    src=W/m.group(1).lstrip('/'); 
    if 'expo-router' in m.group(1): name='img/router-'+re.sub(r'\.[0-9a-f]{32}','',src.name)
    else: name='img/'+re.sub(r'\.[0-9a-f]{32}','',src.name)
    if name not in used: shutil.copy(src,O/name); used.add(name)
    return 'globalThis.APP_BASE+"%s"'%name
for n,t in js.items():
    t=re.sub(r'"(/assets/[^"]+\.png)"',img,t)
    for a,b in short.items(): t=t.replace('"/_expo/static/js/web/%s"'%a,'globalThis.APP_BASE+"js/%s"'%b)
    assert '"/_expo' not in t,re.findall(r'"/_expo[^"]*"',t)[:3]
    t=re.sub(r'\n?//# source(MappingURL|URL)=.*','',t); (O/'js'/short[n]).write_text(t)
wasm=next(ROOT.glob('node_modules/.pnpm/canvaskit-wasm@*/node_modules/canvaskit-wasm/bin/full/canvaskit.wasm')).read_bytes()
(O/'js/skia.js').write_text('globalThis.SKIA="'+base64.b64encode(gzip.compress(wasm,9)).decode()+'";')
(O/'index.html').write_text('''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Beer O'Clock</title>
<meta name="claude:search" content="Beer O'Clock, a grilling app that measures cooking time in Cold Ones, playable in the browser. Drag to pour a beer, time how long a drink takes you, browse grilling recipes and follow a step-by-step cook timer shown as a clock of beer that drains. Skeuomorphic cream and amber look, like early iPhone apps.">
<style>
html,body{height:100%;margin:0;background:#451A03;overscroll-behavior:none}
body{overflow:hidden;font-family:system-ui,sans-serif}
#root{display:flex;height:100%;flex:1}
#wait{position:fixed;inset:0;display:grid;place-items:center;color:#FCD34D;font-size:18px}
*{-webkit-tap-highlight-color:transparent}
</style></head><body>
<div id="wait">Pouring...</div>
<div id="root"></div>
<script>
// The app expects to live at the top of its own site; remember where its files really are.
globalThis.APP_BASE=new URL('.',location.href).href;
try{history.replaceState(null,'','/')}catch(e){}
// Browsers here may not download Skia from elsewhere, so hand over the copy that came with the page.
{
  const real=window.fetch.bind(window);
  window.fetch=async(url,opts)=>{
    if(!String(url&&url.url||url).endsWith('canvaskit.wasm'))return real(url,opts);
    if(!globalThis.SKIA)await new Promise((ok,no)=>{const s=document.createElement('script');s.src=APP_BASE+'js/skia.js';s.onload=ok;s.onerror=no;document.head.append(s)});
    const zipped=Uint8Array.from(atob(SKIA),c=>c.charCodeAt(0));
    const wasm=await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return new Response(wasm,{headers:{'Content-Type':'application/wasm'}});
  };
  new MutationObserver((_,o)=>{const r=document.getElementById('root');if(r.childElementCount){document.getElementById('wait').remove();o.disconnect()}}).observe(document.getElementById('root'),{childList:true});
}
</script>
<script>for(const f of ['expo-metro-runtime','common','entry']){const s=document.createElement('script');s.src=APP_BASE+'js/'+f+'.js';s.async=false;document.body.append(s)}</script>
</body></html>''')
for p in sorted(O.rglob('*')):
    if p.is_file(): print(p,p.stat().st_size//1024,'KB')
