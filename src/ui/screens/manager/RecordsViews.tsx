import './RecordsViews.css';

export type RecordsView = 'posts' | 'agents';

const VIEWS: readonly { readonly key: RecordsView; readonly label: string }[] = [
  { key: 'posts', label: 'Posts' },
  { key: 'agents', label: 'Agents' },
];

/**
 * Records' two views (1.1.10): the posts over a period, and each agent's week
 * (what was the Agents page). Each is its own address, so a link to either
 * still works; this switch goes between them.
 */
export function RecordsViews({ view, onSwitch }: { readonly view: RecordsView; readonly onSwitch?: ((view: RecordsView) => void) | undefined }) {
  if (!onSwitch) return null;
  return (
    <nav className="records-views" aria-label="Records">
      {VIEWS.map((v) => (
        <button
          key={v.key}
          type="button"
          className={['records-views__tab', v.key === view ? 'records-views__tab--on' : null].filter(Boolean).join(' ')}
          aria-current={v.key === view ? 'page' : undefined}
          onClick={() => {
            if (v.key !== view) onSwitch(v.key);
          }}
        >
          {v.label}
        </button>
      ))}
    </nav>
  );
}
