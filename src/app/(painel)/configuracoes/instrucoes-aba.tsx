import { buscarConfiguracaoInstrucoes } from "@/lib/instrucoes";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { Cartao } from "@/ui/cartao";
import { Etiqueta } from "@/ui/campo";
import { FormularioCadastroModelo, FormularioConfiguracaoInstrucoes, FormularioDesativarModelo } from "./instrucoes-formularios";

export async function AbaInstrucoes({ ctx }: { ctx: ContextoUsuario }) {
  const { configuracao, modelos } = await buscarConfiguracaoInstrucoes(ctx);
  const ativos = modelos.filter((modelo) => modelo.ativo).length;
  return (
    <div className="space-y-6">
      <Cartao titulo="Vídeo, contato geral e privacidade">
        <FormularioConfiguracaoInstrucoes configuracao={configuracao} />
      </Cartao>
      <Cartao titulo="Modelos para baixar">
        <FormularioCadastroModelo ativos={ativos} />
        {modelos.length ? (
          <ul className="mt-5 divide-y divide-linha border-t border-linha">
            {modelos.map(({ id, titulo, nomeOriginal, ativo }) => (
              <li key={id} className="flex flex-wrap items-center gap-2 py-3 last:pb-0">
                <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                  <p className="text-sm font-medium">{titulo}</p>
                  <p className="text-xs text-cinza">{nomeOriginal}</p>
                </div>
                {ativo ? (
                  <>
                    <a href={`/api/instrucoes/modelos/${id}?download=1`} className="inline-flex min-h-11 items-center px-2 text-sm text-azul-esc underline md:min-h-8"
                      aria-label={`Baixar ${titulo}`}>Baixar</a>
                    <FormularioDesativarModelo id={id} titulo={titulo} />
                  </>
                ) : <Etiqueta tom="apagado">Desativado</Etiqueta>}
              </li>
            ))}
          </ul>
        ) : null}
      </Cartao>
    </div>
  );
}
