# Entre Amigos — gerenciamento com conta, convites sem login

Dois sistemas web responsivos e independentes: `index.html` é o gerenciamento com cadastro e login; `participante.html` abre o convite pessoal sem exigir conta. Ambos usam o Firebase diretamente pelo SDK Web via CDN. O projeto configurado é `amigo-secreto-685d8`. Não há servidor próprio nem Cloud Functions.

## Ativar esta versão no Firebase

**Subir os arquivos no GitHub não habilita o login nem publica as regras do banco. Conclua as duas etapas abaixo para ativar a proteção.**

1. Em [Authentication → Provedores](https://console.firebase.google.com/project/amigo-secreto-685d8/authentication/providers), ative **E-mail/senha** e salve. Não é necessário ativar login por link de e-mail, telefone/SMS ou um provedor social.
2. Em [Firestore → Regras](https://console.firebase.google.com/project/amigo-secreto-685d8/firestore/rules), substitua o conteúdo pelo arquivo [`firestore.rules`](firestore.rules) desta versão e clique **Publicar**.
3. Recarregue o site. Se necessário, em Authentication → Configurações → Domínios autorizados, confira se `washingtonbarbalho.github.io` está autorizado.

O próprio gerenciamento mostra os atalhos para o console e **Copiar regras atualizadas** caso a configuração esteja pendente. As novas regras exigem autenticação para os documentos de gerenciamento; somente colocar uma tela de senha no HTML não protegeria esses dados.

E-mail/senha e Firestore podem continuar no **plano Spark**, dentro das [cotas gratuitas](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). O telefone é apenas um campo do perfil, sem envio de SMS. O aplicativo não ativa cobrança nem contrata um plano pago.

## Cadastro, entrada e recuperação

- **Criar conta:** informe nome, telefone com DDD, e-mail e senha com pelo menos 8 caracteres.
- **Entrar:** use e-mail e senha. Cada conta vê somente os seus amigos secretos.
- **Esqueci minha senha:** preencha seu e-mail e use o botão. O Firebase envia as instruções de recuperação.
- **Sair:** fecha os modais e limpa os cards, formulários e links temporários da tela.
- Em outro aparelho, abra o mesmo endereço do site e entre com sua conta. Não é necessário guardar um link secreto do painel.

A sessão é mantida na aba durante a sessão do navegador pelo Firebase Authentication. A senha é enviada exclusivamente ao Authentication: não é salva no Firestore, nos formulários após a operação nem pelo código do aplicativo no armazenamento local. Nome, e-mail e telefone ficam no perfil privado da conta. Nesta versão, os dados do perfil são preenchidos no cadastro; não há edição/exclusão de conta pela interface.

## Preservar os amigos secretos da versão anterior

No primeiro acesso, crie sua conta **no navegador em que você já gerenciava os eventos**, ou abra seu link privado antigo e entre. O sistema importa os eventos e vincula cada um ao UID da sua conta. Os nomes, telefones dos participantes, pares, convites e datas de revelação permanecem intactos.

São aceitos os links antigos `#painel=...` e `#evento=...&chave=...`, além dos acessos que ficaram guardados neste navegador. Depois da migração, o endereço do gerenciamento fica sem a chave no fragmento. Novos eventos e o painel principal são recuperados pela conta.

A versão anterior não tinha identidade de usuário. Por isso, **a posse do link privado antigo é a prova usada na primeira vinculação** de um evento ainda sem dono. Faça essa importação com a sua conta e mantenha os acessos antigos com você até terminá-la. Após a vinculação, conhecer o link antigo não autoriza outra conta a ler, editar, excluir ou tomar posse do evento. A associação de proprietário não pode ser alterada pelos clientes.

Se um link antigo já pertencer a outra conta, o sistema avisa e abre apenas o painel da conta atual, sem exibir os dados daquele link. O arquivo `gerenciador-anterior.html` agora somente redireciona para a entrada com login; não mantém uma versão alternativa sem autenticação.

## Eventos, participantes e convites

A tela inicial apresenta **Criar novo amigo secreto**. O modal recebe nome, valor mínimo e, opcionalmente, dia, horário, local e combinados. **Salvar e adicionar membros** grava o evento e abre o modal dos participantes. Cada evento salvo aparece em um card com **Participantes**, **Editar** e **Excluir**. Cada participante pode ser editado/excluído ou receber um novo link.

A partir de **duas pessoas**, **WhatsApp** abre a conversa do número cadastrado com a mensagem pronta, o link individual e os combinados. O organizador confirma o envio no próprio WhatsApp. **Copiar link** oferece a mesma entrada individual. O primeiro compartilhamento prepara os pares automaticamente, sem uma etapa obrigatória de fechar a lista. O limite atual é de **100 participantes por evento**.

O convidado abre seu link e toca **Sortear meu amigo secreto**, sem cadastro, e-mail ou senha. O resultado e a primeira data ficam registrados. Ao voltar pelo mesmo link, vê automaticamente o mesmo resultado. Abrir em outro aparelho, clicar duas vezes ou acessar simultaneamente não cria outro sorteio. Sair da conta do organizador não interfere nos convites.

A credencial do convite fica no fragmento `#convite=...`, que não faz parte da requisição HTTP enviada ao GitHub Pages. Cada link concede acesso ao resultado daquela pessoa: envie-o apenas a ela. Convites antigos de 16 caracteres continuam aceitos; novos usam 32 caracteres aleatórios, com 160 bits de entropia.

## Edições sem perder resultados

É possível corrigir nome, telefone, dica de presente e informações do evento. Ao alterar a lista ou as combinações proibidas, uma transação preserva todas as associações já reveladas e recalcula somente as restantes.

A alteração é recusada se não existir uma distribuição completa que mantenha esses resultados. Exemplos: excluir alguém já sorteado por outra pessoa que permanecerá no evento ou incluir mais alguém quando todos já revelaram e não há combinações disponíveis. Ninguém tira o próprio nome e cada destinatário aparece exatamente uma vez.

**Gerar novo link** exclui o convite anterior e cria outro endereço, mantendo participante, destinatário e primeira data de revelação. Excluir um participante apaga seu cadastro/convite se a mudança for compatível. Excluir um evento apaga participantes, convites atuais/conhecidos, informações e referência no painel. Reservas imutáveis e sem dados pessoais permanecem para impedir a reutilização de endereços.

## Proteção e registros do banco

As regras exigem `request.auth.uid` igual ao `ownerUid` dos documentos administrativos. Nenhum usuário anônimo pode ler os painéis/cadastros privados, mesmo conhecendo o endereço completo. Uma conta autenticada também não pode acessar documentos pertencentes a outra conta. A autenticação e a autorização são verificadas no Firestore, além da tela de entrada.

Os convidados podem ler apenas o documento exato derivado de seu link e registrar sua primeira revelação. Não podem trocar o destinatário, apagar convites ou regravar a data. As listagens gerais de contas, painéis, eventos privados e convites são negadas. Os detalhes públicos do evento não contêm lista de participantes, telefones, chaves administrativas nem pares.

| Coleção | Finalidade |
| --- | --- |
| `amigos_direto_contas/{uid}` | Perfil privado e endereço do painel principal da conta |
| `amigos_direto_paineis/{chave}` | Registro de eventos, acessível ao proprietário autenticado |
| `amigos_direto_admin/{chave}` | Cadastro privado, participantes, pares, restrições e atividades |
| `amigos_direto_vinculos/{evento}` | Vínculo interno usado pelas regras, sem leitura pelos clientes |
| `amigos_direto_eventos/{evento}` | Detalhes públicos do encontro, sem a lista privada |
| `amigos_direto_eventos/{evento}/convites/{hash}` | Convite individual e sua primeira revelação |
| `amigos_direto_links/{hash}` | Reserva imutável do endereço usado |
| `amigos_direto_ids/{evento}` | Reserva imutável do identificador do evento |

As reservas contêm somente `schema` e `createdAt`, sem nomes, telefones, associação com eventos ou resultados. Uma reserva nova é criada na mesma transação do convite e uma colisão gera uma nova tentativa. Identificadores de eventos excluídos também ficam reservados. Isso impede que o mesmo endereço completo seja atribuído novamente.

**Dados antigos:** versões anteriores podiam manter convites revogados sem registrar suas chaves no evento. Esses documentos não podem ser enumerados pelo aplicativo sem abrir uma listagem privada. Ao excluir o evento, as regras bloqueiam seu acesso, mas eventuais documentos órfãos de versões anteriores exigem limpeza no console Firebase. Os convites criados ou substituídos nesta versão são rastreados e removidos fisicamente. Eventos com mais de 400 chaves antigas rastreadas exigem limpeza administrativa devido ao limite de operações de uma transação.

O sorteio é preparado no navegador do organizador e persistido no Firestore. A conta proprietária tem acesso administrativo aos dados do evento; a proteção do sorteio não pretende ocultar os pares de quem administra o projeto Firebase.

## Publicação e desenvolvimento

Mantenha `index.html` e `participante.html` na mesma pasta do GitHub Pages. Os HTMLs publicados já incluem estilos, JavaScript e a configuração do Firebase. O arquivo de redirecionamento `gerenciador-anterior.html` preserva o acesso dos favoritos antigos. Não há compilação necessária para executar os arquivos publicados.

As fontes editáveis ficam em `src/`. Depois de alterá-las ou mudar as regras:

```bash
npm run build
```

Testes com Node.js 22+, Python 3 e Java 21:

```bash
npm ci
npm run build
npm test
```

Os testes usam exclusivamente Authentication e Firestore emulados, no projeto fictício `demo-amigosecreto-painel`. Não criam contas reais, enviam e-mails/SMS reais ou alteram eventos de produção. Verificam cadastro, perfil privado, entrada, senha incorreta, recuperação de senha, logout, recuperação dos cards em outro navegador, migração de eventos antigos, isolamento entre contas e manutenção dos convites sem login. Também mantêm os testes de edições, exclusões, 100 participantes e concorrência.

O teste das funções de sorteio executa **13.850 cenários reproduzíveis**, com **249.599 atribuições válidas conferidas**. Compara grupos pequenos com um oráculo independente que enumera permutações, testa todas as restrições para grupos de 2 a 4 pessoas, resultados fixos para 2 e 3 pessoas e percorre todos os tamanhos de 2 a 100. Confere ausência de autoatribuição, destinatários duplicados e pessoas não sorteadas. Em disputas simultâneas, uma operação pode ser abortada; os testes exigem que isso não deixe mudanças parciais nem altere resultados revelados.

A validação em emuladores depende das regras deste repositório. A proteção em produção depende de publicar essas mesmas regras e habilitar E-mail/senha no console Firebase.
