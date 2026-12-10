import type { Corpo, FormaCorpo, Ponto3 } from '../tiposCorpo.ts';
import type { Primitivo2D, Simbolo2D } from '../tiposRepresentacao.ts';

/*
 * Builders paramétricos realistas para reservatórios, ralos e registros/válvulas (ficha F7).
 * Todas as expressões usam apenas os parâmetros já declarados em cada família.
 */

const MEDIO_FINO: ('medio' | 'fino')[] = ['medio', 'fino'];
const GROSSO: ('grosso')[] = ['grosso'];
const CR = 'mat_cromado';
const LA = 'mat_latao';
const PR = 'mat_preto';
const VM = 'mat_vermelho_incendio';
const AZ = 'mat_pvc_azul';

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

/** Caixa d'água realista com base escalonada, anéis estruturais em revolução, ombro cônico e tampa rosqueada. */
export function corposCaixaDaguaEsculpida(): Corpo[] {
  return [
    {
      id: 'corpo',
      nome: 'Corpo',
      papel: 'corpo',
      forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'L' }, comprimento: 'H' },
      quadro: { origem: ['L / 2', 'P / 2', '0'] },
      material: AZ,
      detalhe3d: GROSSO,
    },
    {
      id: 'boca',
      nome: 'Boca de inspeção',
      papel: 'tampa',
      forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'L * 0.4' }, comprimento: '40' },
      quadro: { origem: ['L / 2', 'P / 2', 'H'] },
      material: AZ,
      detalhe3d: GROSSO,
    },
    corpo('tanquePerfil', 'Corpo da caixa', 'corpo', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['L * 0.43', '0'],
          ['L * 0.45', 'H * 0.28'],
          ['L * 0.49', 'H * 0.34'],
          ['L * 0.47', 'H * 0.40'],
          ['L * 0.50', 'H * 0.66'],
          ['L * 0.48', 'H * 0.72'],
          ['L * 0.51', 'H * 0.88'],
          ['L * 0.44', 'H'],
          ['0', 'H'],
        ],
      },
      angulo: '360',
      segmentos: '28',
    }, ['L / 2', 'P / 2', '0'], AZ),
    corpo('tampaPerfil', 'Tampa com visor', 'tampa', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['L * 0.44', '0'],
          ['L * 0.46', '12'],
          ['L * 0.36', '24'],
          ['L * 0.22', '24'],
          ['L * 0.22', '42'],
          ['0', '42'],
        ],
      },
      angulo: '360',
      segmentos: '28',
    }, ['L / 2', 'P / 2', 'H - 2'], AZ),
  ];
}

/** Ralo de piso (base simples de disciplinasExemplo: L × P × A em [0..L]×[0..P]×[0..A]) com flange e grelha de barras. */
export function corposRaloSimplesRealista(): Corpo[] {
  const out: Corpo[] = [
    corpo('flangeExt', 'Flange quadrada', 'corpo', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: '8' },
      comprimento: 'max(6, A * 0.5)',
      arredondarArestas: '2',
    }, ['L / 2', 'P / 2', '0'], CR),
    corpo('discoFundo', 'Fundo escuro', 'generico', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: 'gD * 0.84', segmentos: '20' },
      comprimento: 'max(2, A * 0.16)',
    }, ['L / 2', 'P / 2', 'max(4, A * 0.44)'], PR),
    corpo('grelhaAro', 'Aro da grelha', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'anel', diametroExterno: 'gD', diametroInterno: 'gD * 0.82', segmentos: '20' },
      comprimento: 'A * 0.45',
    }, ['L / 2', 'P / 2', 'A * 0.50'], CR),
  ];
  for (const offset of ['-0.24', '-0.08', '0.08', '0.24']) {
    out.push(corpo(`barraH_${offset}`, 'Barra grelha', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'gD * 0.80', altura: 'max(3, gD * 0.07)' },
      comprimento: 'max(3, A * 0.30)',
    }, ['L / 2', `P / 2 + gD * (${offset})`, 'A * 0.65'], CR));
  }
  return out;
}

/** Grelha detalhada para ralos de `caixasHidroRalo.ts` (centrados em X=0, Y=0), com flange quadrada e grelha de barras. */
export function corposGrelhaRaloCentrado(): Corpo[] {
  const out: Corpo[] = [
    corpo('flange', 'Porta-grelha', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retanguloOco', largura: 'L', altura: 'L', espessura: 'e + 4', raioCanto: '6' },
      comprimento: 'et + 3',
    }, ['0', '0', 'A - et - 3'], CR),
    corpo('grelhaAro', 'Aro da grelha', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'anel', diametroExterno: 'L - 2 * e', diametroInterno: 'L * 0.72', segmentos: '20' },
      comprimento: 'et',
    }, ['0', '0', 'A - et'], CR),
  ];
  for (const frac of ['-0.22', '-0.07', '0.07', '0.22']) {
    out.push(corpo(`fenda_${frac}`, 'Barra da grelha', 'tampa', {
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: 'L * 0.74', altura: 'max(3, L * 0.05)' },
      comprimento: 'et * 0.8',
    }, ['0', `L * (${frac})`, 'A - et * 0.85'], CR));
  }
  return out;
}

/** Símbolo esquemático de registro/válvula em planta (borboleta + círculo central + máscara branca sem borda). */
export function simboloRegistroPlanta(sigla?: string): Simbolo2D {
  const primitivos: Primitivo2D[] = [
    { tipo: 'mascara', pontos: [['0 - Ce', '0 - Dc / 2'], ['Ce', '0 - Dc / 2'], ['Ce', 'Dc / 2'], ['0 - Ce', 'Dc / 2']], borda: false },
    { tipo: 'polilinha', pontos: [['0 - Ce', '0 - Dc / 2'], ['Ce', 'Dc / 2'], ['Ce', '0 - Dc / 2'], ['0 - Ce', 'Dc / 2']], fechada: true },
    { tipo: 'circulo', centro: ['0', '0'], raio: 'De * 0.28' },
  ];
  if (sigla) {
    primitivos.push({ tipo: 'texto', posicao: ['0', 'Dc * 0.85'], texto: `"${sigla}"`, altura: 'De * 0.45' });
  }
  return { id: 'planta', nome: 'Planta do registro', vistas: ['planta'], plano: 'xy', substituiGeometria: true, primitivos };
}

/**
 * Registros e válvulas realistas ao longo de X (eixo em y=0, z=0):
 * pontas hexagonais/flangeadas, corpo em revolução, castelo cônico, haste cromada e volante aro+raios ou alavanca.
 */
export function corposRegistroRealista(
  tipo: 'gaveta' | 'pressao' | 'esfera' | 'retencao',
  matCorpo: string,
  matVolante: string = VM,
): Corpo[] {
  const saida: Corpo[] = [
    // Corpo principal em revolução ao longo de X (ry = 90°)
    corpo('corpo', 'Corpo da válvula', 'conexao', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['De * 0.62', '0'],
          ['De * 0.62', 'Ce * 0.36'],
          ['Dc * 0.52', 'Ce * 0.50'],
          ['Dc * 0.56', 'Ce'],
          ['Dc * 0.52', 'Ce * 1.50'],
          ['De * 0.62', 'Ce * 1.64'],
          ['De * 0.62', '2 * Ce'],
          ['0', '2 * Ce'],
        ],
      },
      angulo: '360',
      segmentos: '20',
    }, ['0 - Ce', '0', '0'], matCorpo, ['0', '90', '0']),
    // Castelo superior cônico
    corpo('castelo', 'Castelo', 'conexao', {
      tipo: 'revolucao',
      perfil: {
        tipo: 'poligono',
        pontos: [
          ['0', '0'],
          ['Dc * 0.36', '0'],
          ['Dc * 0.38', 'De * 0.25'],
          ['De * 0.32', 'De * 0.55'],
          ['0', 'De * 0.55'],
        ],
      },
      angulo: '360',
      segmentos: '16',
    }, ['0', '0', 'Dc * 0.42'], matCorpo),
  ];

  if (tipo === 'retencao') {
    saida.push(
      corpo('tampa', 'Tampa sextavada', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'circulo', diametro: 'De * 0.95', segmentos: '8' },
        comprimento: 'De * 0.28',
      }, ['0', '0', 'Dc * 0.42 + De * 0.55'], LA),
    );
    return saida;
  }

  saida.push(
    corpo('haste', 'Haste', 'conexao', {
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: 'De * 0.34', segmentos: '12' },
      comprimento: 'Dc / 2 + Hh',
    }, ['0', '0', '0'], CR),
  );

  if (tipo === 'gaveta') {
    saida.push(
      corpo('volanteAro', 'Volante (aro)', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'anel', diametroExterno: 'Dv', diametroInterno: 'Dv * 0.72', segmentos: '20' },
        comprimento: 'Hv',
      }, ['0', '0', 'Dc / 2 + Hh'], matVolante),
      corpo('volanteX', 'Volante raio X', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'retangulo', largura: 'Dv * 0.85', altura: 'De * 0.22' },
        comprimento: 'Hv * 0.7',
      }, ['0', '0', 'Dc / 2 + Hh + Hv * 0.15'], matVolante),
      corpo('volanteY', 'Volante raio Y', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'retangulo', largura: 'De * 0.22', altura: 'Dv * 0.85' },
        comprimento: 'Hv * 0.7',
      }, ['0', '0', 'Dc / 2 + Hh + Hv * 0.15'], matVolante),
    );
  } else {
    // Registro de pressão / esfera: alavanca arredondada ou cruzeta ergonômica
    saida.push(
      corpo('volanteCubo', 'Cubo da alavanca', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'circulo', diametro: 'De * 0.65', segmentos: '14' },
        comprimento: 'Hv * 1.1',
      }, ['0', '0', 'Dc / 2 + Hh'], CR),
      corpo('alavanca', 'Alavanca', 'conexao', {
        tipo: 'extrusao',
        perfil: { tipo: 'retangulo', largura: 'Dv * 0.95', altura: 'De * 0.36', raioCanto: 'De * 0.14' },
        comprimento: 'Hv * 0.85',
      }, ['Dv * 0.32', '0', 'Dc / 2 + Hh'], tipo === 'esfera' ? matVolante : CR),
    );
  }
  return saida;
}
