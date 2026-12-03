import { afterAll, expect, it } from "vitest";
import { carregarPainelPortal } from "@/lib/portal-cliente";
import { criarProjeto } from "@/lib/projetos-tarefas";
import { cadastrarUnidadeCliente } from "@/lib/unidades-cliente";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("cadastra uma filial, abre o projeto nela e encontra o projeto no filtro do portal", async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({
    data: { razaoSocial: "Empresa smoke unidade", cnpj: "13MULTI5001177", segmento: "Teste", origemContato: "Teste" },
  });
  const [admin, cliente] = await Promise.all([
    ownerDb.usuario.create({ data: { nome: "Admin", email: "unidade.admin@teste.local", perfil: "ADMIN" } }),
    ownerDb.usuario.create({ data: { nome: "Cliente", email: "unidade.cliente@teste.local", perfil: "CLIENTE", clienteId: empresa.id } }),
  ]);
  const ctx = { usuarioId: admin.id, perfil: admin.perfil };
  const filial = await cadastrarUnidadeCliente(ctx, empresa.id, { nome: "Estabelecimento Centro", cnpj: "13.mul.ti5/0012-58" });
  const projeto = await criarProjeto(ctx, { clienteId: empresa.id, unidadeId: filial.id, nome: "Vistoria Centro" });
  const painel = await carregarPainelPortal({ usuarioId: cliente.id, perfil: cliente.perfil }, filial.id);
  expect(painel.projetos).toMatchObject([{ id: projeto.id, nome: "Vistoria Centro", unidade: { nome: filial.nome } }]);
});
