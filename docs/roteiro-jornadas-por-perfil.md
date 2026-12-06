# Roteiro de jornadas por perfil

Roteiro para conferir, à mão e no staging, se o sistema funciona para os quatro perfis: Administração, Equipe interna,
Colaborador externo e Cliente. É uma história contínua: o que um perfil faz vira o ponto de partida do próximo.

A mesma jornada roda automaticamente no CI a cada push, em `tests/browser/jornada-perfis.spec.ts`. O roteiro manual
serve para o que o teste automático não vê: textos, aparência, e-mails de verdade e o uso no celular real. Rode-o antes de
cada entrega importante e sempre que mexerem em permissões.

| Execução | |
|---|---|
| Data | |
| Quem testou | |
| Ambiente (URL) | |
| Versão (commit) | |

## Preparação

- Use quatro e-mails seus, de teste, que você consiga abrir. Por exemplo, `seunome+admin@…`, `+interno`, `+externo` e
  `+cliente`. Nunca use e-mail de cliente real.
- Os nomes de cliente, prestador e projeto devem deixar claro que são de teste. Por exemplo: "TESTE Jornada 06/12".
- Use quatro janelas do navegador, uma por perfil (anônima ou de outro navegador), porque cada perfil precisa da própria
  sessão. Deixe a do colaborador externo e a do cliente no celular, ou no modo celular do navegador.
- Convites: se o e-mail do staging estiver configurado, o convite chega por e-mail. Se não estiver, use **Usuários →
  "Gerar link de acesso"** na linha da pessoa, ou o link que aparece em **"Criar acesso do cliente"** na ficha do cliente.
- Ao final, siga a seção **Limpeza**. Não existe exclusão definitiva.

Marque cada passo com `[x]` quando o resultado for o esperado. Se algo der errado, anote o passo, o que apareceu (um print
ajuda) e siga em frente, se der.

## Etapa 1 · Administração monta a base

Perfil: **Administração**, no computador.

- [ ] Abrir o convite da administração e definir a senha. **Esperado:** cai no **Painel**.
- [ ] Em **Clientes → Novo**, cadastrar um cliente Pessoa Física com nome, CPF válido e e-mail de teste do cliente.
  **Esperado:** abre a ficha do cliente.
- [ ] Em **Configurações → Prestadores de serviço**, cadastrar um prestador. **Esperado:** aparece "Prestador
  cadastrado." e ele entra na lista.
- [ ] Na ficha do cliente, em **Novo projeto**, criar um projeto. **Esperado:** abre a página do projeto.

## Etapa 2 · Administração cadastra as pessoas e a tarefa

Perfil: **Administração**.

- [ ] Em **Usuários → Novo**, com a empresa "Múltiplus Ambiental (equipe)", criar o **colaborador interno** e marcar o
  projeto. **Esperado:** volta à lista de usuários, com a pessoa "Pendente de ativação".
- [ ] Em **Usuários → Novo**, com a empresa igual ao prestador, criar o **colaborador externo**. **Esperado:** o perfil
  "Colaborador externo" já vem marcado, e o perfil "Cliente" não aparece.
- [ ] No projeto, em **Nova tarefa**, criar uma tarefa com prazo, o **externo como responsável** e **"Exigir
  comprovante para concluir"** marcado (1 arquivo, com uma instrução em "O que enviar"). **Esperado:** abre a página da
  tarefa.
- [ ] Na ficha do cliente, em **Portal do cliente**, clicar em **"Criar acesso do cliente"**. **Esperado:** aparece o
  convite (enviado por e-mail ou com o link para copiar).
- [ ] Na lista de usuários, conferir se o interno e o externo receberam o convite.

## Etapa 3 · Equipe interna trabalha no projeto

Perfil: **Equipe interna**, no computador.

- [ ] Abrir o convite e definir a senha. **Esperado:** cai no **Painel** com "Bom dia/Boa tarde/Boa noite, <nome>".
- [ ] Em **Meus clientes** e **Meus projetos**, conferir o cliente e o projeto da etapa 1. **Esperado:** aparecem só os
  projetos atribuídos a ele.
- [ ] Abrir a tarefa e clicar em **"+ Nova subtarefa"**, com ele mesmo como responsável. **Esperado:** a subtarefa entra
  na lista.
- [ ] Abrir a subtarefa e clicar em **"Começar"**. **Esperado:** o status muda para em andamento.
- [ ] Na tarefa, publicar um comentário com **"Visível ao cliente"** marcado. **Esperado:** "Comentário publicado." e a
  etiqueta "Visível ao cliente".
- [ ] Publicar outro comentário **sem** essa opção. Ele é só da equipe.

## Etapa 4 · Colaborador externo envia o comprovante

Perfil: **Colaborador externo**, no celular.

- [ ] Abrir o convite e definir a senha. **Esperado:** cai em **Minhas tarefas** com "Olá, <nome>", sem rolagem para o
  lado.
- [ ] Abrir a tarefa. **Esperado:** aparece "Enviar comprovante" com a instrução cadastrada. Os comentários da equipe
  **não** aparecem.
- [ ] Em **"Tirar foto"** ou **"Galeria ou arquivo"**, anexar uma foto. **Esperado:** "1 de 1 arquivo exigido".
- [ ] Escrever uma observação e tocar em **"Enviar comprovante"**. **Esperado:** "Comprovantes da tarefa" com "Aguardando
  conferência".
- [ ] A administração e o interno recebem o aviso (no sistema e, se o e-mail estiver ligado, por e-mail).

## Etapa 5 · Equipe interna confere o envio

Perfil: **Equipe interna**.

- [ ] Abrir a tarefa. **Esperado:** aparecem o envio, a foto e a observação do externo.
- [ ] Clicar em **"Confirmar envio"**. **Esperado:** o envio fica "Confirmado" e a tarefa, **Concluída**.

## Etapa 6 · Administração acompanha

Perfil: **Administração**.

- [ ] Em **Avisos**, conferir o aviso "Conclusão aguardando confirmação", com o nome da tarefa.
- [ ] Em **Tarefas**, marcar "Mostrar concluídas e canceladas". **Esperado:** a tarefa aparece como **Concluída**.
- [ ] Na ficha do cliente, usar **"Ver como cliente"**. **Esperado:** o painel mostra "Etapa concluída: <tarefa>". No
  projeto, aparece o comentário liberado, mas **não** o comentário só da equipe.

## Etapa 7 · Cliente acompanha pelo portal

Perfil: **Cliente**, no celular e depois no computador.

- [ ] Abrir o convite e definir a senha. **Esperado:** cai no **portal** com "Olá, <nome>" e "Etapa concluída: <tarefa>".
- [ ] Abrir o projeto. **Esperado:** a tarefa aparece concluída e o comentário liberado está visível. O comentário só da
  equipe e a observação do comprovante **não** aparecem.
- [ ] Abrir **Relatórios**. **Esperado:** a página abre, sem rolagem para o lado.

## Etapa 8 · Ninguém entra onde não deve

Com cada perfil logado, digitar o endereço na barra do navegador. **Esperado:** em todos os casos, o sistema devolve a
pessoa para a própria tela inicial.

- [ ] Equipe interna: `/usuarios`, `/configuracoes`, `/clientes` e `/portal` levam ao **Painel**.
- [ ] Colaborador externo: `/meus-projetos`, `/meus-clientes`, `/clientes`, `/usuarios`, `/portal` e `/painel` levam a
  **Minhas tarefas**.
- [ ] Cliente: `/painel`, `/minhas-tarefas`, `/usuarios`, `/clientes` e `/configuracoes` levam ao **portal**.
- [ ] Administração: `/portal` e `/minhas-tarefas` levam ao **Painel**.
- [ ] Cliente: abrir `/portal/<id de um projeto de outra empresa>`. Para pegar o id, a administração abre o projeto e
  copia o final do endereço. **Esperado:** página não encontrada.

## Etapa 9 · Desativação derruba o acesso

- [ ] Administração: em **Usuários**, clicar em **"Desativar"** no colaborador externo e confirmar.
- [ ] Na janela do externo, recarregar a página. **Esperado:** volta para o login.
- [ ] Tentar entrar de novo com a senha dele. **Esperado:** o login é recusado.

## Limpeza

Não existe exclusão definitiva: desative o que foi criado, para não poluir as listas.

- [ ] Usuários interno e externo: **Desativar**. O externo já foi desativado na etapa 9.
- [ ] Acesso do cliente de teste: bloquear o login em **Portal do cliente**, na ficha. Desativar o cliente **não**
  bloqueia o login do portal.
- [ ] Cliente de teste: **Desativar cliente** na ficha. Projetos, tarefas e pessoas dele ficam indisponíveis junto.
- [ ] Prestador de teste: **Desativar** em Configurações → Prestadores de serviço.

## Resultado

| Etapa | OK? | Observação |
|---|---|---|
| 1 · Administração monta a base | | |
| 2 · Pessoas e tarefa | | |
| 3 · Equipe interna | | |
| 4 · Colaborador externo | | |
| 5 · Conferência do envio | | |
| 6 · Administração acompanha | | |
| 7 · Portal do cliente | | |
| 8 · Acessos negados | | |
| 9 · Desativação | | |
