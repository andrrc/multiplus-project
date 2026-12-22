# Tarefas

- **Última revisão:** 2026-10-29.
- **Requisitos:** RF-005, RF-006, RF-007, RF-009, RF-015, RF-018, RF-019, RF-024, RF-039;
  RN-001, RN-006, RN-007, RN-008.
- **Módulos relacionados:** Projetos, Subtarefas, Agenda, Notificações, Comentários.

## Visão geral

Uma **tarefa** é uma etapa de trabalho dentro de um **projeto** de um cliente, como
"Protocolar renovação da LO". Ela tem prazo, status e, opcionalmente, um responsável e uma
recorrência. Cada tarefa pode ser dividida em **subtarefas** (ver `subtarefas.md`).

```
Cliente → Projeto → Tarefa → Subtarefa
```

A Administradora cria e gerencia todas as tarefas. Os colaboradores veem e concluem apenas
as tarefas ligadas a eles.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Editar (nome, descrição, prazo, responsável) e trocar o status entre os sete intermediários | Sim | **Sim**, nos projetos atribuídos, em item aberto (3b-2) | Não | Não |
| Cancelar tarefa ou subtarefa, com motivo obrigatório | Sim | **Sim**, nos projetos atribuídos, em item aberto e não recorrente (3b-3) | Não | Não |
| Ver o histórico de alterações do item | Sim | **Sim**, nos projetos atribuídos | Não | Não |
| Ver a lista de todas as tarefas (`/tarefas`) | Sim | Não | Não | Não |
| Exportar a lista de `/tarefas` em PDF | Sim | Não | Não | Não |
| Ver as próprias tarefas (`/minhas-tarefas`) | — | Sim | Sim | Não |
| Ver o que está aberto nos projetos dele, de todos os responsáveis (aba "Da equipe"); nos itens dele, o mesmo "Concluir" da aba "Minhas" | — | **Sim** | Não | Não |
| Exportar PDF das próprias listas e do projeto atribuído | Sim (as listas da administração) | **Sim** (só o que a tela dele mostra) | Não | Não |
| Solicitar conclusão da tarefa | Sim (conclui diretamente) | Se for responsável ou estiver atribuído ao **projeto** | Se for responsável ou estiver atribuído à **tarefa** | Não |
| Confirmar ou rejeitar pedido | Sim | Não | Não | Não |
| Criar tarefa (simples: sem recorrência nem comprovante exigido) nos projetos atribuídos | Sim | **Sim** (3b-1) | Não | Não |
| Duplicar tarefa | **Sim**, em qualquer tarefa ativa (10/12/2026) | **Sim**, nos projetos atribuídos (3b-1) | Não | Não |
| Vincular documento de apoio à tarefa | Sim | Não | Não | Não |
| Ler documento de apoio da tarefa | Sim | Como os demais documentos do cliente (projeto atribuído) | Como os demais documentos do cliente (tarefa atribuída) | **Não** |
| Criar subtarefa na tarefa | Sim | **Sim, em qualquer tarefa aberta dos projetos atribuídos**, escolhendo o responsável entre as pessoas do projeto (3b-1) | Se for o responsável **e** a Administradora tiver permitido | Não |
| Desativar e reativar | Sim | Não | Não | Não |

Com o cliente desativado, colaboradores perdem o acesso às tarefas dos projetos dele. A
Administradora continua vendo tudo.

---

## Funcionalidades

As listas de tarefas atribuídas e os detalhes administrativos receberam ajustes de apresentação, sem mudança de consultas ou regras. Na tabela administrativa, o progresso de subtarefas aparece junto à tarefa quando o filtro de responsável está ativo, mantendo a mesma contagem no cartão móvel.


A listagem administrativa de tarefas está em adaptação visual aos modelos da Múltiplus, mantendo filtros, dados e links existentes. No detalhe, subtarefas e comentários ficam na área principal; a descrição aparece ao lado no desktop e abaixo no celular.


### T1. Criar tarefa

**Como funciona.**
- **Onde:** a tarefa é criada de dentro de um projeto, em "Nova tarefa".
- **Campos:** nome, descrição, responsável, prazo, status inicial, recorrência e
  antecedência do aviso de prazo.
- **Responsável:** uma pessoa envolvida do cliente ou um integrante da equipe. Também é
  possível deixar sem responsável.
- **Subtarefas pelo responsável:** uma caixa de seleção define se o responsável pode criar
  subtarefas (ver T10).

**Detalhes técnicos.**
- **Rota:** `/projetos/[id]/tarefas/nova`, com a action `criarTarefaERedirecionarAction`.
- **Função:** `criarTarefa`, em `src/lib/projetos-tarefas.ts`. É exclusiva do `ADMIN`.
- **Validações no servidor:**
  - prazo obrigatório e válido;
  - dia da semana entre 0 e 6;
  - antecedência maior que zero;
  - um único tipo de responsável;
  - a pessoa precisa ser ativa e do cliente do projeto, ou o usuário precisa ser ativo e
    ter perfil de equipe.
- **Auditoria:** a tarefa grava `criadoPorId` e `criadoPorNome`.
- **Testes:**
  - `projetos-tarefas-a4.integration.test.ts`: "Administrador cria projeto e tarefa
    recorrente com responsável" e "colaborador não acessa CRUD administrativo";
  - `colaborador-cria-subtarefas.integration.test.ts`: "registra administradora, data e
    hora ao criar a tarefa".

### T2. Listar tarefas (Administradora)

**Como funciona.**
- **Conteúdo:** todas as tarefas ativas de projetos ativos, com cliente, projeto, prazo,
  status e responsável.
- **Filtros:** por cliente, projeto e responsável, como no protótipo `03-listas-projetos-tarefas` (o seletor de tarefa saiu desta lista em 10/12/2026; continua em Subtarefas). O projeto aparece como "Projeto · Cliente". O responsável pode ser pessoa envolvida ou integrante da equipe; "Sem responsável" encontra registros sem nenhum dos dois vínculos. A seleção é aplicada automaticamente e permanece na URL. O filtro considera o responsável direto da tarefa. Ao trocar outro filtro, o responsável é preservado; uma combinação incompatível mostra lista vazia e pode ser limpa em "Todos os responsáveis". Escolher um cliente limita os projetos oferecidos. Os títulos dos seletores ficam disponíveis para leitores de tela; visualmente, a opção selecionada identifica cada campo.
- **Busca:** o campo "Buscar por tarefa, projeto, cliente ou ID" procura sem diferenciar maiúsculas e acentos; todas as palavras digitadas precisam aparecer (nome da tarefa, projeto, cliente ou código `TAR-…`) (16/11/2026).
- **Ordenação:** os cabeçalhos "Tarefa" e "Prazo" alternam a ordem crescente e decrescente; tarefa sem prazo fica no fim.
- **Concluídas:** por padrão, concluídas e canceladas ficam fora; "Mostrar concluídas e canceladas" (`todos=1`) traz a lista completa, com as fechadas depois das abertas.
- **Destaque:** um indicador mostra quantas subtarefas estão sem responsável.
- **Progresso das subtarefas e recorrência:** abaixo do nome, toda linha mostra o código, as
  subtarefas concluídas sobre o total (`2/6 subtarefas`) e, na tarefa recorrente, "Recorrente: mensal",
  como no protótipo (10/12/2026; antes a contagem só aparecia com filtro de responsável). Considera
  todas as subtarefas ativas da tarefa, mesmo atribuídas a outras pessoas; canceladas e desativadas
  ficam fora. Sem subtarefas elegíveis, a contagem não aparece.
- **Responsável:** fica em coluna própria, entre Cliente e Prazo, e mostra "—" quando a
  tarefa não tem responsável. O nome é exibido tanto para pessoa envolvida quanto para usuário da equipe. No celular, o cartão traz a linha "Responsável:" (ou "Sem
  responsável").
- **ID:** a tabela ganha uma coluna **ID** com o código hierárquico do registro, mantido inteiro em uma linha dentro do contêiner rolável; no cartão móvel, o ID aparece em uma linha própria junto ao nome. O código tem a forma `TAR-<cliente>-<projeto>-<tarefa>` e usa sequências locais por projeto.
- **Tabela larga:** se todas as colunas não couberem na largura disponível, aparece a orientação “Deslize para ver as demais colunas”, que permanece visível durante a rolagem, em texto cinza com uma seta discreta.
- **Rolagem:** no desktop, a tabela tem altura máxima adaptada à janela, rolagem vertical e cabeçalho fixo; listas curtas ocupam somente a altura necessária.
- **Acessibilidade:** a área da tabela pode receber foco e ser percorrida pelo teclado.

**Detalhes técnicos.**
- **Indicador:** componente compartilhado `src/ui/rolagem-horizontal.tsx`, usado pela listagem para medir o excesso de conteúdo e mostrar a orientação sem cobrir a tabela.
- **Filtro por responsável (RF-005/RF-037):** `responsavel=pessoa:<id>`, `usuario:<id>` ou `sem`; validado e aplicado no servidor em `listarPrazos`/`listarSubtarefasPrazos`. Parâmetro inválido mostra aviso e resultado vazio. `listarResponsaveisParaFiltro` exige ADMIN e retorna apenas valor e rótulo, com origem e cliente para distinguir pessoas envolvidas. Opções consideram os demais filtros e o toggle, incluem responsáveis inativos ainda vinculados a registros elegíveis e não expõem dados de contato. A agenda continua sem esse filtro.
- **Agregação de progresso (RF-008/RF-039, RN-007/RN-009):** a página solicita a contagem
  pelo terceiro argumento de `listarPrazos`. Uma agregação `groupBy` no servidor, por
  tarefa e status, conta apenas filhos ativos/não cancelados dos ids da seleção.
  Retorna somente números adicionais, preserva o aviso de atribuição e não realiza
  agregação extra na agenda ou nas chamadas que não solicitam progresso. A nova
  contagem não muda o detalhe da tarefa, que continua incluindo canceladas ativas no total.
- **Testes do progresso:** `progresso-subtarefas.integration.test.ts` cobre contagens,
  mistura de responsáveis, filtros/isolamento, inativas/canceladas, mudanças de status,
  retorno mínimo, agenda e perfis negados; `filtro-responsavel.unit.test.ts` cobre
  exibição condicional e texto acessível na tabela e nos cartões.
- **Identificador:** `numeroLocal` é atribuído pelo banco em toda criação de tarefa, inclusive recorrência, e é único dentro do projeto. O CUID continua nas rotas e relações. `identificadores-hierarquicos.unit.test.ts` cobre a formatação; `identificadores-hierarquicos.integration.test.ts` cobre geração concorrente e proteção do contador.
- **Testes do filtro:** `filtro-responsavel.integration.test.ts` (origens, homônimos, nulos, composição, inativos, indicador, agenda e perfis negados) e `filtro-responsavel.unit.test.ts` (parâmetros, URL, seleção sem resultado e nome da equipe na tabela/cartão).
- **Rota:** `/tarefas` (e `/tarefa`, que redireciona para ela).
- **Funções:** `listarPrazos` (com `pendentes: false`), `listarTarefasParaFiltro` e o
  componente `src/app/(painel)/filtros-listagens.tsx`.
- **Atraso:** segue o RN-001. O dia do prazo ainda conta como em dia, e o atraso começa no
  dia seguinte, à meia-noite de Brasília (`estaAtrasada`, com o mesmo "hoje" do semáforo:
  `dataDeHojeEmSaoPaulo`, em `src/lib/datas.ts`). Vale também para o "% em dia" e a agenda.
- **Linhas:** linhas brancas, que passam a cinza-papel (`bg-papel`) ao passar o mouse; sem outra cor de fundo.

### T3. Detalhe e edição da tarefa (Administradora)

**Como funciona.**
- **Detalhe:** mostra os dados da tarefa, as subtarefas (com troca de responsável e de
  status) e os comentários.
- **Ações:** a Administradora muda o status, conclui, edita e desativa a tarefa por essa
  tela.
- **Menu de status:** a etiqueta "Status ▾" abre um menu suspenso, que fecha ao escolher
  uma opção, ao clicar fora dele ou ao apertar Esc. O mesmo vale para o status de cada
  subtarefa.

**Detalhes técnicos.**
- **Rotas:** `/tarefas/[id]` e `/tarefas/[id]/editar`.
- **Funções:** `buscarTarefa` (carrega inclusive desativadas), `atualizarTarefa` e
  `atualizarStatusTarefa`.
- **Alinhamento com o protótipo `05-tarefa` (10/12/2026):**
  - cabeçalho com status, "Editar" e o menu "Mais ações" (`MenuMaisAcoes` em `src/ui`, o mesmo do
    projeto), que hoje só tem "Desativar tarefa"; concluir é pelo próprio menu de status (mesma
    ação do antigo "Marcar como concluída"); a linha de baixo mostra "Recorrente: mensal, todo dia
    30" e "Criada por X em data";
  - resumo com o papel do responsável ("Colaborador externo · Manutenção") e "Cobrar responsável"
    dentro da célula, como link azul na linha do rótulo "Responsável" (no celular, desce para a linha
    de baixo, com área de toque de 44 px); colunas nas proporções do protótipo (1.1fr 1.2fr 1fr 1fr) e
    "Não recorrente" em texto normal cinza (ajuste de 10/12/2026: a faixa estava alta e espaçada demais);
  - faixa do pedido de conclusão pendente (`faixa-pedido-conclusao.tsx`), com Ver comprovantes,
    Rejeitar (motivo obrigatório numa janela) e Confirmar conclusão, pela mesma ação do bloco de
    comprovantes;
  - subtarefa com ícone de situação no lugar da coluna de status (o status fica dentro dela, ao
    lado de "Editar subtarefa" e "Cobrar responsável"), selos "Conclusão solicitada", "Aguardando
    resposta" e "Mensagem a responder" e a linha "Última cobrança em";
  - rodapé "Ocorrências anteriores" da série recorrente, com os comprovantes arquivados e a lista
    das ocorrências;
  - coluna lateral com Configuração (periodicidade curta, aviso antecipado, selo Sim/Não do
    "Responsável pode criar subtarefas"), "Quem acessa esta tarefa" (`listarQuemAcessaTarefa`) e
    Registro.
  Regras em `src/lib/tarefa-detalhe-regras.ts`; testes `tarefa-detalhe-regras.unit.test.ts`,
  `tarefa-detalhe.integration.test.ts` e `acesso-projeto.*.test.ts`.
- **Documentos de apoio (10/12/2026):** bloco na coluna lateral com "Adicionar" (nome e link `http`/`https`), ícone de
  pasta ou arquivo e a origem ("Drive ↗"). O documento fica em `documentos.tarefaId`, com o cliente e o projeto da
  tarefa; o servidor confere que a tarefa é do projeto informado. Não aparece no bloco "Documentos" do projeto nem no
  portal: o CLIENTE não lê documento de tarefa (RLS `documentos_select`). O colaborador vê os documentos da tarefa em
  `/minhas-tarefas/[id]`, só leitura. A próxima ocorrência da série recorrente leva os documentos ativos
  (`concluir_tarefa`); a duplicação não leva.
- **Duplicar tarefa pela administração (10/12/2026):** item "Duplicar tarefa" no menu "Mais ações", que abre
  `/tarefas/[id]/duplicar` (nome, prazo e responsável). A função `duplicar_tarefa` copia o mesmo que a duplicação do
  interno (descrição, comprovante exigido e subtarefas não canceladas como "A iniciar"; nunca recorrência, datas e
  responsáveis das subtarefas, envios nem documentos) e grava `DUPLICADO` no histórico. O responsável segue a regra da
  criação pela administração; o colaborador externo da original não vem sugerido, porque a tarefa nova passa pela
  conferência da empresa dele. Análise: [tarefa-documentos-e-duplicar](../analises/tarefa-documentos-e-duplicar.md);
  testes `tarefa-documentos-e-duplicar.integration.test.ts` e `tests/browser/tarefa-documentos-e-duplicar.spec.ts`.
- **Status possíveis (RF-024):** A iniciar, Em andamento, Aguardando documento do cliente,
  Visita/reunião agendada, Protocolado, Sob análise do órgão ambiental, Com exigência a
  cumprir, Concluído e Cancelado.

### T4. Responsável e atribuição automática (RN-006)

**Como funciona.**
- **Acesso automático:** quando o responsável é uma pessoa do cliente **com acesso ao
  sistema**, ela passa a ver a tarefa sem nenhum passo extra.
- **Troca de responsável:** a pessoa anterior perde esse acesso.
- **Integrante da equipe:** quando o responsável é da equipe, ele também recebe o acesso à
  tarefa.

**Detalhes técnicos.**
- **Registro do acesso:** cria ou remove `Atribuicao` (`entidadeTipo = TAREFA`) na mesma
  transação da criação ou edição. O código está em `sincronizarAtribuicaoAutomatica` e
  `atualizarTarefa`.
- **Teste:** `tarefas-rn006.integration.test.ts`, que cobre pessoa com e sem acesso,
  idempotência e troca para outra pessoa ou para ninguém.

### T5. Recorrência (RF-006, RN-008)

**Como funciona.**
- **Periodicidades:** semanal, mensal, trimestral, semestral ou anual.
- **Próxima ocorrência:** ao concluir uma ocorrência, a próxima é criada automaticamente
  com status "A iniciar", o mesmo responsável e as subtarefas da anterior.
- **Semanal:** repete no dia da semana escolhido em "Repetir em".
- **Demais periodicidades:** repetem no mesmo dia do mês do prazo original. Em mês mais
  curto usa o último dia (31/01 vira 28/02 e depois volta a 31/03).
- **Subtarefas copiadas:** entram apenas as ativas e não canceladas, com status "A iniciar"
  e o prazo deslocado na mesma proporção. **Elas não levam o responsável** e
  aparecem como "sem responsável" na listagem.
- **Encerrar a série:** basta editar a tarefa e escolher "Sem recorrência".

**Detalhes técnicos.**
- **Cálculo da data:** `calcularProximaOcorrencia`, em `src/lib/regras-projetos-tarefas.ts`,
  sempre ancorado em `prazoOriginal`. A ocorrência a que o prazo atual pertence é a maior data da
  série que não passa dele, então um prazo prorrogado (por exemplo 31/01 para 01/02) não pula um
  ciclo: a próxima continua 28/02. Limite: semanal sem `diaSemana` (só dado antigo) soma sete dias
  ao prazo atual e acompanha a prorrogação.
- **Criação da ocorrência:** a função SQL `concluir_tarefa` cria a próxima ocorrência na
  mesma transação da conclusão, sem duplicar se já existir uma com a mesma série e o mesmo
  prazo. A versão vigente está em `20261214191000_classificacao_documentos`.
- **Foto de exemplo:** o objeto vai para o bucket antes de o restante do formulário ser validado; se a validação falhar depois, sobra um objeto sem referência (limite aceito, porque o sistema nunca apaga objetos do bucket).
- **Subtarefas copiadas:** o prazo de cada cópia é o da próxima ocorrência mais a distância da
  subtarefa até a **data da série** da ocorrência atual (`dataDaSerieDaOcorrencia`, passada a
  `concluir_tarefa` em `p_prazo_serie`), e não até o prazo vigente. Assim, prorrogar a tarefa
  (pedido de prazo aprovado ou edição da administração) não desloca as subtarefas da ocorrência
  seguinte; sem prorrogação o resultado é o de sempre. A prorrogação da própria subtarefa continua
  sendo herdada pela cópia. Semanal sem dia fixo (só dado antigo) mede pelo prazo vigente.
- **Edição junto da conclusão:** a próxima tarefa usa o prazo, a frequência e o dia semanal
  salvos. Se a frequência ou o dia semanal mudar no mesmo formulário, as subtarefas copiam
  a distância em relação à data da série anterior à edição. Escolher **Sem recorrência** e
  concluir encerra a ocorrência sem gerar outra. O formulário mostra a próxima data antes
  de salvar. [Análise aprovada](../analises/conclusao-tarefa-recorrente-pela-edicao.md)
- **Campos da série:** `serieId`, `prazoOriginal`, `periodicidade` e `diaSemana`. Tarefas
  semanais antigas receberam o dia da semana do próprio prazo.
- **Testes:**
  - `projetos-tarefas.unit.test.ts` (RN-008): periodicidades, meses curtos, dia
    escolhido, prazo prorrogado dentro do ciclo e data da série (todas as âncoras de 1 a 31);
  - `pedidos-prazo.integration.test.ts`: subtarefas da próxima ocorrência de uma tarefa prorrogada;
  - `projetos-tarefas-a4.integration.test.ts`: "persiste e aplica o dia semanal escolhido
    na próxima ocorrência".

### T6. Concluir tarefa

**Como funciona.**
- **Pedido:** ADMIN_INTERNO e ADMIN_EXTERNO solicitam a conclusão das tarefas pelas quais
  já tinham permissão para concluir. A tarefa mantém o status atual enquanto Talita decide.
- **Decisão:** ADMIN confirma ou rejeita qualquer pedido; o colaborador interno atribuído ao
  projeto decide apenas o pedido de um colaborador externo (comprovantes). Rejeitar mantém o
  status anterior e aceita comentário opcional, que passa a ser **obrigatório** quando o pedido
  traz comprovantes; o solicitante pode retirar seu próprio pedido pendente.
- **Após confirmar:** o status passa a concluído e o colaborador não pode mais editar a
  tarefa. ADMIN continua podendo editar e reabrir.
- **Conclusão pela administração:** a edição e a troca rápida de status passam pela mesma
  operação. Se houver pedido pendente, a conclusão confirma o pedido. Pela edição, os
  campos, a confirmação e a próxima ocorrência são gravados na mesma transação. Se o pedido
  exibido tiver sido alterado antes do salvamento, a tela orienta recarregar. Uma edição
  posterior com o status **Concluído** não reaplica a conclusão nem reenvia o aviso.
- **Recorrência:** a próxima ocorrência só é criada depois da confirmação, na mesma
  operação que conclui a tarefa. Pedidos retirados ou rejeitados não criam ocorrências.
- **Histórico:** pedidos, retiradas e decisões ficam registrados; existe no máximo um
  pedido pendente por tarefa. Conclusões existentes antes desta mudança continuam válidas.
- **Anexos de apoio (15/12/2026):** ao pedir a conclusão de uma tarefa ou subtarefa própria
  que dispense comprovante obrigatório, o interno pode anexar até cinco arquivos de 10 MB
  no Painel, em Minhas tarefas ou no detalhe. O prazo continua contando. Os arquivos são
  privados. Só o autor com acesso atual ao item e a administração podem abrir os anexos
  enviados, que ficam disponíveis no pedido e após a decisão. Rascunhos ficam com o autor.
  [Análise aprovada](../analises/interno-anexo-opcional-conclusao.md)

**Detalhes técnicos.**
- **Funções:** `solicitarConclusao`, `cancelarSolicitacaoConclusao` e
  `decidirSolicitacaoConclusao` em `src/lib/projetos-tarefas.ts`; `concluir_tarefa` é
  chamada na aprovação e preserva a criação atômica da próxima ocorrência.
- **Permissão:** solicitação e decisão são validadas no servidor e no RLS/SQL; o status da
  tarefa só pode ser alterado diretamente por ADMIN. Solicitações exigem item ativo,
  cliente ativo e vínculo/responsável permitido.
- **Interface:** `/minhas-tarefas/[id]` permite pedir ou retirar; a fila ADMIN fica em
  `/subtarefas`, com atalhos pelas notificações.
- **Testes:**
  - `aprovacao-conclusao.integration.test.ts`: permissões, retirada, rejeição,
    comentário, aprovação e bloqueio pós-aprovação;
  - `projetos-tarefas-a4.integration.test.ts`: recorrência somente após aprovação;
  - `conclusao-actions.unit.test.ts`: ADMIN conclui diretamente e colaboradores solicitam confirmação;
  - migration `fix_concluir_tarefa_nulo`: garante a recusa quando a comparação de
    permissão envolve `NULL`.

### T6b. Comprovante exigido e envio pelo colaborador (etapa 1)

**Como funciona.**
- **Configurar (só ADMIN):** nos formulários de tarefa e de subtarefa, "Exigir comprovante para
  concluir" liga a quantidade (1 a 20) e a lista "o que enviar" (um item por linha). A tarefa
  recorrente leva a exigência para a próxima ocorrência (e para as subtarefas copiadas).
- **Enviar (colaborador responsável):** em `/minhas-tarefas/[id]` o item que exige comprovante
  mostra a lista "o que enviar", o aviso de privacidade, "Tirar foto", "Galeria ou arquivo", o
  contador "N de M arquivos exigidos" e a observação opcional. O botão "Enviar comprovante" só
  liga com a quantidade exigida. Cada arquivo sobe sozinho como rascunho; o envio cria o pedido
  de conclusão com os arquivos. O item passa a "Aguardando conferência".
- **Conferir:** ADMIN (em `/tarefas/[id]`) e o interno do projeto (em `/minhas-tarefas/[id]`)
  veem os arquivos, a observação e o autor com data e hora do servidor; confirmam o envio (a
  tarefa conclui e a recorrência segue) ou devolvem com motivo. Pedido com comprovantes não é
  decidido na fila nem no painel: ali há o atalho "Conferir comprovantes".
- **Devolução:** o item volta ao colaborador em "Devolvidas para correção", com o motivo.
  O novo envio é outro pedido; o anterior fica no histórico do item.
- **O prazo para durante a conferência (etapa 2, 23/11/2026):** enquanto houver pedido pendente com
  arquivos, o item está "em conferência": sai de atraso, de "vence em breve" e do aviso de prazo, e o
  selo mostra "Enviado em dd/mm" (dia do envio, no horário de Brasília). Aprovado, o item conclui;
  devolvido ou retirado, o prazo volta a contar na hora, **com a mesma data** (os dias da conferência
  não são somados). Pedido sem arquivo (item que não exige comprovante) continua contando. A pausa
  vale só para o item que recebeu o pedido: o pedido de uma subtarefa não pausa a tarefa-mãe. É
  derivada do pedido e vem de uma função única, `src/lib/prazo-em-conferencia.ts`
  ([análise](../analises/comprovantes-etapa2-prazo.md)). Desde 24/11/2026 ela lê `quantidadeArquivos`,
  guardada no próprio pedido e mantida pelo banco, e não a contagem dos arquivos: quem lê o pedido mas
  não lê os arquivos (RLS) vê a mesma pausa que a administração
  ([análise](../analises/pausa-prazo-visibilidade-pedido.md)).

**Foto de exemplo (etapa 4a, 24/11/2026).** A administração pode anexar, trocar ou remover uma imagem JPEG, PNG ou WebP de até 10 MB no formulário da tarefa. O colaborador vê a imagem na tela de envio; a rota autenticada consulta a tarefa com RLS, recusa CLIENTE explicitamente e responde 404 indistinto, sem cache e com `nosniff`. Ao desmarcar a exigência, o envio de foto é ignorado e a foto atual é mantida. A chave não usa o nome do arquivo. Trocar ou remover não apaga o objeto anterior; recorrências, subtarefas copiadas e projetos duplicados apontam para a mesma chave. A implementação fica em `foto-exemplo.ts`, `storage.ts`, `api/comprovantes/exemplo/[tipo]/[id]`, `CamposComprovante`, `duplicar-projeto.ts` e na migration `20261124160000_foto_exemplo_comprovante`.

**Detalhes técnicos.**
- **Dados:** colunas `comprovanteExigido`, `comprovanteQuantidade`, `comprovanteInstrucoes` e `comprovanteExemploChave` em
  `tarefas` e `subtarefas`; `observacaoEnvio` em `solicitacoes_conclusao`; tabela
  `arquivos_comprovante` (rascunho sem pedido; depois do envio, imutável e nunca apagada);
  `quantidadeArquivos` em `solicitacoes_conclusao` (24/11/2026), atualizada por um gatilho quando um
  arquivo entra no envio; o gatilho de imutabilidade recusa mudá-la de outro jeito.
- **Banco:** `registrar_arquivo_comprovante` (anexar, só item aberto que exige e sem envio
  pendente, até 20 arquivos), `solicitar_conclusao` (agora confere a quantidade e anexa os
  rascunhos), `pode_decidir_solicitacao_delegada` e `habilitar_decisao_delegada` (decisão do
  interno, válida só para o pedido habilitado e só na transação). RLS: ADMIN vê tudo, o autor vê
  os próprios, o interno do projeto vê os já enviados; só o rascunho do autor pode ser apagado.
- **Arquivos:** `src/lib/comprovantes-arquivos.ts` (tipo pelo conteúdo, limites, nome seguro,
  situação do envio), `src/lib/comprovantes.ts` (storage e rascunhos), rotas
  `POST /api/comprovantes` (um arquivo por requisição, por causa do limite de 12 MB do proxy),
  `GET` e `DELETE /api/comprovantes/[id]`. A foto é reduzida no navegador (até 2048 px).
- **Testes:** `comprovantes.integration.test.ts` (permissão, RLS, quantidade, devolução com
  motivo, recorrência), `comprovantes-arquivos.unit.test.ts`, `comprovantes-rotas.unit.test.ts`
  e a jornada `tests/browser/comprovantes.spec.ts`.

**Testes da foto de exemplo:** `foto-exemplo.integration.test.ts` cobre leitura por perfil e item, bloqueio do CLIENTE, escrita por ADMIN e cópia na recorrência e duplicação; `foto-exemplo.unit.test.ts` cobre bytes, limite de tamanho, chave gerada no servidor e a decisão de manter a foto quando a exigência é desmarcada; `tests/browser/foto-exemplo.spec.ts` cobre o envio pela administração e a visualização pelo externo em 375 px e desktop.

### T6c. Lista e resumo da tarefa (18/11/2026)

**Como funciona.**
- **Lista `/tarefas`:** abaixo do nome do responsável aparece o papel dele: Administração, Colaborador interno, Colaborador externo (inclui a pessoa envolvida que tem acesso) ou Pessoa do cliente (pessoa envolvida sem acesso).
- **Resumo da tarefa:** a célula "Recorrência" vira "Próxima ocorrência" (data e periodicidade, com a nota "Criada automaticamente ao concluir esta") enquanto a tarefa recorrente está aberta e a série segue ativa. Concluída, cancelada, desativada, sem prazo ou com a série encerrada, volta a mostrar a "Recorrência".
- **PDF:** o botão de situação do prazo da tela (Atrasados, Vencem em até N dias, No prazo, Sem prazo) passa a valer também na exportação (ver T13).

**Detalhes técnicos.** `papelDoResponsavel` (`src/lib/papel-responsavel.ts`), `proximaOcorrenciaDaTarefa` (`src/lib/regras-projetos-tarefas.ts`, usa `calcularProximaOcorrencia`, a mesma conta da conclusão e da agenda) e `situacaoDoItem` e `filtrarPorSituacao` (`src/lib/lista-tarefas.ts`). Sem dado novo e sem mudança de permissão. Testes: `papel-responsavel.unit.test.ts`, `proxima-ocorrencia-tarefa.unit.test.ts` e `situacao-lista-tarefas.unit.test.ts`.

### Pedido de prazo e impedimento (etapa 3 dos comprovantes)

No detalhe da tarefa, o colaborador externo responsável pode pedir uma nova data ou informar
um impedimento pelo botão **Não consigo cumprir este prazo**. O motivo é obrigatório.
Em conferência ou com o item fechado, o envio fica bloqueado. Item sem prazo aceita impedimento.

A administração e o colaborador interno atribuído ao projeto encontram os pendentes no painel
**Aguardando sua decisão** e respondem no detalhe do item. A recusa exige resposta.
A decisão libera o item para novo pedido. **Só o autor retira** o próprio pedido pendente
(a administração e o interno recusam, com resposta; a função do banco recusa qualquer outro perfil), e o
fechamento do item cancela pedidos pendentes. A aprovação continua permitida com o item em conferência
de comprovantes: a pausa e o prazo novo se combinam.

A aprovação da prorrogação grava a data solicitada e guarda no histórico o prazo na abertura
e o prazo substituído. Se houver edição de prazo entre o pedido e a aprovação, a tela pede
confirmação da data vigente. A prorrogação fica antes da próxima ocorrência da série e
conserva a âncora `prazoOriginal`. Na série semanal legada sem dia fixo, o cálculo existente
soma sete dias ao prazo vigente. Pedidos aguardando decisão e impedimentos mantêm a contagem
do prazo. Aceitar impedimento registra a decisão para o autor.

### Mensagens com a Múltiplus (etapa 4c dos comprovantes)

O colaborador externo conversa com a equipe dentro do item (tarefa ou subtarefa), numa conversa **só dele**, separada dos comentários internos. É texto simples, até 2.000 caracteres, sem anexo (arquivo vai pelo envio de comprovante), e **imutável**: não se edita nem se apaga.

- **Quem escreve:** o externo, só no item dele e enquanto o item estiver aberto; a administração e o interno atribuído ao projeto respondem ao externo responsável, inclusive com o item fechado.
- **Quem lê:** a administração lê todas; o interno atribuído lê as do projeto; o externo lê só a dele e **só enquanto for o responsável** (depois de uma troca, o novo responsável não vê a conversa do anterior, e o anterior perde o acesso). O cliente nunca vê.
- **Na tela:** `/minhas-tarefas/[id]` (cartão **Mensagens com a Múltiplus** para o externo; uma conversa por externo responsável para o interno) e `/tarefas/[id]` (administração), no item e em cada subtarefa. Os pedidos de prazo e a resposta seguem no cartão próprio da etapa 3.
- **Avisos:** veja `notificacoes.md`. O aviso não leva o texto.

**Detalhes técnicos.** Tabela `mensagens_item` (só `SELECT` para a role da aplicação, gatilho contra `UPDATE`); escrita pela função `enviar_mensagem_item` (confere perfil, responsável, item aberto e texto); `externos_responsaveis_do_item` diz à equipe a quem escrever; a conversa guarda o nome do externo (`externoNome`) e o do autor, e a tela não consulta usuários; `src/lib/mensagens-item.ts`, `mensagens-item-regras.ts` e `mensagens-item-avisos.ts`; telas em `src/app/(painel)/minhas-tarefas/[id]/mensagens/`. Testes: `mensagens-item.integration.test.ts` (RLS, função, imutabilidade, troca de responsável, comentários fechados ao externo e carga pela biblioteca), `mensagens-item-avisos.integration.test.ts`, `mensagens-item-regras.test.ts` e a jornada `mensagens-item.spec.ts`.

### Aba "Da equipe" e PDF do colaborador (Fase 3)

**Como funciona.** Em `/minhas-tarefas` o colaborador interno tem duas abas: **Minhas** (como antes) e **Da equipe** (`?aba=equipe`), que traz as tarefas e subtarefas ativas de **todos os projetos atribuídos a ele**, de qualquer responsável. A coluna **Responsável** mostra o nome e o papel de cada um: "Você" (colaborador interno), "Colaborador externo", "Equipe Múltiplus" ou, para a pessoa do cliente sem conta, "Sem acesso ao sistema". Nos itens de outras pessoas ele consulta, **confere** (botão escuro, quando um colaborador externo enviou comprovante) e **cobra** (link discreto, só no item atrasado, Fase 4b-1). Desde 11/12/2026, nos itens em que ele é o responsável há o mesmo **Concluir** da aba "Minhas" (antes a aba era só leitura); a permissão não mudou, porque o pedido de conclusão já era dele. Concluídas e canceladas só aparecem com "Mostrar concluídas e canceladas". Os filtros (cliente, projeto, responsável, tipo, situação do prazo e busca) e o "Limpar filtros" preservam a aba.

O botão **Exportar PDF** (Minhas tarefas, Meus projetos e a página do projeto) gera o documento com **exatamente o que a tela mostra**, na aba e com os filtros ativos. O documento não leva valor contratado, número da proposta, laudo, e-mail nem telefone. A administração continua exportando as listas dela; o interno não acessa essas listagens, e a administração não acessa as dele.

**Detalhes técnicos.** Banco: a função `responsaveis_da_equipe(ids)` (`SECURITY DEFINER`, só `ADMIN` e `ADMIN_INTERNO`, refaz o escopo por projeto atribuído) devolve nome, se é externo e o vínculo com a pessoa envolvida, porque o interno só lê a própria linha de `usuarios`. A leitura dos itens é pela RLS que já existia (`tarefas_select` e `subtarefas_select`). Código: `src/lib/itens-da-equipe.ts` (consulta e seleção da aba), `src/lib/minhas-tarefas-selecao.ts` (seleção da aba "Minhas"), `src/lib/exportacao-pdf-colaborador.ts` e a rota `/api/exportacao-pdf/[listagem]`, que aceita `minhas-tarefas`, `meus-projetos` e `meu-projeto` só para `ADMIN_INTERNO`. Projeto fora do escopo dá o mesmo erro de projeto inexistente. Testes: `itens-da-equipe` (unitário e integração), `exportacao-pdf-colaborador` e `comentarios-colaborador-interno` (integração) e a jornada `colaborador-equipe.spec.ts`.

**Limitações.** A agenda do interno ganhou PDF em 12/12/2026 (veja `agenda.md`). A escrita do interno em tarefas está na seção seguinte e nas entregas 3b-2 e 3b-3.

### Escrita do colaborador interno: criar e duplicar (Fase 3b-1)

**Como funciona.** O botão **Novo** da barra superior do interno tem só **Nova tarefa** e **Nova subtarefa** (nada de projeto, cliente ou usuário). **Nova tarefa** abre em `/meus-projetos/nova-tarefa`: escolhe o projeto entre os atribuídos a ele (com um só, já abre nele; o projeto dele também tem o botão "Nova tarefa") e preenche nome, descrição, prazo, status (os sete intermediários) e responsável. A tarefa é **simples**: recorrência, antecedência, comprovante exigido e a liberação de subtarefa continuam só da administração. **Nova subtarefa** pelo Novo escolhe a tarefa aberta e leva ao mesmo formulário de "+ Nova subtarefa" da página da tarefa, que agora vale para o interno em **qualquer tarefa aberta dos projetos dele**, sem a liberação por tarefa (o externo continua preso a ela). **Duplicar tarefa** (botão na página da tarefa, `/minhas-tarefas/[id]/duplicar`) pede nome, novo prazo e responsável e copia descrição, comprovante exigido e instruções, a liberação de subtarefa e as subtarefas não canceladas, **sem** recorrência, datas, responsáveis das subtarefas nem envios de comprovante; a cópia nasce "A iniciar".

**Quem pode ser responsável.** Só alguém do projeto: colega interno atribuído a ele, externo que já tem atribuição em tarefa ou subtarefa do projeto, ou pessoa envolvida do cliente. A administração e usuários de fora não entram. Colocar um externo novo no projeto continua sendo da administração.

**Detalhes técnicos.** Migration `20261202120000_interno_cria_itens`. `tarefas_insert` e `subtarefas_insert` ganharam o ramo do interno atribuído ao projeto, que exige tarefa simples, subtarefa sem comprovante e responsável válido, e o histórico passa por funções do banco. Funções `SECURITY DEFINER` (todas com `search_path` fixo, `REVOKE` de `PUBLIC` e `GRANT` à role da aplicação): `interno_atribuido_ao_projeto`, `responsavel_valido_no_projeto` (a regra de quem pode ser responsável, usada na RLS e na aplicação), `listar_responsaveis_do_projeto` (só id, nome e se é externo, porque o interno lê só a própria linha de `usuarios`), `sincronizar_atribuicoes_da_tarefa` (dá o acesso TAREFA ao responsável a partir do que a tarefa já guarda; `atribuicoes_write` continua fechada ao interno), `duplicar_tarefa_pelo_interno` e `registrar_historico_item`. Tabela nova `historico_itens`, **só de inserção** (sem `GRANT` de escrita, gatilho contra `UPDATE`, leitura para a administração e para o interno atribuído); a 3b-1 grava os eventos `CRIADO` e `DUPLICADO`. O código fica em `src/lib/escrita-do-interno.ts`, nas actions `minhas-tarefas/escrita-actions.ts` e em `criarSubtarefa` (ramo do interno). A conta da pessoa envolvida com acesso, para o aviso de atribuição, é resolvida pelo servidor, porque o interno não lê `usuarios`. Testes: `escrita-interno-criar.integration.test.ts` (inclui tentativas diretas contra a RLS), `escrita-do-interno.unit.test.ts` e a jornada `colaborador-escrita.spec.ts`.

**Limitações.** Editar, trocar status, cancelar com motivo e o cartão "Histórico" ficam para a 3b-2 e a 3b-3. O histórico é imutável, mas desde a Fase 4a-1 o banco aceita a única mudança do `ON DELETE SET NULL` (a chave do autor vira nula e o nome fica); a aplicação nunca apaga usuário (RF-039).

### Escrita do colaborador interno: editar e trocar status (Fase 3b-2)

**Como funciona.** Na página da tarefa o interno do projeto vê **Editar** (nome, descrição, prazo e responsável, em `/minhas-tarefas/[id]/editar`), o menu **Status da tarefa** no cabeçalho (os sete intermediários: A iniciar, Em andamento, Aguardando documento do cliente, Visita/reunião agendada, Protocolado, Sob análise do órgão ambiental e Com exigência a cumprir; Concluído e Cancelado têm fluxo próprio) e, em cada subtarefa em andamento, **Editar subtarefa** (título, descrição, prazo e responsável). Item concluído ou cancelado não se edita. Regras que o banco impõe: o **prazo de tarefa recorrente** (e o dos itens dela) só a administração altera; **com pedido de conclusão aguardando decisão**, o prazo e o status não mudam até a decisão; o responsável novo precisa ser alguém do projeto, mas **quem já é o responsável pode ser mantido** mesmo que a administração o tenha escolhido de fora da lista do interno. Quem passa a responder pelo item recebe o aviso de atribuição, e o responsável antigo perde o acesso à tarefa (como na edição da administração).

**Histórico.** O cartão **Histórico de alterações** (na tarefa do interno e na da administração) lista, do mais novo para o mais antigo, quem fez o quê: criada, duplicada, nome ou descrição editados, prazo, responsável e status, com o antes e o depois, inclusive o das subtarefas. Registra o que o colaborador interno faz; as edições da administração ainda não entram nele.

**Detalhes técnicos.** Migration `20261202140000_interno_edita_itens`. **Nenhuma política de UPDATE foi aberta ao interno.** A escrita está em três funções `SECURITY DEFINER` (`editar_tarefa_pelo_interno`, `alterar_status_da_tarefa_pelo_interno`, `editar_subtarefa_pelo_interno`), que conferem perfil, atribuição ao projeto, item aberto e as regras acima, travam o item, gravam o histórico e devolvem as contas a avisar. Os gatilhos RN-007 e RN-004 ganharam uma passagem exclusiva para essas funções (a sessão marca o item e quem escreve é a dona das tabelas), então a atualização direta do interno continua barrada. `inserir_historico_item` passou a gravar a hora do relógio e um id que começa por ela, para a ordem dos eventos gravados juntos ser a real. O código está em `src/lib/escrita-do-interno.ts` (que também limpa a mensagem do banco para o texto da regra), nas actions de `minhas-tarefas/escrita-actions.ts` e em `src/app/(painel)/historico-item.tsx`. Testes: `escrita-interno-editar.integration.test.ts` e a jornada `colaborador-edicao.spec.ts`.

**Limitações.** A etiqueta da subtarefa não é editável pelo interno. (Cancelar com motivo saiu na 3b-3 e o histórico das edições da administração na Fase 4a-1.)

### Escrita do colaborador interno: cancelar com motivo (Fase 3b-3)

**Como funciona.** Para itens abertos e sem bloqueio, o interno do projeto encontra **Cancelar tarefa** em **Mais ações** e **Cancelar subtarefa** na linha expandida. As duas abrem uma página que pede o **motivo** (5 a 1.000 caracteres) e avisa o que acontece: cancelar a tarefa cancela também as subtarefas abertas dela, com o mesmo motivo; as já concluídas ou canceladas ficam como estão. Não dá para desfazer. O motivo fica no **Histórico de alterações** (evento "Cancelada") e vai no aviso. Recusas do banco: item concluído ou cancelado; **pedido de conclusão aguardando decisão** no item (na tarefa, também em subtarefa dela), que precisa ser decidido antes; **tarefa recorrente** (e os itens dela), que só a administração cancela, porque cancelar uma ocorrência mexe na série. Os pedidos de prazo pendentes são cancelados junto, pelo gatilho que já existia.

**Avisos.** Evento novo `TAREFA_CANCELADA` ("Item cancelado"): vai para a **administração** e para **quem respondia pelos itens cancelados** (a conta da pessoa envolvida, quando ela tem acesso), nunca para o autor nem para o cliente. O aviso leva o motivo (até 300 caracteres). E-mail e aviso no sistema vêm ligados para todos os perfis e podem ser ajustados em Configurações.

**Detalhes técnicos.** Migration `20261202160000_interno_cancela_itens` (valor novo do enum em transação própria, preferências do evento e a função `contas_do_responsavel`). `cancelar_item_pelo_interno(tipo, id, motivo)` é `SECURITY DEFINER`, a **única via do interno até "Cancelado"**: nenhuma política de UPDATE foi aberta, e ela usa a mesma passagem dos gatilhos RN-007 e RN-004 da 3b-2. Confere perfil, atribuição ao projeto, item aberto, pedido pendente, recorrência e motivo; trava a tarefa antes das subtarefas; grava o histórico de cada item e devolve as contas a avisar. Código em `src/lib/escrita-do-interno.ts` (`cancelarItemDoInterno`), actions em `minhas-tarefas/escrita-actions.ts` e páginas `/minhas-tarefas/[id]/cancelar` e `.../subtarefas/[subtarefaId]/cancelar`. Testes: `escrita-interno-cancelar.integration.test.ts` e a jornada `colaborador-cancelamento.spec.ts`.

**Limitações.** O cancelamento da administração continua sendo só a troca de status, sem motivo nem aviso (fora desta fase). Tarefa recorrente: só a administração.

### Histórico automático (Fase 4a-1)

**Como funciona.** Tudo o que muda em um projeto, em uma tarefa ou em uma subtarefa fica registrado sozinho no **Histórico de alterações**, seja quem for que mude (administração, colaborador interno ou o sistema) e por qualquer caminho. Cada campo alterado vira um evento, com quem fez, quando, o valor antigo e o novo: nome, descrição, prazo, status, responsável, recorrência e comprovante exigido (na tarefa); título, descrição, prazo, status e responsável (na subtarefa); nome, descrição, proposta, datas e status (no projeto); e **desativar / reativar** (nos três). Salvar um formulário sem mudar nada não grava nada. Sem sessão (rotinas do sistema), o autor aparece como **"Sistema"**. O **valor contratado nunca entra** no histórico.

**Quem vê.** Administração e interno atribuído ao projeto, no cartão "Histórico de alterações" da tarefa (`/tarefas/[id]`, `/minhas-tarefas/[id]`, com os eventos das subtarefas) e agora também do **projeto** (`/projetos/[id]`, `/meus-projetos/[id]`). As alterações do número da proposta, inclusive as antigas, ficam reservadas à administração. Externo e cliente não leem. Ninguém altera nem apaga um evento. O histórico **não é retroativo**: o que mudou antes de 02/12/2026 não foi guardado, e a tela avisa nos itens criados antes dessa data.

**Detalhes técnicos.** Migration `20261202180000_historico_automatico`: `historico_itens` ganhou `projetoId` (um só alvo entre projeto, tarefa e subtarefa) e os eventos `ATIVADO` e `DESATIVADO`; três gatilhos `AFTER UPDATE` (`historico_automatico_projeto`, `_tarefa`, `_subtarefa`) comparam o valor antigo e o novo e chamam `registrar_alteracao_automatica` (`SECURITY DEFINER`, sem `GRANT` à aplicação, autor sempre da sessão). Os gatilhos **ignoram a linha** quando `app.edicao_interno` aponta para ela, porque as funções do interno (3b) já gravam o próprio evento: nenhuma função da 3b foi reescrita. O gatilho de imutabilidade aceita uma única mudança, o autor virar `NULL` (usuário apagado, com o nome mantido), o que elimina a ordem obrigatória de limpeza dos testes. A leitura do projeto exige `interno_atribuido_ao_projeto`. A desativação em cascata (ADR-008) é por herança e não marca os filhos, então desativar um projeto gera um evento só, no projeto. Código em `src/lib/escrita-do-interno.ts` (`listarHistoricoDaTarefa`, `listarHistoricoDoProjeto`) (o cartão `historico-item.tsx` da 4a-1 foi absorvido pela linha do tempo da 4a-2, abaixo). Testes: `tests/integration/historico-automatico.integration.test.ts` e `tests/browser/historico-automatico.spec.ts`.

**Limitações.** O "Cobrar responsável" registrará o evento próprio quando for feito. Mudança de comprovante da subtarefa não é registrada.

### Comentários e histórico: linha do tempo (Fase 4a-2)

**Como funciona.** No projeto e na tarefa (administração e interno), o cartão **Comentários e histórico** junta os comentários e os eventos automáticos numa só lista, **do mais novo para o mais antigo**, com o formulário de comentário no topo e o filtro **Tudo / Comentários / Histórico** (o filtro e o "Mostrar mais" vão na URL, de 30 em 30 até 300, e preservam os demais parâmetros da página). Além das alterações de campo da 4a-1, a linha do tempo traz: **pedido de conclusão** (com a quantidade de comprovantes) e a **decisão** (confirmada, recusada com o motivo, ou pedido retirado); **pedido de prazo ou impedimento** (com o prazo atual e o novo, e o motivo) e a decisão (aprovado, recusado com a resposta, ou retirado); e **documento adicionado** (só o nome, sem o link). Na tarefa entram também os eventos das subtarefas (com "subtarefa X" ao lado); no projeto, só as decisões de conclusão das tarefas e os documentos, para a lista não se encher de pedidos intermediários.

**Quem vê.** Os comentários seguem as regras de antes. Os eventos só a administração e o interno **atribuído ao projeto** leem; interno de outro projeto, externo e cliente recebem lista vazia. A conversa do externo com a Múltiplus (mensagens) não entra. A checagem de atribuição é feita no servidor antes de ler as fontes, porque o interno lê os documentos de qualquer cliente e o nome do documento não pode vazar pela linha do tempo (o teste de integração pegou isso).

**Detalhes técnicos.** Nenhuma migration: os eventos vêm das tabelas que já existem (`historico_itens`, `solicitacoes_conclusao`, `pedidos_prazo`, `documentos`), cada uma lida pela política dela. Código em `src/lib/linha-do-tempo.ts` (junção, filtro, corte e texto de cada evento são funções puras; `listarEventosDaLinhaDoTempo` lê as fontes) e `src/app/(painel)/linha-do-tempo.tsx` (componente das quatro páginas; substituiu o cartão "Histórico de alterações" da 4a-1). `ItemDeComentario` foi extraído de `projetos/comentarios.tsx`, que continua com a lista dentro da subtarefa (do mais antigo para o mais novo, sem histórico). Testes: `tests/unit/linha-do-tempo.unit.test.ts`, `tests/integration/linha-do-tempo.integration.test.ts` e a jornada "a linha do tempo mistura comentário e histórico" em `tests/browser/historico-automatico.spec.ts`.

**Limitações.** Os comentários do projeto e da tarefa passaram a aparecer do mais novo para o mais antigo (antes, do mais antigo para o mais novo), como pede o protótipo. A mensagem do externo, as notificações enviadas e o "Cobrar responsável" não entram. A subtarefa mantém a lista de comentários própria.

### Cobrar responsável (Fase 4b-1)

**Como funciona.** O botão **Cobrar responsável** avisa quem responde por uma tarefa ou subtarefa **abertas**, com um clique e sem texto livre (a mensagem é fixa: "<quem cobrou> pede uma atualização sobre “<item>”. Prazo: dd/mm/aaaa (atrasado há N dias)."). Aparece:

- na **tarefa** e na **subtarefa aberta** ("A iniciar" ou "Em andamento"), para a administração em `/tarefas/<id>` e para o interno atribuído ao projeto em `/minhas-tarefas/<id>`. No detalhe do interno, o botão aparece quando há pelo menos outro responsável com conta ativa e o item está aberto e sem pedido de conclusão pendente;
- na aba **Da equipe** do interno, como "Cobrar", **só no item atrasado** (decisão 5 da análise) e fora de conferência, quando algum responsável tem conta.

**Quem cobra quem.** A administração cobra qualquer responsável com **conta ativa**; o interno, qualquer responsável com conta (externo, outro interno ou administração) de item **de projeto a que está atribuído**. Externo e cliente nunca cobram. Ninguém cobra a si mesmo, e pessoa envolvida **sem conta** não recebe cobrança (a tela explica "sem acesso ao sistema"). Com mais de um responsável com conta, todos são cobrados e cada um ganha o seu evento.

**Limite.** Uma cobrança por item a cada 24 horas, para todos (a segunda recebe "Este item já foi cobrado às HH:mm por <nome>..."). A tarefa e cada subtarefa têm limite próprio. Duas cobranças simultâneas não passam: o item é travado.

**Registro e aviso.** A cobrança grava o evento `COBRANCA` no histórico (autor da sessão e nome do cobrado), que a [linha do tempo](#comentários-e-histórico-linha-do-tempo-fase-4a-2) mostra como "Cobrança enviada · Para <nome>". O aviso vai ao cobrado, no sistema e por e-mail conforme a preferência do perfil dele (os dois ligados por padrão), leva só o item, o prazo e quem cobrou, e abre o item na tela certa do perfil. O cliente nunca recebe. Se o aviso falhar, a cobrança continua registrada.

**Detalhes técnicos.** Migration `20261203100000_cobrar_responsavel`: valor `COBRANCA` no enum de avisos, preferências por perfil, `CHECK` do histórico ampliada e a função `cobrar_responsavel(tipo, id)` (`SECURITY DEFINER`, só a role da aplicação executa), que confere perfil, atribuição, estado do item (reaproveita `item_do_pedido_prazo` e `responsaveis_da_equipe`), limite e grava o evento. A aplicação só chama a função e envia o aviso (`src/lib/cobranca.ts`; regras puras em `src/lib/cobranca-regras.ts`; ação e botão em `src/app/(painel)/cobranca/`). Testes: `tests/unit/cobranca-regras.unit.test.ts`, `tests/integration/cobrar-responsavel.integration.test.ts` (perfis, estado, limite, simultaneidade, registro) e `tests/browser/cobrar-responsavel.spec.ts`. Análise: [fase4-cobrar-responsavel](../analises/fase4-cobrar-responsavel.md).

**Outros atalhos.** No Painel do interno, **Aguardando outras pessoas** oferece **Cobrar** nas subtarefas com responsável elegível. Em **Avisos**, a administração pode cobrar nos avisos de escalada. A [proposta de estender esse atalho ao interno](../analises/interno-cobranca-nos-avisos.md) aguarda aprovação.

### T7. Desativar e reativar (RF-039)

**Como funciona.**
- **Nada é apagado de fato:** a tarefa desativada some das listas e dos cálculos, e pode
  ser reativada pela Administradora.
- **Na tela:** o botão aparece como **"Desativar"** e pede confirmação antes de desativar a tarefa.

**Detalhes técnicos.**
- **Código:** `excluirTarefaAction` → `definirAtivoTarefaAction(id, false)` →
  `definirAtivo` (`src/lib/desativacao.ts`), exclusivo do `ADMIN`.
- **Teste:** `projetos-tarefas-a4.integration.test.ts`, "Administrador exclui tarefa
  apenas de forma lógica e pode restaurá-la".

### T8. Minhas tarefas (colaboradores)

**Como funciona.**
- **Busca e filtros (16/11/2026):** campo "Buscar por nome, projeto, cliente ou ID", filtros de cliente e projeto e os botões de situação do prazo com contagem. "Minhas / Da equipe" (aprovada em 23/11/2026, mas muda permissão de leitura e começa por uma análise) e Exportar PDF do protótipo seguem de fora.
- **Tarefas e subtarefas juntas (23/11/2026, colaborador interno).** A lista traz também as subtarefas em que ele é o responsável, com código, tarefa de origem, prazo e status. Tipo, busca, cliente, projeto, prazo e espera valem para os dois tipos. Os filtros ficam na URL e são aplicados no PDF.
- **Ação na linha (23/11/2026):** a coluna **Ação** tem "Concluir" nos itens dele que estão abertos e sem pedido pendente. O botão **não conclui direto**: envia o pedido de conclusão (a mesma ação da página do item), e a administração continua confirmando. Se o item exige comprovante, a linha mostra "Enviar comprovante", que leva à página do item. Item de outra pessoa, já pedido, fechado ou desativado não tem ação.
- **Aguardando outras pessoas.** Desde 15/12/2026, `?aguardando=1` filtra as duas abas por espera de documento do cliente, órgão, confirmação ou responsável pela subtarefa. A contagem corresponde às linhas após aplicar os demais filtros. **Minhas** pode representar a dependência de uma subtarefa de colega pela linha da tarefa. **Da equipe** mostra a própria subtarefa visível. O status e o prazo do item seguem suas regras, inclusive quando uma espera também está atrasada. [Análise aprovada](../analises/interno-aguardando-outras-pessoas.md).
- **Lista:** o colaborador vê, em ordem de prazo, as tarefas em que é responsável, está
  atribuído, ou é responsável por alguma subtarefa. Os cartões se reorganizam em uma
  coluna no celular e mantêm visíveis o prazo e o status.
- **Na tarefa:** ele conclui a tarefa (se tiver permissão), conclui as próprias subtarefas
  e comenta. A descrição aparece ao lado das subtarefas no desktop e abaixo no celular;
  o indicador em cada subtarefa mostra que ela pode ser expandida.
- **O que ele vê:** o cliente e o projeto, mas não dados restritos como o valor
  contratado.

**Detalhes técnicos.**
- **Rotas:** `/minhas-tarefas` e `/minhas-tarefas/[id]`.
- **Funções:** `listarTarefasAtribuidas` (que passou a devolver `meu`, se o item é dele), `listarSubtarefasAtribuidas` (só colaborador interno) e `buscarTarefaParaColaborador`, que calcula
  `podeConcluirTarefa` e `podeCriarSubtarefas`. As regras do tipo e da ação da linha estão em `src/lib/minhas-tarefas-lista.ts`.
- **RLS:** migrations `sprint4a_rls_rn007`, `rls_heranca_projetos_tarefas` e
  `acesso_contextual_tarefa`.
- **Visibilidade:** o colaborador interno atribuído ao projeto chega às demais tarefas
  pela tela Meus Projetos.
- **Testes:** `projetos-tarefas-a4.integration.test.ts`, com os três casos de "vê apenas
  o projeto e a tarefa relacionados".

### Detalhe da tarefa do colaborador interno (`05-tarefa`)

- A trilha leva a **Meus projetos**, à ficha do cliente e ao projeto. O cabeçalho reúne o menu de status intermediários, **Editar** e **Mais ações** com duplicação e cancelamento conforme as regras vigentes.
- Pedir conclusão sem comprovante abre um diálogo com comentário opcional. O prazo continua contando nesse caso. O item com comprovante exigido usa o formulário de envio. Durante a conferência, cada pedido que o interno já pode decidir aparece em uma faixa com atalho para o item, rejeição com motivo e confirmação.
- O resumo mostra prazo e aviso antecipado, responsáveis, subtarefas atrasadas e próxima ocorrência quando aplicável. A lista de subtarefas destaca pedidos de conclusão, a resposta esperada nas conversas e a última cobrança. O rodapé da série mostra as ocorrências anteriores que o interno pode ler.
- A lateral agrupa descrição, configuração e documentos de apoio. **Quem acessa esta tarefa** aparece para o interno explicitamente atribuído ao projeto inteiro. A lista mostra nome, papel e o vínculo mais amplo por conta ativa, com **Você** na sessão atual e contagem de subtarefas apenas para quem acessa só por elas. O portal aparece em uma linha da empresa quando há conta ativa e a tarefa aparece como etapa. A função `acessos_da_tarefa_para_interno` confere o acesso no banco. [Análise aprovada](../analises/tarefa-interno-quem-acessa.md)

### T9. Aviso de prazo próximo (RF-007)

**Como funciona.**
- **O que dispara:** desde a Fase 6.1, a régua de avisos ([notificacoes.md](notificacoes.md), N3):
  primeiro aviso na antecedência, lembrete na véspera, aviso de atraso a cada N dias e escalada à
  administração. Vale para tarefas e subtarefas.
- **Exclusões:** tarefas concluídas, canceladas ou inativas não geram aviso.
- **Destinatário:** o responsável recebe o aviso. Sem responsável com acesso, o aviso vai
  para a Administradora.
- **Configuração:** a antecedência padrão é de 7 dias e pode ser alterada em
  Configurações → Prazos e avisos, com o resto da régua. O valor definido na tarefa prevalece; sem valor próprio, aplica-se o
  padrão global.

**Detalhes técnicos.**
- **Código:** `dispararReguaDePrazo` (`src/lib/notificacoes.ts`, regras em `src/lib/regua-prazo.ts`), exposto em
  `GET /api/jobs/notificacoes-prazo`. Exige `Authorization: Bearer $CRON_SECRET`.
- **Deduplicação:** um aviso por item, prazo, marco da régua e destinatário; cobre e-mail e in-app.
- **Execução:** endpoint autenticado por `CRON_SECRET`; cron de hora em hora em
  `ops/README.md`; a régua roda uma vez por dia a partir do horário escolhido (07:00, 08:00 ou 09:00). A página `/notificacoes` mostra tentativas e
  contagens do último sucesso.
- **Situação atual:** código pronto; ativação manual do cron na VPS pendente.

### T10. Criação de subtarefas pela equipe

**Como funciona.** Desde 17/12/2026, a administração e o colaborador interno atribuído
ao projeto criam subtarefas conforme as permissões de cada perfil. O externo pode tratar a
necessidade pelas mensagens do item quando a conversa estiver disponível. As subtarefas
criadas antes da mudança preservam sua autoria, seu histórico e seu responsável.

**Detalhes técnicos.**
- **Regra:** `criarSubtarefa`, política `subtarefas_insert` e as guardas das rotas.
- **Campo legado:** os valores de `colaboradorPodeCriarSubtarefas` ficam nos registros existentes.
- **Teste:** `colaborador-cria-subtarefas.integration.test.ts` cobre a criação pela equipe,
  o bloqueio de externos com a opção antiga e o início de uma subtarefa criada antes da mudança.
  [Análise aprovada](../analises/externo-permissao-criar-subtarefas.md)

---

### T11. Semáforo de prazo

**Como funciona.** A lista administrativa, as telas de tarefas atribuídas e os detalhes mostram as cores de prazo do semáforo global: vermelho só para prazo vencido (caixa vermelha sólida com texto branco), âmbar do dia do prazo até o limite configurado (padrão 5 dias) e verde acima dele. O cálculo usa dias corridos, incluindo fins de semana e feriados. Concluído permanece verde, cancelado fica cinza e sem prazo sem cor.

**Detalhes técnicos.** `IndicadorSemaforoProjeto` recebe `LimitesSemaforo` carregados por `buscarLimitesSemaforo`; configuração singleton em `configuracoes_semaforo`, editável pelo ADMIN na página de notificações. Testes: `indicador-dias-restantes.unit.test.ts` e `semaforo-rf009.integration.test.ts`.

### T12. Horários de criação e avisos em Brasília

**Como funciona.** A identificação de criação das tarefas e subtarefas continua mostrando Brasília, agora pelo padrão compartilhado. Avisos de prazo usam o dia de Brasília, inclusive entre 21h e meia-noite.

**Detalhes técnicos.** `/tarefas/[id]` e `/minhas-tarefas/[id]` usam `formatarDataHoraBrasilia`; `dispararPrazoProximo` ancora janela e deduplicação em `dataDeHojeEmSaoPaulo`. Cobertura em `datas.unit.test.ts` e `notificacoes-rf022.integration.test.ts`.

### T13. Exportar a listagem em PDF

**Como funciona.** A Administradora pode exportar para PDF todas as tarefas que correspondem aos filtros ativos. O arquivo preserva o ordenamento da lista, inclui o identificador sequencial do cliente, o semáforo de prazo acompanhado da data exata, os filtros aplicados e o progresso de subtarefas quando a lista também o apresenta. Listas vazias geram um arquivo com a mensagem “Nenhum item encontrado”. Desde 18/11/2026 o PDF também leva o botão de situação do prazo da tela (`?situacao=`), com o mesmo limite do semáforo, e o resumo dos filtros mostra "Situação do prazo".

**Detalhes técnicos.** Link `Exportar PDF` em `/tarefas`; rota `GET /api/exportacao-pdf/tarefas`; renderização com PDFKit em A4 paisagem, cabeçalho repetido, paginação, fontes Raleway/Montserrat/Droid Serif, logo institucional e resposta `private, no-store`. A rota e `listarPrazos` exigem `ADMIN`; os filtros são validados no servidor. Não exporta o ID técnico do cliente nem dados de contato. Análise e prévia aprovada: [exportação PDF de tarefas e subtarefas](../analises/exportacao-pdf-tarefas-subtarefas.md).

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | O código do job e o script de cron estão prontos, mas a linha ainda precisa ser instalada na VPS pelo usuário. | Avisos não serão enviados automaticamente até ativar o cron e confirmar a primeira execução. |
| L4 | A listagem `/tarefas` só mostra tarefas ativas e não tem "Mostrar desativadas" (RF-039). | Uma tarefa desativada só é encontrada pela URL direta, então na prática não dá para reativá-la pela interface. |
| L5 | Subtarefas copiadas na recorrência não levam o responsável. | Não se sabe se é intencional. **Confirmar com a Administradora.** |
| L6 | O campo `serieEncerradaEm` existe, mas nenhuma tela o preenche. | Encerrar uma série é feito removendo a recorrência na edição. |
| L7 | Resolvida em 23/11/2026: o prazo para de contar durante a conferência de um envio com comprovante. | Ver T9 e a [análise](../analises/comprovantes-etapa2-prazo.md). |
| L9 | Resolvida em 24/11/2026: quem lê o pedido mas não lê os arquivos (segundo externo atribuído, novo responsável depois de reatribuição, interno responsável sem atribuição ao projeto) passa a ver a pausa do prazo. | A contagem de arquivos fica no pedido (`quantidadeArquivos`). Ver T9 e a [análise](../analises/pausa-prazo-visibilidade-pedido.md). |
| L8 | Retenção das fotos, backup do volume de arquivos e limpeza de arquivos antigos ainda não definidos. | Ver [pendências antes da produção](../pendencias-antes-producao.md). |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-22 | este commit | Conclusão administrativa pela edição usa a operação do detalhe e materializa a próxima ocorrência na mesma transação da edição e da decisão do pedido. A troca de ritmo mantém a distância das subtarefas em relação ao ciclo anterior. |
| 2026-12-11 | este commit | Minhas tarefas do interno alinhada ao protótipo `02-minhas-tarefas`: contagem nas abas, filtro de tipo em lista de seleção, rótulo TAREFA/SUBTAREFA, "em <tarefa>", progresso e recorrência na linha; "Minhas" esconde concluídas e canceladas por padrão (`todos=1` mostra) e põe o item que aguarda confirmação depois dos abertos; Concluir abre uma janela com comentário opcional (Minhas, Da equipe e Painel); "Da equipe" ganha a coluna Responsável com o papel e o Concluir nos itens dele |
| 2026-12-10 | este commit | Faixa de resumo do detalhe da tarefa mais compacta: proporções do protótipo `05-tarefa`, "Cobrar responsável" como link na linha do rótulo e "Não recorrente" sem destaque. A faixa do projeto ganhou as proporções do `04-projeto`. |
| 2026-12-10 | e5085e5 | Documentos de apoio da tarefa (`documentos.tarefaId`, cliente sem leitura, levados à próxima ocorrência) e "Duplicar tarefa" pela administração (`duplicar_tarefa`), conforme a análise aprovada. |
| 2026-12-10 | este commit | Lista de tarefas como no protótipo `03-listas-projetos-tarefas`: subtarefas concluídas e recorrência em toda linha, sem o seletor de tarefa, projeto com o cliente no seletor, ícone no "Exportar PDF" e conteúdo com 1216 px úteis. |
| 2026-12-10 | este commit | Detalhe da tarefa como no protótipo `05-tarefa`: menu "Mais ações", faixa do pedido de conclusão, ícone e selos das subtarefas, ocorrências anteriores e "Quem acessa esta tarefa". |
| 2026-12-03 | este commit | Fase 7: a subtarefa nasce "A iniciar" e o cancelamento em cascata, a cobrança e as pendências contam as duas situações abertas; a duplicação e a recorrência copiam as subtarefas como "A iniciar" (veja S0 em `subtarefas.md`) |
| 2026-12-02 | este commit | Fase 4b-1: "Cobrar responsável" na tarefa, na subtarefa e na aba "Da equipe", com limite de uma cobrança por item a cada 24 horas, evento `COBRANCA` no histórico e aviso ao cobrado ([análise](../analises/fase4-cobrar-responsavel.md)) |
| 2026-11-24 | este commit | A pausa do prazo passa a valer também para quem lê o pedido mas não lê os arquivos (`quantidadeArquivos` no pedido) |
| 2026-11-23 | este commit | O prazo para de contar durante a conferência de um envio com comprovante (etapa 2) |
| 2026-11-24 | este commit | Foto de exemplo em tarefas e subtarefas, visível ao colaborador do item e copiada na recorrência e na duplicação (etapa 4a) |
| 2026-11-23 | este commit | Minhas tarefas do colaborador interno com subtarefas, filtro de tipo e "Concluir" na linha |
| 2026-11-18 | este commit | Papel do responsável na lista, "Próxima ocorrência" no resumo e situação do prazo no PDF |
| 2026-11-17 | este commit | Comprovante exigido, envio pelo colaborador, conferência e devolução com motivo (etapa 1) |
| 2026-11-16 | este commit | "Aguardando outras pessoas" em Minhas tarefas e no painel do colaborador interno |
| 2026-11-16 | este commit | Minhas tarefas do colaborador interno com busca e filtros de cliente e projeto |
| 2026-11-16 | este commit | Busca de texto, ordenação pelos cabeçalhos e "Mostrar concluídas e canceladas" na lista; o PDF passa a levar a mesma busca, ordem e conclusão da tela ([lib/lista-tarefas.ts](../../src/lib/lista-tarefas.ts)) |
| 2026-11-12 | este commit | Reorganizar o detalhe da tarefa para colaboradores |
| 2026-11-12 | este commit | Reorganizar o detalhe da tarefa em áreas responsivas |
| 2026-11-10 | este commit | Ajustar a apresentação responsiva de Minhas tarefas |
| 2026-11-10 | este commit | Iniciar adaptação visual da listagem de tarefas |
| 2026-11-03 | este commit | Compactar os filtros, mantendo os nomes acessíveis |
| 2026-11-03 | este commit | Exportar a lista filtrada de `/tarefas` em PDF com a identidade visual aprovada, paginação e data exata dos prazos ([análise](../analises/exportacao-pdf-tarefas-subtarefas.md)) |
| 2026-11-02 | este commit | Adicionar rolagem vertical interna e cabeçalho fixo à tabela ([análise](../analises/rolagem-interna-listagens.md)) |
| 2026-10-30 | este commit | Simplificar o aviso de rolagem com texto cinza e seta discreta |
| 2026-10-29 | este commit | Manter o aviso durante a rolagem e remover o degradê sobre a tabela |
| 2026-10-29 | este commit | Indicar a rolagem horizontal disponível na tabela de tarefas |
| 2026-10-29 | este commit | Corrigir quebra dos IDs na tabela e preservar o código completo nos cartões móveis |
| 2026-10-29 | este commit | Adicionar coluna ID hierárquica em `/tarefas`, sequência local por projeto e exibição no detalhe/portal ([análise](../analises/ids-hierarquicos-projeto-tarefa-subtarefa.md)) |
| 2026-10-27 | este commit | Explicar regras, rotas, testes e operações do código em português do Brasil ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-22 | este commit | Solicitação de conclusão por colaboradores e confirmação/rejeição ADMIN; recorrência somente após aprovação ([análise](../analises/aprovacao-conclusao-tarefas-subtarefas.md)) |
| 2026-10-20 | este commit | Coluna de subtarefas concluídas/total nas tarefas filtradas por responsável, excluindo canceladas/desativadas ([análise](../analises/progresso-subtarefas-tarefas-filtradas.md)) |
| 2026-10-19 | este commit | Filtro por responsável, combinado com os filtros existentes, com opção sem responsável e nome da equipe em tarefas ([análise](../analises/filtro-responsavel-tarefas-subtarefas.md)) |
| 2026-10-16 | este commit | Menus de status (tarefa e subtarefa) fecham ao escolher uma opção, ao clicar fora ou ao apertar Esc |
| 2026-10-16 | `348405d` | Responsável ganha coluna própria na tabela de `/tarefas` (antes vinha ao lado do nome); no celular, linha "Responsável:" no cartão |
| 2026-10-15 | `9b5195d` | Linhas da tabela voltam a ter destaque ao passar o mouse, em cinza-papel sobre fundo branco (sem verde e sem cor de estado) |
| 2026-10-15 | `75498a1` | Atraso passa a virar à meia-noite de Brasília, igual ao semáforo, também no "% em dia"; linhas de `/tarefas` sem fundo ao passar o mouse ([análise](../analises/atraso-fuso-e-lista-subtarefas-sem-fundo.md)) |
| 2026-10-15 | `9f3a725` | Semáforo: vermelho só para prazo vencido, âmbar até o limite configurável (padrão 5 dias) e cancelado em cinza ([análise](../analises/semaforo-vermelho-so-atrasado.md)) |
| 2026-10-15 | `035aa9a` | Semáforo passa a contar dias corridos ([análise](../analises/semaforo-dias-corridos.md)) |
| 2026-10-14 | `035aa9a` | Destacar prazos vencidos com caixa vermelha sólida e texto branco |
| 2026-10-02 | `b81feaf` | Percentual de conclusão exclui tarefas/subtarefas canceladas e desativadas; progresso de tarefa aparece também no portal ([análise](../analises/area-exclusiva-cliente-sprint-6.md)) |
| 2026-10-01 | `2154bb3` | Aplicar antecedência por tarefa, preservar exclusão de canceladas e preparar agendador/observabilidade ([análise](../analises/agendador-avisos-prazo.md)) |
| 2026-10-01 | 83f7524 | Avisos de prazo excluem tarefas canceladas ([análise](../analises/notificacao-comentario-com-acesso.md)) |
| 2026-09-29 | `f2ebb80` | Semáforo configurável compartilhado entre projetos, tarefas e subtarefas ([análise](../analises/semaforo-prazos-projetos-tarefas.md)) |
| 2026-09-16 | `26160cf` | Desativar o cliente passa a esconder projetos, tarefas e subtarefas dos colaboradores |
| 2026-09-17 | `6342b73`, `579cdd3`, `fe0ad63`, `47df249`, `4ec8adf`, `5522d07` | Sprint 4A: cadastro, RLS, recorrência, "% em dia", telas da Administradora e dos colaboradores |
| 2026-09-18 | `13bb3ba` | Integrante da equipe pode ser o responsável da tarefa |
| 2026-09-18 | `347065c` | Exclusão lógica (desativação) de tarefas |
| 2026-09-18 | `ab65484` | Colaborador vê a tarefa quando é responsável só por uma subtarefa |
| 2026-09-18 | `a6fe875` | Acesso contextual limitado à tarefa e à subtarefa |
| 2026-09-25 | `3b4a259`, `06bdbfc` | Filtros por cliente e projeto, aplicados automaticamente e dependentes |
| 2026-09-28 | `9066c72`, `5f6a3b4` | Responsável pode criar subtarefas quando a Administradora permitir |
| 2026-09-28 | `e894321` | Recorrência copia as subtarefas para a próxima ocorrência |
| 2026-09-28 | `57942e8` | Conclusão recusa corretamente quando a checagem de permissão envolve `NULL` |
| 2026-09-28 | `9969bff` | Escolha do dia da semana na recorrência semanal |
| 2026-09-29 | `d731f79` | O botão de desativação e as tarefas atrasadas na agenda voltam a aparecer em vermelho terra (correção de cores inexistentes) |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
| 2026-11-13 | este commit | Detalhe da tarefa no padrão do protótipo `05-tarefa`: trilha, resumo, subtarefas expansíveis em cartão, coluna lateral com descrição, configuração e registro; "Excluir tarefa" passa a "Desativar" com confirmação, resolvendo a L3 |
| 2026-12-02 | este commit | Fase 4a-2: "Comentários e histórico" juntos em linha do tempo no projeto e na tarefa, com filtro e "Mostrar mais", eventos de conclusão, pedido de prazo e documento, e a leitura restrita ao interno atribuído ([análise](../analises/fase4-historico-automatico.md)) |
| 2026-12-02 | este commit | Fase 4a-1: histórico automático de projeto, tarefa e subtarefa por gatilho no banco, com o autor da sessão ou "Sistema", e o cartão "Histórico de alterações" também no projeto ([análise](../analises/fase4-historico-automatico.md)) |
| 2026-12-02 | este commit | Fase 3b-3: o interno cancela tarefa e subtarefa com motivo obrigatório, em cascata nas subtarefas em andamento, com aviso à administração e a quem respondia pelos itens (evento `TAREFA_CANCELADA`) |
| 2026-12-02 | este commit | Fase 3b-2: o interno edita tarefa e subtarefa, troca o status entre os sete intermediários e vê o histórico de alterações; nenhuma política de UPDATE aberta, escrita só por funções do banco |
| 2026-12-02 | este commit | Fase 3b-1: o interno cria tarefa e subtarefa (pelo Novo) nos projetos atribuídos e duplica tarefa; histórico imutável do item ([análise](../analises/fase3b-escrita-do-colaborador-interno.md)) |
| 2026-11-13 | este commit | Minhas tarefas em tabela com filtro de situação do prazo e detalhe da tarefa do colaborador no padrão do protótipo `05-tarefa`, mantendo o pedido e a retirada de conclusão |
