import { createEmptyProject, familiaDaBiblioteca, type ComandoEletrico, type Component, type Familia, type Project } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DE_MEP029_ELETRICA, EN_MEP029_ELETRICA, ES_MEP029_ELETRICA, FR_MEP029_ELETRICA, IT_MEP029_ELETRICA,
  PL_MEP029_ELETRICA, PT_MEP029_ELETRICA,
} from '../../editor/i18n/areas/mep029-eletrica.ts';
import { useI18n } from '../../editor/i18n.ts';
import { textoDoComando } from './ComandosSecao.tsx';
import { ConferirEletricaView } from './ConferirEletricaView.tsx';
import { conferirEletrica, rotuloGravidade, textoDoContador } from './conferirEletrica.ts';
import { mensagemDeAtribuicao, textoDaPintura } from './circuitosAcoes.ts';
import { opcoesDeQuadro } from './CircuitosFacil.tsx';

/*
 * Frente B / fichas M51–M58: os textos fixos dos componentes e ações novos de elétrica passaram para o shard
 * `mep029-eletrica` (chaves m51_*, m52_*, m54_*, m56_*, m58_*). PT e EN reais; ES/DE/FR/IT/PL provisórios iguais ao EN.
 */

const FAMILIAS: Familia[] = ['fam_tomada_2p_t'].map((id) => structuredClone(familiaDaBiblioteca(id)!));
const comp = (id: string, familyId: string): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id,
});
const projeto = (): Project => ({
  ...createEmptyProject('i18n'),
  componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
  elements: { t1: comp('t1', 'fam_tomada_2p_t') },
});

const chaves = Object.keys(PT_MEP029_ELETRICA) as (keyof typeof PT_MEP029_ELETRICA)[];

afterEach(() => {
  useI18n.getInitialState().lang = 'pt';
  useI18n.setState({ lang: 'pt' });
});

describe('M51/M58: shard da elétrica', () => {
  it('PT e EN têm as mesmas chaves e nenhum texto vazio', () => {
    expect(Object.keys(EN_MEP029_ELETRICA).sort()).toEqual([...chaves].sort());
    for (const k of chaves) {
      expect(PT_MEP029_ELETRICA[k], `PT ${k}`).not.toBe('');
      expect(EN_MEP029_ELETRICA[k], `EN ${k}`).not.toBe('');
    }
  });

  it('as chaves da frente B seguem o prefixo da ficha e o EN não repete o PT', () => {
    for (const prefixo of ['m51_', 'm52_', 'm54_', 'm56_', 'm58_']) {
      expect(chaves.some((k) => k.startsWith(prefixo)), prefixo).toBe(true);
    }
    expect(EN_MEP029_ELETRICA.m58_reverificar).toBe('Recheck');
    expect(EN_MEP029_ELETRICA.m51_status_sem_parede).not.toBe(PT_MEP029_ELETRICA.m51_status_sem_parede);
    expect(EN_MEP029_ELETRICA.m56_titulo).toBe('Lighting controls');
  });

  // Até a M101 os cinco idiomas eram cópias do EN; a M101 (0.2.9) os traduziu, então agora são próprios, com as mesmas chaves.
  it('ES, DE, FR, IT e PL têm as chaves do EN e são traduzidos (não cópias do EN) desde a M101', () => {
    for (const dict of [ES_MEP029_ELETRICA, DE_MEP029_ELETRICA, FR_MEP029_ELETRICA, IT_MEP029_ELETRICA, PL_MEP029_ELETRICA]) {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(EN_MEP029_ELETRICA).sort());
      expect(dict).not.toEqual(EN_MEP029_ELETRICA);
    }
  });

  it('a conferência devolve o texto no idioma pedido e PT por padrão', () => {
    const p = projeto();
    const pt = conferirEletrica(p).find((i) => i.codigo === 'dispositivo_sem_caixa')!;
    const en = conferirEletrica(p, 'en').find((i) => i.codigo === 'dispositivo_sem_caixa')!;
    expect(pt.texto).toBe(PT_MEP029_ELETRICA.m58_dispositivo_sem_caixa);
    expect(en.texto).toBe(EN_MEP029_ELETRICA.m58_dispositivo_sem_caixa);
    expect(textoDoContador([en], 'en')).toBe('1 warning');
    expect(textoDoContador([], 'en')).toBe('No warnings');
    expect(rotuloGravidade('erro', 'en')).toBe('Errors');
  });

  it('as mensagens das ações e o texto dos comandos usam o dicionário', () => {
    expect(mensagemDeAtribuicao({ atribuidos: 0, ignorados: 0 })).toBe(PT_MEP029_ELETRICA.m52_atribuicao_nenhum);
    expect(mensagemDeAtribuicao({ atribuidos: 2, ignorados: 0 }, 'en')).toBe('2 point(s) assigned.');
    const c = projeto();
    const id = 'C1';
    const comCircuito = { ...c, circuitosEletricos: { [id]: { id, nome: 'C1', tipo: 'iluminacao' as const, tensao: 127, cor: '#000', pontos: [{ componenteId: 't1', potenciaVA: 100 }] } } };
    expect(textoDaPintura(comCircuito, id)).toContain('Pintando C1: 1 ponto, 100 VA');
    expect(textoDaPintura(comCircuito, id, 'en')).toContain('Painting C1: 1 point, 100 VA');
    expect(opcoesDeQuadro(c)[0]).toEqual({ valor: '', rotulo: 'Sem quadro' });
    expect(opcoesDeQuadro(c, 'en')[0]).toEqual({ valor: '', rotulo: 'No panel' });
  });

  it('a seção Comandos traduz o tipo e as contagens', () => {
    const cmd: ComandoEletrico = { id: 'k1', interruptorId: 'i1', luminariaIds: ['l1', 'l2'], tipo: 'paralelo', interruptoresExtras: ['i2'] };
    expect(textoDoComando(cmd, 'en')).toBe('Two-way (2 points): 2 switch(es), 2 luminaire(s)');
  });

  it('a aba Conferir renderiza no idioma ativo', () => {
    const itens = [{ codigo: 'dispositivo_sem_caixa', gravidade: 'aviso' as const, elementId: 't1', texto: 'x' }];
    useI18n.getInitialState().lang = 'en';
    useI18n.setState({ lang: 'en' });
    const h = renderToStaticMarkup(createElement(ConferirEletricaView, { itens, reverificar: () => undefined }));
    expect(h).toContain('Recheck');
    expect(h).toContain('Go to');
    expect(h).toContain('Warnings (1)');
    expect(h).toContain('Limits editable in Project notes.');
    useI18n.getInitialState().lang = 'pt';
    useI18n.setState({ lang: 'pt' });
    const p = renderToStaticMarkup(createElement(ConferirEletricaView, { itens, reverificar: () => undefined }));
    expect(p).toContain('Reverificar');
    expect(p).toContain('Ir para');
    expect(p).toContain('Limites editáveis em Notas de projeto.');
  });
});
