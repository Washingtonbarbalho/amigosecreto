const PANEL_STORAGE='entre-amigos.painel-v4',LEGACY_STORAGE='entre-amigos.firestore-acesso-v2';
const RULES_TEXT=__FIRESTORE_RULES_TEXT__;
let panelKey='',ready=false,busy=false,event=null,adminKey='',editingEventId=null,editingPersonId=null,creationKey=null;
let stopPanel=null,stopActive=null,pendingConfirm=null;
const accesses=new Map(),cards=new Map(),rootStops=new Map();
function panelLink(){const url=new URL(location.href);url.hash=new URLSearchParams({painel:panelKey}).toString();return url.href;}
function savePanelAccess(){putLocal(PANEL_STORAGE,{key:panelKey});history.replaceState(null,'',panelLink());$('panelLink').value=panelLink();}
function cardData(value){return{id:value.id||value.eventId,settings:value.settings,status:value.status,participantCount:value.participantCount??Object.keys(value.people||{}).length,revision:value.revision||0,createdAt:iso(value.createdAt)};}
function updateCard(value){const next=cardData(value),old=cards.get(next.id);if(!old||next.revision>=old.revision)cards.set(next.id,next);renderCards();}
function button(text,handler,classes=''){const result=el('button','btn '+classes,text);result.type='button';result.addEventListener('click',handler);result.dataset.action='';return result;}
function closeDialog(id){if($(id).open)$(id).close();}
function closeMembers(){closeDialog('membersDialog');if(stopActive){stopActive();stopActive=null;}event=null;adminKey='';editingPersonId=null;$('personForm').reset();$('peopleList').replaceChildren();}
function lockControls(){
  $('newEvent').disabled=busy||!ready;$('eventFields').disabled=busy;$('personFields').disabled=busy;
  $('rulesFields').disabled=busy||!event||event.people.length<2;
  for(const b of document.querySelectorAll('[data-action]'))b.disabled=busy||!ready;
  if(event)for(const b of document.querySelectorAll('[data-share-link]'))b.disabled=busy||event.people.length<2;
  $('eventSubmit').textContent=busy?'Salvando…':editingEventId?'Salvar e ver membros':'Salvar e adicionar membros';
  $('personSubmit').textContent=busy?'Salvando…':editingPersonId?'Salvar alteração':'Cadastrar participante';
}
async function task(operation){
  if(busy)return false;busy=true;lockControls();
  try{await operation();status('Salvo no Firestore às '+new Date().toLocaleTimeString('pt-BR'));return true;}
  catch(error){toast(errorMessage(error),true);status('Não foi possível concluir',true);if(error.code==='permission-denied')$('setupPanel').hidden=false;return false;}
  finally{busy=false;lockControls();}
}
function confirmAction(title,text,label,operation){$('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirmProceed').textContent=label;pendingConfirm=operation;$('confirmDialog').showModal();$('confirmCancel').focus();}
$('confirmCancel').addEventListener('click',()=>{pendingConfirm=null;closeDialog('confirmDialog');});
$('confirmDialog').addEventListener('cancel',()=>{pendingConfirm=null;});
$('confirmProceed').addEventListener('click',()=>{const operation=pendingConfirm;pendingConfirm=null;closeDialog('confirmDialog');if(operation)task(operation);});
function renderCards(){
  $('eventsGrid').replaceChildren();const list=[...cards.values()].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')||a.id.localeCompare(b.id));
  $('emptyEvents').hidden=!ready||list.length>0||accesses.size>0;
  for(const item of list){
    const card=el('article','card event-card');card.dataset.eventId=item.id;
    const top=el('div','card-title');top.append(el('span','pill',item.status==='open'?'Sorteio disponível':'Em cadastro'),el('span','event-card-number',item.participantCount+(item.participantCount===1?' participante':' participantes')));
    card.append(top,el('h2','',item.settings.name));const meta=el('div','event-card-meta');meta.append(el('span','','🎁 Mínimo: '+money(item.settings.minCents)),el('span','','📅 '+dateLabel(item.settings.date)+(item.settings.time?' · '+item.settings.time:'')));
    if(item.settings.location)meta.append(el('span','','📍 '+item.settings.location));card.append(meta);
    const actions=el('div','event-card-actions');actions.append(button('Participantes',()=>openMembers(item.id),'primary'),button('Editar',()=>openEvent(item.id)),button('Excluir',()=>confirmDeleteEvent(item.id),'danger'));
    card.append(actions);$('eventsGrid').append(card);
  }
  lockControls();
}
function watchRoot(access){
  if(rootStops.has(access.eventId))return;
  rootStops.set(access.eventId,onSnapshot(adminRef(access.adminKey),snapshot=>{
    if(snapshot.metadata.hasPendingWrites)return;
    if(!snapshot.exists()){
      if(snapshot.metadata.fromCache)return;cards.delete(access.eventId);if(event?.id===access.eventId)closeMembers();renderCards();
      if(accesses.has(access.eventId))api('detachEvent',{panelKey,eventId:access.eventId}).catch(()=>{});return;
    }
    updateCard(snapshot.data());
  },error=>status(errorMessage(error),true)));
}
function applyPanel(view){
  const wanted=new Set(view.events.map(x=>x.eventId));
  for(const[id,stop]of rootStops)if(!wanted.has(id)){stop();rootStops.delete(id);cards.delete(id);accesses.delete(id);}
  for(const access of view.events){accesses.set(access.eventId,access);watchRoot(access);}renderCards();
}
function beginPanelWatch(){if(stopPanel)stopPanel();stopPanel=onSnapshot(panelRef(panelKey),snapshot=>{if(snapshot.metadata.hasPendingWrites)return;applyPanel(panelView(snapshot.exists()?snapshot.data():null));},error=>{ready=false;$('setupPanel').hidden=false;status(errorMessage(error),true);lockControls();});}
function getSettings(){return{name:$('eventName').value.trim(),minCents:Math.round(Number($('minimum').value)*100),date:$('eventDate').value,time:$('eventTime').value,location:$('eventLocation').value.trim(),notes:$('eventNotes').value.trim(),participantUrl:$('participantUrl').value.trim()};}
function fillSettings(settings){$('eventName').value=settings.name;$('minimum').value=(settings.minCents/100).toFixed(2);$('eventDate').value=settings.date;$('eventTime').value=settings.time;$('eventLocation').value=settings.location;$('eventNotes').value=settings.notes;$('participantUrl').value=settings.participantUrl;}
async function openEvent(id=null){
  if(busy||!ready)return;editingEventId=id;creationKey=id?null:randomKey();$('eventForm').reset();$('participantUrl').value=new URL('participante.html',location.href).href;
  if(id){const access=accesses.get(id);if(!access)return;const ok=await task(async()=>{const current=await api('getAdmin',{eventId:id,adminKey:access.adminKey});fillSettings(current.settings);$('editingDrawNote').hidden=current.status!=='open';});if(!ok)return;}
  else $('editingDrawNote').hidden=true;
  $('eventDialogTitle').textContent=id?'Editar amigo secreto':'Criar amigo secreto';lockControls();$('eventDialog').showModal();$('eventName').focus();
}
function clearPersonForm(){editingPersonId=null;$('personForm').reset();$('personFormTitle').textContent='Adicionar participante';$('cancelEdit').hidden=true;lockControls();}
function acceptEvent(view){if(event&&view.id===event.id&&view.revision>=event.revision){event=view;renderMembers();}updateCard(view);}
async function openMembers(id,provided=null){
  const access=accesses.get(id);if(!access)return;closeMembers();adminKey=access.adminKey;
  if(provided)event=provided;else{const ok=await task(async()=>{event=await api('getAdmin',{eventId:id,adminKey});});if(!ok)return;}
  clearPersonForm();renderMembers();$('membersDialog').showModal();
  stopActive=observeAdmin(adminKey,view=>{if(!event||event.id!==view.id||view.revision<event.revision)return;acceptEvent(view);},error=>status(errorMessage(error),true));
}
function managerApi(action,payload={}){if(!event)fault('failed-precondition','Abra um amigo secreto primeiro.');return api(action,{eventId:event.id,adminKey,...payload});}
function renderMembers(){
  if(!event)return;$('membersEventName').textContent=event.settings.name;$('eventState').textContent=event.status==='open'?'Sorteio disponível':event.people.length>=2?'Pronto para convidar':'Cadastre pelo menos 2 pessoas';$('peopleCount').textContent=event.people.length+' / 100';$('emptyPeople').hidden=event.people.length>0;$('peopleList').replaceChildren();
  $('membersHint').textContent=event.status==='open'?'Você pode editar os cadastros. Alterações que mudariam um resultado já revelado serão bloqueadas.':'Cadastre a turma. Com pelo menos duas pessoas, compartilhar o primeiro convite prepara o sorteio automaticamente.';
  for(const person of event.people){
    const card=el('div','person');card.dataset.personId=person.id;const top=el('div','person-top'),info=el('div');info.append(el('div','person-name',person.name),el('div','person-meta','WhatsApp: +'+person.phone));if(person.wish)info.append(el('div','person-meta','Dica: '+person.wish));
    top.append(info,el('span','person-status'+(person.revealedAt?' done':''),person.revealedAt?'Já revelou':person.invitationOpenedAt?'Convite preparado':'Link individual criado'));card.append(top);
    const actions=el('div','person-actions'),wa=button('WhatsApp',()=>invite(person),'primary small'),copy=button('Copiar link',()=>copyInvitation(person),'small');wa.dataset.shareLink='';copy.dataset.shareLink='';actions.append(wa,copy);
    actions.append(button('Editar',()=>{editingPersonId=person.id;$('personName').value=person.name;$('personPhone').value=person.phone;$('personWish').value=person.wish;$('personFormTitle').textContent='Editar participante';$('cancelEdit').hidden=false;lockControls();$('personName').focus();},'small'));
    actions.append(button('Excluir',()=>confirmAction('Excluir participante?',person.name+' sairá deste amigo secreto e seu link deixará de funcionar. A ação será bloqueada se mudar um resultado já revelado.','Excluir participante',async()=>{acceptEvent(await managerApi('removeParticipant',{personId:person.id}));clearPersonForm();toast('Participante e link excluídos.');}),'small danger'));
    actions.append(button('Gerar novo link',()=>confirmAction('Substituir o link?', 'O link atual de '+person.name+' deixará de funcionar. O nome sorteado e a data original serão mantidos.','Gerar novo link',async()=>{acceptEvent(await managerApi('rotateCode',{personId:person.id}));$('personalLinkBox').hidden=true;$('whatsappFallback').hidden=true;toast('Novo link criado. O anterior foi excluído.');}),'small'));card.append(actions);$('peopleList').append(card);
  }
  const revealed=event.people.filter(p=>p.revealedAt).length;$('revealedCount').textContent=revealed+' de '+event.people.length;$('progressFill').style.width=(event.people.length?revealed/event.people.length*100:0)+'%';$('progress').setAttribute('aria-valuenow',revealed);$('progress').setAttribute('aria-valuemax',event.people.length);
  for(const select of [$('ruleFrom'),$('ruleTo')]){const old=select.value;select.replaceChildren(new Option('Selecione',''));event.people.forEach(p=>select.add(new Option(p.name,p.id)));if(event.people.some(p=>p.id===old))select.value=old;}
  $('rulesList').replaceChildren();event.restrictions.forEach((pair,index)=>{const from=event.people.find(p=>p.id===pair[0]),to=event.people.find(p=>p.id===pair[1]);if(!from||!to)return;const row=el('div','rule-row');row.append(el('span','',from.name+' não tira '+to.name),button('Remover',()=>task(async()=>acceptEvent(await managerApi('saveRestrictions',{restrictions:event.restrictions.filter((_,i)=>i!==index)}))),'small'));$('rulesList').append(row);});
  const labels={evento_criado:'Evento criado',detalhes_atualizados:'Informações atualizadas',participante_cadastrado:'Participante cadastrado',participante_atualizado:'Participante editado',participante_removido:'Participante excluído',codigo_substituido:'Link substituído',convite_preparado_whatsapp:'Convite preparado',sorteio_liberado:'Sorteio liberado',regras_atualizadas:'Regras atualizadas',resultado_revelado:'Resultado revelado'};
  $('auditList').replaceChildren();for(const item of [...event.audit].reverse().slice(0,25)){const li=el('li'),p=event.people.find(p=>p.id===item.personId);li.append(el('strong','',(labels[item.action]||item.action)+(p?' · '+p.name:'')),document.createTextNode(timeLabel(item.at)));$('auditList').append(li);}lockControls();
}
function personalLink(person){const url=new URL(event.settings.participantUrl);url.searchParams.set('evento',event.id);url.hash=new URLSearchParams({convite:person.code.replace(/-/g,'')}).toString();return url.href;}
function invitationMessage(person){const s=event.settings,lines=['🎁 '+s.name,'','Olá, '+person.name+'! Toque no seu link pessoal para descobrir quem você vai presentear:',personalLink(person),'','💰 Valor mínimo: '+money(s.minCents)];if(s.date)lines.push('📅 '+dateLabel(s.date)+(s.time?' às '+s.time:''));if(s.location)lines.push('📍 '+s.location);if(s.notes)lines.push('📝 '+s.notes);lines.push('','Seu link é pessoal. Guarde para consultar o mesmo resultado depois.');return lines.join('\n');}
async function prepareInvitation(personId){let fresh=await managerApi('getAdmin');if(fresh.people.length<2)fault('failed-precondition','Cadastre pelo menos duas pessoas.');event=fresh;if(event.status!=='open')event=await managerApi('openDraw');acceptEvent(await managerApi('recordInvitation',{personId}));const person=event.people.find(p=>p.id===personId);if(!person)fault('not-found','Participante não encontrado.');return person;}
async function copyInvitation(person){await task(async()=>{const p=await prepareInvitation(person.id),url=personalLink(p);if(await copyText(url)){toast('Link pessoal de '+p.name+' copiado.');$('personalLinkBox').hidden=true;}else{$('personalLinkBox').hidden=false;$('lastPersonalLinkLabel').textContent='Link de '+p.name;$('lastPersonalLink').value=url;$('lastPersonalLink').select();toast('Selecione e copie o link exibido.');}});}
async function invite(person){if(busy)return;const popup=window.open('about:blank','_blank');if(popup)popup.opener=null;await task(async()=>{try{const p=await prepareInvitation(person.id),url='https://wa.me/'+p.phone+'?text='+encodeURIComponent(invitationMessage(p));if(popup)popup.location.replace(url);else{$('whatsappFallback').href=url;$('whatsappFallback').hidden=false;toast('Toque em Abrir convite no WhatsApp.');}}catch(error){if(popup)popup.close();throw error;}});}
function confirmDeleteEvent(id){const item=cards.get(id),access=accesses.get(id);if(!item||!access)return;confirmAction('Excluir amigo secreto?', '“'+item.settings.name+'” será excluído com seus participantes e convites. Todos os links desse evento deixarão de funcionar. Essa ação não pode ser desfeita.','Excluir evento',async()=>{await api('deleteEvent',{eventId:id,adminKey:access.adminKey,panelKey});if(event?.id===id)closeMembers();cards.delete(id);renderCards();toast('Amigo secreto e participantes excluídos.');});}
$('eventForm').addEventListener('submit',e=>{e.preventDefault();if(!$('eventForm').reportValidity())return;task(async()=>{let saved,key;if(editingEventId){const access=accesses.get(editingEventId);key=access.adminKey;saved=await api('saveSettings',{eventId:editingEventId,adminKey:key,settings:getSettings()});}else{const result=await api('createEvent',{settings:getSettings(),creationKey,panelKey});saved=result.event;key=result.adminKey;}accesses.set(saved.id,{eventId:saved.id,adminKey:key});updateCard(saved);watchRoot(accesses.get(saved.id));closeDialog('eventDialog');await openMembers(saved.id,saved);toast('Amigo secreto salvo. Adicione os membros.');});});
$('personForm').addEventListener('submit',e=>{e.preventDefault();if(!$('personForm').reportValidity())return;task(async()=>{const person={name:$('personName').value,phone:$('personPhone').value,wish:$('personWish').value};acceptEvent(await managerApi(editingPersonId?'editParticipant':'addParticipant',{personId:editingPersonId,person}));clearPersonForm();$('personName').focus();toast('Participante salvo com seu link exclusivo.');});});
$('ruleForm').addEventListener('submit',e=>{e.preventDefault();const from=$('ruleFrom').value,to=$('ruleTo').value;if(!from||!to)return;if(from===to){toast('Ninguém tira o próprio nome. Essa regra já é automática.');return;}task(async()=>{const restrictions=event.restrictions.map(p=>[...p]),extra=[[from,to]];if($('mutualRule').checked)extra.push([to,from]);for(const pair of extra)if(!restrictions.some(p=>p[0]===pair[0]&&p[1]===pair[1]))restrictions.push(pair);acceptEvent(await managerApi('saveRestrictions',{restrictions}));});});
$('cancelEdit').addEventListener('click',clearPersonForm);$('newEvent').addEventListener('click',()=>openEvent());$('editActiveEvent').addEventListener('click',()=>{const id=event?.id;if(id){closeMembers();openEvent(id);}});$('finishMembers').addEventListener('click',()=>{if(!busy)closeMembers();});$('refreshMembers').addEventListener('click',()=>task(async()=>acceptEvent(await managerApi('getAdmin'))));
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{if(busy)return;if(b.dataset.close==='membersDialog')closeMembers();else closeDialog(b.dataset.close);}));
$('membersDialog').addEventListener('cancel',e=>{if(busy){e.preventDefault();return;}closeMembers();});$('eventDialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});
async function copyPanel(){if(await copyText(panelLink()))toast('Link privado do painel copiado. Guarde com você.');else{$('panelLink').select();toast('Copie o link exibido na seção de acesso.');}}
$('copyPanelLink').addEventListener('click',copyPanel);$('copyPanelLinkAgain').addEventListener('click',copyPanel);
$('copyRules').addEventListener('click',async()=>{if(await copyText(RULES_TEXT))toast('Regras copiadas. Cole e publique na aba Regras do Firestore.');else{$('rulesFallback').value=RULES_TEXT;$('rulesFallback').hidden=false;$('rulesFallback').select();}});
$('retrySetup').addEventListener('click',()=>boot());
async function boot(){
  ready=false;lockControls();const hash=new URLSearchParams(location.hash.slice(1)),stored=getLocal(PANEL_STORAGE),legacy=hash.has('evento')?{eventId:hash.get('evento'),adminKey:hash.get('chave')}:getLocal(LEGACY_STORAGE);
  if(legacy&&/^[a-f0-9]{24}$/.test(legacy.eventId||'')&&/^[A-Za-z0-9_-]{43}$/.test(legacy.adminKey||''))putLocal(LEGACY_STORAGE,legacy);
  const fallback=new URL('gerenciador-anterior.html',location.href);if(legacy?.eventId&&legacy?.adminKey)fallback.hash=new URLSearchParams({evento:legacy.eventId,chave:legacy.adminKey}).toString();$('legacyFallback').href=fallback.href;
  panelKey=hash.get('painel')||stored?.key||randomKey();if(!/^[A-Za-z0-9_-]{43}$/.test(panelKey)){showBootError('O link do painel está incompleto. Abra o link privado completo.');return;}savePanelAccess();
  try{
    status('Abrindo seu painel no Firestore…');let view=await api('getPanel',{panelKey});
    if(legacy&&/^[a-f0-9]{24}$/.test(legacy.eventId||'')&&/^[A-Za-z0-9_-]{43}$/.test(legacy.adminKey||'')){
      try{const result=await api('attachEvent',{panelKey,...legacy});view=result.panel;removeLocal(LEGACY_STORAGE);}catch(error){if(error.code==='permission-denied')throw error;toast('O link antigo não encontrou um evento ativo. Seus outros eventos permanecem no painel.');}
    }
    ready=true;$('setupPanel').hidden=true;$('bootError').hidden=true;applyPanel(view);beginPanelWatch();status('Painel salvo no Firestore.');lockControls();
  }catch(error){status(errorMessage(error),true);$('setupPanel').hidden=error.code!=='permission-denied';if(error.code!=='permission-denied')showBootError(errorMessage(error));renderCards();}
}
boot();window.addEventListener('pagehide',()=>{if(stopPanel)stopPanel();if(stopActive)stopActive();for(const stop of rootStops.values())stop();});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
