import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useProject } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { Botao, Dica, Secao, Vazio } from '../kit/index.ts';
import { agruparConferir, conferirEletrica, rotuloGravidade, type Gravidade, type ItemConferir } from './conferirEletrica.ts';
import { irParaElemento } from './ligarQuadroAcoes.ts';

/*
 * Aba "Conferir" do painel Circuitos (ficha M58): a lista única de avisos da elétrica, agrupada por gravidade, com "Ir para" em
 * cada linha. Atualiza sozinha 300 ms depois que o projeto muda; "Reverificar" refaz na hora. Nada corrige sozinho.
 */

const GRAVIDADES: readonly Gravidade[] = ['erro', 'aviso', 'info'];
const ATRASO_MS = 300;

/** Itens da conferência, recalculados 300 ms depois de o projeto (ou o idioma) mudar; a primeira vez, na hora. */
export function useConferirEletrica(): { itens: ItemConferir[]; reverificar: () => void } {
  const project = useProject();
  const { lang } = useT();
  const [itens, setItens] = useState<ItemConferir[]>(() => conferirEletrica(project, lang));
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setItens(conferirEletrica(project, lang)), ATRASO_MS);
    return () => clearTimeout(id);
  }, [project, versao, lang]);
  return { itens, reverificar: () => { setItens(conferirEletrica(project, lang)); setVersao((v) => v + 1); } };
}

/** Elemento de um aviso: nome, ambiente e o botão que seleciona e dá zoom nele. */
function Linha({ item, texto }: { item: ItemConferir; texto: string }): ReactElement {
  const { t } = useT();
  const rotulo = [item.nome, item.ambiente].filter(Boolean).join(' · ');
  return (
    <>
      {rotulo !== '' ? <span className="circ-ponto-local">{rotulo}</span> : null}
      {item.elementId !== undefined ? <Botao variante="small" onClick={() => irParaElemento(item.elementId!, texto)}>{t('m58_ir_para')}</Botao> : null}
    </>
  );
}

export function ConferirEletricaView({ itens, reverificar }: { itens: readonly ItemConferir[]; reverificar: () => void }): ReactElement {
  const { t, lang } = useT();
  const porGravidade = useMemo(() => GRAVIDADES.map((g) => [g, itens.filter((i) => i.gravidade === g)] as const).filter(([, l]) => l.length > 0), [itens]);
  return (
    <div className="circ-conferir">
      <div className="circ-linha">
        <Botao onClick={reverificar}>{t('m58_reverificar')}</Botao>
      </div>
      {porGravidade.length === 0 ? <Vazio>{t('m58_vazio')}</Vazio> : null}
      {porGravidade.map(([g, lista]) => (
        <Secao key={g} titulo={`${rotuloGravidade(g, lang)} (${lista.length})`}>
          <ul className="circ-pontos" aria-label={rotuloGravidade(g, lang)}>
            {agruparConferir(lista).map((grupo) => (
              <li key={`${grupo.codigo}|${grupo.texto}`} className="circ-ponto" data-conferir={grupo.codigo}>
                <span className="circ-ponto-nome" title={grupo.texto}>{grupo.itens.length > 1 ? `${grupo.texto} (${grupo.itens.length})` : grupo.texto}</span>
                {grupo.itens.length === 1 ? <Linha item={grupo.itens[0]!} texto={grupo.texto} /> : (
                  <ul className="circ-pontos">
                    {grupo.itens.map((i) => (
                      <li key={`${i.elementId ?? ''}|${i.circuitoId ?? ''}`} className="circ-ponto">
                        <Linha item={i} texto={grupo.texto} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Secao>
      ))}
      <Dica>{t('m58_rodape')}</Dica>
    </div>
  );
}
