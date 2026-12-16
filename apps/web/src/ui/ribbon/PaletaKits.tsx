import { useState, type ReactElement } from 'react';
import type { Id } from '@hestia/model';
import { definirAplicadorDeKit } from '@hestia/tools';
import { editor, useProject } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Alternar, Aviso, Botao, Dica, Lista, Secao } from '../kit/index.ts';
import { aplicarKitNoAmbiente, ambientePreferido, ambientesDoNivel, kitsDaPaleta, opcoesDaFerramentaKit, resumoDoKit, temLigadorDeRede } from './kitAmbiente.ts';

/**
 * Aba "Kits" da paleta de aparelhos (ficha M45): escolhe o kit e o ambiente do nível ativo, mostra quantos itens couberam e os avisos antes
 * de aplicar, gira o kit de 90 em 90° e aplica numa transação (1 Ctrl+Z). Kit nunca traz ponto elétrico. "Ligar à rede" só aparece com
 * o ligador da M13 registrado e vem desligado.
 */
export function PaletaKits({ aoAplicar }: { aoAplicar: () => void }): ReactElement {
  const { t: tr } = useT();
  const p = useProject();
  const levelId = useUi((s) => s.levelId);
  const selecao = useUi((s) => s.selection);
  const kits = kitsDaPaleta();
  const ambientes = ambientesDoNivel(p, levelId);
  const [kitId, setKitId] = useState<string>(kits[0]?.id ?? '');
  const [escolhido, setAmbiente] = useState<Id | null>(null);
  const [giros, setGiros] = useState(0);
  const [ligar, setLigar] = useState(false);
  const kit = kits.find((k) => k.id === kitId);
  const ambienteId = escolhido !== null && ambientes.some((r) => r.id === escolhido) ? escolhido : ambientePreferido(p, levelId, selecao);
  if (!kit) return <Aviso nivel="aviso">{tr('m45_sem_kits')}</Aviso>;
  if (ambienteId === null) return <Aviso nivel="aviso">{tr('m45_sem_ambiente')}</Aviso>;
  const resumo = resumoDoKit(p, kit, ambienteId, { giros });
  const aplicar = (): void => {
    const r = aplicarKitNoAmbiente(editor.store, kit, ambienteId, { giros }, ligar);
    useUi.setState({ status: { key: 'm45_status_aplicado', args: { n: r.criados.length, kit: kit.nome } }, selection: r.criados });
    aoAplicar();
  };
  /** Modo "clicar no ambiente": fecha a paleta e deixa a ferramenta Componente aplicar o kit no ambiente sob o cursor, com prévia e R. */
  const clicarNaPlanta = (): void => {
    definirAplicadorDeKit((k, idDoAmbiente, quartos, religar) => aplicarKitNoAmbiente(editor.store, k, idDoAmbiente, { giros: quartos }, religar).criados);
    // Sair da ferramenta anterior primeiro: ela limpa as opções do kit ao ser trocada (não pode apagar as que vamos usar agora).
    editor.setTool('select');
    useUi.setState((s) => ({ options: { ...s.options, ...opcoesDaFerramentaKit(kit, { giros, ligar }) } }));
    aoAplicar();
    editor.setTool('component');
  };
  return (
    <div data-aba="kits">
      <Secao titulo={tr('m45_kit')}>
        <Lista value={kitId} ariaLabel={tr('m45_kit')} opcoes={kits.map((k) => ({ valor: k.id, rotulo: k.nome }))} onChange={setKitId} />
      </Secao>
      <Secao titulo={tr('m45_ambiente')}>
        <Lista value={ambienteId} ariaLabel={tr('m45_ambiente')} opcoes={ambientes.map((r) => ({ valor: r.id, rotulo: `${r.number} ${r.name}`.trim() }))} onChange={setAmbiente} />
      </Secao>
      <Dica>{tr('m45_resumo', { n: resumo.couberam, total: resumo.total })}</Dica>
      {resumo.avisos.map((a) => <Aviso key={`${a.codigo}-${a.indice ?? 'k'}`} nivel="aviso">{a.mensagem}</Aviso>)}
      {temLigadorDeRede() ? <Alternar checked={ligar} onChange={setLigar}>{tr('m45_ligar_rede')}</Alternar> : null}
      <Dica>{tr('m45_sem_eletrico')}</Dica>
      <div className="apar-ultimo">
        <Botao onClick={() => setGiros((g) => (g + 1) % 4)}>{tr('m45_girar')}</Botao>
        <Botao variante="primary" disabled={!resumo.ok} onClick={aplicar}>{tr('m45_aplicar')}</Botao>
      </div>
      <Secao titulo={tr('m45_na_planta')}>
        <Dica>{tr('m45_clicar_dica')}</Dica>
        <Botao disabled={ambientes.length === 0} onClick={clicarNaPlanta}>{tr('m45_clicar_ambiente')}</Botao>
      </Secao>
    </div>
  );
}
