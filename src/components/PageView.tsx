import { previewFace } from '../lib/embeddedFace';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadPdf, pdfjs, type PDFDocumentProxy, type PDFPageProxy } from '../lib/pdf';
import { useEditor } from './EditorContext';
import type { Annot, FieldAnnot, Rect, TextAnnot } from '../types';
import { annotBounds, isBoxAnnot, normRect, uid } from '../lib/util';
import { Icon } from './Icon';
import { FieldPreview } from './FieldPreview';
import { hasVisiblePixels, listPictures, pictureAt, pictureImage, whiteToTransparent, type PagePicture } from '../lib/pagePictures';
import { kindInfo, newField } from '../lib/formFields';
import { markStrokes } from '../lib/marks';

interface Props {
  pdf: PDFDocumentProxy;
  index: number;
  size: { w: number; h: number };
  rev: number;
  registerEl: (i: number, el: HTMLDivElement | null) => void;
}

interface Widget {
  id: string;
  fieldName: string;
  fieldType: string;
  rect: number[];
  fieldValue: any;
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  buttonValue?: string;
  exportValue?: string;
  multiLine?: boolean;
  combo?: boolean;
  options?: { exportValue: string; displayValue: string }[];
  readOnly?: boolean;
  maxLen?: number;
}

// counts every pointer press in the window: a background lookup (which picture was clicked) gives up if another press happens first
let downSeq = 0;
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => void downSeq++, true);

const DRAW_TOOLS = new Set(['ink', 'rect', 'ellipse', 'line', 'arrow', 'whiteout', 'redact', 'text', 'note', 'mark', 'place', 'hand', 'certsign', 'field', 'pickup']);const MARKUP_TOOLS = new Set(['highlight', 'underline', 'strike']);
const PAGE_RELEASE_DELAY_MS = 350;

function PageViewInner({ pdf, index, size, rev, registerEl }: Props) {
  const ed = useEditor();
  const { zoom, tool, style } = ed;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [visible, setVisible] = useState(false);
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [draft, setDraft] = useState<Annot | null>(null);
  const [rendered, setRendered] = useState(false);
  const textItems = useRef<any[]>([]);

  // visibility (lazy render)
  useEffect(() => {
    const el = wrapRef.current!;
    registerEl(index, el);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '800px 0px' });
    io.observe(el);
    return () => {
      io.disconnect();
      registerEl(index, null);
    };
  }, [index, registerEl]);

  useEffect(() => {
    if (!visible || page) return;
    let alive = true;
    pdf.getPage(index + 1).then((p) => alive && setPage(p));
    return () => {
      alive = false;
    };
  }, [visible, page, pdf, index, rev]);

  // form widgets on this page
  useEffect(() => {
    if (!page) return;
    let alive = true;
    page
      .getAnnotations({ intent: 'display' })
      .then((anns) => alive && setWidgets(anns.filter((a: any) => a.subtype === 'Widget' && a.fieldName) as Widget[]))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [page]);

  // canvas
  useEffect(() => {
    if (!page || !visible) return;
    const canvas = canvasRef.current!;
    const dpr = window.devicePixelRatio || 1;
    const vp = page.getViewport({ scale: zoom * dpr });
    const width = Math.ceil(vp.width);
    const height = Math.ceil(vp.height);
    // A page that returns before eviction can reuse the completed render.
    if (canvas.width === width && canvas.height === height) return;
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    let active = true;
    const task = page.render({
      canvasContext: off.getContext('2d')!,
      viewport: vp,
      annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS,
    });
    task.promise
      .then(() => {
        if (!active) return;
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d')!.drawImage(off, 0, 0);
        setRendered(true);
      })
      .catch(() => {})
      .finally(() => { off.width = 0; });
    return () => {
      active = false;
      task.cancel();
    };
  }, [page, visible, zoom]);

  // selectable text layer
  useEffect(() => {
    if (!page || !visible) return;
    const el = textRef.current!;
    el.replaceChildren();
    let tl: InstanceType<typeof pdfjs.TextLayer> | null = null;
    let alive = true;
    page.getTextContent().then((tc) => {
      if (!alive) return;
      const items = (tc.items as any[]).filter((it) => typeof it.str === 'string');
      textItems.current = items;
      tl = new pdfjs.TextLayer({ textContentSource: tc, container: el, viewport: page.getViewport({ scale: zoom }) });
      tl.render()
        .then(() => {
          // tag each span with its text item so Edit Text can read the exact font, size and baseline
          tl!.textDivs.forEach((div, i) => ((div as HTMLElement).dataset.item = String(i)));
        })
        .catch(() => {});
    });
    return () => {
      alive = false;
      tl?.cancel();
    };
  }, [page, visible, zoom]);

  const toPage = (cx: number, cy: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return [(cx - r.left) / zoom, (cy - r.top) / zoom] as [number, number];
  };

  // ---------- drawing tools ----------
  const onCapturePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (tool === 'hand') return startPan(e);
    e.preventDefault();
    const [x0, y0] = toPage(e.clientX, e.clientY);
    const id = uid();

    if (tool === 'pickup') {
      ed.pickPicture(index, x0, y0);
      return;
    }
    if (tool === 'text') {
      const a: TextAnnot = {
        id, page: index, type: 'text', x: x0, y: y0 - style.fontSize * 0.7, w: 110,
        h: style.fontSize * 1.2 + 4, text: '', fontSize: style.fontSize, color: style.color,
        family: style.family, bold: style.bold, italic: style.italic,
      };
      ed.addAnnot(a, true);
      return;
    }
    if (tool === 'field') {
      // a click on a field that is already there selects it instead of dropping a new one on top
      const over = [...ed.annots].reverse().find((a) => a.type === 'field' && !a.gone && a.page === index && x0 >= a.x && x0 <= a.x + a.w && y0 >= a.y && y0 <= a.y + a.h);
      if (over) {
        ed.select(over.id);
        return;
      }
    }
    if (tool === 'note') {
      ed.addAnnot({ id, page: index, type: 'note', x: x0 - 11, y: y0 - 11, text: '', color: '#f5b800' }, true);
      return;
    }
    if (tool === 'place') {
      ed.placeImageAt(index, x0, y0);
      return;
    }
    if (tool === 'mark') {
      ed.addAnnot({ id, page: index, type: 'mark', kind: style.mark, x: x0, y: y0, size: style.markSize, color: style.color === '#c62828' ? '#000000' : style.color });
      return;
    }
    if (tool === 'move') {
      // grabbing an existing selection drags it; otherwise draw a new selection box
      const hitMove = ed.annots.find((a) => {
        if (a.page !== index || a.type !== 'move') return false;
        const b = annotBounds(a);
        return x0 >= b.x && x0 <= b.x + b.w && y0 >= b.y && y0 <= b.y + b.h;
      });
      if (hitMove) {
        ed.select(hitMove.id);
        ed.pushHistory();
        let last = [x0, y0];
        const mv = (ev: PointerEvent) => {
          const [x, y] = toPage(ev.clientX, ev.clientY);
          const ddx = x - last[0], ddy = y - last[1];
          last = [x, y];
          ed.changeAnnot(hitMove.id, (c) => moveAnnotBy(c, ddx, ddy), false);
        };
        const upMv = () => {
          window.removeEventListener('pointermove', mv);
          window.removeEventListener('pointerup', upMv);
        };
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', upMv);
        return;
      }
    }

    let current: Annot | null = null;
    const move = (ev: PointerEvent) => {
      const [x, y] = toPage(ev.clientX, ev.clientY);
      if (tool === 'ink') {
        const pts = current && current.type === 'ink' ? current.points : [[x0, y0] as [number, number]];
        // holding Shift draws a perfectly straight stroke from where the pen went down
        const next = ev.shiftKey ? [[x0, y0] as [number, number], [x, y] as [number, number]] : [...pts, [x, y] as [number, number]];
        current = { id, page: index, type: 'ink', points: next, color: style.color, width: style.width, dash: style.dash };
      } else if (tool === 'line' || tool === 'arrow') {
        let x2 = x, y2 = y;
        if (ev.shiftKey) {
          // snap to 45°
          const ang = Math.round(Math.atan2(y - y0, x - x0) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(x - x0, y - y0);
          x2 = x0 + len * Math.cos(ang);
          y2 = y0 + len * Math.sin(ang);
        }
        current = { id, page: index, type: tool, x1: x0, y1: y0, x2, y2, color: style.color, width: style.width, dash: style.dash };
      } else {
        let r = normRect(x0, y0, x, y);
        if (ev.shiftKey && (tool === 'rect' || tool === 'ellipse')) {
          const s = Math.max(r.w, r.h);
          r = { x: x < x0 ? x0 - s : x0, y: y < y0 ? y0 - s : y0, w: s, h: s };
        }
        if (tool === 'move') current = { id, page: index, type: 'move', from: r, dx: 0, dy: 0, snapshot: '', texts: [] };
        else if (tool === 'whiteout') current = { id, page: index, type: 'whiteout', ...r, color: '#ffffff' };
        else if (tool === 'redact') current = { id, page: index, type: 'redact', ...r };
        else if (tool === 'field') current = { id, page: index, type: 'field', kind: style.fieldKind, name: '', ...r, fontSize: 11 };
        else if (tool === 'certsign') current = { id, page: index, type: 'rect', ...r, color: '#1d4fbf', width: 1.5, fill: null, dash: true };
        else if (tool === 'rect' || tool === 'ellipse')
          current = { id, page: index, type: tool, ...r, color: style.color, width: style.width, fill: style.fill, dash: style.dash };
      }
      setDraft(current);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDraft(null);
      if (!current && tool === 'field') {
        // a plain click drops a field of the usual size for its kind
        const info = kindInfo(style.fieldKind);
        ed.addAnnot(newField(style.fieldKind, ed.annots, index, x0 - info.w / 2, y0 - info.h / 2, info.w, info.h, id), false);
        ed.select(id);
        return;
      }
      if (!current) return;
      const b = annotBounds(current);
      if (current.type !== 'ink' && b.w < 3 && b.h < 3) return;
      if (tool === 'field' && current.type === 'field') {
        const f = newField(current.kind, ed.annots, index, current.x, current.y, current.w, current.h, current.id);
        ed.addAnnot(f, false);
        ed.select(f.id);
        return;
      }
      if (tool === 'certsign') {
        // not a markup: hand the drawn box to the signing step
        if (b.w > 20 && b.h > 12) ed.signArea(index, { x: b.x, y: b.y, w: b.w, h: b.h });
        return;
      }
      if (current.type === 'move') {
        const sel = captureArea(current.from);
        ed.addAnnot({ ...current, ...sel });
        ed.select(current.id);
        // fill in exact typefaces for the captured text
        sel.texts.forEach((t, k) => {
          const name = sel.fontNames[k];
          if (name)
            window.acro.matchFont(name).then((m) => {
              if (m)
                ed.changeAnnot(
                  current!.id,
                  (c) => (c.type === 'move' ? { ...c, texts: c.texts.map((x, j) => (j === k ? { ...x, family: m.family, bold: m.bold, italic: x.italic || m.italic } : x)) } : c),
                  false,
                );
            });
        });
        return;
      }
      ed.addAnnot(current);
      // a freshly drawn shape stays selected, so thickness, colour and fill apply to it straight away
      if (current.type === 'rect' || current.type === 'ellipse' || current.type === 'line' || current.type === 'arrow') ed.select(current.id);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** Text geometry of a pdf.js item in page units (scale 1). */
  const itemGeom = (item: any) => {
    const vp1 = page!.getViewport({ scale: 1 });
    const tx = pdfjs.Util.transform(vp1.transform, item.transform);
    const size = Math.hypot(tx[2], tx[3]);
    return { startX: tx[4], baseline: tx[5], size, w: item.width as number, rect: { x: tx[4] - 1, y: tx[5] - size * 0.95, w: item.width + 2, h: size * 1.25 } };
  };
  const fontNameOf = (item: any) => {
    try {
      return (page!.commonObjs.has(item.fontName) && (page!.commonObjs.get(item.fontName) as any)?.name) || '';
    } catch {
      return '';
    }
  };

  /** Indices of the fragments forming one visual run with item `i`: same line, font and size, gaps under ~a word space. */
  const joinLineRun = (i: number): number[] => {
    const items = textItems.current;
    const me = items[i];
    if (!me) return [i];
    const g = itemGeom(me);
    // same font, or a punctuation-only fragment (Word often stores a trailing "." in another font)
    const isPunct = (s: string) => /^[\s.,:;!?)\]'"\-–—]+$/.test(s);
    const same = items
      .map((it, k) => ({ it, k }))
      // PDF.js inserts whitespace items spanning the gutter between table cells.
      // Measure gaps between visible fragments so gutters break the edit run.
      .filter(({ it, k }) => it.str.trim() && (it.fontName === me.fontName || k === i || isPunct(it.str)))
      .map(({ it, k }) => ({ k, q: itemGeom(it) }))
      .filter(({ q }) => Math.abs(q.baseline - g.baseline) < 0.5 && Math.abs(q.size - g.size) < 0.2)
      .sort((a, b) => a.q.startX - b.q.startX);
    const pos = same.findIndex((s) => s.k === i);
    if (pos < 0) return [i];
    const maxGap = g.size * 0.45;
    let lo = pos, hi = pos;
    while (lo > 0 && same[lo].q.startX - (same[lo - 1].q.startX + same[lo - 1].q.w) < maxGap) lo--;
    while (hi < same.length - 1 && same[hi + 1].q.startX - (same[hi].q.startX + same[hi].q.w) < maxGap) hi++;
    return same.slice(lo, hi + 1).map((s) => s.k);
  };

  /**
   * Is this point in a spot whose content was moved away or deleted? The text layer still holds the
   * original words there (invisible), and they must not be clickable or grabbable a second time.
   */
  const vacated = (x: number, y: number) =>
    ed.annots.some((a) => a.page === index && a.type === 'move' && (a.dx !== 0 || a.dy !== 0) && x >= a.from.x && x <= a.from.x + a.from.w && y >= a.from.y && y <= a.from.y + a.from.h);

  /** Snapshot + text runs inside a Move selection. */
  const captureArea = (r: Rect) => {
    const canvas = canvasRef.current!;
    const k = canvas.width / size.w;
    let snapshot = '';
    try {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(r.w * k));
      c.height = Math.max(1, Math.round(r.h * k));
      c.getContext('2d')!.drawImage(canvas, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, c.width, c.height);
      snapshot = c.toDataURL('image/png');
    } catch {
      /* preview only */
    }
    const texts: import('../types').MovedText[] = [];
    const fontNames: string[] = [];
    for (const item of textItems.current) {
      if (!item.str || !item.str.trim()) continue;
      const g = itemGeom(item);
      const inside = g.rect.x >= r.x - 1 && g.rect.y >= r.y - 1 && g.rect.x + g.rect.w <= r.x + r.w + 1 && g.rect.y + g.rect.h <= r.y + r.h + 1;
      if (!inside || vacated(g.rect.x + g.rect.w / 2, g.rect.y + g.rect.h / 2)) continue;
      const name = fontNameOf(item);
      const fam = name.toLowerCase();
      texts.push({
        text: item.str,
        orig: g.rect,
        startX: g.startX,
        baseline: g.baseline,
        fontSize: Math.round(g.size * 100) / 100,
        bold: /bold|black|heavy|semibold|demi/i.test(name),
        italic: isItalic(item, name),
        font: /courier|mono/.test(fam) ? 'mono' : /times|serif|georgia|garamond|cambria/.test(fam) && !/sans/.test(fam) ? 'serif' : 'sans',
        color: sampleInkRect(canvas, g.rect, k),
      });
      fontNames.push(name);
    }
    return { snapshot, texts, fontNames };
  };

  // ---------- line reflow: a longer edit pushes the rest of its line along ----------
  const prevEditing = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevEditing.current;
    prevEditing.current = ed.editingId;
    if (!prev || prev === ed.editingId || !page) return;
    const a = ed.annots.find((x) => x.id === prev);
    if (!a || a.type !== 'replace' || a.page !== index || a.pushedBy || a.srcAnnot) return; // imported text boxes stay listed (unchanged ones are skipped on save)
    // Clicked but not changed: drop the edit entirely so the original stays byte-for-byte as it was.
    if (a.origText !== undefined && a.text === a.origText) {
      ed.removeAnnot(a.id);
      return;
    }
  }, [ed.editingId]);

  const startPan = (e: React.PointerEvent) => {
    const scroller = wrapRef.current!.closest('.viewer') as HTMLElement;
    const sx = e.clientX, sy = e.clientY, sl = scroller.scrollLeft, st = scroller.scrollTop;
    const move = (ev: PointerEvent) => {
      scroller.scrollLeft = sl - (ev.clientX - sx);
      scroller.scrollTop = st - (ev.clientY - sy);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // ---------- text markup (highlight / underline / strike) & edit text ----------
  const markStart = useRef<[number, number] | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const onWrapPointerDown = (e: React.PointerEvent) => {
    if (MARKUP_TOOLS.has(tool)) markStart.current = toPage(e.clientX, e.clientY);
    if (tool !== 'select' || !page || e.button !== 0) return;
    const t = e.target as HTMLElement;
    // empty page (not a word, not a markup): a click selects a picture there, a drag draws a box that selects everything it touches
    const ghost = !!t.closest('.textLayer') && vacated(...toPage(e.clientX, e.clientY));
    if (!(ghost || t === e.currentTarget || t.classList.contains('page-canvas') || t.classList.contains('textLayer'))) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const before = additive ? ed.selectedIds : [];
    // finish any text being typed, then keep the browser from starting a text selection
    (document.activeElement as HTMLElement | null)?.blur?.();
    e.preventDefault();
    const [x0, y0] = toPage(e.clientX, e.clientY);
    const sx = e.clientX, sy = e.clientY;
    let dragging = false;
    let r: Rect = { x: x0, y: y0, w: 0, h: 0 };
    let inBox: string[] = [];
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      dragging = true;
      const [x, y] = toPage(ev.clientX, ev.clientY);
      r = normRect(x0, y0, Math.max(0, Math.min(size.w, x)), Math.max(0, Math.min(size.h, y)));
      setMarquee(r);
      inBox = ed.annots
        .filter((a) => a.page === index && !(a.type === 'field' && a.gone) && !(a.type === 'move' && a.dx <= -4000) && !(a.type === 'replace' && a.pushedBy))
        .filter((a) => {
          const b = annotBounds(a);
          return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
        })
        .map((a) => a.id);
      ed.selectMany([...new Set([...before, ...inBox])]);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setMarquee(null);
      if (dragging) {
        // the page's own words, lines and pictures inside the box come along too, like the Move tool
        if (r.w > 6 && r.h > 6 && areaHasInk(canvasRef.current!, r, canvasRef.current!.width / size.w)) {
          const id = uid();
          const sel = captureArea(r);
          ed.addAnnot({ id, page: index, type: 'move', from: r, dx: 0, dy: 0, snapshot: sel.snapshot, texts: sel.texts });
          ed.selectMany([...new Set([...before, ...inBox, id])]);
          sel.texts.forEach((t, k) => {
            const name = sel.fontNames[k];
            if (name)
              window.acro.matchFont(name).then((m) => {
                if (m)
                  ed.changeAnnot(
                    id,
                    (c) => (c.type === 'move' ? { ...c, texts: c.texts.map((x, j) => (j === k ? { ...x, family: m.family, bold: m.bold, italic: x.italic || m.italic } : x)) } : c),
                    false,
                  );
              });
          });
        }
        return;
      }
      if (!additive) ed.select(null);
      // Select tool: clicking a picture on the page (a signature, a logo) selects it so it can be moved or deleted
      const [px, py] = toPage(ev.clientX, ev.clientY);
      void pickPictureHere(px, py);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const pics = useRef<PagePicture[] | null>(null);
  const pickPictureHere = async (px: number, py: number) => {
    const my = downSeq;
    if (!pics.current) pics.current = await listPictures(page!);
    if (my !== downSeq) return;
    const hit = pictureAt(pics.current, px, py);
    // a picture covering most of the page is the page itself (a scan): leave it alone
    if (!hit || hit.w * hit.h > size.w * size.h * 0.7) return;
    const have = ed.annots.find((a) => a.type === 'move' && a.picture && a.page === index && Math.abs(a.from.x - hit.x) < 1 && Math.abs(a.from.y - hit.y) < 1);
    if (have) return ed.select(have.id);
    const img = await pictureImage(page!, hit.name);
    if (my !== downSeq) return; // something else was clicked meanwhile: leave the selection alone
    // what drags along with the frame: the picture's own pixels, or (if those are blank or unreadable) a snapshot of what is on screen
    let snap = '';
    if (img) {
      const u = img.hasAlpha ? img.dataUrl : await whiteToTransparent(img.dataUrl);
      if (await hasVisiblePixels(u)) snap = u;
    }
    if (!snap) {
      try {
        snap = captureArea({ x: hit.x, y: hit.y, w: hit.w, h: hit.h }).snapshot;
      } catch {
        snap = '';
      }
    }
    if (my !== downSeq) return;
    const id = uid();
    ed.addAnnot({ id, page: index, type: 'move', from: { x: hit.x, y: hit.y, w: hit.w, h: hit.h }, dx: 0, dy: 0, snapshot: snap, texts: [], picture: true });
    ed.select(id);
  };
  const onWrapPointerUp = (e: React.PointerEvent) => {
    if (!MARKUP_TOOLS.has(tool)) return;
    const sel = window.getSelection();
    const color = tool === 'highlight' ? style.highlight : style.color;
    const type = tool as 'highlight' | 'underline' | 'strike';
    if (sel && !sel.isCollapsed && sel.rangeCount && textRef.current!.contains(sel.anchorNode)) {
      const rects = mergeLineRects(
        [...sel.getRangeAt(0).getClientRects()]
          .filter((r) => r.width > 0.5 && r.height > 0.5)
          .map((r) => {
            const [x, y] = toPage(r.left, r.top);
            return { x, y, w: r.width / zoom, h: r.height / zoom };
          }),
      );
      sel.removeAllRanges();
      if (rects.length) ed.addAnnot({ id: uid(), page: index, type, rects, color });
    } else if (markStart.current) {
      // area markup for scanned pages
      const [x0, y0] = markStart.current;
      const [x1, y1] = toPage(e.clientX, e.clientY);
      const r = normRect(x0, y0, x1, y1);
      if (r.w > 4 && r.h > 4) ed.addAnnot({ id: uid(), page: index, type, rects: [r], color });
    }
    markStart.current = null;
  };

  const onTextClick = (e: React.MouseEvent) => {
    if ((tool !== 'editText' && tool !== 'select') || !page) return;
    if (tool === 'select' && (e.shiftKey || e.ctrlKey || e.metaKey || window.getSelection()?.isCollapsed === false)) return;
    const span = (e.target as HTMLElement).closest<HTMLElement>('span[data-item]');
    if (!span || !textRef.current!.contains(span) || !span.textContent?.trim()) return;
    const r = span.getBoundingClientRect();
    const [cx, cy] = toPage(r.left + r.width / 2, r.top + r.height / 2);
    // words that were moved away or deleted are only a ghost in the text layer: don't bring them back
    if (vacated(cx, cy)) return;

    // already editing this text? reopen that edit instead of stacking a second one
    const existing = ed.annots.find(
      (a) => a.page === index && a.type === 'replace' && a.orig && cx >= a.orig.x && cx <= a.orig.x + a.orig.w && cy >= a.orig.y && cy <= a.orig.y + a.orig.h,
    );
    if (existing) {
      ed.select(existing.id);
      ed.edit(existing.id);
      return;
    }

    let [x, y] = toPage(r.left, r.top);
    let w = r.width / zoom;
    let h = r.height / zoom;
    const itemIdx = Number(span.dataset.item);
    const item = textItems.current[itemIdx];
    let text = span.textContent;
    let lastIdx = itemIdx;

    // exact geometry from the PDF text item (scale-1 page units)
    let fontSize = Math.max(4, Math.round(h * 0.9 * 2) / 2);
    let baseline: number | undefined;
    let startX: number | undefined;
    let pdfFontName = '';
    if (item) {
      const g = itemGeom(item);
      fontSize = Math.round(g.size * 100) / 100;
      baseline = g.baseline;
      startX = g.startX;
      pdfFontName = fontNameOf(item);

      // Word & co. chop lines into fragments ("Merchant Nam" + "e:"). Join every fragment on
      // this line that shares the font and size, like Acrobat's text blocks.
      const run = joinLineRun(itemIdx);
      if (run.length > 1) {
        const gs = run.map((i) => itemGeom(textItems.current[i]));
        const left = Math.min(...gs.map((q) => q.startX));
        const right = Math.max(...gs.map((q) => q.startX + q.w));
        text = '';
        let prevEnd = -1;
        run.forEach((i, k) => {
          const s: string = textItems.current[i].str;
          if (k > 0 && gs[k].startX - prevEnd > g.size * 0.18 && !text.endsWith(' ') && !s.startsWith(' ')) text += ' ';
          text += s;
          prevEnd = gs[k].startX + gs[k].w;
        });
        startX = left;
        x = left - 1;
        w = right - left + 2;
        y = g.rect.y;
        h = g.rect.h;
        lastIdx = run[run.length - 1];
      } else {
        x = g.rect.x;
        y = g.rect.y;
        w = g.rect.w;
        h = g.rect.h;
      }
    }
    const bold = /bold|black|heavy|semibold|demi/i.test(pdfFontName);
    const italic = item ? isItalic(item, pdfFontName) : /italic|oblique/i.test(pdfFontName);
    const fam = (span.style.fontFamily + ' ' + pdfFontName).toLowerCase();
    const font = /courier|mono/.test(fam) ? 'mono' : /times|serif|georgia|garamond|cambria|book/.test(fam) && !/sans/.test(fam) ? 'serif' : 'sans';
    const id = uid();
    const box = { x, y, w, h };
    const canvas = canvasRef.current!;
    ed.addAnnot(
      {
        id, page: index, type: 'replace', ...box, orig: box,
        text, origText: text, origWidth: item ? w - 2 : undefined, fontSize, color: sampleInkRect(canvas, box, canvas.width / size.w), bg: '#ffffff', itemIndex: item ? lastIdx : undefined,
        font, bold, italic, baseline, startX, sourceFace: pdfFontName,
      },
      true,
    );
    if (pdfFontName) previewFace(pdf, index, pdfFontName).then((family) => {
      if (family) ed.changeAnnot(id, a => a.type === 'replace' && a.sourceFace === pdfFontName ? { ...a, previewFamily: family } : a, false);
    });
    // upgrade to the exact installed typeface once we know it
    if (pdfFontName)
      window.acro.matchFont(pdfFontName).then((m) => {
        if (m) ed.changeAnnot(id, (a) => ({ ...a, family: m.family, bold: m.bold, italic: !!(a as { italic?: boolean }).italic || m.italic }) as Annot, false);
      });
  };

  const replacements = useMemo(() => ed.annots.filter(a =>
    a.page === index && a.type === 'replace' && a.id !== ed.editingId
  ), [ed.annots, ed.editingId, index]);
  const previewCanvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<Annot[] | null>(null);
  useEffect(() => {
    if (visible) return;
    const canvas = canvasRef.current!;
    const preview = previewCanvas.current!;
    if (!canvas.width && !preview.width) return;
    // Keep the page frame and annotations in place, but release the large backing
    // stores after a short grace period for fast scrolls and tab switches.
    const timer = window.setTimeout(() => {
      canvas.width = 0;
      preview.width = 0;
      setRendered(false);
      setPainted(null);
    }, PAGE_RELEASE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);
  useEffect(() => {
    if (!visible || !page || !replacements.length) return;
    let active = true;
    let preview: PDFDocumentProxy | undefined;
    let task: ReturnType<PDFPageProxy['render']> | undefined;
    let buffer: HTMLCanvasElement | undefined;
    const paint = async () => {
      const { bake } = await import('../lib/bake');
      if (!active) return;
      const bytes = await bake(await pdf.getData(), replacements.map(a => ({ ...a })), {},
        async () => page.getViewport({ scale: 1 }), {
          loadSystemFont: async (family, bold, italic) => {
            const r = await window.acro.loadFont({ family, bold, italic });
            return r ? { data: r.data, italic: (r as { italic?: boolean }).italic } : null;
          },
        });
      if (!active) return;
      preview = await loadPdf(bytes);
      try {
        if (!active) return;
        const sheet = await preview.getPage(index + 1);
        if (!active) return;
        const viewport = sheet.getViewport({ scale: zoom * (window.devicePixelRatio || 1) });
        buffer = document.createElement('canvas');
        buffer.width = Math.ceil(viewport.width);
        buffer.height = Math.ceil(viewport.height);
        task = sheet.render({ viewport, canvasContext: buffer.getContext('2d')!, annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS });
        await task.promise;
        const target = previewCanvas.current;
        if (!active || !target) return;
        target.width = buffer.width;
        target.height = buffer.height;
        target.getContext('2d')!.drawImage(buffer, 0, 0);
        setPainted(replacements);
      } finally {
        if (buffer) buffer.width = 0;
        await preview.destroy();
      }
    };
    const timer = window.setTimeout(() => { paint().catch(() => {}); }, 100);
    return () => { active = false; task?.cancel(); window.clearTimeout(timer); };
  }, [pdf, page, index, zoom, visible, replacements]);
  const showPreview = painted === replacements && visible;
  const pageAnnots = ed.annots.filter((a) => a.page === index && !(a.type === 'field' && a.gone));
  // existing form fields being edited are drawn as boxes instead of live inputs
  const editedWidgets = new Set(ed.annots.filter((a): a is FieldAnnot => a.type === 'field' && !!a.srcField).map((a) => a.srcField!.id));
  const pageHits = ed.hits.map((h, i) => ({ ...h, i })).filter((h) => h.page === index);
  const W = size.w * zoom;
  const H = size.h * zoom;
  const textOnTop = tool === 'select' || tool === 'editText' || MARKUP_TOOLS.has(tool);

  return (
    <div
      ref={wrapRef}
      className={`page tool-${tool}`}
      style={{ width: W, height: H, ['--scale-factor' as any]: zoom, ['--user-unit' as any]: 1, ['--total-scale-factor' as any]: zoom }}
      data-page={index}
      onPointerDown={onWrapPointerDown}
      onPointerUp={onWrapPointerUp}
    >
      <canvas ref={canvasRef} className="page-canvas" width={0} height={0} style={{ width: W, height: H }} />
      <canvas ref={previewCanvas} className="page-canvas" width={0} height={0} aria-hidden="true"
        style={{ width: W, height: H, display: showPreview ? 'block' : 'none', pointerEvents: 'none' }} />
      {!rendered && <div className="page-loading">Loading page {index + 1}…</div>}
      <div ref={textRef} className={`textLayer ${textOnTop ? 'on-top' : ''}`} onClick={onTextClick} />

      {/* annotations */}
      <svg className="annot-svg" width={W} height={H}>
        {pageHits.map((h) => (
          <rect
            key={'h' + h.i}
            x={h.rect.x * zoom}
            y={h.rect.y * zoom}
            width={h.rect.w * zoom}
            height={h.rect.h * zoom}
            className={h.i === ed.activeHit ? 'hit active' : 'hit'}
          />
        ))}
        {[...pageAnnots, ...(draft ? [draft] : [])].map((a) => (
          <SvgAnnot key={a.id} a={a} zoom={zoom} />
        ))}
      </svg>
      <div className="annot-html">
        {pageAnnots.map((a) => (
          <HtmlAnnot key={a.id} a={a} painted={showPreview && replacements.includes(a)} />
        ))}
        {draft && <HtmlAnnot a={draft} draft />}
      </div>

      {/* live form fields */}
      <div className="form-layer">
        {widgets.filter((w) => !editedWidgets.has(w.id)).map((w) => (
          <FormField key={w.id} w={w} page={page!} index={index} />
        ))}
      </div>

      {!textOnTop && <div className="capture" onPointerDown={onCapturePointerDown} />}
      {marquee && <div className="marquee" style={{ left: marquee.x * zoom, top: marquee.y * zoom, width: marquee.w * zoom, height: marquee.h * zoom }} />}
      <div className="page-number">{index + 1}</div>
    </div>
  );
}

/**
 * Is this text italic? Many PDFs have no italic font at all: Word slants an upright face (Tahoma, Calibri Light…)
 * with the text matrix, so the name says nothing. A slant shows as the "up" direction not being square to the baseline.
 */
export function isItalic(item: { transform?: number[] }, fontName: string) {
  if (/italic|oblique|[-_,](?:it|ital|obl)\b/i.test(fontName)) return true;
  const t = item.transform;
  if (!t || t.length < 4) return false;
  const [a, b, c, d] = t;
  const n = Math.hypot(a, b) * Math.hypot(c, d);
  return n > 0 && Math.abs((a * c + b * d) / n) > 0.1; // sin(angle): 0.1 is about 6 degrees
}

const measureCtx = document.createElement('canvas').getContext('2d')!;
/**
 * Extra space per word gap the document used on this line (justified paragraphs), in page units.
 * Same idea as the PDF's own word spacing: the original run's width minus its natural width,
 * spread over its spaces. The saved PDF applies the identical value (see bake.ts).
 */
export function docWordSpacing(a: { origText?: string; origWidth?: number; fontSize: number; family?: string; previewFamily?: string; bold?: boolean; italic?: boolean }) {
  if (!a.origText || !a.origWidth) return 0;
  const spaces = (a.origText.match(/ /g) || []).length;
  if (!spaces) return 0;
  measureCtx.font = `${a.italic ? 'italic ' : ''}${a.bold ? 700 : 400} ${a.fontSize}px "${a.previewFamily || a.family || 'Arial'}", sans-serif`;
  const extra = (a.origWidth - measureCtx.measureText(a.origText).width) / spaces;
  return Math.max(-a.fontSize * 0.15, Math.min(a.fontSize * 1.5, extra));
}

/** Is anything printed inside this rect (page units), or is it blank paper? */
function areaHasInk(canvas: HTMLCanvasElement, r: Rect, k: number): boolean {
  try {
    const x = Math.max(0, Math.floor(r.x * k)), y = Math.max(0, Math.floor(r.y * k));
    const w = Math.min(canvas.width - x, Math.ceil(r.w * k)), h = Math.min(canvas.height - y, Math.ceil(r.h * k));
    if (w < 1 || h < 1) return false;
    const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i] + d[i + 1] + d[i + 2] < 690) return true;
    return false;
  } catch {
    return false;
  }
}

/** Same as sampleInk, for a rect in page units (k = canvas pixels per page unit). */
function sampleInkRect(canvas: HTMLCanvasElement, r: Rect, k: number): string {
  try {
    const x = Math.max(0, Math.floor(r.x * k)), y = Math.max(0, Math.floor(r.y * k));
    const w = Math.max(1, Math.min(canvas.width - x, Math.ceil(r.w * k)));
    const h = Math.max(1, Math.min(canvas.height - y, Math.ceil(r.h * k)));
    const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
    let best = 766;
    let rgb = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] + d[i + 1] + d[i + 2];
      if (d[i + 3] > 200 && lum < best) {
        best = lum;
        rgb = [d[i], d[i + 1], d[i + 2]];
      }
    }
    if (best < 120) return '#000000';
    return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  } catch {
    return '#000000';
  }
}

/** Darkest ink inside the clicked text: the original text colour (black for most documents). */
function sampleInk(canvas: HTMLCanvasElement, r: DOMRect, wrap: HTMLElement): string {
  try {
    const wr = wrap.getBoundingClientRect();
    const sx = canvas.width / wr.width;
    const sy = canvas.height / wr.height;
    const x = Math.max(0, Math.floor((r.left - wr.left) * sx));
    const y = Math.max(0, Math.floor((r.top - wr.top) * sy));
    const w = Math.max(1, Math.min(canvas.width - x, Math.ceil(r.width * sx)));
    const h = Math.max(1, Math.min(canvas.height - y, Math.ceil(r.height * sy)));
    const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
    let best = 766;
    let rgb = [0, 0, 0];
    for (let k = 0; k < d.length; k += 4) {
      const lum = d[k] + d[k + 1] + d[k + 2];
      if (d[k + 3] > 200 && lum < best) {
        best = lum;
        rgb = [d[k], d[k + 1], d[k + 2]];
      }
    }
    // near-black anti-aliasing noise -> pure black
    if (best < 120) return '#000000';
    return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  } catch {
    return '#000000';
  }
}

function mergeLineRects(rs: Rect[]): Rect[] {
  const sorted = [...rs].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Rect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - r.y) < r.h * 0.5 && r.x <= last.x + last.w + 3) {
      const x2 = Math.max(last.x + last.w, r.x + r.w);
      const y2 = Math.max(last.y + last.h, r.y + r.h);
      last.x = Math.min(last.x, r.x);
      last.y = Math.min(last.y, r.y);
      last.w = x2 - last.x;
      last.h = y2 - last.y;
    } else out.push({ ...r });
  }
  return out;
}

function arrowHead(a: { x1: number; y1: number; x2: number; y2: number; width: number }, z: number) {
  const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
  const len = Math.max(8, a.width * 4) * z;
  const ex = a.x2 * z, ey = a.y2 * z;
  return [Math.PI - 0.45, Math.PI + 0.45].map((d) => `M${ex},${ey}L${ex + len * Math.cos(ang + d)},${ey + len * Math.sin(ang + d)}`).join('');
}

function SvgAnnot({ a, zoom: z }: { a: Annot; zoom: number }) {
  const ed = useEditor();
  const sel = ed.selectedIds.includes(a.id);
  const interactive = ed.tool === 'select';
  const onDown = (e: React.PointerEvent) => interactive && startMove(e, a, ed, z);
  const common = { onPointerDown: onDown, className: `svg-annot ${sel ? 'selected' : ''} ${interactive ? 'interactive' : ''}` };
  switch (a.type) {
    case 'highlight':
      return (
        <g {...common} style={{ mixBlendMode: 'multiply' }}>
          {a.rects.map((r, i) => (
            <rect key={i} x={r.x * z} y={r.y * z} width={r.w * z} height={r.h * z} fill={a.color} opacity={0.4} />
          ))}
        </g>
      );
    case 'underline':
    case 'strike':
      return (
        <g {...common}>
          {a.rects.map((r, i) => {
            const yy = (a.type === 'underline' ? r.y + r.h * 0.95 : r.y + r.h * 0.55) * z;
            return (
              <g key={i}>
                <rect x={r.x * z} y={r.y * z} width={r.w * z} height={r.h * z} fill="transparent" />
                <line x1={r.x * z} x2={(r.x + r.w) * z} y1={yy} y2={yy} stroke={a.color} strokeWidth={Math.max(0.8, r.h * 0.07) * z} />
              </g>
            );
          })}
        </g>
      );
    case 'ink':
      return (
        <polyline
          {...common}
          points={a.points.map(([x, y]) => `${x * z},${y * z}`).join(' ')}
          fill="none"
          stroke={a.color}
          strokeWidth={a.width * z}
          strokeDasharray={a.dash ? [3 * a.width * z, 2 * a.width * z].join(' ') : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'rect':
      return (
        <rect {...common} x={a.x * z} y={a.y * z} width={a.w * z} height={a.h * z} stroke={a.color} strokeWidth={a.width * z}
          strokeDasharray={a.dash ? [3 * a.width * z, 2 * a.width * z].join(' ') : undefined} fill={a.fill || 'transparent'} />
      );
    case 'ellipse':
      return (
        <ellipse
          {...common}
          cx={(a.x + a.w / 2) * z}
          cy={(a.y + a.h / 2) * z}
          rx={(a.w / 2) * z}
          ry={(a.h / 2) * z}
          stroke={a.color}
          strokeWidth={a.width * z}
          strokeDasharray={a.dash ? [3 * a.width * z, 2 * a.width * z].join(' ') : undefined}
          fill={a.fill || 'transparent'}
        />
      );
    case 'mark': {
      const s = a.size * z;
      const cx = a.x * z;
      const cy = a.y * z;
      return (
        <g {...common}>
          <rect x={cx - s / 2} y={cy - s / 2} width={s} height={s} fill="transparent" />
          {a.kind === 'dot' ? (
            <circle cx={cx} cy={cy} r={s * 0.28} fill={a.color} />
          ) : (
            markStrokes(a.kind).map((pts, i) => (
              <polyline
                key={i}
                points={pts.map(([px, py]) => `${cx + px * s},${cy + py * s}`).join(' ')}
                fill="none"
                stroke={a.color}
                strokeWidth={Math.max(1, s * 0.13)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))
          )}
        </g>
      );
    }
    case 'line':
    case 'arrow':
      return (
        <g {...common}>
          <line x1={a.x1 * z} y1={a.y1 * z} x2={a.x2 * z} y2={a.y2 * z} stroke="transparent" strokeWidth={Math.max(10, a.width * z)} />
          <path
            d={`M${a.x1 * z},${a.y1 * z}L${a.x2 * z},${a.y2 * z}${a.type === 'arrow' ? arrowHead(a, z) : ''}`}
            stroke={a.color}
            strokeWidth={a.width * z}
          strokeDasharray={a.dash ? [3 * a.width * z, 2 * a.width * z].join(' ') : undefined}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    default:
      return null;
  }
}

function startMove(e: React.PointerEvent, a: Annot, ed: ReturnType<typeof useEditor>, zoom: number) {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  // Shift/Ctrl+click adds the item to the selection, or takes it out again
  if (e.shiftKey || e.ctrlKey || e.metaKey) {
    const ids = ed.selectedIds;
    ed.selectMany(ids.includes(a.id) ? ids.filter((x) => x !== a.id) : [...ids, a.id]);
    return;
  }
  // grabbing one item of a group drags the whole group
  const group = ed.selectedIds.length > 1 && ed.selectedIds.includes(a.id) ? ed.selectedIds : null;
  const opensEditor = !group && (a.type === 'text' || a.type === 'replace' || (a.type === 'note' && ed.selectedId === a.id));
  if (!group) ed.select(a.id);
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  let last = [0, 0];
  const move = (ev: PointerEvent) => {
    const dx = (ev.clientX - sx) / zoom, dy = (ev.clientY - sy) / zoom;
    if (!moved && Math.hypot(dx, dy) * zoom < 3) return;
    if (!moved) ed.pushHistory();
    moved = true;
    const ddx = dx - last[0], ddy = dy - last[1];
    last = [dx, dy];
    for (const id of group || [a.id]) ed.changeAnnot(id, (cur) => moveAnnotBy(cur, ddx, ddy), false);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    // a plain click (no drag) on one item of a group picks just that item
    if (!moved && group) ed.select(a.id);
    if (!moved && opensEditor) ed.edit(a.id);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

import { moveAnnot as moveAnnotBy } from '../lib/util';

/** Drag the knob around the box centre; angle follows the pointer. Shift snaps to 15°. */
function startRotate(e: React.PointerEvent, a: Annot, ed: ReturnType<typeof useEditor>) {
  e.stopPropagation();
  e.preventDefault();
  ed.pushHistory();
  const el = (e.currentTarget as HTMLElement).parentElement!;
  const r = el.getBoundingClientRect(); // bounding box of the rotated element: its centre is the pivot
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const move = (ev: PointerEvent) => {
    let deg = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
    if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
    deg = ((Math.round(deg) % 360) + 360) % 360;
    ed.changeAnnot(a.id, (c) => ({ ...c, rotation: deg }) as Annot, false);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function startResize(e: React.PointerEvent, a: Annot & Rect, ed: ReturnType<typeof useEditor>, zoom: number) {
  e.stopPropagation();
  e.preventDefault();
  ed.pushHistory();
  const sx = e.clientX, sy = e.clientY;
  const { w: w0, h: h0 } = a;
  const keepAspect = a.type === 'image';
  const move = (ev: PointerEvent) => {
    let w = Math.max(8, w0 + (ev.clientX - sx) / zoom);
    let h = Math.max(8, h0 + (ev.clientY - sy) / zoom);
    if (keepAspect !== ev.shiftKey) h = (w * h0) / w0;
    ed.changeAnnot(a.id, (cur) => ({ ...cur, w, h }) as Annot, false);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function HtmlAnnot({ a, draft, painted }: { a: Annot; draft?: boolean; painted?: boolean }) {
  const ed = useEditor();
  const z = ed.zoom;
  const sel = ed.selectedIds.includes(a.id) && !draft;
  // resize/rotate handles and a note's comment box only for a single selected item, not a group
  const only = sel && ed.selectedId === a.id;
  const editing = ed.editingId === a.id;
  // in Edit text mode, existing text boxes (imported from the PDF) are clickable too
  const interactive = !draft && (ed.tool === 'select' || (ed.tool === 'editText' && a.type === 'replace' && !!a.srcAnnot));
  const taRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (editing && taRef.current) {
      taRef.current.focus();
      if (a.type === 'replace') taRef.current.select();
    }
  }, [editing]);

  // auto-grow text boxes while typing
  useLayoutEffect(() => {
    if (!editing || !taRef.current || (a.type !== 'text' && a.type !== 'replace')) return;
    const ta = taRef.current;
    const needH = ta.scrollHeight / z;
    const needW = ta.scrollWidth / z;
    if (needH > a.h + 0.5 || (a.type === 'replace' && needW > a.w + 0.5))
      ed.changeAnnot(a.id, (c) => ({ ...c, h: Math.max((c as any).h, needH), w: a.type === 'replace' ? Math.max((c as any).w, needW) : (c as any).w }) as Annot, false);
  });

  const b = annotBounds(a);
  const box = { left: b.x * z, top: b.y * z, width: b.w * z, height: b.h * z };
  const canSpin = a.type === 'image' || a.type === 'text';
  const spin = canSpin ? (a as { rotation?: number }).rotation || 0 : 0;
  const onDown = (e: React.PointerEvent) => {
    if (!interactive || editing) return;
    if (ed.tool === 'editText') {
      e.stopPropagation();
      ed.select(a.id);
      ed.edit(a.id);
      return;
    }
    startMove(e, a, ed, z);
  };
  const onDbl = () => {
    if (a.type === 'text' || a.type === 'replace' || a.type === 'note') ed.edit(a.id);
  };

  let body: React.ReactNode = null;
  switch (a.type) {
    case 'text':
    case 'replace': {
      const st: React.CSSProperties = {
        fontSize: a.fontSize * z,
        color: a.color,
        background: a.bg || 'transparent',
        fontWeight: a.bold ? 700 : 400,
        fontStyle: a.italic ? 'italic' : undefined,
        padding: 2 * z,
        fontFamily: a.previewFamily || (a.family
          ? `"${a.family}", ${a.font === 'serif' ? 'serif' : a.font === 'mono' ? 'monospace' : 'sans-serif'}`
          : a.font === 'serif'
            ? '"Times New Roman", Times, serif'
            : a.font === 'mono'
              ? '"Courier New", Courier, monospace'
              : undefined),
        whiteSpace: a.type === 'replace' || a.wrap === false ? 'pre' : undefined,
        textAlign: a.align,
      };
      if (a.type === 'replace' && a.orig) st.background = 'transparent'; // only the original word is hidden (see cover below)
      if (a.type === 'replace' && a.baseline !== undefined && a.startX !== undefined) {
        // sit the preview on the baseline (≈0.9em ascent + 0.1em half-leading) and start x; extra lines
        // sit 1.2em apart, the same spacing the saved PDF uses (bake.ts)
        st.lineHeight = 1.2;
        const padTop = (a.baseline - a.y - a.fontSize) * z;
        st.padding = `${Math.max(0, padTop)}px 0 0 ${Math.max(0, (a.startX - a.x) * z)}px`;
        // a tight box (top under one em above the baseline): lift the text instead of letting it sink
        if (padTop < 0) st.top = padTop;
        const ws = docWordSpacing(a);
        if (ws) st.wordSpacing = ws * z;
      }
      // preview-only: hide exactly the original word (on save it is removed from the PDF itself)
      const cover =
        a.type === 'replace' && a.orig ? (
          <div
            className="orig-cover"
            style={{
              left: (a.orig.x + 0.75 - b.x) * z,
              top: (a.orig.y + 0.5 - b.y) * z,
              width: Math.max(0, a.orig.w - 1.5) * z,
              height: Math.max(0, a.orig.h - 1) * z,
            }}
          />
        ) : null;
      body = (
        <>
          {cover}
          {editing ? (
            <textarea
              ref={taRef}
              className="text-edit"
              rows={1}
              style={st}
              value={a.text}
              onChange={(e) => ed.changeAnnot(a.id, (c) => ({ ...c, text: e.target.value }) as Annot, false)}
              onBlur={() => {
                ed.edit(null);
                if (!a.text.trim() && a.type === 'text') ed.removeAnnot(a.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
                // let app shortcuts like Ctrl+S through; plain typing stays in the box
                if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') e.stopPropagation();
              }}
            />
          ) : (
            <div className="text-view" style={st}>
              {a.text}
            </div>
          )}
        </>
      );
      break;
    }
    case 'move':
      body = (
        <>
          {(a.dx !== 0 || a.dy !== 0) && (a.picture && a.snapshot ? (
            // a picture: erase only its own ink at the old spot (a white box would also wipe lines and words around it)
            <img src={a.snapshot} draggable={false} alt="" className="move-erase" style={{ left: -a.dx * z, top: -a.dy * z, width: a.from.w * z, height: a.from.h * z }} />
          ) : (
            // the original spot, emptied (preview; on save the objects really move)
            <div className="orig-cover" style={{ left: -a.dx * z, top: -a.dy * z, width: a.from.w * z, height: a.from.h * z }} />
          ))}
          {a.snapshot && <img src={a.snapshot} draggable={false} alt="" className="move-snap" />}
          <div className="move-frame" />
        </>
      );
      break;
    case 'field':
      body = <FieldPreview a={a} z={z} />;
      break;
    case 'whiteout':
      body = <div className="fill" style={{ background: a.color }} />;
      break;
    case 'redact':
      body = <div className="fill redact" />;
      break;
    case 'image':
      body = <img src={a.dataUrl} draggable={false} alt={a.label || 'image'} style={a.label === 'signature' || a.label === 'initials' || a.label === 'stamp' ? { mixBlendMode: 'multiply' } : undefined} />;
      break;
    case 'note':
      body = (
        <>
          <div className="note-icon" style={{ background: a.color }}>
            <Icon name="note" size={14 * Math.min(z, 1.6)} />
          </div>
          {(editing || only) && (
            <div className="note-pop" onPointerDown={(e) => e.stopPropagation()}>
              <textarea
                ref={editing ? taRef : undefined}
                placeholder="Write a comment…"
                value={a.text}
                onChange={(e) => ed.changeAnnot(a.id, (c) => ({ ...c, text: e.target.value }) as Annot, false)}
                onFocus={() => ed.edit(a.id)}
                onBlur={() => ed.edit(null)}
                onKeyDown={(e) => {
                  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') e.stopPropagation();
                }}
              />
            </div>
          )}
        </>
      );
      break;
    default:
      // vector annotations render in SVG; only draw selection chrome here
      if (!sel) return null;
  }

  return (
    <div
      className={`html-annot t-${a.type} ${sel ? 'selected' : ''} ${interactive ? 'interactive' : ''} ${body ? '' : 'chrome-only'}`}
      style={{ ...box, transform: spin ? `rotate(${spin}deg)` : undefined }}
      onPointerDown={body ? onDown : undefined}
      onDoubleClick={onDbl}
    >
      {painted ? null : body}
      {only && isBoxAnnot(a) && (
        <div className="resize-handle" onPointerDown={(e) => startResize(e, a as Annot & Rect, ed, z)} />
      )}
      {only && canSpin && (
        <div className="rotate-handle" title="Drag to rotate · Shift snaps to 15°" onPointerDown={(e) => startRotate(e, a, ed)}>
          <Icon name="rotR" size={12} />
        </div>
      )}
    </div>
  );
}

function FormField({ w, page, index }: { w: Widget; page: PDFPageProxy; index: number }) {
  const ed = useEditor();
  const vp = page.getViewport({ scale: ed.zoom });
  const [x1, y1, x2, y2] = vp.convertToViewportRectangle(w.rect);
  const style: React.CSSProperties = {
    left: Math.min(x1, x2),
    top: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
  const stored = ed.form[w.fieldName];
  const disabled = w.readOnly || ed.tool !== 'select';
  const h = Math.abs(y2 - y1);

  if (w.fieldType === 'Tx') {
    const value = (stored ?? w.fieldValue ?? '') as string;
    const fs = Math.min(h * 0.68, 14 * ed.zoom);
    const common = {
      className: 'ff ff-text',
      style: { ...style, fontSize: w.multiLine ? 11 * ed.zoom : fs },
      value: String(value),
      disabled,
      maxLength: w.maxLen || undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ed.setFormValue(w.fieldName, e.target.value),
      onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
      title: w.fieldName,
    };
    return w.multiLine ? <textarea {...common} /> : <input {...common} />;
  }
  if (w.fieldType === 'Btn' && w.checkBox) {
    const checked = stored !== undefined ? !!stored : !!w.fieldValue && w.fieldValue !== 'Off';
    return (
      <input
        type="checkbox"
        className="ff ff-check"
        style={style}
        checked={checked}
        disabled={disabled}
        title={w.fieldName}
        onChange={(e) => ed.setFormValue(w.fieldName, e.target.checked)}
      />
    );
  }
  if (w.fieldType === 'Btn' && w.radioButton) {
    const cur = stored !== undefined ? stored : w.fieldValue;
    return (
      <input
        type="radio"
        className="ff ff-check"
        style={style}
        name={`${index}-${w.fieldName}`}
        checked={cur === w.buttonValue}
        disabled={disabled}
        title={`${w.fieldName}: ${w.buttonValue}`}
        onChange={() => ed.setFormValue(w.fieldName, w.buttonValue || '')}
      />
    );
  }
  if (w.fieldType === 'Ch' && w.options) {
    const value = String(stored ?? (Array.isArray(w.fieldValue) ? w.fieldValue[0] : w.fieldValue) ?? '');
    return (
      <select
        className="ff ff-select"
        style={{ ...style, fontSize: Math.min(h * 0.6, 13 * ed.zoom) }}
        value={value}
        disabled={disabled}
        title={w.fieldName}
        onChange={(e) => ed.setFormValue(w.fieldName, e.target.value)}
      >
        <option value="" />
        {w.options.map((o) => (
          <option key={o.exportValue} value={o.exportValue}>
            {o.displayValue}
          </option>
        ))}
      </select>
    );
  }
  if (w.fieldType === 'Sig') {
    return (
      <button
        className="ff ff-sig"
        style={style}
        disabled={ed.tool !== 'select'}
        onClick={() => {
          const r = Math.min(x1, x2) / ed.zoom;
          ed.signField(index, { x: r, y: Math.min(y1, y2) / ed.zoom, w: Math.abs(x2 - x1) / ed.zoom, h: Math.abs(y2 - y1) / ed.zoom });
        }}
      >
        <Icon name="sign" size={14} /> Sign here
      </button>
    );
  }
  return null;
}

export const PageView = memo(PageViewInner);
export { DRAW_TOOLS };
