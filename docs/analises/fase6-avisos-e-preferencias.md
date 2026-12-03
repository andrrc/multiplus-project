# Análise: avisos e preferências (Fase 6)

- **Data:** 03/12/2026.
- **Pedido original:** Fase 6 do [planejamento](planejamento-diferencas-prototipos.md): régua de avisos, escalonamento,
  resumo mensal, "Avisos que você recebe", telefone editável e o aviso de item atrasado para a administração, com o botão
  "Cobrar responsável" dentro dele (adiado da 4b-2). No PDF de previsão enviado à Talita, a fase tem 4 etapas (6.1 a 6.4);
  esta análise mantém as mesmas 4.
- **Respostas da Talita que valem aqui (23/11/2026):** a administração recebe a escalada, **depois de 3 dias de atraso**;
  o escalonamento ao cliente fica **desligado por padrão**; o resumo mensal por e-mail **entra agora**, no 1º dia útil e
  com histórico.
- **Status:** **aprovada em 03/12/2026, com as sete recomendações (1a a 7a).** Implementação por etapa na seção 10.

## 1. O que o protótipo pede

- **Configurações → Prazos e avisos** (`sistema-gestao-multiplus/08-configuracoes.html`):
  - primeiro aviso (padrão 7 dias antes, e cada tarefa pode ter o seu);
  - lembrete na véspera;
  - aviso de atraso que se repete "a cada N dias" (padrão 3) até o item ser concluído;
  - escalar à administradora "após N dias de atraso" (padrão 3), para item da equipe ou de colaborador externo;
  - escalar ao cliente "após N dias" (padrão 10), para item de colaborador externo, registrado no histórico como evidência;
  - envio diário com horário (07:00, 08:00 ou 09:00) e situação da última execução.
- **Configurações → Notificações por perfil:** uma tabela única (aviso × perfil, E-mail e Sistema), com "Não se aplica"
  onde o aviso não existe para o perfil, e **um só botão Salvar**. Linhas novas: "Prazo vencido" (aviso de atraso e
  escalonamento) e "Resumo mensal" (só e-mail, só para o cliente).
- **Avisos:** no aviso de prazo vencido, o botão **"Cobrar responsável"**; o atalho "Preferências".
- **Meu perfil, em todos os perfis:**
  - a pessoa altera **nome e telefone**; e-mail, cargo e perfil só a administração altera; Salvar só habilita quando algo
    muda;
  - quadro **"Avisos que você recebe"**, só leitura, com o que a administração configurou para o perfil (a escolha
    individual fica para fase futura).
- **Externo** (especificação, 3.5): prazo próximo "7 dias antes e na véspera"; prazo vencido "a cada 3 dias".
- **Cliente** (especificação, 3.3 e 5.3): resumo mensal por e-mail no 1º dia útil; em Relatórios, a lista dos resumos
  enviados, para baixar de novo; o escalonamento à diretoria aparece desligado.

## 2. O que existe hoje

- **Job diário** (`/api/jobs/notificacoes-prazo`, chamado por `ops/disparar-notificacoes-prazo.sh` via cron na VPS):
  `executarJobPrazo` → `dispararPrazoProximo`.
  - Cobre **só tarefas**. Subtarefa com prazo nunca recebe aviso de prazo.
  - A chave de envio inclui a data do dia (`prazo:<tarefa>:<dia>`), então o responsável recebe **um aviso por dia**, todos
    os dias, desde 7 dias antes até o prazo. Não há "primeiro aviso" e "véspera"; há aviso diário.
  - Não existe aviso de prazo **vencido** nem escalada.
  - Já pausa o item em conferência (`SEM_CONFERENCIA_EM_ANDAMENTO`) e manda à administração quando não há responsável com
    conta ativa.
- **Configuração:** `ConfiguracaoNotificacao` tem só `diasAntecedenciaPadrao` (7) e o registro das execuções; a tarefa tem
  `diasAntecedencia` próprio.
- **Configurações:** aba "Prazos e avisos" com o semáforo e o último envio; aba "Notificações por perfil" com **um botão
  Salvar por linha** (4 perfis × 11 eventos = 44 formulários). O comentário da página já registra que a régua não foi feita.
- **Preferências:** `PreferenciaNotificacao` por perfil e evento; a RLS só deixa a **administração** ler a tabela.
- **Meu perfil:** nome editável; telefone, e-mail e cargo só leitura; o comentário da página diz que telefone editável e
  "Avisos que você recebe" ficaram de fora.
- **Telefone do interno:** é o número do botão de WhatsApp que o externo vê nas Instruções (`contatos_do_externo`); a Talita
  pediu que cada coordenador cadastre um número de **trabalho**.
- **Cobrança (4b-1):** `COBRANCA`, uma por item a cada 24 horas; o aviso já guarda o alvo (`alvoTipo`, `alvoId`, 4b-2), o
  que permite o botão dentro dele.
- **Cron na VPS:** a página de notificações registra (L1) que a linha de cron precisa ser instalada pelo usuário. Não sei se
  já foi; o protótipo mostra "Último envio: ainda não executado" como o problema mais urgente (pergunta na seção 6).
- **Resumo mensal:** não existe nada (nem evento, nem tabela, nem rotina).

## 3. Proposta, por etapa

### 6.1 Régua de prazo, aviso de atraso e escalada

- **Configurações → Prazos e avisos** ganha o cartão "Avisos de prazo", com os campos do protótipo, num só formulário:
  primeiro aviso (o `diasAntecedenciaPadrao` atual), lembrete na véspera (liga/desliga), aviso de atraso a cada N dias,
  escalar à administração após N dias e o horário do envio.
- **Prazo próximo deixa de ser diário:** um **primeiro aviso** quando o item entra na janela (N dias antes; se o item nasce
  já dentro da janela, no primeiro envio) e um **lembrete na véspera**. Se o primeiro cair na véspera, sai só o lembrete.
- **Subtarefas entram na régua:** toda subtarefa aberta com prazo, com a antecedência da tarefa dela (ou a padrão).
- **Aviso de atraso** (evento novo `PRAZO_VENCIDO`) ao responsável: a partir do 1º dia de atraso (o dia do prazo não é
  atraso, como no semáforo), repetido a cada N dias enquanto o item estiver aberto. Item em conferência não recebe (mesma
  função única de prazo da etapa 2).
- **Escalada à administração:** quando o atraso passa de N dias (padrão 3), um aviso `PRAZO_VENCIDO` à administração, com
  "Cliente · Projeto", responsável, dias de atraso e o botão **"Cobrar responsável"** (a ação da 4b-1, com o mesmo limite de
  24 horas). Não vai quando a própria administração é a responsável.
- **Chaves de envio** por item, prazo e marco (`primeiro`, `vespera`, `atraso:<ciclo>`, `escalada`). Como o prazo entra na
  chave, prorrogar o prazo recomeça a régua; e um dia em que o cron falhe não faz o ciclo de atraso pular.
- **Horário do envio:** veja a decisão 5.

### 6.2 Resumo mensal por e-mail ao cliente

- Evento novo `RESUMO_MENSAL`, só e-mail, só para o perfil Cliente (a administração pode ligar uma cópia em Configurações).
- **Quando:** no 1º dia útil do mês, no mesmo job diário. Dia útil é de segunda a sexta, fora os feriados nacionais que podem
  cair no dia 1: 1º de janeiro, 1º de maio e a Sexta-feira Santa (data móvel, que às vezes cai em 1º de abril). O envio é idempotente por cliente e mês.
- **Conteúdo (decisão 6):** só o que o cliente já pode ver: projetos ativos com situação e progresso ("X de Y tarefas
  concluídas"), entregas concluídas no mês anterior e próximos vencimentos (30 dias). **Nunca** comentário interno, valor,
  comprovante nem nome de responsável.
- **Histórico:** cada envio fica gravado (tabela nova, cliente e mês, com os dados do resumo como foram enviados), com RLS:
  a administração vê todos; o cliente, só os da própria empresa. A lista "para baixar de novo" entra na tela Relatórios da
  Fase 5.

### 6.3 "Avisos que você recebe" e a tabela única de Configurações

- Uma só lista de **quais avisos existem para cada perfil** (hoje espalhada em `listarDestinatarios`), usada pelos dois
  quadros: Configurações mostra "Não se aplica" onde o aviso não vale; Meu perfil mostra só os que valem.
- **Configurações → Notificações por perfil:** a tabela única do protótipo, com um botão Salvar para tudo (no celular, um
  bloco por aviso com os quatro perfis).
- **Meu perfil:** o quadro "Avisos que você recebe" (aviso, E-mail Sim/Não, No sistema Sim/Não), lido do perfil da pessoa.
  A RLS passa a deixar cada perfil **ler** as preferências do próprio perfil (escrever continua só a administração).
- **Avisos:** o atalho "Preferências" leva a Configurações (administração) ou a Meu perfil (os outros).

### 6.4 Telefone editável

- Meu perfil: o telefone vira campo editável, com a mesma validação e formato do cadastro ((DDD) XXXXX-XXXX). A gravação
  usa só o id da sessão e só os campos nome e telefone, como já faz o nome.
- Para o interno e a administração, uma dica sob o campo: "Este número aparece para os colaboradores externos no botão de
  WhatsApp. Use um número de trabalho."

## 4. O que muda, ponto a ponto

| Onde | Hoje | Depois |
|---|---|---|
| Enum `EventoNotificacao` | 11 eventos | + `PRAZO_VENCIDO`, `RESUMO_MENSAL`, numa migration só para o enum (como na Fase 7) |
| `ConfiguracaoNotificacao` | antecedência padrão e execuções | + véspera, atraso a cada N dias, escalada após N dias, horário do envio, último resumo enviado |
| `PreferenciaNotificacao` | linhas dos 11 eventos | linhas dos 2 novos, com o padrão do protótipo (prazo vencido: e-mail e sistema para administração, interno e externo; desligado para o cliente; resumo mensal: e-mail para o cliente, desligado para a administração); política de leitura do próprio perfil |
| Tabela nova `resumos_mensais` | — | cliente, mês, enviado em, dados do resumo; RLS (administração tudo; cliente só a própria empresa, leitura) |
| `src/lib/notificacoes.ts` | `dispararPrazoProximo` diário, só tarefas | régua por marcos, tarefas e subtarefas, atraso, escalada; job também envia o resumo no 1º dia útil |
| Avisos (`lista-avisos.tsx`) | "Abrir", "Ver comprovantes" | + "Cobrar responsável" no aviso de escalada; atalho "Preferências" |
| Configurações | régua inexistente; 44 botões Salvar | cartão "Avisos de prazo"; tabela única com um Salvar |
| Meu perfil | telefone só leitura; sem quadro de avisos | telefone editável; "Avisos que você recebe" |
| `ops/` | cron diário | depende da decisão 5 |

## 5. Fora do escopo

- **Escalonamento ao cliente** (decisão 4 recomenda deixá-lo para a Fase 5).
- **Escolha individual de avisos** por pessoa: o protótipo diz "fase futura".
- **WhatsApp como canal de aviso:** o protótipo do externo diz "fase futura".
- **Aviso de prazo de projeto:** a régua cobre tarefas e subtarefas, como hoje.
- **Registrar cada aviso de prazo no histórico do item:** repetir a cada 3 dias poluiria a linha do tempo; a cobrança
  manual já é registrada (4b-1).
- **A página Relatórios do cliente** e o PDF do resumo: Fase 5.

## 6. Decisões que preciso de você

1. **Prazo próximo:**
   - **a) Recomendado:** primeiro aviso uma vez (N dias antes) e lembrete na véspera, como no protótipo.
   - b) Manter o aviso diário de hoje e só acrescentar a véspera.
2. **Subtarefas na régua:**
   - **a) Recomendado:** sim, toda subtarefa aberta com prazo, com a antecedência da tarefa dela. O externo, que costuma
     responder por subtarefas, hoje não recebe aviso de prazo delas.
   - b) Só tarefas, como hoje.
3. **Atraso e escalada:**
   - **a) Recomendado:** aviso ao responsável no 1º dia de atraso e a cada 3 dias; **uma** escalada à administração quando
     passa de 3 dias, com "Cobrar responsável"; tudo pausado enquanto o item está em conferência.
   - b) Igual, mas a escalada também se repete a cada 3 dias.
   - c) Igual à (a), e a escalada vai também ao interno atribuído ao projeto (a Talita disse "administração"; o interno
     coordena os externos dos projetos dele).
4. **Escalonamento ao cliente:**
   - **a) Recomendado:** fica para a Fase 5, junto com as regras do que o cliente vê dos atrasos; em Configurações a linha
     aparece desligada, com "Disponível com o portal do cliente".
   - b) Fazer agora, desligado por padrão.
5. **Horário do envio:**
   - **a) Recomendado:** a administração escolhe 07:00, 08:00 ou 09:00. O cron passa a chamar a rotina de hora em hora, e a
     rotina só roda uma vez por dia, a partir do horário escolhido (se uma chamada falhar, a da hora seguinte cobre).
     **Exige trocar a linha do cron na VPS** (você), com o passo a passo em `ops/README.md`.
   - b) Horário fixo às 08:00, mostrado na tela sem escolha; a linha do cron não muda.
6. **Resumo mensal:**
   - **a) Recomendado:** sai na Fase 6 com o conteúdo da seção 3 (projetos e progresso, entregas do mês, próximos
     vencimentos), em e-mail, e cada envio fica guardado; a lista para baixar de novo e o PDF entram com Relatórios na Fase 5.
   - b) Deixar o resumo inteiro para a Fase 5, junto com Relatórios (um gerador só para os dois; atrasa o envio em algumas
     semanas).
7. **Telefone:**
   - **a) Recomendado:** todos os perfis editam o próprio, que continua opcional; dica do número de trabalho para interno e
     administração.
   - b) Igual, mas obrigatório para o interno (sem telefone, o externo não tem o WhatsApp do coordenador).

**Pergunta de fato:** a linha de cron do aviso de prazo (`ops/README.md`, "Avisos diários de prazo") já está instalada na
VPS? Se não, nenhum aviso de prazo sai hoje, e nenhuma das regras da 6.1 vai sair também até ela ser instalada.

## 7. Riscos

- **Enxurrada no primeiro envio:** na primeira execução depois do deploy, todo item aberto atrasado recebe o 1º aviso de
  atraso, e os atrasados há mais de 3 dias geram escalada. Mitigação proposta: no primeiro envio, a escalada à administração
  sai **num aviso só** com a contagem ("12 itens atrasados há mais de 3 dias", link para Tarefas filtrada por atraso), e os
  avisos ao responsável saem normalmente. Fica registrado na configuração que a régua já começou.
- **E-mail:** sem o e-mail oficial configurado (pendência de produção), os avisos ficam só no sistema e o resumo mensal não
  chega. A rotina conta as falhas, como hoje.
- **Enum no Postgres:** os dois valores novos precisam de migration própria antes do uso (mesmo padrão da Fase 7).
- **Tempo da rotina:** passa a ler tarefas e subtarefas abertas todo dia. O volume atual é pequeno; a consulta usa os
  índices de prazo e situação.
- **RLS das preferências:** a política nova de leitura é por perfil; o teste confere que ninguém lê ou altera a de outro
  perfil.
- **Cliente:** o resumo não pode levar nada que a RLS do cliente não mostra. O teste monta o resumo e compara com o que o
  cliente vê no portal.

## 8. Entregas

As 4 etapas do PDF, nesta ordem (a primeira é a que mais pesa no dia a dia):

1. **6.1 Régua, atraso e escalada:** migrations (enum; configuração, preferências), rotina nova, cartão em Configurações,
   botão "Cobrar responsável" no aviso, `ops/README.md` se a decisão 5 for (a).
2. **6.3 "Avisos que você recebe" e tabela única:** lista única de avisos por perfil, política de leitura, Configurações e
   Meu perfil.
3. **6.4 Telefone editável.**
4. **6.2 Resumo mensal:** tabela e RLS, rotina do 1º dia útil, e-mail.

Cada etapa atualiza `docs/funcionalidades/notificacoes.md` (e `usuarios.md` na 6.4), o planejamento e as decisões.

## 9. Testes

- **Unitários:** marcos da régua (primeiro, véspera, ciclos de atraso, escalada, prazo prorrogado, item em conferência);
  1º dia útil (meses que começam em sábado, domingo, 1º de janeiro, 1º de maio e Sexta-feira Santa em 1º de abril); lista de avisos por perfil.
- **Integração:**
  - a rotina avisa tarefa e subtarefa no primeiro aviso e na véspera, sem repetir no mesmo marco;
  - atraso no 1º dia e a cada 3 dias; escalada uma vez à administração depois de 3 dias; nada para item em conferência,
    concluído, cancelado, desativado ou de cliente desativado;
  - "Cobrar responsável" a partir do aviso respeita as regras da 4b-1 (perfil negado, limite de 24 horas);
  - preferências: cada perfil lê só as do próprio perfil e nenhum perfil além da administração altera;
  - telefone: a pessoa altera só o próprio; formato inválido recusado; `perfil`, `email` e `ativo` enviados no formulário
    são ignorados;
  - resumo mensal: sai uma vez por cliente e mês, só para clientes do perfil Cliente ativos, sem valor nem comentário; o
    cliente lê só os resumos da própria empresa.
- **Navegador:** a administração ajusta a régua e salva a tabela única no desktop; no celular, a pessoa altera o telefone
  e vê "Avisos que você recebe"; a administração abre o aviso de escalada e cobra o responsável.

## 10. Implementação

### 6.1 Régua, atraso e escalada (03/12/2026)

- **Migrations:** `20261203190000_prazo_vencido_enum` (o valor `PRAZO_VENCIDO`, sozinho na transação) e
  `20261203200000_regua_de_avisos` (cinco colunas em `configuracoes_notificacao`, CHECKs com os limites da tela e a
  preferência de `PRAZO_VENCIDO`: e-mail e sistema ligados para administração, interno e externo, desligados para o cliente).
  Um valor antigo de antecedência acima de 60 é trazido para 60 antes da CHECK.
- **Regras puras** em `src/lib/regua-prazo.ts`: `marcosDoDia` (primeiro, véspera, atraso com ciclo, escalada), `chaveDoMarco`
  (o prazo entra na chave; o ciclo do atraso substitui o dia), `deveExecutarAgora` (hora de Brasília e um sucesso por dia),
  `textoDoAviso`, `validarConfiguracaoDaRegua` e `fraseDosAvisosDePrazo`.
- **Rotina:** `dispararReguaDePrazo` (em `src/lib/notificacoes.ts`) substitui `dispararPrazoProximo`. Lê tarefas e subtarefas
  abertas com prazo até o fim da maior janela (os atrasados não têm limite inferior) e aplica as exclusões da seção 3: item
  em conferência (mesma função da etapa 2), fechado, desativado, de projeto ou cliente desativado e subtarefa de tarefa
  fechada. O primeiro aviso é devolvido em todos os dias da janela e só sai no primeiro, porque a chave já existe nos
  seguintes. A rotina do cron (`executarJobPrazo`) chama a régua e grava as métricas como antes; "Tarefas processadas" virou
  "Itens avisados" (tarefas e subtarefas com pelo menos um aviso novo no dia).
- **Destinatários:** o responsável com conta ativa (o usuário escolhido direto ou a conta da pessoa envolvida); sem ele, a
  administração. **A escalada só sai quando quem responde é uma conta fora da administração**: sem responsável com conta, o
  próprio aviso de atraso já foi à administração, e com a administração responsável não há a quem escalar. O cliente nunca
  recebe `PRAZO_VENCIDO`, nem com a preferência ligada (filtro em `listarDestinatarios`).
- **Primeira execução:** com `reguaIniciadaEm` vazio, as escaladas do dia viram um aviso só à administração ("N itens
  atrasados há mais de N dias", link para `/tarefas?situacao=atrasado`, sem botão de cobrar) e as chaves de cada item ficam
  reservadas, para nenhum deles escalar sozinho depois. Os avisos de atraso ao responsável saem normalmente, um por item.
- **Botão "Cobrar responsável" no aviso:** `anexarContexto` devolve `cobrar` só para a administração, só no aviso de escalada
  (chave `escalada:`) e só com o item ainda aberto e ativo (para a subtarefa, também a tarefa dela). A lista de avisos usa o
  `BotaoCobrar` da 4b-1; quem pode cobrar, o item em conferência e o limite de 24 horas seguem na função `cobrar_responsavel`.
- **Horário (decisão 5a):** a rota do cron confere `deveExecutarAgora` e responde `{"status":"AGUARDANDO"}` fora do horário ou
  depois do sucesso do dia; se a execução falhar, a da hora seguinte tenta de novo. `ops/README.md` passou a pedir a linha
  `0 * * * *` (de hora em hora). **A linha da VPS precisa ser trocada pelo usuário.**
- **Configurações:** cartão "Avisos de prazo" na aba "Prazos e avisos" (`form-regua.tsx`), com primeiro aviso, véspera, atraso
  a cada N dias, escalada após N dias, "Escalonar ao cliente" desligado ("Disponível com o portal do cliente", decisão 4a) e o
  horário. Salva por `atualizarReguaAction` → `atualizarConfiguracaoDaRegua`: só a administração, campos lidos um a um, limites
  conferidos no servidor e pela CHECK; a política RLS da tabela já era só da administração.
- **Instruções do externo:** a frase de "Prazos e avisos" passou a citar a régua com os valores configurados.
- **Fora desta etapa:** a tabela única de avisos e "Avisos que você recebe" (6.3), o telefone (6.4) e o resumo mensal (6.2).
- **Testes:** `tests/unit/regua-prazo.unit.test.ts` (11); `tests/integration/regua-de-avisos.integration.test.ts` (14: tarefa
  e subtarefa, véspera, antecedência, atraso e ciclos, prorrogação, escalada e quando não escala, exclusões, primeira execução,
  cobrar pelo aviso com perfil negado e limite de 24 horas, cliente nunca recebe, configuração só da administração e CHECKs);
  `notificacoes-rf022` e `prazo-em-conferencia` adaptados à régua (inclusive o cron de hora em hora com relógio fixo);
  navegador `tests/browser/regua-de-avisos.spec.ts` (a administração salva a régua no celular e cobra pelo aviso).

### 6.3 Avisos que você recebe e tabela única (03/12/2026)

- A lista em `src/lib/avisos-por-perfil.ts` indica em quais perfis cada aviso se aplica. Configurações, Meu perfil e o envio, incluindo menções, consultam essa lista.
- Configurações → Notificações por perfil salva os pares aplicáveis de uma vez, em uma transação. A lista de pares vem do servidor. O formulário informa quais canais foram marcados. As caixas de avisos levam a Configurações para ADMIN e ao quadro de Meu perfil para os colaboradores.
- A migration `20261203220000_preferencias_do_proprio_perfil` permite que cada pessoa leia as preferências do próprio perfil. A administração continua com acesso à matriz inteira e é o único perfil que pode gravar.
- O quadro do cliente exibe o canal de e-mail porque o portal ainda não tem caixa de avisos. A configuração administrativa do canal no sistema continua disponível (limitação L2 do módulo).
- Os testes cobrem a tabela, a leitura sob RLS, a aplicação dos canais e das permissões, o envio de menções e o percurso de Configurações até Meu perfil, incluindo 375 px.

### 6.4 Telefone editável (03/12/2026)

- Os quatro perfis editam nome e telefone em Meu perfil. O telefone é opcional e usa o mesmo campo e validação do cadastro. Colar um número com `+55` exibe o formato nacional. Limpar e salvar remove o número.
- A administração e o colaborador interno veem a orientação de número de trabalho. Nas Instruções, o externo tem acesso ao telefone dos coordenadores dos próprios itens conforme o vínculo existente.
- O formulário envia só os campos alterados. A action usa a sessão para identificar a conta. A migration `20261203230000_atualizar_meus_dados` cria a função que grava nome e telefone apenas na conta ativa da sessão, preservando a escrita administrativa na tabela.
- Os testes cobrem os quatro perfis, a recusa de campos e contextos indevidos, o telefone inválido, o número legado ao editar só o nome e a jornada de edição e remoção a 375 px.

### 6.2 Resumo mensal por e-mail (03/12/2026)

- A rotina usa o mesmo cron da régua e o horário escolhido em Configurações. Roda no primeiro dia útil de Brasília e tenta novamente na hora seguinte desse mesmo dia se houver falhas. O dia útil considera fins de semana, feriados nacionais fixos e a Sexta-Feira Santa. [Calendário federal](https://legis.sigepe.gov.br/sigepe-bgp-ws-legis/legis-service/download/?id=0026440285-ALPDF%2F2025#page=1)
- O painel de projetos do cliente fornece o escopo dos dados. O e-mail resume a situação e o progresso dos projetos, as entregas com data de conclusão identificada no mês anterior e os vencimentos de projetos e tarefas abertos em 30 dias a partir do envio. A data real vem da transição registrada ou da aprovação disponível para tarefas legadas.
- `RESUMO_MENSAL` usa apenas e-mail. A preferência do cliente nasce ligada e a cópia para a administração nasce desligada. A cópia é enviada depois que uma conta da empresa recebe o resumo.
- `resumos_mensais` guarda o conteúdo por empresa e mês. Contas ativas elegíveis recebem individualmente. A chave por conta, o conteúdo fixado antes do primeiro envio e o registro interno em `envios_resumos_mensais` permitem retomar falhas sem repetir as entregas confirmadas. [Chaves de idempotência do Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)
- A administração lê todos os resumos. O cliente lê os enviados à sua empresa ativa. O histórico na tela Relatórios e o PDF ficam para a Fase 5.
- Migrations `20261203231500_resumo_mensal_enum` e `20261203233000_resumos_mensais`. Testes cobrem calendário, permissões, paridade de dados com o portal, falhas do provedor, concorrência, histórico e configuração do e-mail no navegador.
