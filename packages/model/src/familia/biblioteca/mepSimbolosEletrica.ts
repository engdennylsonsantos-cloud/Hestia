import type { Primitivo2D, Simbolo2D } from '../tiposRepresentacao.ts';

/*
 * Símbolos 2D convencionais de projeto elétrico para planta baixa (substituiGeometria: true).
 * Convenção dos dispositivos de parede: a face traseira junto à parede fica em `y = P` e a projeção para o ambiente
 * avança em `-Y`; o centro horizontal fica em `L / 2`.
 */

function mascaraCirculo(cx: string, cy: string, rExpr: string, borda: boolean): Primitivo2D {
  const pts: [string, string][] = [];
  for (let i = 0; i < 16; i++) {
    const a = (2 * Math.PI * i) / 16;
    const c = Math.cos(a).toFixed(4);
    const s = Math.sin(a).toFixed(4);
    pts.push([`(${cx}) + (${rExpr}) * ${c}`, `(${cy}) + (${rExpr}) * ${s}`]);
  }
  return { tipo: 'mascara', pontos: pts, borda };
}

function simboloEletricoPlanta(nome: string, primitivos: Primitivo2D[]): Simbolo2D {
  return {
    id: 'planta',
    nome,
    vistas: ['planta'],
    plano: 'xy',
    substituiGeometria: true,
    primitivos,
  };
}

/** Barra de encosto na parede (`y = P`) e haste entrando no ambiente até `y = P - haste`. */
function encostoParede(cx: string, larguraBarra: number, haste: number): Primitivo2D[] {
  const meia = Math.round(larguraBarra / 2);
  return [
    { tipo: 'linha', de: [`${cx} - ${meia}`, 'P'], ate: [`${cx} + ${meia}`, 'P'] },
    { tipo: 'linha', de: [cx, 'P'], ate: [cx, `P - ${haste}`] },
  ];
}

/** Triângulo esquemático de tomada na ponta da haste, opcionalmente hachurado por dentro (uso específico). */
function trianguloTomada(cx: string, yBase: number, largura: number, altura: number, hachurado: boolean): Primitivo2D[] {
  const meia = Math.round(largura / 2);
  const yPonta = yBase - altura;
  const pts: [string, string][] = [
    [`${cx} - ${meia}`, `P - ${Math.abs(yBase)}`],
    [`${cx} + ${meia}`, `P - ${Math.abs(yBase)}`],
    [cx, `P - ${Math.abs(yPonta)}`],
  ];
  const out: Primitivo2D[] = [{ tipo: 'mascara', pontos: pts, borda: true }];
  if (hachurado) {
    for (let k = 1; k <= 6; k++) {
      const t = k / 7;
      const dy = Math.round(Math.abs(yBase) + altura * t);
      const hw = Math.round(meia * (1 - t));
      if (hw < 4) continue;
      out.push({ tipo: 'linha', de: [`${cx} - ${hw}`, `P - ${dy}`], ate: [`${cx} + ${hw}`, `P - ${dy}`] });
    }
  }
  return out;
}

/** Símbolo esquemático de tomada simples (triângulo aberto) ou de uso específico (triângulo hachurado). */
export function simboloTomadaEsquematico(modo: 'simples' | 'especifica' = 'simples'): Simbolo2D {
  const nome = modo === 'especifica' ? 'Tomada de uso específico (planta)' : 'Tomada (planta)';
  return simboloEletricoPlanta(nome, [
    ...encostoParede('L / 2', 70, 45),
    ...trianguloTomada('L / 2', -45, 140, 125, modo === 'especifica'),
  ]);
}

/** Símbolo esquemático de tomada dupla: dois triângulos adjacentes ligados ao ponto na parede. */
export function simboloTomadaDuplaEsquematico(): Simbolo2D {
  return simboloEletricoPlanta('Tomada dupla (planta)', [
    { tipo: 'linha', de: ['L / 2 - 110', 'P'], ate: ['L / 2 + 110', 'P'] },
    { tipo: 'linha', de: ['L / 2 - 58', 'P'], ate: ['L / 2 - 58', 'P - 40'] },
    { tipo: 'linha', de: ['L / 2 + 58', 'P'], ate: ['L / 2 + 58', 'P - 40'] },
    ...trianguloTomada('(L / 2 - 58)', -40, 100, 115, false),
    ...trianguloTomada('(L / 2 + 58)', -40, 100, 115, false),
  ]);
}

/** Símbolo esquemático de interruptor simples ou paralelo (meio-círculo hachurado + duplo traço na alavanca). */
export function simboloInterruptorEsquematico(modo: 'simples' | 'paralelo' = 'simples'): Simbolo2D {
  const cy = 'P - 90';
  const r = 52;
  const primitivos: Primitivo2D[] = [
    ...encostoParede('L / 2', 66, 38),
    mascaraCirculo('L / 2', cy, String(r), false),
    { tipo: 'circulo', centro: ['L / 2', cy], raio: String(r) },
  ];
  if (modo === 'paralelo') {
    for (const dx of [-42, -32, -22, -12, -4]) {
      const chord = Math.round(Math.sqrt(Math.max(0, r * r - dx * dx)) * 0.94);
      primitivos.push({
        tipo: 'linha',
        de: [`L / 2 + (${dx})`, `${cy} - ${chord}`],
        ate: [`L / 2 + (${dx})`, `${cy} + ${chord}`],
      });
    }
  }
  // Haste diagonal de acionamento saindo a 45 graus para a sala com palheta na extremidade
  const bx = Math.round(r * Math.SQRT1_2);
  const tip = 104;
  primitivos.push(
    { tipo: 'linha', de: [`L / 2 + ${bx}`, `${cy} - ${bx}`], ate: [`L / 2 + ${tip}`, `${cy} - ${tip}`] },
    { tipo: 'linha', de: [`L / 2 + ${tip - 14}`, `${cy} - ${tip + 14}`], ate: [`L / 2 + ${tip + 14}`, `${cy} - ${tip - 14}`] },
  );
  if (modo === 'paralelo') {
    primitivos.push({
      tipo: 'linha',
      de: [`L / 2 + ${tip - 30}`, `${cy} - ${tip - 2}`],
      ate: [`L / 2 + ${tip - 2}`, `${cy} - ${tip - 30}`],
    });
  }
  return simboloEletricoPlanta(modo === 'paralelo' ? 'Interruptor paralelo (planta)' : 'Interruptor simples (planta)', primitivos);
}

/** Pontos esquemáticos de TV, dados, telefone e sensor de presença na parede. */
export function simboloPontoComunicacaoEsquematico(tipo: 'tv' | 'dados' | 'telefone' | 'sensor'): Simbolo2D {
  if (tipo === 'tv') {
    return simboloEletricoPlanta('Ponto de TV (planta)', [
      ...encostoParede('L / 2', 70, 35),
      {
        tipo: 'mascara',
        pontos: [['L / 2 - 70', 'P - 35'], ['L / 2 + 70', 'P - 35'], ['L / 2 + 70', 'P - 145'], ['L / 2 - 70', 'P - 145']],
        borda: true,
      },
      { tipo: 'linha', de: ['L / 2 - 36', 'P - 145'], ate: ['L / 2 - 58', 'P - 185'] },
      { tipo: 'linha', de: ['L / 2 + 36', 'P - 145'], ate: ['L / 2 + 58', 'P - 185'] },
      { tipo: 'texto', posicao: ['L / 2', 'P - 90'], texto: '"TV"', altura: '60' },
    ]);
  }
  if (tipo === 'dados') {
    return simboloEletricoPlanta('Ponto de dados (planta)', [
      ...encostoParede('L / 2', 70, 40),
      ...trianguloTomada('L / 2', -40, 140, 125, false),
      { tipo: 'linha', de: ['L / 2', 'P - 40'], ate: ['L / 2', 'P - 165'] },
      { tipo: 'texto', posicao: ['L / 2', 'P - 84'], texto: '"D"', altura: '56' },
    ]);
  }
  if (tipo === 'telefone') {
    return simboloEletricoPlanta('Ponto de telefone (planta)', [
      ...encostoParede('L / 2', 70, 40),
      ...trianguloTomada('L / 2', -40, 140, 125, false),
      { tipo: 'texto', posicao: ['L / 2', 'P - 84'], texto: '"T"', altura: '56' },
    ]);
  }
  // Sensor de presença de parede: semicírculo encostado na parede + arco de cobertura + sigla SP legível
  return simboloEletricoPlanta('Sensor de presença (planta)', [
    ...encostoParede('L / 2', 90, 0),
    {
      tipo: 'mascara',
      pontos: [['L / 2 - 60', 'P'], ['L / 2 + 60', 'P'], ['L / 2 + 50', 'P - 52'], ['L / 2', 'P - 72'], ['L / 2 - 50', 'P - 52']],
      borda: true,
    },
    { tipo: 'arco', centro: ['L / 2', 'P'], raio: '108', deGraus: '205', ateGraus: '335', tracejado: true },
    { tipo: 'texto', posicao: ['L / 2', 'P - 34'], texto: '"SP"', altura: '48' },
  ]);
}

/** Quadro de distribuição esquemático: retângulo com diagonal e meia-área hachurada. */
export function simboloQuadroEsquematico(): Simbolo2D {
  const primitivos: Primitivo2D[] = [
    { tipo: 'mascara', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], borda: true },
    { tipo: 'linha', de: ['0', '0'], ate: ['L', 'P'] },
  ];
  for (let k = 1; k <= 9; k++) {
    const f = (k / 10).toFixed(2);
    primitivos.push({ tipo: 'linha', de: [`L * ${f}`, '0'], ate: [`L * ${f}`, `P * ${f}`] });
  }
  return simboloEletricoPlanta('Quadro de distribuição (planta)', primitivos);
}

/** Caixas de embutir e passagem em planta com grafismo técnico convencional. */
export function simboloCaixaEsquematico(tipo: '4x2' | '4x4' | 'octogonal' | 'passagem'): Simbolo2D {
  if (tipo === '4x2') {
    return simboloEletricoPlanta('Caixa 4x2 (planta)', [
      { tipo: 'mascara', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], borda: true },
      { tipo: 'linha', de: ['0', '0'], ate: ['L', 'P'] },
      { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: '10' },
    ]);
  }
  if (tipo === '4x4') {
    return simboloEletricoPlanta('Caixa 4x4 (planta)', [
      { tipo: 'mascara', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], borda: true },
      { tipo: 'polilinha', pontos: [['8', '8'], ['L - 8', '8'], ['L - 8', 'P - 8'], ['8', 'P - 8']], fechada: true },
      { tipo: 'linha', de: ['0', '0'], ate: ['L', 'P'] },
      { tipo: 'linha', de: ['0', 'P'], ate: ['L', '0'] },
    ]);
  }
  if (tipo === 'octogonal') {
    const pts: [string, string][] = [];
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      pts.push([`L / 2 + (L * 0.46) * ${Math.cos(a).toFixed(4)}`, `P / 2 + (L * 0.46) * ${Math.sin(a).toFixed(4)}`]);
    }
    return simboloEletricoPlanta('Caixa octogonal (planta)', [
      { tipo: 'mascara', pontos: pts, borda: true },
      { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'L * 0.28' },
      { tipo: 'linha', de: ['L / 2 - L * 0.28', 'P / 2 - L * 0.28'], ate: ['L / 2 + L * 0.28', 'P / 2 + L * 0.28'] },
      { tipo: 'linha', de: ['L / 2 - L * 0.28', 'P / 2 + L * 0.28'], ate: ['L / 2 + L * 0.28', 'P / 2 - L * 0.28'] },
    ]);
  }
  return simboloEletricoPlanta('Caixa de passagem (planta)', [
    { tipo: 'mascara', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], borda: true },
    { tipo: 'polilinha', pontos: [['10', '10'], ['L - 10', '10'], ['L - 10', 'P - 10'], ['10', 'P - 10']], fechada: true },
    { tipo: 'linha', de: ['0', '0'], ate: ['L', 'P'] },
    { tipo: 'linha', de: ['0', 'P'], ate: ['L', '0'] },
    { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: '12' },
  ]);
}

/** Ponto de luz de teto esquemático: máscara circular, círculo, cruz interna e 8 raios externos. */
export function simboloLuminariaTetoEsquematico(): Simbolo2D {
  const cx = 'L / 2';
  const cy = 'P / 2';
  const r = 'min(L, P) * 0.28';
  const d = 'min(L, P) * 0.20';
  const primitivos: Primitivo2D[] = [
    mascaraCirculo(cx, cy, r, false),
    { tipo: 'circulo', centro: [cx, cy], raio: r },
    { tipo: 'linha', de: [`${cx} - ${d}`, `${cy} - ${d}`], ate: [`${cx} + ${d}`, `${cy} + ${d}`] },
    { tipo: 'linha', de: [`${cx} - ${d}`, `${cy} + ${d}`], ate: [`${cx} + ${d}`, `${cy} - ${d}`] },
  ];
  for (let k = 0; k < 8; k++) {
    const a = (Math.PI / 4) * k;
    const c = Math.cos(a).toFixed(4);
    const s = Math.sin(a).toFixed(4);
    primitivos.push({
      tipo: 'linha',
      de: [`${cx} + (min(L, P) * 0.33) * ${c}`, `${cy} + (min(L, P) * 0.33) * ${s}`],
      ate: [`${cx} + (min(L, P) * 0.48) * ${c}`, `${cy} + (min(L, P) * 0.48) * ${s}`],
    });
  }
  return simboloEletricoPlanta('Ponto de luz no teto (planta)', primitivos);
}
