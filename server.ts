import dotenv from 'dotenv';
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseApiKey(): string {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  } catch {
    return '';
  }
}

const FIREBASE_WEB_API_KEY = loadFirebaseApiKey();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthedRequest extends Request {
  uid?: string;
}

async function verifyFirebaseUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!FIREBASE_WEB_API_KEY) {
    res.status(500).json({ error: 'Firebase configuration missing on server.' });
    return;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.emailVerified) {
      res.status(403).json({ error: 'Verified account required.' });
      return;
    }
    req.uid = user.localId;
    next();
  } catch {
    res.status(401).json({ error: 'Unable to verify session token.' });
  }
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function verifyImageUrl(rawUrl: string): Promise<string> {
  const url = rawUrl.replace(/^http:\/\//i, 'https://').trim();
  if (!isSafeHttpUrl(url)) return '';
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-1023', 'User-Agent': 'MizanWorkspace/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return '';
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return '';
    const lenHeader = Number(resp.headers.get('content-length') || '0');
    if (lenHeader > 0 && lenHeader < 500) return '';
    return resp.url && isSafeHttpUrl(resp.url) ? resp.url : url;
  } catch {
    return '';
  }
}

function normalizeTitle(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function titleScore(candidate: string, query: string): number {
  const c = normalizeTitle(candidate);
  const q = normalizeTitle(query);
  if (!c || !q) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 80;
  if (c.includes(q)) return 60;
  const qWords = q.split(' ');
  const matches = qWords.filter((w) => c.includes(w)).length;
  return Math.round((matches / qWords.length) * 45);
}

interface CoverCandidate {
  url: string;
  kind: 'cover' | 'poster' | 'logo';
  pageCount?: number;
  runtimeMinutes?: number;
  seasonsCount?: number;
  episodesCount?: number;
  releaseYear?: string;
}

async function fetchBookOpenData(title: string): Promise<CoverCandidate | null> {
  const q = encodeURIComponent(title);
  const [olRes, gbRes] = await Promise.allSettled([
    fetch(`https://openlibrary.org/search.json?title=${q}&limit=6`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://www.googleapis.com/books/v1/volumes?q=intitle:${q}&maxResults=6`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const candidates: Array<CoverCandidate & { score: number }> = [];

  if (olRes.status === 'fulfilled' && olRes.value && Array.isArray(olRes.value.docs)) {
    for (const d of olRes.value.docs as Array<{
      title?: string;
      cover_i?: number;
      number_of_pages_median?: number;
      first_publish_year?: number;
    }>) {
      if (!d.cover_i) continue;
      candidates.push({
        url: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg?default=false`,
        kind: 'cover',
        pageCount: typeof d.number_of_pages_median === 'number' ? d.number_of_pages_median : undefined,
        releaseYear: d.first_publish_year ? String(d.first_publish_year) : undefined,
        score: titleScore(d.title || '', title) + (d.number_of_pages_median ? 5 : 0),
      });
    }
  }

  if (gbRes.status === 'fulfilled' && gbRes.value && Array.isArray(gbRes.value.items)) {
    for (const item of gbRes.value.items as Array<{
      volumeInfo?: {
        title?: string;
        pageCount?: number;
        publishedDate?: string;
        imageLinks?: Record<string, string>;
      };
    }>) {
      const info = item.volumeInfo;
      if (!info) continue;
      const img =
        info.imageLinks?.extraLarge ||
        info.imageLinks?.large ||
        info.imageLinks?.medium ||
        info.imageLinks?.thumbnail ||
        '';
      if (!img) continue;
      candidates.push({
        url: img.replace(/^http:\/\//i, 'https://'),
        kind: 'cover',
        pageCount: typeof info.pageCount === 'number' ? info.pageCount : undefined,
        releaseYear: info.publishedDate ? info.publishedDate.slice(0, 4) : undefined,
        score: titleScore(info.title || '', title) + (info.pageCount ? 6 : 0),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates.slice(0, 5)) {
    const verified = await verifyImageUrl(c.url);
    if (verified) {
      return {
        url: verified,
        kind: 'cover',
        pageCount: c.pageCount,
        releaseYear: c.releaseYear,
      };
    }
  }

  // Return metadata even if cover check failed
  const bestMeta = candidates[0];
  return bestMeta
    ? { url: '', kind: 'cover', pageCount: bestMeta.pageCount, releaseYear: bestMeta.releaseYear }
    : null;
}

async function fetchWikipediaImage(searchQuery: string): Promise<{ url: string; kind: 'poster' | 'logo' } | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      searchQuery
    )}&format=json&srlimit=3`;
    const sr = await fetch(searchUrl, {
      headers: { 'User-Agent': 'MizanWorkspace/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!sr.ok) return null;
    const srData = (await sr.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const firstTitle = srData.query?.search?.[0]?.title;
    if (!firstTitle) return null;

    const imgUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
      firstTitle
    )}&prop=pageimages&piprop=original&format=json`;
    const ir = await fetch(imgUrl, {
      headers: { 'User-Agent': 'MizanWorkspace/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!ir.ok) return null;
    const irData = (await ir.json()) as {
      query?: { pages?: Record<string, { original?: { source?: string } }> };
    };
    const pages = irData.query?.pages ? Object.values(irData.query.pages) : [];
    const src = pages[0]?.original?.source;
    if (!src) return null;
    const verified = await verifyImageUrl(src);
    if (!verified) return null;
    const lower = verified.toLowerCase();
    const kind: 'poster' | 'logo' = lower.includes('logo') || lower.includes('wordmark') ? 'logo' : 'poster';
    return { url: verified, kind };
  } catch {
    return null;
  }
}

async function fetchMovieOpenData(title: string): Promise<CoverCandidate | null> {
  const q = encodeURIComponent(title);
  const [itRes, wikiRes] = await Promise.allSettled([
    fetch(`https://itunes.apple.com/search?term=${q}&media=movie&limit=6`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetchWikipediaImage(`${title} film`),
  ]);

  const candidates: Array<CoverCandidate & { score: number }> = [];
  if (itRes.status === 'fulfilled' && itRes.value && Array.isArray(itRes.value.results)) {
    for (const r of itRes.value.results as Array<{
      trackName?: string;
      artworkUrl100?: string;
      trackTimeMillis?: number;
      releaseDate?: string;
    }>) {
      if (!r.artworkUrl100) continue;
      const posterUrl = r.artworkUrl100.replace('100x100bb', '600x900bb');
      candidates.push({
        url: posterUrl,
        kind: 'poster',
        runtimeMinutes: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 60000) : undefined,
        releaseYear: r.releaseDate ? r.releaseDate.slice(0, 4) : undefined,
        score: titleScore(r.trackName || '', title) + 10,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates.slice(0, 4)) {
    const verified = await verifyImageUrl(c.url);
    if (verified) {
      return {
        url: verified,
        kind: 'poster',
        runtimeMinutes: c.runtimeMinutes,
        releaseYear: c.releaseYear,
      };
    }
  }

  if (wikiRes.status === 'fulfilled' && wikiRes.value) {
    return {
      url: wikiRes.value.url,
      kind: wikiRes.value.kind,
      runtimeMinutes: candidates[0]?.runtimeMinutes,
      releaseYear: candidates[0]?.releaseYear,
    };
  }

  return candidates[0]
    ? { url: '', kind: 'poster', runtimeMinutes: candidates[0].runtimeMinutes, releaseYear: candidates[0].releaseYear }
    : null;
}

async function fetchSeriesOpenData(title: string): Promise<CoverCandidate | null> {
  const q = encodeURIComponent(title);
  const [tvmRes, jikanRes, itRes, wikiRes] = await Promise.allSettled([
    fetch(`https://api.tvmaze.com/singlesearch/shows?q=${q}&embed=episodes`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://api.jikan.moe/v4/anime?q=${q}&limit=5`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://itunes.apple.com/search?term=${q}&media=tvShow&limit=5`, {
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetchWikipediaImage(`${title} television series`),
  ]);

  const candidates: Array<CoverCandidate & { score: number }> = [];

  if (jikanRes.status === 'fulfilled' && jikanRes.value && Array.isArray(jikanRes.value.data)) {
    for (const a of jikanRes.value.data as Array<{
      title?: string;
      title_english?: string;
      episodes?: number;
      year?: number;
      aired?: { prop?: { from?: { year?: number } } };
      images?: { jpg?: { large_image_url?: string; image_url?: string } };
    }>) {
      const img = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || '';
      if (!img) continue;
      const bestNameScore = Math.max(
        titleScore(a.title || '', title),
        titleScore(a.title_english || '', title)
      );
      candidates.push({
        url: img,
        kind: 'poster',
        episodesCount: typeof a.episodes === 'number' ? a.episodes : undefined,
        releaseYear: a.year
          ? String(a.year)
          : a.aired?.prop?.from?.year
          ? String(a.aired.prop.from.year)
          : undefined,
        score: bestNameScore + 10,
      });
    }
  }

  if (tvmRes.status === 'fulfilled' && tvmRes.value) {
    const show = tvmRes.value as {
      name?: string;
      premiered?: string;
      image?: { original?: string; medium?: string };
      _embedded?: { episodes?: Array<{ season?: number }> };
    };
    const img = show.image?.original || show.image?.medium || '';
    const eps = show._embedded?.episodes || [];
    const seasons = new Set(eps.map((e) => e.season).filter((s): s is number => typeof s === 'number'));
    if (img) {
      candidates.push({
        url: img,
        kind: 'poster',
        seasonsCount: seasons.size || undefined,
        episodesCount: eps.length || undefined,
        releaseYear: show.premiered ? show.premiered.slice(0, 4) : undefined,
        score: titleScore(show.name || '', title) + 12,
      });
    }
  }

  if (itRes.status === 'fulfilled' && itRes.value && Array.isArray(itRes.value.results)) {
    for (const r of itRes.value.results as Array<{
      collectionName?: string;
      artistName?: string;
      artworkUrl100?: string;
      releaseDate?: string;
    }>) {
      if (!r.artworkUrl100) continue;
      candidates.push({
        url: r.artworkUrl100.replace('100x100bb', '600x900bb'),
        kind: 'poster',
        releaseYear: r.releaseDate ? r.releaseDate.slice(0, 4) : undefined,
        score: Math.max(titleScore(r.collectionName || '', title), titleScore(r.artistName || '', title)),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates.slice(0, 5)) {
    const verified = await verifyImageUrl(c.url);
    if (verified) {
      return {
        url: verified,
        kind: 'poster',
        seasonsCount: c.seasonsCount,
        episodesCount: c.episodesCount,
        releaseYear: c.releaseYear,
      };
    }
  }

  if (wikiRes.status === 'fulfilled' && wikiRes.value) {
    return {
      url: wikiRes.value.url,
      kind: wikiRes.value.kind,
      seasonsCount: candidates[0]?.seasonsCount,
      episodesCount: candidates[0]?.episodesCount,
      releaseYear: candidates[0]?.releaseYear,
    };
  }

  return candidates[0]
    ? {
        url: '',
        kind: 'poster',
        seasonsCount: candidates[0].seasonsCount,
        episodesCount: candidates[0].episodesCount,
        releaseYear: candidates[0].releaseYear,
      }
    : null;
}

function extractJsonObject<T>(rawText: string): T | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // -------------------------------------------------------------------------
  // POST /api/media/enrich
  // Fetches real internet book cover / official movie & series poster (or logo),
  // plus AI-verified page count, runtime, seasons/episodes, and trilogy/fandom info.
  // -------------------------------------------------------------------------
  app.post('/api/media/enrich', verifyFirebaseUser, async (req: AuthedRequest, res: Response) => {
    const body = req.body as { title?: unknown; type?: unknown };
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const type =
      body?.type === 'book' || body?.type === 'movie' || body?.type === 'series' ? body.type : null;

    if (!title || !type) {
      res.status(400).json({ error: 'Valid title and media type (book, movie, series) are required.' });
      return;
    }

    const ai = getGeminiClient();

    try {
      const openDataPromise =
        type === 'book'
          ? fetchBookOpenData(title)
          : type === 'movie'
          ? fetchMovieOpenData(title)
          : fetchSeriesOpenData(title);

      const aiPromise = ai
        ? ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Look up exact verified facts for the ${
              type === 'book' ? 'book' : type === 'movie' ? 'movie' : 'TV series or anime'
            } titled "${title}".
Return ONLY a JSON object with these exact keys:
{
  "pageCount": number (0 if not a book or unknown),
  "totalChapters": number (verified chapter count if it is a book and publicly known, else 0),
  "runtimeMinutes": number (total movie runtime in minutes, 0 if not a movie),
  "seasonsCount": number (total seasons released so far, 0 if not a series/anime),
  "episodesCount": number (total episodes across all seasons released so far, 0 if not a series/anime),
  "releaseYear": string (4-digit year, or ""),
  "isPartOfSeries": boolean (true if part of a trilogy, book/movie series, or multi-media fandom/universe),
  "fandomName": string (name of the trilogy, series, or overarching fandom/universe if isPartOfSeries is true, else ""),
  "seriesOrderLabel": string (e.g. "Book 1", "Movie 2", "Anime Series", or ""),
  "wikipediaQuery": string (exact Wikipedia article title for this work so a poster or logo can be looked up if needed)
}`,
            config: {
              tools: [{ googleSearch: {} }],
              systemInstruction:
                'You are a precise media librarian. Always respond with valid JSON only—no markdown commentary outside the JSON object.',
            },
          })
        : Promise.resolve(null);

      const [openData, aiOutcome] = await Promise.all([
        openDataPromise,
        aiPromise.catch((err: unknown) => ({ error: err instanceof Error ? err.message : 'AI lookup failed' })),
      ]);

      let aiParsed: {
        pageCount?: number;
        totalChapters?: number;
        runtimeMinutes?: number;
        seasonsCount?: number;
        episodesCount?: number;
        releaseYear?: string;
        isPartOfSeries?: boolean;
        fandomName?: string;
        seriesOrderLabel?: string;
        wikipediaQuery?: string;
      } | null = null;
      let aiError = '';

      if (!ai) {
        aiError = 'Gemini API key is not configured in Settings > Secrets.';
      } else if (aiOutcome && 'error' in aiOutcome) {
        aiError = aiOutcome.error;
      } else if (aiOutcome && 'text' in aiOutcome && aiOutcome.text) {
        aiParsed = extractJsonObject(aiOutcome.text);
      }

      let coverUrl = openData?.url || '';
      let coverKind: 'cover' | 'poster' | 'logo' | '' = coverUrl ? openData?.kind || '' : '';

      // If structured media APIs lacked an image, try Wikipedia using AI's exact article title
      if (!coverUrl && aiParsed?.wikipediaQuery) {
        const wikiFallback = await fetchWikipediaImage(aiParsed.wikipediaQuery);
        if (wikiFallback) {
          coverUrl = wikiFallback.url;
          coverKind = wikiFallback.kind;
        }
      }

      const pageCount =
        type === 'book'
          ? Math.max(0, Math.min(50000, Math.round(Number(aiParsed?.pageCount || openData?.pageCount || 0))))
          : 0;
      const totalChapters =
        type === 'book'
          ? Math.max(0, Math.min(10000, Math.round(Number(aiParsed?.totalChapters || 0))))
          : 0;
      const runtimeMinutes =
        type === 'movie'
          ? Math.max(0, Math.min(5000, Math.round(Number(aiParsed?.runtimeMinutes || openData?.runtimeMinutes || 0))))
          : 0;
      const seasonsCount =
        type === 'series'
          ? Math.max(0, Math.min(200, Math.round(Number(aiParsed?.seasonsCount || openData?.seasonsCount || 0))))
          : 0;
      const episodesCount =
        type === 'series'
          ? Math.max(0, Math.min(20000, Math.round(Number(aiParsed?.episodesCount || openData?.episodesCount || 0))))
          : 0;

      res.json({
        coverUrl,
        coverKind,
        pageCount,
        totalChapters,
        runtimeMinutes,
        seasonsCount,
        episodesCount,
        releaseYear: String(aiParsed?.releaseYear || openData?.releaseYear || '').slice(0, 16),
        isPartOfSeries: Boolean(aiParsed?.isPartOfSeries && aiParsed?.fandomName),
        fandomName: typeof aiParsed?.fandomName === 'string' ? aiParsed.fandomName.trim().slice(0, 160) : '',
        seriesOrderLabel:
          typeof aiParsed?.seriesOrderLabel === 'string' ? aiParsed.seriesOrderLabel.trim().slice(0, 60) : '',
        aiError: aiError || undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to enrich media item.';
      res.status(500).json({ error: msg });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/media/fandom
  // Surfs the live web via Google Search grounding for past releases, new/upcoming
  // releases, and extra content across books, movies, series/anime, and comics.
  // -------------------------------------------------------------------------
  app.post('/api/media/fandom', verifyFirebaseUser, async (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      fandomName?: unknown;
      kind?: unknown;
      mediaTitles?: unknown;
    };
    const fandomName = typeof body?.fandomName === 'string' ? body.fandomName.trim().slice(0, 160) : '';
    const kind =
      body?.kind === 'trilogy' || body?.kind === 'series' || body?.kind === 'fandom' ? body.kind : 'fandom';
    const mediaTitles = Array.isArray(body?.mediaTitles)
      ? body.mediaTitles
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 120))
          .slice(0, 10)
      : [];

    if (!fandomName) {
      res.status(400).json({ error: 'Fandom or series name is required.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const contextTitles = mediaTitles.length ? ` Known entries the user has logged: ${mediaTitles.join(', ')}.` : '';
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Search the internet for comprehensive, up-to-date information on the ${kind} / media franchise "${fandomName}".${contextTitles}
Cover ALL relevant mediums in this universe (books, movies, TV series/anime, comics/manga, novellas, spin-offs).
Return ONLY a valid JSON object with these exact keys:
{
  "summary": "2-3 concise sentences describing this universe/trilogy/fandom and the mediums it spans.",
  "pastReleases": [
    { "title": "string", "medium": "Book | Movie | Series/Anime | Comic/Manga | Novella", "releaseDate": "year or date", "note": "short 1-line description or installment order" }
  ],
  "upcomingReleases": [
    { "title": "string", "medium": "Book | Movie | Series/Anime | Comic/Manga | Adaptation", "releaseDate": "expected date/year or Announced", "note": "short status update from the web" }
  ],
  "extraContent": [
    { "title": "string", "medium": "Companion Book | OVA | Special | Spin-off Comic | Lore Guide", "releaseDate": "year or Ongoing", "note": "short description of what this extra content adds" }
  ]
}`,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction:
            'You are a cross-media fandom archivist. Use live Google Search results to list accurate past releases, new/upcoming announcements, and bonus/extra content. Output strictly valid JSON.',
        },
      });

      const parsed = extractJsonObject<{
        summary?: string;
        pastReleases?: Array<{ title?: string; medium?: string; releaseDate?: string; note?: string }>;
        upcomingReleases?: Array<{ title?: string; medium?: string; releaseDate?: string; note?: string }>;
        extraContent?: Array<{ title?: string; medium?: string; releaseDate?: string; note?: string }>;
      }>(response.text || '');

      if (!parsed) {
        res.status(502).json({ error: 'Received an unexpected response format from AI search.' });
        return;
      }

      const sanitizeList = (
        arr: Array<{ title?: string; medium?: string; releaseDate?: string; note?: string }> | undefined,
        maxLen: number
      ) =>
        (Array.isArray(arr) ? arr : [])
          .filter((x) => x && typeof x.title === 'string' && x.title.trim())
          .slice(0, maxLen)
          .map((x) => ({
            title: String(x.title || '').trim().slice(0, 160),
            medium: String(x.medium || 'Media').trim().slice(0, 40),
            releaseDate: String(x.releaseDate || '').trim().slice(0, 40),
            note: String(x.note || '').trim().slice(0, 280),
          }));

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of rawChunks as Array<{ web?: { uri?: string; title?: string } }>) {
        const uri = chunk.web?.uri?.trim() || '';
        if (!uri || !isSafeHttpUrl(uri) || seenUris.has(uri)) continue;
        seenUris.add(uri);
        sources.push({
          title: (chunk.web?.title || uri).trim().slice(0, 120),
          uri: uri.slice(0, 500),
        });
        if (sources.length >= 12) break;
      }

      res.json({
        summary: String(parsed.summary || '').trim().slice(0, 3000),
        pastReleases: sanitizeList(parsed.pastReleases, 40),
        upcomingReleases: sanitizeList(parsed.upcomingReleases, 30),
        extraContent: sanitizeList(parsed.extraContent, 30),
        sources,
        lastResearchedAt: new Date().toISOString().slice(0, 40),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to research fandom updates.';
      res.status(500).json({ error: msg });
    }
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Static Production Build
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Mizan Workspace listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
