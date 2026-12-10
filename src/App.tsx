import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocTab } from './types';
import { ALL_TOOLS } from './components/ToolHub';
import { PasswordPrompt, ConvertPdfDialog, SaveChangesDialog, type ConvertKind, type ExcelPdfOpts, type SaveChoice } from './components/MoreDialogs';
import { decryptPdf, isEncrypted, WrongPasswordError, type Protection } from './lib/pdfCrypt';
import type { OpenedFile } from './global';
import { Editor } from './components/Editor';
import { BatchDialog } from './components/BatchDialog';
import { MergeDialog } from './components/MergeDialog';
import { CompareDialog } from './components/CompareDialog';
import { HelpDialog } from './components/HelpDialog';
import { WhatsNew } from './components/WhatsNew';
import { whatsNewFor, type Release } from './help/whatsNew';
import { Tour, tourDone } from './components/Tour';
import { TermsGate, termsAccepted } from './components/TermsGate';
import { EDITOR_TOUR, HOME_TOUR } from './help/tours';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToolHub, type HubAction } from './components/ToolHub';
import { Modal } from './components/Modal';
import { BrandName, SnailLoader, SnailMark, Wordmark } from './components/Logo';
import { Icon } from './components/Icon';
import mascot from './mascot.png';
import { onToast, toast, errText, type ToastMsg } from './lib/toast';
import { uid } from './lib/util';
import { IMAGE_FILTERS, imagesFilesToPdf } from './lib/convert';
import { NewPdfDialog } from './components/NewPdfDialog';
import { createDocument, TEMPLATES } from './lib/newDoc';

interface Recent {
  path: string;
  name: string;
  at: number;
  size?: number;
}
const RKEY = 'acro.recent.v1';
const loadRecent = (): Recent[] => {
  try {
    return JSON.parse(localStorage.getItem(RKEY) || '[]');
  } catch {
    return [];
  }
};

function newTab(bytes: Uint8Array, name: string, path: string | null, protect?: Protection | null): DocTab {
  return { id: uid(), name, path, bytes, annots: [], form: {}, past: [], future: [], dirty: !path, rev: 0, protect: protect ?? null };
}

export default function App() {
  const [pageClipboard, setPageClipboard] = useState<Uint8Array | null>(null);
  const [tabs, setTabs] = useState<DocTab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [termsOk, setTermsOk] = useState(termsAccepted);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpStart, setHelpStart] = useState<string | undefined>(undefined);
  const [tour, setTour] = useState<'home' | 'editor' | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [recent, setRecent] = useState<Recent[]>(loadRecent);
  const [update, setUpdate] = useState<{ version: string; ready: boolean; percent?: number } | null>(null);
  const [updHidden, setUpdHidden] = useState(false);
  const [version, setVersion] = useState('');
  const [news, setNews] = useState<Release | null>(null);
  // files remembered before sizes were kept get their size filled in
  useEffect(() => {
    const missing = recent.filter((r) => r.size === undefined).map((r) => r.path);
    if (!missing.length) return;
    window.acro.fileSizes(missing).then((sizes) => {
      if (!Object.keys(sizes).length) return;
      const next = loadRecent().map((r) => (r.size === undefined && sizes[r.path] !== undefined ? { ...r, size: sizes[r.path] } : r));
      try {
        localStorage.setItem(RKEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      setRecent(next);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (version && termsOk) setNews(whatsNewFor(version));
  }, [version, termsOk]);
  const [dragging, setDragging] = useState(false);
  const saveFns = useRef(new Map<string, (as?: boolean) => Promise<boolean>>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const remember = (f: { path: string; name: string; data?: Uint8Array }) => {
    const next = [{ path: f.path, name: f.name, at: Date.now(), size: f.data?.length }, ...loadRecent().filter((r) => r.path !== f.path)].slice(0, 12);
    try {
      localStorage.setItem(RKEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setRecent(next);
  };

  const [saveAsk, setSaveAsk] = useState<{ title: string; text: string; saveLabel: string; discardLabel: string; resolve: (c: SaveChoice) => void } | null>(null);
  const askSave = (title: string, text: string, saveLabel: string, discardLabel: string) => new Promise<SaveChoice>((resolve) => setSaveAsk({ title, text, saveLabel, discardLabel, resolve }));
  const [pwAsk, setPwAsk] = useState<{ name: string; wrong: boolean; resolve: (pw: string | null) => void } | null>(null);
  const askPassword = (name: string, wrong: boolean) => new Promise<string | null>((resolve) => setPwAsk({ name, wrong, resolve }));
  /** Protected files are opened here, before a tab exists, so the editor only ever sees a plain PDF. */
  const unlock = async (f: OpenedFile): Promise<{ data: Uint8Array; protect: Protection | null } | null> => {
    if (!(await isEncrypted(f.data))) return { data: f.data, protect: null };
    try {
      // some files only limit printing or editing and open without a password
      const r = await decryptPdf(f.data, '');
      const p = r.protection.permissions;
      if (!(p.print && p.edit && p.copy && p.annotate && p.fillForms && p.assemble)) toast(`${f.name} had limits on printing or editing. They are not kept when you save.`, 'info');
      return { data: r.bytes, protect: null };
    } catch (e) {
      if (!(e instanceof WrongPasswordError)) {
        toast(`${f.name}: ${errText(e)}`, 'error');
        return null;
      }
    }
    let wrong = false;
    for (;;) {
      const pw = await askPassword(f.name, wrong);
      setPwAsk(null);
      if (pw === null) return null;
      try {
        const r = await decryptPdf(f.data, pw);
        toast('Saving keeps the password you just typed. Any other password this file had is replaced.', 'info');
        return { data: r.bytes, protect: r.protection };
      } catch (e) {
        if (!(e instanceof WrongPasswordError)) {
          toast(`${f.name}: ${errText(e)}`, 'error');
          return null;
        }
        wrong = true;
      }
    }
  };

  const openFiles = useCallback(async (files: OpenedFile[]) => {
    if (!files.length) return;
    let lastId = '';
    const made: DocTab[] = [];
    for (const f of files) {
      const existing = [...tabsRef.current, ...made].find((t) => t.path && t.path === f.path);
      if (existing) {
        lastId = existing.id;
        continue;
      }
      const opened = await unlock(f);
      if (!opened) continue;
      const real = f.path && !f.path.startsWith('dropped:') ? f.path : null;
      const t = newTab(opened.data, f.name, real, opened.protect);
      made.push(t);
      lastId = t.id;
    }
    if (!lastId) return;
    tabsRef.current = [...tabsRef.current, ...made];
    setTabs(tabsRef.current);
    setActive(lastId);
    files.filter((f) => f.path && !f.path.startsWith('dropped:')).forEach(remember);
  }, []);

  const openNew = useCallback((bytes: Uint8Array, name: string) => {
    const t = newTab(bytes, name, null);
    setTabs((cur) => [...cur, t]);
    setActive(t.id);
  }, []);

  const openDialog = async () => openFiles(await window.acro.openPdfs());

  // opens the Merge window: add files, order them, pick pages, turn them, then combine
  const combineFiles = async () => setMergeOpen(true);

  const imagesToPdf = async (o: ExcelPdfOpts) => {
    const files = await window.acro.openPdfs({ title: 'Choose images', filters: IMAGE_FILTERS });
    if (!files.length) return;
    try {
      openNew(await imagesFilesToPdf(files, o.orientation), 'Images.pdf');
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  const [caps, setCaps] = useState<{ office: boolean; libreoffice: boolean } | null>(null);
  const [urlDialog, setUrlDialog] = useState(false);
  const [newPdfOpen, setNewPdfOpen] = useState(false);
  const [convertAsk, setConvertAsk] = useState<ConvertKind | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  useEffect(() => {
    window.acro.convertCaps().then(setCaps).catch(() => {});
  }, []);

  const withWorking = async (msg: string, fn: () => Promise<void>) => {
    setWorking(msg);
    try {
      await fn();
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setWorking(null);
    }
  };

  const hubAction = async (a: HubAction) => {
    switch (a) {
      case 'open':
        return openDialog();
      case 'merge':
        return combineFiles();
      case 'compare':
        return setCompareOpen(true);
      case 'batch':
        return setBatch(true);
      case 'imgToPdf':
        return setConvertAsk('images');
      case 'excelToPdf':
        return setConvertAsk('excel');
      case 'wordToPdf':
        return setConvertAsk('word');
      case 'pptToPdf': {
        const kind = 'ppt';
        return withWorking('Converting with ' + (caps?.office ? 'Microsoft Office' : 'LibreOffice') + '…', async () => {
          const res = await window.acro.officeToPdf(kind);
          for (const r of res) {
            if (r.data) openNew(r.data, r.name);
            else toast(`${r.name}: ${r.error}`, 'error');
          }
        });
      }
      case 'webToPdf':
        return setUrlDialog(true);
      case 'htmlToPdf':
        return setConvertAsk('text');
      default: {
        // tools that run on a PDF: pick one, open it, then launch the tool
        const files = await window.acro.openPdfs({ multi: false, title: 'Choose a PDF' });
        if (!files.length) return;
        await openFiles(files);
        const id = tabsRef.current.find((t) => t.path === files[0].path)?.id;
        if (id) setTabs((cur) => cur.map((t) => (t.id === id ? { ...t, startAction: a } : t)));
      }
    }
  };

  const closeTab = async (id: string) => {
    const t = tabsRef.current.find((x) => x.id === id);
    if (!t) return;
    if (t.dirty && (t.annots.length || Object.keys(t.form).length || t.past.length || t.protectDirty)) {
      const choice = await askSave('Save changes?', `"${t.name}" has changes that are not saved yet.`, 'Save', "Don't save");
      if (choice === 'cancel') return;
      if (choice === 'save') {
        const ok = await saveFns.current.get(id)?.(false);
        if (!ok) return;
      }
    }
    setTabs((cur) => {
      const idx = cur.findIndex((x) => x.id === id);
      const next = cur.filter((x) => x.id !== id);
      if (active === id) setActive(next[Math.max(0, idx - 1)]?.id ?? null);
      return next;
    });
    saveFns.current.delete(id);
  };

  // ---------- global events ----------
  useEffect(() => {
    const offs = [
      window.acro.onOpenFiles(openFiles),
      window.acro.onBeforeClose(async () => {
        const dirty = tabsRef.current.filter((t) => t.dirty && (t.annots.length || Object.keys(t.form).length || t.past.length || t.protectDirty));
        if (!dirty.length) return window.acro.confirmClose();
        const names = dirty.map((t) => t.name);
        const choice = await askSave(
          'Save changes before closing?',
          dirty.length === 1 ? `"${names[0]}" has changes that are not saved yet.` : `${dirty.length} documents have changes that are not saved yet: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''}.`,
          dirty.length === 1 ? 'Save and close' : 'Save all and close',
          'Close without saving',
        );
        if (choice === 'cancel') return;
        if (choice === 'save') {
          for (const t of dirty) {
            const ok = await saveFns.current.get(t.id)?.(false);
            if (!ok) return;
          }
        }
        window.acro.confirmClose();
      }),
      window.acro.onUpdateAvailable((v) => setUpdate({ version: v, ready: false })),
      window.acro.onUpdateReady((v) => {
        setUpdHidden(false);
        setUpdate({ version: v, ready: true, percent: 100 });
      }),
      window.acro.onUpdateProgress((p) => setUpdate((u) => (u && !u.ready ? { ...u, percent: p } : u))),
      onToast((t) => {
        setToasts((cur) => [...cur, t]);
        setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== t.id)), t.kind === 'error' ? 7000 : 3500);
      }),
    ];
    window.acro.version().then(setVersion);
    window.acro.ready().then(openFiles);
    return () => offs.forEach((o) => o());
  }, [openFiles]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openDialog();
      } else if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNewPdfOpen(true);
      } else if (mod && e.key.toLowerCase() === 'w' && active) {
        e.preventDefault();
        closeTab(active);
      } else if (mod && e.key === 'Tab' && tabs.length > 1) {
        e.preventDefault();
        const i = tabs.findIndex((t) => t.id === active);
        setActive(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // Ctrl+V on the home screen: a screenshot or copied picture becomes a PDF straight away (with a document open, the editor pastes it onto the page instead)
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (active) return;
      const t = e.target as HTMLElement | null;
      if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
      const f = Array.from(e.clipboardData?.items || []).find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
      if (!f) return;
      e.preventDefault();
      try {
        const ext = f.type === 'image/jpeg' ? 'jpg' : 'png';
        openNew(await imagesFilesToPdf([{ name: 'pasted.' + ext, data: new Uint8Array(await f.arrayBuffer()) }]), 'Screenshot.pdf');
      } catch (err) {
        toast(errText(err), 'error');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // drag & drop files from Explorer
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
    const imgs = files.filter((f) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name));
    if (pdfs.length)
      openFiles(
        await Promise.all(
          pdfs.map(async (f) => ({
            path: window.acro.pathForFile(f) || `dropped:${f.name}:${Date.now()}`,
            name: f.name,
            data: new Uint8Array(await f.arrayBuffer()),
          })),
        ),
      );
    if (imgs.length) openNew(await imagesFilesToPdf(await Promise.all(imgs.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })))), 'Images.pdf');
  };

  const updateTab = useCallback((id: string) => (fn: (t: DocTab) => DocTab) => setTabs((cur) => cur.map((t) => (t.id === id ? fn(t) : t))), []);
  const activeTab = tabs.find((t) => t.id === active) || null;
  const activeName = activeTab?.name;
  useEffect(() => {
    document.title = activeName ? `${activeName} — PweDeF` : 'PweDeF';
  }, [activeName]);

  // F1 opens Help from anywhere
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setHelpOpen(true);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // the first time a document opens, offer the short editor tour (once per computer)
  const hasDoc = !!activeTab;
  useEffect(() => {
    if (!hasDoc || !termsOk || tourDone('editor')) return;
    const t = setTimeout(() => setTour((cur) => cur ?? 'editor'), 900);
    return () => clearTimeout(t);
  }, [hasDoc, termsOk]);

  return (
    <div
      className={`app${dragging ? " dragging" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      <header className="titlebar">
        <div className="titlebar-content">
          <button className={`brand ${!activeTab ? 'on' : ''}`} onClick={() => setActive(null)} title="Home" aria-label="PweDeF home" aria-pressed={!activeTab}>
            <Wordmark />
          </button>
          <div className="tabs">
            {tabs.map((t) => (
              <div key={t.id} className={`tab ${t.id === active ? 'on' : ''}`}>
                <button className="tab-name" onClick={() => setActive(t.id)} title={t.path || t.name} aria-pressed={t.id === active}>
                  {t.dirty && <span className="dot" role="img" aria-label="Unsaved changes" />}
                  <span className="tab-label">{t.name}</span>
                </button>
                <button
                  className="tab-x"
                  onClick={() => closeTab(t.id)}
                  aria-label={`Close ${t.name}`}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            ))}
          </div>
          <div className="tab-actions">
            {activeTab && <>
              <button className="icon-btn" onClick={() => setNewPdfOpen(true)} title="New PDF (Ctrl+N)" aria-label="New PDF">
                <Icon name="add" />
              </button>
              <button className="icon-btn" onClick={openDialog} title="Open (Ctrl+O)" aria-label="Open PDF">
                <Icon name="open" />
              </button>
            </>}
            <button className="icon-btn help-btn" onClick={() => setHelpOpen(true)} title="Help and tour (F1)" aria-label="Help">
              <Icon name="help" />
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        {tabs.map((t) => (
          <div key={t.id} className="tab-pane" style={{ display: t.id === active ? 'flex' : 'none' }}>
            <ErrorBoundary label={t.name}>
              <Editor
                tab={t}
                pageClipboard={pageClipboard}
                setPageClipboard={setPageClipboard}
                onUpdate={updateTab(t.id)}
                openNew={openNew}
                registerSave={(fn) => {
                  saveFns.current.set(t.id, fn);
                }}
              />
            </ErrorBoundary>
          </div>
        ))}
        {!activeTab && (
          <Home
            recent={recent}
            version={version}
            caps={caps}
            onAction={hubAction}
            onNew={() => setNewPdfOpen(true)}
            onRemoveRecent={(r) => {
              const next = recent.filter((x) => x.path !== r.path);
              localStorage.setItem(RKEY, JSON.stringify(next));
              setRecent(next);
            }}
            onClearRecent={() => {
              localStorage.setItem(RKEY, '[]');
              setRecent([]);
            }}
            onReport={() => {
              setHelpStart('report');
              setHelpOpen(true);
            }}
            onRecent={async (r) => {
              try {
                openFiles([await window.acro.readPdf(r.path)]);
              } catch {
                toast(`Can't open ${r.name}. It may have been moved or deleted.`, 'error');
                const next = recent.filter((x) => x.path !== r.path);
                localStorage.setItem(RKEY, JSON.stringify(next));
                setRecent(next);
              }
            }}
          />
        )}
      </main>

      {dragging && (
        <div className="drop-overlay">
          <Icon name="download" size={40} />
          Drop PDFs to open · drop images to convert
        </div>
      )}
      {batch && <BatchDialog onClose={() => setBatch(false)} />}
      {update && !updHidden && (
        <div className={'update-float' + (update.ready ? ' ready' : '')} role="status" aria-live="polite">
          <b>{update.ready ? 'Update ready' : <>Updating <BrandName /></>}</b>
          <span>{update.ready ? 'Version ' + update.version + ' is downloaded. Restart to finish.' : 'Downloading version ' + update.version + '… ' + (update.percent ?? 0) + '%'}</span>
          {!update.ready && (
            <span className="update-bar">
              <span className="update-fill" style={{ width: (update.percent ?? 0) + '%' }} />
            </span>
          )}
          {update.ready && (
            <span className="update-float-actions">
              <button onClick={() => setUpdHidden(true)}>Later</button>
              <button className="primary" onClick={() => window.acro.installUpdate()}>
                Restart now
              </button>
            </span>
          )}
        </div>
      )}
      {compareOpen && <CompareDialog onClose={() => setCompareOpen(false)} />}
      {saveAsk && (
        <SaveChangesDialog
          title={saveAsk.title}
          text={saveAsk.text}
          saveLabel={saveAsk.saveLabel}
          discardLabel={saveAsk.discardLabel}
          onChoice={(c) => {
            saveAsk.resolve(c);
            setSaveAsk(null);
          }}
        />
      )}
      {pwAsk && <PasswordPrompt name={pwAsk.name} wrong={pwAsk.wrong} onSubmit={(pw) => pwAsk.resolve(pw)} onCancel={() => pwAsk.resolve(null)} />}
      {helpOpen && (
        <HelpDialog
          version={version}
          initial={helpStart}
          fileName={activeTab?.name}
          onClose={() => {
            setHelpOpen(false);
            setHelpStart(undefined);
          }}
          onTour={() => {
            setHelpOpen(false);
            setTour(activeTab ? 'editor' : 'home');
          }}
        />
      )}
      {news && !tour && <WhatsNew release={news} onClose={() => setNews(null)} />}
      {tour && <Tour key={tour} id={tour} steps={tour === 'home' ? HOME_TOUR : EDITOR_TOUR} onDone={() => setTour(null)} />}
      {!termsOk && (
        <TermsGate
          onAccept={() => {
            setTermsOk(true);
            if (!tourDone('home')) setTimeout(() => setTour('home'), 300);
          }}
        />
      )}
      {mergeOpen && (
        <MergeDialog
          initial={[]}
          onClose={() => setMergeOpen(false)}
          onDone={(bytes, name) => {
            setMergeOpen(false);
            openNew(bytes, name);
          }}
        />
      )}
      {convertAsk && (
        <ConvertPdfDialog
          kind={convertAsk}
          onCancel={() => setConvertAsk(null)}
          onGo={(o: ExcelPdfOpts) => {
            const kind = convertAsk;
            setConvertAsk(null);
            if (kind === 'images') return void imagesToPdf(o);
            if (kind === 'text') {
              void (async () => {
                const [f] = await window.acro.openPdfs({
                  multi: false,
                  title: 'Choose an HTML, text or Markdown file',
                  filters: [{ name: 'HTML / Text', extensions: ['html', 'htm', 'txt', 'md', 'markdown', 'log', 'csv'] }],
                });
                if (!f) return;
                void withWorking('Converting…', async () => {
                  const name = f.name.replace(/\.[^.]+$/, '') + '.pdf';
                  const landscape = o.orientation === 'landscape';
                  if (/\.html?$/i.test(f.name)) {
                    const r = await window.acro.htmlToPdf(new TextDecoder().decode(f.data), name, landscape);
                    openNew(r.data, name);
                  } else {
                    const { textToPdf } = await import('./lib/exporters');
                    const r = await textToPdf(new TextDecoder().decode(f.data), name, landscape);
                    openNew(r.data, name);
                  }
                });
              })();
              return;
            }
            void withWorking('Converting with ' + (caps?.office ? 'Microsoft Office' : 'LibreOffice') + '…', async () => {
              const res = await window.acro.officeToPdf(kind, o);
              for (const r of res) {
                if (r.data) openNew(r.data, r.name);
                else toast(`${r.name}: ${r.error}`, 'error');
              }
            });
          }}
        />
      )}
      {newPdfOpen && (
        <NewPdfDialog
          onClose={() => setNewPdfOpen(false)}
          onCreate={async (o) => {
            setNewPdfOpen(false);
            try {
              const t = TEMPLATES.find((x) => x.id === o.template);
              openNew(await createDocument(o), (t && t.id !== 'blank' ? t.title : 'New PDF') + '.pdf');
            } catch (e) {
              toast(errText(e), 'error');
            }
          }}
        />
      )}
      {urlDialog && (
        <UrlDialog
          onClose={() => setUrlDialog(false)}
          onRun={(url, landscape) => {
            setUrlDialog(false);
            withWorking('Loading page & creating PDF…', async () => {
              const r = await window.acro.webToPdf(url, landscape);
              openNew(r.data, r.name);
            });
          }}
        />
      )}
      {working && (
        <div className="busy">
          <div className="busy-card">
            <SnailLoader />
            <div>{working}</div>
          </div>
        </div>
      )}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'ok' && <SnailMark />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function UrlDialog({ onClose, onRun }: { onClose: () => void; onRun: (url: string, landscape: boolean) => void }) {
  const [url, setUrl] = useState('https://');
  const [landscape, setLandscape] = useState(false);
  return (
    <Modal
      title="Web page to PDF"
      onClose={onClose}
      footer={
        <>
          <button className="primary" disabled={url.length < 10} onClick={() => onRun(url, landscape)}>
            Convert
          </button>
        </>
      }
    >
      <input className="big-input" value={url} autoFocus onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onRun(url, landscape)} />
      <label className="check">
        <input type="checkbox" checked={landscape} onChange={(e) => setLandscape(e.target.checked)} /> Landscape
      </label>
    </Modal>
  );
}

/** "Good morning" and so on, from the computer's clock. */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function Home({
  recent,
  version,
  caps,
  onAction,
  onNew,
  onRecent,
  onRemoveRecent,
  onClearRecent,
  onReport,
}: {
  recent: Recent[];
  version: string;
  caps: { office: boolean; libreoffice: boolean } | null;
  onAction: (a: HubAction) => void;
  onNew: () => void;
  onRecent: (r: Recent) => void;
  onRemoveRecent: (r: Recent) => void;
  onClearRecent: () => void;
  onReport: () => void;
}) {
  const USE_KEY = 'acro.toolUse.v1';
  const [uses, setUses] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(USE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  // every tool started from the home screen is counted, so the left side can list the ones this person really uses
  const go = (a: HubAction) => {
    if (a !== 'open') {
      const next = { ...uses, [a]: (uses[a] || 0) + 1 };
      setUses(next);
      try {
        localStorage.setItem(USE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    onAction(a);
  };
  const top = ALL_TOOLS.filter((t) => uses[t.a] > 0).sort((a, b) => uses[b.a] - uses[a.a]).slice(0, 5);
  const when = (t: number) => new Date(t).toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const folder = (p: string) => p.replace(/[\\/][^\\/]*$/, '');
  const size = (n?: number) => (n === undefined ? '-' : n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  return (
    <div className="home home-split">
      <aside className="home-side">
        <div className="home-drop">
          <img className="home-mascot" src={mascot} alt="" />
          <p className="home-drop-text">Drop a PDF here</p>
          <div className="home-actions">
            <button className="primary home-open" onClick={() => onAction('open')}>
              <Icon name="open" size={18} /> Open PDF
            </button>
          </div>
        </div>
        <button className="home-new" onClick={onNew}>
          <Icon name="add" size={17} /> New PDF
        </button>
        <p className="home-hint">Tip: press Ctrl+V to turn a screenshot into a PDF.</p>
        <div className="home-side-links">
          <button className="link-btn" onClick={() => window.acro.openDefaultApps()}>Set as default PDF app</button>
          <button
            className="link-btn"
            onClick={async () => {
              const r = await window.acro.checkUpdates();
              if (r.status !== 'downloading') toast(r.message, r.status === 'error' ? 'error' : r.status === 'latest' ? 'ok' : 'info');
            }}
          >
            Check for updates
          </button>
          <button className="link-btn" onClick={onReport}>Report a problem</button>
          <span className="home-version">Version {version || '-'}</span>
        </div>
      </aside>
      <div className="home-content">
        <header className="home-greet">
          <h1>{greeting()}</h1>
          <p>{recent.length ? 'Pick up where you left off, or choose a tool.' : 'Open a PDF to get started, or choose a tool below.'}</p>
        </header>
        <section className="home-tools" aria-labelledby="home-tools-heading">
          <h2 id="home-tools-heading">Tools</h2>
          <ToolHub onAction={go} caps={caps} priorityActions={top.map((t) => t.a)} />
        </section>
        <section className="recent" aria-labelledby="recent-heading">
          <div className="recent-head">
            <h2 id="recent-heading">Recent files</h2>
            {recent.length > 0 && <button className="link-btn" onClick={onClearRecent}>Clear list</button>}
          </div>
          {recent.length ? (
            <div className="recent-table-scroll">
              <table className="recent-table">
                <thead>
                  <tr>
                    <th scope="col">File name</th>
                    <th scope="col" className="recent-when">Last opened</th>
                    <th scope="col" className="recent-size">Size</th>
                    <th scope="col" className="recent-actions" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r) => (
                    <tr key={r.path} className="recent-row" onClick={() => onRecent(r)}>
                      <td>
                        <button className="recent-open" onClick={(e) => {
                          e.stopPropagation();
                          onRecent(r);
                        }} title={r.path}>
                          <span className="log-name">{r.name}</span>
                          <span className="log-folder">{folder(r.path)}</span>
                        </button>
                      </td>
                      <td className="recent-when">{when(r.at)}</td>
                      <td className="recent-size">{size(r.size)}</td>
                      <td className="recent-actions">
                        <button className="icon-btn" title="Remove from this list" aria-label={`Remove ${r.name} from the list`} onClick={(e) => {
                            e.stopPropagation();
                            onRemoveRecent(r);
                          }}>
                          <Icon name="close" size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-line recent-empty">Nothing here yet. Your recent files will slowly crawl in as you open them.</p>
          )}
        </section>
      </div>
    </div>
  );
}
