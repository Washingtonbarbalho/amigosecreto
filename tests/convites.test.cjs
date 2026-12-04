const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const sdk=require('firebase/firestore');
const apps=require('firebase/app');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {JSDOM,VirtualConsole}=require('jsdom');
if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Execute por npm test; o teste deve usar somente o emulador.');
const projectId='demo-amigosecreto-links';
const [host,portString]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
const pages=[];let sequence=0;
sdk.setLogLevel('silent');
// Os objetos do DOM simulado são convertidos para o realm do SDK Node.
// Timestamps, FieldValues e referências do próprio SDK são preservados.
function native(value){
  if(Array.isArray(value))return Array.from(value,native);
  if(value&&value.constructor&&value.constructor.name==='Object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,native(v)]));
  return value;
}
function writes(raw){return{get:ref=>raw.get(ref),set(ref,data){raw.set(ref,native(data));return this;},update(ref,data){raw.update(ref,native(data));return this;},delete(ref){raw.delete(ref);return this;},commit:()=>raw.commit()};}
function page(file,url){
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const module=source.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import[^\n]+\n/gm,'').replace('async function api(action,payload={}){return directApi(action,payload);}',`async function api(action,payload={}){try{const value=await directApi(action,payload);window.__calls.push({action,ok:true,revision:value.revision});return value;}catch(error){window.__calls.push({action,ok:false,code:error.code,message:error.message});throw error;}}`);
  const errors=[],popups=[],clipboard=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  let app,db;
  const dom=new JSDOM(source,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    w.__calls=calls;Object.defineProperty(w,'crypto',{value:crypto.webcrypto});w.TextEncoder=TextEncoder;
    w.initializeApp=options=>{app=apps.initializeApp({...options,projectId},'test-page-'+(++sequence));return app;};
    w.getFirestore=value=>{db=sdk.getFirestore(value);sdk.connectFirestoreEmulator(db,host,Number(portString));return db;};
    for(const name of ['doc','getDocFromServer','serverTimestamp','onSnapshot','connectFirestoreEmulator'])w[name]=sdk[name];
    w.writeBatch=value=>writes(sdk.writeBatch(value));w.runTransaction=(value,fn)=>sdk.runTransaction(value,tx=>fn(writes(tx)));
    w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=function(){};
    w.open=()=>{const popup={opener:{},location:{replace:value=>{popup.url=value;}},close:()=>{popup.closed=true;}};popups.push(popup);return popup;};
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>{clipboard.push(value);}}});
  }});
  dom.window.eval(module+'\nwindow.__api=api;window.__pairs=drawPairs;');
  const result={dom,w:dom.window,d:dom.window.document,db,app,errors,popups,clipboard,calls};pages.push(result);return result;
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,message='interface'){for(let i=0;i<400;i++){if(fn())return;await sleep(40);}throw Error('Tempo esgotado: '+message);}
const config={name:'Teste Firestore direto',minCents:7500,date:'2026-12-20',time:'19:00',location:'Local fictício',notes:'Teste local',participantUrl:'https://exemplo.github.io/amigos/participante.html'};
(async()=>{
  const env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(portString)}});
  await env.clearFirestore();
  const viewer=env.unauthenticatedContext().firestore();
  const controller=page('index.html','https://exemplo.github.io/amigos/index.html'),api=controller.w.__api;
  const key=crypto.randomBytes(32).toString('base64url');let created;
  try{created=await api('createEvent',{creationKey:key,settings:config});}catch(error){console.error('CREATE',error.code,error.message);throw error;}
  assert.equal((await api('createEvent',{creationKey:key,settings:config})).event.id,created.event.id);
  const creds={eventId:created.event.id,adminKey:key};let event=created.event;
  for(let i=0;i<6;i++)event=await api('addParticipant',{...creds,person:{name:'Pessoa '+i,phone:'8899999000'+i,wish:'Dica '+i}});
  const [a,b]=event.people;
  const digest=code=>crypto.createHash('sha256').update(creds.eventId+':'+code.replace(/-/g,'')).digest('hex');
  const publicRef=sdk.doc(viewer,'amigos_direto_eventos',creds.eventId);
  const ticketA=sdk.doc(viewer,'amigos_direto_eventos',creds.eventId,'convites',digest(a.code));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_admin')));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_eventos')));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_eventos',creds.eventId,'convites')));
  await assertFails(sdk.getDoc(sdk.doc(viewer,'amigos_direto_vinculos',creds.eventId)));
  const publicData=(await assertSucceeds(sdk.getDoc(publicRef))).data();assert(!('people' in publicData));assert(!('adminKey' in publicData));assert(!('pairs' in publicData));
  await assertFails(sdk.updateDoc(publicRef,{status:'open'}));
  await assertFails(sdk.updateDoc(ticketA,{recipientName:'Intruso'}));
  await assertFails(sdk.deleteDoc(ticketA));
  await assert.rejects(api('addParticipant',{...creds,person:{name:'pessoa 0',phone:'88999991111'}}));
  await api('saveRestrictions',{...creds,restrictions:[[a.id,b.id],[b.id,a.id]]});
  await assert.rejects(api('reveal',{eventId:creds.eventId,code:a.code}));
  await api('openDraw',creds);
  await assertFails(sdk.updateDoc(ticketA,{recipientName:'Outro resultado'}));
  const results=await Promise.all(Array.from({length:5},()=>api('reveal',{eventId:creds.eventId,code:a.code})));
  assert(results.every(r=>r.recipient.name===results[0].recipient.name&&r.revealedAt===results[0].revealedAt));
  await assertFails(sdk.updateDoc(ticketA,{revealedAt:sdk.serverTimestamp()}));
  const receivers=[];
  for(const person of event.people){const result=await api('reveal',{eventId:creds.eventId,code:person.code});assert.notEqual(result.recipient.name,person.name);receivers.push(result.recipient.name);}
  assert.equal(new Set(receivers).size,6);assert.notEqual(results[0].recipient.name,b.name);
  await assert.rejects(api('removeParticipant',{...creds,personId:a.id}));
  const before=await api('reveal',{eventId:creds.eventId,code:a.code});
  const changed=await api('rotateCode',{...creds,personId:a.id}),newCode=changed.people.find(p=>p.id===a.id).code;
  await assert.rejects(api('enter',{eventId:creds.eventId,code:a.code}));await assertFails(sdk.getDoc(ticketA));
  const after=await api('reveal',{eventId:creds.eventId,code:newCode});assert.equal(after.recipient.name,before.recipient.name);assert.equal(after.revealedAt,before.revealedAt);
  // Nem o gerenciador pode trocar os pares depois da liberação por uma escrita direta.
  const rootRef=sdk.doc(viewer,'amigos_direto_admin',key),root=(await sdk.getDoc(rootRef)).data();
  await assertFails(sdk.updateDoc(rootRef,{status:'draft',updatedAt:sdk.serverTimestamp(),revision:root.revision+1}));
  // Grupo máximo: valida os limites reais de getAfter e do commit atômico.
  const large=await api('createEvent',{creationKey:crypto.randomBytes(32).toString('base64url'),settings:{...config,name:'Grupo de 100'}}),largeCreds={eventId:large.event.id,adminKey:large.adminKey};
  for(let i=0;i<100;i++)await api('addParticipant',{...largeCreds,person:{name:'Teste '+i,phone:'88999990000',wish:''}});
  const full=await api('openDraw',largeCreds);assert.equal(full.people.length,100);assert.equal(full.status,'open');
  console.log('PASS regras: acesso por capacidade, sem listagem, vínculos privados, edição de resultados negada, concorrência, rotação e sorteio atômico de 100 pessoas.');
  // Fluxo com dois participantes: o primeiro compartilhamento prepara o sorteio.
  const owner=page('index.html','https://exemplo.github.io/amigos/index.html'),$=id=>owner.d.getElementById(id);
  const fill=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new owner.w.Event('input',{bubbles:true}));};
  const submit=id=>$(id).dispatchEvent(new owner.w.Event('submit',{cancelable:true,bubbles:true}));
  await until(()=>$('connectionStatus').textContent.includes('Pronto'));
  fill('eventName','Turma dos links pessoais');fill('minimum','90');fill('participantUrl',config.participantUrl);submit('eventForm');
  await until(()=>!$('dashboard').hidden&&!$('settingsSubmit').disabled,'criação no HTML');
  async function addOwner(name,phone,count){fill('personName',name);fill('personPhone',phone);fill('personWish','Chocolate');submit('personForm');await until(()=>owner.d.querySelectorAll('.person').length===count&&!$('personSubmit').disabled,'cadastro');}
  await addOwner('Ana Martins','88999991111',1);
  assert([...owner.d.querySelectorAll('[data-share-link]')].every(button=>button.disabled));
  await addOwner('Bruno Lima','88999992222',2);
  assert.equal($('stageBadge').textContent,'Pronto para compartilhar');assert.equal($('personFields').disabled,false);
  assert.equal(owner.d.querySelectorAll('.person-code').length,0);assert.equal($('releaseButton'),null);
  const cardFor=(document,name)=>[...document.querySelectorAll('.person')].find(card=>card.querySelector('.person-name').textContent===name);
  const copiedBefore=owner.clipboard.length;
  [...cardFor(owner.d,'Ana Martins').querySelectorAll('.btn')].find(button=>button.textContent==='Copiar link').click();
  await until(()=>owner.clipboard.length>copiedBefore&&$('stageBadge').textContent==='Sorteio disponível','copiar prepara sorteio');
  const inviteURL=owner.clipboard.at(-1),link=new URL(inviteURL),secret=new URLSearchParams(link.hash.slice(1)).get('convite');
  assert.match(secret,/^[A-Z2-9]{16}$/);assert(!link.searchParams.has('convite'));assert.equal($('personFields').disabled,true);
  const guest=page('participante.html',inviteURL),g=id=>guest.d.getElementById(id);
  await until(()=>!g('authenticated').hidden&&!g('revealButton').disabled,'abrir link sem código');
  assert.equal(g('codeForm').hidden,true);assert.equal(g('personalCode').value,'');assert.equal(g('resultPanel').hidden,true);
  g('revealButton').click();g('revealButton').click();await until(()=>!g('resultPanel').hidden,'revelação');
  assert.equal(g('recipientName').textContent,'Bruno Lima');
  await until(()=>$('revealedCount').textContent==='1 de 2','acompanhamento em tempo real');
  const originalDate=g('revealedAt').textContent;
  // Em outro aparelho, o link entra direto no resultado, sem apertar Sortear.
  const returning=page('participante.html',inviteURL),r=id=>returning.d.getElementById(id);
  await until(()=>!r('resultPanel').hidden,'resultado automático ao retornar');
  assert.equal(r('recipientName').textContent,'Bruno Lima');assert.equal(r('revealedAt').textContent,originalDate);assert.equal(r('sealedPanel').hidden,true);
  // WhatsApp recebe somente o link pessoal, sem instruções de copiar código.
  cardFor(owner.d,'Bruno Lima').querySelector('.person-actions .btn').click();
  await until(()=>owner.popups.length&&owner.popups.at(-1).url,'WhatsApp');
  const whatsapp=new URL(owner.popups.at(-1).url),message=whatsapp.searchParams.get('text');
  assert.equal(whatsapp.origin,'https://wa.me');assert.equal(whatsapp.pathname,'/5588999992222');assert(message.includes('90,00'));
  assert(!message.includes('Seu código pessoal'));const brunoURL=message.match(/https:\/\/\S+/)[0];assert.notEqual(brunoURL,inviteURL);assert(new URL(brunoURL).hash.includes('convite='));
  const bruno=page('participante.html',brunoURL),bguest=id=>bruno.d.getElementById(id);
  await until(()=>!bguest('authenticated').hidden&&!bguest('revealButton').disabled);bguest('revealButton').click();await until(()=>!bguest('resultPanel').hidden);assert.equal(bguest('recipientName').textContent,'Ana Martins');
  // Substituir o link revoga o antigo e conserva o nome e a data registrados.
  [...cardFor(owner.d,'Ana Martins').querySelectorAll('button')].find(button=>button.textContent==='Trocar link').click();
  await until(()=>$('toast').textContent.includes('Link substituído')&&[...cardFor(owner.d,'Ana Martins').querySelectorAll('button')].some(button=>button.textContent==='Copiar link'&&!button.disabled),'troca de link concluída');
  const count=owner.clipboard.length;[...cardFor(owner.d,'Ana Martins').querySelectorAll('button')].find(button=>button.textContent==='Copiar link').click();
  await until(()=>owner.clipboard.length>count,'cópia do link substituído').catch(error=>{console.error({toast:$('toast').textContent,status:$('connectionStatus').textContent,calls:owner.calls.slice(-12),buttons:[...cardFor(owner.d,'Ana Martins').querySelectorAll('button')].map(b=>({text:b.textContent,disabled:b.disabled}))});throw error;});const replacementURL=owner.clipboard.at(-1);assert.notEqual(replacementURL,inviteURL);
  const revoked=page('participante.html',inviteURL),rv=id=>revoked.d.getElementById(id);await until(()=>!rv('accessError').hidden,'link antigo revogado');assert(rv('accessError').textContent.includes('substituído'));assert.equal(rv('resultPanel').hidden,true);
  const replaced=page('participante.html',replacementURL),rp=id=>replaced.d.getElementById(id);await until(()=>!rp('resultPanel').hidden);assert.equal(rp('recipientName').textContent,'Bruno Lima');assert.equal(rp('revealedAt').textContent,originalDate);
  // Três pessoas podem ser cadastradas antes de compartilhar. Nenhuma etapa manual.
  const three=page('index.html','https://exemplo.github.io/amigos/index.html'),t=id=>three.d.getElementById(id);
  await until(()=>t('connectionStatus').textContent.includes('Pronto'));
  t('eventName').value='Grupo de três';t('minimum').value='50';t('participantUrl').value=config.participantUrl;
  t('eventForm').dispatchEvent(new three.w.Event('submit',{cancelable:true}));await until(()=>!t('dashboard').hidden&&!t('settingsSubmit').disabled);
  const names=['Carla','Diego','Elaine'];for(let i=0;i<3;i++){
    t('personName').value=names[i];t('personPhone').value='88999993333';t('personForm').dispatchEvent(new three.w.Event('submit',{cancelable:true}));
    await until(()=>three.d.querySelectorAll('.person').length===i+1&&!t('personSubmit').disabled);if(i<2)assert.equal(t('personFields').disabled,false);
  }
  const threeReceivers=new Set();for(let i=0;i<3;i++){
    const before=three.clipboard.length;[...cardFor(three.d,names[i]).querySelectorAll('button')].find(button=>button.textContent==='Copiar link').click();
    await until(()=>three.clipboard.length>before);const participant=page('participante.html',three.clipboard.at(-1)),v=id=>participant.d.getElementById(id);
    await until(()=>!v('authenticated').hidden&&!v('revealButton').disabled);v('revealButton').click();await until(()=>!v('resultPanel').hidden);assert.notEqual(v('recipientName').textContent,names[i]);threeReceivers.add(v('recipientName').textContent);
  }
  assert.equal(threeReceivers.size,3);await until(()=>t('revealedCount').textContent==='3 de 3');
  for(const p of pages)assert.deepEqual(p.errors,[]);
  console.log('PASS HTMLs: links pessoais sem digitar código, confirmação automática com 2 e 3 pessoas, WhatsApp, retorno direto ao mesmo resultado, duplo clique e troca de link sem novo sorteio.');
  for(const p of pages){p.w.dispatchEvent(new p.w.Event('pagehide'));p.dom.window.close();await sdk.terminate(p.db);await apps.deleteApp(p.app);}
  await env.cleanup();
})().catch(error=>{console.error(error);process.exit(1);});
