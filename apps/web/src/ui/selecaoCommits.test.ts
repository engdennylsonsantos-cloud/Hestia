import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mascaraEquivalente } from './ribbon/FitRow.tsx';

/*
 * Lentidão do clique de seleção: antes eram 7 commits do React por clique (15 com caixa). Causas medidas e corrigidas:
 *  1. o App assinava `selection` (colaboração) e redesenhava a árvore inteira;
 *  2. a faixa e o painel de propriedades liam a seleção adiada (useDeferredValue): um commit extra cada, mais a troca de
 *     aba contextual por efeito e a nova medição da faixa;
 *  3. a medição da faixa (FitRow) agendava estado igual ao vigente e gerava commits vazios.
 * Sem DOM no ambiente de teste, estes guardas conferem a fonte; a contagem real fica em tests/perf/commitsSelecao.mjs.
 */
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (rel: string): string => readFileSync(path.join(SRC, rel), 'utf8');

describe('seleção sem commits extras', () => {
  it('faixa e painel de propriedades adiam a seleção (resposta rápida, limite de 4 commits); o desenho lê a imediata', () => {
    expect(ler('ui/ribbon/useCtx.ts')).toMatch(/useDeferredValue\(useUi\(\(s\) => s\.selection\)\)/);
    expect(ler('ui/Properties.tsx')).toMatch(/useDeferredValue\(useUi\(\(s\) => s\.selection\)\)/);
    expect(ler('ui/ViewportCanvas.tsx')).not.toMatch(/useDeferredValue/);
  });

  it('o contexto da faixa não repete a seleção dentro do seletor raso (identidade do contexto muda uma vez só)', () => {
    const f = ler('ui/ribbon/useCtx.ts');
    const raso = f.slice(f.indexOf('useShallow((s) => ({'), f.indexOf('})));'));
    expect(raso).not.toMatch(/selection/);
    expect(f).toMatch(/useUi\(\(s\) => s\.selection\)/);
  });

  it('a troca da aba contextual é derivada na renderização, não só por efeito', () => {
    const f = ler('ui/Ribbon.tsx');
    expect(f).toMatch(/trocaPendente/);
    expect(f).toMatch(/chaveTratada/);
  });

  it('a colaboração só assina a seleção com a sessão ligada (o App não redesenha a cada clique)', () => {
    const f = ler('collab/useCollabIntegration.ts');
    expect(f).not.toMatch(/useUi\(\(s\) => s\.selection\);/);
    expect(f).toMatch(/collabMode === 'off' \? SEM_SELECAO : s\.selection/);
  });

  it('o centro de informações não agenda estado ao clicar fora sem nada aberto', () => {
    expect(ler('ui/InfoCenter.tsx')).toMatch(/aberto\.current\.helpOpen \|\| aberto\.current\.q !== ''/);
  });
});

describe('FitRow: máscara equivalente não gera commit', () => {
  it('máscaras iguais são equivalentes', () => {
    expect(mascaraEquivalente([true, false], [true, false])).toBe(true);
    expect(mascaraEquivalente([true, false], [false, true])).toBe(false);
  });
  it('tudo cabe: de outro tamanho (aba trocada) ou já tudo visível é equivalente', () => {
    expect(mascaraEquivalente([true, false, true], [true, true, true, true])).toBe(true);
    expect(mascaraEquivalente([true, true], [true, true])).toBe(true);
  });
  it('tudo cabe mas o estado atual escondia itens do mesmo tamanho: precisa atualizar', () => {
    expect(mascaraEquivalente([true, false], [true, true])).toBe(false);
  });
  it('máscara com item recolhido e tamanho diferente do atual não é equivalente', () => {
    expect(mascaraEquivalente([true, true], [true, false, true])).toBe(false);
  });
});

describe('FamiliesTree não depende da seleção', () => {
  it('só assina projeto e opções (nunca a seleção): clique na planta não a redesenha', () => {
    const f = ler('ui/browser/Families.tsx');
    expect(f).not.toMatch(/s\.selection|selection/);
    expect(f).not.toMatch(/useRibbonCtx/);
  });
});
