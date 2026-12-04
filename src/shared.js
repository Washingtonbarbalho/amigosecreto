
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getFirestore,doc,getDocFromServer,writeBatch,runTransaction,serverTimestamp,onSnapshot,connectFirestoreEmulator} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
const firebaseConfig = {
  apiKey:'AIzaSyCI1SXywpavj-MHOR6ZrlqPM1bcs_K9RBs',
  authDomain:'amigo-secreto-685d8.firebaseapp.com',
  projectId:'amigo-secreto-685d8',
  storageBucket:'amigo-secreto-685d8.firebasestorage.app',
  messagingSenderId:'413432962024',
  appId:'1:413432962024:web:1fde85650aaf5683a3625d'
};
const app=initializeApp(firebaseConfig);
const db=getFirestore(app);
if(['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('emulador')==='1')connectFirestoreEmulator(db,location.hostname,8085);
const $=id=>document.getElementById(id);
const money=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateLabel=value=>value?new Date(value+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'}):'Data a combinar';
const timeLabel=value=>value?new Date(value).toLocaleString('pt-BR'):'—';
function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function errorMessage(error){
  if(error.code==='resource-exhausted')return 'A cota gratuita do Firestore foi atingida. Aguarde a renovação da cota. Nenhum plano pago é ativado pelo sistema.';
  if(error.code==='permission-denied')return 'O Firestore recusou o acesso. Publique as regras firestore.rules fornecidas com esta versão e confira se o link está completo.';
  if(['unavailable','deadline-exceeded','failed-precondition'].includes(error.code))return 'Não foi possível acessar o Firestore. Confira sua conexão, se o banco (default) existe e se as regras desta versão foram publicadas.';
  return error.message||'Não foi possível concluir. Tente novamente.';
}

let toastTimer;
function toast(message,error=false){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').className='toast'+(error?' error':'');$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true;},error?9000:5000);}
function status(message,error=false){$('connectionStatus').textContent=message;$('connectionStatus').classList.toggle('error',error);}
async function api(action,payload={}){return directApi(action,payload);}
async function copyText(text){
  try{if(navigator.clipboard){await navigator.clipboard.writeText(text);return true;}}catch(_){}
  const area=el('textarea');area.value=text;area.style.cssText='position:fixed;left:-9999px;top:0';document.body.append(area);area.select();let copied=false;
  try{copied=document.execCommand('copy');}catch(_){}area.remove();return copied;
}
function putLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(_){return false;}}
function getLocal(key){try{const value=localStorage.getItem(key);return value?JSON.parse(value):null;}catch(_){return null;}}
function removeLocal(key){try{localStorage.removeItem(key);}catch(_){}}
function randomKey(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function showBootError(message){$('bootError').textContent=message;$('bootError').hidden=false;status('Falha na conexão',true);}
if(location.protocol==='file:')showBootError('Publique estes arquivos no GitHub Pages ou abra por um servidor local. O Firebase precisa de uma página HTTP/HTTPS; abrir o arquivo baixado diretamente não é o modo de uso.');

// Acesso direto ao Firestore. Somente o gerenciador usa Firebase Authentication.
const COLLECTION_ADMIN='amigos_direto_admin';
const COLLECTION_OWNERS='amigos_direto_vinculos';
const COLLECTION_EVENTS='amigos_direto_eventos';
const MAX_PEOPLE=100;
let managerIdentity=()=>null;
function managerUid(){const uid=managerIdentity()?.uid;if(!uid)fault('unauthenticated','Entre na sua conta para gerenciar os amigos secretos.');return uid;}
function assertOwner(data){if(data.ownerUid!==managerUid())fault('permission-denied','Este amigo secreto pertence a outra conta ou precisa ser importado pelo link antigo.');}
function fault(code,message){const error=new Error(message);error.code='app/'+code;throw error;}
const cleanCode=value=>typeof value==='string'?value.toUpperCase().replace(/[\s-]/g,''):'';
const nameKey=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const iso=value=>value&&typeof value.toDate==='function'?value.toDate().toISOString():(typeof value==='string'?value:null);
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
async function ticketId(eventId,code){const plain=cleanCode(code);if(!/^(?:[A-Z2-9]{16}|[A-Z2-9]{32})$/.test(plain))fault('permission-denied','Código não reconhecido. Confira o convite recebido.');return digest(eventId+':'+plain);}
function hexId(){const b=new Uint8Array(12);crypto.getRandomValues(b);return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');}
function randomInt(limit){const b=new Uint32Array(1),ceiling=4294967296-(4294967296%limit);do{crypto.getRandomValues(b);}while(b[0]>=ceiling);return b[0]%limit;}
function newCode(){const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';let code='';for(let i=0;i<32;i++)code+=alphabet[randomInt(alphabet.length)];return code.match(/.{4}/g).join('-');}
function shuffle(values){const result=[...values];for(let i=result.length-1;i>0;i--){const j=randomInt(i+1);[result[i],result[j]]=[result[j],result[i]];}return result;}
function drawPairs(people,restrictions){
  if(people.length<2)return null;
  if(!restrictions.length){for(let i=0;i<200;i++){const list=shuffle(people);if(people.every((p,j)=>p.id!==list[j].id))return Object.fromEntries(people.map((p,j)=>[p.id,list[j].id]));}}
  const blocked=new Set(restrictions.map(p=>JSON.stringify(p)));
  const options=new Map(people.map(p=>[p.id,shuffle(people.filter(q=>q.id!==p.id&&!blocked.has(JSON.stringify([p.id,q.id]))).map(q=>q.id))]));
  const owner=new Map();function augment(giver,visited){for(const recipient of options.get(giver)){if(visited.has(recipient))continue;visited.add(recipient);if(!owner.has(recipient)||augment(owner.get(recipient),visited)){owner.set(recipient,giver);return true;}}return false;}
  for(const p of shuffle(people).sort((a,b)=>options.get(a.id).length-options.get(b.id).length))if(!augment(p.id,new Set()))return null;
  return Object.fromEntries([...owner].map(([receiver,giver])=>[giver,receiver]));
}
function requireEventId(value){if(typeof value!=='string'||!/^[a-f0-9]{24}$/.test(value))fault('invalid-argument','Link do evento inválido.');return value;}
function requireKey(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value))fault('permission-denied','O link privado do gerenciador está incompleto.');return value;}
function text(value,label,max,required=false){if(typeof value!=='string'||value.length>max)fault('invalid-argument',label+' inválido.');const result=value.trim();if(required&&!result)fault('invalid-argument','Preencha '+label.toLowerCase()+'.');return result;}
function validateSettings(input){
  if(!input||typeof input!=='object')fault('invalid-argument','Detalhes do evento inválidos.');
  const name=text(input.name,'Nome',80,true),minCents=input.minCents,date=text(input.date,'Data',10),time=text(input.time,'Horário',5);
  if(!Number.isSafeInteger(minCents)||minCents<0||minCents>100000000)fault('invalid-argument','Valor mínimo inválido.');
  const parsed=new Date(date+'T12:00:00Z');if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||date<'1900-01-01'))fault('invalid-argument','Data inválida.');
  if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fault('invalid-argument','Horário inválido.');
  let url;try{url=new URL(input.participantUrl);}catch(_){fault('invalid-argument','Informe o endereço HTTPS de participante.html.');}
  if(url.username||url.password||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))fault('invalid-argument','Use um endereço HTTPS para o sistema dos participantes.');
  url.search='';url.hash='';
  return{name,minCents,date,time,location:text(input.location,'Local',200),notes:text(input.notes,'Combinados',500),participantUrl:url.href};
}
function validatePerson(input){
  const name=text(input.name,'Nome',50,true).replace(/\s+/g,' '),raw=text(input.phone,'WhatsApp',30,true);
  if(!/^[\d\s()+.-]+$/.test(raw))fault('invalid-argument','Informe um WhatsApp brasileiro com DDD.');
  let phone=raw.replace(/\D/g,'');if(/^\d{10,11}$/.test(phone))phone='55'+phone;if(!/^55\d{10,11}$/.test(phone))fault('invalid-argument','Informe um WhatsApp brasileiro com DDD.');
  return{name,phone,wish:text(input.wish||'','Dica de presente',160)};
}
const adminRef=key=>doc(db,COLLECTION_ADMIN,requireKey(key));
const eventRef=id=>doc(db,COLLECTION_EVENTS,requireEventId(id));
const ticketRef=(id,key)=>doc(db,COLLECTION_EVENTS,requireEventId(id),'convites',key);
function publicData(root){return{schema:2,id:root.eventId,settings:root.settings,status:root.status,participantCount:Object.keys(root.people).length,createdAt:root.createdAt,updatedAt:serverTimestamp(),openedAt:root.openedAt};}
function publicView(data){return{id:data.id,settings:data.settings,status:data.status,participantCount:data.participantCount,openedAt:iso(data.openedAt)};}
function logAction(root,action,personId=null){
  const records=Object.entries(root.logs||{}).sort((a,b)=>(iso(a[1].at)||'').localeCompare(iso(b[1].at)||'')).slice(-149);
  const mutationId=hexId();root.logs=Object.fromEntries(records);root.logs[mutationId]={action,personId,at:serverTimestamp()};root.mutationId=mutationId;root.mutationPersonId=personId;root.mutationAction=action;root.updatedAt=serverTimestamp();root.revision++;
}
function makeTicket(root,person,state='draft'){
  const recipient=state==='ready'?root.people[root.pairs[person.id]]:null;
  return{schema:2,eventId:root.eventId,personId:person.id,personName:person.name,state,recipientId:recipient?recipient.id:'',recipientName:recipient?recipient.name:'',recipientWish:recipient?recipient.wish:'',revealedAt:null,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
}
const watchedTickets=new Map();
async function adminView(root,key,force=false){
  const people=Object.values(root.people).sort((a,b)=>(iso(a.addedAt)||'').localeCompare(iso(b.addedAt)||'')||a.id.localeCompare(b.id));
  const reads=await Promise.all(people.map(async p=>{
    if(root.status!=='open')return null;
    const path=root.eventId+':'+p.ticketKey;if(!force&&watchedTickets.has(path))return watchedTickets.get(path);
    const snap=await getDocFromServer(ticketRef(root.eventId,p.ticketKey));return snap.exists()?snap.data():null;
  }));
  const audit=Object.values(root.logs||{}).map(record=>({...record,at:iso(record.at)}));
  people.forEach((person,i)=>{if(reads[i]&&reads[i].revealedAt)audit.push({action:'resultado_revelado',personId:person.id,at:iso(reads[i].revealedAt)});});
  audit.sort((a,b)=>(a.at||'').localeCompare(b.at||''));
  return{id:root.eventId,settings:root.settings,status:root.status,participantCount:people.length,revision:root.revision,openedAt:iso(root.openedAt),createdAt:iso(root.createdAt),updatedAt:iso(root.updatedAt),
    people:people.map((p,i)=>({id:p.id,name:p.name,phone:p.phone,wish:p.wish,code:p.code,invitationOpenedAt:iso(p.invitationOpenedAt),revealedAt:reads[i]?iso(reads[i].revealedAt):null})),
    restrictions:root.restrictions.map(p=>[p.from,p.to]),audit:audit.slice(-150)};
}
function observeAdmin(key,onChange,onError){
  let current=null,closed=false,emitting=0;const subscriptions=new Map();
  async function emit(){const ticket=++emitting;if(!current||closed)return;try{const view=await adminView(current,key);if(!closed&&ticket===emitting)onChange(view);}catch(error){onError(error);}}
  const stop=onSnapshot(adminRef(key),snap=>{
    if(snap.metadata.hasPendingWrites||!snap.exists()||snap.data().ownerUid!==managerIdentity()?.uid)return;current=snap.data();
    const wanted=new Set(Object.values(current.people).map(p=>current.eventId+':'+p.ticketKey));
    for(const[path,unsub]of subscriptions)if(!wanted.has(path)){unsub();subscriptions.delete(path);watchedTickets.delete(path);}
    for(const p of Object.values(current.people)){
      const path=current.eventId+':'+p.ticketKey;if(subscriptions.has(path))continue;
      subscriptions.set(path,onSnapshot(ticketRef(current.eventId,p.ticketKey),ticket=>{if(ticket.metadata.hasPendingWrites)return;watchedTickets.set(path,ticket.exists()?ticket.data():null);emit();},error=>{watchedTickets.set(path,null);if(error.code!=='permission-denied')onError(error);}));
    }
    emit();
  },onError);
  return()=>{closed=true;stop();for(const stopTicket of subscriptions.values())stopTicket();subscriptions.clear();};
}
async function confirmedAdminRoot(ref,minimumRevision=0){
  // A leitura transacional consulta o servidor e não reutiliza a visão de um
  // listener que ainda pode estar exibindo a revisão anterior do cadastro.
  const snapshot=await runTransaction(db,tx=>tx.get(ref));
  if(!snapshot.exists()||snapshot.data().revision<minimumRevision)fault('unavailable','Não foi possível confirmar a atualização. Atualize o gerenciador e tente novamente.');
  return snapshot;
}
// Painel privado vinculado à conta do organizador.
const COLLECTION_PANELS='amigos_direto_paineis';
const COLLECTION_ACCOUNTS='amigos_direto_contas';
const accountRef=uid=>doc(db,COLLECTION_ACCOUNTS,uid);
const COLLECTION_LINKS='amigos_direto_links';
const COLLECTION_IDS='amigos_direto_ids';
const panelRef=key=>doc(db,COLLECTION_PANELS,requireKey(key));
const reservationRef=key=>doc(db,COLLECTION_LINKS,key);
const identityRef=id=>doc(db,COLLECTION_IDS,requireEventId(id));
function trackedKeys(root){return{...Object.fromEntries(Object.values(root.people).map(p=>[p.ticketKey,p.id])),...(root.knownTicketKeys||{})};}
function panelPayload(old,events){return{schema:1,ownerUid:managerUid(),events,revision:(old?.revision||0)+1,createdAt:old?.createdAt||serverTimestamp(),updatedAt:serverTimestamp()};}
function panelView(data){return{revision:data?.revision||0,events:Object.entries(data?.events||{}).map(([eventId,value])=>({eventId,adminKey:value.adminKey,addedAt:iso(value.addedAt)}))};}
async function getPanel(key){managerUid();const snap=await getDocFromServer(panelRef(key));if(snap.exists())assertOwner(snap.data());return panelView(snap.exists()?snap.data():null);}
async function attachEvent(input){
  const ref=panelRef(input.panelKey),rootRef=adminRef(input.adminKey);let added=false;
  await runTransaction(db,async tx=>{
    const[rootSnap,panelSnap]=await Promise.all([tx.get(rootRef),tx.get(ref)]);
    if(!rootSnap.exists()||rootSnap.data().eventId!==input.eventId)fault('not-found','Este amigo secreto não foi encontrado.');
    const root=rootSnap.data();if(root.ownerUid&&root.ownerUid!==managerUid())fault('permission-denied','Este amigo secreto já pertence a outra conta.');
    if(panelSnap.exists())assertOwner(panelSnap.data());
    if(!root.ownerUid)tx.update(rootRef,{ownerUid:managerUid()});
    const old=panelSnap.exists()?panelSnap.data():null,events={...(old?.events||{})};
    if(!events[input.eventId]){events[input.eventId]={adminKey:input.adminKey,addedAt:serverTimestamp()};tx.set(ref,panelPayload(old,events));added=true;}
  });return{added,panel:await getPanel(input.panelKey)};
}
async function detachEvent(input){
  const ref=panelRef(input.panelKey);await runTransaction(db,async tx=>{const snap=await tx.get(ref);if(!snap.exists())return;const old=snap.data(),events={...old.events};delete events[input.eventId];tx.set(ref,panelPayload(old,events));});return getPanel(input.panelKey);
}
async function getAccount(){const snap=await getDocFromServer(accountRef(managerUid()));return snap.exists()?snap.data():null;}
function validateProfile(input){
  if(!input||typeof input!=='object')fault('invalid-argument','Preencha seu nome e telefone para concluir o cadastro.');
  const user=managerIdentity(),person=validatePerson({name:input.name,phone:input.phone,wish:''});
  return{name:person.name,phone:person.phone,email:user.email};
}
async function ensureAccount(input){
  const uid=managerUid(),ref=accountRef(uid),key=randomKey();
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(snap.exists())return;
    const profile=validateProfile(input);tx.set(ref,{schema:1,ownerUid:uid,...profile,panelKey:key,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    tx.set(panelRef(key),panelPayload(null,{}));
  });return getAccount();
}
async function importPanel(input){
  const source=panelRef(input.legacyPanelKey),targetKey=requireKey(input.panelKey);let entries=[];
  if(input.legacyPanelKey===targetKey)return getPanel(targetKey);
  await runTransaction(db,async tx=>{
    const snap=await tx.get(source);if(!snap.exists())return;const old=snap.data();
    if(old.ownerUid&&old.ownerUid!==managerUid())fault('permission-denied','O painel antigo já está vinculado a outra conta.');
    if(!old.ownerUid)tx.update(source,{ownerUid:managerUid()});entries=panelView(old).events;
  });
  for(const access of entries){
    try{await attachEvent({...access,panelKey:targetKey});}
    catch(error){if(error.code!=='app/not-found')throw error;}
  }
  return getPanel(targetKey);
}
async function allocateLink(tx,eventId){
  // A reserva imutável do endereço é criada no mesmo commit que o convite.
  for(let attempt=0;attempt<20;attempt++){
    const code=newCode(),key=await ticketId(eventId,code),ref=reservationRef(key),snap=await tx.get(ref);
    if(!snap.exists())return{code,ticketKey:key,reservation:ref};
  }
  fault('resource-exhausted','Não foi possível reservar um link novo. Tente novamente.');
}
function permanentReservation(){return{schema:1,createdAt:serverTimestamp()};}
async function createDirect(input){
  const key=requireKey(input.creationKey||randomKey()),id=(await digest('event:'+key)).slice(0,24),ref=adminRef(key),config=validateSettings(input.settings);
  let created=false;
  await runTransaction(db,async tx=>{
    const[rootSnap,idSnap,panelSnap]=await Promise.all([tx.get(ref),tx.get(identityRef(id)),input.panelKey?tx.get(panelRef(input.panelKey)):Promise.resolve(null)]);
    if(rootSnap.exists()){
      assertOwner(rootSnap.data());
      if(input.panelKey){const old=panelSnap?.exists()?panelSnap.data():null,events={...(old?.events||{})};if(!events[id]){events[id]={adminKey:key,addedAt:serverTimestamp()};tx.set(panelRef(input.panelKey),panelPayload(old,events));}}return;
    }
    if(idSnap.exists())fault('failed-precondition','Este evento foi excluído. Use Criar novo amigo secreto para começar outro.');
    const root={schema:2,ownerUid:managerUid(),eventId:id,settings:config,status:'draft',people:{},restrictions:[],pairs:{},knownTicketKeys:{},logs:{},revision:0,mutationId:'',mutationPersonId:null,mutationAction:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),openedAt:null};
    logAction(root,'evento_criado');tx.set(ref,root);tx.set(identityRef(id),permanentReservation());
    tx.set(doc(db,COLLECTION_OWNERS,id),{eventId:id,adminKey:key,createdAt:serverTimestamp()});tx.set(eventRef(id),publicData(root));
    if(input.panelKey){const old=panelSnap?.exists()?panelSnap.data():null,events={...(old?.events||{}),[id]:{adminKey:key,addedAt:serverTimestamp()}};tx.set(panelRef(input.panelKey),panelPayload(old,events));}created=true;
  });
  const fresh=await confirmedAdminRoot(ref);return{created,adminKey:key,event:await adminView(fresh.data(),key)};
}
function solveFixedPairs(people,restrictions,fixed={}){
  if(people.length<2)return Object.keys(fixed).length?null:{};
  const ids=new Set(people.map(p=>p.id)),blocked=new Set(restrictions.map(pair=>JSON.stringify(pair))),used=new Set();
  for(const[giver,recipient]of Object.entries(fixed)){
    if(!ids.has(giver)||!ids.has(recipient)||giver===recipient||used.has(recipient)||blocked.has(JSON.stringify([giver,recipient])))return null;used.add(recipient);
  }
  if(!Object.keys(fixed).length)return drawPairs(people,restrictions);
  const free=people.filter(p=>!Object.hasOwn(fixed,p.id)),available=people.filter(p=>!used.has(p.id));
  const options=new Map(free.map(p=>[p.id,shuffle(available.filter(q=>q.id!==p.id&&!blocked.has(JSON.stringify([p.id,q.id]))).map(q=>q.id))]));
  const owners=new Map();function augment(id,visited){for(const recipient of options.get(id)){if(visited.has(recipient))continue;visited.add(recipient);if(!owners.has(recipient)||augment(owners.get(recipient),visited)){owners.set(recipient,id);return true;}}return false;}
  for(const p of shuffle(free).sort((a,b)=>options.get(a.id).length-options.get(b.id).length))if(!augment(p.id,new Set()))return null;
  return{...fixed,...Object.fromEntries([...owners].map(([recipient,giver])=>[giver,recipient]))};
}
async function managerMutation(action,input){
  const key=requireKey(input.adminKey),id=requireEventId(input.eventId),ref=adminRef(key);
  const expectedRevision=await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(!snap.exists()||snap.data().eventId!==id)fault('not-found','Amigo secreto não encontrado.');
    const root=snap.data();assertOwner(root);if(root.status==='deleting')fault('failed-precondition','Este evento está sendo excluído. Conclua a exclusão antes de continuar.');
    const wasOpen=root.status==='open',changes=[],reservations=[],known=trackedKeys(root);root.knownTicketKeys=known;
    // Lê todas as revelações antes de mudar a lista. A transação verifica novas
    // revelações concorrentes e as regras impedem trocar destinatários já vistos.
    const needsTickets=wasOpen||['rotateCode','removeParticipant','editParticipant','openDraw'].includes(action);
    const currentTickets=new Map();
    if(needsTickets){const people=Object.values(root.people),snapshots=await Promise.all(people.map(p=>tx.get(ticketRef(id,p.ticketKey))));people.forEach((p,i)=>currentTickets.set(p.id,snapshots[i].exists()?snapshots[i].data():null));}
    let recalculate=false,refreshTickets=false;
    if(action==='saveSettings'){root.settings=validateSettings(input.settings);logAction(root,'detalhes_atualizados');}
    if(action==='addParticipant'){
      const data=validatePerson(input.person),people=Object.values(root.people);if(people.length>=MAX_PEOPLE)fault('resource-exhausted','O limite é de 100 participantes por evento.');
      if(people.some(p=>nameKey(p.name)===nameKey(data.name)))fault('already-exists','Esse nome já está na lista. Acrescente um sobrenome.');
      const link=await allocateLink(tx,id);let personId;do{personId=hexId();}while(root.people[personId]);
      const person={id:personId,...data,code:link.code,ticketKey:link.ticketKey,addedAt:serverTimestamp(),invitationOpenedAt:null};root.people[personId]=person;known[person.ticketKey]=personId;
      reservations.push(link.reservation);recalculate=wasOpen;refreshTickets=wasOpen;if(!wasOpen)changes.push({ref:ticketRef(id,person.ticketKey),type:'set',data:makeTicket(root,person)});logAction(root,'participante_cadastrado',personId);
    }
    if(['editParticipant','removeParticipant','rotateCode','recordInvitation'].includes(action)){
      const person=root.people[input.personId];if(!person)fault('not-found','Participante não encontrado.');
      if(action==='editParticipant'){
        const data=validatePerson(input.person);if(Object.values(root.people).some(p=>p.id!==person.id&&nameKey(p.name)===nameKey(data.name)))fault('already-exists','Esse nome já está na lista.');
        Object.assign(person,data);refreshTickets=true;logAction(root,'participante_atualizado',person.id);
      }
      if(action==='removeParticipant'){
        const fixedIncoming=Object.entries(root.pairs).some(([giver,recipient])=>giver!==person.id&&recipient===person.id&&currentTickets.get(giver)?.revealedAt);
        if(fixedIncoming)fault('failed-precondition','Não é possível excluir esta pessoa: alguém já recebeu esse nome. A exclusão mudaria um resultado revelado.');
        const keys=Object.entries(known).filter(([,pid])=>pid===person.id).map(([key])=>key);
        const oldReservations=await Promise.all(keys.map(key=>tx.get(reservationRef(key))));
        keys.forEach((key,i)=>{if(!oldReservations[i].exists())reservations.push(reservationRef(key));changes.push({ref:ticketRef(id,key),type:'delete'});delete known[key];});
        delete root.people[person.id];root.restrictions=root.restrictions.filter(p=>p.from!==person.id&&p.to!==person.id);recalculate=wasOpen;refreshTickets=true;logAction(root,'participante_removido',person.id);
      }
      if(action==='rotateCode'){
        const oldKey=person.ticketKey,oldTicket=currentTickets.get(person.id),[link,oldReservation]=await Promise.all([allocateLink(tx,id),tx.get(reservationRef(oldKey))]);
        reservations.push(link.reservation);if(!oldReservation.exists())reservations.push(reservationRef(oldKey));
        changes.push({ref:ticketRef(id,oldKey),type:'delete'});delete known[oldKey];person.code=link.code;person.ticketKey=link.ticketKey;person.invitationOpenedAt=null;known[link.ticketKey]=person.id;
        const next=makeTicket(root,person,wasOpen?'ready':'draft');next.revealedAt=oldTicket?.revealedAt||null;changes.push({ref:ticketRef(id,link.ticketKey),type:'set',data:next});logAction(root,'codigo_substituido',person.id);
      }
      if(action==='recordInvitation'){person.invitationOpenedAt=serverTimestamp();logAction(root,'convite_preparado_whatsapp',person.id);}
    }
    if(action==='saveRestrictions'){
      if(!Array.isArray(input.restrictions)||input.restrictions.length>2000)fault('invalid-argument','Regras inválidas.');const seen=new Set();
      root.restrictions=input.restrictions.map(pair=>{if(!Array.isArray(pair)||pair.length!==2||!root.people[pair[0]]||!root.people[pair[1]]||pair[0]===pair[1]||seen.has(JSON.stringify(pair)))fault('invalid-argument','Combinação proibida inválida.');seen.add(JSON.stringify(pair));return{from:pair[0],to:pair[1]};});
      recalculate=wasOpen;refreshTickets=wasOpen;logAction(root,'regras_atualizadas');
    }
    if(action==='openDraw'){if(wasOpen)return root.revision;if(Object.keys(root.people).length<2)fault('failed-precondition','Cadastre pelo menos duas pessoas.');recalculate=true;refreshTickets=true;logAction(root,'sorteio_liberado');}
    if(recalculate){
      const fixed=Object.fromEntries(Object.values(root.people).filter(p=>currentTickets.get(p.id)?.revealedAt).map(p=>[p.id,currentTickets.get(p.id).recipientId]));
      const pairs=solveFixedPairs(Object.values(root.people),root.restrictions.map(p=>[p.from,p.to]),fixed);
      if(pairs===null)fault('failed-precondition','Esta alteração mudaria um resultado já revelado ou impediria um sorteio completo. Os resultados foram preservados.');
      root.pairs=pairs;root.status=Object.keys(root.people).length>=2?'open':'draft';root.openedAt=root.status==='open'?(root.openedAt||serverTimestamp()):null;
    }
    if(refreshTickets){
      for(const person of Object.values(root.people)){
        const old=currentTickets.get(person.id),next=makeTicket(root,person,root.status==='open'?'ready':'draft');
        if(old){next.createdAt=old.createdAt;next.revealedAt=old.revealedAt;}
        changes.push({ref:ticketRef(id,person.ticketKey),type:'set',data:next});
      }
    }
    for(const reservation of reservations)tx.set(reservation,permanentReservation());
    tx.set(ref,root);tx.set(eventRef(id),publicData(root));
    for(const change of changes){if(change.type==='delete')tx.delete(change.ref);else tx.set(change.ref,change.data);}
    return root.revision;
  });
  const fresh=await confirmedAdminRoot(ref,expectedRevision);return adminView(fresh.data(),key);
}
async function deleteEvent(input){
  const ref=adminRef(input.adminKey),id=requireEventId(input.eventId),pRef=input.panelKey?panelRef(input.panelKey):null;
  await runTransaction(db,async tx=>{
    const[rootSnap,panelSnap,idSnap]=await Promise.all([tx.get(ref),pRef?tx.get(pRef):Promise.resolve(null),tx.get(identityRef(id))]);
    const old=panelSnap?.exists()?panelSnap.data():null,events={...(old?.events||{})};delete events[id];
    if(!rootSnap.exists()){if(pRef&&panelSnap?.exists())tx.set(pRef,panelPayload(old,events));return;}
    const root=rootSnap.data();assertOwner(root);if(root.eventId!==id)fault('permission-denied','Acesso inválido ao evento.');
    const keys=Object.keys(trackedKeys(root));if(keys.length>400)fault('failed-precondition','Há muitos convites antigos neste evento. A exclusão precisa ser concluída pelo administrador do projeto Firebase.');
    if(!idSnap.exists())tx.set(identityRef(id),permanentReservation());
    for(const key of keys)tx.delete(ticketRef(id,key));
    tx.delete(eventRef(id));tx.delete(doc(db,COLLECTION_OWNERS,id));tx.delete(ref);if(pRef)tx.set(pRef,panelPayload(old,events));
  });return{deleted:true};
}

async function directApi(action,input={}){
  try{
    if(!['getPublic','enter','reveal'].includes(action))managerUid();
    if(action==='getAccount')return getAccount();
    if(action==='ensureAccount')return ensureAccount(input.profile);
    if(action==='importPanel')return importPanel(input);
    if(action==='createEvent')return await createDirect(input);
    if(action==='getPanel')return getPanel(input.panelKey);
    if(action==='attachEvent')return attachEvent(input);
    if(action==='detachEvent')return detachEvent(input);
    if(action==='deleteEvent')return deleteEvent(input);
    const id=requireEventId(input.eventId);
    if(action==='getPublic'){const snapshot=await getDocFromServer(eventRef(id));if(!snapshot.exists())fault('not-found','Evento não encontrado. Confira o link do convite.');return publicView(snapshot.data());}
    if(action==='getAdmin'){const snapshot=await confirmedAdminRoot(adminRef(input.adminKey));if(!snapshot.exists()||snapshot.data().eventId!==id)fault('not-found','Evento não encontrado nesta versão. Abra o link privado completo ou crie um novo evento.');assertOwner(snapshot.data());return adminView(snapshot.data(),input.adminKey,true);}
    if(action==='enter'||action==='reveal'){
      const key=await ticketId(id,input.code),ref=ticketRef(id,key);
      if(action==='enter'){
        const[snapshot,publicSnap]=await Promise.all([getDocFromServer(ref),getDocFromServer(eventRef(id))]);
        if(!snapshot.exists()||snapshot.data().state==='revoked')fault('permission-denied','Código não reconhecido. Confira o convite recebido.');
        return{event:publicView(publicSnap.data()),person:{id:snapshot.data().personId,name:snapshot.data().personName,revealedAt:iso(snapshot.data().revealedAt)}};
      }
      let publicEvent,completedSnapshot=null;
      try{
        publicEvent=await runTransaction(db,async tx=>{
          const[snapshot,publicSnap]=await Promise.all([tx.get(ref),tx.get(eventRef(id))]);
          if(!snapshot.exists()||snapshot.data().state==='revoked')fault('permission-denied','Código não reconhecido. Confira o convite recebido.');
          if(!publicSnap.exists()||publicSnap.data().status!=='open'||snapshot.data().state!=='ready')fault('failed-precondition','O organizador ainda não liberou o sorteio.');
          if(!snapshot.data().revealedAt)tx.update(ref,{revealedAt:serverTimestamp()});return publicView(publicSnap.data());
        });
      }catch(error){
        // Em acessos simultâneos, a regra pode recusar a segunda gravação da
        // data antes da repetição automática. Releia o resultado já confirmado.
        if(error.code!=='permission-denied')throw error;
        const[latest,publicSnap]=await Promise.all([getDocFromServer(ref),getDocFromServer(eventRef(id))]);
        if(!latest.exists()||latest.data().state!=='ready'||!latest.data().revealedAt||!publicSnap.exists()||publicSnap.data().status!=='open')throw error;
        completedSnapshot=latest;publicEvent=publicView(publicSnap.data());
      }
      const result=(completedSnapshot||await getDocFromServer(ref)).data();return{giverName:result.personName,recipient:{name:result.recipientName,wish:result.recipientWish},revealedAt:iso(result.revealedAt),event:publicEvent};
    }
    if(!['saveSettings','addParticipant','editParticipant','removeParticipant','saveRestrictions','openDraw','recordInvitation','rotateCode'].includes(action))fault('invalid-argument','Operação desconhecida.');
    return await managerMutation(action,input);
  }catch(error){
    if(['enter','reveal'].includes(action)&&error.code==='permission-denied')fault('permission-denied','Código inválido ou substituído. Confira o convite mais recente.');
    throw error;
  }
}

