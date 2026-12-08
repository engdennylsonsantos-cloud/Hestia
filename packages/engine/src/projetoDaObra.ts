import type { Project } from '@hestia/model';
import { FORA_DA_RESOLUCAO } from './resolveLevels.ts';

/*
 * Projeto "da obra" para os resultados que não dependem de componentes (família paramétrica: tubos, conexões, móveis de catálogo).
 * A geometria dos níveis (paredes, pisos, lajes, junções, quantidades) vem do kernel Rust e fica em memória por OBJETO de projeto; como cada edição
 * troca o objeto, colocar um tubo (que não mexe em parede nem em piso) refazia a consulta de todos os níveis desenhados: ~17 ms por nível e por
 * clique no projeto de teste da fase 5 (900 componentes).
 *
 * `projetoParaGeometriaDoNivel(p)` devolve um projeto ANTERIOR quando `p` só difere dele em componentes (nenhum outro elemento e nenhum outro
 * campo do projeto mudou, por identidade): o resultado do nível é o mesmo e a memória por objeto o encontra. Sem projeto anterior equivalente, devolve o
 * próprio `p`, que passa a ser uma referência (guarda-se as últimas oito). Nenhum código de resolução de nível lê componentes (conferido por busca em `packages/engine/src`).
 */

/**
 * Projetos de referência recentes (o mais novo primeiro). Mais de um porque a junção com parceiras (`resolveParceiras.ts`) pede o nível de projetos
 * sintéticos (parede promovida de outro nível), que entram aqui entre dois projetos reais; com uma só referência eles a trocavam a cada consulta.
 */
const REFERENCIAS_GUARDADAS = 8;
const referencias: Project[] = [];
const DECIDIDO = new WeakMap<Project, Project>();

/** `b` difere de `a` só em componentes (adicionados, removidos ou trocados)? Compara por identidade: o projeto é imutável e compartilha estrutura. */
export function difereSoEmComponentes(a: Project, b: Project): boolean {
  if (a === b) return true;
  const ca = a as unknown as Record<string, unknown>;
  const cb = b as unknown as Record<string, unknown>;
  const chaves = new Set([...Object.keys(ca), ...Object.keys(cb)]);
  // Fora da conta as chaves que a resolução de nível não lê (`nextOrder`, que sobe a cada elemento novo, `views`, `sheets`...): as mesmas de `resolveLevels.ts`.
  for (const k of chaves) if (!FORA_DA_RESOLUCAO.has(k) && ca[k] !== cb[k]) return false;
  const ea = a.elements;
  const eb = b.elements;
  for (const id in eb) {
    const y = eb[id]!;
    const x = ea[id];
    if (x === y) continue;
    if (y.kind !== 'component' || (x !== undefined && x.kind !== 'component')) return false;
  }
  for (const id in ea) if (!(id in eb) && ea[id]!.kind !== 'component') return false;
  return true;
}

export function projetoParaGeometriaDoNivel(p: Project): Project {
  const feito = DECIDIDO.get(p);
  if (feito) return feito;
  const achada = referencias.find((r) => difereSoEmComponentes(r, p));
  const r = achada ?? p;
  if (achada) referencias.splice(referencias.indexOf(achada), 1);
  referencias.unshift(r);
  if (referencias.length > REFERENCIAS_GUARDADAS) referencias.length = REFERENCIAS_GUARDADAS;
  DECIDIDO.set(p, r);
  return r;
}
