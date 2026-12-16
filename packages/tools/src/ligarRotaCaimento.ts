import type { PontoTubo } from './tuboGeometria.ts';

/**
 * Aplica a declividade (%) à rota ortogonal mantendo as duas pontas nas cotas das portas. Cada trecho HORIZONTAL desce (ou sobe) exatamente
 * `declividade` % da sua distância em planta; os trechos VERTICAIS absorvem o resto do desnível entre as portas. Assim nenhum trecho de
 * esgoto nasce horizontal (0 %) e o escoamento acompanha o sentido origem→destino. Se a rota não tem trecho vertical, entra um num vértice
 * (ou no meio do trecho reto) para acomodar o desnível que sobra, sem mexer nas direções das portas.
 */
export function caimentoDaRota(pts: readonly PontoTubo[], declividade: number): PontoTubo[] {
  const primeiro = pts[0];
  const ultimo = pts[pts.length - 1];
  if (!primeiro || !ultimo || pts.length < 2 || declividade === 0) return [...pts];
  interface Segmento { fim: PontoTubo; h: number; dz: number; v: number; vertical: boolean }
  const segmentos: Segmento[] = [];
  for (let i = 1; i < pts.length; i++) {
    const ant = pts[i - 1]!;
    const q = pts[i]!;
    const h = Math.hypot(q.xyz[0] - ant.xyz[0], q.xyz[1] - ant.xyz[1]);
    const dz = q.xyz[2] - ant.xyz[2];
    segmentos.push({ fim: q, h, dz, v: Math.abs(dz), vertical: h < 1e-9 });
  }
  const horizontalTotal = segmentos.reduce((s, seg) => s + seg.h, 0);
  // Rota totalmente vertical: não há declividade a aplicar (o diagnóstico ignora trecho sem distância em planta).
  if (horizontalTotal < 1e-9) return [...pts];
  const caimento = (declividade / 100) * horizontalTotal;
  const verticalNecessario = (ultimo.xyz[2] - primeiro.xyz[2]) - caimento;
  const verticais = segmentos.filter((seg) => seg.vertical);
  const somaVertical = verticais.reduce((s, seg) => s + seg.v, 0);
  let correcaoFinal = 0;
  if (verticais.length === 0 || somaVertical < 1e-9) {
    if (Math.abs(verticalNecessario) >= 0.12) {
      // Desnível suficiente para uma mudança de cota de verdade: entra no primeiro vértice (ou no meio do trecho reto) para preservar as
      // direções das duas portas.
      if (segmentos.length > 1) {
        const referencia = pts[1]!;
        segmentos.splice(1, 0, { fim: { ...referencia, alvo: null }, h: 0, dz: verticalNecessario, v: Math.abs(verticalNecessario), vertical: true });
      } else {
        const seg = segmentos[0]!;
        const mx = (primeiro.xyz[0] + ultimo.xyz[0]) / 2;
        const my = (primeiro.xyz[1] + ultimo.xyz[1]) / 2;
        const meio: PontoTubo = { xyz: [mx, my, 0], alvo: null };
        segmentos.splice(0, 1,
          { fim: meio, h: seg.h / 2, dz: 0, v: 0, vertical: false },
          { fim: { ...meio, xyz: [mx, my, 0] }, h: 0, dz: verticalNecessario, v: Math.abs(verticalNecessario), vertical: true },
          { fim: seg.fim, h: seg.h / 2, dz: 0, v: 0, vertical: false },
        );
      }
    } else if (Math.abs(verticalNecessario) > 1e-9) {
      // Desnível pequeno demais para uma mudança de cota: a sobra vai para o último trecho horizontal, sem criar um joelho que não cabe.
      correcaoFinal = verticalNecessario;
    }
  } else {
    // O desnível residual vai para o MAIOR trecho vertical; os demais mantêm o comprimento para não criar mudanças de cota minúsculas.
    const maior = verticais.reduce((a, b) => (b.v > a.v ? b : a));
    maior.dz = maior.dz - caimento;
  }
  let ultimoHorizontal = -1;
  segmentos.forEach((seg, i) => { if (!seg.vertical) ultimoHorizontal = i; });
  const out: PontoTubo[] = [{ ...primeiro }];
  let z = primeiro.xyz[2];
  segmentos.forEach((seg, i) => {
    const dz = seg.vertical ? seg.dz : caimento * (seg.h / horizontalTotal) + (i === ultimoHorizontal ? correcaoFinal : 0);
    z += dz;
    // Trecho vertical fica exatamente no eixo do ponto anterior (sem resíduo de ponto flutuante que viraria "100 %" no diagnóstico).
    const anterior = out[out.length - 1]!;
    const x = seg.vertical ? anterior.xyz[0] : seg.fim.xyz[0];
    const y = seg.vertical ? anterior.xyz[1] : seg.fim.xyz[1];
    out.push({ ...seg.fim, xyz: [x, y, z] as PontoTubo['xyz'] });
  });
  const ultimoOut = out[out.length - 1];
  if (ultimoOut) out[out.length - 1] = { ...ultimoOut, xyz: [ultimoOut.xyz[0], ultimoOut.xyz[1], ultimo.xyz[2]] };
  return out;
}
