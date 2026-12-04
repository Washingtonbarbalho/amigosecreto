# Entre Amigos — painel com vários amigos secretos

Dois sistemas web independentes e responsivos: `index.html` é o painel do organizador; `participante.html` abre o convite pessoal. Os dois acessam o Cloud Firestore diretamente pelo SDK Web via CDN, sem login, Authentication, Cloud Functions ou servidor próprio. O projeto Firebase configurado é `amigo-secreto-685d8`.

## Atualizar o Firebase antes de usar o novo painel

**Esta versão precisa das novas regras. Subir os HTMLs no GitHub não publica as regras no Firebase.**

1. Abra [Firestore → Regras](https://console.firebase.google.com/project/amigo-secreto-685d8/firestore/rules).
2. Substitua o conteúdo pelo arquivo [`firestore.rules`](firestore.rules) deste repositório e clique **Publicar**.
3. Recarregue o site. Se a tela de atualização ainda estiver aberta, toque **Já publiquei · tentar novamente**.

O painel também oferece **Copiar regras atualizadas**. Enquanto as regras antigas estiverem ativas, mostra uma orientação e o atalho `gerenciador-anterior.html`, conservado para consultar/administrar o evento anterior até a atualização. Esse arquivo de compatibilidade não é o novo painel.

Não é necessário mudar de plano. O sistema pode usar o **Spark**, dentro das [cotas gratuitas do Firestore](https://firebase.google.com/docs/firestore/quotas). Se a cota acabar, as operações aguardam a renovação; o site não ativa cobrança nem contrata serviços pagos. Os testes nunca escrevem no banco de produção.

## Criar e reencontrar os eventos

- A tela inicial apresenta o botão **Criar novo amigo secreto**. O formulário abre em um modal.
- Preencha nome, valor mínimo e, se desejar, data, horário, local e combinados. **Salvar e adicionar membros** grava o evento no Firestore e abre o modal dos participantes.
- Cadastre nome, WhatsApp com DDD e dica de presente opcional. Cada cadastro recebe imediatamente sua credencial exclusiva. A lista permite editar, excluir e **Gerar novo link**.
- **Salvar e concluir** fecha o modal. Cada evento salvo aparece em um card, com botões **Participantes**, **Editar** e **Excluir**. É possível criar várias turmas independentes.
- O acesso ao painel fica salvo no navegador. **Guardar acesso ao painel** copia seu link privado. Guarde-o para abrir os mesmos cards em outro aparelho ou depois de limpar os dados do navegador.

Sem contas de usuário, o link privado funciona como a chave do painel. Quem o possuir poderá administrar todos os eventos daquele painel. Mantenha-o com o organizador. Os dados ficam no Firestore; o armazenamento local guarda somente a chave de acesso. O navegador não consegue recuperar um painel cuja chave tenha sido perdida.

Eventos da versão anterior são importados quando o organizador abre seu link privado antigo (`#evento=...&chave=...`) ou usa o mesmo navegador que guardou esse acesso. A importação preserva pessoas, convites, resultados e datas; depois, use o novo link `#painel=...`. Guarde também os links individuais antigos caso tenha eventos em outros navegadores: eles podem ser abertos e anexados ao painel.

## Convites e sorteio

A partir de **duas pessoas**, **WhatsApp** abre a conversa do número cadastrado com a mensagem pronta, o link pessoal e os combinados. O organizador confirma o envio no próprio WhatsApp. **Copiar link** oferece a mesma entrada individual. O primeiro compartilhamento prepara os pares automaticamente; não há botão obrigatório para fechar a lista. O limite é de **100 participantes por evento**.

O convidado abre seu próprio link, sem digitar códigos, e toca **Sortear meu amigo secreto**. O resultado e a primeira data de revelação ficam registrados. Ao retornar ao mesmo link, o resultado aparece automaticamente. Abrir em outro aparelho, clicar duas vezes ou acessar simultaneamente não gera um segundo resultado.

A credencial fica no fragmento `#convite=...`, que não faz parte da requisição HTTP enviada ao GitHub Pages. Cada link concede acesso ao resultado daquela pessoa: compartilhe-o apenas com ela. Convites antigos de 16 caracteres continuam funcionando; novos convites usam 32 caracteres aleatórios, com 160 bits de entropia.

## Edições sem perder resultados

A lista não fica inteiramente bloqueada depois do primeiro convite. É possível corrigir nome, telefone, dica e informações do evento. Ao alterar a lista ou as combinações proibidas, uma transação preserva todas as associações que já foram reveladas e recalcula somente as restantes.

A operação é recusada se não houver uma distribuição completa que preserve esses resultados. Exemplos: excluir alguém que já foi sorteado por outra pessoa que permanecerá no evento, ou incluir mais alguém quando todos os participantes já revelaram e não há combinações disponíveis. Ninguém recebe o próprio nome e cada destinatário aparece uma única vez. A confirmação explica a consequência antes de excluir pessoas/eventos ou substituir links.

**Gerar novo link** exclui o convite anterior e cria outro endereço. O novo link mantém o mesmo participante, destinatário e primeira data de revelação. Excluir um participante apaga seu cadastro/convite quando a mudança é compatível. Excluir o evento apaga seus participantes, convites atuais/conhecidos, informações e referência no painel. Páginas de participantes já abertas acompanham a invalidação.

## Exclusividade e registros do banco

Os links têm um identificador do evento e um token aleatório do participante. Uma reserva imutável do hash do endereço é criada na mesma transação do convite; se houver colisão, o sistema gera outro. Reservas dos endereços utilizados não podem ser alteradas ou apagadas pelos clientes. Identificadores de eventos excluídos também ficam reservados, impedindo a recriação do mesmo endereço completo.

As reservas contêm apenas `schema` e `createdAt`, sem nome, telefone ou resultado. Permanecem após a exclusão justamente para impedir reutilização. Os convites substituídos/de participantes excluídos deixam de existir. As regras negam listagem geral das coleções e exigem conhecimento da chave exata de cada painel, evento privado ou convite.

Coleções:

| Coleção | Finalidade |
| --- | --- |
| `amigos_direto_paineis/{chave}` | Registro privado dos eventos e suas chaves de administração |
| `amigos_direto_admin/{chave}` | Cadastro privado, participantes, pares, regras e atividades do evento |
| `amigos_direto_vinculos/{evento}` | Vínculo interno usado pelas regras; leitura negada aos clientes |
| `amigos_direto_eventos/{evento}` | Detalhes do encontro sem a lista privada |
| `amigos_direto_eventos/{evento}/convites/{hash}` | Convite individual e sua primeira revelação |
| `amigos_direto_links/{hash}` | Reserva imutável e sem dados pessoais do endereço usado |
| `amigos_direto_ids/{evento}` | Reserva imutável do identificador do evento |

**Compatibilidade com dados antigos:** versões anteriores podiam manter convites revogados sem registrar suas chaves no evento. Esses documentos antigos não podem ser enumerados pelo aplicativo sem abrir a listagem privada. Depois de excluir o evento, deixam de ser acessíveis pelas regras, mas eventuais documentos órfãos de versões anteriores exigem limpeza no console Firebase por quem administra o projeto. Os convites criados ou substituídos nesta versão são rastreados e removidos fisicamente. Eventos com mais de 400 chaves antigas rastreadas exigem limpeza administrativa, devido ao limite de operações de uma transação.

O sorteio é preparado no navegador do organizador e persistido no Firestore. Um participante comum não pode alterar seu destinatário ou regravar a primeira data pelas regras; o organizador, por possuir a chave privada do evento, tem acesso administrativo aos dados.

## Publicação e desenvolvimento

Mantenha `index.html` e `participante.html` na mesma pasta do repositório e ative o GitHub Pages. Não há etapa de compilação para executar os HTMLs publicados. Os arquivos já incluem estilos, JavaScript e a configuração do Firebase. `gerenciador-anterior.html` é mantido somente como transição enquanto as regras antigas estão publicadas.

As fontes editáveis ficam em `src/`. Depois de alterá-las ou mudar `firestore.rules`, gere novamente os dois HTMLs:

```bash
npm run build
```

Testes com Node.js 22+, Python 3 e Java 21:

```bash
npm ci
npm run build
npm test
```

O conjunto usa exclusivamente o emulador no projeto fictício `demo-amigosecreto-painel`, com as regras deste repositório. Verifica vários eventos, persistência do painel, convites antigos, colisão de link forçada, exclusão física, edição compatível, bloqueios após revelação, troca de link sem novo resultado, 100 membros, acessos simultâneos e o fluxo dos HTMLs em DOM simulado. Não substitui revisão visual nos navegadores/celulares utilizados.

## Verificação das regras do sorteio

O teste `tests/sorteio-invariantes.test.cjs` executa as mesmas funções incluídas nos dois HTMLs e confere três condições independentes: cada pessoa tem um destinatário, ninguém recebe a si mesmo e o conjunto dos destinatários coincide exatamente com o conjunto dos participantes, sem repetições. Compara casos pequenos com um oráculo que enumera todas as permutações, testa todas as combinações de restrições para grupos de 2 a 4 pessoas e combinações de resultados fixos para 2 e 3 pessoas. Também percorre todos os tamanhos suportados, de 2 a 100. A aleatoriedade dos testes é reproduzível.

A bateria inclui **13.850 cenários**, com **249.599 atribuições válidas conferidas**. No emulador, verifica os pares privados e cada convite após edições, inclusão de participante e substituição de link; revela todos os resultados de um grupo de 100 pessoas; rejeita tentativas de modificar o próprio destinatário, mapas duplicados/incompletos e restrições sem solução; e testa revelações concorrentes com exclusões. As falhas devem preservar o estado anterior integralmente. Em disputas simultâneas, o Firestore pode abortar uma das operações; o teste exige que a operação recusada não deixe mudanças parciais nem altere o resultado já revelado.

Esses testes não leem nem alteram os eventos reais. Validam o código publicado e as regras do repositório em um banco simulado. As proteções do Firestore em produção dependem de essas regras estarem publicadas no console Firebase.
