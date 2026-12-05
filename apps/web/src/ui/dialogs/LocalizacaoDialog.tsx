import { useState, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { useT } from '../../editor/i18n.ts';
import { Aviso, Botao, CampoNumero, CampoTexto, Dica, LinhaCampo, Lista, Rodape, Secao, Segmentado } from '../kit/index.ts';
import { Dialog } from './Dialog.tsx';
import {
  aplicarLocalizacao,
  definirTipo,
  editarFuso,
  editarGeo,
  editarUtm,
  formDaLocalizacao,
  formMudou,
  formatarGraus,
  parseGraus,
  problemaDoForm,
  type FormLocalizacao,
  type TipoCoordenada,
} from './localizacaoForm.ts';
import { fecharLocalizacao, useLocalizacaoAberta } from './localizacaoAberta.ts';

/** Rótulo curto do fuso: `UTC−3`, `UTC+0`, `UTC+5,5`. */
function rotuloUtc(horas: number): string {
  if (!Number.isFinite(horas)) return '—';
  const absoluto = String(Math.abs(horas)).replace('.', ',');
  return `UTC${horas < 0 ? '−' : '+'}${absoluto}`;
}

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
  const [f, setF] = useState<FormLocalizacao>(() => formDaLocalizacao(p));
  const [erro, setErro] = useState<string | null>(null);
  const alterar = (fn: (a: FormLocalizacao) => FormLocalizacao): void => {
    setF(fn);
    setErro(null);
  };
  const mude = (patch: Partial<FormLocalizacao>): void => alterar((a) => ({ ...a, ...patch }));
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
            <Botao
              onClick={() => {
                setF(formDaLocalizacao({}));
                setErro(null);
              }}
            >
              {t('ui_loc_zerar')}
            </Botao>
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
      <LinhaCampo rotulo={t('ui_loc_norte_verdadeiro')} id="loc-nv">
        {(id) => <CampoNumero id={id} suffix="°" decimals={4} value={f.norteGraus} onCommit={(v) => mude({ norteGraus: v })} />}
      </LinhaCampo>
      <LinhaCampo rotulo={t('ui_loc_sistema')} id="loc-sis">
        {(id) => <CampoTexto id={id} value={f.sistema} placeholder={t('ui_loc_sistema_ex')} onCommit={(v) => mude({ sistema: v })} />}
      </LinhaCampo>
      <Dica>{t('ui_loc_ajuda')}</Dica>
      {problema ? <Aviso nivel="erro">{problema}</Aviso> : null}
    </Dialog>
  );
}
