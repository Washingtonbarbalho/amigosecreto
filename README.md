# Amigo secreto — links pessoais

Gerenciador em `index.html` e página dos participantes em `participante.html`. Os dois usam o Firestore diretamente pelo CDN, no plano Spark, sem login ou Cloud Functions.

## Organizar e convidar

1. Crie o evento e guarde seu link privado de gerenciamento.
2. Cadastre **todos os participantes**. A partir de **duas pessoas**, você já pode compartilhar convites.
3. Em cada pessoa, clique **WhatsApp** ou **Copiar link**. Não existe uma etapa manual de fechar a lista: **o primeiro convite confirma o grupo e salva os pares automaticamente**.
4. O WhatsApp abre com o link individual e os combinados. Confirme o envio da mensagem no WhatsApp.

Cada cadastro já tem uma credencial própria salva no Firestore, da qual o sistema gera o link pessoal. Não é necessário copiar ou digitar código.

O grupo fica confirmado no primeiro compartilhamento para manter os pares. Por isso, cadastre todos antes de compartilhar. Se houver somente uma pessoa, os botões de convite ficam desativados. O limite atual é de 100 pessoas por evento.

## Participar

- No primeiro acesso ao seu link, toque **Sortear meu amigo secreto**.
- Ao voltar pelo mesmo link, o nome já sorteado aparece automaticamente.
- Um novo acesso, um duplo clique ou abrir o link em outro aparelho **não cria outro sorteio**. O nome e a primeira data de revelação permanecem no Firestore.
- Se o organizador usar **Trocar link**, o antigo deixa de funcionar. O novo link conserva o resultado já registrado.

O link é pessoal: quem tiver acesso a ele poderá consultar aquele resultado. A credencial fica no fragmento `#convite=...`, que não é enviado ao GitHub Pages como parte da requisição da página. O link de gerenciamento continua separado e deve ficar só com o organizador.

Os códigos de convites antigos continuam aceitos em uma opção de compatibilidade. Para o fluxo novo, reenvie os convites pelo gerenciador.

## Firebase

Esta atualização conserva as mesmas coleções e regras de acesso da versão anterior. Os três participantes já cadastrados e os resultados existentes continuam salvos. Não exige uma nova configuração no Firebase para migrar de código para link.

O arquivo `firestore.rules` está no repositório como referência e para os testes. Para uma instalação nova, crie o Firestore `(default)` e publique essas regras no console Firebase. O projeto pode continuar no plano Spark, dentro das cotas gratuitas.

## Testes locais

Com Node.js 22+ e Java 21:

```bash
npm ci
npm test
```

Os testes usam apenas o emulador, no projeto fictício `demo-amigosecreto-links`. Verificam as regras existentes, concorrência, 100 participantes e o fluxo dos HTMLs: grupos de duas e três pessoas, convite pelo WhatsApp, link pessoal, resultado automático no retorno e troca de link sem alterar o resultado.

Para publicar o site, basta manter os dois HTMLs na mesma pasta do GitHub Pages. Os arquivos de teste não são necessários para executar o site.
