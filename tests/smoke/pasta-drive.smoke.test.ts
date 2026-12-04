import { afterAll, expect, it } from "vitest";
import { buscarPastaDrive, buscarPastaDriveDoCliente, definirPastaDrive } from "@/lib/pasta-drive";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("a administração cadastra a pasta do Drive e o cliente a encontra no portal", async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa smoke pasta", segmento: "Teste", origemContato: "Teste" } });
  const [admin, cliente] = await Promise.all([
    ownerDb.usuario.create({ data: { nome: "Admin", email: "pasta.admin@teste.local", perfil: "ADMIN" } }),
    ownerDb.usuario.create({ data: { nome: "Cliente", email: "pasta.cliente@teste.local", perfil: "CLIENTE", clienteId: empresa.id } }),
  ]);
  const ctxAdmin = { usuarioId: admin.id, perfil: admin.perfil };
  await definirPastaDrive(ctxAdmin, empresa.id, "https://drive.google.com/drive/folders/1SmokePastaEmpresa01?usp=sharing");
  const url = "https://drive.google.com/drive/folders/1SmokePastaEmpresa01";
  expect(await buscarPastaDrive(ctxAdmin, empresa.id)).toMatchObject({ url, atualizadoPor: "Admin" });
  expect(await buscarPastaDriveDoCliente({ usuarioId: cliente.id, perfil: cliente.perfil })).toBe(url);
});
