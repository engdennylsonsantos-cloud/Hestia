import { BIBLIOTECA_BASE, BIBLIOTECA_MEP, FAMILIA_ARMARIO } from '@hestia/model';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  agruparPorDisciplina,
  CATEGORIAS,
  criarCopiaDeFamilia,
  DISCIPLINAS_GALERIA,
  disciplinaDaFamilia,
  filtrarFamilias,
  normalizarTexto,
  proximoIdDeCaixaria,
  proximoIdDeUsuario,
  reiniciarIdsAbertos,
} from './familiaNovo.ts';
import { PT_MODELOS } from '../../editor/i18n/areas/familiasModelos.ts';
import { modelosBase } from './modelosBase.ts';

beforeEach(() => reiniciarIdsAbertos());

describe('categorias novas da galeria (ADR 0061)', () => {
  const NOVAS = [
    'tubulacao', 'conexao_tubo', 'terminal_hidraulico', 'reservatorio', 'eletroduto',
    'dispositivo_eletrico', 'luminaria', 'duto', 'terminal_ar', 'perfil_estrutural', 'chapa_estrutural',
  ];

  it('aparecem na árvore, antes de "Meus modelos", e as antigas seguem na frente', () => {
    const ids = CATEGORIAS.map((c) => c.id);
    for (const id of NOVAS) expect(ids).toContain(id);
    // 'partida' (Modelos de partida, da 0.2.8) abre a árvore; depois vêm as categorias antigas, na frente das novas.
    expect(ids.slice(0, 6)).toEqual(['partida', 'marcenaria', 'mobiliario', 'loucas', 'equipamento', 'generico']);
    expect(ids[ids.length - 1]).toBe('meus');
  });

  it('cada categoria nova tem rótulo pt-BR não vazio', () => {
    for (const c of CATEGORIAS.filter((o) => NOVAS.includes(o.id))) {
      expect(c.rotulo.trim().length).toBeGreaterThan(0);
    }
  });

  it('filtra pela categoria nova e não mostra as antigas', () => {
    const luminaria = { ...structuredClone(FAMILIA_ARMARIO), id: 'fam_teste_luz', categoria: 'luminaria' as const };
    const lista = [FAMILIA_ARMARIO, luminaria];
    expect(filtrarFamilias(lista, 'luminaria', '').map((f) => f.id)).toEqual(['fam_teste_luz']);
    expect(filtrarFamilias(lista, 'marcenaria', '').map((f) => f.id)).toEqual([FAMILIA_ARMARIO.id]);
  });

  // premissa atualizada: liberado pelo dono 11/12
  it('a biblioteca base passa a ter só a categoria nova de luminárias, com as mesmas oito famílias', () => {
    const todas = filtrarFamilias(BIBLIOTECA_BASE, 'todas', '');
    expect(todas).toHaveLength(BIBLIOTECA_BASE.length);
    const novasNaBase = todas.filter((f) => NOVAS.includes(f.categoria));
    expect(novasNaBase).toHaveLength(8);
    expect(novasNaBase.every((f) => f.categoria === 'luminaria')).toBe(true);
  });
});

describe('normalizarTexto e filtrarFamilias', () => {
  it('tira acento e caixa', () => {
    expect(normalizarTexto('  Cômoda BAIXA ')).toBe('comoda baixa');
  });

  it('limita pela categoria e por "todas"', () => {
    const moveis = filtrarFamilias(BIBLIOTECA_BASE, 'mobiliario', '');
    expect(moveis.length).toBeGreaterThan(0);
    expect(moveis.every((f) => f.categoria === 'mobiliario')).toBe(true);
    expect(filtrarFamilias(BIBLIOTECA_BASE, 'todas', '')).toHaveLength(BIBLIOTECA_BASE.length);
  });

  it('busca sem acento no nome e na descrição', () => {
    expect(filtrarFamilias(BIBLIOTECA_BASE, 'todas', 'comoda').map((f) => f.id)).toContain('fam_comoda');
    expect(filtrarFamilias(BIBLIOTECA_BASE, 'todas', 'CARCA').map((f) => f.id)).toContain('fam_comoda');
    expect(filtrarFamilias(BIBLIOTECA_BASE, 'todas', 'zzz_inexistente')).toEqual([]);
  });

  it('a categoria "meus" não filtra por categoria', () => {
    const lista = [FAMILIA_ARMARIO, ...BIBLIOTECA_BASE.filter((f) => f.categoria === 'mobiliario').slice(0, 2)];
    expect(filtrarFamilias(lista, 'meus', '')).toHaveLength(lista.length);
  });
});

describe('proximoIdDeUsuario', () => {
  it('começa em 1 e pula os ocupados', () => {
    expect(proximoIdDeUsuario([])).toBe('fam_usuario_1');
    expect(proximoIdDeUsuario(['fam_usuario_1'])).toBe('fam_usuario_2');
    expect(proximoIdDeUsuario(['fam_usuario_1', 'fam_usuario_3'])).toBe('fam_usuario_2');
    expect(proximoIdDeUsuario(['outra_familia'])).toBe('fam_usuario_1');
  });
});

describe('criarCopiaDeFamilia', () => {
  it('copia fundo, renomeia e dá ids em sequência', () => {
    const a = criarCopiaDeFamilia(FAMILIA_ARMARIO);
    const b = criarCopiaDeFamilia(FAMILIA_ARMARIO);
    expect(a.id).toBe('fam_usuario_1');
    expect(b.id).toBe('fam_usuario_2');
    expect(a.nome).toBe(`${FAMILIA_ARMARIO.nome} (nova)`);
    expect(a.parametros).not.toBe(FAMILIA_ARMARIO.parametros);
    expect(a.pecas).not.toBe(FAMILIA_ARMARIO.pecas);
    a.nome = 'outro';
    expect(FAMILIA_ARMARIO.nome).not.toBe('outro');
  });

  it('mantém os aninhados apontando para as famílias da biblioteca', () => {
    const original = BIBLIOTECA_BASE.find((f) => f.aninhados.length > 0);
    expect(original).toBeDefined();
    const copia = criarCopiaDeFamilia(original!);
    expect(copia.aninhados.map((a) => a.familiaId)).toEqual(original!.aninhados.map((a) => a.familiaId));
  });
});

describe('proximoIdDeCaixaria', () => {
  it('começa em fam_caixaria_1 e pula os ids já usados', () => {
    expect(proximoIdDeCaixaria([])).toBe('fam_caixaria_1');
    expect(proximoIdDeCaixaria(['fam_caixaria_1', 'fam_caixaria_2'])).toBe('fam_caixaria_3');
    expect(proximoIdDeCaixaria(['fam_caixaria_2'])).toBe('fam_caixaria_1');
    expect(proximoIdDeCaixaria(['fam_caixaria'])).toBe('fam_caixaria_1');
  });
});

describe('modelos de partida na galeria', () => {
  it('a categoria "partida" lista só os modelos de partida; "todas" os traz antes da biblioteca', async () => {
    const { modelosDePartida } = await import('@hestia/model');
    const { fonteDaGaleria } = await import('./familiaNovo.ts');
    const partidas = modelosDePartida();
    expect(fonteDaGaleria('partida', BIBLIOTECA_BASE, partidas, [])).toHaveLength(8);
    const todas = fonteDaGaleria('todas', BIBLIOTECA_BASE, partidas, []);
    expect(todas).toHaveLength(BIBLIOTECA_BASE.length + 8);
    expect(todas.slice(0, 8).map((f) => f.id)).toEqual(partidas.map((f) => f.id));
    expect(filtrarFamilias(partidas, 'partida', '')).toHaveLength(8);
    expect(filtrarFamilias(todas, 'todas', 'balcao').some((f) => f.id === 'fam_partida_balcao')).toBe(true);
  });

  it('a cópia de um modelo de partida continua sendo caixaria editável', async () => {
    const { modelosDePartida, validarFamilia } = await import('@hestia/model');
    const { ehModeloDeCaixaria } = await import('./familiaNovo.ts');
    const copia = criarCopiaDeFamilia(modelosDePartida()[2]!);
    expect(copia.id.startsWith('fam_usuario_')).toBe(true);
    expect(ehModeloDeCaixaria(copia)).toBe(true);
    expect(validarFamilia(copia).filter((p) => p.nivel === 'erro')).toEqual([]);
  });
});

describe('filtro por disciplina e agrupamento da galeria (ficha G1)', () => {
  const galeria = agruparPorDisciplina([...modelosBase((c) => PT_MODELOS[c]), ...BIBLIOTECA_BASE, ...BIBLIOTECA_MEP]);

  it('as disciplinas vêm de DISCIPLINA_DA_CATEGORIA, sem repetição', () => {
    expect(DISCIPLINAS_GALERIA).toEqual(['arquitetura', 'hidrossanitario', 'eletrico', 'hvac', 'estrutura']);
  });

  it('disciplina ausente na família cai na padrão da categoria', () => {
    expect(disciplinaDaFamilia(FAMILIA_ARMARIO)).toBe('arquitetura');
    const semDisciplina = { ...structuredClone(FAMILIA_ARMARIO), categoria: 'luminaria' as const, disciplina: undefined };
    expect(disciplinaDaFamilia(semDisciplina)).toBe('eletrico');
  });

  it('filtra pela disciplina, e o padrão "todas" não filtra', () => {
    const hidro = filtrarFamilias(galeria, 'todas', '', 'hidrossanitario');
    expect(hidro.length).toBeGreaterThan(0);
    expect(hidro.every((f) => disciplinaDaFamilia(f) === 'hidrossanitario')).toBe(true);
    expect(filtrarFamilias(galeria, 'todas', '')).toHaveLength(galeria.length);
    expect(filtrarFamilias(galeria, 'todas', '', 'todas')).toHaveLength(galeria.length);
  });

  it('a disciplina combina com a categoria e com a busca', () => {
    const tubos = filtrarFamilias(galeria, 'tubulacao', '', 'hidrossanitario');
    expect(tubos.map((f) => f.id)).toContain('fam_modelo_tubo');
    expect(filtrarFamilias(galeria, 'tubulacao', '', 'eletrico')).toEqual([]);
    expect(filtrarFamilias(galeria, 'todas', 'tubo reto', 'hidrossanitario').map((f) => f.id)).toContain('fam_modelo_tubo');
  });

  it('agrupa: as disciplinas aparecem em blocos contínuos, na ordem da galeria', () => {
    const posicoes = galeria.map((f) => DISCIPLINAS_GALERIA.indexOf(disciplinaDaFamilia(f)));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
  });
});
