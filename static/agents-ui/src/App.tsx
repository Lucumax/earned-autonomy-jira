import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DataSource, PanelPayload, RosterPayload } from './contract';
import { ForgeDataSource, PreviewDataSource } from './dataSource';
import { PanelFoot, PanelHistory, PanelVerdict, PanelView } from './components/PanelView';
import { PreviewFrame } from './components/PreviewFrame';
import { RosterView } from './components/RosterView';
import { PreviewBar, type ThemeChoice } from './preview/PreviewBar';

interface Route {
  view: 'roster' | 'panel';
  key: string;
  step: string | null;
  theme: ThemeChoice | null;
}

/** `#/roster`, `#/panel/HELP-41`, optional `?step=4&theme=dark`. */
export function parseHash(hash: string): Route | null {
  if (!hash.startsWith('#/')) return null;
  const [path = '', query = ''] = hash.slice(2).split('?');
  const q = new URLSearchParams(query);
  const parts = path.split('/');
  const theme = q.get('theme');
  const base = { step: q.get('step'), theme: theme === 'light' || theme === 'dark' || theme === 'auto' ? (theme as ThemeChoice) : null };
  if (parts[0] === 'panel') return { view: 'panel', key: decodeURIComponent(parts[1] ?? 'HELP-41'), ...base };
  return { view: 'roster', key: 'HELP-41', ...base };
}

function buildHash(view: 'roster' | 'panel', key: string, step: string, theme: ThemeChoice): string {
  const q = new URLSearchParams();
  q.set('step', step);
  if (theme !== 'auto') q.set('theme', theme);
  return `#/${view === 'panel' ? `panel/${encodeURIComponent(key)}` : 'roster'}?${q.toString()}`;
}

function applyTheme(t: ThemeChoice) {
  const root = document.documentElement;
  if (t === 'auto') root.removeAttribute('data-ea-theme');
  else root.setAttribute('data-ea-theme', t);
}

/** Inside Forge the module type decides the view. Outside, the URL hash does. */
async function forgeRoute(): Promise<Route> {
  const { view } = await import('@forge/bridge');
  try {
    await view.theme.enable();
  } catch {
    /* tokens are optional; the fallback palette applies */
  }
  const ctx = (await view.getContext()) as { extension?: { type?: string; issue?: { key?: string } } };
  const type = ctx.extension?.type ?? '';
  if (type.includes('issuePanel') || ctx.extension?.issue?.key) return { view: 'panel', key: ctx.extension?.issue?.key ?? '', step: null, theme: null };
  return { view: 'roster', key: '', step: null, theme: null };
}

function useData<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ data, error: null }),
      (e: unknown) => live && setState({ data: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

function Screen({ ds, route, tick, reload, onNextStep }: { ds: DataSource; route: Route; tick: number; reload: () => void; onNextStep?: (id: string) => void }) {
  const roster = useData<RosterPayload>(() => (route.view === 'roster' ? ds.getRoster() : Promise.resolve(null as never)), [ds, route.view, tick]);
  const panel = useData<PanelPayload>(() => (route.view === 'panel' ? ds.getPanel(route.key) : Promise.resolve(null as never)), [ds, route.view, route.key, tick]);
  const cur = route.view === 'roster' ? roster : panel;
  if (cur.error) return <p className="state-msg state-err" role="alert">{cur.error}</p>;
  if (!cur.data) return <p className="state-msg">Loading</p>;
  if (route.view === 'roster' && roster.data) return <RosterView payload={roster.data} ds={ds} reload={reload} onNextStep={onNextStep} />;
  if (route.view === 'panel' && panel.data) {
    if (ds.kind === 'PREVIEW')
      return (
        <PreviewFrame
          payload={panel.data}
          verdict={<PanelVerdict payload={panel.data} ds={ds} reload={reload} />}
          history={
            <>
              <PanelHistory payload={panel.data} />
              <PanelFoot payload={panel.data} />
            </>
          }
        />
      );
    return (
      <div className="ea-shell">
        <PanelView payload={panel.data} ds={ds} reload={reload} />
      </div>
    );
  }
  return null;
}

export function App() {
  const initial = useMemo(() => parseHash(window.location.hash), []);
  const inFrame = window.self !== window.top;
  const useForge = !initial && inFrame;
  const [route, setRoute] = useState<Route | null>(initial ?? (useForge ? null : { view: 'roster', key: 'HELP-41', step: null, theme: null }));
  const [theme, setThemeState] = useState<ThemeChoice>(initial?.theme ?? 'auto');
  const [tick, setTick] = useState(0);
  const ds = useMemo<DataSource>(() => (useForge ? new ForgeDataSource() : new PreviewDataSource(initial?.step ?? undefined)), [useForge, initial]);

  useEffect(() => {
    if (useForge) forgeRoute().then(setRoute, () => setRoute({ view: 'roster', key: '', step: null, theme: null }));
  }, [useForge]);
  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    if (useForge) return;
    const onHash = () => {
      const r = parseHash(window.location.hash);
      if (!r) return;
      if (r.step && ds.preview) ds.preview.setStep(r.step);
      if (r.theme) setThemeState(r.theme);
      setRoute(r);
      setTick((t) => t + 1);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [useForge, ds]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const go = useCallback(
    (view: 'roster' | 'panel', key: string, step?: string) => {
      const s = step ?? ds.preview?.step ?? '1';
      window.location.hash = buildHash(view, key, s, theme);
    },
    [ds, theme],
  );
  const setTheme = (t: ThemeChoice) => {
    setThemeState(t);
    if (route) window.location.replace(buildHash(route.view, route.key, ds.preview?.step ?? '1', t));
  };

  if (!route) return <p className="state-msg">Loading</p>;
  return (
    <div id="ea-root" data-hook-ready="false">
      {ds.preview && <PreviewBar control={ds.preview} route={route} go={go} theme={theme} setTheme={setTheme} />}
      <Screen ds={ds} route={route} tick={tick} reload={reload} onNextStep={ds.preview ? (id) => go('roster', route.key, id) : undefined} />
      <ReadyFlag tick={tick} route={route} />
    </div>
  );
}

/** Sets data-hook-ready on the root once the data has rendered. */
function ReadyFlag({ tick, route }: { tick: number; route: Route }) {
  useEffect(() => {
    const root = document.getElementById('ea-root');
    if (!root) return;
    root.setAttribute('data-hook-ready', 'false');
    const t = window.setInterval(() => {
      if (document.querySelector('[data-testid="needs-you"], [data-testid="panel"]')) {
        root.setAttribute('data-hook-ready', 'true');
        window.clearInterval(t);
      }
    }, 30);
    return () => window.clearInterval(t);
  }, [tick, route.view, route.key]);
  return null;
}
