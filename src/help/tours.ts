// Guided tours. Each step points at a real part of the screen by CSS selector; a step with no target is a centred note.
export interface TourStep {
  target?: string;
  title: string;
  text: string;
}

export const HOME_TOUR: TourStep[] = [
  { title: 'Welcome to PweDeF', text: 'A short tour of the home screen: 4 quick stops. You can skip it any time with Esc, and take it again from Help.' },
  { target: '.home-actions .primary', title: 'Open a PDF', text: 'Choose a file, drop a PDF onto the window, or paste a screenshot with Ctrl+V.' },
  { target: '.tool-hub', title: 'The tools', text: 'Popular shows the jobs people do most. Pick a category above the cards to see the rest.' },
  { target: '.recent', title: 'Your recent files', text: 'PDFs you open are listed here with when and how big, so you can reopen them in one click. Use Clear list if you share this PC.' },
  { target: '.help-btn', title: 'Help is always here', text: 'Click the ? (or press F1) for step-by-step guides, shortcuts and the terms of use.' },
];

export const EDITOR_TOUR: TourStep[] = [
  { target: '.editor .ribbon', title: 'The toolbar', text: 'Tools are grouped into tabs: Home, Comment, Edit, Form, Page, Protect, Convert and Tools. Every button shows its name; hover for the shortcut key.' },
  { target: '.editor .contextbar', title: 'Tool options', text: 'This bar changes with the tool you pick: colours, thickness, fonts, form field settings and tips for what to do next.' },
  { target: '.editor .rail', title: 'Pages, Search and Comments', text: 'Use Pages to reorder, rotate or delete pages. Search finds words in the document.' },
  { target: '.editor button[title^="Save"]', title: 'Save', text: 'Press Ctrl+S to save. Use Save As to keep the original file untouched.' },
  { target: '.editor .rb-tabs', title: 'More tools in the tabs', text: 'Comment, Edit, Form, Page, Protect, Convert and Tools each hold a set of named buttons: split, redact, watermark, compress, export to Word, digital signatures and more.' },
];
