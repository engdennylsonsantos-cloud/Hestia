import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useProject } from '../../editor/controller.ts';
import { Botao, Dica, Secao, Vazio } from '../kit/index.ts';
import { conferirEletrica, ROTULO_GRAVIDADE, type Gravidade, type ItemConferir } from './conferirEletrica.ts';
import { irParaElemento } from './ligarQuadroAcoes.ts';

/*
 * Aba "Conferir" do painel Circuitos (ficha M58): a lista única de avisos da elétrica, agrupada por gravidade, com "Ir para" em
 * cada linha. Atualiza sozinha 300 ms depois que o projeto muda; "Reverificar" refaz na hora. Nada corrige sozinho.
 */

const GRAVIDADES: readonly Gravidade[] = ['erro', 'aviso', 'info'];
const ATRASO_MS = 300;

/** Itens da conferência, recalculados 300 ms depois de o projeto mudar (a primeira vez, na hora). */
export function useConferirEletrica(): { itens: ItemConferir[]; reverificar: () => void } {
  const project = useProject();
  const [itens, setItens] = useState<ItemConferir[]>(() => conferirEletrica(project));
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setItens(conferirEletrica(project)), ATRASO_MS);
    return () => clearTimeout(id);
  }, [project, versao]);
  return { itens, reverificar: () => { setItens(conferirEletrica(project)); setVersao((v) => v + 1); } };
}

export function ConferirEletricaView({ itens, reverificar }: { itens: readonly ItemConferir[]; reverificar: () => void }): ReactElement {
  const porGravidade = useMemo(() => GRAVIDADES.map((g) => [g, itens.filter((i) => i.gravidade === g)] as const).filter(([, l]) => l.length > 0), [itens]);
  return (
    <div className="circ-conferir">
      <div className="circ-linha">
        <Botao onClick={reverificar}>Reverificar</Botao>
      </div>
      {porGravidade.length === 0 ? <Vazio>Nada a conferir na parte elétrica.</Vazio> : null}
      {porGravidade.map(([g, lista]) => (
        <Secao key={g} titulo={`${ROTULO_GRAVIDADE[g]} (${lista.length})`}>
          <ul className="circ-pontos" aria-label={ROTULO_GRAVIDADE[g]}>
            {lista.map((i) => (
              <li key={`${i.codigo}|${i.elementId ?? ''}|${i.circuitoId ?? ''}`} className="circ-ponto" data-conferir={i.codigo}>
                <span className="circ-ponto-nome" title={i.texto}>{i.texto}</span>
                {i.elementId !== undefined ? <Botao variante="small" onClick={() => irParaElemento(i.elementId!, i.texto)}>Ir para</Botao> : null}
              </li>
            ))}
          </ul>
        </Secao>
      ))}
      <Dica>Limites editáveis em Notas de projeto.</Dica>
    </div>
  );
}
