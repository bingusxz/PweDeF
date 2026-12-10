import mark from '../mascot.png';
import { Icon } from './Icon';
import { AUTHOR, TERMS, TERMS_VERSION } from '../help/terms';

const KEY = 'acro.terms';

/** True once this version of the terms has been accepted on this computer. */
export const termsAccepted = () => {
  try {
    return localStorage.getItem(KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
};

/** The four things everyone should know, before the full text. */
const POINTS = [
  { title: 'Free to use', text: 'For your own work, on documents you are allowed to handle.' },
  { title: 'Your files stay here', text: 'Documents are edited on this computer and never uploaded.' },
  { title: 'Check before you send', text: 'Look over OCR, conversions and redactions before sharing.' },
  { title: 'Keep your originals', text: 'Save a copy of important files before you change them.' },
];

/** First-run screen: the short version up front, the full terms one click away. It cannot be dismissed; Decline closes the app. */
export function TermsGate({ onAccept }: { onAccept: () => void }) {
  const accept = () => {
    try {
      localStorage.setItem(KEY, TERMS_VERSION);
    } catch {
      /* storage unavailable: the app still opens, and asks again next time */
    }
    onAccept();
  };
  return (
    <div className="terms-gate" role="dialog" aria-modal="true" aria-labelledby="terms-title">
      <div className="terms-card">
        <header>
          <img className="terms-mark" src={mark} alt="" />
          <h2 id="terms-title">Welcome to PweDeF</h2>
          <p>A free PDF editor by {AUTHOR}. Here is the short version of the terms.</p>
        </header>
        <ul className="terms-points">
          {POINTS.map((p) => (
            <li key={p.title}>
              <div>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </div>
            </li>
          ))}
        </ul>
        <details className="terms-full">
          <summary>
            <span>Read the full terms of use</span>
            <Icon name="chevD" size={14} className="terms-chev" />
          </summary>
          <div className="terms-scroll" tabIndex={0}>
            {TERMS.map((s) => (
              <section key={s.title} className="terms-sec">
                <h4>{s.title}</h4>
                {s.body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </section>
            ))}
            <p className="muted">Terms version {TERMS_VERSION}. You can read them again any time under Help.</p>
          </div>
        </details>
        <footer>
          <p className="terms-note">Clicking Agree and start accepts the terms.</p>
          <div className="terms-actions">
            <button className="terms-decline" onClick={() => window.acro.confirmClose()}>Decline</button>
            <button className="primary" onClick={accept} autoFocus>
              Agree and start
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
