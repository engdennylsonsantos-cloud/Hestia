/*
 * Ids genéricos da linha elétrica: as famílias, o tipo de tubulação e os itens de catálogo deixaram de levar nome de empresa. Projetos
 * salvos com os ids antigos são reescritos na abertura (chaves e valores, em qualquer profundidade). Idempotente e sem novo esquema.
 */

const PREFIXOS: ReadonlyArray<readonly [string, string]> = [['fam_krona_eletrica_', 'fam_eletrica_']];

const EXATOS: Readonly<Record<string, string>> = {
  fam_tigre_tigreflex_amarelo: 'fam_eletroduto_corrugado_amarelo',
  fam_tigre_tigreflex_reforcado: 'fam_eletroduto_corrugado_reforcado',
  krona_eletroduto_pvc: 'eletroduto_pvc_rigido',
  tigreflex_corrugado: 'eletroduto_corrugado',
  tigreflex_corrugado_reforcado: 'eletroduto_corrugado_reforcado',
};

/** Id novo para um id antigo; o mesmo texto quando não é um id antigo. */
export function idEletricaGenerico(id: string): string {
  const exato = EXATOS[id];
  if (exato !== undefined) return exato;
  for (const [de, para] of PREFIXOS) if (id.startsWith(de)) return para + id.slice(de.length);
  return id;
}

const ehObjetoSimples = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

function reescrever(v: unknown): { valor: unknown; mudou: boolean } {
  if (typeof v === 'string') {
    const novo = idEletricaGenerico(v);
    return { valor: novo, mudou: novo !== v };
  }
  if (Array.isArray(v)) {
    let mudou = false;
    const out = v.map((x) => {
      const r = reescrever(x);
      mudou ||= r.mudou;
      return r.valor;
    });
    return { valor: mudou ? out : v, mudou };
  }
  if (ehObjetoSimples(v)) {
    let mudou = false;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const r = reescrever(x);
      const nk = idEletricaGenerico(k);
      mudou ||= r.mudou || nk !== k;
      out[nk] = r.valor;
    }
    return { valor: mudou ? out : v, mudou };
  }
  return { valor: v, mudou: false };
}

/** Projeto (JSON cru) com os ids antigos da linha elétrica trocados pelos genéricos. */
export function migrarIdsEletrica<T extends Record<string, unknown>>(projeto: T): T {
  return reescrever(projeto).valor as T;
}
