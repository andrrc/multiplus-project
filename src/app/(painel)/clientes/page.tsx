/**
 * Página da rota `src/app/(painel)/clientes/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import Link from "next/link";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarClientes, listarCidadesComCliente, listarSegmentosComCliente } from "@/lib/clientes";
import { clienteIncompleto } from "@/lib/clientes-cadastro";
import { ROTULO_STATUS_PORTAL } from "@/lib/status-portal-cliente";
import { documentoCliente, numeroCliente } from "@/lib/formatacao";
import { botaoPrimario } from "@/ui/botoes";
import { NaoInformado } from "@/ui/cartao";
import { CelulaLista, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";
import { FiltrosClientes } from "./filtros-clientes";

// Larguras do protótipo 06-clientes. O cliente desativado aparece esmaecido, com "Desativado" ao lado do documento.
const COLUNAS = [
  { titulo: "ID", largura: "6%" },
  { titulo: "Cliente", largura: "29%" },
  { titulo: "Segmento", largura: "14%" },
  { titulo: "Cidade", largura: "14%" },
  { titulo: "Projetos ativos", largura: "12%" },
  { titulo: "Pendências", largura: "11%" },
  { titulo: "Portal do cliente", largura: "14%" },
];
const STATUS_DO_PORTAL = { ATIVO: "ATIVO", PENDENTE: "PENDENTE", BLOQUEADO: "BLOQUEADO", SEM_ACESSO: "SEM_ACESSO" } as const;
const ICONE_NOVO = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>;

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; cidade?: string; desativados?: string; laudo?: string; segmento?: string; situacao?: string }>;
}) {
  const { busca, cidade, desativados, laudo, segmento, situacao: situacaoParametro } = await searchParams;
  const ctx = await exigirAcessoARota("/clientes");

  // RF-039 — só o Administrador reativa, então só ele tem o toggle; para os demais a RLS
  // já não devolve cliente desativado, e o parâmetro na URL não muda nada.
  const filtroLaudo = ctx.perfil === "ADMIN" && (laudo === "com" || laudo === "sem") ? laudo : undefined;
  const mostrarDesativados = desativados === "1" && ctx.perfil === "ADMIN";

  const [clientesDaConsulta, cidades, segmentos] = await Promise.all([
    listarClientes(ctx, busca, cidade, mostrarDesativados, filtroLaudo, segmento),
    listarCidadesComCliente(ctx),
    listarSegmentosComCliente(ctx),
  ]);
  // A situação é aplicada aqui; as contagens dos botões usam a lista antes dela.
  const situacao = situacaoParametro === "com" || situacaoParametro === "sem" || situacaoParametro === "pendencias" || situacaoParametro === "incompleto" ? situacaoParametro : "";
  const contagens = {
    todos: clientesDaConsulta.length,
    com: clientesDaConsulta.filter((c) => c.projetosAtivos > 0).length,
    pendencias: clientesDaConsulta.filter((c) => c.atrasos > 0).length,
    sem: clientesDaConsulta.filter((c) => c.projetosAtivos === 0).length,
    incompleto: clientesDaConsulta.filter(clienteIncompleto).length,
  };
  const clientes = situacao === "com" ? clientesDaConsulta.filter((c) => c.projetosAtivos > 0)
    : situacao === "sem" ? clientesDaConsulta.filter((c) => c.projetosAtivos === 0)
    : situacao === "pendencias" ? clientesDaConsulta.filter((c) => c.atrasos > 0)
    : situacao === "incompleto" ? clientesDaConsulta.filter(clienteIncompleto)
    : clientesDaConsulta;
  const comFiltro = Boolean(busca || cidade || segmento || filtroLaudo || situacao);

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl">Clientes</h1>
        {ctx.perfil === "ADMIN" && <Link href="/clientes/novo" className={botaoPrimario}>{ICONE_NOVO}Novo cliente</Link>}
      </div>

      <FiltrosClientes
        key={`${cidade ?? ""}|${segmento ?? ""}|${situacao}|${mostrarDesativados ? "1" : ""}|${filtroLaudo ?? ""}`}
        laudoInicial={filtroLaudo}
        buscaInicial={busca}
        cidadeInicial={cidade}
        segmentoInicial={segmento}
        situacaoInicial={situacao}
        mostrarDesativadosInicial={mostrarDesativados}
        cidades={cidades}
        segmentos={segmentos}
        contagens={contagens}
        podeMostrarDesativados={ctx.perfil === "ADMIN"}
        total={clientes.length}
      />

      {clientes.length === 0 ? (
        <Vazio
          titulo={comFiltro ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}
          descricao={comFiltro ? "Ajuste a busca ou os filtros." : "Cadastre o primeiro para começar a acompanhar prazos e projetos ambientais."}
        />
      ) : (
        <TabelaLista rotulo="Tabela de clientes" colunas={COLUNAS}>
          {clientes.map((cliente) => {
            const documento = documentoCliente(cliente);
            const tipoDocumento = cliente.tipo === "PESSOA_JURIDICA" ? "CNPJ" : "CPF";
            return (
              <LinhaLista key={cliente.id} esmaecida={!cliente.ativo}>
                <CelulaLista larga>
                  {/* No celular o número vem como "ID 01", numa linha só. */}
                  <span className="font-semibold tabular-nums text-ink max-md:text-xs max-md:text-faint"><span className="md:hidden">ID </span>{numeroCliente(cliente.numeroIdentificacao)}</span>
                </CelulaLista>
                <CelulaLista larga>
                  <TituloLinha href={`/clientes/${cliente.id}`}>{cliente.razaoSocial}</TituloLinha>
                  <TextoSecundario>
                    <span className="tabular-nums">{documento === "—" ? "Documento não informado" : `${tipoDocumento} ${documento}`}</span>
                    {!cliente.ativo && " · Desativado"}
                  </TextoSecundario>
                </CelulaLista>
                <CelulaLista rotulo="Segmento">
                  {cliente.segmento ? <TextoPrincipal>{cliente.segmento}</TextoPrincipal> : <NaoInformado />}
                </CelulaLista>
                <CelulaLista rotulo="Cidade">
                  {cliente.municipio
                    ? <TextoPrincipal>{cliente.estado ? `${cliente.municipio}/${cliente.estado}` : cliente.municipio}</TextoPrincipal>
                    : <NaoInformado>Não informada</NaoInformado>}
                </CelulaLista>
                <CelulaLista rotulo="Projetos ativos">
                  {cliente.projetosAtivos > 0 ? <span className="tabular-nums text-ink">{cliente.projetosAtivos}</span> : <span className="text-faint">Nenhum</span>}
                </CelulaLista>
                <CelulaLista rotulo="Pendências">
                  {cliente.atrasos > 0
                    ? <span className="inline-block whitespace-nowrap rounded-[5px] bg-critico-cl px-[9px] py-[3px] text-xs font-semibold tabular-nums text-critico">{cliente.atrasos} {cliente.atrasos === 1 ? "atrasada" : "atrasadas"}</span>
                    : <span className="text-faint">Nenhuma</span>}
                </CelulaLista>
                <CelulaLista rotulo="Portal">
                  <StatusPonto status={STATUS_DO_PORTAL[cliente.portal]}>{ROTULO_STATUS_PORTAL[cliente.portal]}</StatusPonto>
                </CelulaLista>
              </LinhaLista>
            );
          })}
        </TabelaLista>
      )}
    </div>
  );
}
