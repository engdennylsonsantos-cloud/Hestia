import { interruptoresDoComando, resumoDoComando } from '@hestia/engine';
import type { ComandoEletrico, Id, TipoComandoEletrico } from '@hestia/model';
import { useMemo, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { Botao, Secao, Vazio } from '../kit/index.ts';

/*
 * Seção "Comandos de iluminação" (ficha M56): lista o que cada interruptor acende, deixa selecionar ou apagar o comando e
 * liga a ferramenta Interruptor. Só mostra e grava o que o usuário pediu; nada é sugerido.
 */

const ROTULO_TIPO: Record<TipoComandoEletrico, string> = { simples: 'Simples', paralelo: 'Paralelo (2 pontos)', intermediario: 'Intermediário (3 ou mais)' };

/** Ids que o comando envolve (interruptores e luminárias), para selecionar no desenho. */
export const idsDoComando = (c: ComandoEletrico): Id[] => [...interruptoresDoComando(c), ...c.luminariaIds];

/** Texto curto de cada comando na lista. */
export function textoDoComando(c: ComandoEletrico): string {
  const r = resumoDoComando(c);
  return `${ROTULO_TIPO[r.tipo]}: ${r.interruptores} interruptor(es), ${r.luminarias} luminária(s)`;
}

export function ComandosSecao(): ReactElement {
  const project = useProject();
  const comandos = useMemo(() => Object.values(project.comandosEletricos ?? {}), [project]);
  const selecionar = (c: ComandoEletrico): void => useUi.setState({ selection: idsDoComando(c) });
  const apagar = (c: ComandoEletrico): void => editor.store.exec({ type: 'removeComandoEletrico', id: c.id });
  return (
    <Secao titulo="Comandos de iluminação" recolhivel estadoId="circuitos.comandos" acoes={<Botao variante="small" onClick={() => editor.setTool('interruptor')}>Ligar</Botao>}>
      {comandos.length === 0 ? (
        <Vazio>Nenhum comando. Use "Ligar" e clique no interruptor e depois nas luminárias.</Vazio>
      ) : (
        <ul className="circ-pontos" aria-label="Comandos de iluminação">
          {comandos.map((c) => (
            <li key={c.id} className="circ-ponto" data-comando={c.id}>
              <span className="circ-ponto-nome">{textoDoComando(c)}</span>
              <Botao variante="small" onClick={() => selecionar(c)}>Selecionar</Botao>
              <Botao variante="danger" onClick={() => apagar(c)}>Apagar</Botao>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}
