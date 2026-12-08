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

/** Each section is printed on its own copy stock, like a carbonless form set. */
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

type TabId = 'popular' | 'toPdf' | 'fromPdf' | 'mergeSplit' | 'all';
const TABS: { id: TabId; label: string }[] = [
  { id: 'popular', label: 'Quick tools' },
  { id: 'toPdf', label: 'Convert to PDF' },
  { id: 'fromPdf', label: 'Convert from PDF' },
  { id: 'mergeSplit', label: 'Merge and split' },
  { id: 'all', label: 'All tools' },
];
const MERGE_SPLIT: HubAction[] = ['merge', 'split', 'pages', 'crop', 'sheets', 'compare'];

/** Left: working on a PDF. Right: converting into and out of PDF. */
const COLUMNS = [
  ['Edit & sign', 'Label & mark'],
  ['Organize', 'Finish & batch'],
  ['Convert to PDF', 'Convert from PDF'],
];

const TAB_KEY = 'acro.hubTab';
const loadTab = (): TabId => {
  try {
    const t = localStorage.getItem(TAB_KEY) as TabId | null;
    if (t && TABS.some((x) => x.id === t)) return t;
  } catch {
    /* ignore */
  }
  return 'popular';
};

export function ToolHub({ onAction, caps, priorityActions }: {
  onAction: (a: HubAction) => void;
  caps: { office: boolean; libreoffice: boolean } | null;
  priorityActions: HubAction[];
}) {
  const [tab, setTab] = useState<TabId>(loadTab);
  const pick = (ids: HubAction[]) => ids.map((a) => ALL_TOOLS.find((t) => t.a === a)!).filter(Boolean);
  const byTitle = (title: string) => SECTIONS.find((s) => s.title === title)?.tools ?? [];
  const officeMissing = caps && !caps.office && !caps.libreoffice;
  const choose = (t: TabId) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* ignore */
    }
  };
  const popular = [...new Set([...priorityActions, ...POPULAR])].slice(0, POPULAR.length);
  const tiles: Tool[] = tab === 'popular' ? pick(popular) : tab === 'toPdf' ? byTitle('Convert to PDF') : tab === 'fromPdf' ? byTitle('Convert from PDF') : tab === 'mergeSplit' ? pick(MERGE_SPLIT) : [];

  return (
    <div className="hub">
      <div className="hub-tabs" role="tablist" aria-label="Tool categories" aria-orientation="vertical">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            id={`tool-category-${t.id}`}
            role="tab"
            aria-controls="tool-commands"
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            className={tab === t.id ? 'on' : ''}
            onClick={() => choose(t.id)}
            onKeyDown={(e) => {
              let next = i;
              switch (e.key) {
                case 'ArrowDown': next = (i + 1) % TABS.length; break;
                case 'ArrowUp': next = (i + TABS.length - 1) % TABS.length; break;
                case 'Home': next = 0; break;
                case 'End': next = TABS.length - 1; break;
                default: return;
              }
              e.preventDefault();
              const target = TABS[next];
              choose(target.id);
              document.getElementById(`tool-category-${target.id}`)?.focus();
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="hub-commands" id="tool-commands" role="tabpanel" aria-labelledby={`tool-category-${tab}`}>
        {tab !== 'all' ? (
          <div className="hub-panel tiles">
            {tiles.map((t) => (
              <button key={t.a} className="tile" onClick={() => onAction(t.a)}>
                <Icon name={t.icon} size={20} className="tile-icon" />
                <span className="tile-text">
                  <span className="tile-name">{t.title}</span>
                  <span className="tile-desc">{t.desc}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="hub-panel form-set">
            {COLUMNS.map((col, ci) => (
              <div className="form-col" key={ci}>
                {SECTIONS.filter((s) => col.includes(s.title)).map((s) => (
                  <section key={s.title} className={`form-section stock-${s.stock}`}>
                    <h3 className="form-section-title">{s.title}</h3>
                    <ul className="form-lines">
                      {s.tools.map((t) => (
                        <li key={t.a}>
                          <button className="form-line" title={t.desc} onClick={() => onAction(t.a)}>
                            <Icon name={t.icon} size={18} className="form-line-icon" />
                            <span className="form-line-name">{t.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ))}
          </div>
        )}

        {officeMissing && (tab === 'toPdf' || tab === 'all') && (
          <p className="note-line">Word, Excel and PowerPoint to PDF need Microsoft Office or the free LibreOffice on this PC.</p>
        )}
      </div>
    </div>
  );
}
