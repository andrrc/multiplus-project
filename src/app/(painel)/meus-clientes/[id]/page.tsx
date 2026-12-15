import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarClienteContextual } from "@/lib/clientes";
import { buscarPastaDrive } from "@/lib/pasta-drive";
import { numeroCliente } from "@/lib/formatacao";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { BlocoLateral, Cartao, CartaoLateral, ListaChaveValor, NaoInformado, Trilha } from "@/ui/cartao";
import { StatusPonto } from "@/ui/lista";
import { cidadeComUf, documentoComTipo } from "../apresentacao";
import { caminhoMeusClientes, lerFiltrosClientes, type ParametrosClientes } from "../filtros-url";

const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
const data = (valor: Date | null) => valor ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(valor) : null;
const ouNaoInformado = (valor: React.ReactNode) => (valor ? valor : <NaoInformado />);

export default async function MeuClienteDetalhePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosClientes>;
}) {
  const ctx = await exigirAcessoARota("/meus-clientes");
  const { id } = await params;
  const [cliente, pastaDrive, parametros] = await Promise.all([buscarClienteContextual(ctx, id), buscarPastaDrive(ctx, id), searchParams]);
  if (!cliente) notFound();

  const documento = documentoComTipo(cliente);
  const cidade = cidadeComUf(cliente);
  return <div className="w-full max-w-[1280px]">
    <Trilha itens={[{ rotulo: "Clientes", href: caminhoMeusClientes(lerFiltrosClientes(parametros)) }, { rotulo: `${numeroCliente(cliente.numeroIdentificacao)} · ${cliente.razaoSocial}` }]} />

    <div className="mb-5">
      <h1 className="break-words text-[26px]">{cliente.razaoSocial}</h1>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
        <span className="font-medium tabular-nums text-ink">ID {numeroCliente(cliente.numeroIdentificacao)}</span>
        {documento && <span className="tabular-nums">{documento}</span>}
        <span>{cliente.segmento}{cliente.tipo === "PESSOA_JURIDICA" && cliente.porte ? ` · ${cliente.porte}` : ""}</span>
        {cidade && <span>{cidade}</span>}
      </div>
    </div>

    <div className="grid gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_340px] min-[1101px]:items-start">
      <Cartao titulo={<>Projetos acessíveis <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{cliente.projetos.length}</span></>} semMargem>
        {cliente.projetos.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhum projeto disponível para você.</p> : (
          <ul>
            {cliente.projetos.map((projeto) => (
              <li key={projeto.id} className="relative grid gap-2 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5">
                <div className="min-w-0">
                  <Link href={`/meus-projetos/${projeto.id}`} className="block break-words font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{projeto.nome}</Link>
                  <p className="mt-px text-[12.5px] tabular-nums text-cinza">Previsão: {data(projeto.dataPrevistaConclusao) ?? "sem previsão"}</p>
                </div>
                <StatusPonto status={projeto.status}>{status[projeto.status] ?? projeto.status}</StatusPonto>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <CartaoLateral>
        <BlocoLateral titulo={cliente.tipo === "PESSOA_JURIDICA" ? "Dados da empresa" : "Dados pessoais"}>
          <ListaChaveValor
            itens={[
              { rotulo: "Atividade principal", valor: ouNaoInformado(cliente.atividadePrincipal) },
              ...(cliente.tipo === "PESSOA_JURIDICA" ? [{ rotulo: "Porte", valor: ouNaoInformado(cliente.porte) }] : []),
              { rotulo: "Município", valor: ouNaoInformado(cidade) },
              { rotulo: "Origem do contato", valor: ouNaoInformado(cliente.origemContato) },
            ]}
          />
        </BlocoLateral>
        <BlocoLateral titulo="Documentos">
          {/* Fase 5.2: a pasta da empresa vem antes dos links avulsos, como no protótipo do interno. */}
          {pastaDrive && (
            <a href={pastaDrive.url} target="_blank" rel="noopener noreferrer" title={pastaDrive.url} className="mb-2 block min-w-0 truncate text-[13.5px] font-medium text-azul-esc hover:underline">
              Pasta do cliente <span className="text-faint">Drive ↗</span>
            </a>
          )}
          {cliente.documentos.length === 0 ? (!pastaDrive && <p className="text-[13px] text-cinza">Nenhum link do Drive vinculado a este cliente.</p>) : (
            <ul className="flex flex-col gap-2">
              {cliente.documentos.map((doc) => (
                <li key={doc.id} className="min-w-0 text-[13.5px]">
                  <a href={doc.link} target="_blank" rel="noreferrer" className="break-words text-azul-esc hover:underline">{doc.nome} <span className="text-faint">↗</span></a>
                </li>
              ))}
            </ul>
          )}
        </BlocoLateral>
      </CartaoLateral>
    </div>
  </div>;
}
