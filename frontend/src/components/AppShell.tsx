import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { primaryNav, site, tools } from '../content/site';
import { useToolName } from './account-context';
import { AccountProvider } from './AccountProvider';
import { BrandMark } from './BrandMark';
import { ForestBackdrop } from './ForestBackdrop';
import { Icon } from './Icon';
import { JotButton } from './JotButton';
import styles from './AppShell.module.css';

/**
 * The frame around every page: the garden behind, a header with navigation,
 * the page itself, and a footer. On phones the navigation lives in a
 * bottom sheet (a native <dialog>); on wider screens it sits in the header
 * with the tools in a drop-down. Jot, beside it, catches a note from any page.
 */
export function AppShell() {
  return (
    <AccountProvider>
      <Shell />
    </AccountProvider>
  );
}

/** The frame itself; inside the account provider so the menus can name the writer's shelf. */
function Shell() {
  const toolName = useToolName();
  const sheet = useRef<HTMLDialogElement>(null);
  const location = useLocation();

  // Any navigation closes the sheet and returns the reader to the top.
  useEffect(() => {
    sheet.current?.close();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink;

  return (
    <>
      <ForestBackdrop />
      <a className={`visually-hidden ${styles.skip}`} href="#main">
        Skip to content
      </a>

      <header className={styles.header}>
        <div className={`container ${styles.headerInner}`}>
          <Link to="/" className={styles.brand} aria-label={`${site.name} home`}>
            <BrandMark size={34} />
            <span className={styles.brandName}>{site.name}</span>
          </Link>

          <nav className={styles.nav} aria-label="Main">
            {primaryNav.map((link) => (
              <NavLink key={link.to} to={link.to} end className={navClass}>
                {link.label}
              </NavLink>
            ))}
            <details className={styles.dropdown}>
              <summary className={styles.navLink}>
                Workshop <Icon name="chevronDown" size={16} />
              </summary>
              <ul className={styles.dropdownList}>
                {tools.map((tool) => (
                  <li key={tool.slug}>
                    <NavLink to={`/${tool.slug}`} className={navClass}>
                      <Icon name={tool.icon} size={18} />
                      {toolName(tool)}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </details>
          </nav>

          <div className={styles.headerActions}>
            <JotButton />
            <button
              type="button"
              className={styles.menuButton}
              onClick={() => sheet.current?.showModal()}
              aria-haspopup="dialog"
            >
              <Icon name="menu" size={22} />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* A tap on the dimmed backdrop closes the sheet. The backdrop is the
          dialog element itself, so the handler has to sit on <dialog>. This
          is a pointer-only convenience: keyboard users already have Escape
          (native to <dialog>) and the Close button, so no key handler is
          needed here and the two a11y rules below don't apply. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={sheet}
        className={styles.sheet}
        aria-label="Menu"
        onClick={(event) => {
          if (event.target === event.currentTarget) sheet.current?.close();
        }}
      >
        <div className={styles.sheetInner}>
          <div className={styles.sheetHead}>
            <span className={styles.brand}>
              <BrandMark size={28} />
              <span className={styles.brandName}>{site.name}</span>
            </span>
            <button type="button" className={styles.closeButton} onClick={() => sheet.current?.close()}>
              <Icon name="close" size={22} title="Close menu" />
            </button>
          </div>
          <nav aria-label="Menu">
            <ul className={styles.sheetList}>
              {primaryNav.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} end className={navClass}>
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <p className={styles.sheetLabel}>Workshop</p>
            <ul className={styles.sheetList}>
              {tools.map((tool) => (
                <li key={tool.slug}>
                  <NavLink to={`/${tool.slug}`} className={navClass}>
                    <Icon name={tool.icon} size={20} />
                    {toolName(tool)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </dialog>

      <main id="main" className={styles.main}>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <div className={`container ${styles.footerInner}`}>
          <div className={styles.footerBrand}>
            <span className={styles.brand}>
              <BrandMark size={28} />
              <span className={styles.brandName}>{site.name}</span>
            </span>
            <p className={styles.footerTagline}>{site.tagline}</p>
            <p className={styles.footerNote}>{site.promise}</p>
          </div>
          <nav aria-label="Footer" className={styles.footerNav}>
            <ul>
              {primaryNav.map((link) => (
                <li key={link.to}>
                  <Link to={link.to}>{link.label}</Link>
                </li>
              ))}
            </ul>
            <ul>
              {tools.map((tool) => (
                <li key={tool.slug}>
                  <Link to={`/${tool.slug}`}>{toolName(tool)}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className={styles.footerSmall}>{site.footerNote}</p>
        </div>
      </footer>
    </>
  );
}
