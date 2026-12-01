import type { OpcoesDeResponsavel } from "@/lib/escrita-do-interno";
import { inputClass } from "@/ui/campo";

/**
 * Seletor de responsável do colaborador interno: só as pessoas do projeto (colegas internos, externos que já trabalham nele e
 * as pessoas envolvidas do cliente). O valor sai como `usuario:<id>` (quem tem conta) ou o id da pessoa; vazio é "sem responsável".
 */
export function SelectResponsavel({ opcoes, padrao = "", obrigatorio = false }: { opcoes: OpcoesDeResponsavel; padrao?: string; obrigatorio?: boolean }) {
  // Na edição, o responsável de hoje pode ser alguém que a lista do interno não traz (a administração escolheu). Ele continua
  // selecionável para não ser trocado sem querer ao salvar.
  const naLista = !padrao || opcoes.usuarios.some((usuario) => `usuario:${usuario.id}` === padrao) || opcoes.pessoas.some((pessoa) => pessoa.id === padrao);
  return (
    <select name="responsavelId" defaultValue={padrao} required={obrigatorio} className={inputClass}>
      {obrigatorio ? <option value="" disabled>Selecione uma pessoa</option> : <option value="">Sem responsável</option>}
      {!naLista && <option value={padrao}>Responsável atual (mantido)</option>}
      {opcoes.usuarios.length > 0 && (
        <optgroup label="Equipe Múltiplus">
          {opcoes.usuarios.map((usuario) => (
            <option key={usuario.id} value={`usuario:${usuario.id}`}>{usuario.nome}{usuario.externo ? " · externo" : ""}</option>
          ))}
        </optgroup>
      )}
      {opcoes.pessoas.length > 0 && (
        <optgroup label="Pessoas envolvidas">
          {opcoes.pessoas.map((pessoa) => <option key={pessoa.id} value={pessoa.id}>{pessoa.nome}</option>)}
        </optgroup>
      )}
    </select>
  );
}
