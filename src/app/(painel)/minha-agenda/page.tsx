/**
 * Agenda do colaborador interno (protótipo `colaborador-interno/07-agenda`): os prazos das tarefas dos projetos a que ele tem acesso,
 * com os filtros de cliente, responsável e tipo ("Só os meus" incluído) e o Exportar PDF. A consulta (`carregarAgendaColaborador`) usa
 * a RLS do perfil, então só entram tarefas do escopo dele; os filtros só escolhem dentro disso, e esta página não amplia nada.
 */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { contarAtrasadosAnteriores, filtrarAgendaColaborador, interpretarTipoAgenda } from "@/lib/agenda-itens";
import { carregarAgendaColaborador } from "@/lib/projetos-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { intervaloDoMes, VisaoAgenda, type ParametrosAgenda } from "../agenda/visao-agenda";
import { FiltrosMinhaAgenda } from "./filtros-minha-agenda";

export default async function MinhaAgendaPage({ searchParams }: { searchParams: Promise<ParametrosAgenda> }) {
  const ctx = await exigirAcessoARota("/minha-agenda");
  const parametros = await searchParams;
  const periodo = intervaloDoMes(parametros.mes);
  const [agenda, limites] = await Promise.all([
    carregarAgendaColaborador(ctx, periodo.inicio, periodo.fim),
    buscarLimitesSemaforo(ctx),
  ]);

  const clienteId = typeof parametros.cliente === "string" ? parametros.cliente : "";
  const responsavel = typeof parametros.responsavel === "string" ? parametros.responsavel : "";
  const tipo = interpretarTipoAgenda(parametros.tipo);
  const filtros = { clienteId, responsavel, tipo };
  const itens = filtrarAgendaColaborador(agenda.itens, filtros);
  // A faixa de atrasados de meses anteriores segue os mesmos filtros da tela.
  const totalAtrasadosAnteriores = contarAtrasadosAnteriores(filtrarAgendaColaborador(agenda.anteriores, filtros).map((item) => ({ ...item, ativo: true })), periodo.inicio);

  // "Ver atrasados" leva às tarefas atrasadas: as dele em "Minhas" quando o filtro é "Só os meus", senão a aba "Da equipe",
  // que tem as tarefas de todos os responsáveis dos projetos dele, com o cliente e o responsável escolhidos.
  const atrasados = new URLSearchParams(tipo === "meus" ? {} : { aba: "equipe" });
  atrasados.set("situacao", "atrasado");
  atrasados.set("tipo", "tarefas");
  if (clienteId) atrasados.set("cliente", clienteId);
  if (tipo !== "meus" && responsavel) atrasados.set("responsavel", responsavel);
  const visao = parametros.visao === "lista" ? "lista" : "mes";

  return (
    <VisaoAgenda
      rotaBase="/minha-agenda"
      hrefTarefa={(tarefaId) => `/minhas-tarefas/${tarefaId}`}
      itens={itens}
      diasAmareloAte={limites.diasAmareloAte}
      parametros={{ mes: parametros.mes, visao: parametros.visao, dia: parametros.dia, cliente: clienteId || undefined, responsavel: responsavel || undefined, tipo: tipo === "todos" ? undefined : tipo }}
      periodo={periodo}
      atrasadosAnteriores={{ total: totalAtrasadosAnteriores, href: `/minhas-tarefas?${atrasados}` }}
      filtrosUi={
        <FiltrosMinhaAgenda
          key={`${clienteId}|${responsavel}|${tipo}|${parametros.mes ?? ""}|${visao}`}
          mes={parametros.mes}
          visao={visao}
          inicial={{ cliente: clienteId, responsavel, tipo }}
          clientes={agenda.clientes}
          responsaveis={agenda.responsaveis}
        />
      }
    />
  );
}
