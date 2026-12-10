import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { BrandName } from './Logo';
import { ReportForm } from './ReportForm';
import { HELP } from '../help/helpContent';
import { AUTHOR, LICENSES, PROJECT_URL, TERMS, TERMS_VERSION } from '../help/terms';

type Pick = { kind: 'topic'; id: string } | { kind: 'terms' } | { kind: 'licenses' } | { kind: 'about' } | { kind: 'report' };

/** Shortcut keys in help text (Ctrl+S, F1, Esc, "(E)") are drawn as keys. */
function rich(text: string): ReactNode {
  const parts = text.split(/(Ctrl\+Shift\+[A-Z0-9]|Ctrl\+[A-Z0-9]|Ctrl [+−-]|\bF1\b|\bEsc\b|\([A-Z]\))/);
  return parts.map((p, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{p}</Fragment>;
    const m = /^\(([A-Z])\)$/.exec(p);
    return m ? <Fragment key={i}>(<kbd>{m[1]}</kbd>)</Fragment> : <kbd key={i}>{p}</kbd>;
  });
}

/** "Problem: what to do" style lines, split at the first colon. */
const splitLine = (s: string): [string | null, string] => {
  const i = s.indexOf(': ');
  return i > 0 && i < 60 ? [s.slice(0, i), s.slice(i + 2)] : [null, s];
};

/** Help center: how-tos for every tool, shortcuts, troubleshooting, the terms and the open-source licenses. */
export function HelpDialog({ onClose, onTour, version, initial, fileName, pageCount }: { onClose: () => void; onTour: () => void; version: string; initial?: string; fileName?: string; pageCount?: number }) {
  const [upd, setUpd] = useState('');
  const [notices, setNotices] = useState<string | null>(null);
  const showNotices = async () => {
    if (notices !== null) return setNotices(null);
    setNotices('');
    try {
      setNotices(await (await fetch(new URL('./THIRD-PARTY-NOTICES.txt', document.baseURI))).text());
    } catch {
      setNotices('The license texts could not be loaded. They are in the THIRD-PARTY-NOTICES.txt file next to the app, and on the project page.');
    }
  };
  const [pick, setPick] = useState<Pick>(initial === 'report' ? { kind: 'report' } : initial ? { kind: 'topic', id: initial } : { kind: 'topic', id: 'start' });
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hit = (t: (typeof HELP)[number]) => !q || [t.title, t.intro || '', ...(t.steps || []), ...(t.tips || [])].join(' ').toLowerCase().includes(q);
    const out: { name: string; items: typeof HELP }[] = [];
    for (const t of HELP.filter(hit)) {
      const g = out.find((x) => x.name === t.group) || out[out.push({ name: t.group, items: [] }) - 1];
      g.items.push(t);
    }
    return out;
  }, [query]);
  const topic = pick.kind === 'topic' ? HELP.find((t) => t.id === pick.id) : null;

  return (
    <Modal title="Help" width={940} onClose={onClose}>
      <div className="help">
        <nav className="help-nav" aria-label="Help topics">
          <div className="help-search">
            <Icon name="search" size={15} />
            <input placeholder="Search help" aria-label="Search help" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </div>
          <button className="help-tour" onClick={onTour}>
            Take the tour
          </button>
          {query && !groups.length && <p className="help-none">No topics match "{query}".</p>}
          {groups.map((g) => (
            <div key={g.name}>
              <div className="help-group">
                {g.name}
              </div>
              {g.items.map((t) => (
                <button key={t.id} className={`help-link ${pick.kind === 'topic' && pick.id === t.id ? 'on' : ''}`} onClick={() => setPick({ kind: 'topic', id: t.id })}>
                  {t.title}
                </button>
              ))}
            </div>
          ))}
          <div className="help-group">Feedback</div>
          <button className={`help-link ${pick.kind === 'report' ? 'on' : ''}`} onClick={() => setPick({ kind: 'report' })}>
            Report a problem
          </button>
          <div className="help-group">About</div>
          <button className={`help-link ${pick.kind === 'terms' ? 'on' : ''}`} onClick={() => setPick({ kind: 'terms' })}>
            Terms of use
          </button>
          <button className={`help-link ${pick.kind === 'licenses' ? 'on' : ''}`} onClick={() => setPick({ kind: 'licenses' })}>
            Open-source licenses
          </button>
          <button className={`help-link ${pick.kind === 'about' ? 'on' : ''}`} onClick={() => setPick({ kind: 'about' })}>
            About <BrandName />
          </button>
        </nav>

        <article className="help-body">
          {topic && (
            <>
              <div className="help-eyebrow">
                {topic.group}
              </div>
              <h3>{topic.title}</h3>
              {topic.intro && <p className="help-intro">{rich(topic.intro)}</p>}
              {topic.steps && topic.id === 'shortcuts' && (
                <div className="help-keys">
                  {topic.steps.map((line, i) => {
                    const [k, what] = splitLine(line);
                    return k ? (
                      <div className="help-key-row" key={i}>
                        <span className="help-key">{rich(k)}</span>
                        <span>{what}</span>
                      </div>
                    ) : (
                      <div className="help-key-row" key={i}>
                        <span className="help-key">Tools</span>
                        <span>{line.split(', ').map((x, j) => <span className="help-tool-key" key={j}><kbd>{x.slice(0, 1)}</kbd>{x.slice(1)}</span>)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {topic.steps && topic.id === 'fix' && (
                <div className="help-fixes">
                  {topic.steps.map((line, i) => {
                    const [k, what] = splitLine(line);
                    return (
                      <div className="help-fix" key={i}>
                        {k && <b>{k}</b>}
                        <span>{rich(what)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {topic.steps && topic.id !== 'shortcuts' && topic.id !== 'fix' && (
                <ol className="help-steps">
                  {topic.steps.map((s, i) => (
                    <li key={i}>
                      <span className="help-num">{i + 1}</span>
                      <span>{rich(s)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {topic.tips && (
                <div className="help-tips">
                  <div className="help-tips-head">
                    Good to know
                  </div>
                  <ul>
                    {topic.tips.map((s, i) => (
                      <li key={i}>{rich(s)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(() => {
                const i = HELP.findIndex((t) => t.id === topic.id);
                const prev = HELP[i - 1], next = HELP[i + 1];
                return (
                  <div className="help-pager">
                    {prev ? (
                      <button onClick={() => setPick({ kind: 'topic', id: prev.id })}>
                        <Icon name="chevL" size={14} /> <span><small>Previous</small>{prev.title}</span>
                      </button>
                    ) : <span />}
                    {next && (
                      <button className="next" onClick={() => setPick({ kind: 'topic', id: next.id })}>
                        <span><small>Next</small>{next.title}</span> <Icon name="chevR" size={14} />
                      </button>
                    )}
                  </div>
                );
              })()}
            </>
          )}
          {pick.kind === 'report' && <ReportForm version={version} fileName={fileName} pageCount={pageCount} />}
          {pick.kind === 'terms' && (
            <>
              <h3>Terms of use</h3>
              <p className="muted">Version {TERMS_VERSION}</p>
              {TERMS.map((s) => (
                <section key={s.title} className="terms-sec">
                  <h4>{s.title}</h4>
                  {s.body.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </section>
              ))}
            </>
          )}
          {pick.kind === 'licenses' && (
            <>
              <h3>Open-source licenses</h3>
              <p>PweDeF is built with these open-source components. Thank you to their authors.</p>
              <p>
                <button onClick={showNotices}>{notices === null ? 'Show the full license texts' : 'Hide the full license texts'}</button>
              </p>
              {notices !== null && <pre className="notices">{notices || 'Loading…'}</pre>}
              <table className="license-table">
                <tbody>
                  {LICENSES.map((l) => (
                    <tr key={l.name}>
                      <td>
                        <b>{l.name}</b>
                        <small>{l.what}</small>
                      </td>
                      <td>{l.license}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {pick.kind === 'about' && (
            <>
              <h3>About <BrandName /></h3>
              <p>
                Version <b>{version || '-'}</b>. A PDF tool for editing, signing, converting and organizing.
              </p>
              <p>
                Created by <b>{AUTHOR}</b>. Free to use. All rights reserved.
                <br />
                <a href={PROJECT_URL} target="_blank" rel="noreferrer">
                  {PROJECT_URL}
                </a>
              </p>
              <p>It works on your own computer, updates itself, and does not upload your documents.</p>
              <p>
                <b>Open PDFs with PweDeF by default:</b> click the button, then in Windows pick <b>.pdf</b> and choose <b>PweDeF</b> (Windows only lets you make this choice yourself). Or right-click any PDF, choose Open with, then PweDeF, and tick “Always”.
              </p>
              <button onClick={() => window.acro.openDefaultApps()}>Make PweDeF my default PDF app…</button>{' '}
              <button
                onClick={async () => {
                  setUpd((await window.acro.checkUpdates()).message);
                }}
              >
                Check for updates
              </button>
              {upd && <p className="muted">{upd}</p>}
            </>
          )}
        </article>
      </div>
    </Modal>
  );
}
