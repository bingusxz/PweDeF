import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../lib/pdf';
import { Icon } from './Icon';

export interface PageActions {
  rotate(indices: number[], delta: number): void;
  remove(indices: number[]): void;
  extract(indices: number[]): void;
  duplicate(indices: number[]): void;
  copy(indices: number[]): void;
  paste(at: number): void;
  insertBlank(at: number): void;
  insertFile(at: number): void;
  reorder(order: number[]): void;
  goto(i: number): void;
}

export function Thumbnails({
  pdf,
  rev,
  current,
  busy,
  canPaste,
  actions,
}: {
  pdf: PDFDocumentProxy;
  rev: number;
  current: number;
  busy: boolean;
  canPaste: boolean;
  actions: PageActions;
}) {
  const n = pdf.numPages;
  const [sel, setSel] = useState<number[]>([]);
  const anchor = useRef(0);
  const [dragOver, setDragOver] = useState<number | null>(null);

  useEffect(() => {
    setSel([]);
  }, [rev]);

  const click = (i: number, e: React.MouseEvent | React.KeyboardEvent) => {
    if (e.shiftKey) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)];
      setSel(Array.from({ length: b - a + 1 }, (_, k) => a + k));
    } else if (e.ctrlKey || e.metaKey) {
      setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
      anchor.current = i;
    } else {
      setSel([i]);
      anchor.current = i;
      actions.goto(i);
    }
  };

  const target = sel.length ? [...sel].sort((a, b) => a - b) : [current];
  const insertAt = target[target.length - 1] + 1;

  const drop = (to: number, e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const from = Number(e.dataTransfer.getData('text/acro-page'));
    if (Number.isNaN(from)) return;
    const moving = sel.includes(from) ? [...sel].sort((a, b) => a - b) : [from];
    const rest = Array.from({ length: n }, (_, i) => i).filter((i) => !moving.includes(i));
    const insertAt = rest.filter((i) => i < to).length;
    const order = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)];
    if (order.some((v, i) => v !== i)) actions.reorder(order);
  };

  return (
    <div className="thumbs-panel" onKeyDown={(e) => {
      if (busy || !(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        e.preventDefault();
        actions.copy(target);
      } else if (key === 'v' && canPaste) {
        e.preventDefault();
        actions.paste(insertAt);
      }
    }}>
      <div className="panel-toolbar">
        <button className="icon-btn" title="Rotate left" onClick={() => actions.rotate(target, -90)}>
          <Icon name="rotL" />
        </button>
        <button className="icon-btn" title="Rotate right" onClick={() => actions.rotate(target, 90)}>
          <Icon name="rotR" />
        </button>
        <button className="icon-btn" title="Extract to new PDF" onClick={() => actions.extract(target)}>
          <Icon name="extract" />
        </button>
        <button className="icon-btn" title="Insert blank page after selection" onClick={() => actions.insertBlank(insertAt)}>
          <Icon name="plus" />
        </button>
        <button className="icon-btn" title="Insert pages from PDF after" onClick={() => actions.insertFile(insertAt)}>
          <Icon name="merge" />
        </button>
        <button className="icon-btn danger" title="Delete pages" onClick={() => actions.remove(target)}>
          <Icon name="trash" />
        </button>
      </div>
      <div className="panel-toolbar page-copy-actions">
        <button className="icon-btn" title="Duplicate selected pages" onClick={() => actions.duplicate(target)}>Duplicate</button>
        <button className="icon-btn" title="Copy selected pages (Ctrl+C)" onClick={() => actions.copy(target)}>Copy</button>
        <button className="icon-btn" title="Paste copied pages after selection (Ctrl+V)" disabled={!canPaste} onClick={() => actions.paste(insertAt)}>Paste</button>
      </div>
      <div className="panel-hint">
        {sel.length > 1 ? `${sel.length} pages selected` : 'Click, Ctrl/Shift-click to select · drag to reorder'}
      </div>
      <div className="thumbs">
        {Array.from({ length: n }, (_, i) => (
          <div
            key={`${rev}-${i}`}
            className={`thumb ${sel.includes(i) ? 'sel' : ''} ${current === i ? 'current' : ''} ${dragOver === i ? 'drop' : ''}`}
            draggable
            role="button"
            tabIndex={0}
            aria-label={`Page ${i + 1}`}
            aria-pressed={sel.includes(i) || (!sel.length && current === i)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              e.stopPropagation();
              click(i, e);
            }}
            onDragStart={(e) => e.dataTransfer.setData('text/acro-page', String(i))}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(i);
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => drop(i, e)}
            onClick={(e) => click(i, e)}
          >
            <Thumb pdf={pdf} index={i} />
            <span>{i + 1}</span>
          </div>
        ))}
        <div
          className={`thumb-end ${dragOver === n ? 'drop' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(n);
          }}
          onDrop={(e) => drop(n, e)}
        />
      </div>
    </div>
  );
}

function Thumb({ pdf, index }: { pdf: PDFDocumentProxy; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVis(true), { rootMargin: '300px' });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!vis) return;
    let task: any;
    pdf.getPage(index + 1).then((p) => {
      const base = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: (130 / base.width) * (window.devicePixelRatio || 1) });
      const c = ref.current;
      if (!c) return;
      c.width = vp.width;
      c.height = vp.height;
      task = p.render({ canvasContext: c.getContext('2d')!, viewport: vp });
      task.promise.catch(() => {});
    });
    return () => task?.cancel();
  }, [vis, pdf, index]);
  return <canvas ref={ref} className="thumb-canvas" />;
}
