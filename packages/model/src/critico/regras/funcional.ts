import type { Id } from '../../types.ts';
import type { Ambiente, Regra } from '../tipos.ts';
import { m1, nomeDe, porPavimento, problema, menorPercurso, vizinhos } from './util.ts';

const ZONA_RESERVADA = new Set(['sala', 'jantar', 'quarto', 'escritorio']);

export const GARAGEM_ISOLADA: Regra = {
  id: 'circ.garagem_isolada',
  familia: 'circulacao',
  titulo: 'Garagem sem ligação interna com a casa',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'garagem') && p.ambientes.some((a) => a.uso !== 'garagem')),
  verifica(ctx) {
    return porPavimento(ctx, (pav) => {
      const casa = pav.ambientes.filter((a) => a.uso !== 'garagem');
      if (casa.length === 0) return [];
      return pav.ambientes
        .filter((g) => g.uso === 'garagem')
        .filter((g) => !vizinhos(pav, g.id).some((v) => v.outro !== 'exterior' && v.via !== 'escada' && pav.ambientes.some((a) => a.id === v.outro && a.uso !== 'garagem')))
        .map((g) =>
          problema(GARAGEM_ISOLADA, pav, {
            ambienteIds: [g.id],
            mensagem: `${nomeDe(g)} não tem ligação interna com a casa: quem chega de carro, com compras ou sob chuva, precisa sair ao exterior para entrar.`,
            sugestao: 'Prever porta da garagem para a cozinha, a área de serviço ou um hall interno.',
          }),
        );
    });
  },
};

export const COZINHA_DISTANTE: Regra = {
  id: 'circ.cozinha_distante',
  familia: 'circulacao',
  titulo: 'Cozinha longe da garagem ou da entrada de serviço',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'cozinha')),
  verifica(ctx) {
    const max = ctx.perfil.circulacao.garagemCozinhaMax;
    return porPavimento(ctx, (pav) => {
      const out = [];
      for (const k of pav.ambientes.filter((a) => a.uso === 'cozinha')) {
        if (vizinhos(pav, k.id).some((v) => v.outro === 'exterior')) continue; // a própria cozinha tem saída
        const alvos: Ambiente[] = pav.ambientes.filter((a) => a.id !== k.id && (a.uso === 'garagem' || ((a.uso === 'servico' || a.uso === 'despensa') && vizinhos(pav, a.id).some((v) => v.outro === 'exterior'))));
        if (alvos.length === 0) continue;
        const r = menorPercurso(pav, [k.id], new Set<Id>(alvos.map((a) => a.id)));
        if (!r) continue;
        const nomes = r.caminho.map((id) => pav.ambientes.find((a) => a.id === id)).filter((a): a is Ambiente => !!a);
        const destino = nomes[nomes.length - 1]!;
        const cruza = nomes.slice(1, -1).filter((a) => ZONA_RESERVADA.has(a.uso));
        if (r.distancia <= max && cruza.length === 0) continue;
        out.push(
          problema(COZINHA_DISTANTE, pav, {
            ambienteIds: nomes.map((a) => a.id),
            mensagem: `${nomeDe(k)} fica a ${m1(r.distancia, 1)} de ${nomeDe(destino)}, a entrada de serviço mais próxima${cruza.length ? `, com o percurso passando por ${cruza.map(nomeDe).join(', ')}` : ''}: as compras e o lixo fazem caminho longo${cruza.length ? ' pela zona social ou íntima' : ''} (o perfil recomenda até ${m1(max, 0)}).`,
            sugestao: 'Aproximar a cozinha da garagem ou da entrada de serviço, ou abrir uma ligação direta que dispense atravessar a sala.',
            medido: r.distancia,
            recomendado: max,
          }),
        );
      }
      return out;
    });
  },
};

export const REGRAS_FUNCIONAIS: Regra[] = [GARAGEM_ISOLADA, COZINHA_DISTANTE];
