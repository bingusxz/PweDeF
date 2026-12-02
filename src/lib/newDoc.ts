import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';

/** Paper sizes in PDF points (1 inch = 72). Portrait. */
export const PAPER_SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: 'a4', label: 'A4 (210 x 297 mm)', w: 595.28, h: 841.89 },
  { id: 'letter', label: 'Letter / Short bond (8.5 x 11 in)', w: 612, h: 792 },
  { id: 'long', label: 'Long bond / Folio (8.5 x 13 in)', w: 612, h: 936 },
  { id: 'legal', label: 'Legal (8.5 x 14 in)', w: 612, h: 1008 },
  { id: 'a3', label: 'A3 (297 x 420 mm)', w: 841.89, h: 1190.55 },
  { id: 'a5', label: 'A5 (148 x 210 mm)', w: 419.53, h: 595.28 },
  { id: 'a6', label: 'A6 (105 x 148 mm)', w: 297.64, h: 419.53 },
  { id: 'b5', label: 'B5 (176 x 250 mm)', w: 498.9, h: 708.66 },
  { id: 'tabloid', label: 'Tabloid (11 x 17 in)', w: 792, h: 1224 },
];

export interface TemplateInfo {
  id: string;
  title: string;
  desc: string;
  fillable?: boolean;
}

export const TEMPLATES: TemplateInfo[] = [
  { id: 'blank', title: 'Blank page', desc: 'An empty page. Add text, shapes, images and signatures yourself.' },
  { id: 'lined', title: 'Lined paper', desc: 'Ruled lines for handwriting or typed notes.' },
  { id: 'grid', title: 'Grid paper', desc: 'Squares for sketches, layouts and tables.' },
  { id: 'letterhead', title: 'Letterhead', desc: 'Company name, address line and a footer rule. Type your letter below.', fillable: true },
  { id: 'form', title: 'Simple form', desc: 'Name, address, contact, date, remarks and a signature line. Fields can be typed into.', fillable: true },
  { id: 'request', title: 'Request form', desc: 'Date, requested by, department, details, approved by. Fields can be typed into.', fillable: true },
  { id: 'invoice', title: 'Invoice / quotation', desc: 'Bill to, number, date, item table with totals. Fields can be typed into.', fillable: true },
  { id: 'notes', title: 'Meeting notes', desc: 'Title, date, attendees, agenda, notes and action items.', fillable: true },
  { id: 'checklist', title: 'Checklist', desc: 'A to-do list with tick boxes.' },
  { id: 'attendance', title: 'Attendance sheet', desc: 'A table with name, position and signature columns.', fillable: true },
];

export interface NewDocOptions {
  paper: string;
  landscape: boolean;
  template: string;
  pages: number;
  /** used by letterhead, invoice, notes... as the heading */
  title?: string;
}

const GRAY = rgb(0.62, 0.64, 0.7);
const INK = rgb(0.11, 0.13, 0.25);
const LIGHT = rgb(0.85, 0.86, 0.9);

interface Ctx {
  doc: PDFDocument;
  page: PDFPage;
  W: number;
  H: number;
  m: number;
  font: PDFFont;
  bold: PDFFont;
  n: { v: number };
  title: string;
}

const text = (c: Ctx, s: string, x: number, y: number, size = 10, bold = false, color = INK) =>
  c.page.drawText(s, { x, y, size, font: bold ? c.bold : c.font, color });

const line = (c: Ctx, x1: number, y1: number, x2: number, y2: number, t = 0.6, color = GRAY) =>
  c.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t, color });

/** A real fillable text box, so people can type into the finished PDF. */
function field(c: Ctx, x: number, y: number, w: number, h: number, name: string, multiline = false) {
  const f = c.doc.getForm().createTextField(`${name}_${c.n.v++}`);
  if (multiline) f.enableMultiline();
  f.addToPage(c.page, { x, y, width: w, height: h, borderWidth: 0.6, borderColor: GRAY, backgroundColor: rgb(0.97, 0.97, 0.99), textColor: INK });
  f.setFontSize(multiline ? 10 : 0);
}

function box(c: Ctx, x: number, y: number, w: number, h: number) {
  c.page.drawRectangle({ x, y, width: w, height: h, borderColor: GRAY, borderWidth: 0.7 });
}

function heading(c: Ctx, fallback: string) {
  text(c, c.title || fallback, c.m, c.H - c.m - 16, 20, true);
  line(c, c.m, c.H - c.m - 26, c.W - c.m, c.H - c.m - 26, 1.2, INK);
  return c.H - c.m - 26;
}

/** A label with a typed-into field next to it. Returns the next y. */
function row(c: Ctx, label: string, y: number, key: string, labelW = 110, h = 20) {
  text(c, label, c.m, y + 6, 10, true);
  field(c, c.m + labelW, y, c.W - 2 * c.m - labelW, h, key);
  return y - h - 10;
}

const TEMPLATE_DRAW: Record<string, (c: Ctx) => void> = {
  blank: () => {},

  lined: (c) => {
    for (let y = c.H - c.m - 14; y > c.m; y -= 24) line(c, c.m, y, c.W - c.m, y, 0.5, LIGHT);
  },

  grid: (c) => {
    const s = 18;
    const x0 = c.m, x1 = c.W - c.m, y0 = c.m, y1 = c.H - c.m;
    for (let x = x0; x <= x1 + 0.1; x += s) line(c, x, y0, x, y1, 0.4, LIGHT);
    for (let y = y0; y <= y1 + 0.1; y += s) line(c, x0, y, x1, y, 0.4, LIGHT);
  },

  letterhead: (c) => {
    text(c, c.title || 'Your company name', c.m, c.H - c.m - 14, 20, true);
    field(c, c.m, c.H - c.m - 40, c.W - 2 * c.m, 18, 'address');
    line(c, c.m, c.H - c.m - 50, c.W - c.m, c.H - c.m - 50, 1.2, INK);
    line(c, c.m, c.m + 24, c.W - c.m, c.m + 24, 0.8, GRAY);
    field(c, c.m, c.m, c.W - 2 * c.m, 18, 'footer');
  },

  form: (c) => {
    let y = heading(c, 'Form') - 36;
    y = row(c, 'Full name', y, 'name');
    y = row(c, 'Address', y, 'address');
    y = row(c, 'Contact no.', y, 'contact');
    y = row(c, 'Email', y, 'email');
    y = row(c, 'Date', y, 'date');
    text(c, 'Remarks', c.m, y + 4, 10, true);
    const h = Math.max(90, y - c.m - 130);
    field(c, c.m, y - h, c.W - 2 * c.m, h, 'remarks', true);
    const sy = c.m + 40;
    line(c, c.m, sy, c.m + 200, sy);
    text(c, 'Signature over printed name', c.m, sy - 12, 8, false, GRAY);
    line(c, c.W - c.m - 140, sy, c.W - c.m, sy);
    text(c, 'Date', c.W - c.m - 140, sy - 12, 8, false, GRAY);
  },

  request: (c) => {
    let y = heading(c, 'Request form') - 36;
    y = row(c, 'Date', y, 'date');
    y = row(c, 'Requested by', y, 'by');
    y = row(c, 'Department', y, 'dept');
    y = row(c, 'Needed by', y, 'needed');
    text(c, 'Details of request', c.m, y + 4, 10, true);
    const h = Math.max(110, y - c.m - 150);
    field(c, c.m, y - h, c.W - 2 * c.m, h, 'details', true);
    const sy = c.m + 44;
    const colW = (c.W - 2 * c.m - 20) / 2;
    for (let i = 0; i < 2; i++) {
      const x = c.m + i * (colW + 20);
      line(c, x, sy, x + colW, sy);
      text(c, i ? 'Approved by' : 'Requested by (signature)', x, sy - 12, 8, false, GRAY);
    }
  },

  invoice: (c) => {
    text(c, c.title || 'INVOICE', c.m, c.H - c.m - 16, 24, true);
    const half = (c.W - 2 * c.m - 20) / 2;
    let y = c.H - c.m - 56;
    text(c, 'Bill to', c.m, y + 4, 10, true);
    field(c, c.m, y - 60, half, 60, 'billto', true);
    const rx = c.m + half + 20;
    text(c, 'Invoice no.', rx, y - 10, 10, true);
    field(c, rx + 70, y - 16, half - 70, 20, 'no');
    text(c, 'Date', rx, y - 40, 10, true);
    field(c, rx + 70, y - 46, half - 70, 20, 'date');
    y -= 84;
    const cols = [0.5, 0.12, 0.18, 0.2];
    const names = ['Description', 'Qty', 'Unit price', 'Amount'];
    const tw = c.W - 2 * c.m;
    let x = c.m;
    c.page.drawRectangle({ x: c.m, y: y - 18, width: tw, height: 20, color: LIGHT });
    cols.forEach((p, i) => {
      text(c, names[i], x + 4, y - 12, 9, true);
      x += tw * p;
    });
    y -= 20;
    const rowH = 22;
    const rows = Math.max(4, Math.min(14, Math.floor((y - c.m - 120) / rowH)));
    for (let r = 0; r < rows; r++) {
      x = c.m;
      cols.forEach((p) => {
        field(c, x, y - rowH + 1, tw * p - 1, rowH - 2, `r${r}`);
        x += tw * p;
      });
      y -= rowH;
    }
    y -= 14;
    text(c, 'Total', c.W - c.m - tw * 0.2 - 50, y - 12, 11, true);
    field(c, c.W - c.m - tw * 0.2, y - 18, tw * 0.2, 24, 'total');
    y -= 50;
    text(c, 'Notes', c.m, y, 10, true);
    field(c, c.m, y - 50, tw, 44, 'notes', true);
  },

  notes: (c) => {
    let y = heading(c, 'Meeting notes') - 34;
    y = row(c, 'Date', y, 'date', 80);
    y = row(c, 'Attendees', y, 'who', 80);
    y = row(c, 'Agenda', y, 'agenda', 80);
    const bodyH = Math.max(120, (y - c.m - 70) * 0.65);
    text(c, 'Notes', c.m, y + 4, 10, true);
    field(c, c.m, y - bodyH, c.W - 2 * c.m, bodyH, 'notes', true);
    y -= bodyH + 24;
    text(c, 'Action items (who, what, when)', c.m, y + 4, 10, true);
    field(c, c.m, c.m, c.W - 2 * c.m, Math.max(50, y - c.m - 6), 'actions', true);
  },

  checklist: (c) => {
    let y = heading(c, 'Checklist') - 34;
    while (y > c.m + 10) {
      box(c, c.m, y - 12, 12, 12);
      line(c, c.m + 22, y - 12, c.W - c.m, y - 12, 0.5, LIGHT);
      y -= 28;
    }
  },

  attendance: (c) => {
    let y = heading(c, 'Attendance sheet') - 28;
    text(c, 'Event / date:', c.m, y - 4, 10, true);
    field(c, c.m + 80, y - 10, c.W - 2 * c.m - 80, 20, 'event');
    y -= 34;
    const tw = c.W - 2 * c.m;
    const cols = [0.06, 0.38, 0.26, 0.3];
    const names = ['No.', 'Name', 'Position', 'Signature'];
    c.page.drawRectangle({ x: c.m, y: y - 18, width: tw, height: 20, color: LIGHT });
    let x = c.m;
    cols.forEach((p, i) => {
      text(c, names[i], x + 4, y - 12, 9, true);
      x += tw * p;
    });
    y -= 20;
    let i = 1;
    while (y - 24 > c.m) {
      x = c.m;
      cols.forEach((p, k) => {
        c.page.drawRectangle({ x, y: y - 24, width: tw * p, height: 24, borderColor: GRAY, borderWidth: 0.5 });
        if (k === 0) text(c, String(i), x + 6, y - 16, 9);
        x += tw * p;
      });
      y -= 24;
      i++;
    }
  },
};

/** Builds a new PDF from a paper size and a template. Returns the saved bytes. */
export async function createDocument(o: NewDocOptions): Promise<Uint8Array> {
  const paper = PAPER_SIZES.find((p) => p.id === o.paper) || PAPER_SIZES[0];
  const W = o.landscape ? paper.h : paper.w;
  const H = o.landscape ? paper.w : paper.h;
  const draw = TEMPLATE_DRAW[o.template] || TEMPLATE_DRAW.blank;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const n = { v: 1 };
  const count = Math.max(1, Math.min(200, Math.round(o.pages) || 1));
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([W, H]);
    // a page of a template is the same layout, with its own fields
    draw({ doc, page, W, H, m: Math.min(48, W * 0.08), font, bold, n, title: (o.title || '').trim() });
  }
  doc.setTitle((o.title || '').trim() || (TEMPLATES.find((t) => t.id === o.template)?.title ?? 'New PDF'));
  doc.setProducer('PweDeF');
  return doc.save();
}
