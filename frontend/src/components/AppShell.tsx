import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { auth, primaryNav, site, tools } from '../content/site';
import { signOut } from '../lib/auth';
import { useAccount, useToolName } from './account-context';
import { AccountProvider } from './AccountProvider';
import { BirthdayGreeting } from './BirthdayGreeting';
import { BrandMark } from './BrandMark';
import { ForestBackdrop } from './ForestBackdrop';
import { Icon } from './Icon';
import { JotButton } from './JotButton';
import { TesniButton } from './TesniButton';
import { TesniContext } from './tesni-context';
import styles from './AppShell.module.css';

/**
 * The frame around every page: the garden behind, a header with navigation,
 * the page itself, and a footer. On phones the navigation lives in a
 * bottom sheet (a native <dialog>); on wider screens it sits in the header
 * with the tools in a drop-down. Jot, beside it, catches a note from any page.
 * Signed out, Sign In takes Jot's place; signed in, Sign Out (and, for the
 * owner, Family) sits with the navigation.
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
  const navigate = useNavigate();
  const { account, status, signedOut } = useAccount();
  const [leaving, setLeaving] = useState(false);
  const signedIn = status === 'signed-in';
  const owner = signedIn && account?.isOwner === true;
  // Tesni the cat is away on every load, and only someone signed in can call her (Rick, 2026-10-06);
  // signing out sends her off.
  const [tesniCalled, setTesniCalled] = useState(false);
  const tesniOut = signedIn && tesniCalled;
  const tesni = useMemo(() => ({ out: tesniOut, toggle: () => setTesniCalled(!tesniOut) }), [tesniOut]);
  const tesniHere = signedIn && location.pathname === '/';

  const leave = async () => {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      // The cookie may already be gone, or the workshop out of reach: the page forgets the account either way.
    }
    setLeaving(false);
    // Home first, committed at once (not in a transition): forgetting the account while a
    // guarded page is still on screen would send the writer to Sign In instead.
    await navigate('/', { flushSync: true });
    signedOut();
  };

  // Any navigation closes the sheet and returns the reader to the top.
  useEffect(() => {
    sheet.current?.close();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink;

  return (
    <TesniContext.Provider value={tesni}>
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
            {owner ? (
              <NavLink to="/family" className={navClass}>
                {auth.header.family}
              </NavLink>
            ) : null}
            {signedIn ? (
              <button
                type="button"
                className={`${styles.navLink} ${styles.navButton}`}
                onClick={() => void leave()}
                disabled={leaving}
              >
                {leaving ? auth.header.signingOut : auth.header.signOut}
              </button>
            ) : null}
          </nav>

          <div className={styles.headerActions}>
            {/* Tesni's switch, on the home page for someone signed in: here where the header has room, else in the menu sheet. */}
            {tesniHere ? (
              <span className={styles.tesniHeader}>
                <TesniButton />
              </span>
            ) : null}
            {status === 'signed-out' ? (
              <Link to="/sign-in" className={styles.signIn}>
                <Icon name="arrowRight" size={18} />
                {auth.header.signIn}
              </Link>
            ) : (
              <JotButton />
            )}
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
            <button
              type="button"
              className={styles.closeButton}
              aria-label="Close menu"
              onClick={() => sheet.current?.close()}
            >
              <Icon name="close" size={22} />
            </button>
          </div>
          {tesniHere ? (
            <div className={styles.sheetTesni}>
              <TesniButton onPress={() => sheet.current?.close()} />
            </div>
          ) : null}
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
            {signedIn ? (
              <>
                <p className={styles.sheetLabel}>
                  {auth.header.signedInAs} {account?.displayName}
                </p>
                <ul className={styles.sheetList}>
                  {owner ? (
                    <li>
                      <NavLink to="/family" className={navClass}>
                        <Icon name="people" size={20} />
                        {auth.header.family}
                      </NavLink>
                    </li>
                  ) : null}
                  <li>
                    <button
                      type="button"
                      className={`${styles.navLink} ${styles.navButton}`}
                      onClick={() => void leave()}
                      disabled={leaving}
                    >
                      <Icon name="arrowLeft" size={20} />
                      {leaving ? auth.header.signingOut : auth.header.signOut}
                    </button>
                  </li>
                </ul>
              </>
            ) : null}
          </nav>
        </div>
      </dialog>

      {/* On the day, for the one it is for: a card over everything, confetti and the tune (step 35). */}
      <BirthdayGreeting />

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
    </TesniContext.Provider>
  );
}
