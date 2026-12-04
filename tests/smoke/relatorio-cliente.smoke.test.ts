import { afterAll, expect, it } from "vitest";
import { montarRelatorioCliente } from "@/lib/relatorio-cliente";
import { gerarRelatorioClientePdf } from "@/lib/relatorio-cliente-pdf";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("o cliente monta o relatório e baixa o PDF com o projeto da empresa", async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa smoke relatório", segmento: "Teste", origemContato: "Teste" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Licença de operação", status: "EM_ANDAMENTO" } });
  await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Protocolo", status: "SOB_ANALISE_ORGAO_AMBIENTAL" } });
  const cliente = await ownerDb.usuario.create({ data: { nome: "Cliente", email: "relatorio.cliente@teste.local", perfil: "CLIENTE", clienteId: empresa.id } });

  const montagem = await montarRelatorioCliente({ usuarioId: cliente.id, perfil: "CLIENTE" }, { periodo: "mes-atual", secoes: ["projetos", "entregas", "vencimentos"] });
  expect(montagem.situacao).toBe("ok");
  if (montagem.situacao !== "ok") return;
  expect(montagem.relatorio.projetos).toEqual([expect.objectContaining({ nome: "Licença de operação", etapa: "Protocolo", comQuem: "ORGAO" })]);
  const { pdf, textos } = await gerarRelatorioClientePdf(montagem.relatorio);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(textos).toContain("Licença de operação");
});
