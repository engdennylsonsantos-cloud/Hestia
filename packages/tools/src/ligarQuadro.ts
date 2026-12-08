import type { PlanoLigacao, PortaDeEletroduto } from '@hestia/engine';
import type { Id, ProjectStore } from '@hestia/model';
import { CONFIG_ELETRODUTO, EletrodutoTool, FAMILIA_ELETRODUTO } from './eletrodutoTool.ts';
import { pontoDaPorta } from './tuboTrecho.ts';
import type { ConfigTraco, OpcoesTraco } from './tuboTool.ts';
import type { ToolEnv, ToolOptions } from './types.ts';

/*
 * Gravação do plano "Ligar circuito ao quadro" (ficha M54). O plano vem do motor (`planejarLigacaoDoCircuito`), puro; aqui cada
 * trecho vira eletroduto pelo MESMO motor do Eletroduto (`gravarRota`: curvas, luvas, ligação nas portas), todos numa transação
 * (um Ctrl+Z desfaz o conjunto). Sem ação do usuário nada é gravado.
 */

export interface ResultadoGravacaoLigacao {
  /** Trechos gravados. */
  gravados: number;
  /** Trechos que o motor do eletroduto recusou (a fala traz o motivo). */
  recusados: { circuitoId: Id; de: string; para: string; motivo: string }[];
}

/** Ambiente mínimo para o motor do eletroduto gravar fora de uma ferramenta ativa: lê o projeto, grava no `store` e guarda as falas. */
function ambiente(store: ProjectStore, levelId: Id, falas: string[]): ToolEnv {
  return {
    project: () => store.project,
    levelId: () => levelId,
    selection: () => [],
    setSelection: () => {},
    exec: (c) => store.exec(c),
    transaction: (rotulo, fn) => store.transaction(rotulo, fn),
    metersPerPixel: () => 0.01,
    gridStep: () => 0.1,
    say: (m: string) => { falas.push(m); },
    alert: () => {},
    done: () => {},
    options: () => ({}) as ToolOptions,
    setOptions: () => {},
  };
}

const nomeDaPorta = (q: PortaDeEletroduto): string => `${q.componentId}.${q.ligacaoId}`;

/**
 * Grava as rotas dos planos (um por circuito) numa única transação. Cada rota vai da porta do ponto à porta de destino, com o DN
 * do plano. Uma rota recusada não impede as outras: fica em `recusados` com a fala do motor.
 */
export function gravarLigacoes(store: ProjectStore, levelId: Id, planos: readonly PlanoLigacao[]): ResultadoGravacaoLigacao {
  const resultado: ResultadoGravacaoLigacao = { gravados: 0, recusados: [] };
  const falas: string[] = [];
  const env = ambiente(store, levelId, falas);
  store.transaction('Ligar circuitos ao quadro', () => {
    for (const plano of planos) {
      const opcoes: OpcoesTraco = { dn: plano.dn, z: 0, declividade: 0, modoCota: 'subir_primeiro', familiaId: FAMILIA_ELETRODUTO };
      const cfg: ConfigTraco = { ...CONFIG_ELETRODUTO, opcoes, familiaInicial: () => FAMILIA_ELETRODUTO, respeitaEntradas: true };
      const ferramenta = new EletrodutoTool(env, cfg);
      for (const r of plano.rotas) {
        falas.length = 0;
        const a = pontoDaPorta(r.de.xyz, r.de.componentId, r.de.ligacaoId, r.de.direcao);
        const b = pontoDaPorta(r.para.xyz, r.para.componentId, r.para.ligacaoId, r.para.direcao);
        if (ferramenta.gravarRota(a, b)) resultado.gravados += 1;
        else resultado.recusados.push({ circuitoId: plano.circuitoId, de: nomeDaPorta(r.de), para: nomeDaPorta(r.para), motivo: falas.at(-1) ?? 'Sem caminho.' });
      }
    }
  });
  return resultado;
}
