import { useState, type ReactElement } from 'react';
import { safeGet, safeSet } from '../../editor/storage.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Abas, Botao, Rodape } from '../kit/index.ts';
import { Dialog } from '../dialogs/Dialog.tsx';
import { TRILHAS_GUIA, type PassoGuia, type TrilhaGuia } from './guiaPassos.ts';

/*
 * Painel do guia de uso (M63): as trilhas da casa térrea e do sobrado, passo a passo. Marcar um passo como feito fica no
 * navegador (`hestia.guia.feitos`), fora do projeto. "Abrir" chama o executor de ações da M62 quando ele é entregue; sem
 * ele, o botão fica desligado para não prometer um caminho que ainda não existe.
 */

const CHAVE_FEITOS = 'hestia.guia.feitos';

function lerFeitos(): Set<string> {
  const bruto = safeGet(CHAVE_FEITOS);
  if (bruto === null) return new Set();
  try {
    const lista: unknown = JSON.parse(bruto);
    return new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function guardarFeitos(feitos: ReadonlySet<string>): void {
  safeSet(CHAVE_FEITOS, JSON.stringify([...feitos]));
}

export interface GuiaPainelProps {
  /** Executa a ação de um passo. A M62 exporta `executarAcaoDoPasso`; sem ele, "Abrir" fica desligado. */
  executarAcaoDoPasso?: (acao: NonNullable<PassoGuia['acao']>) => void;
}

export function GuiaPainel({ executarAcaoDoPasso }: GuiaPainelProps = {}): ReactElement {
  const { t } = useT();
  const [trilhaId, setTrilhaId] = useState<TrilhaGuia['id']>('casa_terrea');
  const [feitos, setFeitos] = useState<Set<string>>(lerFeitos);
  const trilha = TRILHAS_GUIA.find((x) => x.id === trilhaId) ?? TRILHAS_GUIA[0]!;
  const feitosNaTrilha = trilha.passos.filter((p) => feitos.has(p.id)).length;

  const alternarFeito = (id: string): void => {
    setFeitos((antes) => {
      const depois = new Set(antes);
      if (depois.has(id)) depois.delete(id);
      else depois.add(id);
      guardarFeitos(depois);
      return depois;
    });
  };

  return (
    <Abas
      ariaLabel={t('m63_trilhas')}
      abas={TRILHAS_GUIA.map((x) => ({ id: x.id, rotulo: t(x.chaveTitulo as never) }))}
      ativa={trilha.id}
      onChange={(id) => setTrilhaId(id as TrilhaGuia['id'])}
    >
      <div style={{ display: 'grid', gap: 10 }}>
        <p style={{ margin: 0 }}>{t('m63_progresso', { feitos: feitosNaTrilha, total: trilha.passos.length })}</p>
        <ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 12 }}>
          {trilha.passos.map((p) => {
            const feito = feitos.has(p.id);
            return (
              <li key={p.id} style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <strong>{t(p.chaveTitulo as never)}</strong>
                  <Botao
                    variante="small"
                    ligado={feito}
                    aria-label={t(feito ? 'm63_desmarcar_feito' : 'm63_marcar_feito')}
                    onClick={() => alternarFeito(p.id)}
                  >
                    {t('m63_feito')}
                  </Botao>
                  {p.acao ? (
                    <Botao
                      variante="small"
                      disabled={executarAcaoDoPasso === undefined}
                      title={executarAcaoDoPasso === undefined ? t('m63_sem_executor') : undefined}
                      onClick={() => executarAcaoDoPasso?.(p.acao!)}
                    >
                      {t('m63_abrir')}
                    </Botao>
                  ) : null}
                </div>
                <p style={{ margin: 0 }}>{t(p.chaveTexto as never)}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </Abas>
  );
}

/** Diálogo do guia de uso, aberto pelo menu Ajuda. */
export function GuiaDialog(): ReactElement {
  const { t } = useT();
  const fechar = (): void => useUi.setState({ dialog: null, dialogArg: null });
  return (
    <Dialog id="guia-de-uso" title={t('m63_titulo')} sub={t('m63_sub')} size="mid" onClose={fechar} footer={<Rodape onFechar={fechar} />}>
      <GuiaPainel />
    </Dialog>
  );
}
