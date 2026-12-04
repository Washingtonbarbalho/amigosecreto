const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Executa exatamente as funções entregues nos dois HTMLs. A aleatoriedade é
// reproduzível; o oráculo enumera permutações, sem usar o algoritmo do sistema.
const root=path.join(__dirname,'..'),shared=fs.readFileSync(path.join(root,'src/shared.js'),'utf8');
const slice=(start,end)=>shared.slice(shared.indexOf(start),shared.indexOf(end,shared.indexOf(start)));
const functions=slice('function shuffle(','function requireEventId(')+'\n'+slice('function solveFixedPairs(','async function managerMutation(');
for(const filename of ['index.html','participante.html']){
  const html=fs.readFileSync(path.join(root,filename),'utf8');
  for(const part of [slice('function shuffle(','function requireEventId('),slice('function solveFixedPairs(','async function managerMutation(')])assert(html.includes(part),filename+' diverge das funções auditadas');
}
let seed=0x4D415443;
function randomInt(limit){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)%limit;}
const context=vm.createContext({randomInt});vm.runInContext(functions+'\nthis.draw=drawPairs;this.fixed=solveFixedPairs;',context);
const people=n=>Array.from({length:n},(_,i)=>({id:'p'+i}));
const normalize=value=>JSON.parse(JSON.stringify(value));
let cases=0,assignments=0;
function valid(pairs,persons,restrictions=[],fixed={}){
  assert(pairs&&typeof pairs==='object');
  const ids=persons.map(p=>p.id),keys=Object.keys(pairs),values=Object.values(pairs);
  // Igualdade dos conjuntos + cardinalidade: exatamente um envio e um
  // recebimento por pessoa, sem destinatários duplicados ou ausentes.
  assert.equal(keys.length,ids.length,'Doador ausente ou extra');
  assert.deepEqual([...keys].sort(),[...ids].sort(),'Conjunto de doadores incorreto');
  assert.equal(new Set(values).size,ids.length,'Destinatário repetido');
  assert.deepEqual([...values].sort(),[...ids].sort(),'Pessoa não sorteada ou extra');
  for(const id of ids){assert.notEqual(pairs[id],id,'Pessoa tirou o próprio nome');assignments++;}
  for(const[from,to]of restrictions)assert.notEqual(pairs[from],to,'Restrição desrespeitada');
  for(const[id,to]of Object.entries(fixed))assert.equal(pairs[id],to,'Resultado revelado alterado');
}
const permutationCache=new Map();
function permutations(n){
  if(permutationCache.has(n))return permutationCache.get(n);
  const out=[];function enumerate(prefix,remaining){if(!remaining.length){out.push(prefix);return;}for(const value of remaining)enumerate([...prefix,value],remaining.filter(x=>x!==value));}
  enumerate([],Array.from({length:n},(_,i)=>'p'+i));permutationCache.set(n,out);return out;
}
function exists(persons,restrictions,fixed){
  const ids=persons.map(p=>p.id),forbidden=new Set(restrictions.map(p=>p.join('|')));
  if(Object.keys(fixed).some(id=>!ids.includes(id)))return false;
  return permutations(ids.length).some(list=>ids.every((id,i)=>list[i]!==id&&!forbidden.has(id+'|'+list[i])&&(!Object.hasOwn(fixed,id)||fixed[id]===list[i])));
}
function compare(persons,restrictions=[],fixed={}){
  const expected=exists(persons,restrictions,fixed),actual=normalize(context.fixed(persons,restrictions,fixed));cases++;
  assert.equal(actual!==null,expected,JSON.stringify({restrictions,fixed,expected,actual}));if(actual)valid(actual,persons,restrictions,fixed);
}
// Todas as combinações de restrições direcionadas para 2, 3 e 4 pessoas.
for(let n=2;n<=4;n++){
  const persons=people(n),edges=persons.flatMap(p=>persons.filter(q=>p.id!==q.id).map(q=>[p.id,q.id]));
  for(let mask=0;mask<2**edges.length;mask++)compare(persons,edges.filter((_,i)=>mask&(1<<i)));
}
// Todas as combinações de restrições e resultados fixos para 2 e 3 pessoas,
// incluindo destinatários duplicados, autoatribuição e grafos insolúveis.
for(let n=2;n<=3;n++){
  const persons=people(n),edges=persons.flatMap(p=>persons.filter(q=>p.id!==q.id).map(q=>[p.id,q.id]));
  for(let mask=0;mask<2**edges.length;mask++){
    const restrictions=edges.filter((_,i)=>mask&(1<<i));
    for(let encoded=0;encoded<(n+1)**n;encoded++){
      let value=encoded;const fixed={};for(const p of persons){const digit=value%(n+1);value=Math.floor(value/(n+1));if(digit)fixed[p.id]='p'+(digit-1);}
      compare(persons,restrictions,fixed);
    }
  }
}
// Grafos maiores comparados com todas as permutações (oráculo independente).
for(let n=4;n<=8;n++)for(let iteration=0;iteration<160;iteration++){
  const persons=people(n),restrictions=persons.flatMap(p=>persons.filter(q=>p.id!==q.id&&randomInt(100)<iteration%85).map(q=>[p.id,q.id])),fixed={};
  for(const p of persons)if(randomInt(100)<35)fixed[p.id]='p'+randomInt(n);
  compare(persons,restrictions,fixed);
}
// Todos os tamanhos suportados, com a lista intacta e com resultados fixos.
for(let n=2;n<=100;n++)for(let iteration=0;iteration<24;iteration++){
  const persons=people(n),initial=normalize(context.draw(persons,[]));cases++;valid(initial,persons);
  const fixed=Object.fromEntries(Object.entries(initial).filter(()=>randomInt(100)<60));
  const restrictions=persons.flatMap(p=>persons.filter(q=>q.id!==p.id&&q.id!==initial[p.id]&&randomInt(100)<55).map(q=>[p.id,q.id]));
  const result=normalize(context.fixed(persons,restrictions,fixed));cases++;valid(result,persons,restrictions,fixed);
}
// Impedir último participante isolado, restrições sem solução e dados fixos inválidos.
assert.equal(context.draw([],[]),null);assert.equal(context.draw(people(1),[]),null);
compare(people(4),[],{intruso:'p0'});compare(people(4),[],{p0:'intruso'});
console.log('PASS invariantes: '+cases+' cenários e '+assignments+' atribuições; ninguém tira a si, todos recebem exatamente uma vez; restrições e resultados revelados preservados.');
