import React from 'react';
import ReactDOM from 'react-dom/client';
import {
  Archive,
  BarChart3,
  Bookmark,
  CalendarClock,
  ChevronDown,
  Database,
  ExternalLink,
  Folder,
  Hash,
  LayoutDashboard,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Tags,
  TerminalSquare,
  Users
} from 'lucide-react';
import type { BookmarkItem, BookmarksResponse, Facets } from './types';
import './styles.css';

const navItems = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Search', icon: Search },
  { label: 'Categories', icon: Tags },
  { label: 'Authors', icon: Users },
  { label: 'Folders', icon: Folder },
  { label: 'Settings', icon: Settings }
];

const emptyResponse: BookmarksResponse = {
  items: [],
  total: 0,
  stats: {
    total: 0,
    indexed: 0,
    classified: 0,
    enriched: 0,
    withMedia: 0,
    withLinks: 0,
    lastSync: null,
    dateRange: { earliest: null, latest: null },
    dataDir: '',
    cachePath: '',
    cacheExists: false,
    cacheSizeBytes: 0
  },
  facets: {
    categories: [],
    domains: [],
    authors: [],
    folders: [],
    months: []
  }
};

function compactNumber(value?: number | null): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value ?? 0);
}

function formatDate(value?: string | null): string {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function timeAgo(value?: string | null): string {
  if (!value) return 'Never';
  const diffMs = Date.now() - new Date(value).getTime();
  const days = Math.max(0, Math.round(diffMs / 86_400_000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}

function firstUrlHost(item: BookmarkItem): string {
  const raw = item.links?.[0] ?? item.githubUrls?.[0] ?? item.url;
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw;
  }
}

function tagList(item: BookmarkItem): string[] {
  return [
    item.primaryCategory,
    item.primaryDomain,
    ...(item.folderNames ?? []).slice(0, 2)
  ].filter((entry): entry is string => Boolean(entry));
}

async function fetchBookmarks(params: URLSearchParams): Promise<BookmarksResponse> {
  const response = await fetch(`/api/bookmarks?${params.toString()}`);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json() as Promise<BookmarksResponse>;
}

function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brandMark"><Archive size={19} /></span>
        <span>Field Theory Desk</span>
      </div>
      <nav>
        {navItems.map(({ label, icon: Icon }, index) => (
          <button className={index === 0 ? 'navItem active' : 'navItem'} key={label}>
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebarStatus">
        <TerminalSquare size={18} />
        <div>
          <strong>Local cache</strong>
          <span>Reads Field Theory JSONL</span>
        </div>
      </div>
    </aside>
  );
}

function KpiStrip({ data }: { data: BookmarksResponse }) {
  const items = [
    { label: 'Total bookmarks', value: compactNumber(data.stats.total), icon: Bookmark },
    { label: 'Indexed', value: compactNumber(data.stats.indexed), icon: Database },
    { label: 'Classified', value: `${compactNumber(data.stats.classified)}/${compactNumber(data.stats.total)}`, icon: Sparkles },
    { label: 'Last sync', value: timeAgo(data.stats.lastSync), icon: CalendarClock }
  ];

  return (
    <section className="kpis" aria-label="Bookmark stats">
      {items.map(({ label, value, icon: Icon }) => (
        <div className="kpi" key={label}>
          <span className="kpiIcon"><Icon size={18} /></span>
          <span className="kpiLabel">{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </section>
  );
}

function MiniChart({ facets }: { facets: Facets }) {
  const max = Math.max(...facets.months.map((item) => item.count), 1);
  const lastMonths = facets.months.slice(-18);

  return (
    <section className="panel activityPanel">
      <header className="panelHeader">
        <div>
          <h2>Bookmark Activity</h2>
          <span>{lastMonths.length ? `${lastMonths[0].name} to ${lastMonths[lastMonths.length - 1].name}` : 'No timeline data'}</span>
        </div>
        <BarChart3 size={19} />
      </header>
      <div className="bars" aria-label="Monthly activity chart">
        {lastMonths.map((item) => (
          <div className="barColumn" key={item.name}>
            <span style={{ height: `${Math.max(8, (item.count / max) * 100)}%` }} />
            <small>{item.name.slice(5)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function Distribution({ title, items }: { title: string; items: Array<{ name: string; count: number }> }) {
  const max = Math.max(...items.map((item) => item.count), 1);
  return (
    <section className="panel distribution">
      <header className="panelHeader">
        <h2>{title}</h2>
      </header>
      <div className="distRows">
        {items.slice(0, 7).map((item) => (
          <button className="distRow" key={item.name}>
            <span>{item.name}</span>
            <i><b style={{ width: `${(item.count / max) * 100}%` }} /></i>
            <strong>{item.count}</strong>
          </button>
        ))}
      </div>
    </section>
  );
}

function ResultRow({ item, active, onSelect }: { item: BookmarkItem; active: boolean; onSelect: () => void }) {
  const tags = tagList(item);
  return (
    <button className={active ? 'resultRow active' : 'resultRow'} onClick={onSelect}>
      <img
        src={item.authorProfileImageUrl || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(item.authorHandle ?? item.id)}`}
        alt=""
      />
      <span className="resultMain">
        <span className="resultMeta">
          <strong>{item.authorName || item.authorHandle || 'Unknown author'}</strong>
          {item.authorHandle && <em>@{item.authorHandle}</em>}
          <small>{formatDate(item.bookmarkedAt || item.postedAt)}</small>
        </span>
        <span className="resultText">{item.text}</span>
        <span className="tagLine">
          {tags.map((tag) => <mark key={tag}>{tag}</mark>)}
          <small>{firstUrlHost(item)}</small>
        </span>
      </span>
      <ExternalLink size={16} />
    </button>
  );
}

function ResultsList({ items, total, selected, onSelect }: {
  items: BookmarkItem[];
  total: number;
  selected?: BookmarkItem;
  onSelect: (item: BookmarkItem) => void;
}) {
  return (
    <section className="panel resultsPanel">
      <header className="panelHeader">
        <div>
          <h2>Results</h2>
          <span>{compactNumber(total)} matching bookmarks</span>
        </div>
        <ChevronDown size={18} />
      </header>
      <div className="resultList">
        {items.map((item) => (
          <ResultRow
            item={item}
            key={item.id}
            active={selected?.id === item.id}
            onSelect={() => onSelect(item)}
          />
        ))}
      </div>
    </section>
  );
}

function Inspector({ item }: { item?: BookmarkItem }) {
  if (!item) {
    return (
      <aside className="inspector emptyInspector">
        <Search size={24} />
        <strong>No bookmark selected</strong>
        <span>Run a search or select a row to inspect source links, tags, dates, and engagement.</span>
      </aside>
    );
  }

  const links = [...(item.githubUrls ?? []), ...(item.links ?? [])].slice(0, 5);

  return (
    <aside className="inspector">
      <div className="authorBlock">
        <img
          src={item.authorProfileImageUrl || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(item.authorHandle ?? item.id)}`}
          alt=""
        />
        <div>
          <strong>{item.authorName || item.authorHandle || 'Unknown author'}</strong>
          {item.authorHandle && <span>@{item.authorHandle}</span>}
        </div>
      </div>
      <p className="inspectText">{item.text}</p>
      <div className="inspectTags">
        {tagList(item).map((tag) => <mark key={tag}>{tag}</mark>)}
      </div>
      <div className="factGrid">
        <span><small>Posted</small><strong>{formatDate(item.postedAt)}</strong></span>
        <span><small>Saved</small><strong>{formatDate(item.bookmarkedAt)}</strong></span>
        <span><small>Likes</small><strong>{compactNumber(item.engagement?.likeCount)}</strong></span>
        <span><small>Views</small><strong>{compactNumber(item.engagement?.viewCount)}</strong></span>
      </div>
      {item.articleTitle && (
        <section className="inspectSection">
          <h3>Article</h3>
          <strong>{item.articleTitle}</strong>
          {item.articleSite && <span>{item.articleSite}</span>}
        </section>
      )}
      <section className="inspectSection">
        <h3>Links</h3>
        {links.length ? links.map((link) => (
          <a href={link} key={link} target="_blank" rel="noreferrer">
            <Link2 size={14} />
            <span>{link}</span>
          </a>
        )) : <span>No linked URLs in this bookmark.</span>}
      </section>
      <a className="openButton" href={item.url} target="_blank" rel="noreferrer">
        <ExternalLink size={16} />
        Open source bookmark
      </a>
    </aside>
  );
}

function App() {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [domain, setDomain] = React.useState('');
  const [sort, setSort] = React.useState('newest');
  const [data, setData] = React.useState<BookmarksResponse>(emptyResponse);
  const [selected, setSelected] = React.useState<BookmarkItem | undefined>();
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [error, setError] = React.useState('');

  const params = React.useMemo(() => {
    const next = new URLSearchParams({ limit: '80', sort });
    if (query.trim()) next.set('query', query.trim());
    if (category) next.set('category', category);
    if (domain) next.set('domain', domain);
    return next;
  }, [category, domain, query, sort]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchBookmarks(params);
      setData(next);
      setSelected((current) => next.items.find((item) => item.id === current?.id) ?? next.items[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load bookmarks');
    } finally {
      setLoading(false);
    }
  }, [params]);

  React.useEffect(() => {
    const timeout = window.setTimeout(load, 180);
    return () => window.clearTimeout(timeout);
  }, [load]);

  async function runSync() {
    setSyncing(true);
    setError('');
    try {
      const response = await fetch('/api/sync', { method: 'POST' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? 'Sync failed');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  async function reloadIndex() {
    setLoading(true);
    setError('');
    try {
      await fetch('/api/reload', { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reload failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="appShell">
      <Sidebar />
      <main className="workspace">
        <header className="topbar">
          <div className="searchBox">
            <Search size={19} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search bookmarks"
            />
          </div>
          <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category filter">
            <option value="">All categories</option>
            {data.facets.categories.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
          <select value={domain} onChange={(event) => setDomain(event.target.value)} aria-label="Domain filter">
            <option value="">All domains</option>
            {data.facets.domains.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
          <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort order">
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="relevance">Relevance</option>
          </select>
          <button className="commandButton" onClick={runSync} disabled={syncing}>
            {syncing ? <Loader2 className="spin" size={17} /> : <RefreshCw size={17} />}
            Sync
          </button>
          <button className="commandButton secondary" onClick={reloadIndex} disabled={loading}>
            <Database size={17} />
            Reload
          </button>
        </header>
        {error && <div className="notice">{error}</div>}
        {!data.stats.cacheExists && (
          <div className="notice">
            No Field Theory cache was found at {data.stats.cachePath || '~/.ft-bookmarks/bookmarks.jsonl'}.
            Install the CLI and run <code>ft sync</code>, or set <code>FT_DATA_DIR</code>.
          </div>
        )}
        <KpiStrip data={data} />
        <div className="dashboardGrid">
          <div className="leftColumn">
            <MiniChart facets={data.facets} />
            <div className="splitPanels">
              <Distribution title="Categories" items={data.facets.categories} />
              <Distribution title="Domains" items={data.facets.domains} />
            </div>
            {loading ? (
              <section className="panel loadingPanel"><Loader2 className="spin" /> Loading bookmarks</section>
            ) : (
              <ResultsList items={data.items} total={data.total} selected={selected} onSelect={setSelected} />
            )}
          </div>
          <Inspector item={selected} />
        </div>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
