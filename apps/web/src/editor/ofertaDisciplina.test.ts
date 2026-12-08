import { beforeEach, describe, expect, it } from 'vitest';
import { mudarParaDisciplina, ofertarMudancaDeDisciplina, ofertaVisivel, useOfertaDisciplina } from './ofertaDisciplina.ts';
import { useUi } from './state.ts';

/* Ficha M61: "Mudar para <disciplina>" troca só a disciplina pessoal e mantém a seleção. */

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

  it('1 clique troca a disciplina e mantém a seleção, com o elemento recusado incluído', () => {
    useUi.setState({ selection: ['a'] });
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', ['tubo1']);
    mudarParaDisciplina('hidrossanitario');
    expect(useUi.getState().minhaDisciplina).toBe('hidrossanitario');
    expect(useUi.getState().selection).toEqual(['a', 'tubo1']);
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
  });

  it('sem oferta, só troca a disciplina', () => {
    useUi.setState({ selection: ['x'] });
    mudarParaDisciplina('hvac');
    expect(useUi.getState().minhaDisciplina).toBe('hvac');
    expect(useUi.getState().selection).toEqual(['x']);
  });
});
