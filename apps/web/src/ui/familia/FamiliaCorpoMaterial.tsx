import { APELIDOS_MATERIAL_CORPO, corDoMaterialInstalacao, MAPA_ACABAMENTOS, OPCOES_MATERIAL_CORPO, resolverMaterialVisualCorpo, type Corpo } from '@hestia/model';
import type { ReactElement } from 'react';
import { Lista, vars } from '../kit/index.ts';

/*
 * Seletor de material do corpo (ficha K3): lista de materiais de instalações e estrutura com amostra de cor. O campo de texto ao lado
 * continua aceitando o id de um parâmetro `material` ou de um material do projeto. Textos em português fixo, como a faixa do editor.
 */

/** Cor da amostra; sem cor conhecida, a classe CSS usa o cinza neutro do tema. */
const corDoVisual = (id: string): string | undefined => corDoMaterialInstalacao(id) ?? MAPA_ACABAMENTOS[id]?.cor;

export function FamiliaCorpoMaterial({ corpo, aplicar }: { corpo: Corpo; aplicar: (material: string | undefined) => void }): ReactElement {
  const atual = corpo.material ?? '';
  const ehOpcao = OPCOES_MATERIAL_CORPO.some((o) => o.apelido === atual);
  const visual = resolverMaterialVisualCorpo(atual === '' ? null : atual, {}, (id) => MAPA_ACABAMENTOS[id] !== undefined);
  return (
    <label className="fam-corpo-material">
      <span>Material do corpo</span>
      <span className="fam-corpo-amostra" aria-hidden style={vars({ '--cor': corDoVisual(APELIDOS_MATERIAL_CORPO[atual] ?? visual) })} />
      <Lista
        id={`fcn-${corpo.id}-material-lista`}
        ariaLabel="Material do corpo"
        value={ehOpcao ? atual : ''}
        opcoes={[
          { valor: '', rotulo: atual === '' ? '(sem material: cinza neutro)' : ehOpcao ? '(sem material)' : `(personalizado: ${atual})` },
          ...OPCOES_MATERIAL_CORPO.map((o) => ({ valor: o.apelido, rotulo: o.nome })),
        ]}
        onChange={(v) => aplicar(v === '' ? undefined : v)}
      />
    </label>
  );
}
