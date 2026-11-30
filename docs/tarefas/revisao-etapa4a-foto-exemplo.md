# REVISÃO da tarefa etapa4a-foto-exemplo — Foto de exemplo do comprovante (etapa 4a)

> O revisor **não edita** a branch revisada. Este relatório vai para a pessoa responsável; a correção fica com o autor (Codex).

| Campo | Valor |
|---|---|
| **Tarefa** | `etapa4a-foto-exemplo` (arquivo `docs/tarefas/etapa4a-foto-exemplo.md`) |
| **Branch revisada** | `codex/etapa4a-foto-exemplo`, no commit `d805350` (cinco commits sobre `origin/staging` em `8e7a072`) |
| **Revisor** | claude |
| **Data** | 2026-11-30 |
| **Veredito** | **aprovar com ressalvas**: o código está certo no que li; falta cobrir dois pontos exigidos pela tarefa (achado 1) e conferir banco e navegador, que eu **não** consegui rodar (seção 1) |

## 1. O que foi conferido

- [x] **Escopo.** Só tocou arquivos permitidos: schema e uma migration, `projetos-tarefas.ts`, `duplicar-projeto.ts`, `storage.ts` (só acréscimo), `foto-exemplo*.ts`, `campos-comprovante.tsx`, as quatro telas e formulários citados, a rota nova, os testes novos e a documentação dos módulos. Nenhuma regra de prazo, `navegacao.ts`, `csp.ts`, `package*.json` ou configuração de testes. Não editou planejamento nem decisões. Timestamp `20261124160000` é posterior ao da última migration de `origin/staging`.
- [x] **Migration.** Comparei a função `concluir_tarefa` da migration com a versão vigente (`20261124150000`): **só quatro linhas mudam**, as que acrescentam `comprovanteExemploChave` aos `INSERT` de tarefa e de subtarefa. A assinatura (três argumentos), a conta do prazo das subtarefas (`COALESCE(p_prazo_serie, atual."prazo")`), o `REVOKE` e o `GRANT` ficam iguais.
- [x] **Segurança da rota** `api/comprovantes/exemplo/[tipo]/[id]`: recusa o CLIENTE explicitamente (a RLS de `tarefas` o deixaria ler), `tipo` fora de `tarefa`/`subtarefa` dá 404, consulta o item com RLS e `ativo`, 404 indistinto em qualquer falha, e responde com `no-store`, `nosniff` e CSP restritiva. O tipo vem dos bytes (`detectarTipoImagem`), nunca do banco nem do nome.
- [x] **Gravação.** Só a administração anexa ou remove, conferido na Server Action (`Ação restrita ao Administrador`) e a chave não é gravável pela role restrita. Chave gerada no servidor (`exemplos/<uuid>.<ext>`); tipo pelos bytes, 10 MB; nada é apagado do bucket.
- [x] **Decisão sobre desmarcar o comprovante:** desmarcar mantém a chave e ignora envio e remoção; a remoção só vale com a exigência ligada. É a recomendação da tarefa; está testada na regra pura.
- [x] **Telas.** Passam só a URL da foto (nunca a chave) aos componentes; a prévia local usa `blob:`, que o CSP atual permite (`img-src 'self' data: blob:`); nenhum hex fixo.
- [x] **Verificações que eu rodei:** a suíte unitária no checkout principal (398 testes, depois da correção da seção 4). Revisão estática de tudo acima.
- [ ] **Não rodei:** a migration aplicada do zero em banco descartável, a integração e o navegador. O Docker estava desligado quando fui conferir (`failed to connect to the docker API`), então confio no relato do Codex (402 unitários, 379 de integração e smoke, 11 jornadas) e deixo a conferência em banco para quando o Docker voltar. Isso importa porque a migration não foi aplicada por mim em um banco limpo.

## 2. Achados

| # | Severidade | Arquivo:linha | O que está errado | Cenário em que falha | Sugestão |
|---|---|---|---|---|---|
| 1 | **média** (teste faltando) | `tests/integration/foto-exemplo.integration.test.ts` e `tests/browser/foto-exemplo.spec.ts` | A seção 7 da tarefa exige dois testes que não existem: **(a)** "o objeto antigo continua no bucket depois da troca" e **(b)** a recusa da Server Action a perfis que não são administração. O teste de integração cobre a leitura (RLS e rota), a gravação direta pela role restrita, a duplicação e a recorrência; o unitário cobre só funções puras (tipo, limite, chave, regra de desmarcar). Nada exercita a troca ou a remoção de ponta a ponta, nem a Server Action. | Alguém passa a apagar o objeto antigo na troca, ou tira o `if (... ctx.perfil !== "ADMIN") throw`, e nenhum teste falha. | Um teste de integração que chama a Server Action (ou `armazenarFotoExemplo` + o salvamento) duas vezes, confere que os **dois** objetos existem no bucket e que interno, externo e cliente são recusados; e na jornada, um passo de "Remover foto". |
| 2 | baixa | `src/app/(painel)/projetos/actions.ts` (`fotoDeExemploDoFormulario`) | O arquivo vai para o bucket **antes** de os outros campos do formulário serem validados e salvos. Se a validação ou o `INSERT` falhar depois, sobra um objeto sem referência. | Formulário com foto válida e nome da tarefa vazio: o objeto fica órfão no bucket. | Aceitável (a análise manda nunca apagar, e o objeto é pequeno), mas vale registrar como limite conhecido em `docs/funcionalidades/tarefas.md`. Se preferirem, validar o resto antes de enviar a foto. |
| 3 | baixa | `src/lib/foto-exemplo-formatos.ts:5-10` | `detectarTipoImagemExemplo` repete a conferência por bytes que `detectarTipoImagem` (`storage.ts`) já faz; o cliente precisa de uma versão sem `minio`, mas hoje há duas cópias das mesmas regras. | Alguém muda o formato aceito em uma e esquece a outra: o navegador aceita e o servidor recusa (ou o contrário). | Fazer `detectarTipoImagem` reutilizar a função pura, ou um teste que compare as duas com os mesmos bytes. Não bloqueia. |

**Severidade:** crítica = vaza dado, fura permissão ou quebra regra de negócio; alta = falha provável em uso normal; média = falha em caso de borda ou teste faltando; baixa = estilo, clareza ou melhoria.

## 3. O que está bom

- A migration é cirúrgica: o diff contra a versão vigente é de quatro linhas, como a tarefa pedia, sem mexer na conta do prazo.
- O CLIENTE é recusado na rota com um comentário que explica o porquê (a policy de `tarefas` o deixaria ler), exatamente o ponto de atenção que deixei na tarefa.
- A decisão de desmarcar o comprovante foi tomada, testada na regra pura e registrada no resumo.
- A prévia local do formulário confere tamanho e tipo pelos bytes antes de mostrar, e o servidor repete a conferência.
- O relato de verificação é honesto (cita a recusa conhecida do servidor do Next e a repetição das jornadas).

## 4. Falhas preexistentes encontradas

- **Dois testes unitários meus estouravam o limite de 5 segundos sob carga.** Ao rodar a suíte unitária no worktree do Codex e no checkout principal, um ou dois dos testes de grade da recorrência (`acerta a próxima de qualquer prazo entre duas datas da série…` e `para todas as âncoras e periodicidades, é a data da série do ciclo…`) falhavam por tempo (5,1 a 7,5 s), porque faziam um `expect` com mensagem para cada dia, algumas centenas de milhares de vezes. Já falhava em `origin/staging`; no relato do Codex passou porque a máquina estava livre. Reproduz com `npm run test:unit` em máquina ocupada. **Corrigido no checkout principal** (as divergências viram uma lista e há uma só asserção: 130 ms e 325 ms, sem aumentar timeout), ainda sem commit; a branch do Codex herda a correção quando for integrada.

## 5. Perguntas para a pessoa responsável

1. **Pedir os testes do achado 1 ao Codex antes de integrar, ou integrar e cobrir depois?** Recomendação: pedir antes. São dois testes pequenos, e a tarefa os lista como obrigatórios.
2. **Conferência em banco.** Quando o Docker estiver ligado, repito a conferência do zero (migration em banco descartável e o arquivo de integração da 4a) e atualizo este relatório antes de integrar.
