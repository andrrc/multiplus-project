/** Fase 5.3b-1 — o Painel do cliente monta a situação geral, o "Precisa de vocês" e os consultores. */
import { afterAll, expect, it } from "vitest";
import { carregarPainelPortal } from "@/lib/portal-cliente";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("o cliente vê a pendência da empresa, a obrigação atrasada e o consultor do projeto", async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa smoke painel", segmento: "Teste", origemContato: "Teste" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Licença de operação", status: "EM_ANDAMENTO" } });
  const ontem = new Date(Date.now() - 2 * 86_400_000);
  await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Laudos de efluentes", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: ontem } });
  const consultor = await ownerDb.usuario.create({ data: { nome: "Consultora Smoke", email: "consultora.painel@teste.local", perfil: "ADMIN_INTERNO" } });
  await ownerDb.atribuicao.create({ data: { usuarioId: consultor.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  const cliente = await ownerDb.usuario.create({ data: { nome: "Cliente", email: "painel.cliente@teste.local", perfil: "CLIENTE", clienteId: empresa.id } });

  const { blocos } = await carregarPainelPortal({ usuarioId: cliente.id, perfil: "CLIENTE" });
  expect(blocos?.situacao).toMatchObject({ total: 1, atrasadas: 1, atrasadasComEmpresa: 1 });
  expect(blocos?.pendencias).toEqual([expect.objectContaining({ nome: "Laudos de efluentes", responsavel: "Diretoria" })]);
  expect(blocos?.consultores.map((c) => c.nome)).toEqual(["Consultora Smoke"]);
  expect(blocos?.responsaveis.get(projeto.id)).toEqual(["Consultora Smoke"]);
});
