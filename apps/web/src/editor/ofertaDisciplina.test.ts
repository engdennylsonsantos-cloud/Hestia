import { beforeEach, describe, expect, it } from 'vitest';
import { editor } from './controller.ts';
import { mudarParaDisciplina, ofertarMudancaDeDisciplina, ofertaVisivel, useOfertaDisciplina } from './ofertaDisciplina.ts';
import { useUi } from './state.ts';

/* Ficha M61 (revista pela decisão 0063): "Mudar para <disciplina>" troca a disciplina da vista ativa e mantém a seleção. */

beforeEach(() => {
  useOfertaDisciplina.getState().limpar();
  useUi.setState({ minhaDisciplina: null, selection: [], status: '' });
});

describe('oferta "Mudar para <disciplina>"', () => {
  it('nasce do aviso, só para disciplinas embutidas', () => {
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', ['tubo1']);
    expect(useOfertaDisciplina.getState().oferta).toEqual({ disciplina: 'hidrossanitario', mensagem: 'aviso', ids: ['tubo1'] });
    ofertarMudancaDeDisciplina('geral', 'aviso');
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
    ofertarMudancaDeDisciplina('minha-disciplina-do-projeto', 'aviso');
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
  });

  it('o botão só vale enquanto o aviso estiver na barra', () => {
    ofertarMudancaDeDisciplina('eletrico', 'aviso A');
    const oferta = useOfertaDisciplina.getState().oferta;
    expect(ofertaVisivel(oferta, 'aviso A', 'pt')).toBe(true);
    expect(ofertaVisivel(oferta, 'outra mensagem', 'pt')).toBe(false);
    expect(ofertaVisivel(null, 'aviso A', 'pt')).toBe(false);
  });

  it('1 clique troca a disciplina da vista e mantém a seleção, com o elemento recusado incluído', () => {
    editor.newProject('house2');
    useUi.setState({ selection: ['h_w'] });
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', ['h_n']);
    mudarParaDisciplina('hidrossanitario');
    // premissa atualizada (decisão 0063 / dono 10/12): a troca grava na disciplina da vista ativa, não na sessão.
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('hidrossanitario');
    expect(useUi.getState().selection).toEqual(['h_w', 'h_n']);
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
  });

  it('sem oferta, só troca a disciplina da vista', () => {
    editor.newProject('house2');
    useUi.setState({ selection: ['h_w'] });
    mudarParaDisciplina('hvac');
    // premissa atualizada (decisão 0063 / dono 10/12): a troca grava na disciplina da vista ativa, não na sessão.
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('hvac');
    expect(useUi.getState().selection).toEqual(['h_w']);
  });
});
