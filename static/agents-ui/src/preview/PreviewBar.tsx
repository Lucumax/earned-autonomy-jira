import type { PreviewControl } from '../contract';
import { MoonIcon, SunIcon } from '../components/icons';
import { useMedia } from '../hooks';

export type ThemeChoice = 'auto' | 'light' | 'dark';

export function PreviewBar({
  control,
  route,
  go,
  theme,
  setTheme,
}: {
  control: PreviewControl;
  route: { view: 'roster' | 'panel'; key: string };
  go: (view: 'roster' | 'panel', key: string, step?: string) => void;
  theme: ThemeChoice;
  setTheme: (t: ThemeChoice) => void;
}) {
  const phone = useMedia('(max-width: 600px)');

  const views = (
    <div className="pv-group" role="group" aria-label="View">
      <button className="pv-btn" aria-pressed={route.view === 'roster'} onClick={() => go('roster', route.key)}>
        Roster
      </button>
      <button className="pv-btn" aria-pressed={route.view === 'panel' && route.key === 'HELP-41'} onClick={() => go('panel', 'HELP-41')}>
        HELP-41
      </button>
      <button className="pv-btn" aria-pressed={route.view === 'panel' && route.key === 'HELP-43'} onClick={() => go('panel', 'HELP-43')}>
        HELP-43
      </button>
    </div>
  );
  const themes = (
    <div className="pv-group" role="group" aria-label="Theme">
      {(['auto', 'light', 'dark'] as ThemeChoice[]).map((t) => (
        <button key={t} className="pv-btn" aria-pressed={theme === t} onClick={() => setTheme(t)} title={`Theme: ${t}`}>
          {t === 'light' ? <SunIcon /> : t === 'dark' ? <MoonIcon /> : 'Auto'}
          <span className="sr-only">{t}</span>
        </button>
      ))}
    </div>
  );

  if (phone) {
    return (
      <div className="pv-bar pv-bar-phone" role="region" aria-label="Local preview controls">
        <span className="pv-tag">LOCAL PREVIEW, engine golden path</span>
        <details className="pv-details">
          <summary>Preview controls</summary>
          <div className="pv-panel">
            <label className="pv-pick">
              <span>Step</span>
              <select value={control.step} onChange={(e) => go(route.view, route.key, e.target.value)}>
                {control.steps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id === 'payoff' || s.id === 'j4' ? s.label : `Step ${s.label}`}: {s.title}
                  </option>
                ))}
              </select>
            </label>
            {views}
            {themes}
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="pv-bar" role="region" aria-label="Local preview controls">
      <span className="pv-tag">LOCAL PREVIEW, engine golden path</span>
      <div className="pv-steps" role="group" aria-label="Golden path step">
        <span className="pv-steps-label">Step</span>
        {control.steps.map((s) => (
          <button key={s.id} className="pv-btn" aria-pressed={control.step === s.id} title={s.title} onClick={() => go(route.view, route.key, s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <span className="pv-sep" />
      {views}
      {themes}
    </div>
  );
}
