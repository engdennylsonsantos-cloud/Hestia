import type { Ambiente, PavimentoAnalisavel, Regra } from '../tipos.ts';
import { nomeDe, porPavimento, problema, unidadesDoPavimento, vizinhos } from './util.ts';

const direto = (v: { via: string }): boolean => v.via !== 'escada';

export const BANHO_COZINHA_JANTAR: Regra = {
  id: 'priv.banho_cozinha_jantar',
  familia: 'privacidade',
  titulo: 'Banho ou lavabo abrindo para cozinha ou sala de jantar',
  nivelPadrao: 'grave',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'banho' || a.uso === 'lavabo')),
  verifica(ctx) {
    return porPavimento(ctx, (pav) => {
      const out = [];
      for (const b of pav.ambientes.filter((a) => a.uso === 'banho' || a.uso === 'lavabo')) {
        for (const v of vizinhos(pav, b.id)) {
          if (v.outro === 'exterior' || !direto(v)) continue;
          const o = pav.ambientes.find((x) => x.id === v.outro);
          if (!o || (o.uso !== 'cozinha' && o.uso !== 'jantar')) continue;
          out.push(
            problema(BANHO_COZINHA_JANTAR, pav, {
              nivel: o.uso === 'cozinha' ? 'grave' : 'importante',
              ambienteIds: [b.id, o.id],
              elementoIds: v.aberturaId ? [v.aberturaId] : [],
              mensagem: `${nomeDe(b)} abre direto para ${nomeDe(o)}: odores, ruído e falta de privacidade junto de onde se prepara e se faz a refeição.`,
              sugestao: 'Reposicionar a porta para um corredor, hall ou antecâmara, ou criar um pequeno vestíbulo de transição.',
            }),
          );
        }
      }
      return out;
    });
  },
};

const USOS_PRIVADOS = new Set(['banho', 'lavabo', 'closet']);

export const QUARTO_PASSAGEM: Regra = {
  id: 'priv.quarto_passagem',
  familia: 'privacidade',
  titulo: 'Quarto acessado só através de outro quarto ou da cozinha',
  nivelPadrao: 'grave',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'quarto')),
  verifica(ctx) {
    return porPavimento(ctx, (pav) => {
      const out = [];
      for (const q of pav.ambientes.filter((a) => a.uso === 'quarto')) {
        const vs = vizinhos(pav, q.id).filter((v) => direto(v));
        const acessos: Ambiente[] = [];
        let exterior = false;
        for (const v of vs) {
          if (v.outro === 'exterior') {
            exterior = true;
            continue;
          }
          const o = pav.ambientes.find((x) => x.id === v.outro);
          if (o && !USOS_PRIVADOS.has(o.uso)) acessos.push(o);
        }
        if (exterior || acessos.length === 0) continue;
        const soPassagem = acessos.every((o) => o.uso === 'quarto' || o.uso === 'cozinha');
        if (!soPassagem) continue;
        out.push(
          problema(QUARTO_PASSAGEM, pav, {
            ambienteIds: [q.id, ...acessos.map((o) => o.id)],
            mensagem: `${nomeDe(q)} só é acessado ${acessos.some((o) => o.uso === 'cozinha') ? 'pela cozinha' : 'por outro quarto'} (${acessos.map(nomeDe).join(', ')}): sem acesso independente, sem privacidade.`,
            sugestao: 'Dar ao quarto acesso próprio a partir de corredor ou hall; o quarto não deve ser passagem.',
          }),
        );
      }
      return out;
    });
  },
};

const SOCIAIS = new Set(['sala', 'jantar', 'varanda']);

export const SERVICO_PELO_SOCIAL: Regra = {
  id: 'priv.servico_social',
  familia: 'privacidade',
  titulo: 'Serviço passando pela zona social',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'servico' || a.uso === 'despensa')),
  verifica(ctx) {
    return porPavimento(ctx, (pav: PavimentoAnalisavel) => {
      const out = [];
      for (const s of pav.ambientes.filter((a) => a.uso === 'servico')) {
        const vs = vizinhos(pav, s.id);
        if (vs.length === 0 || vs.some((v) => v.outro === 'exterior')) continue;
        const outros = vs.map((v) => pav.ambientes.find((x) => x.id === v.outro)).filter((o): o is Ambiente => !!o);
        const sociais = outros.filter((o) => SOCIAIS.has(o.uso));
        if (sociais.length === 0 || sociais.length !== outros.length) continue;
        out.push(
          problema(SERVICO_PELO_SOCIAL, pav, {
            ambienteIds: [s.id, ...sociais.map((o) => o.id)],
            mensagem: `${nomeDe(s)} só se liga ao resto da casa pela zona social (${sociais.map(nomeDe).join(', ')}) e não tem acesso externo: roupa, lixo e atividade de serviço cruzam a sala.`,
            sugestao: 'Ligar o serviço à cozinha ou a um corredor de serviço e prever saída para a área externa.',
          }),
        );
      }
      return out;
    });
  },
};

export const ENTRADA_INTIMA: Regra = {
  id: 'priv.entrada_intima',
  familia: 'privacidade',
  titulo: 'Entrada principal abrindo na zona íntima',
  nivelPadrao: 'grave',
  aplica: (c) => c.planta.entradaPrincipal !== null,
  verifica(ctx) {
    const e = ctx.planta.entradaPrincipal;
    if (!e) return [];
    const pav = ctx.planta.pavimentos.find((p) => p.id === e.pavimentoId);
    const a = pav?.ambientes.find((x) => x.id === e.ambienteId);
    if (!pav || !a) return [];
    if (a.zona !== 'intima' && a.uso !== 'banho') return [];
    return [
      problema(ENTRADA_INTIMA, pav, {
        ambienteIds: [a.id],
        elementoIds: [e.aberturaId],
        mensagem: `A entrada principal abre direto em ${nomeDe(a)}, ambiente íntimo: a visita entra na intimidade da casa sem passar pelo social.`,
        sugestao: 'Prever hall de entrada que leve ao social; o íntimo deve ser alcançado depois dele.',
      }),
    ];
  },
};


export const UNIDADE_SEM_ACESSO_COMUM: Regra = {
  id: 'priv.unidade_sem_acesso_comum',
  familia: 'privacidade',
  titulo: 'Unidade sem acesso pela circulação comum',
  nivelPadrao: 'grave',
  aplica: (c) => c.planta.pavimentos.some((p) => unidadesDoPavimento(p).length >= 2 || (p.ambientes.some((a) => a.comum) && unidadesDoPavimento(p).length >= 1)),
  verifica(ctx) {
    return porPavimento(ctx, (pav) => {
      const unidades = unidadesDoPavimento(pav);
      const comuns = pav.ambientes.filter((a) => a.comum);
      if (unidades.length < 2 && comuns.length === 0) return [];
      const out = [];
      for (const u of unidades) {
        const ids = new Set(u.map((a) => a.id));
        const naRua = pav.conexoes.some((c) => c.b === 'exterior' && ids.has(c.a));
        const chegaAoComum = pav.conexoes.some((c) => c.via !== 'escada' && ((ids.has(c.a) && comuns.some((k) => k.id === c.b)) || (ids.has(c.b) && comuns.some((k) => k.id === c.a))));
        if (chegaAoComum || naRua) continue;
        const nomes = u
          .filter((a) => a.uso !== 'banho' && a.uso !== 'lavabo')
          .slice(0, 3)
          .map(nomeDe)
          .join(', ');
        out.push(
          problema(UNIDADE_SEM_ACESSO_COMUM, pav, {
            ambienteIds: u.map((a) => a.id),
            mensagem:
              comuns.length === 0
                ? `A unidade com ${nomes} não tem acesso por circulação comum: o pavimento não tem hall nem circulação coletiva, e a unidade não abre para o exterior.`
                : `A unidade com ${nomes} não tem porta de entrada para a circulação comum (${comuns.map(nomeDe).join(', ')}): seus moradores só chegam a ela passando por outra unidade ou não chegam.`,
            sugestao: 'Prever porta de entrada da unidade abrindo para o hall ou corredor comum, que leve à escada e aos elevadores.',
          }),
        );
      }
      return out;
    });
  },
};

export const BANHO_VISIVEL: Regra = {
  id: 'priv.banho_a_vista',
  familia: 'privacidade',
  titulo: 'Porta de banho ou lavabo à vista da entrada ou da sala',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'banho' || a.uso === 'lavabo')),
  verifica(ctx) {
    const entrada = ctx.planta.entradaPrincipal;
    return porPavimento(ctx, (pav) => {
      const out = [];
      for (const b of pav.ambientes.filter((a) => a.uso === 'banho' || a.uso === 'lavabo')) {
        for (const v of vizinhos(pav, b.id)) {
          if (v.outro === 'exterior' || v.via !== 'porta') continue;
          const o = pav.ambientes.find((x) => x.id === v.outro);
          if (!o) continue;
          const ehEntrada = !!entrada && entrada.ambienteId === o.id && entrada.pavimentoId === pav.id;
          if (!ehEntrada && o.uso !== 'sala' && o.uso !== 'jantar') continue;
          // banho de suíte aberto no próprio quarto não passa por aqui (o vizinho é o quarto)
          out.push(
            problema(BANHO_VISIVEL, pav, {
              ambienteIds: [b.id, o.id],
              elementoIds: v.aberturaId ? [v.aberturaId] : [],
              mensagem: `A porta de ${nomeDe(b)} abre para ${nomeDe(o)}${ehEntrada ? ', onde fica a entrada principal' : ''}: o sanitário fica à vista de quem chega e de quem está ${o.uso === 'jantar' ? 'à mesa' : 'na sala'}.`,
              sugestao: 'Deslocar a porta para um corredor ou criar uma antecâmara/vestíbulo, ou virar a porta para fora do eixo de visão da entrada.',
            }),
          );
        }
      }
      return out;
    });
  },
};

export const REGRAS_PRIVACIDADE: Regra[] = [BANHO_COZINHA_JANTAR, QUARTO_PASSAGEM, SERVICO_PELO_SOCIAL, ENTRADA_INTIMA, UNIDADE_SEM_ACESSO_COMUM, BANHO_VISIVEL];
