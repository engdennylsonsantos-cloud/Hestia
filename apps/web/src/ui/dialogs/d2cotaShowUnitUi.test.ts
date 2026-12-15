import { describe, expect, it } from 'vitest';
import { formatDimValue } from './dimensionStyleModel.ts';
import { EN_DIALOGS_TYPES, ES_DIALOGS_TYPES, PT_DIALOGS_TYPES } from '../../editor/i18n/areas/dialogs-types.ts';

describe('mostrar unidade na interface das cotas', () => {
  it('a prévia mostra a unidade só quando showUnit está ligado', () => {
    expect(formatDimValue(3.25, { precision: 2, prefix: '', suffix: '', showUnit: true })).toBe('3,25 m');
    expect(formatDimValue(3.25, { precision: 2, prefix: '', suffix: '', showUnit: false })).toBe('3,25');
    expect(formatDimValue(3.25, { precision: 2, prefix: '', suffix: ' cm', showUnit: true })).toBe('3,25 cm');
  });

  it('o rótulo existe em português, inglês e espanhol', () => {
    expect(PT_DIALOGS_TYPES.dlt_fld_show_unit).toBe('Mostrar unidade');
    expect(EN_DIALOGS_TYPES.dlt_fld_show_unit).toBe('Show unit');
    expect(ES_DIALOGS_TYPES.dlt_fld_show_unit).toBe('Mostrar unidad');
  });
});
