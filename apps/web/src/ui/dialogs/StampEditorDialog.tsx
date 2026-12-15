/* eslint-disable max-lines -- uma janela só: gestos da prévia, lista de elementos e painel de propriedades dividem o mesmo estado. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import {
  STAMP_ALIGNS,
  STAMP_FIELD_KEYS,
  isBuiltinId,
  newStampTemplateId,
  allStampTemplates,
  stampTemplateIssue,
  exportStampTemplate,
  parseStampTemplateFile,
  cloneStampTemplate,
  type StampElement,
  type StampElementKind,
  type StampFieldKey,
  type StampTemplate,
} from '@hestia/model';
import { stampFieldLabel, stampPreviewParts } from '@hestia/render';
import { editor, useProject } from '../../editor/controller.ts';
import { readImageFile } from '../../editor/sheetImages.ts';
import { saveText } from '../../editor/saveText.ts';
import { removeStampTemplateAction, saveStampTemplateAction } from '../../editor/stampActions.ts';
import {
  STAMP_GRID_DEFAULT,
  STAMP_GRID_STEPS,
  alignElements,
  elementBox,
  freshElementId,
  handlePoint,
  handlesOf,
  moveElement,
  newHistory,
  newStampElement,
  pushHistory,
  redoHistory,
  resizeElement,
  snapElement,
  snapMm,
  snapMoveToTargets,
  snapTargets,
  undoHistory,
  type EditHistory,
  type StampAlignMode,
  type StampHandle,
} from '../../editor/stampEditorModel.ts';
import { stampTemplateLabel } from '../../editor/stampNames.ts';
import { useUi } from '../../editor/state.ts';
import { useT } from '../../editor/i18n.ts';
import { vars } from '../kit/vars.ts';
import { Alternar, Aviso, Botao, CampoNumero, CampoTexto, LinhaCampo, Lista, Rodape, Secao, Vazio } from '../kit/index.ts';
import { type Gesture, ADD_KINDS, ALIGN_MODES, SNAP_PX, GridMm, blankTemplate, elementLabel, sampleSheet, unionBox } from './stampEditorParts.tsx';
import { GroupContent } from '../sheet/SheetGroupContent.tsx';
import { Dialog } from './Dialog.tsx';
import './kitMigrados.css';
import './stampEditor.css';

/**
 * Editor de carimbo (0.2.9): desenha o carimbo da prancha com linhas, retângulos, textos fixos, campos e logotipo.
 * Posição e tamanho por alças, grade de mm de papel, desfazer local; salva como modelo do projeto e exporta/importa
 * como arquivo. Os modelos embutidos abrem como cópia (o original não muda).
 */
export function StampEditorDialog({ templateId }: { templateId: string }): ReactElement {
  const { t, lang } = useT();
  const p = useProject();
  const close = (): void => useUi.setState({ dialog: null, dialogArg: null });
  const [hist, setHist] = useState<EditHistory<StampTemplate>>(() => {
    const found = templateId ? allStampTemplates(p).find((x) => x.id === templateId) : undefined;
    if (!found) return newHistory(blankTemplate(newStampTemplateId(), t('prn29_new_template_name')));
    if (isBuiltinId(found.id)) return newHistory(cloneStampTemplate(found, newStampTemplateId(), `${stampTemplateLabel(found, lang)} ${t('prn29_copy_suffix')}`));
    return newHistory(JSON.parse(JSON.stringify(found)) as StampTemplate);
  });
  const [live, setLive] = useState<StampTemplate | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [grid, setGrid] = useState<number>(STAMP_GRID_DEFAULT);
  const [snapOn, setSnapOn] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [msg, setMsg] = useState<{ level: 'erro' | 'ok'; text: string } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const tpl = live ?? hist.present;
  const sheet = useMemo(() => sampleSheet(p, (k) => t(k)), [p, t]);
  const parts = useMemo(() => stampPreviewParts(p, tpl, sheet, lang), [p, tpl, sheet, lang]);
  const stored = (p.stampTemplates ?? []).some((x) => x.id === tpl.id);
  const selected = tpl.elements.filter((e) => sel.includes(e.id));
  const one = selected.length === 1 ? selected[0]! : null;

  const commit = (next: StampTemplate): void => setHist((h) => pushHistory(h, next));
  const withElements = (base: StampTemplate, els: StampElement[]): StampTemplate => ({ ...base, elements: els });
  const patchEl = (id: string, patch: Partial<StampElement>): void => commit(withElements(tpl, tpl.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as StampElement) : e))));

  // Zoom da prévia: o desenho cabe na área; o que vale para alças e captura é o tamanho do mm em pixels.
  const pad = Math.max(tpl.w, tpl.h) * 0.05 + 4;
  const vbW = tpl.w + pad * 2;
  const vbH = tpl.h + pad * 2;
  const mmPerPx = (): number => {
    const r = svgRef.current?.getBoundingClientRect();
    return r && r.width > 0 ? Math.max(vbW / r.width, vbH / r.height) : 0.2;
  };
  const handleSize = Math.max(vbW, vbH) / 90;

  const toMm = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(ctm.inverse());
    return { x: q.x, y: tpl.h - q.y };
  };

  const onDown = (e: PointerEvent<SVGSVGElement>): void => {
    const target = e.target as Element;
    const handleEl = target.closest('[data-handle]');
    const elEl = target.closest('[data-el]');
    const mm = toMm(e);
    if (handleEl && one) {
      gesture.current = { kind: 'resize', start: mm, orig: one, handle: handleEl.getAttribute('data-handle') as StampHandle };
    } else if (elEl) {
      const id = elEl.getAttribute('data-el')!;
      const next = e.shiftKey ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : sel.includes(id) ? sel : [id];
      setSel(next);
      gesture.current = { kind: 'move', start: mm, orig: tpl.elements.filter((x) => next.includes(x.id)) };
    } else {
      setSel([]);
      return;
    }
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent<SVGSVGElement>): void => {
    const g = gesture.current;
    if (!g) return;
    const mm = toMm(e);
    const rawX = mm.x - g.start.x;
    const rawY = mm.y - g.start.y;
    const base = hist.present;
    if (g.kind === 'move') {
      let dx = rawX;
      let dy = rawY;
      if (snapOn) {
        const box = unionBox(g.orig);
        const s = snapMoveToTargets(box, dx, dy, snapTargets(base, g.orig.map((x) => x.id)), mmPerPx() * SNAP_PX);
        const gx = snapMm(box.x + dx, grid) - box.x;
        const gy = snapMm(box.y + dy, grid) - box.y;
        dx = s.dx !== dx ? s.dx : gx;
        dy = s.dy !== dy ? s.dy : gy;
      }
      const moved = new Map(g.orig.map((o) => [o.id, moveElement(o, dx, dy)]));
      setLive(withElements(base, base.elements.map((x) => moved.get(x.id) ?? x)));
    } else {
      const next = snapOn ? snapElement(resizeElement(g.orig, g.handle, rawX, rawY), grid) : resizeElement(g.orig, g.handle, rawX, rawY);
      setLive(withElements(base, base.elements.map((x) => (x.id === g.orig.id ? next : x))));
    }
  };

  const onUp = (): void => {
    gesture.current = null;
    if (live) commit(live);
    setLive(null);
  };

  const add = (kind: StampElementKind): void => {
    const id = freshElementId(tpl, kind);
    const off = (tpl.elements.length % 6) * 2;
    const el = newStampElement(kind, id, { x: snapMm(4 + off, grid), y: snapMm(4 + off, grid) });
    commit(withElements(tpl, [...tpl.elements, el]));
    setSel([id]);
  };
  const removeSel = (): void => {
    if (sel.length === 0) return;
    commit(withElements(tpl, tpl.elements.filter((e) => !sel.includes(e.id))));
    setSel([]);
  };
  const duplicateSel = (): void => {
    if (selected.length === 0) return;
    const copies = selected.map((e) => moveElement({ ...e, id: freshElementId({ elements: [...tpl.elements] }, e.kind) + `-${e.id}` }, 2, -2));
    commit(withElements(tpl, [...tpl.elements, ...copies]));
    setSel(copies.map((c) => c.id));
  };
  const align = (mode: StampAlignMode): void => {
    const done = new Map(alignElements(selected, mode).map((e) => [e.id, e]));
    commit(withElements(tpl, tpl.elements.map((e) => done.get(e.id) ?? e)));
  };
  const nudge = (dx: number, dy: number): void => {
    if (selected.length === 0) return;
    const moved = new Map(selected.map((e) => [e.id, moveElement(e, dx, dy)]));
    commit(withElements(tpl, tpl.elements.map((e) => moved.get(e.id) ?? e)));
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const step = grid;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      setHist((h) => (e.shiftKey ? redoHistory(h) : undoHistory(h)));
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      setHist((h) => redoHistory(h));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removeSel();
    } else if (e.key === 'ArrowLeft') nudge(-step, 0);
    else if (e.key === 'ArrowRight') nudge(step, 0);
    else if (e.key === 'ArrowUp') nudge(0, step);
    else if (e.key === 'ArrowDown') nudge(0, -step);
    else return;
    if (e.key.startsWith('Arrow')) e.preventDefault();
  };

  // Troca de modelo na lista: abre outro no mesmo editor (cópia, se for embutido).
  const choices = allStampTemplates(p);
  const open = (id: string): void => {
    const found = choices.find((x) => x.id === id);
    if (!found) return;
    setSel([]);
    setLive(null);
    setMsg(null);
    setHist(newHistory(isBuiltinId(found.id) ? cloneStampTemplate(found, newStampTemplateId(), `${stampTemplateLabel(found, lang)} ${t('prn29_copy_suffix')}`) : (JSON.parse(JSON.stringify(found)) as StampTemplate)));
  };

  const save = (): void => {
    const issue = stampTemplateIssue(tpl, lang);
    if (issue) return setMsg({ level: 'erro', text: issue });
    const err = saveStampTemplateAction(editor.store, tpl);
    if (err) return setMsg({ level: 'erro', text: err });
    setMsg({ level: 'ok', text: t('prn29_saved') });
  };
  const removeStored = (): void => {
    const err = removeStampTemplateAction(editor.store, tpl.id);
    if (err) return setMsg({ level: 'erro', text: err });
    close();
  };
  const exportFile = async (): Promise<void> => {
    const status = await saveText(`${tpl.name.trim() || 'carimbo'}.hestia-stamp.json`, exportStampTemplate(tpl));
    useUi.setState({ status });
  };
  const importFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const r = parseStampTemplateFile(await file.text(), newStampTemplateId(), lang);
    if ('error' in r) return setMsg({ level: 'erro', text: r.error });
    setSel([]);
    setHist(newHistory(r.template));
    setMsg({ level: 'ok', text: t('prn29_imported') });
  };
  const pickLogo = async (file: File | undefined): Promise<void> => {
    if (!file || !one || one.kind !== 'logo') return;
    try {
      patchEl(one.id, { src: await readImageFile(file) });
    } catch {
      setMsg({ level: 'erro', text: t('prn29_err_image') });
    }
  };

  // Atalhos globais de Ctrl+Z quando o foco está no corpo do diálogo, sem depender do foco na área de desenho.
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => wrapRef.current?.focus(), []);

  const num = (id: string, label: string, value: number, onCommit: (v: number) => void, min = 0): ReactElement => (
    <LinhaCampo rotulo={label} id={id}>
      <CampoNumero id={id} value={value} decimals={2} unit="mm" min={min} onCommit={onCommit} /> {/* units-ok: medida do carimbo em mm de papel */}
    </LinhaCampo>
  );
  const fieldOptions = STAMP_FIELD_KEYS.map((k) => ({ valor: k, rotulo: stampFieldLabel(k, lang) }));

  const props = one ? (
    <Secao titulo={t('prn29_props_element')}>
      {one.kind === 'line' ? (
        <>
          {num('pe-x1', 'X1', one.x1, (v) => patchEl(one.id, { x1: v }), -9999)}
          {num('pe-y1', 'Y1', one.y1, (v) => patchEl(one.id, { y1: v }), -9999)}
          {num('pe-x2', 'X2', one.x2, (v) => patchEl(one.id, { x2: v }), -9999)}
          {num('pe-y2', 'Y2', one.y2, (v) => patchEl(one.id, { y2: v }), -9999)}
          {num('pe-wd', t('prn29_line_width'), one.widthMm, (v) => patchEl(one.id, { widthMm: v }))}
        </>
      ) : (
        <>
          {num('pe-x', 'X', one.x, (v) => patchEl(one.id, { x: v }), -9999)}
          {num('pe-y', 'Y', one.y, (v) => patchEl(one.id, { y: v }), -9999)}
          {num('pe-w', t('prn29_width'), one.w, (v) => patchEl(one.id, { w: Math.max(1, v) }), 1)}
          {num('pe-h', t('prn29_height'), one.h, (v) => patchEl(one.id, { h: Math.max(1, v) }), 1)}
        </>
      )}
      {one.kind === 'rect' ? num('pe-rwd', t('prn29_line_width'), one.widthMm, (v) => patchEl(one.id, { widthMm: v })) : null}
      {one.kind === 'text' ? (
        <LinhaCampo rotulo={t('prn29_text')} id="pe-text">
          <CampoTexto id="pe-text" value={one.text} onCommit={(v) => patchEl(one.id, { text: v, textKey: undefined })} />
        </LinhaCampo>
      ) : null}
      {one.kind === 'field' ? (
        <>
          <LinhaCampo rotulo={t('prn29_field')} id="pe-field">
            <Lista id="pe-field" value={one.field} opcoes={fieldOptions} onChange={(v) => patchEl(one.id, { field: v as StampFieldKey })} />
          </LinhaCampo>
          <LinhaCampo rotulo={t('prn29_field_label')} id="pe-label" dica={t('prn29_field_label_hint')}>
            <CampoTexto id="pe-label" value={one.label ?? ''} placeholder={t('prn29_field_label_default')} onCommit={(v) => patchEl(one.id, { label: v === '' ? undefined : v })} />
          </LinhaCampo>
          <div className="km-row">
            <Alternar id="pe-nolabel" checked={one.label === ''} onChange={(v) => patchEl(one.id, { label: v ? '' : undefined })}>{t('prn29_value_only')}</Alternar>
          </div>
        </>
      ) : null}
      {one.kind === 'text' || one.kind === 'field' ? (
        <>
          {num('pe-size', t('prn29_text_size'), one.sizeMm, (v) => patchEl(one.id, { sizeMm: Math.max(0.5, v) }), 0.5)}
          <LinhaCampo rotulo={t('prn29_align')} id="pe-align">
            <Lista id="pe-align" value={one.align ?? 'left'} opcoes={STAMP_ALIGNS.map((a) => ({ valor: a, rotulo: t(`prn29_align_${a}` as const) }))} onChange={(v) => patchEl(one.id, { align: v as 'left' | 'center' | 'right' })} />
          </LinhaCampo>
          <div className="km-row">
            <Alternar id="pe-fit" checked={one.fit === true} onChange={(v) => patchEl(one.id, { fit: v })}>{t('prn29_fit')}</Alternar>
          </div>
        </>
      ) : null}
      {one.kind === 'logo' ? (
        <div className="km-row">
          <Botao onClick={() => fileRef.current?.click()}>{t('prn29_choose_image')}</Botao>
          {one.src ? <Botao onClick={() => patchEl(one.id, { src: undefined })}>{t('prn29_remove_image')}</Botao> : null}
          <span className="km-faint">{one.src ? t('prn29_image_own') : t('prn29_image_sheet')}</span>
        </div>
      ) : null}
    </Secao>
  ) : selected.length > 1 ? (
    <Secao titulo={t('prn29_align_title')}>
      <div className="km-row">
        {ALIGN_MODES.map((m) => (
          <Botao key={m} variante="small" onClick={() => align(m)}>{t(`prn29_align_${m}` as const)}</Botao>
        ))}
      </div>
    </Secao>
  ) : (
    <Vazio>{t('prn29_select_hint')}</Vazio>
  );

  return (
    <Dialog
      id="stamp-editor"
      title={t('prn29_stamp_editor')}
      sub={stampTemplateLabel(tpl, lang)}
      onClose={close}
      size="XG"
      footer={
        <Rodape
          onExcluir={stored ? removeStored : undefined}
          esquerda={
            <>
              <Botao onClick={() => importRef.current?.click()}>{t('prn29_import')}</Botao>
              <Botao onClick={() => void exportFile()}>{t('prn29_export')}</Botao>
            </>
          }
          onCancelar={close}
          onOk={save}
          rotuloOk={t('prn29_save_template')}
        />
      }
    >
      <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden aria-label={t('prn29_choose_image')} onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={importRef} type="file" accept=".json,application/json" hidden aria-label={t('prn29_import')} onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="pr29-editor" ref={wrapRef} tabIndex={0} onKeyDown={onKey}>
        <div className="pr29-side">
          <Secao titulo={t('prn29_template')}>
            <LinhaCampo rotulo={t('prn29_open_other')} id="se-open">
              <Lista id="se-open" value={stored ? tpl.id : ''} opcoes={[{ valor: '', rotulo: t('prn29_unsaved') }, ...choices.map((c) => ({ valor: c.id, rotulo: stampTemplateLabel(c, lang) }))]} onChange={open} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('col_name')} id="se-name">
              <CampoTexto id="se-name" value={tpl.name} onCommit={(v) => commit({ ...tpl, name: v || tpl.name })} />
            </LinhaCampo>
            {num('se-w', t('prn29_width'), tpl.w, (v) => commit({ ...tpl, w: Math.max(10, v) }), 10)}
            {num('se-h', t('prn29_height'), tpl.h, (v) => commit({ ...tpl, h: Math.max(5, v) }), 5)}
            <LinhaCampo rotulo={t('prn29_stretch')} id="se-stretch">
              <Lista id="se-stretch" value={tpl.stretch ?? ''} opcoes={[{ valor: '', rotulo: t('prn29_stretch_none') }, { valor: 'width', rotulo: t('prn29_stretch_width') }, { valor: 'height', rotulo: t('prn29_stretch_height') }]} onChange={(v) => commit({ ...tpl, stretch: v === '' ? undefined : (v as 'width' | 'height') })} />
            </LinhaCampo>
            <div className="km-row">
              <Alternar id="se-rev" checked={tpl.revisions !== undefined} onChange={(v) => commit({ ...tpl, revisions: v ? { rowMm: 6, sizeMm: 2.2, cols: [3, 22, 48] } : undefined })}>{t('prn29_revision_table')}</Alternar>
            </div>
          </Secao>
          <Secao titulo={t('prn29_elements')}>
            <div className="km-row">
              {ADD_KINDS.map((k) => (
                <Botao key={k} variante="small" onClick={() => add(k)}>{t(`prn29_add_${k}` as const)}</Botao>
              ))}
            </div>
            <ul className="pr29-list" aria-label={t('prn29_elements')}>
              {tpl.elements.map((e) => (
                <li key={e.id}>
                  <button type="button" className={`pr29-item${sel.includes(e.id) ? ' on' : ''}`} onClick={() => setSel([e.id])}>
                    {elementLabel(e, lang, t)}
                  </button>
                </li>
              ))}
            </ul>
          </Secao>
        </div>
        <div className="pr29-main">
          <div className="pr29-toolbar km-row-tight">
            <Botao variante="small" disabled={hist.past.length === 0} onClick={() => setHist(undoHistory)}>{t('prn29_undo')}</Botao>
            <Botao variante="small" disabled={hist.future.length === 0} onClick={() => setHist(redoHistory)}>{t('prn29_redo')}</Botao>
            <Botao variante="small" disabled={selected.length === 0} onClick={duplicateSel}>{t('kit_duplicar')}</Botao>
            <Botao variante="small" disabled={selected.length === 0} onClick={removeSel}>{t('kit_excluir')}</Botao>
            <span className="pr29-sep" />
            <Alternar id="se-snap" checked={snapOn} onChange={setSnapOn}>{t('prn29_snap')}</Alternar>
            <Lista id="se-zoom" ariaLabel={t('prn29_zoom')} value={String(zoom)} opcoes={[1, 2, 3, 4].map((z) => ({ valor: String(z), rotulo: `${z * 100}%` }))} onChange={(v) => setZoom(Number(v))} />
            <Lista id="se-grid" ariaLabel={t('prn29_grid')} value={String(grid)} opcoes={STAMP_GRID_STEPS.map((g) => ({ valor: String(g), rotulo: `${g} mm` }))} onChange={(v) => setGrid(Number(v))} />
          </div>
          <div className="pr29-scroll">
          <svg
            ref={svgRef}
            className="pr29-canvas"
            style={vars({ '--pr29-zoom': zoom })}
            viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            role="application"
            aria-label={t('prn29_canvas_aria')}
          >
            <GridMm w={tpl.w} h={tpl.h} step={grid} mmPerPx={mmPerPx()} />
            <rect className="pr29-paper" x={0} y={0} width={tpl.w} height={tpl.h} />
            <GroupContent g={parts} h={tpl.h} />
            {tpl.elements.filter((e) => e.kind === 'logo').map((e) => {
              const b = elementBox(e);
              const hasImage = e.kind === 'logo' && (e.src ?? sheet.logo);
              return hasImage ? null : (
                <g key={`ph-${e.id}`} className="pr29-logo-ph" pointerEvents="none">
                  <rect x={b.x} y={tpl.h - b.y - b.h} width={b.w} height={b.h} />
                  <line x1={b.x} y1={tpl.h - b.y - b.h} x2={b.x + b.w} y2={tpl.h - b.y} />
                  <line x1={b.x + b.w} y1={tpl.h - b.y - b.h} x2={b.x} y2={tpl.h - b.y} />
                </g>
              );
            })}
            {tpl.elements.map((e) => {
              const b = elementBox(e);
              const slack = e.kind === 'line' ? Math.max(0, 2 - Math.min(b.w, b.h)) / 2 + 0.5 : 0;
              return <rect key={`hit-${e.id}`} data-el={e.id} className={`pr29-hit${sel.includes(e.id) ? ' on' : ''}`} x={b.x - slack} y={tpl.h - b.y - b.h - slack} width={b.w + slack * 2} height={b.h + slack * 2} />;
            })}
            {one
              ? handlesOf(one).map((hd) => {
                  const pt = handlePoint(one, hd);
                  return <rect key={hd} data-handle={hd} className="pr29-handle" x={pt.x - handleSize / 2} y={tpl.h - pt.y - handleSize / 2} width={handleSize} height={handleSize} />;
                })
              : null}
          </svg>
          </div>
          {msg ? <Aviso nivel={msg.level === 'erro' ? 'erro' : 'info'}>{msg.text}</Aviso> : null}
        </div>
        <div className="pr29-props">{props}</div>
      </div>
    </Dialog>
  );
}

