import { createReadStream, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

export interface BookmarkRecord {
  id: string;
  tweetId?: string;
  authorHandle?: string;
  authorName?: string;
  authorProfileImageUrl?: string;
  url: string;
  text: string;
  postedAt?: string | null;
  bookmarkedAt?: string | null;
  syncedAt?: string | null;
  language?: string;
  engagement?: {
    likeCount?: number;
    repostCount?: number;
    replyCount?: number;
    quoteCount?: number;
    bookmarkCount?: number;
    viewCount?: number;
  };
  media?: string[];
  links?: string[];
  tags?: string[];
  folderIds?: string[];
  folderNames?: string[];
  categories?: string[];
  primaryCategory?: string | null;
  domains?: string[];
  primaryDomain?: string | null;
  githubUrls?: string[];
  articleTitle?: string | null;
  articleText?: string | null;
  articleSite?: string | null;
  enrichedAt?: string | null;
}

export interface BookmarkItem extends BookmarkRecord {
  score: number;
  matchedFields: string[];
}

export interface BookmarkQuery {
  query?: string;
  author?: string;
  category?: string;
  domain?: string;
  folder?: string;
  after?: string;
  before?: string;
  sort?: 'newest' | 'oldest' | 'relevance';
  limit?: number;
  offset?: number;
}

export interface BookmarkStats {
  total: number;
  indexed: number;
  classified: number;
  enriched: number;
  withMedia: number;
  withLinks: number;
  lastSync: string | null;
  dateRange: { earliest: string | null; latest: string | null };
  dataDir: string;
  cachePath: string;
  cacheExists: boolean;
  cacheSizeBytes: number;
}

export interface Facets {
  categories: Array<{ name: string; count: number }>;
  domains: Array<{ name: string; count: number }>;
  authors: Array<{ name: string; count: number }>;
  folders: Array<{ name: string; count: number }>;
  months: Array<{ name: string; count: number }>;
}

const DEFAULT_LIMIT = 40;
const MAX_LIMIT = 200;

export function dataDir(): string {
  return process.env.FT_DATA_DIR || path.join(homedir(), '.ft-bookmarks');
}

export function cachePath(): string {
  return path.join(dataDir(), 'bookmarks.jsonl');
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
}

const CATEGORY_PATTERNS: Array<[string, RegExp[]]> = [
  ['security', [/\bcve[-\s]?\d{4}/i, /\bvulnerabilit/i, /\bexploit/i, /\bmalware\b/i, /\bsecurity\s+(flaw|bug|issue|patch)/i]],
  ['tool', [/github\.com\/[\w.-]+\/[\w.-]+/i, /\bopen[\s-]?source\b/i, /\bcli\b.*\btool\b/i, /\btool\b.*\bcli\b/i, /\bnpm\s+(install|i)\b/i, /\bpip\s+install\b/i]],
  ['technique', [/\bhow\s+(I|we|to)\b/i, /\btutorial\b/i, /\bwalkthrough\b/i, /\bhere'?s?\s+how\b/i, /\bdeep[\s-]?dive\b/i]],
  ['launch', [/\bjust\s+(launched|shipped|released|dropped|published)\b/i, /\bannouncing\b/i, /\bintroduc(ing|es?)\b/i, /\bnow\s+(available|live|in\s+beta)\b/i]],
  ['research', [/arxiv\.org/i, /\bpaper\b.*\b(new|our|this|the)\b/i, /\bstudy\b.*\b(finds?|shows?|reveals?)\b/i, /\bresearch\b/i]],
  ['opinion', [/\bthread\b/i, /\bhot\s+take\b/i, /\bhere'?s?\s+(why|what|my\s+take)\b/i, /\bi\s+think\b/i]],
  ['commerce', [/\bamazon\.com\b/i, /\bshop\s+(here|now)\b/i, /\bbuy\s+(now|here|this)\b/i, /\bdiscount\b/i]]
];

function extractUrls(record: BookmarkRecord): string[] {
  const textUrls = (record.text.match(/https?:\/\/[^\s)>\]]+/gi) ?? []).filter((url) => !/https?:\/\/t\.co\//i.test(url));
  return [...new Set([...(record.links ?? []), ...(record.githubUrls ?? []), ...textUrls, record.url].filter(Boolean))];
}

function hostFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function deriveDomains(record: BookmarkRecord): string[] {
  return [...new Set(extractUrls(record).map(hostFromUrl).filter((host): host is string => Boolean(host)))];
}

function deriveCategories(record: BookmarkRecord, domains: string[]): string[] {
  const text = [record.text, record.articleTitle, record.articleText, domains.join(' ')].filter(Boolean).join(' ');
  const categories = CATEGORY_PATTERNS
    .filter(([, patterns]) => patterns.some((pattern) => pattern.test(text)))
    .map(([category]) => category);

  if (!categories.includes('tool') && domains.some((domain) => ['github.com', 'gitlab.com', 'huggingface.co', 'npmjs.com', 'pypi.org'].includes(domain))) {
    categories.push('tool');
  }
  if (!categories.includes('research') && domains.some((domain) => ['arxiv.org', 'nature.com', 'science.org'].includes(domain))) {
    categories.push('research');
  }

  return categories.length ? categories : ['unclassified'];
}

function normalizeRecord(input: BookmarkRecord): BookmarkRecord {
  const domains = asStringArray(input.domains);
  const resolvedDomains = domains.length ? domains : deriveDomains(input);
  const categories = asStringArray(input.categories);
  const resolvedCategories = categories.length ? categories : deriveCategories(input, resolvedDomains);
  return {
    ...input,
    categories: resolvedCategories,
    domains: resolvedDomains,
    folderNames: asStringArray(input.folderNames),
    links: asStringArray(input.links),
    media: asStringArray(input.media),
    githubUrls: asStringArray(input.githubUrls),
    primaryCategory: input.primaryCategory ?? resolvedCategories[0] ?? null,
    primaryDomain: input.primaryDomain ?? resolvedDomains[0] ?? null
  };
}

export async function readBookmarks(): Promise<BookmarkRecord[]> {
  const file = cachePath();
  if (!existsSync(file)) return [];

  const records: BookmarkRecord[] = [];
  const input = createReadStream(file, { encoding: 'utf8' });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });

  for await (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(normalizeRecord(JSON.parse(trimmed) as BookmarkRecord));
    } catch {
      // Skip malformed rows so one bad cache entry does not blank the dashboard.
    }
  }

  return records;
}

function parseDateMs(value?: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function bookmarkTime(record: BookmarkRecord): number {
  return parseDateMs(record.bookmarkedAt) ?? parseDateMs(record.postedAt) ?? parseDateMs(record.syncedAt) ?? 0;
}

function includesCase(value: string | undefined | null, query: string): boolean {
  return (value ?? '').toLowerCase().includes(query.toLowerCase());
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9_@./-]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function scoreBookmark(record: BookmarkRecord, query?: string): { score: number; matchedFields: string[] } {
  if (!query?.trim()) return { score: 0, matchedFields: [] };

  const terms = tokenize(query);
  const fields: Array<[string, string | undefined | null, number]> = [
    ['text', record.text, 6],
    ['article', `${record.articleTitle ?? ''} ${record.articleText ?? ''}`, 4],
    ['author', `${record.authorName ?? ''} ${record.authorHandle ?? ''}`, 3],
    ['links', [...(record.links ?? []), ...(record.githubUrls ?? [])].join(' '), 2],
    ['tags', [...(record.categories ?? []), ...(record.domains ?? []), ...(record.folderNames ?? [])].join(' '), 2]
  ];

  let score = 0;
  const matchedFields = new Set<string>();
  for (const term of terms) {
    for (const [fieldName, raw, weight] of fields) {
      const value = (raw ?? '').toLowerCase();
      if (!value.includes(term)) continue;
      const exactBoost = value.includes(query.toLowerCase()) ? weight : 0;
      score += weight + exactBoost;
      matchedFields.add(fieldName);
    }
  }

  return { score, matchedFields: [...matchedFields] };
}

function matchesFilters(record: BookmarkRecord, filters: BookmarkQuery, score: number): boolean {
  if (filters.query?.trim() && score <= 0) return false;
  if (filters.author && !includesCase(record.authorHandle, filters.author)) return false;
  if (filters.category && ![record.primaryCategory, ...(record.categories ?? [])].some((v) => includesCase(v, filters.category!))) return false;
  if (filters.domain && ![record.primaryDomain, ...(record.domains ?? [])].some((v) => includesCase(v, filters.domain!))) return false;
  if (filters.folder && !(record.folderNames ?? []).some((folder) => includesCase(folder, filters.folder!))) return false;

  const time = bookmarkTime(record);
  if (filters.after && time < Date.parse(filters.after)) return false;
  if (filters.before && time > Date.parse(filters.before)) return false;
  return true;
}

export function queryBookmarks(records: BookmarkRecord[], filters: BookmarkQuery): { items: BookmarkItem[]; total: number } {
  const limit = Math.min(Math.max(Number(filters.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const offset = Math.max(Number(filters.offset ?? 0), 0);

  const matched = records
    .map((record) => ({ record, ...scoreBookmark(record, filters.query) }))
    .filter(({ record, score }) => matchesFilters(record, filters, score));

  matched.sort((a, b) => {
    if (filters.sort === 'oldest') return bookmarkTime(a.record) - bookmarkTime(b.record);
    if (filters.sort === 'relevance' || filters.query?.trim()) {
      return b.score - a.score || bookmarkTime(b.record) - bookmarkTime(a.record);
    }
    return bookmarkTime(b.record) - bookmarkTime(a.record);
  });

  return {
    total: matched.length,
    items: matched.slice(offset, offset + limit).map(({ record, score, matchedFields }) => ({
      ...record,
      score,
      matchedFields
    }))
  };
}

function addCount(map: Map<string, number>, key?: string | null): void {
  if (!key) return;
  map.set(key, (map.get(key) ?? 0) + 1);
}

function topCounts(map: Map<string, number>, limit = 12): Array<{ name: string; count: number }> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

export function buildFacets(records: BookmarkRecord[]): Facets {
  const categories = new Map<string, number>();
  const domains = new Map<string, number>();
  const authors = new Map<string, number>();
  const folders = new Map<string, number>();
  const months = new Map<string, number>();

  for (const record of records) {
    addCount(categories, record.primaryCategory);
    addCount(domains, record.primaryDomain);
    addCount(authors, record.authorHandle);
    for (const folder of record.folderNames ?? []) addCount(folders, folder);
    const date = new Date(bookmarkTime(record));
    if (Number.isFinite(date.getTime()) && date.getTime() > 0) {
      addCount(months, `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
    }
  }

  return {
    categories: topCounts(categories),
    domains: topCounts(domains),
    authors: topCounts(authors),
    folders: topCounts(folders),
    months: [...months.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }))
  };
}

export function buildStats(records: BookmarkRecord[]): BookmarkStats {
  const file = cachePath();
  const times = records.map(bookmarkTime).filter((time) => time > 0).sort((a, b) => a - b);
  const syncTimes = records.map((r) => parseDateMs(r.syncedAt)).filter((time): time is number => time != null).sort((a, b) => a - b);
  const cacheExists = existsSync(file);
  const cacheSizeBytes = cacheExists ? statSync(file).size : 0;

  return {
    total: records.length,
    indexed: records.length,
    classified: records.filter((record) => record.primaryCategory && record.primaryCategory !== 'unclassified').length,
    enriched: records.filter((record) => record.articleText || record.articleTitle).length,
    withMedia: records.filter((record) => (record.media?.length ?? 0) > 0).length,
    withLinks: records.filter((record) => (record.links?.length ?? 0) > 0).length,
    lastSync: syncTimes.length ? new Date(syncTimes[syncTimes.length - 1]).toISOString() : null,
    dateRange: {
      earliest: times.length ? new Date(times[0]).toISOString() : null,
      latest: times.length ? new Date(times[times.length - 1]).toISOString() : null
    },
    dataDir: dataDir(),
    cachePath: file,
    cacheExists,
    cacheSizeBytes
  };
}
