import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import type { AvisoPreventivo } from '@hestia/engine';
import type { ValidationIssue } from '@hestia/model';
import { editor, useProjectVersion } from '../../editor/controller.ts';
import { goToIssue } from '../../editor/goToIssue.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Aviso, Botao, Dica, Janela, Rodape, Vazio } from '../kit/index.ts';
import { COBERTURAS_PREVENTIVO } from './coberturasPreventivo.ts';
import { definirPreviasPreventivo, fecharPainelPreventivo, usePreventivoUi, type EscopoPreventivo } from './preventivoStore.ts';
import { textoDoAvisoPreventivo } from './preventivoTextos.ts';
import { VERIFICADORES_PREVENTIVO } from './verificadoresPreventivo.ts';
import './preventivo.css';

/*
 * Painel de CONFERÊNCIA do preventivo (fichas M94 a M98) e o recalculo da cobertura pintada na planta. Um só componente montado na
 * raiz do app: janela do kit só quando há escopo aberto; o efeito da cobertura roda sempre (sem custo quando desligada). O programa
 * confere e mostra; nunca escolhe onde ficam os equipamentos.
 */

/** Atraso (ms) do recalculo da cobertura depois de mudar a cena. A primeira pintura, ao ligar, sai na hora. */
const ATRASO_COBERTURA_MS = 500;

function useCoberturaPreventivo(): void {
  const cobertura = usePreventivoUi((s) => s.cobertura);
  const levelId = useUi((s) => s.levelId);
  const versao = useProjectVersion();
  const jaCalculou = useRef<string | null>(null);
  useEffect(() => {
    if (cobertura === null) { jaCalculou.current = null; return undefined; }
    const calcular = (): void => {
      const r = COBERTURAS_PREVENTIVO[cobertura](editor.project, levelId);
      definirPreviasPreventivo(r.previas, levelId, r.passoAumentado);
      jaCalculou.current = `${cobertura}:${levelId}`;
    };
    const imediato = jaCalculou.current !== `${cobertura}:${levelId}`;
    if (imediato) { calcular(); return undefined; }
    const id = setTimeout(calcular, ATRASO_COBERTURA_MS);
    return () => clearTimeout(id);
  }, [cobertura, levelId, versao]);
}

const comoAviso = (a: AvisoPreventivo, texto: string): ValidationIssue => ({ severity: 'warning', code: `preventivo-${a.codigo}`, message: texto, elementId: a.elementId });

function Conferencia({ escopo }: { escopo: EscopoPreventivo }): ReactElement {
  const { t, lang } = useT();
  const versao = useProjectVersion();
  const levelId = useUi((s) => s.levelId);
  const passoAumentado = usePreventivoUi((s) => s.passoAumentado);
  const itens = useMemo(() => {
    const p = editor.project;
    return VERIFICADORES_PREVENTIVO[escopo](p, levelId).map((a) => ({ a, texto: textoDoAvisoPreventivo(a, t, lang, p) }));
  // `versao` entra de propósito: o projeto muda por mutação interna do store.
  }, [escopo, levelId, t, lang, versao]);
  const nivel = editor.project.levels.find((l) => l.id === levelId)?.name ?? levelId;
  const irPara = (a: AvisoPreventivo, texto: string): void => { fecharPainelPreventivo(); goToIssue(comoAviso(a, texto)); };
  return (
    <Janela id={`preventivo-${escopo}`} titulo={t(`m94_titulo_${escopo}`)} sub={nivel} tamanho="P" onFechar={fecharPainelPreventivo} rodape={<Rodape onFechar={fecharPainelPreventivo} />}>
      <Dica>{t('m94_aviso_responsavel')}</Dica>
      {passoAumentado ? <Aviso nivel="aviso">{t('m94_grade_grossa')}</Aviso> : null}
      {itens.length === 0 ? <Vazio>{t('m94_nenhum_aviso')}</Vazio> : (
        <>
          <p className="prv-resumo">{t('m94_resumo', { n: itens.length })}</p>
          <ul className="prv-lista">
            {itens.map(({ a, texto }, i) => (
              <li key={`${a.codigo}-${a.elementId ?? ''}-${i}`} className="prv-item" data-codigo={a.codigo}>
                <span className="prv-msg">{texto}</span>
                {a.elementId !== undefined ? <Botao variante="small" onClick={() => irPara(a, texto)} aria-label={t('m94_ir_aria', { msg: texto })}>{t('m94_ir')}</Botao> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Janela>
  );
}

export function PainelPreventivo(): ReactElement | null {
  useCoberturaPreventivo();
  const escopo = usePreventivoUi((s) => s.painel);
  return escopo === null ? null : <Conferencia escopo={escopo} />;
}
