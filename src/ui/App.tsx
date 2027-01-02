import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { BUILT_IN_SCRIPT_URL } from '@/config';
import { activeAdmins, activeInterns, addDays, isDate, peopleIn, samePerson, waitingPosts } from '@/core/summary';
import { periodFromQuery, periodQuery } from '@/core/records';
import { currentQueue, rowsOf } from '@/core/queues';
import { weekOf } from '@/core/week';
import { canManage, DEFAULT_RULES, isAdmin, UserFacingError, type Role, type User } from '@/core/types';
import {
  Button,
  Card,
  Notice,
  Sidebar,
  Spinner,
  TitleBar,
  type IconName,
  type SidebarProps,
  type WindowControlsProps,
} from './components';
import { AccountSignInScreen } from './screens/AccountSignIn';
import { SignInScreen } from './screens/SignInScreen';
import { OutboxBanner } from './OutboxBanner';
import { PendingNotifier } from './PendingNotifier';
import { PostReminder } from './PostReminder';
import { WhatsNew } from './WhatsNew';
import { HelpScreen, OnboardingContext, useOnboarding, useOnboardingController } from './onboarding';
import { UpdateBanner, type CheckResult } from './UpdateBanner';
import { version as APP_VERSION } from '../../package.json';
import { useSignInRole } from './screens/SignInScreen.role';
import { FindScreen, LogPostScreen, PropertyScreen, QueueScreen } from './screens/intern';
import { VirtualOfficeScreen } from './screens/office';
import { CompanyScreen, HiringScreen, MarketingScreen, ShowcaseScreen } from './screens/marketing';
import {
  AgentSettingsScreen,
  AssignScreen,
  InternsScreen,
  monitorWeek,
  RecordsScreen,
  SettingsScreen,
  settingsTab,
  MyTrackerScreen,
  TrackerScreen,
  type QueueSave,
  type SettingsScreenProps,
} from './screens/manager';
import { weekSwitch } from './screens/manager/weekSwitch';
import { useTheme } from './state/theme';
import { Launch } from './startup/Launch';
import type { Platform } from '@/platform';
import type { AddPersonInput } from '@/core/tracker';
import {
  manilaTime,
  paths,
  sectionOf,
  useApp,
  useAssignments,
  useDirectoryList,
  useNotify,
  useHighlights,
  usePosts,
  useStore,
  useRefusedPosts,
  useTeam,
  sentenceOf,
  useScreenRefresh,
  useUser,
  useZoom,
  navKeys,
  type FromList,
  type NavKey,
} from './state';
import './App.css';

export { paths } from './state';

/** Where a person lands after signing in: an intern's queue, an admin's tracker. */
export function homeFor(user: User): string {
  return canManage(user) ? paths.tracker : paths.queue;
}

interface NavDef {
  readonly key: NavKey;
  readonly label: string;
  readonly path: string;
  readonly icon: IconName;
}

/**
 * The destinations a role gets, in order (docs/ROLES.md). Hiding a screen is
 * convenience only: the server enforces what each key may do. An admin given
 * a queue (D31) also gets My queue, before Find, while it runs or is coming,
 * or while a post of theirs waits for approval, and while they are on it:
 * `ownQueue`. An agent's Settings is the App tab's cards alone (D32).
 */
export function navFor(user: User, ownQueue = false): readonly NavDef[] {
  if (canManage(user)) {
    return [
      { key: 'tracker', label: 'Tracker', path: paths.tracker, icon: 'tracker' },
      { key: 'assign', label: 'Assign', path: paths.assign, icon: 'assign' },
      { key: 'records', label: 'Records', path: paths.records, icon: 'records' },
      ...(ownQueue ? [{ key: 'queue', label: 'My queue', path: paths.queue, icon: 'inbox' } as const] : []),
      { key: 'find', label: 'Properties', path: paths.find, icon: 'search' },
      { key: 'marketing', label: 'Marketing', path: paths.marketing, icon: 'megaphone' },
      { key: 'settings', label: 'Settings', path: paths.settings, icon: 'settings' },
    ];
  }
  return [
    // Their own day against the daily goal (1.1.10).
    { key: 'tracker', label: 'Tracker', path: paths.tracker, icon: 'tracker' },
    { key: 'queue', label: 'My queue', path: paths.queue, icon: 'inbox' },
    { key: 'find', label: 'Properties', path: paths.find, icon: 'search' },
    { key: 'marketing', label: 'Marketing', path: paths.marketing, icon: 'megaphone' },
    { key: 'settings', label: 'Settings', path: paths.settings, icon: 'settings' },
  ];
}


/**
 * Which nav item a path belongs to. A property and its log page belong to
 * whichever list opened them (`state.section`), and to Find otherwise.
 */
function navKeyFor(pathname: string, state: unknown): NavKey | null {
  const first = pathname.split('/')[1] ?? '';
  if (first === 'property') return sectionOf(state);
  // The agents' week is Records' second view (1.1.10).
  if (first === 'interns') return 'records';
  // Virtual office was its own item before 1.1.10; it is Marketing's now.
  if (first === 'virtual-office') return 'marketing';
  return navKeys.includes(first as NavKey) ? (first as NavKey) : null;
}

/** The window's name for a screen. A property and its log page name themselves after the listing. */
function titleFor(pathname: string): string | null {
  if (pathname.startsWith('/property/')) return null;
  const titles: Record<string, string> = {
    '/sign-in': 'Sign in',
    '/find': 'Properties',
    '/queue': 'My queue',
    '/assign': 'Assign',
    '/tracker': 'Tracker',
    '/interns': 'Records',
    '/records': 'Records',
    '/marketing': 'Marketing',
    '/marketing/showcase': 'Property showcase',
    '/marketing/virtual-office': 'Virtual office',
    '/marketing/hiring': 'Hiring',
    '/marketing/company': 'Company',
    '/settings': 'Settings',
    '/help': 'Help',
    '/kit': 'UI kit',
  };
  return titles[pathname] ?? 'APG Post-It';
}

/** The development-only reference of every component. Not in the production build. */
const KitScreen = import.meta.env.DEV ? lazy(() => import('./screens/KitScreen')) : null;

export interface AppProps {
  /** Shown under the sign-in card. Optional; nothing passes one today. */
  readonly signInNote?: ReactNode;
}

/** React Router v7's behaviour, adopted now. Tests pass the same to their routers. */
export const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true } as const;

/**
 * The window: the startup screen once at launch (startup/Launch.tsx), then the sidebar, the
 * title strip, the screen, and toasts. A hash router, because a
 * desktop app has no server to answer a deep link: `#/queue` survives a reload.
 * Needs an <AppStateProvider> above it.
 */
export function App(props: AppProps) {
  return (
    <HashRouter future={routerFuture}>
      <Launch>
        <AppShell {...props} />
      </Launch>
    </HashRouter>
  );
}

/** The app inside whatever router the caller provides: tests use a MemoryRouter. */
export function AppShell({ signInNote }: AppProps) {
  const app = useApp();
  const { session, user } = app;
  const [signInBusy, setSignInBusy] = useState(false);

  // Check for updates, at the sidebar's foot: the update banner's own check, run now.
  const notifyShell = useNotify();
  const checkNow = useRef<(() => Promise<CheckResult>) | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  // What's new: once after an update, and from the version at the sidebar's foot.
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const onCheckReady = useCallback((check: () => Promise<CheckResult>) => {
    checkNow.current = check;
  }, []);
  const checkUpdates = useCallback(async () => {
    if (!checkNow.current) return;
    setCheckingUpdates(true);
    const found = await checkNow.current();
    setCheckingUpdates(false);
    if (found === 'none') notifyShell(`You're on the latest version (${APP_VERSION}).`);
    else if (found === 'failed') notifyShell("Couldn't check for updates. Check your connection, then try again.", 'warn');
  }, [notifyShell]);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const lastPath = useRef(location.pathname);

  // ---- back, forward and refresh in the title bar ------------------------------
  // React Router keeps each entry's place in history.state.idx; the furthest
  // reached says whether there is anything to go forward to.
  const historyIdx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const navigationType = useNavigationType();
  const furthest = useRef(historyIdx);
  const seenKey = useRef(location.key);
  if (seenKey.current !== location.key) {
    seenKey.current = location.key;
    // A new screen opened drops the screens ahead of it; back and forward keep them.
    if (navigationType === 'PUSH' || historyIdx > furthest.current) furthest.current = historyIdx;
  }
  const screenRefresh = useScreenRefresh();
  const zoom = useZoom();
  const [remountKey, setRemountKey] = useState(0);
  const refreshScreen = useCallback(() => {
    if (screenRefresh) screenRefresh.refresh();
    else setRemountKey((k) => k + 1);
  }, [screenRefresh]);
  useEffect(() => {
    if (!user) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F5' || (e.ctrlKey && (e.key === 'r' || e.key === 'R'))) {
        // The WebView would reload the whole app (and sign in again): read the screen instead.
        e.preventDefault();
        refreshScreen();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        navigate(-1);
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        navigate(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user, refreshScreen, navigate]);
  const ownQueue = useOwnQueue(user);
  const queueCount = ownQueue?.left ?? 0;
  const currentKey = navKeyFor(location.pathname, location.state);
  // An admin's My queue stays while they are on it (or a listing opened from it): approving
  // their last waiting post mustn't take it from under them. It goes when they leave.
  const nav = user ? navFor(user, Boolean(ownQueue) || currentKey === 'queue') : [];

  // ---- switching pages slides, like scrolling (by request, 4 Dec) ------------
  // Down the sidebar, the new page comes up from below; up it, down from above.
  // Not on opening, nor within a page; Windows' "Animation effects" off makes it instant.
  const navIndex = nav.findIndex((item) => item.key === currentKey);
  const lastNav = useRef<{ key: typeof currentKey; index: number } | null>(null);
  useLayoutEffect(() => {
    const last = lastNav.current;
    lastNav.current = { key: currentKey, index: navIndex };
    const main = mainRef.current;
    if (!last || !main || last.key === currentKey) return;
    const dir = navIndex !== -1 && last.index !== -1 && navIndex < last.index ? 'up' : 'down';
    main.classList.remove('page-in--up', 'page-in--down');
    void main.offsetWidth; // restart the animation
    main.classList.add(`page-in--${dir}`);
    // While it slides, main clips it (no window scroll bar flashing in and out, which
    // shook the page); after, the class goes so nothing stays clipped.
    const done = (event: AnimationEvent) => {
      if (!event.animationName.startsWith('page-in-')) return;
      main.classList.remove('page-in--up', 'page-in--down');
      main.removeEventListener('animationend', done);
    };
    main.addEventListener('animationend', done);
    return () => main.removeEventListener('animationend', done);
  }, [currentKey, navIndex]);

  // ---- leaving Assign with unsaved changes asks first -------------------------
  const [assignDirty, setAssignDirty] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const requestLeave = useCallback(
    (go: () => void) => {
      if (assignDirty) setLeaving(() => go);
      else go();
    },
    [assignDirty],
  );

  // ---- closing the window asks first ------------------------------------------
  // The close button, Alt+F4, the taskbar and ⌘Q on a Mac all arrive here, held by the
  // platform. One question, which also says when Assign has unsaved changes.
  const { platform } = app;
  const [confirmingClose, setConfirmingClose] = useState(false);
  const closing = useRef(false);
  useEffect(
    () =>
      platform.onCloseRequested(() => {
        if (closing.current) return;
        // This question replaces any other that is open.
        setLeaving(null);
        setConfirmingSignOut(false);
        setConfirmingClose(true);
      }),
    [platform],
  );
  const windowControls = useWindowControls(platform);
  const [signInRole, setSignInRole] = useSignInRole(platform);
  const sidebar = useSidebarState(platform);
  const toggleSidebar = sidebar.toggle;

  // Tours and Help (1.1.7): a tour that moves to another screen asks first, like a link.
  const goTo = useCallback((path: string) => requestLeave(() => navigate(path)), [requestLeave, navigate]);
  const openWhatsNew = useCallback(() => setWhatsNewOpen(true), []);
  const onboarding = useOnboardingController({
    user,
    platform,
    pathname: location.pathname,
    home: user ? homeFor(user) : null,
    // Not known yet: an admin's queue still being read.
    myQueue: nav.some((item) => item.key === 'queue') ? true : ownQueue === undefined ? null : false,
    version: APP_VERSION,
    go: goTo,
    openWhatsNew,
  });

  // Ctrl+B shows and hides the sidebar's words, wherever focus is, unless a
  // question is open.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.key.toLowerCase() !== 'b') return;
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [signedIn, toggleSidebar]);

  // Every in-app link (the brand, the nav, a link on the screen) goes through
  // the question while there are unsaved changes; so does reloading the page.
  useEffect(() => {
    if (!assignDirty) return undefined;
    const onClick = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href^="#/"]') : null;
      if (!link) return;
      const to = (link.getAttribute('href') ?? '').slice(1);
      if (to === location.pathname + location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaving(() => () => navigate(to));
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (closing.current) return; // already asked, by the close question
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [assignDirty, location.pathname, location.search, navigate]);

  // Name the window after the screen.
  useEffect(() => {
    const title = titleFor(location.pathname);
    if (title) document.title = `${title} · APG Post-It`;
  }, [location.pathname]);

  // After moving to another screen: back to the top, and a screen reader
  // starts at the new heading, unless the screen already put focus inside
  // itself. Compared with the last path rather than "skip the first run", so
  // StrictMode's second run of effects doesn't move focus on arrival.
  useEffect(() => {
    if (lastPath.current === location.pathname) return;
    lastPath.current = location.pathname;
    (document.scrollingElement ?? document.documentElement).scrollTop = 0;
    const main = mainRef.current;
    if (!main || main.contains(document.activeElement)) return;
    (main.querySelector<HTMLElement>('h1[tabindex="-1"]') ?? main).focus({ preventScroll: true });
  }, [location.pathname]);

  // One sign-in at a time. Cancel aborts it, so a reply that arrives later
  // signs nobody in and says nothing.
  const { signIn } = app;
  const signingIn = useRef<AbortController | null>(null);
  const handleSignIn = useCallback(
    async (url: string, key: string, role?: Role) => {
      signingIn.current?.abort();
      const attempt = new AbortController();
      signingIn.current = attempt;
      setSignInError(null);
      setSignInBusy(true);
      try {
        const signedIn = await signIn(url, key, attempt.signal, role);
        if (attempt.signal.aborted) return;
        navigate(homeFor(signedIn), { replace: true });
      } catch (e) {
        if (attempt.signal.aborted) return;
        setSignInError(
          e instanceof UserFacingError
            ? e.message
            : BUILT_IN_SCRIPT_URL
              ? "Couldn't reach the web app. Check your connection, then try again."
              : "Couldn't reach the web app. Check the link and your connection, then try again.",
        );
      } finally {
        if (signingIn.current === attempt) {
          signingIn.current = null;
          setSignInBusy(false);
        }
      }
    },
    [signIn, navigate],
  );
  // Firebase: the account, then who the web app says it is. One at a time, as above.
  const { signInAccount } = app;
  const accountStep = useCallback(
    async (step: (signal: AbortSignal) => Promise<User | null>) => {
      signingIn.current?.abort();
      const attempt = new AbortController();
      signingIn.current = attempt;
      setSignInError(null);
      setSignInBusy(true);
      try {
        const signedIn = await step(attempt.signal);
        if (!attempt.signal.aborted && signedIn) navigate(homeFor(signedIn), { replace: true });
      } catch (e) {
        if (!attempt.signal.aborted) setSignInError(e instanceof UserFacingError ? e.message : "Couldn't sign you in. Try again.");
      } finally {
        if (signingIn.current === attempt) {
          signingIn.current = null;
          setSignInBusy(false);
        }
      }
    },
    [navigate],
  );
  const switchAccount = useCallback(async () => {
    signingIn.current?.abort();
    setSignInError(null);
    await app.signOut().catch(() => {});
  }, [app]);

  const cancelSignIn = useCallback(() => {
    signingIn.current?.abort();
    signingIn.current = null;
    setSignInBusy(false);
    setSignInError(null);
  }, []);
  // A sign-in still running when the window goes stops with it.
  useEffect(() => () => signingIn.current?.abort(), []);

  const { signOut } = app;
  const confirmSignOut = useCallback(async () => {
    await signOut();
    setConfirmingSignOut(false);
    setSignInError(null);
    navigate(paths.signIn, { replace: true });
  }, [signOut, navigate]);

  const sidebarNav: SidebarProps['nav'] = nav.map((item) => ({
    key: item.key,
    label: item.label,
    href: `#${item.path}`,
    icon: item.icon,
    ...(item.key === 'queue' && queueCount > 0
      ? { count: queueCount, countLabel: `${queueCount} left in your queue this week` }
      : {}),
  }));

  const skipToContent = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const main = mainRef.current;
    (main?.querySelector<HTMLElement>('h1[tabindex="-1"]') ?? main)?.focus();
  };

  const guard = (screen: ReactElement, allow?: (u: User) => boolean): ReactElement => {
    if (!user) return <Navigate to={paths.signIn} replace />;
    if (allow && !allow(user)) return <Navigate to={homeFor(user)} replace />;
    return screen;
  };

  const home = user ? <Navigate to={homeFor(user)} replace /> : <Navigate to={paths.signIn} replace />;

  const settled = session.status === 'signed-in' || session.status === 'signed-out' || session.status === 'account';

  return (
    <OnboardingContext.Provider value={onboarding.api}>
      <a className="skip-link" href="#main" onClick={skipToContent}>
        Skip to content
      </a>

      <div className="shell">
        {user ? (
          <Sidebar
            nav={sidebarNav}
            currentKey={currentKey}
            user={{ name: user.name, role: user.role }}
            onNavigate={(key) => {
              const target = nav.find((n) => n.key === key);
              if (target) requestLeave(() => navigate(target.path));
            }}
            onSignOut={() => requestLeave(() => setConfirmingSignOut(true))}
            collapsed={sidebar.collapsed}
            animate={sidebar.animate}
            onToggleCollapsed={toggleSidebar}
            dragRegion={windowControls !== null}
            appVersion={APP_VERSION}
            onCheckUpdates={() => void checkUpdates()}
            checkingUpdates={checkingUpdates}
            onWhatsNew={() => setWhatsNewOpen(true)}
            onHelp={onboarding.api.openHelp}
            helpCurrent={onboarding.api.helpOpen}
            helpBadge={onboarding.api.badge}
          />
        ) : null}

        <div className="shell__content">
          <TitleBar
            brandHref={user ? undefined : '#/'}
            windowControls={windowControls}
            nav={
              user
                ? {
                    onBack: () => navigate(-1),
                    onForward: () => navigate(1),
                    canBack: historyIdx > 0,
                    canForward: historyIdx < furthest.current,
                    onRefresh: refreshScreen,
                    refreshing: screenRefresh?.busy ?? false,
                    zoom,
                  }
                : null
            }
          />
          <UpdateBanner platform={platform} requestLeave={requestLeave} onCheckReady={onCheckReady} />
          {user ? <OutboxBanner who={user.name} /> : null}
          {user ? <PendingNotifier who={user.name} /> : null}
          {user ? <PostReminder who={user.name} /> : null}
          {user ? (
            <WhatsNew
              platform={platform}
              version={APP_VERSION}
              openNow={whatsNewOpen}
              onClosed={() => setWhatsNewOpen(false)}
              onShow={(show) => (show === 'help' ? onboarding.api.openHelp() : onboarding.api.start(show))}
            />
          ) : null}

          <main id="main" ref={mainRef} className="shell__main" tabIndex={-1} aria-busy={!settled || undefined}>
            {session.status === 'starting' ? (
              <Opening>Opening Post-It…</Opening>
            ) : session.status === 'resuming' ? (
              <Opening>{app.usesAccounts ? 'Signing you in…' : 'Checking your key with the web app…'}</Opening>
            ) : session.status === 'resume-failed' ? (
              <ResumeFailed error={session.error} onRetry={app.retrySignIn} onSignIn={app.usesAccounts ? switchAccount : app.showSignIn} />
            ) : session.status === 'account' ? (
              <AccountSignInScreen
                onSubmit={(email, password) => void accountStep((signal) => signInAccount(email, password, signal))}
                busy={signInBusy}
                error={signInError ?? session.error}
                initialEmail={app.lastEmail}
                onForgotPassword={app.resetPassword}
              />
            ) : (
              <Routes key={remountKey}>
                <Route
                  path={paths.signIn}
                  element={
                    user ? (
                      <Navigate to={homeFor(user)} replace />
                    ) : (
                      <>
                        <SignInScreen
                          onSubmit={(url, key, role) => void handleSignIn(url, key, role)}
                          role={signInRole}
                          onRoleChange={setSignInRole}
                          onCancel={cancelSignIn}
                          busy={signInBusy}
                          error={signInError}
                          initialUrl={app.settings.scriptUrl}
                          builtInUrl={BUILT_IN_SCRIPT_URL}
                        />
                        {signInNote ?? null}
                      </>
                    )
                  }
                />
                <Route path={paths.find} element={guard(<FindScreen />)} />
                <Route path="/property/:id" element={guard(<PropertyScreen />)} />
                <Route path="/property/:id/log" element={guard(<LogPostScreen />)} />
                <Route path="/property/:id/post" element={guard(<PropertyScreen postNow />)} />
                <Route path={paths.queue} element={guard(<QueueScreen />)} />
                <Route path={paths.assign} element={guard(<AssignRoute onDirtyChange={setAssignDirty} />, canManage)} />
                <Route path={paths.tracker} element={guard(<AnyTrackerRoute />)} />
                <Route path={paths.interns} element={guard(<InternsRoute />, canManage)} />
                <Route path={paths.records} element={guard(<RecordsRoute />, canManage)} />
                <Route path={paths.marketing} element={guard(<MarketingScreen />)} />
                <Route path={paths.showcase} element={guard(<ShowcaseScreen />)} />
                <Route path={paths.virtualOffice} element={guard(<VirtualOfficeScreen />)} />
                <Route path={paths.hiring} element={guard(<HiringScreen />)} />
                <Route path={paths.company} element={guard(<CompanyScreen />)} />
                {/* Where Virtual office was before 1.1.10. */}
                <Route path="/virtual-office" element={<Navigate to={paths.virtualOffice} replace />} />
                <Route path={paths.settings} element={guard(<SettingsRoute />)} />
                <Route path={paths.help} element={guard(<HelpScreen />)} />
                {KitScreen ? (
                  <Route
                    path="/kit"
                    element={
                      <Suspense fallback={<Spinner label="Loading the UI kit" className="shell__loading" />}>
                        <KitScreen />
                      </Suspense>
                    }
                  />
                ) : null}
                <Route path="/" element={home} />
                <Route path="*" element={home} />
              </Routes>
            )}
          </main>
        </div>
      </div>

      {confirmingSignOut ? (
        <SignOutDialog onCancel={() => setConfirmingSignOut(false)} onConfirm={confirmSignOut} withAccount={app.usesAccounts} />
      ) : null}

      {confirmingClose ? (
        <ConfirmDialog
          title="Close APG Post-It?"
          body={
            assignDirty
              ? "This queue has changes that aren't saved. Closing now loses them."
              : "You'll stay signed in on this computer."
          }
          cancelLabel="Cancel"
          confirmLabel="Close"
          busyLabel="Closing…"
          failure="Post-It couldn't close. Try again."
          onCancel={() => setConfirmingClose(false)}
          onConfirm={async () => {
            closing.current = true;
            try {
              await platform.destroy();
            } catch (err) {
              closing.current = false;
              throw err;
            }
          }}
        />
      ) : null}

      {leaving ? (
        <ConfirmDialog
          title="Leave without saving?"
          body="This queue has changes that aren't saved. Leaving now drops them."
          cancelLabel="Keep editing"
          confirmLabel="Leave without saving"
          onCancel={() => setLeaving(null)}
          onConfirm={async () => {
            const go = leaving;
            setLeaving(null);
            setAssignDirty(false);
            go();
          }}
        />
      ) : null}

      {onboarding.ui}
    </OnboardingContext.Provider>
  );
}

/**
 * The window's minimize, maximize and close, where the platform has a window
 * to control: null in a browser. Follows the window being maximized however
 * that happened (a double-click on the bar, Win+Up, a snap).
 */
function useWindowControls(platform: Platform): WindowControlsProps | null {
  const [maximized, setMaximized] = useState(false);
  const shown = platform.hasWindowControls;

  useEffect(() => {
    if (!shown) return undefined;
    let live = true;
    platform.isMaximized().then(
      (now) => live && setMaximized(now),
      () => {},
    );
    const stop = platform.onMaximizedChange((now) => setMaximized(now));
    return () => {
      live = false;
      stop();
    };
  }, [platform, shown]);

  return useMemo(
    () =>
      shown
        ? {
            maximized,
            onMinimize: () => void platform.minimize().catch(() => {}),
            onToggleMaximize: () => void platform.toggleMaximize().catch(() => {}),
            onClose: () => void platform.requestClose().catch(() => {}),
          }
        : null,
    [platform, shown, maximized],
  );
}

/** Where the sidebar's state is kept between launches. */
export const SIDEBAR_KEY = 'sidebar';

/** Below this window width the sidebar starts as a rail, whatever was kept. */
export const SIDEBAR_NARROW = 1000;

/**
 * Whether the sidebar is a rail: what was kept from last time, except that a
 * narrow window starts collapsed. Animates only once someone toggles it.
 */
function useSidebarState(platform: Platform) {
  const narrow = () => typeof window !== 'undefined' && window.innerWidth < SIDEBAR_NARROW;
  const [collapsed, setCollapsed] = useState(narrow);
  const [animate, setAnimate] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    let live = true;
    platform.readLocal(SIDEBAR_KEY).then(
      (kept) => {
        if (!live || touched.current || narrow()) return;
        if (kept === 'collapsed' || kept === 'expanded') setCollapsed(kept === 'collapsed');
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [platform]);

  const toggle = useCallback(() => {
    touched.current = true;
    setAnimate(true);
    setCollapsed((now) => {
      const next = !now;
      void platform.writeLocal(SIDEBAR_KEY, next ? 'collapsed' : 'expanded').catch(() => {});
      return next;
    });
  }, [platform]);

  return { collapsed, animate, toggle };
}

/**
 * Your queue now, for My queue in the nav: how much of it is left (the count
 * beside it), or null when there is nothing for you there, or undefined while
 * that isn't known: your queue or your posts not read yet. An intern always
 * has My queue; an admin has it while they have a queue running or coming, or
 * a post of their own still waiting for approval, which only My queue marks
 * approved (D31). Read on sign-in and every two minutes, unless a screen read
 * it in the last minute; the queue screen reads it more often while it is up,
 * and every save reads it again. The posts are PendingNotifier's.
 */
function useOwnQueue(user: User | null): { readonly left: number } | null | undefined {
  const app = useApp();
  const { assignments } = app;
  const snapshot = useStore(assignments.store);
  const logged = useStore(app.posts.store);
  const signedIn = user !== null;

  useEffect(() => {
    if (!signedIn) return undefined;
    void assignments.refresh(60_000);
    const timer = setInterval(() => void assignments.refresh(60_000), 120_000);
    return () => clearInterval(timer);
  }, [signedIn, assignments]);

  if (!user) return null;
  // Their queue now: the one running, else the next to start.
  const queue = snapshot.data ? currentQueue(user.name, snapshot.data, app.today()) : undefined;
  if (queue && snapshot.data) return { left: rowsOf(user.name, queue.key, snapshot.data).filter((a) => a.status !== 'Posted').length };
  // None, but a post still waiting for approval: My queue is where it is marked approved.
  const waiting = logged.data ? waitingPosts(logged.data, user.name, app.today()).length : 0;
  if (waiting > 0) return { left: 0 };
  // Nothing, once both are read (or failed to be): until then, a read may still bring one.
  const read = (r: { readonly data: unknown; readonly error: string | null }) => r.data !== null || r.error !== null;
  return read(snapshot) && read(logged) ? null : undefined;
}

/** A wait before anything can be shown, said in words. */
function Opening({ children }: { readonly children: string }) {
  return (
    <div className="opening">
      <Spinner label={children} />
      <p className="opening__text" aria-hidden="true">
        {children}
      </p>
    </div>
  );
}

/** The kept key could not be checked: say why, and offer the two ways on. */
function ResumeFailed({
  error,
  onRetry,
  onSignIn,
}: {
  readonly error: string;
  readonly onRetry: () => void;
  readonly onSignIn: () => void;
}) {
  return (
    <div className="resume">
      <Card className="resume__card">
        <h1 className="resume__title" tabIndex={-1}>
          Couldn't sign you in
        </h1>
        <Notice tone="danger" live className="resume__error">
          {error}
        </Notice>
        <p className="resume__help">
          Your key is still saved on this computer, so trying again needs nothing typed. Sign in again only if your
          admin gave you a new key.
        </p>
        <div className="resume__actions">
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
          <Button onClick={onSignIn}>Sign in with a key</Button>
        </div>
      </Card>
    </div>
  );
}

/**
 * Sign out, asked first: it takes the key off this computer, and signing in
 * again needs it pasted. Focus starts on staying, so Enter or Escape keeps you
 * signed in.
 */
function SignOutDialog({
  onCancel,
  onConfirm,
  withAccount,
}: {
  readonly onCancel: () => void;
  readonly onConfirm: () => Promise<void>;
  /** Signing in is by account: the key stays on this computer. */
  readonly withAccount: boolean;
}) {
  return (
    <ConfirmDialog
      title="Sign out of Post-It?"
      body={
        withAccount
          ? "You'll need your email and password to sign in again."
          : "Post-It will forget your key on this computer. To sign in again you'll need the key your admin gave you."
      }
      cancelLabel="Stay signed in"
      confirmLabel="Sign out"
      busyLabel="Signing out…"
      failure={withAccount ? "Post-It couldn't sign you out. Try again." : "Post-It couldn't remove your key. Try again."}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

interface ConfirmDialogProps {
  readonly title: string;
  readonly body: string;
  /** The safe choice. Focus starts on it, and Escape takes it. */
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly busyLabel?: string | undefined;
  /** Said when `onConfirm` fails with something other than a UserFacingError. */
  readonly failure?: string | undefined;
  readonly onCancel: () => void;
  readonly onConfirm: () => Promise<void>;
}

/** A question asked before something that can't be taken back. Focus starts on the safe answer. */
function ConfirmDialog({ title, body, cancelLabel, confirmLabel, busyLabel, failure, onCancel, onConfirm }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const bodyId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Modal where the WebView supports it (the rest of the window goes inert);
    // simply open where it doesn't, as in tests.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    stayRef.current?.focus();
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      // Back where you were, if it is still there.
      if (before?.isConnected) before.focus();
    };
  }, []);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof UserFacingError ? err.message : (failure ?? 'That didn’t work. Try again.'));
      setBusy(false);
    }
  };

  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <h2 id={titleId} className="confirm__title">
        {title}
      </h2>
      <p id={bodyId} className="confirm__body">
        {body}
      </p>
      {error ? (
        <Notice tone="danger" live>
          {error}
        </Notice>
      ) : null}
      <div className="confirm__actions">
        <Button ref={stayRef} onClick={cancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant="primary" busy={busy} onClick={() => void confirm()}>
          {busy && busyLabel ? busyLabel : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

// ------------------------------------------------------------------ the manager's screens

/**
 * Where Assign opens: whose queue, which week. `day` is any day of the week
 * (its Monday, or a day the Tracker shows); the link names the week's Monday.
 */
export function assignPath(intern: string | null, day: string): string {
  const params = new URLSearchParams();
  if (intern) params.set('intern', intern);
  params.set('week', isDate(day) ? weekOf(day) : day);
  return `${paths.assign}?${params.toString()}`;
}

/** The posts and assignments a manager screen needs, as one loading state and one sentence. */
function useManagerRows() {
  const posts = usePosts({ pollMs: 120_000 });
  const assignments = useAssignments({ pollMs: 120_000 });
  const properties = useDirectoryList();
  return {
    posts,
    assignments,
    properties: properties ?? [],
    loading: posts.data === null || assignments.data === null || properties === null,
    refreshing: posts.loading || assignments.loading,
    error: posts.error ?? assignments.error,
  };
}

const NO_NAMES: readonly string[] = [];

/**
 * Whose queues can be built: the team's active interns and, since D31, its
 * active admins, the person signed in included. Until the team has been read
 * (or when it can't be), everyone the tracker mentions, less the person signed
 * in, as interns, and `known` is false: admins may be among them.
 */
function useAssignable(
  rows: ReturnType<typeof useManagerRows>,
  me: User,
): { readonly interns: readonly string[]; readonly admins: readonly string[]; readonly known: boolean } {
  const { posts, assignments } = rows;
  const team = useTeam({ maxAgeMs: 300_000 });
  return useMemo(
    () =>
      team.data
        ? { interns: activeInterns(team.data), admins: activeAdmins(team.data), known: true }
        : {
            interns: peopleIn(assignments.data ?? [], posts.data ?? []).filter((name) => !samePerson(name, me.name)),
            admins: NO_NAMES,
            known: false,
          },
    [team.data, assignments.data, posts.data, me.name],
  );
}

function AssignRoute({ onDirtyChange }: { readonly onDirtyChange: (dirty: boolean) => void }) {
  const app = useApp();
  const me = useUser();
  const [params, setParams] = useSearchParams();
  const rows = useManagerRows();
  const { interns, admins, known } = useAssignable(rows, me);
  const today = app.today();

  // ?week= (any day of it reads as its Monday); an older link's ?date= too. Missing: this
  // week, which from Saturday is the coming one (weekOf).
  const asked = params.get('week') ?? params.get('date') ?? '';
  const week = weekOf(isDate(asked) ? asked : today);
  // No intern in the link: the screen asks whose queue first.
  const intern = params.get('intern') || null;
  // ?requeue= (from Records → Missed): the queue whose missed listings go in the week shown (next week).
  const requeueFrom = params.get('requeue') || null;
  // ?page=: the library's page, so Back and a reload keep it.
  const libraryPage = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  // Gone from the screen: nothing left unsaved to guard.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const set = (changes: { intern?: string | null; week?: string }) => {
    const next = new URLSearchParams(params);
    const who = changes.intern !== undefined ? changes.intern : intern;
    if (who) next.set('intern', who);
    else next.delete('intern');
    next.delete('date');
    // Requeue from Records is done once the screen moves on.
    next.delete('requeue');
    // The library's page belongs to one intern's week: another starts at the first.
    next.delete('page');
    next.set('week', changes.week ?? week);
    // Choosing an intern is a step forward, so Back returns to the list; a week is not.
    setParams(next, { replace: changes.intern === undefined });
  };

  const { tracker, directory, platform } = app;
  const { complete } = useOnboarding();
  const onSave = useCallback(
    async (save: QueueSave) => {
      const saved = await tracker.saveQueue(save.week, save.assignedTo, save.items, save.when);
      if (save.items.length > 0) complete('save-queue');
      return saved;
    },
    [tracker, complete],
  );
  const notify = useNotify();
  const highlights = useHighlights({ maxAgeMs: 60_000 });

  return (
    <AssignScreen
      interns={interns}
      admins={admins}
      me={me.name}
      teamKnown={known}
      managedInHub={app.usesAccounts}
      intern={intern}
      week={week}
      today={today}
      properties={rows.properties}
      posts={rows.posts.data ?? []}
      assignments={rows.assignments.data ?? []}
      settings={app.settings}
      onInternChange={(name) => set({ intern: name })}
      onWeekChange={(monday) => set({ week: monday })}
      onOpenQueue={(name, monday) => set({ intern: name, week: monday })}
      onSave={onSave}
      onDirtyChange={onDirtyChange}
      loading={rows.loading}
      error={rows.error}
      search={directory.search}
      onSaveQueues={async (monday, queues) => {
        const saved = await tracker.saveQueues(monday, queues);
        complete('save-queue');
        return saved;
      }}
      onQueuesSaved={(note) => {
        rows.assignments.reload();
        notify(note, 'ok');
      }}
      onOpenLink={(url) => void platform.open(url)}
      highlights={highlights.data ?? []}
      onRemoveHighlight={async (h) => {
        await tracker.setHighlight({ propertyId: h.propertyId, property: h.property, on: false });
        notify(`No longer highlighted: ${h.property || h.propertyId}.`, 'ok');
      }}
      libraryPage={libraryPage}
      requeueFrom={requeueFrom}
      onRequeueDone={() => {
        const next = new URLSearchParams(params);
        next.delete('requeue');
        setParams(next, { replace: true });
      }}
      onLibraryPageChange={(page) => {
        const next = new URLSearchParams(params);
        if (page > 1) next.set('page', String(page));
        else next.delete('page');
        setParams(next, { replace: true });
      }}
    />
  );
}

/** An admin's Tracker is everyone's day; an agent's, their own (1.1.10). */
function AnyTrackerRoute() {
  return canManage(useUser()) ? <TrackerRoute /> : <MyTrackerRoute />;
}

function MyTrackerRoute() {
  const app = useApp();
  const me = useUser();
  const navigate = useNavigate();
  const posts = usePosts({ pollMs: 120_000 });
  const loadedAt = posts.loadedAt;
  return (
    <MyTrackerScreen
      me={me.name}
      today={app.today()}
      posts={posts.data ?? []}
      onRefresh={() => posts.reload()}
      refreshing={posts.loading}
      loading={posts.data === null && !posts.error}
      error={posts.data ? null : posts.error}
      updatedAt={loadedAt === null ? null : manilaTime(loadedAt)}
      onOpenLink={(url) => void app.platform.open(url)}
      onOpenQueue={() => navigate(paths.queue)}
    />
  );
}

function TrackerRoute() {
  const app = useApp();
  const navigate = useNavigate();
  const rows = useManagerRows();
  // Always today (1.1.10): the past is on Records.
  const today = app.today();
  const date = today;
  const loadedAt = rows.posts.loadedAt;
  const team = useTeam({ maxAgeMs: 300_000 });
  const { platform } = app;
  const interns = internsPath(monitorWeek(date), today);
  const records = `${paths.records}?period=custom&from=${date}&to=${date}`;
  const settings = `${paths.settings}?tab=listings`;

  return (
    <TrackerScreen
      today={today}
      posts={rows.posts.data ?? []}
      assignments={rows.assignments.data ?? []}
      properties={rows.properties}
      team={team.data ?? undefined}
      onRefresh={() => {
        rows.posts.reload();
        rows.assignments.reload();
      }}
      refreshing={rows.refreshing}
      loading={rows.loading}
      error={rows.error}
      updatedAt={loadedAt === null ? null : manilaTime(loadedAt)}
      onOpenLink={(url) => void platform.open(url)}
      internsHref={`#${interns}`}
      onOpenInterns={() => navigate(interns)}
      recordsHref={`#${records}`}
      onOpenRecords={() => navigate(records)}
      settingsHref={`#${settings}`}
      onOpenSettings={() => navigate(settings)}
    />
  );
}

/** The Interns screen on a week: no `?week=` for the week it opens on anyway. */
export function internsPath(week: string, today: string): string {
  return week === monitorWeek(today) ? paths.interns : `${paths.interns}?week=${week}`;
}

function InternsRoute() {
  const app = useApp();
  const navigate = useNavigate();
  const { complete } = useOnboarding();
  const [params, setParams] = useSearchParams();
  const today = app.today();
  // The week shown: ?week= (any day of it), else the work week now under way.
  const opening = monitorWeek(today);
  const asked = params.get('week') ?? '';
  const week = isDate(asked) ? weekOf(asked) : opening;
  const team = useTeam({ maxAgeMs: 300_000, pollMs: 600_000 });
  const posts = usePosts({ pollMs: 120_000 });
  const assignments = useAssignments({ pollMs: 120_000 });
  const refused = useRefusedPosts({ maxAgeMs: 60_000, pollMs: 300_000 });
  const notify = useNotify();
  const loadedAt = posts.loadedAt;

  return (
    <InternsScreen
      onSwitchView={() => navigate(paths.records)}
      week={week}
      today={today}
      team={team.data}
      managedInHub={app.usesAccounts}
      posts={posts.data ?? []}
      assignments={assignments.data ?? []}
      onWeekChange={(next) => setParams(next === opening ? {} : { week: next }, { replace: true })}
      onRefresh={() => {
        team.reload();
        posts.reload();
        assignments.reload();
        refused.reload();
      }}
      refreshing={team.loading || posts.loading || assignments.loading}
      error={team.error ?? posts.error ?? assignments.error}
      updatedAt={loadedAt === null ? null : manilaTime(loadedAt)}
      onOpenLink={(url) => void app.platform.open(url)}
      // A server before v18 has no refused posts: the screen goes on without them.
      refused={refused.error ? null : refused.data}
      onHandleRefused={async (post) => {
        try {
          await app.tracker.handleRefused(post);
          notify(`Handled: ${post.agent}'s post of ${post.property}.`, 'ok');
        } catch (err) {
          notify(sentenceOf(err), 'danger');
          throw err;
        }
      }}
    />
  );
}

function RecordsRoute() {
  const app = useApp();
  const notify = useNotify();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const posts = usePosts({ pollMs: 120_000 });
  const assignments = useAssignments({ pollMs: 120_000 });
  const team = useTeam({ maxAgeMs: 300_000 });
  const { platform } = app;
  const today = app.today();
  // ?period=week&from=… and the like (core/records periodFromQuery); none: this week.
  const period = periodFromQuery({ period: params.get('period'), from: params.get('from'), to: params.get('to') }, today);
  const interns = useMemo(() => (team.data ? activeInterns(team.data) : []), [team.data]);
  return (
    <RecordsScreen
      posts={posts.data ?? []}
      assignments={assignments.data ?? []}
      today={today}
      period={period}
      onPeriodChange={(next) => setParams(periodQuery(next, today), { replace: true })}
      interns={interns}
      internsHref={(week) => `#${internsPath(week, today)}`}
      onOpenIntern={(_name, week) => navigate(internsPath(week, today))}
      loading={posts.data === null}
      error={posts.error ?? assignments.error}
      onSwitchView={() => navigate(paths.interns)}
      onRequeue={(intern, week) =>
        navigate(`${assignPath(intern, weekSwitch(intern, assignments.data ?? [], today).nextKey)}&requeue=${encodeURIComponent(week)}`)
      }
      onDownloadCsv={(fileName, csv) => {
        // Saved through Rust, every time: the WebView saves one download and quietly refuses the next.
        platform.saveRecords(fileName, csv).then(
          (path) => {
            const folder = path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));
            notify(
              <>
                Saved {fileName} in {folder ? 'Downloads\\APG Post-It\\Records' : 'Downloads'}.{' '}
                {folder ? (
                  <Button variant="link" onClick={() => void platform.open(folder)}>
                    Open folder
                  </Button>
                ) : null}
              </>,
              'ok',
            );
          },
          (err: unknown) => notify(sentenceOf(err), 'danger'),
        );
      }}
    />
  );
}

/**
 * Settings: an admin's four tabs; an agent's, the App tab's cards alone (D32),
 * so nothing it reads is an admin's (the team, the rules).
 */
function SettingsRoute() {
  return isAdmin(useUser()) ? <AdminSettingsRoute /> : <AgentSettingsRoute />;
}

/** An agent's Settings (1.1.10): Team, to set their own FB details, and App. */
function AgentSettingsRoute() {
  const app = useApp();
  const me = useUser();
  const [params, setParams] = useSearchParams();
  const team = useTeam({ maxAgeMs: 60_000 });
  const appCards = useAppCards();
  const { tracker, platform } = app;
  return (
    <SettingsScreen
      tab={settingsTab(params.get('tab'))}
      onTabChange={(tab) => setParams({ tab }, { replace: true })}
      team={{
        team: team.data,
        me: me.name,
        today: app.today(),
        ownOnly: true,
        loading: team.loading,
        error: team.data ? null : team.error,
        onUpdatePerson: async (name, changes) => {
          const person = await tracker.updatePerson(name, changes);
          team.reload();
          return person;
        },
        onOpenLink: (url) => void platform.open(url),
      }}
      app={appCards}
    />
  );
}

/** The App tab's cards, the same for everyone: the theme, the reminders, and the versions. */
function useAppCards(): SettingsScreenProps['app'] {
  const app = useApp();
  const server = useStore(app.server);
  const theme = useTheme();
  return {
    serverVersion: server.version || undefined,
    theme: theme.choice,
    onThemeChange: theme.setChoice,
    reminderDays: app.settings.pendingReminderDays,
    onReminderDaysChange: (days) => void app.saveSettings({ pendingReminderDays: days }).catch(() => {}),
    postReminderHour: app.settings.postReminderHour,
    onPostReminderHourChange: (hour) => void app.saveSettings({ postReminderHour: hour }).catch(() => {}),
  };
}

function AdminSettingsRoute() {
  const app = useApp();
  const notify = useNotify();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { platform, tracker } = app;
  const team = useTeam({ maxAgeMs: 60_000 });
  const posts = usePosts({ maxAgeMs: 120_000 });
  const server = useStore(app.server);
  const appCards = useAppCards();
  const me = useUser();
  // The version and rules as the server says them now, not as at sign-in.
  // Once on arrival: keyed on refreshServer (stable for the window), never on
  // `app`, which is a new object whenever the ping's answer changes the
  // settings, and would ask again forever.
  const { refreshServer } = app;
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    void refreshServer().finally(() => setAsked(true));
  }, [refreshServer]);
  const copy = (text: string) =>
    platform.copyText(text).then(
      () => notify('Copied.', 'ok'),
      () => notify("Couldn't copy. Select the text and copy it instead.", 'warn'),
    );
  const open = (url: string) => void platform.open(url);
  // A server that sends no rules can't save them: its defaults show, read-only.
  const rules =
    server.rules ??
    (server.known || asked
      ? {
          cooldownDays: app.settings.cooldownDays,
          repostDueDays: app.settings.repostDueDays,
          perWeek: DEFAULT_RULES.perWeek,
          queueWeeks: DEFAULT_RULES.queueWeeks,
        }
      : null);
  return (
    <SettingsScreen
      tab={settingsTab(params.get('tab'))}
      onTabChange={(tab) => setParams({ tab }, { replace: true })}
      team={{
        team: team.data,
        me: me.name,
        posts: posts.data,
        today: app.today(),
        loading: team.loading,
        error: team.data ? null : team.error,
        // Signed in by account, people are added, given roles and turned off on Alpha Listing Hub (v13).
        ...(app.usesAccounts
          ? { managedInHub: true }
          : {
              onAddPerson: (input: AddPersonInput) => tracker.addPerson(input),
              onSetActive: (name: string, active: boolean) => tracker.setActive(name, active),
              onNewKey: (name: string) => tracker.newKey(name),
            }),
        onUpdatePerson: (name, changes) => tracker.updatePerson(name, changes),
        onOpenLink: open,
        onCopy: copy,
        onOpenInterns: () => navigate(paths.interns),
      }}
      listings={{
        onDirectoryStatus: () => tracker.directoryStatus(),
        onRebuildDirectory: () => tracker.rebuildDirectory(),
        onIndexCheck: () => tracker.indexCheck(),
        onOpenLink: open,
      }}
      rules={{ rules, onSave: server.rules ? (next) => tracker.setRules(next) : undefined }}
      app={appCards}
    />
  );
}
