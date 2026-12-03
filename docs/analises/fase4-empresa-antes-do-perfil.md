# Análise: empresa antes do perfil no cadastro de usuário (Fase 4)

- **Data:** 2026-12-03
- **Pedido original:** item "Usuários: lista única de clientes e externos e filtro por empresa" do [planejamento](planejamento-diferencas-prototipos.md) (Fase 4, classe B/D: "falta só escolher a empresa antes do perfil no cadastro"; "usuários com empresa exige modelo definido antes"). Referência visual: `telas-novas/sistema-gestao-multiplus/07-usuarios.html` e a seção 4.8 de `00-especificacao.md`.
- **Status:** **aprovada em 2026-12-03 com as seis recomendações (1a, 2a, 3a, 4a, 5a e 6a) e implementada no mesmo dia.** O que a implementação acrescentou está na seção 10.
- **Classe:** D. Muda dado (de quem é cada externo), permissão (o que pode ser atribuído a ele) e o caminho de criação de acesso.

## 1. O que o protótipo pede

1. **Empresa primeiro**, obrigatória junto com nome e e-mail. As opções são "Múltiplus Ambiental (equipe)" e os clientes.
2. **A empresa limita os perfis.** Múltiplus: Administração e Colaborador interno. Empresa cliente: Colaborador externo e Cliente.
3. **Atribuições conforme o perfil.** Interno recebe projetos (de qualquer cliente). **Externo recebe só tarefas da própria empresa** ("Só aparecem tarefas de Indústria Alfa Ltda"). Cliente e Administração não recebem atribuição.
4. **Rodapé com o resumo** ("Carlos Souza verá 1 tarefa de Indústria Alfa Ltda"). O rodapé já existe; muda só o texto.
5. **Um caminho só para dar acesso ao externo.** O "Dar acesso" da pessoa envolvida, na ficha do cliente, abre este mesmo formulário com a empresa preenchida, "para não gerar cadastros duplicados".

## 2. O que existe hoje

- **Não existe "empresa" no usuário.** A coluna Empresa da lista é derivada em `listarUsuarios` (`src/lib/usuarios.ts`): Múltiplus para Administração e interno; `cliente` para o perfil Cliente (`usuarios.clienteId`); para o externo, o cliente da **pessoa envolvida** de origem (`usuarios.pessoaEnvolvidaId`, ADR-007). **Externo criado pela tela Usuários não tem pessoa envolvida e aparece sem empresa.**
- **Dois caminhos criam externo**, com resultados diferentes:
  - tela Usuários (`criarUsuarioInterno`): externo sem pessoa envolvida, sem empresa, com atribuições a tarefas de **qualquer** cliente;
  - ficha do cliente (`criarAcessoPessoaEnvolvida`): externo ligado à pessoa envolvida, sem atribuições (elas vêm depois, ou da RN-006 quando a pessoa é responsável).
- **O perfil Cliente não é criado pela tela Usuários.** Ele nasce na ficha (`criarAcessoCliente`), um por cliente, com o e-mail do ponto de contato (PJ) ou do próprio cliente (PF). Os perfis válidos do formulário são só `ADMIN`, `ADMIN_INTERNO` e `ADMIN_EXTERNO`.
- **Nenhuma regra impede atribuir ao externo uma tarefa de outra empresa.** `adicionarAtribuicao` confere só a granularidade (RN-005); `validarResponsavel` aceita qualquer externo ativo como responsável da equipe; e `responsavel_valido_no_projeto` (caminho do interno) aceita o externo que já tenha atribuição no projeto.
- **A visibilidade do externo já depende da pessoa envolvida.** As consultas de Minhas tarefas, a RN-006 e a cobrança tratam "é meu" como `responsavelUsuarioId = eu` **ou** `responsavelId = minha pessoa envolvida`. Ou seja: o vínculo com a pessoa envolvida já é o que liga o externo ao cliente.
- **O SRS deixou a pergunta aberta** (RF-046, nota): "o Colaborador Externo pode ser terceiro de fora da Múltiplus". O protótipo responde que o externo é "pessoa da empresa cliente".

## 3. O ponto que muda o modelo

Para o externo, "empresa" precisa ser um dado gravado, não deduzido das atribuições: é ela que decide quais tarefas ele pode receber. Há três formas de guardar isso:

| | Como | A favor | Contra |
|---|---|---|---|
| **A** | A empresa do externo é o **cliente da pessoa envolvida** dele. Todo externo passa a ter pessoa envolvida (ADR-007); a tela Usuários cria a pessoa junto, quando ela ainda não existe. | Sem coluna nova. Reaproveita o vínculo que as telas, a RN-006 e a cobrança já usam. Acaba com o cadastro duplicado (a pessoa aparece na ficha do cliente). | Criar externo pela tela Usuários passa a gravar em duas tabelas. |
| B | Coluna nova `usuarios.empresaClienteId` só para o externo. | Simples de gravar. | Terceira forma de dizer "de qual cliente é esta pessoa" (`clienteId`, `pessoaEnvolvida.clienteId` e esta), com chance de as três discordarem. Não resolve o cadastro duplicado. |
| C | Reaproveitar `usuarios.clienteId` também para o externo. | Nenhuma coluna nova. | `clienteId` hoje significa "acesso ao portal desta empresa" e entra na RLS do perfil Cliente. Dar a ele um segundo sentido é risco de vazamento a cada política nova. |

A recomendação é a **A** (decisão 1).

## 4. Proposta (com a opção A)

### 4.1 Cadastro novo (`/usuarios/novo`)

1. Passo 1 ganha **Empresa** (obrigatória): "Múltiplus Ambiental (equipe)" e os clientes **ativos**, em ordem alfabética.
2. Passo 2 mostra só os perfis permitidos: equipe → Administração e Colaborador interno; cliente → Colaborador externo (e Cliente, conforme a decisão 4). Trocar a empresa reposiciona o perfil, como no protótipo.
3. Passo 3, para o externo, lista só as tarefas ativas dos projetos daquele cliente.
4. Ao salvar um externo, o servidor cria na mesma transação a **pessoa envolvida** (tipo Pessoa, com nome, e-mail, telefone e CPF do formulário, `temAcesso = true`) e o usuário ligado a ela. Se já houver pessoa envolvida ativa daquele cliente com o mesmo e-mail e sem acesso, ela é reaproveitada em vez de duplicada.
5. A empresa vem do formulário como id de cliente e é **conferida no servidor** (cliente existe e está ativo). Nunca se confia no perfil ou na empresa vindos do cliente sem validar a combinação.

### 4.2 Regra "externo só recebe tarefas da própria empresa"

Conferida no servidor **e** no banco, porque é permissão:

- **Banco:** um gatilho em `atribuicoes` recusa atribuição `TAREFA` a um externo quando a tarefa não é de projeto do cliente da pessoa envolvida dele. O mesmo vale para o responsável da equipe (`responsavelUsuarioId` em tarefa, `atribuidoAUsuarioId` em subtarefa) quando é um externo, e `responsavel_valido_no_projeto` ganha a mesma condição. Regra que compara linhas de tabelas diferentes não cabe numa política de RLS; por isso gatilho, como a RN-004.
- **Servidor:** `adicionarAtribuicao`, `validarResponsavel` e `validarResponsavelSubtarefa` devolvem mensagem clara ("Este colaborador externo é de outra empresa.") antes de chegar ao gatilho.
- **Telas:** os seletores de responsável e de atribuição passam a oferecer ao externo só o que a regra aceita. Esconder não substitui as duas camadas acima.

### 4.3 "Dar acesso" da ficha do cliente

O botão da pessoa envolvida passa a abrir `/usuarios/novo` com a empresa e a pessoa já escolhidas (nome, e-mail e telefone preenchidos e empresa travada). O resultado é o mesmo do caminho atual (usuário ligado àquela pessoa), mas agora com o perfil e as tarefas escolhidos na mesma tela. A caixa "Dar acesso" no cadastro de pessoa envolvida continua funcionando como hoje (cria o acesso sem atribuições).

### 4.4 Edição (`/usuarios/[id]/editar`)

Mostra a empresa. A troca é tratada na decisão 5.

### 4.5 Lista

Sem mudança de tela. A coluna Empresa deixa de ficar vazia para os externos novos; os antigos sem empresa aparecem como "Sem empresa", com destaque, até serem acertados (decisão 3).

## 5. Fora do escopo

- **Vários acessos de perfil Cliente por empresa** (a diretoria e outro contato, por exemplo). Hoje é um por cliente, criado na ficha. Fica para a decisão 4.
- **Empresa que não é cliente** (laboratório ou prestador que atende vários clientes). Com a regra do protótipo, essa pessoa não cabe como externo. Fica como pergunta à Talita (seção 7).
- Fluxo de reenvio de convite, desativação e Meu perfil: não mudam.

## 6. Decisões que preciso de você

1. **Onde fica a empresa do externo?**
   - **a) No cliente da pessoa envolvida (recomendado).** Todo externo novo tem pessoa envolvida; a tela Usuários cria a pessoa junto.
   - b) Coluna nova `empresaClienteId` no usuário.
   - c) Reaproveitar `usuarios.clienteId`.
2. **Onde aplicar "só tarefas da própria empresa"?**
   - **a) Gatilho no banco + checagem no servidor + filtro na tela (recomendado).** Cobre a atribuição manual, a automática (RN-006) e o caminho do interno.
   - b) Só no servidor e na tela. Mais simples, mas uma escrita que escape das funções passaria sem a regra.
3. **Externos que já existem sem pessoa envolvida** (criados pela tela Usuários):
   - **a) Ficam como estão e aparecem como "Sem empresa" (recomendado).** A administração escolhe a empresa na edição; enquanto não escolher, as atribuições atuais continuam valendo, mas nenhuma atribuição nova é aceita. O sistema não está em produção, então são poucos ou nenhum.
   - b) A migration cria a pessoa envolvida automaticamente quando todas as atribuições do externo são de um só cliente, e os demais ficam como na opção a.
   - c) Bloquear o acesso até a empresa ser definida.
4. **Perfil Cliente no formulário de usuários:**
   - **a) Nesta entrega, a opção "Cliente" aparece para empresa cliente, mas leva à ficha do cliente para criar o acesso, como hoje (recomendado).** Nada muda na regra do portal.
   - b) Permitir criar pela tela Usuários vários acessos de perfil Cliente na mesma empresa. Muda o portal e a RF-031; precisa de análise própria e de confirmar com a Talita.
5. **Trocar a empresa ou o perfil de um usuário existente:**
   - **a) Permitir, removendo as atribuições que deixarem de valer e avisando quantas saíram (recomendado).** É o mesmo comportamento que já existe na troca de perfil (RF-040, nota). De externo para equipe, o vínculo com a pessoa envolvida é desfeito e a pessoa fica sem acesso (`temAcesso = false`), sem ser apagada; de equipe para externo, segue o caminho do cadastro novo.
   - b) Empresa fixa depois de criado; para mudar, desativar e criar outro usuário. Esbarra no e-mail único.
6. **"Dar acesso" na ficha do cliente:**
   - **a) Abre o formulário de usuário com a empresa e a pessoa preenchidas (recomendado)**, como pede o protótipo. A caixa do cadastro da pessoa envolvida continua.
   - b) Deixar a ficha como está e mudar só a tela Usuários.

## 7. Pergunta para a Talita

- **Existe colaborador externo que não é funcionário do cliente** (um laboratório ou prestador que trabalha para vários clientes)? Pelo protótipo, o externo é "pessoa da empresa cliente" e só recebe tarefas dessa empresa. Se existir, essa pessoa precisaria de uma conta por cliente (o que o e-mail único impede) ou de um cadastro de empresas próprio, que é outra análise. A recomendação é seguir o protótipo agora e tratar o prestador depois, se ele aparecer.

## 8. Entregas

1. **Migration:** gatilho da regra de empresa em `atribuicoes`, `tarefas` e `subtarefas`; `responsavel_valido_no_projeto` redefinida a partir do corpo da migration mais recente; e, se a decisão 3 for b, o vínculo automático. Sem tabela nova.
2. **Servidor:** `criarUsuarioInterno` recebe a empresa e cria a pessoa envolvida do externo na mesma transação; `atualizarUsuario` trata a troca (decisão 5); `adicionarAtribuicao`, `validarResponsavel` e `validarResponsavelSubtarefa` conferem a empresa; `listarOpcoesDeAtribuicao` filtra por cliente.
3. **Telas:** formulário de novo e de edição com a empresa no passo 1 e os perfis e tarefas filtrados; "Dar acesso" da ficha apontando para o formulário; "Sem empresa" na lista.
4. **Documentação:** `docs/funcionalidades/usuarios.md` (U2, U3 e a limitação L1), `clientes.md` (Dar acesso), o planejamento e as decisões.

## 9. Testes

- **Unitários:** perfis permitidos por empresa; montagem do texto do resumo; validação da combinação empresa + perfil.
- **Integração (perfil permitido e negado):** administração cria externo com empresa e a pessoa envolvida nasce ligada; atribuir tarefa de outro cliente é recusado pelo servidor **e** pela escrita direta no banco (gatilho); responsável de outra empresa é recusado nos dois caminhos (administração e interno); reaproveitamento da pessoa envolvida existente sem duplicar; troca de empresa remove as atribuições que deixaram de valer; interno, externo e cliente continuam sem poder criar usuário.
- **Smoke:** fluxo completo de convite do externo criado com empresa.
- **Navegador:** cadastro em 375 px e no desktop (empresa → perfis → tarefas → resumo) e o "Dar acesso" da ficha abrindo o formulário preenchido.

## 10. Implementação (2026-12-03)

- **Migration `20261203140000_empresa_do_colaborador_externo`.** A função `externo_de_outra_empresa(usuario, projeto)` é verdadeira só para um externo **com** pessoa envolvida de outro cliente. Três gatilhos a usam: em `atribuicoes` (granularidade TAREFA), em `tarefas.responsavelUsuarioId` e em `subtarefas.atribuidoAUsuarioId`. Cada um ignora a gravação que não muda a pessoa nem o item, e o de `atribuicoes` ignora o `INSERT` de uma linha que já existe (o `ON CONFLICT DO NOTHING` das funções de atribuição automática dispara o gatilho antes do conflito). `responsavel_valido_no_projeto` foi redefinida a partir da migration `20261202120000_interno_cria_itens`, com a mesma condição no ramo do externo.
- **Externo sem empresa (decisão 3a).** O banco **não** recusa o externo sem pessoa envolvida: ele é anterior à regra, e recusá-lo quebraria atribuições existentes e a recorrência. A recusa fica no servidor, só para item **novo**: atribuição nova, responsável novo ou troca de responsável. Manter o mesmo responsável numa edição continua valendo. Consequência conhecida: pelo caminho SQL do interno, um externo sem empresa que já trabalha no projeto ainda pode ser escolhido como responsável; a lista dele mostra "Sem empresa" até a administração escolher a empresa.
- **Pessoa envolvida.** O cadastro do externo cria a pessoa envolvida na mesma transação ou reaproveita uma sem acesso do mesmo cliente com o mesmo e-mail (a mais antiga), sem duplicar. Na troca de empresa, a pessoa antiga fica sem acesso (`temAcesso = false`) e continua no cliente, como histórico.
- **Troca de empresa (decisão 5a).** Remove as atribuições de tarefa de outro cliente. É recusada enquanto o usuário for responsável por tarefa ou subtarefa de outro cliente: a administração troca o responsável primeiro.
- **Dar acesso (decisão 6a).** O botão "Criar acesso" da ficha é um link para `/usuarios/novo?pessoa=<id>`, com nome, e-mail e empresa preenchidos e a empresa travada. A ação antiga `criarAcessoPessoaEnvolvidaAction` saiu; `criarAcessoPessoaEnvolvida` continua servindo à caixa "é um colaborador?" do cadastro do cliente.
- **Testes.** `empresa-usuario.unit.test.ts` (10), `empresa-do-externo.integration.test.ts` (criação, reaproveitamento, Dar acesso, recusas do servidor e dos gatilhos, troca de empresa, interno negado) e `empresa-do-usuario.spec.ts` (375 px e desktop). Três testes antigos criavam externos sem empresa como responsáveis de itens novos e passaram a ligá-los ao cliente do projeto.
