import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { useT, fmtNum } from '../../editor/i18n.ts';
import { formatQuantity, unitsOf } from '@hestia/model';
import { Aviso, Botao, CampoNumero, CampoTexto, Dica, LinhaCampo, Lista, Rodape, Secao, Segmentado } from '../kit/index.ts';
import { Dialog } from './Dialog.tsx';
import {
  aplicarLocalizacao,
  azimuteDaParede,
  convergenciaDaLocalizacao,
  definirTipo,
  editarFuso,
  editarGeo,
  editarUtm,
  formDaLocalizacao,
  formMudou,
  formatarGraus,
  norteDeAzimuteDaParede,
  norteQuadriculaDeVerdadeiro,
  norteVerdadeiroDeAngulo,
  paredesDoNivel,
  parseGraus,
  problemaDoForm,
  rotuloUtc,
  type FormLocalizacao,
  type ModoNorte,
  type TipoCoordenada,
} from './localizacaoForm.ts';
import { fecharLocalizacao, nortePendenteDaLocalizacao, useLocalizacaoAberta } from './localizacaoAberta.ts';

/**
 * Diálogo "Localização" (aba Gerenciar › Gerenciar projeto): coordenadas UTM ou geográficas, altitude da cota
 * zero, norte verdadeiro (graus), fuso horário e sistema de referência. Aplicar grava `setLocalizacao` (um passo
 * de desfazer). A lógica está em `localizacaoForm.ts`.
 */
export function LocalizacaoDialog(): ReactElement | null {
  return useLocalizacaoAberta() ? <LocalizacaoCorpo /> : null;
}

function LocalizacaoCorpo(): ReactElement {
  const { t, lang } = useT();
  const p = useProject();
  const levelId = useUi((s) => s.levelId);
  const paredes = useMemo(() => paredesDoNivel(p, levelId), [p, levelId]);
  const [f, setF] = useState<FormLocalizacao>(() => {
    const base = formDaLocalizacao(p);
    const pendente = nortePendenteDaLocalizacao();
    return pendente === null ? base : { ...base, norteGraus: pendente };
  });
  const [erro, setErro] = useState<string | null>(null);
  const [modoNorte, setModoNorte] = useState<ModoNorte>('verdadeiro');
  const [anguloNorte, setAnguloNorte] = useState(f.norteGraus);
  const [paredeId, setParedeId] = useState('');
  const [azimuteParede, setAzimuteParede] = useState(0);
  const convergencia = convergenciaDaLocalizacao(f);
  const paredeSel = paredes.find((w) => w.id === paredeId) ?? null;
  const alterar = (fn: (a: FormLocalizacao) => FormLocalizacao): void => {
    setF(fn);
    setErro(null);
  };
  const mude = (patch: Partial<FormLocalizacao>): void => alterar((a) => ({ ...a, ...patch }));
  const definirAnguloNorte = (valor: number): void => {
    setAnguloNorte(valor);
    alterar((a) => ({ ...a, norteGraus: norteVerdadeiroDeAngulo(valor, modoNorte, convergencia) }));
  };
  const trocarModoNorte = (modo: ModoNorte): void => {
    setModoNorte(modo);
    if (modo === 'verdadeiro') {
      setAnguloNorte(f.norteGraus);
      return;
    }
    if (modo === 'quadricula') {
      if (convergencia !== null) setAnguloNorte(norteQuadriculaDeVerdadeiro(f.norteGraus, convergencia));
      return;
    }
    const parede = paredeSel ?? paredes[0];
    if (parede) {
      const azimute = azimuteDaParede(parede, f.norteGraus);
      setParedeId(parede.id);
      setAzimuteParede(azimute);
      setAnguloNorte(azimute);
    }
  };
  const escolherParede = (id: string): void => {
    setParedeId(id);
    const parede = paredes.find((w) => w.id === id);
    if (!parede) return;
    const azimute = azimuteDaParede(parede, f.norteGraus);
    setAzimuteParede(azimute);
    setAnguloNorte(azimute);
  };
  const definirAzimuteParede = (valor: number): void => {
    setAzimuteParede(valor);
    setAnguloNorte(valor);
    if (paredeSel) alterar((a) => ({ ...a, norteGraus: norteDeAzimuteDaParede(paredeSel, valor) }));
  };
  // Mudou a longitude/zona com o modo quadrícula: o norte verdadeiro acompanha a convergência nova.
  useEffect(() => {
    if (modoNorte !== 'quadricula') return;
    alterar((a) => ({ ...a, norteGraus: norteVerdadeiroDeAngulo(anguloNorte, 'quadricula', convergencia) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convergencia, modoNorte]);
  const lerGeo = (eixo: 'latitude' | 'longitude', texto: string): void => {
    const valor = parseGraus(texto);
    if (valor === null) {
      setErro(t('ui_loc_erro_gms'));
      return;
    }
    alterar((a) => editarGeo(a, eixo === 'latitude' ? { latitude: valor } : { longitude: valor }));
  };
  const problema = problemaDoForm(f, lang) ?? erro;
  const aplicar = (): void => {
    const r = aplicarLocalizacao(editor.store, f, t('ui_loc_rotulo_undo'), lang);
    if (r) {
      setErro(r);
      return;
    }
    fecharLocalizacao();
    useUi.setState({ status: { key: 'ui_loc_status' } });
  };
  return (
    <Dialog
      title={t('ui_loc_titulo')}
      sub={t('ui_loc_sub')}
      onClose={fecharLocalizacao}
      onSubmit={aplicar}
      footer={
        <Rodape
          esquerda={
            <>
              <Botao
                onClick={() => {
                  setF(formDaLocalizacao({}));
                  setErro(null);
                }}
              >
                {t('ui_loc_zerar')}
              </Botao>
              <Botao onClick={() => { fecharLocalizacao(); editor.setTool('defineNorth'); }}>
                {t('ui_loc_definir_na_planta')}
              </Botao>
            </>
          }
          onCancelar={fecharLocalizacao}
          onAplicar={aplicar}
          aplicarDesabilitado={problema !== null || !formMudou(f, p)}
        />
      }
    >
      <Secao titulo={t('ui_loc_coordenadas')}>
        <LinhaCampo rotulo={t('ui_loc_tipo')}>
          <Segmentado<TipoCoordenada>
            ariaLabel={t('ui_loc_tipo')}
            value={f.tipo}
            onChange={(tipo) => alterar((a) => definirTipo(a, tipo))}
            opcoes={[
              { valor: 'utm', rotulo: t('ui_loc_tipo_utm') },
              { valor: 'geo', rotulo: t('ui_loc_tipo_geo') },
            ]}
          />
        </LinhaCampo>
        {f.tipo === 'utm' ? (
          <>
            <LinhaCampo rotulo={t('ui_loc_leste')} id="loc-e">
              {(id) => (
                <CampoNumero
                  id={id}
                  quantity="length"
                  value={f.origemE}
                  onCommit={(v) => alterar((a) => editarUtm(a, { origemE: v }))}
                />
              )}
            </LinhaCampo>
            <LinhaCampo rotulo={t('ui_loc_norte')} id="loc-n">
              {(id) => (
                <CampoNumero
                  id={id}
                  quantity="length"
                  value={f.origemN}
                  onCommit={(v) => alterar((a) => editarUtm(a, { origemN: v }))}
                />
              )}
            </LinhaCampo>
            <LinhaCampo rotulo={t('ui_loc_zona')} id="loc-zona">
              {(id) => (
                <CampoNumero
                  id={id}
                  decimals={0}
                  value={f.utmZona}
                  onCommit={(v) => alterar((a) => editarUtm(a, { utmZona: v }))}
                />
              )}
            </LinhaCampo>
            <LinhaCampo rotulo={t('ui_loc_hemisferio')} id="loc-hemi">
              {(id) => (
                <Lista
                  id={id}
                  value={f.hemisferio}
                  ariaLabel={t('ui_loc_hemisferio')}
                  opcoes={[
                    { valor: 'N', rotulo: t('ui_loc_hemi_n') },
                    { valor: 'S', rotulo: t('ui_loc_hemi_s') },
                  ]}
                  onChange={(v) => alterar((a) => editarUtm(a, { hemisferio: v === 'N' ? 'N' : 'S' }))}
                />
              )}
            </LinhaCampo>
            <Dica>{`${t('ui_loc_datum')}: ${t('ui_loc_datum_sirgas')}`}</Dica>
          </>
        ) : (
          <>
            <LinhaCampo rotulo={t('ui_loc_latitude')} id="loc-lat">
              {(id) => (
                <CampoTexto
                  id={id}
                  value={f.latitude === null ? '' : formatarGraus(f.latitude)}
                  placeholder={t('ui_loc_lat_ex')}
                  onCommit={(texto) => lerGeo('latitude', texto)}
                />
              )}
            </LinhaCampo>
            <LinhaCampo rotulo={t('ui_loc_longitude')} id="loc-lon">
              {(id) => (
                <CampoTexto
                  id={id}
                  value={f.longitude === null ? '' : formatarGraus(f.longitude)}
                  placeholder={t('ui_loc_lon_ex')}
                  onCommit={(texto) => lerGeo('longitude', texto)}
                />
              )}
            </LinhaCampo>
            <Dica>{t('ui_loc_ajuda_geo')}</Dica>
            <Dica>{`${t('ui_loc_datum')}: ${t('ui_loc_datum_sirgas')}`}</Dica>
          </>
        )}
        <LinhaCampo
          rotulo={t('ui_loc_fuso')}
          id="loc-fuso"
          dica={t(f.fusoManual ? 'ui_loc_fuso_dica_manual' : 'ui_loc_fuso_dica_auto', { fuso: rotuloUtc(f.fusoHoras) })}
        >
          {(id) => (
            <CampoNumero
              id={id}
              decimals={2}
              value={f.fusoHoras}
              onCommit={(v) => alterar((a) => editarFuso(a, v))}
            />
          )}
        </LinhaCampo>
      </Secao>
      <LinhaCampo rotulo={t('ui_loc_cota_zero')} id="loc-z">
        {(id) => <CampoNumero id={id} quantity="length" value={f.cotaZero} onCommit={(v) => mude({ cotaZero: v })} />}
      </LinhaCampo>
      <Secao titulo={t('ui_loc_norte_bloco')}>
        <LinhaCampo rotulo={t('ui_loc_norte_referencia')}>
          <Segmentado<ModoNorte>
            ariaLabel={t('ui_loc_norte_referencia')}
            value={modoNorte}
            onChange={trocarModoNorte}
            opcoes={[
              { valor: 'verdadeiro', rotulo: t('ui_loc_norte_ref_verdadeiro') },
              { valor: 'quadricula', rotulo: t('ui_loc_norte_ref_quadricula') },
              { valor: 'parede', rotulo: t('ui_loc_norte_ref_parede') },
            ]}
          />
        </LinhaCampo>
        {modoNorte === 'parede' ? (
          <>
            <LinhaCampo rotulo={t('ui_loc_norte_parede')} id="loc-nv-parede">
              {(id) =>
                paredes.length === 0 ? (
                  <Dica>{t('ui_loc_norte_parede_vazia')}</Dica>
                ) : (
                  <Lista
                    id={id}
                    value={paredeId}
                    ariaLabel={t('ui_loc_norte_parede')}
                    opcoes={paredes.map((w) => ({
                      valor: w.id,
                      rotulo: t('ui_loc_norte_parede_opcao', {
                        nome: w.nome,
                        comprimento: formatQuantity(unitsOf(p), 'length', w.comprimento),
                      }),
                    }))}
                    onChange={escolherParede}
                  />
                )
              }
            </LinhaCampo>
            <LinhaCampo rotulo={t('ui_loc_norte_azimute')} id="loc-nv-azimute">
              {(id) => <CampoNumero id={id} suffix="°" decimals={4} value={azimuteParede} onCommit={definirAzimuteParede} />}
            </LinhaCampo>
            <Dica>{t('ui_loc_norte_parede_dica')}</Dica>
          </>
        ) : (
          <LinhaCampo rotulo={t('ui_loc_norte_angulo')} id="loc-nv">
            {(id) => <CampoNumero id={id} suffix="°" decimals={4} value={anguloNorte} onCommit={definirAnguloNorte} />}
          </LinhaCampo>
        )}
        {modoNorte === 'quadricula' ? (
          <Dica>
            {convergencia === null
              ? t('ui_loc_norte_sem_utm')
              : t('ui_loc_norte_convergencia', { graus: fmtNum(convergencia, 4, lang) })}
          </Dica>
        ) : null}
        <Dica>{t('ui_loc_norte_calculado', { graus: fmtNum(f.norteGraus, 4, lang) })}</Dica>
      </Secao>
      <LinhaCampo rotulo={t('ui_loc_sistema')} id="loc-sis">
        {(id) => <CampoTexto id={id} value={f.sistema} placeholder={t('ui_loc_sistema_ex')} onCommit={(v) => mude({ sistema: v })} />}
      </LinhaCampo>
      <Dica>{t('ui_loc_ajuda')}</Dica>
      {problema ? <Aviso nivel="erro">{problema}</Aviso> : null}
    </Dialog>
  );
}
