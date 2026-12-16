import type { Corpo, FormaCorpo, Ponto3 } from '../tiposCorpo.ts';

/*
 * Builders paramétricos realistas para equipamentos de incêndio e iluminação de emergência (ficha F7).
 * Todas as expressões usam apenas os parâmetros já declarados em cada família.
 */

const MEDIO_FINO: ('medio' | 'fino')[] = ['medio', 'fino'];
const VM = 'mat_vermelho_incendio';
const LA = 'mat_latao';
const CR = 'mat_cromado';
const PR = 'mat_preto';
const EL = 'mat_eletro';
const VI = 'mat_vidro';
const FACE: Ponto3 = ['-90', '0', '0'];

function corpo(id: string, nome: string, papel: Corpo['papel'], forma: FormaCorpo, origem: Ponto3, material: string, rotacao?: Ponto3, vazio = false): Corpo {
  return {
    id,
    nome,
    papel,
    forma,
    quadro: { origem, ...(rotacao ? { rotacao } : {}) },
    material,
    ...(vazio ? { vazio: true } : {}),
    detalhe3d: MEDIO_FINO,
  };
}

/** Extintor de incêndio realista: base protetora, cilindro em revolução com cúpula, válvula latão, gatilho, manômetro, mangueira em varredura e bico. */
export function corposExtintorRealista(ehCo2 = false): Corpo[] {
  const zH = 'hBase + H - 105';
  const saida: Corpo[] = [
    corpo('baseProtetora', 'Saia de apoio', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: 'D * 1.04', segmentos: '20' },
      comprimento: '18',
    }, ['D / 2', 'D / 2', 'hBase'], PR),
    corpo('cilindroPerfil', 'Cilindro com cúpula', 'corpo', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['D * 0.5', '0'],
          ['D * 0.5', 'H - 175'],
          ['D * 0.45', 'H - 138'],
          ['D * 0.30', 'H - 112'],
          ['D * 0.16', 'H - 100'],
          ['0', 'H - 100'],
        ],
      },
      angulo: '360',
      segmentos: '24',
    }, ['D / 2', 'D / 2', 'hBase + 10'], VM),
    corpo('valvula', 'Válvula', 'conexao', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [['0', '0'], ['18', '0'], ['18', '28'], ['14', '46'], ['0', '46']],
      },
      angulo: '360',
      segmentos: '16',
    }, ['D / 2', 'D / 2', zH], LA),
    corpo('alcaSup', 'Alça superior', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: '78', altura: '14', raioCanto: '4' },
      comprimento: '12',
    }, ['D / 2 + 24', 'D / 2', `(${zH}) + 42`], PR),
    corpo('gatilhoInf', 'Cabo inferior', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: '72', altura: '12', raioCanto: '4' },
      comprimento: '10',
    }, ['D / 2 + 22', 'D / 2', `(${zH}) + 24`], LA),
    corpo('manometro', 'Manômetro', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '30', segmentos: '14' },
      comprimento: '14',
    }, ['D / 2 - 14', 'D / 2 - 14', `(${zH}) + 28`], CR, ['-90', '0', '0']),
    corpo('mangueira', 'Mangueira', 'tubo', {
      tipo: 'varredura',
      perfil: { tipo: 'circulo', diametro: '16', segmentos: '10' },
      caminho: {
        pontos: [
          ['D / 2 - 18', 'D / 2', `(${zH}) + 26`],
          ['0', 'D / 2', `(${zH}) + 26`],
          ['0', 'D / 2', 'hBase + 120'],
        ],
        raios: ['28'],
        segmentosPorCurva: '6',
      },
    }, ['0', '0', '0'], PR),
  ];

  if (ehCo2) {
    saida.push(corpo('difusorCo2', 'Difusor cônico CO2', 'conexao', {
      tipo: 'transicao',
      perfilA: { tipo: 'circulo', diametro: '24', segmentos: '12' },
      perfilB: { tipo: 'circulo', diametro: '74', segmentos: '16' },
      comprimento: '130',
    }, ['0', 'D / 2', 'hBase + 125'], PR, ['180', '0', '0']));
  } else {
    saida.push(corpo('bico', 'Esguicho', 'conexao', {
      tipo: 'transicao',
      perfilA: { tipo: 'circulo', diametro: '20', segmentos: '12' },
      perfilB: { tipo: 'circulo', diametro: '32', segmentos: '12' },
      comprimento: '55',
    }, ['0', 'D / 2', 'hBase + 125'], PR, ['180', '0', '0']));
  }
  return saida;
}

/** Abrigo de hidrante ou mangotinho de parede com moldura vermelha, visor de vidro, trinco e interior detalhado. */
export function corposAbrigoHidranteRealista(mangotinho: boolean): Corpo[] {
  const out: Corpo[] = [
    corpo('gabinete', 'Caixa metálica', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L - 20', altura: 'A - 20', raioCanto: '4' },
      comprimento: 'P - 10',
    }, ['L / 2', '10', 'hInst + A / 2'], VM, FACE),
    corpo('moldura', 'Moldura da porta', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retanguloOco', largura: 'L', altura: 'A', espessura: '38', raioCanto: '8' },
      comprimento: '16',
      arredondarArestas: '3',
    }, ['L / 2', '-6', 'hInst + A / 2'], VM, FACE),
    corpo('visor', 'Visor de vidro', 'visor', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L * 0.56', altura: 'A * 0.52', raioCanto: '6' },
      comprimento: '6',
    }, ['L / 2', '-4', 'hInst + A * 0.54'], VI, FACE),
    corpo('puxador', 'Fecho', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: '16', altura: '68', raioCanto: '4' },
      comprimento: '12',
    }, ['L * 0.88', '-12', 'hInst + A * 0.5'], CR, FACE),
  ];
  if (mangotinho) {
    out.push(corpo('carretelDisco', 'Carretel', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: 'min(L, A) * 0.62', segmentos: '20' },
      comprimento: '45',
    }, ['L / 2', 'P * 0.45', 'hInst + A * 0.48'], VM, FACE));
  } else {
    out.push(corpo('mangueiraRolo', 'Mangueira aduchada', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'anel', diametroExterno: 'min(L, A) * 0.52', diametroInterno: 'min(L, A) * 0.24', segmentos: '20' },
      comprimento: '65',
    }, ['L * 0.44', 'P * 0.42', 'hInst + A * 0.34'], EL, FACE));
    out.push(corpo('registroAng', 'Registro globo angular', 'conexao', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '85', segmentos: '16' },
      comprimento: '45',
    }, ['L * 0.72', 'P * 0.45', 'hInst + A * 0.72'], LA, FACE));
  }
  return out;
}

/** Registro de recalque em caixa de passeio no piso, com tampa articulada estriada e boca de conexão interna. */
export function corposRecalqueRealista(): Corpo[] {
  return [
    corpo('caixaRecalque', 'Caixa de alvenaria/ferro', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L - 30', altura: 'P - 30', raioCanto: '8' },
      comprimento: 'A - 25',
    }, ['L / 2', 'P / 2', '0'], PR),
    corpo('aroTampa', 'Aro superior', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: '10' },
      comprimento: '25',
      arredondarArestas: '4',
    }, ['L / 2', 'P / 2', 'A - 25'], VM),
    corpo('tampaCentro', 'Tampa de inspeção', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L * 0.78', altura: 'P * 0.78', raioCanto: '6' },
      comprimento: '8',
    }, ['L / 2', 'P / 2', 'A - 4'], PR),
  ];
}

/** Detector de fumaça/temperatura de teto com cúpula cônica escalonada, aletas e LED indicador. */
export function corposDetectorRealista(): Corpo[] {
  return [
    corpo('corpo', 'Corpo do detector', 'corpo', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['L * 0.26', '0'],
          ['L * 0.38', 'A * 0.22'],
          ['L * 0.38', 'A * 0.50'],
          ['L * 0.5', 'A * 0.65'],
          ['L * 0.5', 'A'],
          ['0', 'A'],
        ],
      },
      angulo: '360',
      segmentos: '24',
    }, ['L / 2', 'P / 2', 'hInst'], EL),
    corpo('anelAletas', 'Grade de entrada', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'anel', diametroExterno: 'L * 0.80', diametroInterno: 'L * 0.68', segmentos: '20' },
      comprimento: 'A * 0.22',
    }, ['L / 2', 'P / 2', 'hInst + A * 0.26'], PR),
    corpo('led', 'Indicador LED', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '8', segmentos: '8' },
      comprimento: '4',
    }, ['L * 0.72', 'P / 2', 'hInst + A * 0.52'], VM),
  ];
}

/** Bloco autônomo de iluminação de emergência com gabinete chanfrado e dois faróis orientáveis. */
export function corposBlocoEmergenciaRealista(): Corpo[] {
  return [
    corpo('gabinete', 'Gabinete', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L', altura: 'A', raioCanto: '8' },
      comprimento: 'P',
      arredondarArestas: '4',
    }, ['L / 2', '0', 'hInst + A / 2'], EL, FACE),
    corpo('farolEsq', 'Farol esquerdo', 'tampa', {
      tipo: 'revolucao',
      perfil: { tipo: 'poligono', pontos: [['0', '0'], ['22', '0'], ['28', '18'], ['28', '28'], ['0', '28']] },
      angulo: '360',
      segmentos: '16',
    }, ['L * 0.22', '-6', 'hInst + A + 8'], EL, ['-75', '0', '0']),
    corpo('farolDir', 'Farol direito', 'tampa', {
      tipo: 'revolucao',
      perfil: { tipo: 'poligono', pontos: [['0', '0'], ['22', '0'], ['28', '18'], ['28', '28'], ['0', '28']] },
      angulo: '360',
      segmentos: '16',
    }, ['L * 0.78', '-6', 'hInst + A + 8'], EL, ['-75', '0', '0']),
    corpo('lenteEsq', 'Lente esquerda', 'visor', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '50', segmentos: '16' },
      comprimento: '4',
    }, ['L * 0.22', '-16', 'hInst + A + 4'], VI, ['-75', '0', '0']),
    corpo('lenteDir', 'Lente direita', 'visor', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '50', segmentos: '16' },
      comprimento: '4',
    }, ['L * 0.78', '-16', 'hInst + A + 4'], VI, ['-75', '0', '0']),
  ];
}

/** Acionador manual / avisador / central de alarme com moldura vermelha, botoeira central e visor. */
export function corposAlarmeParedeRealista(ehCentral = false): Corpo[] {
  return [
    corpo('caixa', 'Caixa de alarme', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L', altura: 'A', raioCanto: '8' },
      comprimento: 'P',
      arredondarArestas: '4',
    }, ['L / 2', '0', 'hInst + A / 2'], VM, FACE),
    corpo('frenteElemento', ehCentral ? 'Painel visor' : 'Botoeira frontal', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L * 0.62', altura: 'A * 0.56', raioCanto: '4' },
      comprimento: '8',
    }, ['L / 2', '-5', 'hInst + A / 2'], ehCentral ? VI : EL, FACE),
  ];
}
