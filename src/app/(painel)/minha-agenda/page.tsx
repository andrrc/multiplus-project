/**
 * Agenda do colaborador interno (protótipo `colaborador-interno/07-agenda`), com os prazos que o perfil consulta pela RLS,
 * filtros de cliente, responsável e tipo, faixa de atrasados e exportação do mês.
 */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { distinguirEventosHomonimos, filtrarAgendaColaborador, interpretarTipoAgenda, listarAtrasadosAnteriores } from "@/lib/agenda-itens";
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
  const itens = distinguirEventosHomonimos(filtrarAgendaColaborador(agenda.itens, filtros));
  const atrasados = distinguirEventosHomonimos(listarAtrasadosAnteriores(filtrarAgendaColaborador(agenda.anteriores, filtros), periodo.inicio, periodo.hoje));
  const visao = parametros.visao === "lista" ? "lista" : "mes";

  return (
    <VisaoAgenda
      rotaBase="/minha-agenda"
      hrefTarefa={(tarefaId) => `/minhas-tarefas/${tarefaId}`}
      hrefEvento={(item) => item.tipo === "projeto" ? `/meus-projetos/${item.id}`
        : item.tipo === "subtarefa" ? `/minhas-tarefas/${item.tarefaId}?subtarefa=${item.id}#subtarefa-${item.id}`
          : `/minhas-tarefas/${item.id}`}
      itens={itens}
      diasAmareloAte={limites.diasAmareloAte}
      parametros={{ mes: parametros.mes, visao: parametros.visao, dia: parametros.dia, cliente: clienteId || undefined, responsavel: responsavel || undefined, tipo: tipo === "todos" ? undefined : tipo }}
      periodo={periodo}
      atrasadosAnteriores={{ itens: atrasados }}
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
