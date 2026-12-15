/** Shown once, in a small card, the first time the app opens after an update. Newest first. Add an entry for every release. */
export type Release = { version: string; title: string; items: string[] };

export const RELEASES: Release[] = [
  {
    version: '1.3.3',
    title: 'Deleted text stays deleted',
    items: [
      'Clicking the empty spot where you moved or deleted part of the page no longer brings the old words back as an edit.',
      'You can start a new selection box on that spot, and it will not pick up the deleted words again.',
    ],
  },
  {
    version: '1.3.2',
    title: 'Grab part of the page and move it',
    items: [
      "With Select, drag a box from an empty spot to grab everything inside it, including the PDF's own words and pictures, then drag to move the whole block.",
      'Delete on a grabbed or moved area now erases what is inside, instead of putting it back. Undo brings it back.',
      'Moved content no longer shows a stray "0" or a leftover dashed frame.',
    ],
  },
  {
    version: '1.3.1',
    title: 'Select several things at once',
    items: [
      'With Select, drag on an empty part of the page to draw a box. Everything it touches is selected, and dragging any of them moves them all together.',
      'Shift+click or Ctrl+click adds an item to the selection or takes it out. Delete removes the whole group, and one Undo brings it back.',
      'Edited text you move now stays where you drop it, instead of jumping back to its old line.',
      'A second line typed into edited text shows in full and keeps the same line spacing as the saved PDF.',
    ],
  },
  {
    version: '1.3.0',
    title: 'Every tool now has a name',
    items: [
      'A new toolbar with tabs: Home, Comment, Edit, Form, Page, Protect, Convert and Tools. Every button shows its name, so there is nothing to guess.',
      'The bar at the bottom moves between pages (first, previous, next, last) and has a zoom slider.',
      'A new home screen: open or drop a PDF on the left, tools and your recent files on the right.',
      'Help has a search box, a page on where to find each tool, and shortcut keys you can see at a glance.',
    ],
  },
  {
    version: '1.2.10',
    title: 'A new look and easier PDF editing',
    items: [
      'Paper Snail is the new PweDeF logo. Home puts recent files first, with tool categories and your most-used actions below.',
      'Click editable text directly on the page to start editing. Drag across text to select it.',
      'Select a thumbnail in Pages to duplicate it, or use Ctrl+C and Ctrl+V to copy and paste pages between PDFs.',
      'Scrolling uses less memory by releasing rendered pages outside the viewport. Opening PDFs while the app is closing is now handled safely.',
    ],
  },
  {
    version: '1.2.9',
    title: 'Home fits your window',
    items: [
      'The home screen now fits the window: the tools stay in place and only the Recent list scrolls, instead of the whole page.',
      'PweDeF opens filling the screen the first time, then remembers the size and place you left it.',
    ],
  },
  {
    version: '1.2.8',
    title: 'New PDF, and screenshots to PDF',
    items: [
      'New PDF (Ctrl+N, or the New PDF button): choose a paper size and portrait or landscape, then start blank or from a template. Templates: lined and grid paper, letterhead, simple form, request form, invoice, meeting notes, checklist and attendance sheet. The forms can be typed into.',
      'Copied a screenshot? On the home screen press Ctrl+V and it becomes a PDF straight away.',
    ],
  },
  {
    version: '1.2.7',
    title: 'Paste a screenshot',
    items: [
      'Press Print Screen (or Win+Shift+S), open your PDF and press Ctrl+V: the picture lands on the page you are viewing. Drag it to move it, drag a corner to resize.',
    ],
  },
  {
    version: '1.2.6',
    title: 'Recent files, tidied',
    items: [
      'Recent files: the whole row lights up when you point at it, and you can click anywhere on the row to open the file.',
      'Everything from 1.2.5 is included: the calmer look, signature layouts and the Save changes dialog.',
    ],
  },
  {
    version: '1.2.5',
    title: 'A calmer look, and better signatures',
    items: [
      'Cleaner screens: fewer lines and underlines, the same style of buttons everywhere, and filled fields in dialogs.',
      'Signatures: choose how your name goes with it. Signature only, name under, a line and the name, or signed over the name. Previews show each one.',
      'Typed signatures shrink so long names fit.',
      "Closing a document with changes now asks Save, Don't save or Cancel.",
      'Home: tools in tabs, your most used tools on the left, and recent files with their size.',
    ],
  },
  {
    version: '1.2.4',
    title: 'Updated terms and license information',
    items: [
      'The terms of use were updated to make clear that PweDeF is free to use but the code is not free to copy or resell. You will be asked to accept them once.',
      'Help, Open-source licenses can now show the full license text of every component the app uses.',
      'New home screen: Open PDF on the left, tools in tabs, and your recent files in a table with when you opened them and how big they are. All tools fits on one screen.',
      'Recent files has a Clear list button, and an x to remove a single file.',
    ],
  },
  {
    version: '1.2.3',
    title: 'Report a problem',
    items: [
      'New in Help: Report a problem. Tell the developer what went wrong or what you would like, and it is sent straight to them.',
      'Your PDF is never attached. You see exactly what will be sent before you press Send.',
      'Everything from 1.2.2 is included: double page view, portrait or landscape for conversions, and names under signatures.',
    ],
  },
  {
    version: '1.2.2',
    title: 'Double page view and better Excel to PDF',
    items: [
      'Double view: switch from Single to Double at the bottom right to see two pages side by side. Zoom and editing work as usual.',
      'Signatures can print your name and date under them. It is placed and saved as one item.',
      'Word, Excel, images and HTML or text to PDF now ask for portrait or landscape.',
      'A new option fits all columns on the page width, so wide sheets are no longer cut off.',
      'This card is now a taped paper slip.',
    ],
  },
  {
    version: '1.2.1',
    title: 'Fixes the 1.2.0 start-up error, plus everything new in 1.2.0',
    items: [
      'Fixes the error that stopped PweDeF from opening after the 1.2.0 update.',
      'Print with Ctrl+P or the printer button.',
      'Open and save password-protected PDFs.',
      'Crop pages, put several pages on one sheet, make booklets, add headers and footers.',
      'Bookmarks and attached files panels.',
      'Edit form fields that are already in a PDF, and countersign a PDF that is already signed.',
      'Redact now removes only the covered words and keeps the rest of the page editable.',
      'Save as PDF/A for archiving.',
      'Italic text is detected and kept when you edit a line.',
      'A file that is open in another program no longer fails to save: you are offered a copy.',
    ],
  },
];

const KEY = 'pwedef.lastSeenVersion';

/** The release notes to show for this version, or null (first install, or already seen). Remembers the version. */
export function whatsNewFor(version: string): Release | null {
  if (!version) return null;
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(KEY);
    localStorage.setItem(KEY, version);
  } catch {
    return null;
  }
  if (!seen || seen === version) return null;
  return RELEASES.find((r) => r.version === version) ?? null;
}
