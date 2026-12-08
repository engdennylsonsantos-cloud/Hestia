import type { ReactElement } from 'react';
import { tipoDaFamiliaDeTubo } from '@hestia/engine';
import { useT } from '../editor/i18n.ts';
import { Lista } from './kit/index.ts';
import { Row } from './fields.tsx';
import { dnInicialDoSistema, sistemaDoTubo, sistemasComTipo, tuboPadraoDoSistema } from './tuboSistemaModelo.ts';

/**
 * Seletor "Sistema" no alto do painel do Tubo (ficha M31): escolher o sistema põe o tipo padrão dele e o DN com que começa; DN,
 * declividade e altura já ficam preenchidos. `atual` é a família de tubo escolhida; `onEscolher` recebe a família e o DN iniciais.
 */
export function TuboSistema({ atual, dnAtual, onEscolher }: { atual: string; dnAtual: number; onEscolher: (tuboId: string, dn: number) => void }): ReactElement {
  const { t } = useT();
  const sistemas = sistemasComTipo();
  const escolhido = sistemaDoTubo(atual);
  return (
    <Row label={t('m31_sistema')} htmlFor="place-tubo-sistema">
      <Lista
        id="place-tubo-sistema"
        value={escolhido}
        ariaLabel={t('m31_sistema')}
        opcoes={sistemas.map((s) => ({ valor: s.dominio, rotulo: t(s.rotulo) }))}
        onChange={(valor) => {
          const s = sistemas.find((x) => x.dominio === valor);
          const tubo = s ? tuboPadraoDoSistema(s.dominio) : undefined;
          if (!s || tubo === undefined) return;
          onEscolher(tubo, dnInicialDoSistema(s.dominio, tipoDaFamiliaDeTubo(tubo), dnAtual));
        }}
      />
    </Row>
  );
}
