import { beforeEach, describe, expect, it } from 'vitest';
import { familiaHidranteTeste, salaIsolada } from '@hestia/engine';
import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component } from '@hestia/model';
import type { ToolId } from '@hestia/tools';
import { editor } from '../../editor/controller.ts';
import { repeatLast, useRecent } from '../../editor/recentCommands.ts';
import { useUi } from '../../editor/state.ts';
import {
  cancelarInsercaoBloco,
  confirmarInsercaoBloco,
  iniciarInsercaoBloco,
  moverInsercaoBloco,
  useInsercaoBloco,
} from './inserirBloco.ts';

/*
 * Decisão do dono (0.2.9): as ferramentas de Sistemas ficam ATIVAS para a próxima peça, como Parede e Porta, e só saem
 * com Esc (ou trocando de ferramenta). O "repetir último comando" (Espaço/menu) reabre a última colocação de Sistemas.
 */

/** Famílias colocadas pelas ações da aba Sistemas (ponto, quadro, aparelho, luminária, incêndio). */
const FAMILIAS_MEP = [
  // Ponto elétrico (M51) e quadro (M54)
  'fam_tomada_2p_t', 'fam_tomada_dupla', 'fam_tomada_especifica', 'fam_interruptor_simples', 'fam_interruptor_paralelo',
  'fam_ponto_tv', 'fam_ponto_dados', 'fam_ponto_telefone', 'fam_sensor_presenca', 'fam_quadro_distribuicao_eletrico',
  // Aparelho sanitário (M44) e luminária (L4)
  'fam_vaso_sanitario', 'fam_lavatorio', 'fam_luz_spot_embutir',
  // Incêndio (M94 a M97)
  'fam_inc_extintor_pqs', 'fam_inc_extintor_co2', 'fam_inc_extintor_agua',
  'fam_inc_placa_saida', 'fam_inc_placa_extintor', 'fam_inc_placa_hidrante', 'fam_inc_placa_alarme', 'fam_inc_placa_seta',
  'fam_inc_hidrante_abrigo', 'fam_inc_hidrante_mangotinho', 'fam_inc_hidrante_recalque',
  'fam_inc_detector_fumaca', 'fam_inc_detector_temperatura', 'fam_inc_acionador_manual', 'fam_inc_avisador_sonoro',
  'fam_inc_central_alarme', 'fam_inc_bloco_emergencia',
] as const;

const info = (x: number, y: number) => ({ raw: { x, y }, shift: false, ctrl: false, alt: false });
const moverEClicar = (x: number, y: number): void => {
  editor.pointer('move', info(x, y));
  editor.pointer('click', info(x, y));
};
const tecla = (key: string): KeyboardEvent => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }) as unknown as KeyboardEvent;
const sairComEsc = (): void => {
  for (let i = 0; i < 3 && editor.activeTool.id !== 'select'; i++) editor.key(tecla('Escape'));
};
const porComponente = (familiaId: string, id: string, x: number, y: number): void => {
  const familia = familiaDaBiblioteca(familiaId)!;
  if (!editor.project.componentFamilies?.[familiaId]) editor.store.exec({ type: 'upsertFamily', family: structuredClone(familia) });
  editor.store.exec({
    type: 'addComponent',
    component: {
      id, kind: 'component', familyId: familiaId, typeId: familia.tipoPadrao ?? familia.tipos[0]?.id ?? null,
      levelId: 'lv_0', x, y, z: 0, rotation: 0, mirrored: false, values: {}, mark: '',
    } as Component,
  });
};

beforeEach(() => {
  cancelarInsercaoBloco();
  useRecent.setState({ recent: [], last: null, repeatable: null, prevSelection: [] });
  editor.load(createEmptyProject('mep'), 'teste.hestia.json');
  useUi.setState({ levelId: 'lv_0', view: 'plan', planKind: 'floor', selection: [], typed: '', prompt: null });
});

describe('persistência das ferramentas MEP de colocação', () => {
  it('cada família MEP colocada pela inserção continua ativa depois de confirmar uma peça', () => {
    const store = new ProjectStore(createEmptyProject('mep'));
    useUi.setState({ levelId: 'lv_0', view: '3d', selection: [] });

    for (const familiaId of FAMILIAS_MEP) {
      expect(iniciarInsercaoBloco(familiaId, 'clique', store), familiaId).toBe(true);
      moverInsercaoBloco({ x: 1, y: 1 }, { semEncaixe: true });
      expect(confirmarInsercaoBloco(undefined, store), familiaId).not.toBeNull();
      expect(useInsercaoBloco.getState().ativo?.familiaId, familiaId).toBe(familiaId);

      cancelarInsercaoBloco();
      expect(useInsercaoBloco.getState().ativo, familiaId).toBeNull();
    }
  });

  it('a colocação com gancho (ponto/quadro) mantém o tipo e os valores para as próximas peças', () => {
    const store = new ProjectStore(createEmptyProject('mep'));
    useUi.setState({ levelId: 'lv_0', view: '3d', selection: [] });
    let criados = 0;
    const opcoes = {
      tipoId: 'tipo_escolhido',
      values: { hBase: 1200 },
      aoConfirmar: (): string => `cm_${++criados}`,
    };

    expect(iniciarInsercaoBloco('fam_inc_extintor_pqs', 'clique', store, opcoes)).toBe(true);
    moverInsercaoBloco({ x: 2, y: 2 }, { semEncaixe: true });
    expect(confirmarInsercaoBloco(undefined, store)).toBe('cm_1');

    const ativo = useInsercaoBloco.getState().ativo!;
    expect(ativo.rascunho.typeId).toBe('tipo_escolhido');
    expect(ativo.rascunho.values).toEqual({ hBase: 1200 });
  });

  it('a peça em linha, o tubo, o eletroduto, a bandeja e a rota de fuga continuam na mesma ferramenta após gravar', () => {
    const ferramentas: Array<[ToolId, () => void]> = [
      ['tubo', () => { moverEClicar(0, 0); moverEClicar(1, 0); }],
      ['eletroduto', () => { moverEClicar(0, 0); moverEClicar(1, 0); }],
      ['bandeja', () => { moverEClicar(0, 0); moverEClicar(1, 0); }],
      ['rotaFuga', () => { moverEClicar(1, 1); moverEClicar(2, 1); editor.key(tecla('Enter')); }],
    ];

    for (const [id, colocar] of ferramentas) {
      editor.setTool(id);
      colocar();
      expect(editor.activeTool.id, id).toBe(id);
      expect(useUi.getState().tool, id).toBe(id);

      sairComEsc();
      expect(editor.activeTool.id, id).toBe('select');
      expect(useUi.getState().tool, id).toBe('select');
    }
  });

  it('o comando de luz (interruptor) continua ativo depois de ligar a luminária', () => {
    porComponente('fam_interruptor_simples', 'i1', 0, 0);
    porComponente('fam_luminaria_spot_embutido', 'l1', 1, 3);

    editor.setTool('interruptor');
    moverEClicar(0, 0);
    moverEClicar(1, 3);
    expect(editor.activeTool.id).toBe('interruptor');

    sairComEsc();
    expect(editor.activeTool.id).toBe('select');
  });

  it('a grade no ambiente continua ativa depois de gravar os chuveiros', () => {
    const sala = salaIsolada(6, 6, [familiaHidranteTeste('fam_inc_sprinkler_pendente')]);
    editor.load(sala.project, 'teste.hestia.json');
    useUi.setState({ levelId: 'lv_0', view: 'plan', planKind: 'floor', selection: [] });

    editor.setTool('gradeAmbiente');
    moverEClicar(3, 3);
    editor.key(tecla('Enter'));
    expect(editor.activeTool.id).toBe('gradeAmbiente');

    sairComEsc();
    expect(editor.activeTool.id).toBe('select');
  });

  it('repetir não interfere na colocação em andamento (o Espaço é da rotação da peça)', () => {
    expect(iniciarInsercaoBloco('fam_tomada_2p_t', 'clique', editor.store)).toBe(true);
    moverInsercaoBloco({ x: 1, y: 1 }, { semEncaixe: true });
    const antes = useInsercaoBloco.getState().ativo?.rascunho.id;
    expect(repeatLast()).toBe(false);
    expect(useInsercaoBloco.getState().ativo?.rascunho.id).toBe(antes);
  });

  it('repetir o último comando reabre a colocação MEP depois do Esc', () => {
    expect(iniciarInsercaoBloco('fam_inc_extintor_pqs', 'clique', editor.store)).toBe(true);
    moverInsercaoBloco({ x: 1, y: 1 }, { semEncaixe: true });
    expect(confirmarInsercaoBloco()).not.toBeNull();
    cancelarInsercaoBloco();
    expect(editor.activeTool.id).toBe('select');

    expect(useRecent.getState().repeatable?.label).toBe('Extintor de pó químico (ABC)');
    expect(repeatLast()).toBe(true);
    expect(useInsercaoBloco.getState().ativo?.familiaId).toBe('fam_inc_extintor_pqs');
  });
});
