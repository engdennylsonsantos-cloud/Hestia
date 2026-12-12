import type { Vec2 } from '@hestia/geom';
import { tipoDaFamiliaDeTubo } from '@hestia/engine';
import { DOMINIOS_DE_TUBO, EletrodutoTool, TuboTool, opcoesEletroduto, opcoesTubo, origemDaLigacao, origemDoComponente, type OrigemDoTraco } from '@hestia/tools';
import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import type { PointerInfo, Tool, ToolId } from '@hestia/tools';
import { useUi } from './state.ts';

/*
 * 'Criar tubo a partir daqui' (fase 4, ficha F5; no Revit, clicar com o direito numa conexão ou tubo e Criar tubo): com UM componente
 * selecionado, ativa a ferramenta Tubo ou Eletroduto já com o início na porta livre mais perto do cursor ou, num tubo, no ponto do
 * meio dele sob o cursor (a divisão com tê ou junção acontece ao confirmar o primeiro trecho). Devolve o motivo se não há de onde sair.
 */

/** O que a função precisa do editor (evita importar o controlador, que importa este módulo). */
export interface EditorDoTubo {
  project: Project;
  activeTool: Tool;
  setTool: (id: ToolId) => void;
}

/** O componente tem ligação de tubulação? O menu só oferece com uma, e diz se é Tubo ou Eletroduto. */
export function podeCriarTuboAqui(familias: Project['componentFamilies'], c: Component): 'tubo' | 'eletroduto' | null {
  const lig = familias?.[c.familyId]?.ligacoes?.find((l) => DOMINIOS_DE_TUBO.has(l.dominio));
  if (!lig) return null;
  return lig.dominio === 'eletroduto' ? 'eletroduto' : 'tubo';
}

/**
 * Ativa Tubo ou Eletroduto com o início em `o.origem`, com o DN, a cota e o sistema da porta. Tubo: adota a família do tubo de onde sai
 * e, numa porta de outra peça, troca a família quando a escolhida é de outro sistema (sai de uma porta de água fria com a família de
 * esgoto escolhida → passa para a de água fria). Eletroduto: só adota a família do tubo de onde sai (rígido ou corrugado); sair de uma
 * porta de dispositivo mantém a escolha do painel.
 */
function aplicarOrigemDoTubo(ed: EditorDoTubo, o: OrigemDoTraco): Tool | null {
  const opc = o.ferramenta === 'eletroduto' ? opcoesEletroduto : opcoesTubo;
  if (o.dn !== null && o.dn > 0) opc.dn = o.dn;
  opc.z = o.origem.xyz[2];
  if (o.familiaId) {
    const donoId = o.origem.alvo?.componentId;
    const dono = donoId ? ed.project.elements[donoId] : undefined;
    // A origem no meio/ponta de um tubo aproveita o TIPO dele; a porta de outra peça usa a família do sistema.
    const donoEhTubo = isComponent(dono) && tipoDaFamiliaDeTubo(dono.familyId) !== undefined;
    if (o.ferramenta === 'eletroduto') {
      if (donoEhTubo) opcoesEletroduto.familiaId = o.familiaId;
    } else {
      const atual = useUi.getState().options.componentFamilyId;
      const mesmoSistema = atual !== undefined && o.dominio !== undefined && tipoDaFamiliaDeTubo(atual)?.dominio === o.dominio;
      if (donoEhTubo || !mesmoSistema) useUi.setState((s) => ({ options: { ...s.options, componentFamilyId: o.familiaId as string } }));
    }
  }
  ed.setTool(o.ferramenta);
  useUi.setState({ selection: [] }); // o painel volta a mostrar as opções da ferramenta (DN, cota), não o componente
  const t = ed.activeTool;
  if (t instanceof TuboTool || t instanceof EletrodutoTool) {
    t.iniciarEm(o.origem);
    return t;
  }
  return null;
}

/** Executa o comando; `cursor` é o ponto da planta em que o menu foi aberto (sem ele: a primeira porta livre ou o centro do tubo). */
export function criarTuboAPartirDaqui(ed: EditorDoTubo, selecao: readonly Id[], cursor?: Vec2): string | null {
  const id = selecao.length === 1 ? selecao[0] : undefined;
  if (id === undefined) return 'Selecione uma peça para criar o tubo a partir dela.';
  const o = origemDoComponente(ed.project, id, cursor);
  if ('erro' in o) {
    useUi.setState({ status: o.erro });
    return o.erro;
  }
  aplicarOrigemDoTubo(ed, o);
  return null;
}

/**
 * Alça de ligação (clique ou arrasto no "+" de um ponto livre, ou o botão do painel): começa o traçado exatamente naquele ponto. Com `destino`
 * (arrasto), o primeiro trecho já sai até lá, pelo mesmo caminho do clique da ferramenta.
 */
export function iniciarTuboDaLigacao(ed: EditorDoTubo, componentId: Id, ligacaoId: string, destino?: PointerInfo): string | null {
  const o = origemDaLigacao(ed.project, componentId, ligacaoId);
  if ('erro' in o) {
    useUi.setState({ status: o.erro });
    return o.erro;
  }
  const t = aplicarOrigemDoTubo(ed, o);
  if (t && destino) {
    t.move(destino);
    t.click(destino);
  }
  return null;
}

/** Ativa Tubo/Eletroduto já com o início, DN e cota da porta escolhida (menu ou alça "+" da peça selecionada). */
export function iniciarTracadoComOrigem(ed: EditorDoTubo, o: OrigemDoTraco): void {
  aplicarOrigemDoTubo(ed, o);
}
