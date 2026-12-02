import { useState } from 'react';
import { Modal } from './Modal';
import { PAPER_SIZES, TEMPLATES, type NewDocOptions } from '../lib/newDoc';

const KEY = 'acro.newPdf.v1';
const DEFAULTS: NewDocOptions = { paper: 'a4', landscape: false, template: 'blank', pages: 1, title: '' };
const load = (): NewDocOptions => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}'), title: '' };
  } catch {
    return DEFAULTS;
  }
};

/** New PDF: pick a paper size and a starting template (blank, lined, forms, invoice...). */
export function NewPdfDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (o: NewDocOptions) => void }) {
  const [o, setO] = useState<NewDocOptions>(load);
  const tpl = TEMPLATES.find((t) => t.id === o.template) || TEMPLATES[0];
  const paper = PAPER_SIZES.find((p) => p.id === o.paper) || PAPER_SIZES[0];
  const pw = o.landscape ? paper.h : paper.w;
  const ph = o.landscape ? paper.w : paper.h;
  const go = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ paper: o.paper, landscape: o.landscape, template: o.template, pages: o.pages }));
    } catch {
      /* ignore */
    }
    onCreate(o);
  };
  const titled = ['letterhead', 'form', 'request', 'invoice', 'notes', 'checklist', 'attendance'].includes(o.template);
  return (
    <Modal
      title="New PDF"
      onClose={onClose}
      width={620}
      footer={
        <button className="primary" onClick={go}>
          Create
        </button>
      }
    >
      <div className="newpdf">
        <div className="newpdf-tpls" role="listbox" aria-label="Templates">
          {TEMPLATES.map((t) => (
            <button key={t.id} role="option" aria-selected={o.template === t.id} className={'newpdf-tpl' + (o.template === t.id ? ' on' : '')} onClick={() => setO({ ...o, template: t.id })}>
              <b>{t.title}</b>
              <span>{t.fillable ? 'Fillable' : 'Plain'}</span>
            </button>
          ))}
        </div>
        <div className="newpdf-side">
          <div className="newpdf-sheet" style={{ aspectRatio: `${pw} / ${ph}` }} aria-hidden="true" />
          <p className="muted small-text">{tpl.desc}</p>
          <label className="field-row">
            Paper size
            <select value={o.paper} onChange={(e) => setO({ ...o, paper: e.target.value })}>
              {PAPER_SIZES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="seg">
            <button className={!o.landscape ? 'on' : ''} onClick={() => setO({ ...o, landscape: false })}>
              Portrait
            </button>
            <button className={o.landscape ? 'on' : ''} onClick={() => setO({ ...o, landscape: true })}>
              Landscape
            </button>
          </div>
          <label className="field-row">
            Pages
            <input type="number" min={1} max={200} value={o.pages} onChange={(e) => setO({ ...o, pages: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })} />
          </label>
          {titled && (
            <label className="field-row">
              {o.template === 'letterhead' ? 'Company name' : 'Title'}
              <input type="text" value={o.title || ''} placeholder={o.template === 'letterhead' ? 'Your company name' : tpl.title} onChange={(e) => setO({ ...o, title: e.target.value })} />
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
}
