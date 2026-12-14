import type { AnelDaSubtarefa } from "@/lib/tarefa-detalhe-regras";

/** Ícone de situação da subtarefa (protótipo 05-tarefa): vazio, meio cheio, âmbar em conferência, verde concluída. */
export function AnelSubtarefa({ tipo, rotulo }: { tipo: AnelDaSubtarefa; rotulo: string }) {
  const base = "relative mt-0.5 block h-[18px] w-[18px] shrink-0 rounded-full border-2";
  const estilo: Record<AnelDaSubtarefa, string> = {
    "a-iniciar": "border-linha-forte",
    andamento: "border-azul bg-[linear-gradient(90deg,var(--color-azul)_50%,transparent_50%)]",
    conferencia: "border-ambar",
    concluida: "border-verde bg-verde",
    cancelada: "border-linha-forte bg-papel",
  };
  return (
    <span className={`${base} ${estilo[tipo]}`} title={rotulo}>
      {tipo === "concluida" && <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute inset-0 m-auto h-3 w-3 fill-none stroke-branco stroke-[3.5]" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
      <span className="sr-only">{rotulo}</span>
    </span>
  );
}
