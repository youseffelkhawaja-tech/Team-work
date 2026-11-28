import json
css=open('/downloads/cr2/style.css',encoding='utf8').read()
body=open('/downloads/cr2/body.html',encoding='utf8').read()
header='<header><h1>🎬 <b>كت روم</b></h1><span class="badge">مجاني 100%</span></header>'
js=open('/downloads/cr2/app.js',encoding='utf8').read()
full=header+body
html=f'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>كت روم</title><style>{css}</style></head><body style="margin:0;background:#0f1115"><div class="cr" id="r">{full}</div><script type="module">{js.replace("export function","function").replace("window.__cr=","void ")}\ninitEditor(document.getElementById("r"));</script></body></html>'
open('/downloads/cr2/index.html','w',encoding='utf8').write(html)
open('/downloads/apk/app/assets/index.html','w',encoding='utf8').write(html)
# File project
js2="// @ts-nocheck\n"+js.replace("window.__cr=","//window.__cr=")
open('/downloads/cutfile/src/editor.ts','w',encoding='utf8').write(js2)
open('/downloads/cutfile/src/editorHtml.ts','w',encoding='utf8').write("export const EDITOR_HTML = "+json.dumps(full,ensure_ascii=False)+";\n")
open('/downloads/cutfile/src/style.css','w',encoding='utf8').write("html, body, #root { margin: 0; min-height: 100%; background:#0f1115; }\n"+css)
print(len(html))
