/** Ícone de cada disciplina embutida no navegador e na faixa; as criadas no projeto usam o ícone de equipamento (dado, não regra). */
const ICONE_DA_DISCIPLINA: Readonly<Record<string, string>> = {
  arquitetura: 'plan',
  estrutura: 'column',
  hidrossanitario: 'mepAguaFria',
  eletrico: 'mepEletrico',
  hvac: 'mepHvac',
};

export const ICONE_DISCIPLINA_DO_PROJETO = 'mepEquipamento';

export const iconeDaDisciplina = (id: string): string => ICONE_DA_DISCIPLINA[id] ?? ICONE_DISCIPLINA_DO_PROJETO;
