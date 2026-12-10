# Deploy de ambientes

- **Última revisão:** 2026-11-10.
- **Módulos relacionados:** Desenvolvimento local e autenticação.

## Visão geral

O CI valida o projeto antes de publicar a versão aprovada no ambiente correspondente.
O deploy verifica os serviços e a saúde da aplicação antes de concluir.

## Quem pode fazer o quê

| Ação | Responsável |
|---|---|
| Executar deploy automático | CI configurado para o ambiente |
| Fazer alterações manuais na VPS | Somente mediante pedido explícito |

## Funcionalidades

### D1. Deploy com proxy compartilhado

**Como funciona.** Quando configurado para usar proxy externo, o deploy verifica que a
rede compartilhada existe antes de iniciar os serviços. O proxy alcança a aplicação
pelo alias de rede configurado; se a rede faltar, o deploy para antes de substituir a
aplicação.

**Detalhes técnicos.** `ops/deploy.sh` valida `caddy_proxy`, a rede externa declarada
em `docker-compose.proxy.yml`, cujo alias da aplicação é `multiplus-app`. O modo
standalone não usa essa rede. A verificação do CI acompanha o deploy e `/api/health`.
O teste `tests/unit/deploy-proxy.unit.test.ts` verifica a correspondência da rede e a ordem da validação. A alteração foi aprovada na [análise](../analises/rede-proxy-deploy-staging.md).

### D2. Cenários de teste no staging

**Como funciona.** Um commit no `staging` com `[cenarios-staging]` na mensagem cria, depois do deploy verde, uma
rodada de dados fictícios para testar o sistema; com `[cenarios-staging:desativar]`, desativa tudo o que os cenários
criaram (nada é apagado, RF-039). Para atualizar as datas, desative e popule de novo: cada população é uma rodada nova.
Se a rodada mais recente ainda está ativa, "popular" não cria nada e só lista os usuários.

**O que entra.** Clientes com o prefixo "[Cenário]": pessoa jurídica completa (responsável legal, ponto de contato,
pessoas envolvidas, unidade filial, pastas do Drive, documento, laudo técnico), pessoa física, cadastro mínimo e
cliente desativado. Nove projetos (os quatro status, atrasado, vencendo em breve, sem prazo, desativado, com e sem
valor e parcelas). Tarefas nos nove status, atrasadas, vencendo hoje, amanhã e em 3 dias, sem prazo, sem responsável,
com pessoa envolvida, interno, externo com e sem empresa, documentos de apoio, duplicada, desativada e cancelada;
as cinco periodicidades com ocorrências anteriores e uma série encerrada. Subtarefas em todos os status e com cada
tipo de atribuído. Pedidos de conclusão (pendente, aprovado, rejeitado), pedidos de prazo e impedimento (pendente,
aprovado, recusado), conversas do externo, comentários com menção e visíveis ao cliente, cobranças, histórico e avisos
lidos e não lidos. Usuários: administração, dois internos (com e sem projeto), três externos (com empresa, sem
empresa, desativado) e os dois clientes, com e-mail `cenario-r<rodada>-<papel>@exemplo.invalid`.

**Como entrar como um deles.** O log do CI é público, então o script não imprime links de senha. A administração
gera o link pelas telas de convite: Usuários → "Gerar link de acesso" (equipe) ou ficha do cliente → "Reenviar
convite" (cliente).

**Detalhes técnicos.** `scripts/cenarios-staging.ts` (uma transação por rodada, como a administração dos cenários,
para os gatilhos de decisão e o histórico), chamado por `ops/cenarios-staging.sh` na imagem do seed, com
`CENARIOS_CONFIRMAR=staging`. Localmente: `CENARIOS_CONFIRMAR=staging npx tsx scripts/cenarios-staging.ts popular`
(com `CENARIOS_IMPRIMIR_LINKS=1` para ver os links). Não há botão "Run workflow": o `workflow_dispatch` exige o
workflow na `main`, que é produção. Nenhum e-mail sai para `.invalid` (`enviarEmail`).

## Limitações e pendências conhecidas

- A execução depende da existência do proxy e da rede externa configurados no host.
- Cenários: comprovantes com arquivo e imagens em comentários ficam de fora (exigiriam enviar arquivos ao MinIO). A
  escalada de atraso da régua avisa a administração real do staging sobre os itens atrasados dos cenários.

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-10 | este commit | D2: cenários de teste no staging, disparados pela mensagem do commit. |
| 2026-11-10 | este commit | Alinhar a validação da rede externa ao Compose |
