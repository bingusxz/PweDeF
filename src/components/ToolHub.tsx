import { useState } from 'react';
import { Icon } from './Icon';

export type HubAction =
  // need no PDF
  | 'open' | 'merge' | 'compare' | 'batch' | 'wordToPdf' | 'excelToPdf' | 'pptToPdf' | 'imgToPdf' | 'webToPdf' | 'htmlToPdf' | 'txtToPdf'
  // open a PDF, then run inside the editor
  | 'split' | 'pages' | 'editText' | 'sign' | 'redact' | 'watermark' | 'numbers' | 'ocr' | 'compress' | 'flatten'
  | 'toWord' | 'toExcel' | 'toPpt' | 'exportImages' | 'toText' | 'properties' | 'certSign' | 'sigCheck' | 'formDesigner' | 'protect' | 'crop' | 'sheets' | 'headers' | 'pdfa';

interface Tool {
  a: HubAction;
  icon: string;
  title: string;
  desc: string;
  /** shown with a NEW stamp until people know where to find it */
}

/** Tools grouped by job. */
const SECTIONS: { title: string; stock: 'white' | 'yellow' | 'blue' | 'pink' | 'green'; tools: Tool[] }[] = [
  {
    title: 'Edit & sign',
    stock: 'white',
    tools: [
      { a: 'editText', icon: 'filePen', title: 'Edit PDF', desc: 'Change text, add images & shapes' },
      { a: 'sign', icon: 'sign', title: 'Sign', desc: 'Signature, initials, stamps' },
      { a: 'formDesigner', icon: 'formInput', title: 'Form designer', desc: 'Add fillable fields to any PDF' },
      { a: 'certSign', icon: 'shield', title: 'Digital signature', desc: 'Sign with a certificate (.pfx)' },
      { a: 'sigCheck', icon: 'fileCheck', title: 'Check signatures', desc: 'Who signed, was it changed' },
      { a: 'protect', icon: 'lock', title: 'Protect PDF', desc: 'Password and permissions (AES-256)' },
      { a: 'redact', icon: 'redact', title: 'Redact', desc: 'Remove sensitive content for good' },
    ],
  },
  {
    title: 'Label & mark',
    stock: 'green',
    tools: [
      { a: 'watermark', icon: 'water', title: 'Watermark', desc: 'Text across every page' },
      { a: 'numbers', icon: 'hash', title: 'Page numbers', desc: 'Page or Bates numbering' },
      { a: 'headers', icon: 'hash', title: 'Headers and footers', desc: 'Date, file name, page of total' },
      { a: 'properties', icon: 'info', title: 'Properties', desc: 'Title, author, keywords' },
    ],
  },
  {
    title: 'Convert to PDF',
    stock: 'blue',
    tools: [
      { a: 'wordToPdf', icon: 'word', title: 'Word to PDF', desc: 'DOC, DOCX, RTF, ODT, TXT' },
      { a: 'excelToPdf', icon: 'excel', title: 'Excel to PDF', desc: 'XLS, XLSX, CSV, ODS' },
      { a: 'pptToPdf', icon: 'ppt', title: 'PowerPoint to PDF', desc: 'PPT, PPTX, ODP' },
      { a: 'imgToPdf', icon: 'jpg', title: 'Images to PDF', desc: 'JPG, PNG, WEBP, scans' },
      { a: 'webToPdf', icon: 'web', title: 'Web page to PDF', desc: 'Any web address' },
      { a: 'htmlToPdf', icon: 'txt', title: 'HTML or text to PDF', desc: 'HTML, TXT, Markdown' },
    ],
  },
  {
    title: 'Organize',
    stock: 'yellow',
    tools: [
      { a: 'merge', icon: 'merge', title: 'Merge', desc: 'Combine PDFs in your order' },
      { a: 'split', icon: 'split', title: 'Split', desc: 'By page ranges or every N pages' },
      { a: 'pages', icon: 'organize', title: 'Organize pages', desc: 'Reorder, rotate, delete pages' },
      { a: 'crop', icon: 'fit', title: 'Crop pages', desc: 'Trim the margins' },
      { a: 'sheets', icon: 'copy', title: 'Booklet and n-up', desc: 'Several pages per sheet, or a folded booklet' },
      { a: 'compare', icon: 'columns', title: 'Compare PDFs', desc: 'Find what changed between two files' },
    ],
  },
  {
    title: 'Convert from PDF',
    stock: 'pink',
    tools: [
      { a: 'toWord', icon: 'word', title: 'PDF to Word', desc: 'Editable DOCX' },
      { a: 'toExcel', icon: 'excel', title: 'PDF to Excel', desc: 'Tables as rows and columns' },
      { a: 'toPpt', icon: 'ppt', title: 'PDF to PowerPoint', desc: 'One slide per page' },
      { a: 'exportImages', icon: 'jpg', title: 'PDF to images', desc: 'JPG or PNG per page' },
      { a: 'toText', icon: 'txt', title: 'PDF to text', desc: 'All text as .txt' },
    ],
  },
  {
    title: 'Finish & batch',
    stock: 'white',
    tools: [
      { a: 'compress', icon: 'minimize', title: 'Optimize', desc: 'Clean up the file' },
      { a: 'ocr', icon: 'ocr', title: 'Recognize text (OCR)', desc: 'Make scans searchable' },
      { a: 'pdfa', icon: 'fileCheck', title: 'PDF/A archive copy', desc: 'For long-term keeping' },
      { a: 'flatten', icon: 'layers2', title: 'Flatten', desc: 'Lock fields and markup in' },
      { a: 'batch', icon: 'batch', title: 'Batch process', desc: 'One action on many files' },
    ],
  },
];

/** Every tool, for lists that show tools by name (the home screen's own most-used list). */
export const ALL_TOOLS: Tool[] = SECTIONS.flatMap((s) => s.tools);

/** The jobs people come for most. */
const POPULAR: HubAction[] = ['editText', 'sign', 'toWord', 'wordToPdf', 'merge', 'split', 'compress', 'formDesigner'];

type Cat = 'popular' | 'edit' | 'organize' | 'toPdf' | 'fromPdf' | 'finish';
const CATS: { id: Cat; label: string; sections?: string[] }[] = [
  { id: 'popular', label: 'Popular' },
  { id: 'edit', label: 'Edit & sign', sections: ['Edit & sign', 'Label & mark'] },
  { id: 'organize', label: 'Organize', sections: ['Organize'] },
  { id: 'toPdf', label: 'Convert to PDF', sections: ['Convert to PDF'] },
  { id: 'fromPdf', label: 'Convert from PDF', sections: ['Convert from PDF'] },
  { id: 'finish', label: 'Finish & batch', sections: ['Finish & batch'] },
];
const CAT_KEY = 'acro.hubCat';

/** The home screen's tools: a row of categories and a short grid of cards, never the whole list at once. */
export function ToolHub({ onAction, caps, priorityActions }: {
  onAction: (a: HubAction) => void;
  caps: { office: boolean; libreoffice: boolean } | null;
  priorityActions: HubAction[];
}) {
  const [cat, setCat] = useState<Cat>(() => {
    const c = localStorage.getItem(CAT_KEY) as Cat | null;
    return CATS.some((x) => x.id === c) ? c! : 'popular';
  });
  const choose = (c: Cat) => {
    setCat(c);
    try {
      localStorage.setItem(CAT_KEY, c);
    } catch {
      /* ignore */
    }
  };
  const officeMissing = caps && !caps.office && !caps.libreoffice;
  const current = CATS.find((c) => c.id === cat)!;
  const tools: Tool[] =
    cat === 'popular'
      ? [...new Set([...priorityActions, ...POPULAR])].slice(0, POPULAR.length).map((a) => ALL_TOOLS.find((t) => t.a === a)!).filter(Boolean)
      : SECTIONS.filter((s) => current.sections!.includes(s.title)).flatMap((s) => s.tools);
  return (
    <div className="tool-hub">
      <div className="th-cats" role="tablist" aria-label="Tool categories">
        {CATS.map((c) => (
          <button key={c.id} role="tab" aria-selected={c.id === cat} className={`th-cat ${c.id === cat ? 'on' : ''}`} onClick={() => choose(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="th-grid" role="tabpanel" aria-label={current.label}>
        {tools.map((t) => (
          <button key={t.a} className="th-card" onClick={() => onAction(t.a)}>
            <Icon name={t.icon} size={22} className="th-icon" />
            <span className="th-name">{t.title}</span>
            <span className="th-desc">{t.desc}</span>
          </button>
        ))}
      </div>
      {officeMissing && cat === 'toPdf' && <p className="th-note">Word, Excel and PowerPoint need Microsoft Office or the free LibreOffice on this PC.</p>}
    </div>
  );
}
