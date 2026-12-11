import { configDaFiacao } from '@hestia/engine';
import type { ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { Alternar, CampoNumero, LinhaCampo, Secao } from '../kit/index.ts';
import { ajustarFiacao } from './fiacaoAcoes.ts';

/** Ajustes da fiação no diálogo de quantitativos: sobra do cabo, sobra por caixa, ocupação máxima do eletroduto e marcas na planta. Texto fixo em português, como o diálogo. */
export function FiacaoAjustes(): ReactElement {
  const p = useProject();
  const c = configDaFiacao(p);
  const marcas = p.dimensionamentoEletrico?.fiacao?.marcasNaPlanta !== false;
  return (
    <Secao titulo="Ajustes da fiação">
      <LinhaCampo rotulo="Sobra sobre o comprimento dos trechos" unidade="%" dica="Acrescentada aos metros de cabo de cada condutor.">
        <CampoNumero value={c.sobraPct} decimals={0} min={0} max={100} onCommit={(v) => ajustarFiacao(editor.store, { sobraPct: v })} />
      </LinhaCampo>
      <LinhaCampo rotulo="Sobra em cada caixa ou quadro" unidade="m" dica="Pontas para a ligação, por condutor e por caixa.">
        <CampoNumero value={c.sobraPorCaixaM} decimals={2} min={0} max={5} onCommit={(v) => ajustarFiacao(editor.store, { sobraPorCaixaM: v })} />
      </LinhaCampo>
      <LinhaCampo rotulo="Ocupação máxima do eletroduto" unidade="%" dica="O programa só avisa quando os condutores passam deste limite; não bloqueia.">
        <CampoNumero value={c.ocupacaoMaxPct} decimals={0} min={1} max={100} onCommit={(v) => ajustarFiacao(editor.store, { ocupacaoMaxPct: v })} />
      </LinhaCampo>
      <Alternar checked={marcas} onChange={(v) => ajustarFiacao(editor.store, { marcasNaPlanta: v })}>Mostrar os traços dos condutores na planta</Alternar>
    </Secao>
  );
}
