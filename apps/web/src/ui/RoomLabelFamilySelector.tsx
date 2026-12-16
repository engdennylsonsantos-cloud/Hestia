import type { ReactElement } from 'react';
import { Botao, Lista, type OpcaoSeletor } from './kit/index.ts';

/** Seletor da família do rótulo de ambiente (lista do kit + botão para editar os tipos). */
export function RoomLabelFamilySelector({ id, value, options, onChange, onEdit, editLabel }: { id: string; value: string; options: readonly OpcaoSeletor[]; onChange: (id: string) => void; onEdit: () => void; editLabel: string }): ReactElement {
  return (
    <span className="km-row-tight">
      <Lista id={id} value={value} opcoes={options} onChange={onChange} />
      <Botao variante="small" onClick={onEdit}>{editLabel}</Botao>
    </span>
  );
}
