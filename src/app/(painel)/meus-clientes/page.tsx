/**
 * Clientes do colaborador interno (protótipo interno/06): só os clientes ligados ao trabalho da pessoa, pela
 * RLS. Busca (ID, nome, CNPJ, CPF ou cidade), segmento e cidade são aplicados aqui, sobre o que a consulta já entregou.
 */
import { listarClientesContextuais } from "@/lib/clientes";
import { correspondeABusca } from "@/lib/busca-lista";
import { numeroCliente } from "@/lib/formatacao";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { NaoInformado } from "@/ui/cartao";
import { CelulaLista, LinhaLista, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";
import { FiltrosMeusClientes } from "./filtros-meus-clientes";
import { cidadeComUf, documentoComTipo } from "./apresentacao";
import { caminhoMeusClientes, lerFiltrosClientes, type ParametrosClientes } from "./filtros-url";

const COLUNAS = [
  { titulo: "ID", largura: "7%" },
  { titulo: "Cliente", largura: "33%" },
  { titulo: "Segmento", largura: "16%" },
  { titulo: "Cidade", largura: "16%" },
  { titulo: "Projetos comigo", largura: "14%" },
  { titulo: "Pendências", largura: "14%" },
];

const unicosOrdenados = (valores: Array<string | null>) =>
  [...new Set(valores.filter((valor): valor is string => !!valor))].sort((a, b) => a.localeCompare(b, "pt-BR"));

export default async function MeusClientesPage({ searchParams }: { searchParams: Promise<ParametrosClientes> }) {
  const ctx = await exigirAcessoARota("/meus-clientes");
  const parametros = await searchParams;
  const todos = (await listarClientesContextuais(ctx)).map((cliente) => ({
    ...cliente,
    cidadeUf: cidadeComUf(cliente),
    valorCidade: cliente.municipio ? `${cliente.municipio}/${cliente.estado ?? ""}` : null,
    documento: documentoComTipo(cliente),
  }));
  const filtros = lerFiltrosClientes(parametros);
  const { busca, segmento, cidade, situacao } = filtros;
  const cidadesPorValor = new Map<string, string>();
  for (const cliente of todos) {
    if (cliente.valorCidade && cliente.cidadeUf) cidadesPorValor.set(cliente.valorCidade, cliente.cidadeUf);
  }
  const cidades = [...cidadesPorValor].map(([valor, rotulo]) => ({ valor, rotulo }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  // Links antigos filtram pelo município, inclusive quando há clientes em mais de uma UF.
  if (cidade && !cidadesPorValor.has(cidade) && todos.some((cliente) => cliente.municipio === cidade)) {
    cidades.unshift({ valor: cidade, rotulo: `${cidade} · Todas as UFs` });
  }
  // As contagens das abas valem para a busca, o segmento e a cidade escolhidos, antes de a aba filtrar.
  const daSelecao = todos.filter((cliente) =>
    (!segmento || cliente.segmento === segmento) &&
    (!cidade || cliente.valorCidade === cidade || cliente.municipio === cidade) &&
    correspondeABusca(busca, [cliente.razaoSocial, numeroCliente(cliente.numeroIdentificacao), cliente.numeroIdentificacao, cliente.cnpj, cliente.cpf, cliente.documento, cliente.cidadeUf]));
  const comPendencias = daSelecao.filter((cliente) => cliente.minhas.pendencias > 0);
  const comAtraso = daSelecao.filter((cliente) => cliente.emAtraso);
  const contagens = { todos: daSelecao.length, pendencias: comPendencias.length, atraso: comAtraso.length };
  const clientes = { todos: daSelecao, pendencias: comPendencias, atraso: comAtraso }[situacao];

  return (
    <div className="w-full max-w-[1280px]">
      <h1 className="text-2xl">Clientes</h1>
      <p className="mt-1 text-sm text-cinza">Clientes dos projetos e tarefas em que você atua.</p>

      <FiltrosMeusClientes
        key={`${segmento}|${cidade}|${situacao}`}
        buscaInicial={busca}
        segmentoInicial={segmento}
        cidadeInicial={cidade}
        situacaoInicial={situacao}
        contagens={contagens}
        segmentos={unicosOrdenados(todos.map((cliente) => cliente.segmento))}
        cidades={cidades}
        total={clientes.length}
      />

      {clientes.length === 0 ? (
        <Vazio
          titulo={todos.length === 0 ? "Nenhum cliente por enquanto." : "Nenhum cliente encontrado."}
          descricao={todos.length === 0 ? "Nenhum cliente está relacionado às suas atribuições ainda." : "Nenhum cliente encontrado para esse filtro."}
        />
      ) : (
        <TabelaLista rotulo="Clientes acessíveis" colunas={COLUNAS} cartoesAte900>
          {clientes.map((cliente) => (
            <LinhaLista key={cliente.id}>
              <CelulaLista larga>
                <span className="font-semibold tabular-nums text-ink lista-compacta:text-xs lista-compacta:text-faint">
                  <span className="min-[901px]:hidden">ID </span>{numeroCliente(cliente.numeroIdentificacao)}
                </span>
              </CelulaLista>
              <CelulaLista larga>
                <TituloLinha href={caminhoMeusClientes(filtros, cliente.id)}>{cliente.razaoSocial}</TituloLinha>
                <TextoSecundario><span className="tabular-nums">{cliente.documento ?? "Documento não informado"}</span></TextoSecundario>
              </CelulaLista>
              <CelulaLista rotulo="Segmento">{cliente.segmento ? <TextoPrincipal>{cliente.segmento}</TextoPrincipal> : <NaoInformado />}</CelulaLista>
              <CelulaLista rotulo="Cidade">{cliente.cidadeUf ? <TextoPrincipal>{cliente.cidadeUf}</TextoPrincipal> : <NaoInformado>Não informada</NaoInformado>}</CelulaLista>
              <CelulaLista rotulo="Projetos comigo"><span className={`tabular-nums ${cliente.projetos.length === 0 ? "text-faint" : "text-ink"}`}>{cliente.projetos.length}</span></CelulaLista>
              <CelulaLista rotulo="Pendências">
                {cliente.minhas.atrasadas > 0
                  ? <span className="inline-block rounded-selo bg-critico-cl px-2 py-0.5 font-semibold text-critico tabular-nums">{cliente.minhas.atrasadas} {cliente.minhas.atrasadas === 1 ? "atrasada" : "atrasadas"}</span>
                  : cliente.minhas.pendencias > 0
                    ? <span className="tabular-nums">{cliente.minhas.pendencias} {cliente.minhas.pendencias === 1 ? "aberta" : "abertas"}</span>
                    : <span className="text-faint">Nenhuma</span>}
              </CelulaLista>
            </LinhaLista>
          ))}
        </TabelaLista>
      )}
    </div>
  );
}
