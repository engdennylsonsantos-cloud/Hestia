import { useEffect, useState, type ReactElement } from 'react';
import { renderOf } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { renderHabilitado } from '../../editor/recursos.ts';
import { abrirGaleriaRender } from '../../editor/renderView.ts';
import { activateView } from '../../editor/viewTabActions.ts';
import {
  BLENDER_DOWNLOAD_URL,
  blenderPickExecutableHost,
  blenderPickOutputDirHost,
  blenderRenderCancelHost,
  blenderRenderPollHost,
  blenderRenderStartHost,
  blenderStatusHost,
  emDesktopBlender,
  prepararRequisicaoBlender,
  type BlenderJobSnapshot,
  type BlenderStatusHost,
} from '../../render/blender/hostBlender.ts';
import { portaRenderDoDesktop } from '../../render/portaTauri.ts';
import { RESOLUTIONS, resolutionPresetOf } from '../render/panel/limits.ts';
import { Aviso, Botao, CampoNumero, CampoTexto, Dica, LinhaCampo, Lista, Rodape } from '../kit/index.ts';
import { Dialog } from './Dialog.tsx';
import { fecharBlenderRender, useBlenderRenderAberto } from './blenderRenderAberto.ts';

/** Dialogo "Renderizar com Blender" (0.2.8): configura resolucao/amostras/pasta e acompanha o Cycles. */
export function BlenderRenderDialog(): ReactElement | null {
  const aberto = useBlenderRenderAberto();
  if (!aberto || !renderHabilitado()) return null;
  return <BlenderRenderCorpo />;
}

const PHASE_KEYS: Record<string, Parameters<ReturnType<typeof useT>['t']>[0]> = {
  exporting: 'render.blender.phase.exporting',
  importing: 'render.blender.phase.importing',
  configuring: 'render.blender.phase.configuring',
  rendering: 'render.blender.phase.rendering',
  saving: 'render.blender.phase.saving',
  done: 'render.blender.phase.done',
  cancelled: 'render.blender.phase.cancelled',
  error: 'render.blender.phase.error',
};

function BlenderRenderCorpo(): ReactElement {
  const { t } = useT();
  const project = editor.project;
  const desktop = emDesktopBlender();
  const outDefaults = renderOf(project).output;

  const [width, setWidth] = useState<number>(() => Math.max(64, Math.min(8192, outDefaults.width || 1280)));
  const [height, setHeight] = useState<number>(() => Math.max(64, Math.min(8192, outDefaults.height || 720)));
  const [samples, setSamples] = useState<number>(() =>
    outDefaults.samples > 0 ? Math.min(65536, outDefaults.samples) : 64,
  );
  const [format, setFormat] = useState<'PNG' | 'EXR'>(() =>
    outDefaults.formats.includes('exr') && !outDefaults.formats.includes('png') ? 'EXR' : 'PNG',
  );
  const [outputDir, setOutputDir] = useState<string>(() => outDefaults.dir ?? '');
  const [status, setStatus] = useState<BlenderStatusHost | null>(null);
  const [job, setJob] = useState<BlenderJobSnapshot | null>(null);
  const [exportando, setExportando] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    void blenderStatusHost()
      .then((st) => {
        if (ativo) setStatus(st);
      })
      .catch(() => {
        if (ativo) {
          setStatus({ available: false, source: 'missing', path: null, version: null, downloadUrl: BLENDER_DOWNLOAD_URL });
        }
      });
    if (!outDefaults.dir) {
      void portaRenderDoDesktop()
        .pastaCapturas?.(editor.pastaDoProjetoParaRender())
        .then((dir) => {
          if (ativo && dir) setOutputDir((atual) => (atual === '' ? dir : atual));
        })
        .catch(() => undefined);
    }
    return () => {
      ativo = false;
    };
  }, [outDefaults.dir]);

  const rodando = exportando || job?.status === 'running';

  useEffect(() => {
    if (job?.status !== 'running') return;
    let ativo = true;
    const timer = globalThis.setInterval(() => {
      void blenderRenderPollHost()
        .then((snap) => {
          if (ativo) setJob(snap);
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      ativo = false;
      globalThis.clearInterval(timer);
    };
  }, [job?.status]);

  const fechar = (): void => {
    fecharBlenderRender();
  };

  const escolherExecutavel = async (): Promise<void> => {
    setErroLocal(null);
    try {
      const picked = await blenderPickExecutableHost();
      if (picked) {
        const st = await blenderStatusHost();
        setStatus(st);
      }
    } catch (e) {
      setErroLocal(e instanceof Error ? e.message : String(e));
    }
  };

  const escolherPasta = async (): Promise<void> => {
    setErroLocal(null);
    try {
      const picked = await blenderPickOutputDirHost();
      if (picked) setOutputDir(picked);
    } catch (e) {
      setErroLocal(e instanceof Error ? e.message : String(e));
    }
  };

  const iniciar = async (): Promise<void> => {
    setErroLocal(null);
    setExportando(true);
    setJob({
      jobId: 0,
      status: 'running',
      phase: 'exporting',
      fraction: 0.02,
      sample: 0,
      totalSamples: samples,
      elapsedMs: 0,
      outputPath: null,
      outputDir: outputDir || null,
      fileName: null,
      error: null,
      downloadUrl: null,
    });
    try {
      const req = await prepararRequisicaoBlender(project, {
        width,
        height,
        samples,
        format,
        outputDir: outputDir.trim() || undefined,
        projeto: editor.pastaDoProjetoParaRender(),
      });
      const started = await blenderRenderStartHost(req);
      setJob(started);
    } catch (e) {
      setJob(null);
      setErroLocal(e instanceof Error ? e.message : String(e));
    } finally {
      setExportando(false);
    }
  };

  const cancelar = async (): Promise<void> => {
    try {
      const snap = await blenderRenderCancelHost();
      setJob(snap);
    } catch (e) {
      setErroLocal(e instanceof Error ? e.message : String(e));
    }
  };

  const abrirNaGaleria = (): void => {
    fecharBlenderRender();
    activateView({ kind: 'render' });
    abrirGaleriaRender();
  };

  const presetAtual = resolutionPresetOf(width, height);
  const opcoesResolucao = [
    ...RESOLUTIONS.map((r) => ({ valor: r.value, rotulo: r.label })),
    ...(presetAtual === 'custom' ? [{ valor: 'custom', rotulo: t('render.output.resolution.custom') }] : []),
  ];
  const opcoesFormato = [
    { valor: 'PNG', rotulo: 'PNG' },
    { valor: 'EXR', rotulo: 'EXR (HDR)' },
  ];

  const faseChave = PHASE_KEYS[job?.phase ?? ''];
  const faseTexto = faseChave ? t(faseChave) : (job?.phase ?? '');
  const pct = Math.round((job?.fraction ?? 0) * 100);
  // units-ok: tempo decorrido do job em segundos, diagnóstico; não é medida do modelo.
  const segs = ((job?.elapsedMs ?? 0) / 1000).toFixed(1);
  const erroTexto = erroLocal ?? job?.error ?? null;

  const concluido = job?.status === 'done';

  return (
    <Dialog
      id="blender-render"
      size="mid"
      title={t('render.blender.dialogTitle')}
      sub={t('render.blender.dialogSub')}
      onClose={fechar}
      footer={
        <Rodape
          extras={
            concluido ? (
              <Botao variante="primary" onClick={abrirNaGaleria}>
                {t('render.blender.openGallery')}
              </Botao>
            ) : undefined
          }
          onCancelar={concluido || rodando ? undefined : fechar}
          onOk={concluido ? undefined : rodando ? () => void cancelar() : () => void iniciar()}
          rotuloOk={concluido ? undefined : rodando ? t('render.blender.cancelRender') : t('render.blender.start')}
          okDesabilitado={!rodando && (!desktop || !status?.available)}
          perigo={rodando}
          onFechar={concluido ? fechar : undefined}
        />
      }
    >
      {!desktop ? <Aviso nivel="aviso">{t('render.blender.desktopOnly')}</Aviso> : null}

      {desktop && status && !status.available ? (
        <Aviso nivel="aviso">
          <div>{t('render.blender.notFound')}</div>
          <div className="dlg-row dlg-mt-sm">
            <a href={status.downloadUrl || BLENDER_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
              {t('render.blender.downloadLink')}
            </a>
            <Botao onClick={() => void escolherExecutavel()}>{t('render.blender.chooseExecutable')}</Botao>
          </div>
        </Aviso>
      ) : null}

      {desktop && status?.available ? (
        <LinhaCampo rotulo={t('render.blender.executableLabel')} id="br-exe">
          {(id) => (
            <div className="dlg-row-nowrap dlg-grow">
              <span id={id} className="dlg-grow dlg-ellipsis dlg-small" title={status.path ?? ''}>
                {t('render.blender.foundStatus', { version: status.version || 'Blender' })}
              </span>
              <Botao disabled={rodando} onClick={() => void escolherExecutavel()}>
                {t('render.blender.chooseExecutable')}
              </Botao>
            </div>
          )}
        </LinhaCampo>
      ) : null}

      <LinhaCampo rotulo={t('render.output.resolution')} id="br-preset">
        {(id) => (
          <Lista
            id={id}
            value={presetAtual}
            opcoes={opcoesResolucao}
            disabled={rodando}
            onChange={(val) => {
              const found = RESOLUTIONS.find((r) => r.value === val);
              if (found) {
                setWidth(found.width);
                setHeight(found.height);
              }
            }}
          />
        )}
      </LinhaCampo>

      <LinhaCampo rotulo={t('render.output.width')} id="br-width">
        {(id) => (
          <CampoNumero
            id={id}
            decimals={0}
            unit="px"
            min={64}
            max={8192}
            value={width}
            disabled={rodando}
            onCommit={(v) => setWidth(Math.round(v))}
          />
        )}
      </LinhaCampo>

      <LinhaCampo rotulo={t('render.output.height')} id="br-height">
        {(id) => (
          <CampoNumero
            id={id}
            decimals={0}
            unit="px"
            min={64}
            max={8192}
            value={height}
            disabled={rodando}
            onCommit={(v) => setHeight(Math.round(v))}
          />
        )}
      </LinhaCampo>

      <LinhaCampo rotulo={t('render.output.samples')} id="br-samples">
        {(id) => (
          <CampoNumero
            id={id}
            decimals={0}
            min={1}
            max={65536}
            value={samples}
            disabled={rodando}
            onCommit={(v) => setSamples(Math.round(v))}
          />
        )}
      </LinhaCampo>

      <LinhaCampo rotulo={t('render.blender.fileFormat')} id="br-format">
        {(id) => (
          <Lista
            id={id}
            value={format}
            opcoes={opcoesFormato}
            disabled={rodando}
            onChange={(v) => setFormat(v === 'EXR' ? 'EXR' : 'PNG')}
          />
        )}
      </LinhaCampo>

      <LinhaCampo rotulo={t('render.blender.outputDir')} id="br-dir">
        {(id) => (
          <div className="dlg-row-nowrap dlg-grow">
            <div className="dlg-grow">
              <CampoTexto
                id={id}
                value={outputDir}
                disabled={rodando}
                onCommit={(v) => setOutputDir(v)}
              />
            </div>
            <Botao disabled={rodando || !desktop} onClick={() => void escolherPasta()}>
              {t('render.blender.chooseDir')}
            </Botao>
          </div>
        )}
      </LinhaCampo>

      {job && (job.status === 'running' || job.status === 'cancelled') ? (
        <div role="status" aria-live="polite" className="dlg-col-4 dlg-mt">
          <div className="dlg-row-nowrap dlg-small">
            <span className="dlg-grow">{faseTexto}</span>
            <span>{job.sample > 0 ? t('render.blender.sampleProgress', { done: job.sample, total: job.totalSamples }) : `${pct}%`}</span>
          </div>
          <div className="dlg-row-nowrap">
            <progress className="dlg-progress" max={100} value={pct} />
          </div>
        </div>
      ) : null}

      {job?.status === 'done' && job.fileName ? (
        <Dica>{t('render.blender.doneSummary', { file: job.fileName, seconds: segs })}</Dica>
      ) : null}

      {erroTexto ? <Aviso nivel="erro">{erroTexto}</Aviso> : null}
    </Dialog>
  );
}
