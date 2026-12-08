import { limitesDoCircuito, textoDoAvisoLimite } from '@hestia/engine';
import { ehQuadro, ROTULO_TIPO_CIRCUITO, TIPOS_CIRCUITO, type Project, type TipoCircuito } from '@hestia/model';
import { useMemo, useState, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { Aviso, Botao, Lista, Secao, type OpcaoSeletor } from '../kit/index.ts';
import { iniciarPintura, pararPintura, useCircuitoAtivo } from './circuitoAtivo.ts';
import * as acao from './circuitosAcoes.ts';

/*
 * Circuitos fáceis (ficha M52): "Novo circuito com a seleção", "Pintar" pontos num circuito, mover circuitos para um quadro e os
 * avisos de limite por circuito (limites vindos das notas de projeto). O programa só grava o que o usuário pede.
 */

const OPCOES_TIPO: readonly OpcaoSeletor[] = TIPOS_CIRCUITO.map((t) => ({ valor: t, rotulo: ROTULO_TIPO_CIRCUITO[t] }));
const SEM_QUADRO = '';

/** Quadros do projeto como opções da lista, com "Sem quadro" primeiro. */
export function opcoesDeQuadro(p: Project): OpcaoSeletor[] {
  const quadros = Object.values(p.elements).filter(ehQuadro).map((q) => ({ valor: q.id, rotulo: p.quadrosEletricos?.[q.id]?.nome ?? q.mark ?? q.id }));
  return [{ valor: SEM_QUADRO, rotulo: 'Sem quadro' }, ...quadros];
}

export function CircuitosFacil(): ReactElement {
  const project = useProject();
  const selecao = useUi((s) => s.selection);
  const { ativo, pintando } = useCircuitoAtivo();
  const [tipo, setTipo] = useState<TipoCircuito>('iluminacao');
  const [quadro, setQuadro] = useState<string>(SEM_QUADRO);
  const [msg, setMsg] = useState<string | null>(null);
  const circuitos = useMemo(() => Object.values(project.circuitosEletricos ?? {}), [project]);
  const opcoesQuadro = useMemo(() => opcoesDeQuadro(project), [project]);

  const rodar = (fn: () => string): void => {
    let texto: string | null = null;
    const erro = acao.tentarAcao(() => { texto = fn(); });
    setMsg(erro ?? texto);
  };
  const novoComSelecao = (): void =>
    rodar(() => {
      const r = acao.novoCircuitoComSelecao(editor.store, tipo, selecao);
      return acao.mensagemDeAtribuicao(r);
    });
  const moverTodos = (): void =>
    rodar(() => {
      acao.moverCircuitosParaQuadro(editor.store, circuitos.map((c) => c.id), quadro === SEM_QUADRO ? undefined : quadro);
      return quadro === SEM_QUADRO ? 'Circuitos sem quadro.' : 'Circuitos movidos para o quadro.';
    });

  return (
    <Secao titulo="Circuitos rápidos" recolhivel estadoId="circuitos.facil">
      <div className="circ-linha">
        <Lista value={tipo} opcoes={OPCOES_TIPO} onChange={(v) => setTipo(v as TipoCircuito)} ariaLabel="Tipo do novo circuito" ajustar />
        <Botao variante="primary" disabled={selecao.length === 0} onClick={novoComSelecao}>Novo circuito com a seleção</Botao>
      </div>
      {msg ? <Aviso nivel="info">{msg}</Aviso> : null}
      {circuitos.length > 0 ? (
        <>
          <ul className="circ-pontos" aria-label="Pintar circuitos">
            {circuitos.map((c) => (
              <li key={c.id} className="circ-ponto" data-circuito-facil={c.id}>
                <span className="circ-ponto-nome" style={{ borderLeft: `4px solid ${c.cor}` }}>{c.nome}: {c.pontos.length} pt</span>
                <Botao variante="small" ligado={pintando && ativo === c.id} onClick={() => (pintando && ativo === c.id ? pararPintura() : iniciarPintura(c.id))}>
                  {pintando && ativo === c.id ? 'Parar' : 'Pintar'}
                </Botao>
                {limitesDoCircuito(project, c.id).map((a) => (
                  <Aviso key={a.codigo} nivel="aviso">{textoDoAvisoLimite(a)}</Aviso>
                ))}
              </li>
            ))}
          </ul>
          <div className="circ-linha">
            <Lista value={quadro} opcoes={opcoesQuadro} onChange={setQuadro} ariaLabel="Quadro dos circuitos" />
            <Botao onClick={moverTodos}>Mover circuitos para o quadro</Botao>
          </div>
        </>
      ) : null}
    </Secao>
  );
}
