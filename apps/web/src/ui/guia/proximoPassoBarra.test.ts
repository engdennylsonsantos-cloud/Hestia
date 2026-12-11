import { createEmptyProject } from '@hestia/model';
import { beforeEach, describe, expect, it } from 'vitest';
import { editor } from '../../editor/controller.ts';
import { PT_MEP029_GUIA, EN_MEP029_GUIA } from '../../editor/i18n/areas/mep029-guia.ts';
import { useUi } from '../../editor/state.ts';
import { definirGuiaOculto, disciplinaDeTrabalho, executarPasso, ignorarPasso, useGuia } from './proximoPassoAcoes.ts';

/* Ficha M62 (interface): disciplina de trabalho, ignorar, ocultar guia, ação do passo e tradução de todo texto. */

const TEXTOS_DO_MOTOR = [
  'geral_sem_paredes', 'hidro_sem_aparelho', 'hidro_portas_abertas', 'hidro_sem_prumada', 'hidro_sem_ventilacao', 'hidro_sem_pluvial', 'hidro_rede_avisos',
  'ele_sem_pontos', 'ele_sem_quadro', 'ele_sem_circuito', 'ele_sem_ligacao', 'ele_avisos', 'ele_conferir_carga', 'inc_preparar', 'inc_avisos', 'geral_notas',
];

describe('textos da barra', () => {
  it('todo texto do motor existe em português e em inglês', () => {
    for (const k of TEXTOS_DO_MOTOR) {
      expect(`m62_${k}` in PT_MEP029_GUIA, k).toBe(true);
      expect(`m62_${k}` in EN_MEP029_GUIA, k).toBe(true);
    }
  });
  it('nenhum texto diz onde colocar um ponto elétrico', () => {
    for (const k of TEXTOS_DO_MOTOR) expect((PT_MEP029_GUIA as Record<string, string>)[`m62_${k}`], k).not.toMatch(/canto|a \d+ ?(mm|cm|m)\b|posição/i);
  });
});

describe('disciplinaDeTrabalho', () => {
  // Premissa atualizada (decisão 0063 / dono 10/12): não há escolha pessoal; vale a disciplina da vista (planta padrão: a do nível).
  it('sem planta nem disciplina no nível, só arquitetura; a disciplina do nível vale; a planta de disciplina vale mais', () => {
    const p = createEmptyProject('t');
    expect(disciplinaDeTrabalho(p, { levelId: 'lv_0', minhaDisciplina: null })).toBe('arquitetura');
    const comNivel = { ...p, levels: p.levels.map((l, i) => (i === 0 ? { ...l, discipline: 'eletrico' } : l)) } as unknown as typeof p;
    expect(disciplinaDeTrabalho(comNivel, { levelId: 'lv_0', minhaDisciplina: null })).toBe('eletrico');
    const comPlanta = { ...p, planViews: [{ id: 'pv1', levelId: 'lv_0', name: 'Hidro', discipline: 'hidrossanitario' }] } as unknown as typeof p;
    expect(disciplinaDeTrabalho(comPlanta, { planViewId: 'pv1', levelId: 'lv_0', minhaDisciplina: 'eletrico' })).toBe('hidrossanitario');
  });
  it('a planta "<Pavimento> - Incêndio" vira a disciplina incendio', () => {
    const p = createEmptyProject('t');
    const nome = `${p.levels[0]!.name} - Incêndio`;
    const comPlanta = { ...p, planViews: [{ id: 'pvi', levelId: p.levels[0]!.id, name: nome, discipline: 'hidrossanitario' }] } as unknown as typeof p;
    expect(disciplinaDeTrabalho(comPlanta, { planViewId: 'pvi', levelId: p.levels[0]!.id, minhaDisciplina: null })).toBe('incendio');
  });
});

describe('ações', () => {
  beforeEach(() => { definirGuiaOculto(false); useUi.setState({ status: '', dialog: null }); });

  it('Ocultar guia guarda a preferência e mostrar de novo a desfaz', () => {
    definirGuiaOculto(true);
    expect(useGuia.getState().oculto).toBe(true);
    definirGuiaOculto(false);
    expect(useGuia.getState().oculto).toBe(false);
  });

  it('Ignorar grava a chave no projeto, em um passo de desfazer', () => {
    ignorarPasso('hidro.sem_aparelho');
    expect(editor.project.proximoPassoIgnorados).toContain('hidro.sem_aparelho');
    editor.store.undo();
    expect(editor.project.proximoPassoIgnorados ?? []).not.toContain('hidro.sem_aparelho');
  });

  it('painel de circuitos abre o diálogo; painel desconhecido só avisa', () => {
    executarPasso({ chave: 'x', textoChave: 'ele_sem_circuito', texto: '', acao: { tipo: 'painel', alvo: 'circuitos' }, disciplina: 'eletrico' });
    expect(useUi.getState().dialog).toBe('circuitos');
    useUi.setState({ dialog: null });
    executarPasso({ chave: 'y', textoChave: 'geral_notas', texto: '', acao: { tipo: 'painel', alvo: 'notasProjeto' }, disciplina: 'geral' });
    expect(useUi.getState().dialog).toBeNull();
    expect(useUi.getState().status).toEqual({ key: 'm62_sem_acao' });
  });
});
