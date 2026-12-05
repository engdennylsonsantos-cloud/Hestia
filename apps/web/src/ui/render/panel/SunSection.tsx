/**
 * Seção Sol e localização do painel Render (W10a; `UI §7.4`).
 *
 * Grava em `Project.render.atmosphere` (`timeOfDay`, `date`, `timeZone`, `latitude`, `longitude`,
 * `trueNorthOffset` e `sun.intensity`) por um patch único; nada aqui fala com sessão ou rede. O local
 * fica no projeto, então reabrir o arquivo devolve o mesmo sol. A leitura “Elevação/azimute” e a janela
 * “Nascer/Pôr” vêm de `sunPosition.ts` (puro e determinístico). O estudo solar percorre o dia em ~10 s
 * e envia no máximo 10 atualizações por segundo pelo caminho normal (`onCommit`), parando ao fechar a
 * seção (desmonta) ou ao esconder a aba.
 */

import { memo, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  DEFAULT_RENDER_ATMOSPHERE,
  DEFAULT_RENDER_SUN,
  LOCALIZACAO_PADRAO_FUSO_3,
  type ProjectRender,
  type RenderAtmosphere,
  type RenderDeepPartial,
  type SolDoProjeto,
} from '@hestia/model';
import { fmtNum, t, useI18n, useT, type Lang } from '../../../editor/i18n.ts';
import { abrirLocalizacao } from '../../dialogs/localizacaoAberta.ts';
import { rotuloUtc } from '../../dialogs/localizacaoForm.ts';
import { DecimalField } from './DecimalField.tsx';
import { TextField } from './fields.tsx';
import { dateProblem, SUN_LIMITS } from './limits.ts';
import { sunPatch } from './projectSettings.ts';
import {
  janelaDoSol,
  normalizarHora,
  passoDoEstudo,
  posicaoDoSol,
  SOLAR_STUDY_INTERVAL_MS,
  type JanelaSol,
  type PosicaoSol,
} from './sunPosition.ts';

/** Campos da atmosfera usados pela seção (o resto do bloco não é tocado). */
export type SunAtmosphere = Pick<
  RenderAtmosphere,
  'timeOfDay' | 'date' | 'timeZone' | 'latitude' | 'longitude' | 'trueNorthOffset' | 'sun'
>;

/** Hora decimal como `HH:MM` (24 vira `00:00`; o segundo não aparece no painel). */
export function formatHora(hora: number): string {
  if (!Number.isFinite(hora)) return '—';
  const normalizada = normalizarHora(hora);
  const horas = Math.floor(normalizada);
  const minutos = Math.round((normalizada - horas) * 60);
  if (minutos === 60) return `${String((horas + 1) % 24).padStart(2, '0')}:00`;
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
}

/** Sol efetivo quando a seção é usada sem o projeto (testes e chamadas antigas). */
export function solDaAtmosfera(atmosphere: SunAtmosphere): SolDoProjeto {
  return {
    latitude: atmosphere.latitude,
    longitude: atmosphere.longitude,
    fusoHoras: atmosphere.timeZone,
    norteVerdadeiroGraus: atmosphere.trueNorthOffset,
  };
}

const posicaoDe = (atmosphere: SunAtmosphere, sol: SolDoProjeto): PosicaoSol =>
  posicaoDoSol(sol.latitude, sol.longitude, atmosphere.date, atmosphere.timeOfDay, sol.fusoHoras);

const janelaDe = (atmosphere: SunAtmosphere, sol: SolDoProjeto): JanelaSol =>
  janelaDoSol(sol.latitude, sol.longitude, atmosphere.date, sol.fusoHoras);

const posicaoValida = (posicao: PosicaoSol): boolean =>
  Number.isFinite(posicao.elevacaoGraus) && Number.isFinite(posicao.azimuteGraus);

/** Letras do hemisfério oeste por idioma (o português usa O, o inglês e o polonês W). */
const OESTE: Record<Lang, string> = { pt: 'O', en: 'W', es: 'O', de: 'O', fr: 'O', it: 'O', pl: 'W' };

/** Coordenada em graus e minutos, com hemisfério: `3°43' S`, `38°32' O`. */
export function formatarCoordenada(valor: number, eixo: 'latitude' | 'longitude', lang: Lang): string {
  if (!Number.isFinite(valor)) return '—';
  const totalMinutos = Math.floor(Math.abs(valor) * 60);
  const graus = Math.floor(totalMinutos / 60);
  const minutos = totalMinutos % 60;
  const letra = eixo === 'latitude' ? (valor < 0 ? 'S' : 'N') : valor < 0 ? OESTE[lang] : 'E';
  return `${graus}°${String(minutos).padStart(2, '0')}' ${letra}`;
}

/** “Local: 3°43' S, 38°32' O · UTC−3 · Norte 23,5°” — a leitura só leitura da Localização. */
export function locationReadout(atmosphere: SunAtmosphere, lang: Lang, sol?: SolDoProjeto): string {
  const s = sol ?? solDaAtmosfera(atmosphere);
  return t(lang, 'render.sun.location.readout', {
    local: `${formatarCoordenada(s.latitude, 'latitude', lang)}, ${formatarCoordenada(s.longitude, 'longitude', lang)}`,
    fuso: rotuloUtc(s.fusoHoras),
    norte: fmtNum(s.norteVerdadeiroGraus, 1, lang),
  });
}

/** “Elevação X°, azimute Y°” — a leitura que acompanha a hora (W10a §2). */
export function sunReadout(atmosphere: SunAtmosphere, sol?: SolDoProjeto): string {
  const lang = useI18n.getState().lang;
  const posicao = posicaoDe(atmosphere, sol ?? solDaAtmosfera(atmosphere));
  if (!posicaoValida(posicao)) return t(lang, 'render.sun.readout.unavailable');
  return t(lang, 'render.sun.readout', {
    elev: fmtNum(posicao.elevacaoGraus, 1, lang),
    az: fmtNum(posicao.azimuteGraus, 1, lang),
  });
}

/** Resumo de uma linha do cabeçalho da seção. */
export function sunSummary(atmosphere: SunAtmosphere, sol?: SolDoProjeto): string {
  const lang = useI18n.getState().lang;
  const posicao = posicaoDe(atmosphere, sol ?? solDaAtmosfera(atmosphere));
  const hora = formatHora(atmosphere.timeOfDay);
  if (!posicaoValida(posicao)) return hora;
  return t(lang, 'render.sun.summary', {
    hora,
    elev: fmtNum(posicao.elevacaoGraus, 1, lang),
    az: fmtNum(posicao.azimuteGraus, 1, lang),
  });
}

/** Texto da janela do dia; sem nascer/pôr, explica o dia ou a noite polar. */
export function sunWindowText(atmosphere: SunAtmosphere, sol?: SolDoProjeto): string {
  const lang = useI18n.getState().lang;
  const janela = janelaDe(atmosphere, sol ?? solDaAtmosfera(atmosphere));
  if (janela.nascer === null || janela.por === null) return t(lang, 'render.sun.window.none');
  return t(lang, 'render.sun.window', { rise: formatHora(janela.nascer), set: formatHora(janela.por) });
}

export interface SunSectionProps {
  atmosphere: SunAtmosphere;
  /** Local/fuso/norte efetivos da Localização do projeto (N2). Ausente = campos antigos da atmosfera. */
  sol?: SolDoProjeto;
  disabled?: boolean;
  disabledReason?: string;
  /** Sem localização gravada no projeto: mostra a dica do local padrão (W45). */
  localizacaoNaoDefinida?: boolean;
  onCommit: (patch: RenderDeepPartial<ProjectRender>, label: string) => void;
  /** Prévia contínua do deslizador (nunca grava no projeto). */
  onPreview?: (patch: RenderDeepPartial<ProjectRender>) => void;
}

/** A localização efetiva é exatamente São Paulo (o padrão da semeadura no fuso −3). */
export function localizacaoEhSaoPaulo(sol: SolDoProjeto): boolean {
  return sol.latitude === LOCALIZACAO_PADRAO_FUSO_3.latitude && sol.longitude === LOCALIZACAO_PADRAO_FUSO_3.longitude;
}

export const SunSection = memo(function SunSection({ atmosphere, sol, disabled, disabledReason, localizacaoNaoDefinida, onCommit, onPreview }: SunSectionProps): ReactElement {
  const { t: tr, lang } = useT();
  const solEfetivo = sol ?? solDaAtmosfera(atmosphere);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [horaDoDeslizador, setHoraDoDeslizador] = useState(atmosphere.timeOfDay);
  const ultimoCommit = useRef<number | null>(null);
  const progressoDoEstudo = useRef<number | null>(null);

  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const atmosRef = useRef(atmosphere);
  atmosRef.current = atmosphere;
  const solRef = useRef(solEfetivo);
  solRef.current = solEfetivo;
  const loopRef = useRef(loop);
  loopRef.current = loop;

  useEffect(() => {
    if (!arrastando) setHoraDoDeslizador(atmosphere.timeOfDay);
  }, [atmosphere.timeOfDay, arrastando]);

  // Estudo solar: um passo por 100 ms (10/s), sempre pelo mesmo patch de settings do painel.
  useEffect(() => {
    if (!playing) return;
    const janelaInicial = janelaDe(atmosRef.current, solRef.current);
    if (janelaInicial.nascer === null || janelaInicial.por === null) {
      setPlaying(false);
      return;
    }
    if (progressoDoEstudo.current === null) {
      const inicio = normalizarHora(janelaInicial.nascer);
      const fim = inicio + (janelaInicial.por - janelaInicial.nascer);
      const atual = atmosRef.current.timeOfDay;
      progressoDoEstudo.current = atual >= inicio && atual < fim ? atual : inicio;
    }
    const id = setInterval(() => {
      const janela = janelaDe(atmosRef.current, solRef.current);
      if (janela.nascer === null || janela.por === null) {
        progressoDoEstudo.current = null;
        setPlaying(false);
        return;
      }
      const inicio = normalizarHora(janela.nascer);
      const fim = inicio + (janela.por - janela.nascer);
      const progresso = progressoDoEstudo.current ?? inicio;
      const passo = passoDoEstudo(progresso, inicio, fim);
      commitRef.current(sunPatch({ timeOfDay: normalizarHora(passo.hora) }), 'render.undo.sunStudy');
      if (!passo.terminou) {
        progressoDoEstudo.current = passo.hora;
      } else if (loopRef.current) {
        progressoDoEstudo.current = inicio;
      } else {
        progressoDoEstudo.current = null;
        setPlaying(false);
      }
    }, SOLAR_STUDY_INTERVAL_MS);
    return () => clearInterval(id);
  }, [playing]);

  const pararEstudo = (): void => {
    progressoDoEstudo.current = null;
    setPlaying(false);
  };

  // Fechar/esconder a aba para o estudo (a seção fechada desmonta e já limpa o intervalo).
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const aoTrocarVisibilidade = (): void => {
      if (document.visibilityState === 'hidden') {
        progressoDoEstudo.current = null;
        setPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', aoTrocarVisibilidade);
    return () => document.removeEventListener('visibilitychange', aoTrocarVisibilidade);
  }, []);

  const janela = janelaDe(atmosphere, solEfetivo);
  const temJanela = janela.nascer !== null && janela.por !== null;

  const encerrarArrasto = (valor: number): void => {
    setArrastando(false);
    if (disabled || valor === atmosphere.timeOfDay || valor === ultimoCommit.current) return;
    ultimoCommit.current = valor;
    onCommit(sunPatch({ timeOfDay: valor }), 'render.undo.sunTime');
  };

  return (
    <div className="rp-fields">
      <DecimalField
        id="rp-sun-hour"
        label={tr('render.sun.hour')}
        scope="project"
        value={atmosphere.timeOfDay}
        min={SUN_LIMITS.timeOfDayMin}
        max={SUN_LIMITS.timeOfDayMax}
        step={SUN_LIMITS.timeOfDayStep}
        unit="h"
        hint={tr('render.sun.hour.hint')}
        slider={false}
        disabled={disabled}
        disabledReason={disabledReason}
        onCommit={(timeOfDay) => onCommit(sunPatch({ timeOfDay }), 'render.undo.sunTime')}
        onPreview={(timeOfDay) => onPreview?.(sunPatch({ timeOfDay }))}
        onReset={() =>
          onCommit(sunPatch({ timeOfDay: DEFAULT_RENDER_ATMOSPHERE.timeOfDay }), 'render.undo.resetSunTime')
        }
      />
      <div className="rp-field" data-field="rp-sun-hour-slider">
        <input
          id="rp-sun-hour-slider"
          type="range"
          className="rp-range"
          min={SUN_LIMITS.timeOfDayMin}
          max={SUN_LIMITS.timeOfDayMax}
          step={SUN_LIMITS.timeOfDayStep}
          value={horaDoDeslizador}
          disabled={disabled}
          aria-label={tr('render.sun.hour')}
          aria-describedby="rp-sun-hour-slider-detalhe"
          onChange={(event) => {
            const value = Number(event.target.value);
            pararEstudo();
            ultimoCommit.current = null;
            setArrastando(true);
            setHoraDoDeslizador(value);
            onPreview?.(sunPatch({ timeOfDay: value }));
          }}
          onPointerDown={() => {
            pararEstudo();
            setArrastando(true);
          }}
          onPointerUp={() => encerrarArrasto(horaDoDeslizador)}
          onKeyUp={() => encerrarArrasto(horaDoDeslizador)}
          onBlur={() => encerrarArrasto(horaDoDeslizador)}
        />
        <p className="rp-hint" id="rp-sun-hour-slider-detalhe">
          {tr('render.sun.hour.slider')}
        </p>
      </div>
      <TextField
        id="rp-sun-date"
        label={tr('render.sun.date')}
        scope="project"
        value={atmosphere.date}
        placeholder={DEFAULT_RENDER_ATMOSPHERE.date}
        hint={tr('render.sun.date.hint')}
        validate={dateProblem}
        disabled={disabled}
        disabledReason={disabledReason}
        onCommit={(date) => onCommit(sunPatch({ date }), 'render.undo.sunDate')}
        onReset={() => onCommit(sunPatch({ date: DEFAULT_RENDER_ATMOSPHERE.date }), 'render.undo.resetSunDate')}
      />
      <div className="rp-field" data-field="rp-sun-location">
        <p className="rp-readout">{locationReadout(atmosphere, lang, solEfetivo)}</p>
        <p className="rp-hint">{tr('render.sun.location.hint')}</p>
        {localizacaoNaoDefinida ? (
          <p className="rp-hint" role="note">
            {tr(localizacaoEhSaoPaulo(solEfetivo) ? 'render.sun.location.defaultSaoPaulo' : 'render.sun.location.defaultZoned')}
          </p>
        ) : null}
        <button
          type="button"
          className="rp-btn"
          disabled={disabled}
          title={disabled ? disabledReason : undefined}
          onClick={abrirLocalizacao}
        >
          {tr('render.sun.location.edit')}
        </button>
      </div>
      <DecimalField
        id="rp-sun-intensity"
        label={tr('render.sun.intensity')}
        scope="project"
        value={atmosphere.sun.intensity}
        min={SUN_LIMITS.intensityMin}
        max={SUN_LIMITS.intensityMax}
        step={SUN_LIMITS.intensityStep}
        hint={tr('render.sun.intensity.hint')}
        disabled={disabled}
        disabledReason={disabledReason}
        onCommit={(intensity) => onCommit(sunPatch({ sun: { intensity } }), 'render.undo.sunIntensity')}
        onPreview={(intensity) => onPreview?.(sunPatch({ sun: { intensity } }))}
        onReset={() =>
          onCommit(sunPatch({ sun: { intensity: DEFAULT_RENDER_SUN.intensity } }), 'render.undo.resetSunIntensity')
        }
      />

      <p className="rp-readout" role="status" aria-live="off">
        {sunReadout(atmosphere, solEfetivo)}
      </p>
      <p className="rp-hint">{sunWindowText(atmosphere, solEfetivo)}</p>

      <div className="rp-field" data-field="rp-sun-study">
        <div className="rp-field-head">
          <span className="rp-label">{tr('render.sun.study')}</span>
        </div>
        <div className="rp-study">
          <button
            type="button"
            className="rp-btn"
            aria-pressed={playing}
            aria-label={tr(playing ? 'render.sun.pause' : 'render.sun.play')}
            disabled={disabled || !temJanela}
            title={disabled ? disabledReason : temJanela ? undefined : tr('render.sun.window.none')}
            onClick={() => {
              if (playing) progressoDoEstudo.current = null;
              setPlaying(!playing);
            }}
          >
            {playing ? `⏸ ${tr('render.sun.pause')}` : `▶ ${tr('render.sun.play')}`}
          </button>
          <label className="rp-check">
            <input type="checkbox" checked={loop} disabled={disabled || !temJanela} onChange={(event) => setLoop(event.target.checked)} />
            <span>{tr('render.sun.loop')}</span>
          </label>
        </div>
        <p className="rp-hint">{tr('render.sun.study.hint')}</p>
      </div>
    </div>
  );
});
