from pathlib import Path
import re,json

root=Path(__file__).resolve().parents[1]
src=root/'src'
css=(src/'styles.css').read_text()
shared=(src/'shared.js').read_text()
for role,filename,title in [('admin','index.html','Meus amigos secretos'),('participant','participante.html','Meu amigo secreto')]:
    body=(src/(role+'-body.html')).read_text()
    module=shared+'\n'+(src/(role+'.js')).read_text()
    if role=='admin':module=module.replace('__FIRESTORE_RULES_TEXT__',json.dumps((root/'firestore.rules').read_text(),ensure_ascii=False))
    html='''<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#23583f"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com http://localhost:8085 http://127.0.0.1:8085 http://localhost:9099 http://127.0.0.1:9099; frame-src 'self' https://amigo-secreto-685d8.firebaseapp.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'">
<title>'''+title+' · Entre Amigos</title><style>'+css+'</style></head><body>\n'+body+'''
<script>window.addEventListener('error',function(e){if(e.target&&e.target.tagName==='SCRIPT'){var b=document.getElementById('bootError');if(b){b.textContent='Não foi possível carregar a conexão com o Firestore. Confira a internet e recarregue.';b.hidden=false;}}},true);</script>
<script type="module">
'''+module+'\n</script></body></html>\n'
    ids=re.findall(r'\bid="([^"]+)"',html)
    assert len(ids)==len(set(ids)),(filename,'ID repetido')
    references=set(re.findall(r"\$\('([^']+)'\)",module))
    assert references<=set(ids),(filename,references-set(ids))
    assert 'firebase-functions.js' not in html
    if role=='participant':assert 'firebase-auth.js' not in html and 'getAuth(' not in html
    (root/filename).write_text(html)
    print(filename,len(html.encode()),'bytes')
