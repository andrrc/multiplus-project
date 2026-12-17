import type { ReactNode } from "react";
import Link from "next/link";
import { IconFileDescription, IconMinus, IconPlus } from "@tabler/icons-react";
import { EXTENSAO_POR_TIPO, type TipoComprovante } from "@/lib/comprovantes-arquivos";
import { buscarInstrucoesDoExterno } from "@/lib/instrucoes";
import { linkWhatsApp, urlDeIncorporacao, urlHttps } from "@/lib/instrucoes-regras";
import { lerConfiguracaoDaRegua } from "@/lib/notificacoes";
import { fraseDosAvisosDePrazo } from "@/lib/regua-prazo";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { botaoSecundarioPequeno } from "@/ui/botoes";
import { Avatar } from "@/ui/cartao";

const SECOES = [
  { id: "video", rotulo: "Vídeo" },
  { id: "como", rotulo: "Como funciona" },
  { id: "foto", rotulo: "Boas fotos" },
  { id: "prazos", rotulo: "Prazos e avisos" },
  { id: "modelos", rotulo: "Modelos" },
  { id: "privacidade", rotulo: "Privacidade" },
  { id: "faq", rotulo: "Perguntas frequentes" },
  { id: "contatos", rotulo: "Contatos" },
];

const PASSOS = [
  ["Confira seus avisos", "Uma nova atribuição ou um prazo próximo pode gerar um aviso nos canais habilitados para o seu perfil."],
  ["Abra a tarefa", "Pelo botão do e-mail ou em Minhas tarefas."],
  ["Veja o que enviar", "Confira a lista do que precisa aparecer e consulte a foto de exemplo quando ela estiver disponível."],
  ["Tire as fotos ou anexe os arquivos", 'Use "Tirar foto" ou "Galeria ou arquivo" e toque em "Enviar comprovante". A data e a hora do envio ficam registradas.'],
  ["A Múltiplus confere", 'Se estiver tudo certo, a tarefa é concluída. Se faltar algo, ela volta em "Devolvidas para correção", com o motivo.'],
];

const DICAS_FOTO = [
  "Fotografe com o local bem iluminado. Evite o flash em superfícies brilhantes.",
  "Enquadre o item inteiro. Se a tarefa pedir, faça também uma foto de perto.",
  "Deixe a plaqueta ou a identificação do equipamento legível.",
  "Faça uma foto para cada item pedido.",
  "Segure o celular firme. Foto tremida ou desfocada volta para correção.",
  "Não edite a foto e não use filtros.",
];

const PERGUNTAS = [
  ["Esqueci minha senha", 'Na tela de entrada, toque em "Esqueci minha senha". Você recebe um e-mail para criar uma nova.'],
  ["Enviei a foto errada", "Abra a tarefa e escreva em \"Mensagens com a Múltiplus\" o que aconteceu. A Múltiplus devolve o item para correção e você envia de novo. Se a tarefa já estiver concluída, use os contatos abaixo."],
  ["Esta tarefa não é minha", "Abra a tarefa e escreva em \"Mensagens com a Múltiplus\". A Múltiplus transfere para a pessoa certa. Se a tarefa já estiver concluída, use os contatos abaixo."],
  ["Posso enviar pelo computador?", 'Sim. O sistema funciona no celular e no computador. No computador, use "Galeria ou arquivo".'],
  ["O arquivo não carrega", "Confira a conexão com a internet e tente de novo. Se continuar, fale com o coordenador."],
  ["Não recebo os e-mails de aviso", "Procure na caixa de spam e adicione o endereço da Múltiplus aos seus contatos. Os avisos também aparecem em Avisos, aqui no sistema."],
];

const LISTA = "list-disc space-y-2.5 pl-5 marker:text-faint";
const LINHA_CONTATO = "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-linha py-3 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]";

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="min-w-0 scroll-mt-24 rounded-cartao border border-linha bg-branco p-4 sm:p-5">
      <h2 id={`${id}-titulo`} className="mb-3 text-base font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}

function BotaoWhatsApp({ telefone, nome }: { telefone: string | null; nome: string }) {
  const href = linkWhatsApp(telefone);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${nome}`}
      className={`${botaoSecundarioPequeno} col-start-2 justify-self-start border-verde-borda text-verde-esc hover:bg-verde-cl sm:col-start-auto`}>
      WhatsApp
    </a>
  );
}

export default async function InstrucoesPage() {
  const ctx = await exigirAcessoARota("/instrucoes");
  const [{ configuracao, modelos, contatos }, { regua }] = await Promise.all([buscarInstrucoesDoExterno(ctx), lerConfiguracaoDaRegua()]);
  const video = configuracao.videoUrl ? urlDeIncorporacao(configuracao.videoUrl) : null;
  const politica = configuracao.politicaPrivacidadeUrl ? urlHttps(configuracao.politicaPrivacidadeUrl) : null;
  const { contatoGeralNome, contatoGeralTelefone, contatoGeralEmail } = configuracao;
  const temContatoGeral = !!(contatoGeralTelefone || contatoGeralEmail);
  const nomeGeral = contatoGeralNome ?? "Múltiplus Ambiental";

  return (
    <div className="w-full min-w-0 max-w-[760px] text-sm">
      <h1 className="text-2xl">Instruções de uso</h1>
      <p className="mt-1 text-cinza">Tudo o que você precisa para enviar seus comprovantes.</p>

      <nav aria-label="Nesta página" className="my-4 flex flex-wrap gap-2">
        {SECOES.filter(({ id }) => (id !== "video" || video) && (id !== "modelos" || modelos.length > 0))
          .map(({ id, rotulo }) => (
            <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full border border-linha bg-branco px-3 text-[13px] font-medium hover:border-tinta md:min-h-8">
              {rotulo}
            </a>
          ))}
      </nav>

      <div className="space-y-4">
        {video ? (
          <Secao id="video" titulo="Vídeo: como enviar um comprovante pelo celular">
            <iframe src={video} title="Como enviar um comprovante pelo celular" allowFullScreen
              loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
              className="block aspect-video w-full rounded-cartao bg-tinta" />
          </Secao>
        ) : null}

        <Secao id="como" titulo="Como funciona">
          <ol className="space-y-3.5">
            {PASSOS.map(([titulo, descricao], indice) => (
              <li key={titulo} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-tinta font-semibold text-branco">{indice + 1}</span>
                <div>
                  <h3 className="font-semibold">{titulo}</h3>
                  <p className="mt-0.5 text-cinza">{descricao}</p>
                </div>
              </li>
            ))}
          </ol>
        </Secao>

        <Secao id="foto" titulo="Como tirar uma boa foto">
          <ul className="space-y-2">
            {DICAS_FOTO.map((dica) => (
              <li key={dica} className="flex items-start gap-2.5">
                <span aria-hidden="true" className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-selo bg-azul-cl text-xs font-semibold text-azul-esc">✓</span>
                {dica}
              </li>
            ))}
          </ul>
        </Secao>

        <Secao id="prazos" titulo="Prazos e avisos">
          <ul className={LISTA}>
            <li>{fraseDosAvisosDePrazo(regua)}</li>
            <li>Consulte os canais habilitados para o seu perfil em <Link href="/meu-perfil#avisos" className="text-azul-esc underline">Avisos que você recebe</Link>.</li>
            <li>O prazo do item fica pausado enquanto o comprovante aguarda conferência. Se o item voltar para correção, o prazo volta a contar.</li>
            <li>Se não puder cumprir, use &ldquo;Não consigo cumprir este prazo&rdquo; na tarefa, de preferência antes do vencimento. Você pode pedir mais prazo ou informar um impedimento.</li>
          </ul>
        </Secao>

        {modelos.length > 0 ? (
          <Secao id="modelos" titulo="Modelos para baixar">
            <ul>
              {modelos.map((modelo) => (
                <li key={modelo.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-linha py-3 first:border-t-0 first:pt-0 last:pb-0">
                  <IconFileDescription aria-hidden="true" size={20} className="text-cinza" />
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-medium">{modelo.titulo}</p>
                    <p className="text-xs text-cinza">{EXTENSAO_POR_TIPO[modelo.tipo as TipoComprovante]?.toUpperCase()}</p>
                  </div>
                  <a href={`/api/instrucoes/modelos/${modelo.id}?download=1`} className={botaoSecundarioPequeno} aria-label={`Baixar ${modelo.titulo}`}>
                    Baixar
                  </a>
                </li>
              ))}
            </ul>
          </Secao>
        ) : null}

        <Secao id="privacidade" titulo="Privacidade">
          <ul className={LISTA}>
            <li><strong>O que guardamos:</strong> seus dados de cadastro (nome, e-mail e telefone), os arquivos que você envia, a data e a hora de cada envio, as mensagens que você escreve nas tarefas e o momento do seu último acesso.</li>
            <li><strong>Para quê:</strong> comprovar o cumprimento das obrigações ambientais da empresa em que você trabalha.</li>
            <li><strong>Quem vê:</strong> a equipe da Múltiplus.</li>
            <li><strong>Cuidados nas fotos:</strong> evite fotografar pessoas, placas de veículos e documentos pessoais. Se aparecerem, refaça a foto com outro enquadramento.</li>
          </ul>
          {politica ? <p className="mt-3"><a href={politica.href} className="text-azul-esc underline">Ler a política de privacidade completa</a></p> : null}
        </Secao>

        <Secao id="faq" titulo="Perguntas frequentes">
          {PERGUNTAS.map(([pergunta, resposta]) => (
            <details key={pergunta} className="group border-t border-linha first-of-type:border-t-0">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 font-medium hover:text-azul-esc [&::-webkit-details-marker]:hidden">
                {pergunta}
                <IconPlus aria-hidden="true" size={16} className="shrink-0 text-cinza group-open:hidden" />
                <IconMinus aria-hidden="true" size={16} className="hidden shrink-0 text-cinza group-open:block" />
              </summary>
              <p className="pb-3 text-cinza">{resposta}</p>
            </details>
          ))}
        </Secao>

        <Secao id="contatos" titulo="Contatos">
          <ul>
            {contatos.map(({ nome, telefone, itens }, indice) => (
              <li key={`${nome}-${indice}`} className={LINHA_CONTATO}>
                <Avatar nome={nome} tamanho={44} />
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="font-semibold">{nome}</h3>
                  <p className="mt-0.5 text-[13px] text-cinza">Coordena: {[...new Set(itens.map((item) => item.nome))].join(", ")}</p>
                </div>
                <BotaoWhatsApp nome={nome} telefone={telefone} />
              </li>
            ))}
            <li className={LINHA_CONTATO}>
              <Avatar nome={nomeGeral} tamanho={44} />
              <div className="min-w-0 wrap-anywhere">
                <h3 className="font-semibold">{nomeGeral}</h3>
                {temContatoGeral ? (
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-cinza">
                    {contatoGeralEmail ? (
                      <a href={`mailto:${encodeURIComponent(contatoGeralEmail).replace("%40", "@")}`} className="text-azul-esc underline">
                        {contatoGeralEmail}
                      </a>
                    ) : null}
                    {contatoGeralTelefone ? <span>{contatoGeralTelefone}</span> : null}
                  </div>
                ) : <p className="mt-0.5 text-[13px] text-cinza">Fale com a Múltiplus pelo e-mail do seu aviso</p>}
              </div>
              <BotaoWhatsApp nome={nomeGeral} telefone={contatoGeralTelefone} />
            </li>
          </ul>
        </Secao>
      </div>
    </div>
  );
}
