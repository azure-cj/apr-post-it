import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../../components';
import { SettingsApp, type SettingsAppProps } from './SettingsApp';
import { SettingsListings, type SettingsListingsProps } from './SettingsListings';
import { SettingsRules, type SettingsRulesProps } from './SettingsRules';
import { SettingsTeam, type SettingsTeamProps } from './SettingsTeam';
import './SettingsScreen.css';

export type SettingsTab = 'team' | 'listings' | 'rules' | 'app';

export const SETTINGS_TABS: readonly { readonly key: SettingsTab; readonly label: string }[] = [
  { key: 'team', label: 'Team' },
  { key: 'listings', label: 'Listings' },
  { key: 'rules', label: 'Rules' },
  { key: 'app', label: 'App' },
];

/** The tab a `?tab=` value names, or Team. */
export function settingsTab(value: string | null | undefined): SettingsTab {
  return SETTINGS_TABS.find((t) => t.key === value)?.key ?? 'team';
}

/** An agent's tabs (1.1.10): the team, to set their own FB details, and the app. */
export const AGENT_SETTINGS_TABS: readonly { readonly key: SettingsTab; readonly label: string }[] = [
  { key: 'team', label: 'Team' },
  { key: 'app', label: 'App' },
];

export interface SettingsScreenProps {
  readonly tab: SettingsTab;
  readonly onTabChange: (tab: SettingsTab) => void;
  readonly team: SettingsTeamProps;
  /** Without them (an agent's), no Listings or Rules tab. */
  readonly listings?: SettingsListingsProps | undefined;
  readonly rules?: SettingsRulesProps | undefined;
  readonly app: SettingsAppProps;
}

/**
 * The admin's page, in four tabs: Team (people, keys), Listings (the
 * Directory build and the listings check), Rules, and App (the theme, the
 * reminders, the version). An agent's is AgentSettingsScreen.
 */
export function SettingsScreen({ tab: asked, onTabChange, team, listings, rules, app }: SettingsScreenProps) {
  const base = useId();
  const TABS = listings && rules ? SETTINGS_TABS : AGENT_SETTINGS_TABS;
  const tab = TABS.some((t) => t.key === asked) ? asked : 'team';
  const tabs = useRef(new Map<SettingsTab, HTMLButtonElement>());
  const tabId = (key: SettingsTab) => `${base}-tab-${key}`;
  const panelId = (key: SettingsTab) => `${base}-panel-${key}`;
  const [adding, setAdding] = useState(false);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((t) => t.key === tab);
    const last = TABS.length - 1;
    const to =
      event.key === 'ArrowRight' ? (at === last ? 0 : at + 1)
      : event.key === 'ArrowLeft' ? (at === 0 ? last : at - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : -1;
    const next = TABS[to];
    if (!next) return;
    event.preventDefault();
    onTabChange(next.key);
    tabs.current.get(next.key)?.focus();
  };

  return (
    <div className="page settings">
      <header className="page-header settings__header">
        <div className="settings__title-row">
          <h1 className="page-header__title" tabIndex={-1}>
            Settings
          </h1>
          {tab === 'team' && team.onAddPerson ? (
            <Button variant="primary" data-tour="settings-add" onClick={() => setAdding(true)}>
              Add person
            </Button>
          ) : null}
        </div>
        <div data-tour="settings-tabs" className="settings__tabs" role="tablist" aria-label="Settings" onKeyDown={onKeyDown}>
          {TABS.map((t) => {
            const on = t.key === tab;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  if (el) tabs.current.set(t.key, el);
                  else tabs.current.delete(t.key);
                }}
                type="button"
                role="tab"
                id={tabId(t.key)}
                aria-selected={on}
                aria-controls={on ? panelId(t.key) : undefined}
                tabIndex={on ? 0 : -1}
                className={['settings__tab', on ? 'settings__tab--on' : null].filter(Boolean).join(' ')}
                onClick={() => onTabChange(t.key)}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      <div data-tour="settings-panel" className="settings__panel" role="tabpanel" id={panelId(tab)} aria-labelledby={tabId(tab)}>
        {tab === 'team' ? (
          <SettingsTeam {...team} adding={adding} onAddingChange={setAdding} />
        ) : tab === 'listings' && listings ? (
          <SettingsListings {...listings} />
        ) : tab === 'rules' && rules ? (
          <SettingsRules {...rules} />
        ) : (
          <SettingsApp {...app} />
        )}
      </div>
    </div>
  );
}

/**
 * An agent's Settings (D32): the App tab's cards alone, Appearance, Reminders
 * and About, with no tabs, as it would be their only one.
 */
export function AgentSettingsScreen({ app }: { readonly app: SettingsAppProps }) {
  return (
    <div className="page settings">
      <header className="page-header settings__header">
        <div className="settings__title-row">
          <h1 className="page-header__title" tabIndex={-1}>
            Settings
          </h1>
        </div>
      </header>
      <div data-tour="settings-panel" className="settings__panel">
        <SettingsApp {...app} />
      </div>
    </div>
  );
}
