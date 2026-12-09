import { auth } from '../firebase';
import { CoverKind, FandomKind, FandomReleaseItem, FandomSource, MediaType } from '../types';

export interface MediaEnrichResult {
  coverUrl: string;
  coverKind: CoverKind;
  pageCount: number;
  totalChapters: number;
  runtimeMinutes: number;
  seasonsCount: number;
  episodesCount: number;
  releaseYear: string;
  isPartOfSeries: boolean;
  fandomName: string;
  seriesOrderLabel: string;
  aiError?: string;
}

export interface FandomResearchResult {
  summary: string;
  pastReleases: FandomReleaseItem[];
  upcomingReleases: FandomReleaseItem[];
  extraContent: FandomReleaseItem[];
  sources: FandomSource[];
  lastResearchedAt: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Please sign in with a verified account to use AI lookups.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function enrichMediaWithAi(
  title: string,
  type: MediaType
): Promise<MediaEnrichResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/media/enrich', {
    method: 'POST',
    headers,
    body: JSON.stringify({ title: title.trim(), type }),
  });
  const data = (await res.json()) as MediaEnrichResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not enrich media entry.');
  }
  return data;
}

export async function researchFandomWithAi(
  fandomName: string,
  kind: FandomKind,
  mediaTitles: string[] = []
): Promise<FandomResearchResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/media/fandom', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fandomName: fandomName.trim(), kind, mediaTitles }),
  });
  const data = (await res.json()) as FandomResearchResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not research fandom updates.');
  }
  return data;
}
