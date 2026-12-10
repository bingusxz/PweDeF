import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/** One button on the ribbon: an icon with its name written underneath, so nobody has to guess what it does. */
export interface RibbonItem {
  icon: string;
  label: string;
  /** longer explanation shown on hover (shortcut key, what happens) */
  title?: string;
  onClick?: () => void;
  on?: boolean;
  disabled?: boolean;
  accent?: boolean;
  /** a small arrow under the label opens this list instead of running onClick */
  menu?: { icon: string; label: string; onClick: () => void }[];
}

export interface RibbonTab {
  id: string;
  label: string;
  groups: RibbonItem[][];
}

const TAB_KEY = 'pwedef.ribbonTab';
const FOLD_KEY = 'pwedef.ribbonFolded';

interface Props {
  tabs: RibbonTab[];
  /** save, print, undo… : always visible, left of the tab names */
  quick: ReactNode;
  /** switch to this tab when it changes (e.g. picking a form field elsewhere opens the Form tab) */
  follow?: string | null;
}

export function Ribbon({ tabs, quick, follow }: Props) {
  const [active, setActive] = useState(() => {
    const saved = localStorage.getItem(TAB_KEY);
    return tabs.some((t) => t.id === saved) ? saved! : tabs[0].id;
  });
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === '1');
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const pick = (id: string) => {
    setActive(id);
    localStorage.setItem(TAB_KEY, id);
    setOpenMenu(null);
  };
  useEffect(() => {
    if (follow && tabs.some((t) => t.id === follow)) setActive(follow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow]);
  useEffect(() => {
    if (!openMenu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.rb-menu-wrap')) setOpenMenu(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [openMenu]);

  const tab = tabs.find((t) => t.id === active) || tabs[0];

  return (
    <div className={`ribbon ${folded ? 'folded' : ''}`}>
      <div className="rb-strip">
        <div className="rb-quick">{quick}</div>
        <div className="rb-tabs" role="tablist" aria-label="Tool groups">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={t.id === tab.id}
              className={`rb-tab ${t.id === tab.id ? 'on' : ''}`}
              onClick={() => {
                if (folded && t.id === tab.id) {
                  setFolded(false);
                  localStorage.setItem(FOLD_KEY, '0');
                }
                pick(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          className="icon-btn rb-fold"
          title={folded ? 'Show the toolbar' : 'Hide the toolbar (more room for the page)'}
          aria-label={folded ? 'Show the toolbar' : 'Hide the toolbar'}
          onClick={() => {
            setFolded(!folded);
            localStorage.setItem(FOLD_KEY, folded ? '0' : '1');
          }}
        >
          <Icon name="chevD" size={16} />
        </button>
      </div>
      {!folded && (
        <div className="rb-body" role="tabpanel" aria-label={tab.label}>
          {tab.groups.map((g, gi) => (
            <div className="rb-group" key={`${tab.id}-${gi}`}>
              {g.map((it) => {
                const key = `${tab.id}-${it.label}`;
                const btn = (
                  <button
                    key={key}
                    className={`rb-btn ${it.on ? 'on' : ''} ${it.accent ? 'accent' : ''}`}
                    title={it.title || it.label}
                    aria-pressed={it.on}
                    aria-haspopup={it.menu ? 'menu' : undefined}
                    aria-expanded={it.menu ? openMenu === key : undefined}
                    disabled={it.disabled}
                    onClick={() => {
                      if (it.menu) setOpenMenu(openMenu === key ? null : key);
                      else {
                        setOpenMenu(null);
                        it.onClick?.();
                      }
                    }}
                  >
                    <Icon name={it.icon} size={20} />
                    <span className="rb-label">
                      {it.label}
                      {it.menu && <Icon name="chevD" size={11} />}
                    </span>
                  </button>
                );
                if (!it.menu) return btn;
                return (
                  <div className="rb-menu-wrap" key={key}>
                    {btn}
                    {openMenu === key && (
                      <div className="menu rb-menu" role="menu">
                        {it.menu.map((m) => (
                          <button
                            key={m.label}
                            role="menuitem"
                            onClick={() => {
                              setOpenMenu(null);
                              m.onClick();
                            }}
                          >
                            <Icon name={m.icon} /> {m.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
