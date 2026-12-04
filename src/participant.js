const eventId=new URLSearchParams(location.search).get('evento');
const personalToken=new URLSearchParams(location.hash.slice(1)).get('convite')||'';
let event=null,person=null,personalCode='',busy=false,stopEvent=null,stopTicket=null;
function metadata(){
  $('eventTitle').textContent=event.settings.name;$('minimumLabel').textContent='Mínimo: '+money(event.settings.minCents);
  $('dateLabel').textContent=dateLabel(event.settings.date)+(event.settings.time?' · '+event.settings.time:'');
  $('eventLocation').textContent=[event.settings.location,event.settings.notes].filter(Boolean).join('\n');
  $('phaseBadge').textContent=event.status==='open'?'Pronto para sortear':event.participantCount<2?'Falta mais uma pessoa':'Convite disponível';
  if(person&&$('resultPanel').hidden)sealed();
}
function clearResult(){$('resultPanel').hidden=true;$('recipientName').textContent='';$('recipientWish').textContent='';$('revealedAt').textContent='';}
function sealed(){
  clearResult();$('sealedPanel').hidden=false;$('closedNote').hidden=event.status==='open';
  $('closedNote').textContent=event.participantCount<2?'Este amigo secreto precisa de pelo menos duas pessoas. Peça ao organizador para cadastrar mais alguém.':'Peça ao organizador para reenviar seu convite pelo gerenciador. O novo link já prepara o acesso ao sorteio.';
  $('revealButton').disabled=event.status!=='open'||busy;
  $('revealButton').textContent=person&&person.revealedAt?'Ver meu resultado':'Sortear meu amigo secreto';
  $('actionHint').textContent=person&&person.revealedAt?'Seu resultado já está registrado. Você pode consultá-lo novamente.':'Seu convite está confirmado. Toque no botão para descobrir.';
}
function displayResult(result){
  person.revealedAt=result.revealedAt;event=result.event;
  $('recipientName').textContent=result.recipient.name;$('recipientWish').textContent=result.recipient.wish?'Dica de presente: '+result.recipient.wish:'';
  $('recipientWish').hidden=!result.recipient.wish;$('sealedPanel').hidden=true;$('resultPanel').hidden=false;
  $('revealedAt').textContent='Registrado em '+timeLabel(result.revealedAt);$('phaseBadge').textContent='Resultado salvo';
  $('actionHint').textContent='Este é o seu amigo secreto. O resultado permanece o mesmo.';
}
function logout(){
  if(stopTicket){stopTicket();stopTicket=null;}personalCode='';person=null;clearResult();$('authenticated').hidden=true;$('codeForm').hidden=false;$('personalCode').value='';$('accessError').hidden=true;
  $('personalNotice').textContent='Resultado oculto. Guarde seu link pessoal para consultar novamente.';
  $('retryPersonal').hidden=!personalToken;$('legacyAccess').hidden=!!personalToken;
  if(personalToken)$('retryPersonal').focus();else $('legacyAccess').focus();
}
async function action(button,fn,automatic=false){
  if(busy)return;busy=true;button.disabled=true;const old=button.textContent;button.textContent='Abrindo…';$('accessError').hidden=true;
  try{await fn();status('Dados consultados no Firestore.');}
  catch(error){
    $('accessError').textContent=automatic&&error.code==='app/permission-denied'?'Este link pessoal é inválido ou foi substituído. Peça ao organizador um novo convite.':errorMessage(error);
    $('accessError').hidden=false;status('Não foi possível abrir o convite',true);
  }finally{
    busy=false;button.textContent=old;button.disabled=false;$('revealButton').disabled=!event||event.status!=='open';$('personalLoading').hidden=true;
    if(!person){$('codeForm').hidden=false;$('retryPersonal').hidden=!personalToken;$('legacyAccess').hidden=!!personalToken;}
  }
}
function revokeAccess(){
  if(stopTicket){stopTicket();stopTicket=null;}personalCode='';person=null;clearResult();$('authenticated').hidden=true;$('codeForm').hidden=false;$('retryPersonal').hidden=true;$('legacyAccess').hidden=true;
  $('personalNotice').textContent='Este convite foi excluído ou substituído. Peça um novo link ao organizador.';$('accessError').textContent='Este link não está mais disponível.';$('accessError').hidden=false;
}
async function watchMyTicket(){
  if(stopTicket)stopTicket();const key=await ticketId(eventId,personalCode);
  stopTicket=onSnapshot(ticketRef(eventId,key),snapshot=>{
    if(snapshot.metadata.hasPendingWrites||busy)return;if(!snapshot.exists()){if(!snapshot.metadata.fromCache)revokeAccess();return;}
    const data=snapshot.data();if(data.state==='revoked'){revokeAccess();return;}if(!person)return;
    person.name=data.personName;person.revealedAt=iso(data.revealedAt);$('welcomeName').textContent='Olá, '+person.name+'!';
    if(person.revealedAt)displayResult({giverName:data.personName,recipient:{name:data.recipientName,wish:data.recipientWish},revealedAt:person.revealedAt,event});
  },()=>revokeAccess());
}
async function authenticate(code,automatic=false){
  $('personalLoading').hidden=!automatic;if(automatic)$('codeForm').hidden=true;
  await action(automatic?$('retryPersonal'):$('enterButton'),async()=>{
    const access=await api('enter',{eventId,code});event=access.event;person=access.person;personalCode=code;
    $('personalCode').value='';$('codeForm').hidden=true;$('authenticated').hidden=false;$('welcomeName').textContent='Olá, '+person.name+'!';metadata();
    // Consultar um sorteio existente não cria pares nem altera a data original.
    if(person.revealedAt)displayResult(await api('reveal',{eventId,code:personalCode}));await watchMyTicket();
  },automatic);
}
$('accessForm').addEventListener('submit',e=>{e.preventDefault();if(event)authenticate($('personalCode').value);});
$('retryPersonal').addEventListener('click',()=>{if(event&&personalToken)authenticate(personalToken,true);});
$('revealButton').addEventListener('click',()=>{if(!person||!personalCode)return;action($('revealButton'),async()=>displayResult(await api('reveal',{eventId,code:personalCode})));});
$('hideResult').addEventListener('click',sealed);$('logout').addEventListener('click',logout);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&person)sealed();});
window.addEventListener('pagehide',()=>{clearResult();personalCode='';if(stopEvent)stopEvent();if(stopTicket)stopTicket();});
async function boot(){
  if(!/^[a-f0-9]{24}$/.test(eventId||'')){showBootError('Abra o seu link pessoal enviado pelo WhatsApp. Você não precisa digitar nenhum código.');$('portalContent').hidden=true;return;}
  try{
    status(personalToken?'Abrindo seu convite pessoal…':'Carregando evento…');event=await api('getPublic',{eventId});metadata();
    if(stopEvent)stopEvent();stopEvent=onSnapshot(eventRef(eventId),snapshot=>{
      if(snapshot.metadata.hasPendingWrites||busy)return;if(!snapshot.exists()){if(!snapshot.metadata.fromCache)revokeAccess();return;}const fresh=publicView(snapshot.data());
      if(event&&(fresh.status!==event.status||JSON.stringify(fresh.settings)!==JSON.stringify(event.settings))){event=fresh;metadata();}
    },error=>status(errorMessage(error),true));
    $('portalContent').hidden=false;
    if(personalToken)await authenticate(personalToken,true);
    else{$('codeForm').hidden=false;$('legacyAccess').hidden=false;status('Abra o seu link pessoal para acessar automaticamente.');}
  }catch(error){showBootError(errorMessage(error));}
}
boot();window.addEventListener('pageshow',e=>{if(e.persisted){logout();boot();}});

