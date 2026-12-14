import { afterAll, expect, it } from "vitest";
import { criarComentario } from "@/lib/comentarios";
import { adicionarDocumentoOperacional } from "@/lib/projetos-tarefas";
import { buscarProjetoPortal } from "@/lib/portal-cliente";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("o comentário marcado pelo interno chega ao portal com a trilha do projeto", async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa smoke etapas", segmento: "Teste", origemContato: "Teste" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Renovação da licença" } });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Protocolo", status: "SOB_ANALISE_ORGAO_AMBIENTAL" } });
  const [interno, cliente] = await Promise.all([
    ownerDb.usuario.create({ data: { nome: "Interno", email: "etapas.interno@teste.local", perfil: "ADMIN_INTERNO" } }),
    ownerDb.usuario.create({ data: { nome: "Cliente", email: "etapas.cliente@teste.local", perfil: "CLIENTE", clienteId: empresa.id } }),
  ]);
  await ownerDb.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });

  await criarComentario({ usuarioId: interno.id, perfil: interno.perfil }, { tarefaId: tarefa.id }, "Pedido protocolado.", null, null, [], true);

  const noPortal = await buscarProjetoPortal({ usuarioId: cliente.id, perfil: cliente.perfil }, projeto.id);
  expect(noPortal?.trilha.atual).toMatchObject({ nome: "Protocolo", selo: "ORGAO" });
  expect(noPortal?.atualizacoes).toEqual([expect.objectContaining({ tipo: "COMENTARIO", titulo: "Interno", texto: "Pedido protocolado." })]);

  const link = "https://drive.google.com/file/d/licenca";
  await adicionarDocumentoOperacional({ usuarioId: interno.id, perfil: interno.perfil }, projeto.id, "Licença", link);
  await ownerDb.documento.create({ data: { clienteId: empresa.id, projetoId: projeto.id, nome: "Arquivo comercial", link, classificacao: "COMERCIAL" } });
  const atualizado = await buscarProjetoPortal({ usuarioId: cliente.id, perfil: cliente.perfil }, projeto.id);
  expect(atualizado?.documentos).toEqual([expect.objectContaining({ nome: "Licença", link })]);
  expect(atualizado?.atualizacoes.filter(a => a.tipo === "DOCUMENTO")).toHaveLength(1);
  expect(JSON.stringify(atualizado)).not.toContain("Arquivo comercial");
});
