const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const sdk=require('firebase/firestore');
const apps=require('firebase/app');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {JSDOM,VirtualConsole}=require('jsdom');
if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Execute por npm test; o teste deve usar somente o emulador.');
const projectId='demo-amigosecreto-painel';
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
  const errors=[],popups=[],clipboard=[],calls=[],codeQueue=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  let app,db;
  const dom=new JSDOM(source,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    w.__calls=calls;Object.defineProperty(w,'crypto',{value:{subtle:crypto.webcrypto.subtle,getRandomValues(array){if(array.constructor.name==='Uint32Array'&&array.length===1&&codeQueue.length){array[0]=codeQueue.shift();return array;}return crypto.webcrypto.getRandomValues(array);}}});w.TextEncoder=TextEncoder;
    w.initializeApp=options=>{app=apps.initializeApp({...options,projectId},'test-page-'+(++sequence));return app;};
    w.getFirestore=value=>{db=sdk.getFirestore(value);sdk.connectFirestoreEmulator(db,host,Number(portString));return db;};
    for(const name of ['doc','getDocFromServer','serverTimestamp','onSnapshot','connectFirestoreEmulator'])w[name]=sdk[name];
    w.writeBatch=value=>writes(sdk.writeBatch(value));w.runTransaction=(value,fn)=>sdk.runTransaction(value,tx=>fn(writes(tx)));
    w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=function(){};
    w.open=()=>{const popup={opener:{},location:{replace:value=>{popup.url=value;}},close:()=>{popup.closed=true;}};popups.push(popup);return popup;};
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>{clipboard.push(value);}}});
  }});
  dom.window.eval(module+'\nwindow.__api=api;window.__pairs=drawPairs;window.__fixed=solveFixedPairs;');
  const result={dom,w:dom.window,d:dom.window.document,db,app,errors,popups,clipboard,calls,forceCode(code){const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';codeQueue.push(...code.replace(/-/g,'').split('').map(c=>alphabet.indexOf(c)));}};pages.push(result);return result;
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,message='interface'){for(let i=0;i<400;i++){if(fn())return;await sleep(40);}throw Error('Tempo esgotado: '+message+' '+JSON.stringify(pages.map(p=>({calls:p.calls.slice(-4),toast:p.d.getElementById('toast')?.textContent,errors:p.errors}))));}
const config={name:'Teste Firestore direto',minCents:7500,date:'2026-12-20',time:'19:00',location:'Local fictício',notes:'Teste local',participantUrl:'https://exemplo.github.io/amigos/participante.html'};
(async()=>{
  const env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(portString)}});await env.clearFirestore();
  const viewer=env.unauthenticatedContext().firestore(),controller=page('index.html','https://exemplo.github.io/amigos/index.html'),api=controller.w.__api;
  const panelKey=crypto.randomBytes(32).toString('base64url'),creationKey=crypto.randomBytes(32).toString('base64url');
  const first=await api('createEvent',{creationKey,panelKey,settings:config}),creds={eventId:first.event.id,adminKey:first.adminKey};
  const second=await api('createEvent',{creationKey:crypto.randomBytes(32).toString('base64url'),panelKey,settings:{...config,name:'Outro encontro'}});
  assert.equal((await api('getPanel',{panelKey})).events.length,2);
  assert.equal((await api('createEvent',{creationKey,panelKey,settings:config})).event.id,creds.eventId);
  let group=first.event;for(let i=0;i<4;i++)group=await api('addParticipant',{...creds,person:{name:'Pessoa '+i,phone:'8899999000'+i,wish:'Dica '+i}});
  assert(group.people.every(p=>p.code.replace(/-/g,'').length===32));assert.equal(new Set(group.people.map(p=>p.code)).size,4);
  const removed=group.people[0],oldCode=removed.code,oldKey=crypto.createHash('sha256').update(creds.eventId+':'+oldCode.replace(/-/g,'')).digest('hex');
  await api('removeParticipant',{...creds,personId:removed.id});await assert.rejects(api('enter',{eventId:creds.eventId,code:oldCode}));
  assert.equal((await sdk.getDoc(sdk.doc(viewer,'amigos_direto_eventos',creds.eventId,'convites',oldKey))).exists(),false);
  // Força uma colisão real: o gerador deve consultar a reserva e tentar outro token.
  controller.forceCode(oldCode);group=await api('addParticipant',{...creds,person:{name:'Pessoa nova',phone:'88999995555',wish:''}});
  assert(!group.people.some(p=>p.code===oldCode));
  await assertFails(sdk.deleteDoc(sdk.doc(viewer,'amigos_direto_links',oldKey)));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_paineis')));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_admin')));
  await api('openDraw',creds);const giver=group.people[1];
  const seen=await api('reveal',{eventId:creds.eventId,code:giver.code}),same=await api('reveal',{eventId:creds.eventId,code:giver.code});assert.equal(same.revealedAt,seen.revealedAt);assert.equal(same.recipient.name,seen.recipient.name);
  const rootRef=sdk.doc(viewer,'amigos_direto_admin',creds.adminKey),raw=(await sdk.getDoc(rootRef)).data(),targetId=raw.pairs[giver.id];
  await assert.rejects(api('removeParticipant',{...creds,personId:targetId}),error=>error.message.includes('resultado revelado'));
  const corrected=await api('editParticipant',{...creds,personId:targetId,person:{name:'Nome corrigido',phone:'88999996666',wish:'Nova dica'}});
  assert(corrected.people.some(p=>p.name==='Nome corrigido'));
  const correctedResult=await api('reveal',{eventId:creds.eventId,code:giver.code});assert.equal(correctedResult.recipient.name,'Nome corrigido');assert.equal(correctedResult.revealedAt,seen.revealedAt);
  const settings=await api('saveSettings',{...creds,settings:{...config,name:'Encontro editado',minCents:9900}});assert.equal(settings.settings.minCents,9900);
  const rotated=await api('rotateCode',{...creds,personId:giver.id}),newCode=rotated.people.find(p=>p.id===giver.id).code;
  await assert.rejects(api('enter',{eventId:creds.eventId,code:giver.code}));const afterRotation=await api('reveal',{eventId:creds.eventId,code:newCode});assert.equal(afterRotation.recipient.name,'Nome corrigido');assert.equal(afterRotation.revealedAt,seen.revealedAt);
  // Inclusão compatível conserva as arestas já reveladas.
  const expanded=await api('addParticipant',{...creds,person:{name:'Convidado adicional',phone:'88999997777',wish:''}});assert.equal(expanded.people.length,5);assert.equal((await api('reveal',{eventId:creds.eventId,code:newCode})).recipient.name,'Nome corrigido');
  const currentRoot=(await sdk.getDoc(rootRef)).data();const currentTicket=sdk.doc(viewer,'amigos_direto_eventos',creds.eventId,'convites',currentRoot.people[giver.id].ticketKey);
  await assertFails(sdk.updateDoc(currentTicket,{recipientName:'Resultado fraudado'}));await assertFails(sdk.updateDoc(currentTicket,{revealedAt:sdk.serverTimestamp()}));
  await assertFails(sdk.getDocs(sdk.collection(viewer,'amigos_direto_eventos',creds.eventId,'convites')));await assertFails(sdk.getDoc(sdk.doc(viewer,'amigos_direto_vinculos',creds.eventId)));
  // Excluir o evento remove seus documentos e a referência do painel.
  await api('deleteEvent',{...creds,panelKey});
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();assert.equal((await sdk.getDoc(sdk.doc(db,'amigos_direto_admin',creds.adminKey))).exists(),false);
    assert.equal((await sdk.getDoc(sdk.doc(db,'amigos_direto_vinculos',creds.eventId))).exists(),false);
    assert.equal((await sdk.getDoc(sdk.doc(db,'amigos_direto_eventos',creds.eventId))).exists(),false);
    assert.equal((await sdk.getDocs(sdk.collection(db,'amigos_direto_eventos',creds.eventId,'convites'))).size,0);
  });
  assert.equal((await api('getPanel',{panelKey})).events.length,1);await assert.rejects(api('createEvent',{creationKey,panelKey,settings:config}));await assert.rejects(api('enter',{eventId:creds.eventId,code:newCode}));
  // Caso sem nenhum slot livre: preservar todos os resultados bloqueia uma inclusão.
  let pair=second.event;for(let i=0;i<2;i++)pair=await api('addParticipant',{eventId:pair.id,adminKey:second.adminKey,person:{name:'Dupla '+i,phone:'88999998888',wish:''}});
  await api('openDraw',{eventId:pair.id,adminKey:second.adminKey});for(const p of pair.people)await api('reveal',{eventId:pair.id,code:p.code});
  await assert.rejects(api('addParticipant',{eventId:pair.id,adminKey:second.adminKey,person:{name:'Não cabe',phone:'88999999999',wish:''}}));
  console.log('PASS serviço: vários eventos, reserva sem reutilização sob colisão forçada, edição compatível, bloqueio de mudanças incompatíveis, regeneração e exclusão física do evento.');
  // Compatibilidade: evento anterior sem reserva, painel ou rastreador de links.
  const legacyKey=crypto.randomBytes(32).toString('base64url'),legacy=await api('createEvent',{creationKey:legacyKey,settings:{...config,name:'Evento anterior'}}),lc={eventId:legacy.event.id,adminKey:legacyKey};
  let legacyGroup=legacy.event;for(let i=0;i<3;i++)legacyGroup=await api('addParticipant',{...lc,person:{name:'Antigo '+i,phone:'88999992222',wish:''}});
  await api('openDraw',lc);const legacyPerson=legacyGroup.people[0],legacyCode='23456789ABCDEFGH',legacyTicketKey=crypto.createHash('sha256').update(lc.eventId+':'+legacyCode).digest('hex');
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore(),rootRef=sdk.doc(db,'amigos_direto_admin',legacyKey),root=(await sdk.getDoc(rootRef)).data(),person=root.people[legacyPerson.id],oldKey=person.ticketKey;
    const ticket=(await sdk.getDoc(sdk.doc(db,'amigos_direto_eventos',lc.eventId,'convites',oldKey))).data();
    person.code=legacyCode.match(/.{4}/g).join('-');person.ticketKey=legacyTicketKey;delete root.knownTicketKeys;
    const batch=sdk.writeBatch(db);batch.set(rootRef,root);batch.set(sdk.doc(db,'amigos_direto_eventos',lc.eventId,'convites',legacyTicketKey),ticket);batch.delete(sdk.doc(db,'amigos_direto_eventos',lc.eventId,'convites',oldKey));batch.delete(sdk.doc(db,'amigos_direto_ids',lc.eventId));for(const p of legacyGroup.people)batch.delete(sdk.doc(db,'amigos_direto_links',crypto.createHash('sha256').update(lc.eventId+':'+p.code.replace(/-/g,'')).digest('hex')));await batch.commit();
  });
  const legacySeen=await api('reveal',{eventId:lc.eventId,code:legacyCode});
  const legacyPage=page('index.html','https://exemplo.github.io/amigos/index.html#'+new URLSearchParams({evento:lc.eventId,chave:legacyKey}));
  await until(()=>legacyPage.d.querySelectorAll('.event-card').length===1,'importação de evento antigo');assert(new URLSearchParams(legacyPage.w.location.hash.slice(1)).has('painel'));
  const legacyRotated=await api('rotateCode',{...lc,personId:legacyPerson.id}),legacyNew=legacyRotated.people.find(p=>p.id===legacyPerson.id);
  assert.equal((await api('reveal',{eventId:lc.eventId,code:legacyNew.code})).revealedAt,legacySeen.revealedAt);await assert.rejects(api('enter',{eventId:lc.eventId,code:legacyCode}));
  await api('deleteEvent',{...lc,panelKey:new URLSearchParams(legacyPage.w.location.hash.slice(1)).get('painel')});
  // Limite real: regras precisam aceitar 100 tickets no mesmo commit sem exceder chamadas.
  const big=await api('createEvent',{creationKey:crypto.randomBytes(32).toString('base64url'),settings:{...config,name:'Turma de 100'}}),bc={eventId:big.event.id,adminKey:big.adminKey};
  let hundred=big.event;for(let i=0;i<100;i++)hundred=await api('addParticipant',{...bc,person:{name:'Convidado '+String(i).padStart(3,'0'),phone:'88999993333',wish:''}});
  hundred=await api('openDraw',bc);assert.equal(hundred.people.length,100);
  const concurrent=await Promise.all(Array.from({length:4},()=>api('reveal',{eventId:bc.eventId,code:hundred.people[0].code})));assert(concurrent.every(result=>result.revealedAt===concurrent[0].revealedAt&&result.recipient.name===concurrent[0].recipient.name));
  const free=hundred.people.find(p=>p.name!==concurrent[0].recipient.name&&p.id!==hundred.people[0].id);
  const shrunk=await api('removeParticipant',{...bc,personId:free.id});assert.equal(shrunk.people.length,99);assert.equal((await api('reveal',{eventId:bc.eventId,code:hundred.people[0].code})).recipient.name,concurrent[0].recipient.name);
  await api('deleteEvent',bc);await env.withSecurityRulesDisabled(async context=>assert.equal((await sdk.getDocs(sdk.collection(context.firestore(),'amigos_direto_eventos',bc.eventId,'convites'))).size,0));
  console.log('PASS compatibilidade/carga: convite antigo de 16 caracteres, importação no painel, troca preservando data, 100 membros, revelações simultâneas e exclusão compatível.');
  // Interface: tela vazia, modais, card salvo e recuperação sem armazenamento local.
  const owner=page('index.html','https://exemplo.github.io/amigos/index.html'),$=id=>owner.d.getElementById(id);
  await until(()=>!$('newEvent').disabled);assert.equal(owner.d.querySelectorAll('.event-card').length,0);assert.equal($('emptyEvents').hidden,false);
  $('newEvent').click();assert.equal($('eventDialog').open,true);$('eventName').value='Família em cards';$('minimum').value='80';$('eventForm').dispatchEvent(new owner.w.Event('submit',{cancelable:true}));
  await until(()=>$('membersDialog').open&&!$('personFields').disabled,'modal de membros');assert.equal($('eventDialog').open,false);assert.equal(owner.d.querySelectorAll('.event-card').length,1);
  for(let i=0;i<3;i++){$('personName').value=['Ana','Bruno','Carla'][i];$('personPhone').value='88999991111';$('personForm').dispatchEvent(new owner.w.Event('submit',{cancelable:true}));await until(()=>owner.d.querySelectorAll('.person').length===i+1&&!$('personFields').disabled,'cadastro no modal');}
  const cardFor=name=>[...owner.d.querySelectorAll('.person')].find(card=>card.querySelector('.person-name').textContent===name);
  cardFor('Ana').querySelector('.person-actions .btn').click();await until(()=>owner.popups.length&&owner.popups.at(-1).url,'WhatsApp');
  const message=new URL(owner.popups.at(-1).url).searchParams.get('text'),inviteURL=message.match(/https:\/\/\S+/)[0];assert(new URLSearchParams(new URL(inviteURL).hash.slice(1)).get('convite').length===32);
  const guest=page('participante.html',inviteURL),g=id=>guest.d.getElementById(id);await until(()=>!g('authenticated').hidden&&!g('revealButton').disabled);g('revealButton').click();await until(()=>!g('resultPanel').hidden);const recipient=g('recipientName').textContent;
  $('finishMembers').click();assert.equal($('membersDialog').open,false);const privatePanel=owner.w.location.href;
  const restored=page('index.html',privatePanel);await until(()=>restored.d.querySelectorAll('.event-card').length===1,'cards do Firestore em outro navegador');assert(restored.d.querySelector('.event-card h2').textContent==='Família em cards');
  const returning=page('participante.html',inviteURL);await until(()=>!returning.d.getElementById('resultPanel').hidden);assert.equal(returning.d.getElementById('recipientName').textContent,recipient);
  // Excluir pelo card pede confirmação e invalida também uma página já aberta.
  [...owner.d.querySelector('.event-card').querySelectorAll('button')].find(b=>b.textContent==='Excluir').click();assert.equal($('confirmDialog').open,true);$('confirmProceed').click();await until(()=>owner.d.querySelectorAll('.event-card').length===0,'exclusão pelo card');await until(()=>g('authenticated').hidden,'link revogado ao excluir evento');
  console.log('PASS interface: criação em modal, membros em modal, cards persistentes, WhatsApp pessoal, retorno ao resultado e exclusão com invalidação imediata.');
  for(const p of pages){assert.deepEqual(p.errors,[]);p.w.dispatchEvent(new p.w.Event('pagehide'));p.dom.window.close();await sdk.terminate(p.db);await apps.deleteApp(p.app);}await env.cleanup();
})().catch(error=>{console.error(error);process.exit(1);});
