import { createContext, useContext } from 'react';
import type { Annot, FormValues, Rect, StyleState, Tool } from '../types';

export interface Hit {
  page: number;
  rect: Rect;
  snippet: string;
}

export interface PendingImage {
  dataUrl: string;
  w: number;
  h: number;
  label?: string;
}

export interface EditorApi {
  zoom: number;
  tool: Tool;
  style: StyleState;
  annots: Annot[];
  form: FormValues;
  selectedId: string | null;
  /** everything selected: the one item, or the group picked with a box / Shift+click */
  selectedIds: string[];
  editingId: string | null;
  hits: Hit[];
  activeHit: number;
  pendingImage: PendingImage | null;
  addAnnot(a: Annot, edit?: boolean): void;
  changeAnnot(id: string, fn: (a: Annot) => Annot, history?: boolean): void;
  removeAnnot(id: string): void;
  pushHistory(): void;
  select(id: string | null): void;
  /** select several items at once (box select, Shift+click) */
  selectMany(ids: string[]): void;
  edit(id: string | null): void;
  setFormValue(name: string, value: string | boolean): void;
  placeImageAt(page: number, x: number, y: number, fit?: Rect): void;
  signField(page: number, rect: Rect): void;
  /** the box drawn for a visible digital signature */
  signArea(page: number, rect: Rect): void;
  /** click on a picture already on the page: lift it out to save or copy */
  pickPicture(page: number, x: number, y: number): void;
}

export const EditorCtx = createContext<EditorApi | null>(null);
export const useEditor = () => useContext(EditorCtx)!;
