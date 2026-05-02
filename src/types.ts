export interface BookmarkItem {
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
  folderNames?: string[];
  categories?: string[];
  primaryCategory?: string | null;
  domains?: string[];
  primaryDomain?: string | null;
  githubUrls?: string[];
  articleTitle?: string | null;
  articleText?: string | null;
  articleSite?: string | null;
  score: number;
  matchedFields: string[];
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

export interface BookmarksResponse {
  items: BookmarkItem[];
  total: number;
  stats: BookmarkStats;
  facets: Facets;
}
