import { useRef, useState, type ReactElement } from 'react';
import { FUNCTION_PRIORITY, type Layer } from '@hestia/model';
import { useT } from '../../editor/i18n.ts';
import { Lista } from '../kit/index.ts';
import { LayerTermino } from './LayerTermino.tsx';
import type { PredefinicaoId } from './terminoForm.ts';

interface LayerAdvancedProps {
  /** Prefixo de id estável da linha, ex.: `wt-layer-2`. */
  id: string;
  layer: Layer;
  /** Recebe a camada inteira. A chave `priority` sai do objeto quando a prioridade volta ao padrão. */
  onChange: (next: Layer) => void;
  /** Mostra também "Término na junção" (só pisos e lajes, decisão 0023 §2, P8). */
  termino?: boolean;
  /** Mostra também escala e rotação da textura PBR na camada (paredes). */
  textura?: boolean;
  /** Escala padrão do material (m), usada como dica quando a camada não sobrescreve. */
  materialEscala?: number;
  /** Aplica uma predefinição de término a todas as camadas do tipo. */
  onPreset?: (id: PredefinicaoId) => void;
}

/** Conteúdo expandido ("mais") de uma linha de camada (docs/06 §5). Não guarda nada além do texto do campo. */
export function LayerAdvanced({ id, layer, onChange, termino = false, textura = false, materialEscala, onPreset }: LayerAdvancedProps): ReactElement {
  const { t } = useT();
  const padrao = FUNCTION_PRIORITY[layer.function];
  const shown = layer.priority === undefined ? '' : String(layer.priority);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  const cancel = useRef(false);
  // Sincroniza o texto quando a camada muda por fora (botão "Padrão", troca de função).
  if (seen !== shown) {
    setSeen(shown);
    setText(shown);
  }

  const shownEsc = layer.textura?.escalaMetros !== undefined ? String(layer.textura.escalaMetros) : '';
  const [escText, setEscText] = useState(shownEsc);
  const [escSeen, setEscSeen] = useState(shownEsc);
  const escCancel = useRef(false);
  if (escSeen !== shownEsc) {
    setEscSeen(shownEsc);
    setEscText(shownEsc);
  }

  const apply = (value: number | null): void => {
    const target = value === null || value === padrao ? undefined : value;
    setText(target === undefined ? '' : String(target));
    if (target === layer.priority) return;
    const next: Layer = { ...layer };
    if (target === undefined) delete next.priority;
    else next.priority = target;
    onChange(next);
  };

  const commit = (): void => {
    if (cancel.current) {
      cancel.current = false;
      setText(shown);
      return;
    }
    const t = text.trim();
    if (t === '') apply(null);
    else if (/^\d+$/.test(t)) apply(Math.min(9, Math.max(1, Number(t))));
    else setText(shown);
  };

  const setLayerTextura = (escala: number | undefined, rot: number | undefined): void => {
    const next: Layer = { ...layer };
    const tx: NonNullable<Layer['textura']> = {};
    if (escala !== undefined && Number.isFinite(escala) && escala > 0) tx.escalaMetros = Math.min(50, Math.max(0.05, Math.round(escala * 1000) / 1000));
    if (rot !== undefined && Number.isFinite(rot)) tx.rotacao = ((rot % 360) + 360) % 360;
    if (tx.escalaMetros === undefined && tx.rotacao === undefined) delete next.textura;
    else next.textura = tx;
    onChange(next);
  };

  const commitEscala = (): void => {
    if (escCancel.current) {
      escCancel.current = false;
      setEscText(shownEsc);
      return;
    }
    const raw = escText.trim().replace(',', '.');
    if (raw === '') {
      setEscText('');
      setLayerTextura(undefined, layer.textura?.rotacao);
      return;
    }
    const v = Number(raw);
    if (Number.isFinite(v) && v >= 0.05 && v <= 50) {
      const clamped = Math.round(v * 1000) / 1000;
      setEscText(String(clamped));
      setLayerTextura(clamped, layer.textura?.rotacao);
    } else {
      setEscText(shownEsc);
    }
  };

  const rotVal = layer.textura?.rotacao === undefined ? 'default' : String(layer.textura.rotacao);

  return (
    <>
      <div className="adv-panel">
        <div className="adv-row">
          <label htmlFor={`${id}-prio`}>{t('dlc_layer_join_priority')}</label>
          <span className="adv-ctl">
            <input
              id={`${id}-prio`}
              className="input num"
              inputMode="numeric"
              placeholder={String(padrao)}
              aria-describedby={`${id}-prio-help`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  cancel.current = true;
                  e.currentTarget.blur();
                }
                e.stopPropagation();
              }}
            />
            <button id={`${id}-prio-reset`} className="btn small" disabled={layer.priority === undefined} onClick={() => apply(null)}>
              {t('dlc_btn_default')}
            </button>
          </span>
        </div>
        <p id={`${id}-prio-help`} className="adv-help">{t('dlc_layer_join_priority_help')}</p>
        {textura && (
          <>
            <div className="adv-row">
              <label htmlFor={`${id}-tex-scale`}>{t('dlc_layer_tex_scale')}</label>
              <span className="adv-ctl">
                <input
                  id={`${id}-tex-scale`}
                  className="input num"
                  inputMode="decimal"
                  placeholder={materialEscala !== undefined ? String(materialEscala) : '1'}
                  aria-describedby={`${id}-tex-help`}
                  value={escText}
                  onChange={(e) => setEscText(e.target.value)}
                  onBlur={commitEscala}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      escCancel.current = true;
                      e.currentTarget.blur();
                    }
                    e.stopPropagation();
                  }}
                />
                <button
                  id={`${id}-tex-scale-reset`}
                  className="btn small"
                  disabled={layer.textura?.escalaMetros === undefined}
                  onClick={() => setLayerTextura(undefined, layer.textura?.rotacao)}
                >
                  {t('dlc_btn_default')}
                </button>
              </span>
            </div>
            <p id={`${id}-tex-help`} className="adv-help">{t('dlc_layer_tex_scale_help')}</p>
            <div className="adv-row">
              <label htmlFor={`${id}-tex-rot`}>{t('dlc_layer_tex_rot')}</label>
              <span className="adv-ctl">
                <Lista
                  ajustar
                  id={`${id}-tex-rot`}
                  value={rotVal}
                  opcoes={[
                    { valor: 'default', rotulo: t('dlc_layer_tex_rot_default') },
                    { valor: '0', rotulo: t('dlc_layer_tex_rot_0') },
                    { valor: '90', rotulo: t('dlc_layer_tex_rot_90') },
                    { valor: '45', rotulo: t('dlc_layer_tex_rot_45') },
                  ]}
                  onChange={(v) => setLayerTextura(layer.textura?.escalaMetros, v === 'default' ? undefined : Number(v))}
                />
              </span>
            </div>
          </>
        )}
      </div>
      {termino && <LayerTermino id={id} layer={layer} onChange={onChange} onPreset={onPreset} />}
    </>
  );
}
