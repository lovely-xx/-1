import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  ExternalLink,
  Film,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  CoverKind,
  FandomHub,
  FandomKind,
  FandomReleaseItem,
  MediaItem,
  MediaProgressUnit,
  MediaStatus,
  MediaType,
} from '../types';
import { enrichMediaWithAi, researchFandomWithAi } from '../services/mediaAi';
import {
  createMediaItem,
  deleteFandomHub,
  deleteMediaItem,
  enrichMediaItemFields,
  updateMediaItem,
  updateMediaProgress,
  upsertFandomHub,
} from '../services/workspaceDb';

interface MediaViewProps {
  uid: string;
  mediaItems: MediaItem[];
  fandoms: FandomHub[];
}

const MEDIA_STATUS_LABELS: Record<MediaStatus, string> = {
  queue: 'Up Next',
  in_progress: 'Reading / Watching',
  completed: 'Completed',
};

const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  book: 'Book',
  movie: 'Movie',
  series: 'Series / Anime',
};

function formatRuntime(mins?: number): string {
  if (!mins || mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function formatMediaMetrics(item: Pick<MediaItem, 'type' | 'pageCount' | 'runtimeMinutes' | 'seasonsCount' | 'episodesCount' | 'releaseYear'>): string {
  const parts: string[] = [];
  if (item.type === 'book' && item.pageCount && item.pageCount > 0) {
    parts.push(`${item.pageCount} pages`);
  }
  if (item.type === 'movie' && item.runtimeMinutes && item.runtimeMinutes > 0) {
    parts.push(formatRuntime(item.runtimeMinutes));
  }
  if (item.type === 'series') {
    if (item.seasonsCount && item.seasonsCount > 0) {
      parts.push(`${item.seasonsCount} ${item.seasonsCount === 1 ? 'season' : 'seasons'}`);
    }
    if (item.episodesCount && item.episodesCount > 0) {
      parts.push(`${item.episodesCount} ${item.episodesCount === 1 ? 'ep' : 'eps'}`);
    }
  }
  if (item.releaseYear) {
    parts.push(item.releaseYear);
  }
  return parts.join(' · ');
}

function mapMediumToMediaType(medium: string): MediaType {
  const lower = medium.toLowerCase();
  if (lower.includes('movie') || lower.includes('film')) return 'movie';
  if (lower.includes('series') || lower.includes('anime') || lower.includes('tv') || lower.includes('ova') || lower.includes('show')) {
    return 'series';
  }
  return 'book';
}

function handleBulletKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  setValue: (next: string) => void
) {
  if (e.key === 'Enter') {
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const insertion = '\n• ';
    const next = value.slice(0, start) + insertion + value.slice(end);
    setValue(next);
    window.requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + insertion.length;
    });
  }
}

function renderMediaIcon(type: MediaType, className = 'w-3.5 h-3.5') {
  if (type === 'book') return <BookOpen className={className} style={{ color: 'var(--accent)' }} />;
  if (type === 'movie') return <Film className={className} style={{ color: 'var(--accent)' }} />;
  return <Tv className={className} style={{ color: 'var(--accent)' }} />;
}

interface ComputedMediaProgress {
  percentage: number;
  current: number;
  total: number;
  shortLabel: string;
  unit: MediaProgressUnit;
  canQuickIncrement: boolean;
}

function computeMediaProgress(
  item: Pick<
    MediaItem,
    | 'type'
    | 'status'
    | 'currentChapter'
    | 'totalChapters'
    | 'currentEpisode'
    | 'episodesCount'
    | 'currentSeason'
    | 'seasonsCount'
    | 'watchedMinutes'
    | 'runtimeMinutes'
    | 'progressUnit'
  >
): ComputedMediaProgress {
  if (item.type === 'book') {
    const total = Math.max(0, item.totalChapters || 0);
    const curr = Math.max(0, item.currentChapter || 0);
    if (total > 0) {
      const effectiveCurr = item.status === 'completed' && curr === 0 ? total : Math.min(curr, total);
      const percentage = Math.min(100, Math.max(0, Math.round((effectiveCurr / total) * 100)));
      return {
        percentage,
        current: effectiveCurr,
        total,
        shortLabel: `Ch ${effectiveCurr}/${total}`,
        unit: 'chapters',
        canQuickIncrement: effectiveCurr < total,
      };
    }
    const percentage = item.status === 'completed' ? 100 : 0;
    return {
      percentage,
      current: curr,
      total: 0,
      shortLabel: curr > 0 ? `Ch ${curr}` : item.status === 'completed' ? 'Done' : '0 ch',
      unit: 'chapters',
      canQuickIncrement: false,
    };
  }

  if (item.type === 'series') {
    const epTotal = Math.max(0, item.episodesCount || 0);
    const epCurr = Math.max(0, item.currentEpisode || 0);
    const sTotal = Math.max(0, item.seasonsCount || 0);
    const sCurr = Math.max(0, item.currentSeason || 0);

    let unit: MediaProgressUnit = 'episodes';
    if (item.progressUnit === 'seasons') {
      unit = sTotal > 0 || sCurr > 0 || epTotal === 0 ? 'seasons' : 'episodes';
    } else if (item.progressUnit === 'episodes') {
      unit = 'episodes';
    } else if (epTotal === 0 && epCurr === 0 && (sTotal > 0 || sCurr > 0)) {
      unit = 'seasons';
    }

    if (unit === 'seasons') {
      if (sTotal > 0) {
        const effectiveCurr = item.status === 'completed' && sCurr === 0 ? sTotal : Math.min(sCurr, sTotal);
        const percentage = Math.min(100, Math.max(0, Math.round((effectiveCurr / sTotal) * 100)));
        return {
          percentage,
          current: effectiveCurr,
          total: sTotal,
          shortLabel: `S ${effectiveCurr}/${sTotal}`,
          unit: 'seasons',
          canQuickIncrement: effectiveCurr < sTotal,
        };
      }
      return {
        percentage: item.status === 'completed' ? 100 : 0,
        current: sCurr,
        total: 0,
        shortLabel: sCurr > 0 ? `S ${sCurr}` : item.status === 'completed' ? 'Done' : '0 S',
        unit: 'seasons',
        canQuickIncrement: false,
      };
    }

    if (epTotal > 0) {
      const effectiveCurr = item.status === 'completed' && epCurr === 0 ? epTotal : Math.min(epCurr, epTotal);
      const percentage = Math.min(100, Math.max(0, Math.round((effectiveCurr / epTotal) * 100)));
      return {
        percentage,
        current: effectiveCurr,
        total: epTotal,
        shortLabel: `Ep ${effectiveCurr}/${epTotal}`,
        unit: 'episodes',
        canQuickIncrement: effectiveCurr < epTotal,
      };
    }
    return {
      percentage: item.status === 'completed' ? 100 : 0,
      current: epCurr,
      total: 0,
      shortLabel: epCurr > 0 ? `Ep ${epCurr}` : item.status === 'completed' ? 'Done' : '0 ep',
      unit: 'episodes',
      canQuickIncrement: false,
    };
  }

  // Movie
  const totalMins = Math.max(0, item.runtimeMinutes || 0);
  const currMins = Math.max(0, item.watchedMinutes || 0);
  if (totalMins > 0) {
    const effectiveCurr = item.status === 'completed' && currMins === 0 ? totalMins : Math.min(currMins, totalMins);
    const percentage = Math.min(100, Math.max(0, Math.round((effectiveCurr / totalMins) * 100)));
    return {
      percentage,
      current: effectiveCurr,
      total: totalMins,
      shortLabel: `${effectiveCurr}/${totalMins}m`,
      unit: 'minutes',
      canQuickIncrement: false,
    };
  }
  return {
    percentage: item.status === 'completed' ? 100 : 0,
    current: currMins,
    total: 0,
    shortLabel: currMins > 0 ? `${currMins}m` : item.status === 'completed' ? 'Done' : '0%',
    unit: 'minutes',
    canQuickIncrement: false,
  };
}

interface MediaProgressRingProps {
  progress: ComputedMediaProgress;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  labelColor?: string;
}

const MediaProgressRing: React.FC<MediaProgressRingProps> = ({
  progress,
  size = 40,
  strokeWidth = 3.5,
  trackColor = 'rgba(255,255,255,0.18)',
  labelColor = '#ffffff',
}) => {
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress.percentage / 100);
  const ringStroke = progress.percentage >= 100 ? 'var(--accent-bright)' : 'var(--accent)';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      title={`${progress.percentage}% (${progress.shortLabel})`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={ringStroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <span
        className="absolute font-mono-tabular font-semibold leading-none"
        style={{
          fontSize: size >= 44 ? '10px' : size >= 36 ? '9px' : '8px',
          color: labelColor,
        }}
      >
        {progress.percentage}%
      </span>
    </div>
  );
};

export const MediaView: React.FC<MediaViewProps> = ({ uid, mediaItems, fandoms }) => {
  const [sectionTab, setSectionTab] = useState<'library' | 'fandoms'>('library');

  // Library filters
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | MediaType>('all');
  const [mediaStatusFilter, setMediaStatusFilter] = useState<'all' | MediaStatus>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Background auto-enrichment for existing entries missing cover/metrics
  const autoAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const candidates = mediaItems.filter(
      (item) =>
        !autoAttemptedRef.current.has(item.id) &&
        !item.coverUrl &&
        !item.pageCount &&
        !item.runtimeMinutes &&
        !item.seasonsCount &&
        !item.episodesCount
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    const runQueue = async () => {
      for (const item of candidates.slice(0, 4)) {
        if (cancelled) break;
        autoAttemptedRef.current.add(item.id);
        try {
          const info = await enrichMediaWithAi(item.title, item.type);
          if (cancelled) break;
          await enrichMediaItemFields(uid, item.id, {
            pageCount: info.pageCount || 0,
            totalChapters: info.totalChapters || 0,
            runtimeMinutes: info.runtimeMinutes || 0,
            seasonsCount: info.seasonsCount || 0,
            episodesCount: info.episodesCount || 0,
            releaseYear: info.releaseYear || '',
            coverUrl: info.coverUrl || '',
            coverKind: info.coverKind || '',
            isPartOfSeries: Boolean(item.isPartOfSeries || info.isPartOfSeries),
            fandomName: item.fandomName || info.fandomName || '',
            seriesOrderLabel: item.seriesOrderLabel || info.seriesOrderLabel || '',
          });
        } catch {
          // Silently skip background auto-enrich if unavailable; user can retry in modal
        }
      }
    };
    void runQueue();
    return () => {
      cancelled = true;
    };
  }, [mediaItems, uid]);

  // Create modal state
  const [creatingMedia, setCreatingMedia] = useState(false);
  const [mType, setMType] = useState<MediaType>('book');
  const [mTitle, setMTitle] = useState('');
  const [mStatus, setMStatus] = useState<MediaStatus>('in_progress');
  const [mRating, setMRating] = useState(0);
  const [mTags, setMTags] = useState('');
  const [mReview, setMReview] = useState('');
  const [mLearned, setMLearned] = useState('• ');
  const [mPageCount, setMPageCount] = useState('');
  const [mCurrentChapter, setMCurrentChapter] = useState('');
  const [mTotalChapters, setMTotalChapters] = useState('');
  const [mRuntimeMinutes, setMRuntimeMinutes] = useState('');
  const [mWatchedMinutes, setMWatchedMinutes] = useState('');
  const [mSeasonsCount, setMSeasonsCount] = useState('');
  const [mCurrentSeason, setMCurrentSeason] = useState('');
  const [mEpisodesCount, setMEpisodesCount] = useState('');
  const [mCurrentEpisode, setMCurrentEpisode] = useState('');
  const [mProgressUnit, setMProgressUnit] = useState<MediaProgressUnit>('episodes');
  const [mReleaseYear, setMReleaseYear] = useState('');
  const [mCoverUrl, setMCoverUrl] = useState('');
  const [mCoverKind, setMCoverKind] = useState<CoverKind>('');
  const [mIsSeries, setMIsSeries] = useState(false);
  const [mFandomName, setMFandomName] = useState('');
  const [mSeriesOrder, setMSeriesOrder] = useState('');
  const [mSurfFandom, setMSurfFandom] = useState(true);
  const [createEnriching, setCreateEnriching] = useState(false);
  const [createAiMsg, setCreateAiMsg] = useState('');
  const [savingCreate, setSavingCreate] = useState(false);

  // Edit modal state
  const [editingMedia, setEditingMedia] = useState<MediaItem | null>(null);
  const [editEnriching, setEditEnriching] = useState(false);
  const [editAiMsg, setEditAiMsg] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Fandom research state
  const [newFandomName, setNewFandomName] = useState('');
  const [newFandomKind, setNewFandomKind] = useState<FandomKind>('fandom');
  const [researchingFandomId, setResearchingFandomId] = useState<string | null>(null);
  const [fandomError, setFandomError] = useState('');
  const [queuedNotice, setQueuedNotice] = useState('');

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return mediaItems.filter((item) => {
      if (mediaTypeFilter !== 'all' && item.type !== mediaTypeFilter) return false;
      if (mediaStatusFilter !== 'all' && item.status !== mediaStatusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        (item.fandomName || '').toLowerCase().includes(q) ||
        item.lessonsLearned.toLowerCase().includes(q)
      );
    });
  }, [mediaItems, mediaTypeFilter, mediaStatusFilter, mediaSearch]);

  const knownFandomNames = useMemo(() => {
    const s = new Set<string>();
    fandoms.forEach((f) => s.add(f.name));
    mediaItems.forEach((m) => {
      if (m.fandomName?.trim()) s.add(m.fandomName.trim());
    });
    return Array.from(s).sort();
  }, [fandoms, mediaItems]);

  const openCreateMedia = () => {
    setMType('book');
    setMTitle('');
    setMStatus('in_progress');
    setMRating(0);
    setMTags('');
    setMReview('');
    setMLearned('• ');
    setMPageCount('');
    setMCurrentChapter('');
    setMTotalChapters('');
    setMRuntimeMinutes('');
    setMWatchedMinutes('');
    setMSeasonsCount('');
    setMCurrentSeason('');
    setMEpisodesCount('');
    setMCurrentEpisode('');
    setMProgressUnit('episodes');
    setMReleaseYear('');
    setMCoverUrl('');
    setMCoverKind('');
    setMIsSeries(false);
    setMFandomName('');
    setMSeriesOrder('');
    setMSurfFandom(true);
    setCreateAiMsg('');
    setCreatingMedia(true);
  };

  const lastAutoCreateRef = useRef('');

  useEffect(() => {
    if (!creatingMedia) {
      lastAutoCreateRef.current = '';
      return;
    }
    const t = mTitle.trim();
    if (t.length < 3) return;
    const key = `${mType}::${t.toLowerCase()}`;
    if (lastAutoCreateRef.current === key) return;
    const timer = window.setTimeout(() => {
      lastAutoCreateRef.current = key;
      void runCreateAutoFill(t, mType);
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatingMedia, mTitle, mType]);

  const runCreateAutoFill = async (titleOverride?: string, typeOverride?: MediaType) => {
    const t = (titleOverride ?? mTitle).trim();
    const tp = typeOverride ?? mType;
    if (t.length < 2) return;
    lastAutoCreateRef.current = `${tp}::${t.toLowerCase()}`;
    setCreateEnriching(true);
    setCreateAiMsg('');
    try {
      const info = await enrichMediaWithAi(t, tp);
      if (info.coverUrl) {
        setMCoverUrl(info.coverUrl);
        setMCoverKind(info.coverKind);
      }
      if (tp === 'book') {
        if (info.pageCount > 0) setMPageCount(String(info.pageCount));
        if (info.totalChapters > 0) setMTotalChapters(String(info.totalChapters));
      }
      if (tp === 'movie' && info.runtimeMinutes > 0) setMRuntimeMinutes(String(info.runtimeMinutes));
      if (tp === 'series') {
        if (info.seasonsCount > 0) setMSeasonsCount(String(info.seasonsCount));
        if (info.episodesCount > 0) setMEpisodesCount(String(info.episodesCount));
      }
      if (info.releaseYear) setMReleaseYear(info.releaseYear);
      if (info.isPartOfSeries && info.fandomName) {
        setMIsSeries(true);
        setMFandomName((prev) => prev || info.fandomName);
        if (info.seriesOrderLabel) setMSeriesOrder((prev) => prev || info.seriesOrderLabel);
      }
      if (info.aiError) {
        setCreateAiMsg(`Cover fetched; AI note: ${info.aiError}`);
      } else if (!info.coverUrl) {
        setCreateAiMsg('Details filled; no poster found yet—you can paste an image URL below.');
      }
    } catch (err) {
      setCreateAiMsg(err instanceof Error ? err.message : 'Auto-fill unavailable.');
    } finally {
      setCreateEnriching(false);
    }
  };

  const triggerFandomSyncInBackground = async (fandomName: string, kind: FandomKind, extraTitle?: string) => {
    const trimmed = fandomName.trim();
    if (!trimmed) return;
    const existing = fandoms.find((f) => f.name.toLowerCase() === trimmed.toLowerCase());
    const linkedTitles = mediaItems
      .filter((m) => (m.fandomName || '').toLowerCase() === trimmed.toLowerCase())
      .map((m) => m.title);
    if (extraTitle && !linkedTitles.includes(extraTitle)) {
      linkedTitles.push(extraTitle);
    }
    const research = await researchFandomWithAi(trimmed, existing?.kind || kind, linkedTitles);
    await upsertFandomHub(
      uid,
      {
        name: trimmed,
        kind: existing?.kind || kind,
        summary: research.summary,
        pastReleases: research.pastReleases,
        upcomingReleases: research.upcomingReleases,
        extraContent: research.extraContent,
        sources: research.sources,
        lastResearchedAt: research.lastResearchedAt,
      },
      existing
    );
  };

  const handleCreateMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || savingCreate) return;
    setSavingCreate(true);
    try {
      let coverUrl = mCoverUrl.trim();
      let coverKind = mCoverKind;
      let pageCount = Number(mPageCount) || 0;
      const currentChapter = Number(mCurrentChapter) || 0;
      let totalChapters = Number(mTotalChapters) || 0;
      let runtimeMinutes = Number(mRuntimeMinutes) || 0;
      const watchedMinutes = Number(mWatchedMinutes) || 0;
      let seasonsCount = Number(mSeasonsCount) || 0;
      const currentSeason = Number(mCurrentSeason) || 0;
      let episodesCount = Number(mEpisodesCount) || 0;
      const currentEpisode = Number(mCurrentEpisode) || 0;
      const progressUnit: MediaProgressUnit =
        mType === 'book' ? 'chapters' : mType === 'movie' ? 'minutes' : mProgressUnit;
      let releaseYear = mReleaseYear.trim();
      let isPartOfSeries = mIsSeries;
      let fandomName = mFandomName.trim();
      let seriesOrderLabel = mSeriesOrder.trim();

      // Auto-enrich before saving if user hasn't fetched cover/metrics yet
      const needsEnrich =
        !coverUrl &&
        ((mType === 'book' && pageCount === 0 && totalChapters === 0) ||
          (mType === 'movie' && runtimeMinutes === 0) ||
          (mType === 'series' && seasonsCount === 0 && episodesCount === 0));
      if (needsEnrich) {
        try {
          const info = await enrichMediaWithAi(mTitle.trim(), mType);
          coverUrl = coverUrl || info.coverUrl;
          coverKind = coverKind || info.coverKind;
          if (mType === 'book') {
            if (pageCount === 0) pageCount = info.pageCount;
            if (totalChapters === 0) totalChapters = info.totalChapters;
          }
          if (mType === 'movie' && runtimeMinutes === 0) runtimeMinutes = info.runtimeMinutes;
          if (mType === 'series') {
            if (seasonsCount === 0) seasonsCount = info.seasonsCount;
            if (episodesCount === 0) episodesCount = info.episodesCount;
          }
          if (!releaseYear) releaseYear = info.releaseYear;
          if (!isPartOfSeries && info.isPartOfSeries && info.fandomName) {
            isPartOfSeries = true;
            fandomName = fandomName || info.fandomName;
            seriesOrderLabel = seriesOrderLabel || info.seriesOrderLabel;
          }
        } catch {
          // Proceed saving entry even if enrichment fails
        }
      }

      const cleanedLearned = mLearned.trim() === '•' ? '' : mLearned;
      await createMediaItem(uid, {
        type: mType,
        title: mTitle,
        status: mStatus,
        rating: mRating,
        tags: mTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        review: mReview,
        lessonsLearned: cleanedLearned,
        pageCount,
        currentChapter,
        totalChapters,
        runtimeMinutes,
        watchedMinutes,
        seasonsCount,
        currentSeason,
        episodesCount,
        currentEpisode,
        progressUnit,
        releaseYear,
        coverUrl,
        coverKind,
        isPartOfSeries,
        fandomName,
        seriesOrderLabel,
      });

      setCreatingMedia(false);

      if (isPartOfSeries && fandomName && mSurfFandom) {
        const exists = fandoms.some((f) => f.name.toLowerCase() === fandomName.toLowerCase());
        if (!exists) {
          void triggerFandomSyncInBackground(fandomName, 'series', mTitle.trim()).catch(() => {});
        }
      }
    } finally {
      setSavingCreate(false);
    }
  };

  const runEditAutoFill = async () => {
    if (!editingMedia || !editingMedia.title.trim()) return;
    setEditEnriching(true);
    setEditAiMsg('');
    try {
      const info = await enrichMediaWithAi(editingMedia.title, editingMedia.type);
      setEditingMedia((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          coverUrl: info.coverUrl || prev.coverUrl || '',
          coverKind: info.coverUrl ? info.coverKind : prev.coverKind || '',
          pageCount: prev.type === 'book' && info.pageCount > 0 ? info.pageCount : prev.pageCount || 0,
          totalChapters:
            prev.type === 'book' && info.totalChapters > 0 ? info.totalChapters : prev.totalChapters || 0,
          runtimeMinutes:
            prev.type === 'movie' && info.runtimeMinutes > 0
              ? info.runtimeMinutes
              : prev.runtimeMinutes || 0,
          seasonsCount:
            prev.type === 'series' && info.seasonsCount > 0 ? info.seasonsCount : prev.seasonsCount || 0,
          episodesCount:
            prev.type === 'series' && info.episodesCount > 0 ? info.episodesCount : prev.episodesCount || 0,
          releaseYear: info.releaseYear || prev.releaseYear || '',
          isPartOfSeries: prev.isPartOfSeries || info.isPartOfSeries,
          fandomName: prev.fandomName || info.fandomName || '',
          seriesOrderLabel: prev.seriesOrderLabel || info.seriesOrderLabel || '',
        };
      });
      if (info.aiError) {
        setEditAiMsg(`Cover updated; AI note: ${info.aiError}`);
      } else if (!info.coverUrl) {
        setEditAiMsg('Metadata updated; no cover found—you can paste an image URL below.');
      }
    } catch (err) {
      setEditAiMsg(err instanceof Error ? err.message : 'Auto-fill unavailable.');
    } finally {
      setEditEnriching(false);
    }
  };

  const handleResearchFandom = async (name: string, kind: FandomKind, existingHub?: FandomHub) => {
    const clean = name.trim();
    if (!clean) return;
    const key = existingHub?.id || clean.toLowerCase();
    setResearchingFandomId(key);
    setFandomError('');
    try {
      await triggerFandomSyncInBackground(clean, kind);
      if (!existingHub) {
        setNewFandomName('');
      }
    } catch (err) {
      setFandomError(err instanceof Error ? err.message : 'Could not surf web for fandom updates.');
    } finally {
      setResearchingFandomId(null);
    }
  };

  const handleQuickAddFromFandom = async (rel: FandomReleaseItem, fandomName: string) => {
    const type = mapMediumToMediaType(rel.medium);
    const id = await createMediaItem(uid, {
      type,
      title: rel.title,
      status: 'queue',
      rating: 0,
      tags: [rel.medium],
      review: '',
      lessonsLearned: '',
      releaseYear: rel.releaseDate.slice(0, 16),
      isPartOfSeries: true,
      fandomName,
      seriesOrderLabel: rel.medium,
    });
    setQueuedNotice(`Added "${rel.title}" to Up Next`);
    window.setTimeout(() => setQueuedNotice(''), 3000);
    // Enrich cover & length right away
    try {
      const info = await enrichMediaWithAi(rel.title, type);
      await enrichMediaItemFields(uid, id, {
        pageCount: info.pageCount || 0,
        totalChapters: info.totalChapters || 0,
        runtimeMinutes: info.runtimeMinutes || 0,
        seasonsCount: info.seasonsCount || 0,
        episodesCount: info.episodesCount || 0,
        releaseYear: info.releaseYear || rel.releaseDate.slice(0, 16),
        coverUrl: info.coverUrl || '',
        coverKind: info.coverKind || '',
        isPartOfSeries: true,
        fandomName,
        seriesOrderLabel: info.seriesOrderLabel || rel.medium,
      });
    } catch {
      // Optional enrichment
    }
  };

  const handleQuickIncrementProgress = async (e: React.MouseEvent, item: MediaItem) => {
    e.stopPropagation();
    const prog = computeMediaProgress(item);
    if (!prog.canQuickIncrement) return;
    if (item.type === 'book') {
      const next = Math.min(prog.total, prog.current + 1);
      await updateMediaProgress(uid, item.id, {
        currentChapter: next,
        progressUnit: 'chapters',
      });
    } else if (item.type === 'series') {
      if (prog.unit === 'seasons') {
        const next = Math.min(prog.total, prog.current + 1);
        await updateMediaProgress(uid, item.id, {
          currentSeason: next,
          progressUnit: 'seasons',
        });
      } else {
        const next = Math.min(prog.total, prog.current + 1);
        await updateMediaProgress(uid, item.id, {
          currentEpisode: next,
          progressUnit: 'episodes',
        });
      }
    }
  };

  // Unresearched fandom names referenced on media items
  const unresearchedFandoms = useMemo(() => {
    const saved = new Set(fandoms.map((f) => f.name.toLowerCase()));
    const map = new Map<string, string[]>();
    mediaItems.forEach((m) => {
      const fn = m.fandomName?.trim();
      if (fn && !saved.has(fn.toLowerCase())) {
        const list = map.get(fn) || [];
        list.push(m.title);
        map.set(fn, list);
      }
    });
    return Array.from(map.entries());
  }, [fandoms, mediaItems]);

  return (
    <div className="max-w-6xl mx-auto p-5 md:p-8 space-y-6">
      {/* Top Bar: Library vs Fandoms & Series */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg border"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => setSectionTab('library')}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors"
            style={
              sectionTab === 'library'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            Library ({mediaItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('fandoms')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors"
            style={
              sectionTab === 'fandoms'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            <Layers className="w-3.5 h-3.5" />
            Fandoms &amp; Trilogies ({fandoms.length})
          </button>
        </div>

        {sectionTab === 'library' && (
          <button
            type="button"
            onClick={openCreateMedia}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            <Plus className="w-4 h-4" />
            Log Book, Movie or Series
          </button>
        )}
      </div>

      {/* LIBRARY TAB */}
      {sectionTab === 'library' && (
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'book', label: 'Books' },
                    { key: 'movie', label: 'Movies' },
                    { key: 'series', label: 'Series / Anime' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setMediaTypeFilter(t.key)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer"
                    style={
                      mediaTypeFilter === t.key
                        ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                        : { color: 'var(--ink-muted)' }
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                {(['all', 'in_progress', 'completed', 'queue'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setMediaStatusFilter(st)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer"
                    style={
                      mediaStatusFilter === st
                        ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                        : { color: 'var(--ink-muted)' }
                    }
                  >
                    {st === 'all' ? 'All Statuses' : MEDIA_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5" style={{ color: 'var(--ink-muted)' }} />
              <input
                type="text"
                value={mediaSearch}
                onChange={(e) => setMediaSearch(e.target.value)}
                placeholder="Search title, tag or fandom..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border outline-none w-56"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              />
            </div>
          </div>

          {filteredMedia.length === 0 ? (
            <div
              className="rounded-2xl p-10 text-center space-y-2"
              style={{ backgroundColor: 'var(--bg-surface)' }}
            >
              <BookOpen className="w-6 h-6 mx-auto" style={{ color: 'var(--accent)' }} />
              <p className="text-sm font-medium">No books, movies, or series logged yet</p>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Log what you&apos;re reading or watching—real covers/posters, page counts, runtimes, seasons, and trilogy links fill in automatically.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMedia.map((item) => {
                const showCover = Boolean(item.coverUrl && !brokenImages[item.id]);
                const metricsText = formatMediaMetrics(item);
                const progress = computeMediaProgress(item);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setEditAiMsg('');
                      setEditingMedia(item);
                    }}
                    className="group relative rounded-2xl overflow-hidden min-h-[290px] p-5 flex flex-col justify-between cursor-pointer transition-transform duration-200 hover:-translate-y-0.5"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    {/* Full-bleed borderless fetched cover / poster / logo background */}
                    {showCover && (
                      <img
                        src={item.coverUrl}
                        alt={`${item.title} ${item.coverKind || 'cover'}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    )}

                    {/* Rich dark atmospheric scrim for guaranteed white text contrast */}
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: showCover
                          ? 'linear-gradient(180deg, rgba(9,9,13,0.48) 0%, rgba(9,9,13,0.72) 45%, rgba(9,9,13,0.95) 100%)'
                          : 'linear-gradient(180deg, rgba(25,24,36,0.95) 0%, rgba(9,9,13,1) 100%)',
                      }}
                    />

                    {/* Top Row: Type + Status + Progress Ring & Rating */}
                    <div className="relative z-10 flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-white/90">
                          {renderMediaIcon(item.type)}
                          <span>{MEDIA_STATUS_LABELS[item.status]}</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.rating > 0 && (
                          <div
                            className="inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-xs"
                            style={{ color: 'var(--accent)' }}
                          >
                            <Star className="w-3.5 h-3.5 fill-current" />
                            {item.rating}/5
                          </div>
                        )}

                        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/65 backdrop-blur-xs">
                          <MediaProgressRing progress={progress} size={38} strokeWidth={3.2} />
                          <div className="flex flex-col items-start leading-tight">
                            <span className="text-[10px] font-mono-tabular font-medium text-white/90">
                              {progress.shortLabel}
                            </span>
                            {progress.canQuickIncrement && (
                              <button
                                type="button"
                                onClick={(e) => void handleQuickIncrementProgress(e, item)}
                                className="text-[10px] font-mono-tabular font-semibold hover:underline cursor-pointer"
                                style={{ color: 'var(--accent)' }}
                                title={`Increment ${progress.unit === 'chapters' ? 'chapter' : progress.unit === 'seasons' ? 'season' : 'episode'}`}
                              >
                                +1
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Content Block */}
                    <div className="relative z-10 space-y-2.5 pt-10">
                      <div className="space-y-1">
                        {item.fandomName && (
                          <div
                            className="inline-flex items-center gap-1 text-[11px] font-medium"
                            style={{ color: 'var(--accent)' }}
                          >
                            <Layers className="w-3 h-3" />
                            <span className="truncate">
                              {item.fandomName}
                              {item.seriesOrderLabel ? ` · ${item.seriesOrderLabel}` : ''}
                            </span>
                          </div>
                        )}
                        <h3 className="text-lg font-semibold leading-snug text-white drop-shadow-xs">
                          {item.title}
                        </h3>
                        {metricsText && (
                          <div className="text-xs font-mono-tabular text-white/80">
                            {metricsText}
                          </div>
                        )}
                      </div>

                      {item.lessonsLearned && (
                        <div className="p-2.5 rounded-lg bg-black/55 backdrop-blur-xs text-xs leading-relaxed space-y-1">
                          <div className="font-semibold text-[11px]" style={{ color: 'var(--accent)' }}>
                            What I learned
                          </div>
                          <div className="font-serif-editorial text-white/95 line-clamp-3 whitespace-pre-line">
                            {item.lessonsLearned}
                          </div>
                        </div>
                      )}

                      {!item.lessonsLearned && item.review && (
                        <p className="text-xs line-clamp-2 leading-relaxed text-white/80">
                          {item.review}
                        </p>
                      )}

                      {item.tags.length > 0 && (
                        <div className="text-[11px] font-mono-tabular text-white/70 truncate">
                          {item.tags.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* FANDOMS, TRILOGIES & SERIES TAB */}
      {sectionTab === 'fandoms' && (
        <div className="space-y-6">
          {/* Add / Research a Fandom Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleResearchFandom(newFandomName, newFandomKind);
            }}
            className="rounded-xl border p-4 space-y-3"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                <Globe className="w-4 h-4" />
                Fandoms, Trilogies &amp; Cross-Media Universes
              </div>
              <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                AI surfs the web for past releases, new releases &amp; extra content
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newFandomName}
                onChange={(e) => setNewFandomName(e.target.value)}
                placeholder="Enter trilogy, series, or fandom (e.g. Dune, Attack on Titan, The Housemaid)..."
                className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <select
                value={newFandomKind}
                onChange={(e) => setNewFandomKind(e.target.value as FandomKind)}
                className="px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="fandom">Fandom Universe</option>
                <option value="trilogy">Trilogy</option>
                <option value="series">Greater Series</option>
              </select>
              <button
                type="submit"
                disabled={!newFandomName.trim() || researchingFandomId !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                {researchingFandomId === newFandomName.trim().toLowerCase() ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Surf Web &amp; Track
              </button>
            </div>

            {fandomError && (
              <p className="text-xs text-rose-300">{fandomError}</p>
            )}
            {queuedNotice && (
              <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                <Check className="w-3.5 h-3.5" />
                {queuedNotice}
              </p>
            )}
          </form>

          {/* Unresearched Fandoms Detected From Library Items */}
          {unresearchedFandoms.length > 0 && (
            <div
              className="rounded-xl border p-4 space-y-2.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Series &amp; fandoms tagged in your library ready for web lookup:
              </div>
              <div className="flex flex-wrap gap-2">
                {unresearchedFandoms.map(([fn, titles]) => (
                  <button
                    key={fn}
                    type="button"
                    disabled={researchingFandomId !== null}
                    onClick={() => void handleResearchFandom(fn, 'series')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--accent)',
                    }}
                  >
                    {researchingFandomId === fn.toLowerCase() ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    <span>{fn}</span>
                    <span style={{ color: 'var(--ink-muted)' }}>({titles.length})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Researched Fandom Hubs */}
          {fandoms.length === 0 ? (
            <div
              className="rounded-xl border p-10 text-center space-y-2"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <Layers className="w-6 h-6 mx-auto" style={{ color: 'var(--accent)' }} />
              <p className="text-sm font-medium">No trilogies or fandom hubs yet</p>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Add a trilogy, series, or multi-media universe above (or toggle it inside any book, movie, or anime) and AI will surf the web for releases and bonus content.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {fandoms.map((hub) => {
                const linkedItems = mediaItems.filter(
                  (m) => (m.fandomName || '').toLowerCase() === hub.name.toLowerCase()
                );
                const isBusy = researchingFandomId === hub.id;
                return (
                  <div
                    key={hub.id}
                    className="rounded-2xl border p-5 space-y-5"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex items-center gap-2 text-xs font-mono-tabular" style={{ color: 'var(--accent)' }}>
                          <span className="capitalize">{hub.kind}</span>
                          <span>·</span>
                          <span>{linkedItems.length} in your shelf</span>
                          {hub.lastResearchedAt && (
                            <>
                              <span>·</span>
                              <span style={{ color: 'var(--ink-muted)' }}>
                                Synced {hub.lastResearchedAt.slice(0, 10)}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-lg font-semibold">{hub.name}</h3>
                        {hub.summary && (
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                            {hub.summary}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResearchFandom(hub.name, hub.kind, hub)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                          style={{
                            borderColor: 'var(--border-hairline)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--accent)',
                          }}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          Refresh Web Info
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteFandomHub(uid, hub.id)}
                          aria-label="Delete fandom hub"
                          className="p-2 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* User's Logged Media Inside This Fandom */}
                    {linkedItems.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                          On Your Shelf
                        </div>
                        <div className="grid sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {linkedItems.map((m) => {
                            const hasImg = Boolean(m.coverUrl && !brokenImages[m.id]);
                            const shelfProgress = computeMediaProgress(m);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setEditingMedia(m)}
                                className="relative rounded-xl overflow-hidden min-h-[120px] p-3 text-left flex flex-col justify-between cursor-pointer"
                                style={{ backgroundColor: 'var(--bg-canvas)' }}
                              >
                                {hasImg && (
                                  <img
                                    src={m.coverUrl}
                                    alt={m.title}
                                    referrerPolicy="no-referrer"
                                    className="absolute inset-0 w-full h-full object-cover"
                                  />
                                )}
                                <div
                                  className="absolute inset-0"
                                  style={{
                                    background:
                                      'linear-gradient(180deg, rgba(9,9,13,0.35) 0%, rgba(9,9,13,0.92) 100%)',
                                  }}
                                />
                                <div className="relative z-10 flex justify-end">
                                  <div className="rounded-lg bg-black/55 p-0.5">
                                    <MediaProgressRing progress={shelfProgress} size={30} strokeWidth={2.8} />
                                  </div>
                                </div>
                                <div className="relative z-10 space-y-0.5">
                                  <div className="flex items-center gap-1 text-[10px] text-white/80">
                                    {renderMediaIcon(m.type, 'w-3 h-3')}
                                    <span>{m.seriesOrderLabel || MEDIA_TYPE_LABELS[m.type]}</span>
                                  </div>
                                  <div className="text-xs font-semibold text-white truncate">{m.title}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 3-Column Web Research Breakdown */}
                    <div className="grid md:grid-cols-3 gap-4">
                      {/* New & Upcoming Releases */}
                      <div
                        className="rounded-xl p-3.5 space-y-2.5 border"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                          <Sparkles className="w-3.5 h-3.5" />
                          New &amp; Upcoming Releases
                        </div>
                        {hub.upcomingReleases.length === 0 ? (
                          <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            No upcoming releases currently announced.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {hub.upcomingReleases.map((rel, idx) => (
                              <div
                                key={`${rel.title}-${idx}`}
                                className="p-2.5 rounded-lg space-y-1"
                                style={{ backgroundColor: 'var(--bg-surface)' }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-xs font-medium leading-snug">{rel.title}</div>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickAddFromFandom(rel, hub.name)}
                                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0 cursor-pointer"
                                    style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                                    title="Add to Up Next"
                                  >
                                    + Queue
                                  </button>
                                </div>
                                <div className="text-[10px] font-mono-tabular" style={{ color: 'var(--accent)' }}>
                                  {rel.medium}
                                  {rel.releaseDate ? ` · ${rel.releaseDate}` : ''}
                                </div>
                                {rel.note && (
                                  <p className="text-[11px] leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                                    {rel.note}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Past Releases */}
                      <div
                        className="rounded-xl p-3.5 space-y-2.5 border"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--ink-primary)' }}>
                          <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                          Past Releases
                        </div>
                        {hub.pastReleases.length === 0 ? (
                          <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            No past releases listed.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                            {hub.pastReleases.map((rel, idx) => (
                              <div
                                key={`${rel.title}-${idx}`}
                                className="p-2.5 rounded-lg space-y-1"
                                style={{ backgroundColor: 'var(--bg-surface)' }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-xs font-medium leading-snug">{rel.title}</div>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickAddFromFandom(rel, hub.name)}
                                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0 cursor-pointer"
                                    style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                                    title="Add to Up Next"
                                  >
                                    + Queue
                                  </button>
                                </div>
                                <div className="text-[10px] font-mono-tabular" style={{ color: 'var(--accent)' }}>
                                  {rel.medium}
                                  {rel.releaseDate ? ` · ${rel.releaseDate}` : ''}
                                </div>
                                {rel.note && (
                                  <p className="text-[11px] leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                                    {rel.note}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Extra Content */}
                      <div
                        className="rounded-xl p-3.5 space-y-2.5 border"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--ink-primary)' }}>
                          <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                          Extra Content &amp; Spin-offs
                        </div>
                        {hub.extraContent.length === 0 ? (
                          <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            No companion books, OVAs, or spin-offs found.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                            {hub.extraContent.map((rel, idx) => (
                              <div
                                key={`${rel.title}-${idx}`}
                                className="p-2.5 rounded-lg space-y-1"
                                style={{ backgroundColor: 'var(--bg-surface)' }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-xs font-medium leading-snug">{rel.title}</div>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickAddFromFandom(rel, hub.name)}
                                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0 cursor-pointer"
                                    style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                                    title="Add to Up Next"
                                  >
                                    + Queue
                                  </button>
                                </div>
                                <div className="text-[10px] font-mono-tabular" style={{ color: 'var(--accent)' }}>
                                  {rel.medium}
                                  {rel.releaseDate ? ` · ${rel.releaseDate}` : ''}
                                </div>
                                {rel.note && (
                                  <p className="text-[11px] leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                                    {rel.note}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Grounding Web Sources */}
                    {hub.sources.length > 0 && (
                      <div className="pt-2 border-t flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--border-hairline)' }}>
                        <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          Web sources:
                        </span>
                        {hub.sources.map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border hover:opacity-90"
                            style={{
                              borderColor: 'var(--border-hairline)',
                              color: 'var(--ink-secondary)',
                              backgroundColor: 'var(--bg-canvas)',
                            }}
                          >
                            <span className="truncate max-w-[180px]">{src.title}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE MEDIA MODAL */}
      {creatingMedia && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateMedia}
            className="max-w-lg w-full rounded-2xl border p-6 space-y-4 max-h-[92vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Log Book, Movie or Series / Anime</h3>
              <button type="button" onClick={() => setCreatingMedia(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value as MediaType)}
                className="px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="book">Book</option>
                <option value="movie">Movie</option>
                <option value="series">Series / Anime</option>
              </select>
              <select
                value={mStatus}
                onChange={(e) => setMStatus(e.target.value as MediaStatus)}
                className="px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="in_progress">Currently Reading / Watching</option>
                <option value="completed">Have Read / Have Watched</option>
                <option value="queue">Up Next</option>
              </select>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Title (e.g. Never Lie, Interstellar, Attack on Titan)..."
                className="flex-1 px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <button
                type="button"
                disabled={!mTitle.trim() || createEnriching}
                onClick={() => void runCreateAutoFill()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45 shrink-0"
                style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
              >
                {createEnriching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Auto-fill
              </button>
            </div>

            {createAiMsg && (
              <p className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {createAiMsg}
              </p>
            )}

            {/* Cover preview, length & progress inputs */}
            <div className="flex gap-3 items-start">
              {mCoverUrl && (
                <img
                  src={mCoverUrl}
                  alt="Cover preview"
                  referrerPolicy="no-referrer"
                  className="w-16 h-24 rounded-lg object-cover shrink-0"
                />
              )}
              <div className="flex-1 grid grid-cols-2 gap-2">
                {mType === 'book' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Chapters Read
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mCurrentChapter}
                        onChange={(e) => setMCurrentChapter(e.target.value)}
                        placeholder="e.g. 6"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Chapters
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mTotalChapters}
                        onChange={(e) => setMTotalChapters(e.target.value)}
                        placeholder="e.g. 42"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Pages
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mPageCount}
                        onChange={(e) => setMPageCount(e.target.value)}
                        placeholder="e.g. 336"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                  </>
                )}
                {mType === 'movie' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Minutes Watched
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mWatchedMinutes}
                        onChange={(e) => setMWatchedMinutes(e.target.value)}
                        placeholder="e.g. 65"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Runtime (mins)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mRuntimeMinutes}
                        onChange={(e) => setMRuntimeMinutes(e.target.value)}
                        placeholder="e.g. 138"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                  </>
                )}
                {mType === 'series' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Episodes Watched
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mCurrentEpisode}
                        onChange={(e) => setMCurrentEpisode(e.target.value)}
                        placeholder="e.g. 12"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Episodes
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mEpisodesCount}
                        onChange={(e) => setMEpisodesCount(e.target.value)}
                        placeholder="e.g. 87"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Seasons Finished
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mCurrentSeason}
                        onChange={(e) => setMCurrentSeason(e.target.value)}
                        placeholder="e.g. 1"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Seasons
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mSeasonsCount}
                        onChange={(e) => setMSeasonsCount(e.target.value)}
                        placeholder="e.g. 4"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Progress Ring Tracks
                      </label>
                      <select
                        value={mProgressUnit === 'seasons' ? 'seasons' : 'episodes'}
                        onChange={(e) => setMProgressUnit(e.target.value as MediaProgressUnit)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <option value="episodes">Episodes watched</option>
                        <option value="seasons">Seasons finished</option>
                      </select>
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Year
                  </label>
                  <input
                    type="text"
                    value={mReleaseYear}
                    onChange={(e) => setMReleaseYear(e.target.value)}
                    placeholder="e.g. 2022"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
                <div className="flex items-center gap-2.5 pt-3">
                  <MediaProgressRing
                    progress={computeMediaProgress({
                      type: mType,
                      status: mStatus,
                      currentChapter: Number(mCurrentChapter) || 0,
                      totalChapters: Number(mTotalChapters) || 0,
                      watchedMinutes: Number(mWatchedMinutes) || 0,
                      runtimeMinutes: Number(mRuntimeMinutes) || 0,
                      currentEpisode: Number(mCurrentEpisode) || 0,
                      episodesCount: Number(mEpisodesCount) || 0,
                      currentSeason: Number(mCurrentSeason) || 0,
                      seasonsCount: Number(mSeasonsCount) || 0,
                      progressUnit: mProgressUnit,
                    })}
                    size={38}
                    trackColor="var(--ring-track)"
                    labelColor="var(--ink-primary)"
                  />
                  <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                    {
                      computeMediaProgress({
                        type: mType,
                        status: mStatus,
                        currentChapter: Number(mCurrentChapter) || 0,
                        totalChapters: Number(mTotalChapters) || 0,
                        watchedMinutes: Number(mWatchedMinutes) || 0,
                        runtimeMinutes: Number(mRuntimeMinutes) || 0,
                        currentEpisode: Number(mCurrentEpisode) || 0,
                        episodesCount: Number(mEpisodesCount) || 0,
                        currentSeason: Number(mCurrentSeason) || 0,
                        seasonsCount: Number(mSeasonsCount) || 0,
                        progressUnit: mProgressUnit,
                      }).shortLabel
                    }
                  </span>
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Cover / Poster Image URL (auto-fetched or paste custom)
                  </label>
                  <input
                    type="url"
                    value={mCoverUrl}
                    onChange={(e) => {
                      setMCoverUrl(e.target.value);
                      if (!mCoverKind) setMCoverKind(mType === 'book' ? 'cover' : 'poster');
                    }}
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
              </div>
            </div>

            {/* Trilogy / Series / Fandom Toggle */}
            <div
              className="rounded-xl border p-3 space-y-2.5"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={mIsSeries}
                  onChange={(e) => setMIsSeries(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Part of a Trilogy, Greater Series, or Fandom</span>
              </label>

              {mIsSeries && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      list="mizan-fandom-list"
                      value={mFandomName}
                      onChange={(e) => setMFandomName(e.target.value)}
                      placeholder="Fandom or trilogy name..."
                      className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                    />
                    <input
                      type="text"
                      value={mSeriesOrder}
                      onChange={(e) => setMSeriesOrder(e.target.value)}
                      placeholder="e.g. Book 1"
                      className="px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] cursor-pointer" style={{ color: 'var(--ink-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={mSurfFandom}
                      onChange={(e) => setMSurfFandom(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Surf the web for new releases, past releases &amp; extra content</span>
                  </label>
                </div>
              )}
            </div>

            {/* Optional Rating (starts blank = 0) */}
            <div
              className="flex items-center justify-between px-3 py-2 rounded-lg border"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs mr-1" style={{ color: 'var(--ink-muted)' }}>
                  Rating:
                </span>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setMRating(mRating === star ? 0 : star)}
                    className="cursor-pointer"
                    title={mRating === star ? 'Clear rating' : `Rate ${star}/5`}
                  >
                    <Star
                      className={`w-4 h-4 ${star <= mRating ? 'fill-current' : 'opacity-30'}`}
                      style={star <= mRating ? { color: 'var(--accent)' } : undefined}
                    />
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                {mRating === 0 ? 'Unrated' : `${mRating}/5`}
              </span>
            </div>

            <input
              type="text"
              value={mTags}
              onChange={(e) => setMTags(e.target.value)}
              placeholder="Tags (comma-separated, e.g. thriller, mystery)"
              className="w-full px-3 py-2 text-xs rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                What I Learned From It (press Enter for new bullet)
              </label>
              <textarea
                rows={4}
                value={mLearned}
                onChange={(e) => setMLearned(e.target.value)}
                onKeyDown={(e) => handleBulletKeyDown(e, mLearned, setMLearned)}
                placeholder="• Key takeaway or reflection..."
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none leading-relaxed"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Review
              </label>
              <textarea
                rows={3}
                value={mReview}
                onChange={(e) => setMReview(e.target.value)}
                placeholder="Your thoughts and review..."
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingMedia(false)}
                className="px-4 py-2 text-xs cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCreate}
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                {savingCreate ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT MEDIA MODAL */}
      {editingMedia && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className="max-w-lg w-full rounded-2xl border p-6 space-y-4 max-h-[92vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Edit {MEDIA_TYPE_LABELS[editingMedia.type]}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const id = editingMedia.id;
                    setEditingMedia(null);
                    await deleteMediaItem(uid, id);
                  }}
                  className="p-1.5 cursor-pointer opacity-60 hover:opacity-100"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setEditingMedia(null)} className="p-1.5 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={editingMedia.title}
                onChange={(e) => setEditingMedia({ ...editingMedia, title: e.target.value })}
                className="flex-1 px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <button
                type="button"
                disabled={editEnriching}
                onClick={() => void runEditAutoFill()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
              >
                {editEnriching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Refresh Cover &amp; Info
              </button>
            </div>

            {editAiMsg && (
              <p className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {editAiMsg}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <select
                value={editingMedia.type}
                onChange={(e) => setEditingMedia({ ...editingMedia, type: e.target.value as MediaType })}
                className="px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="book">Book</option>
                <option value="movie">Movie</option>
                <option value="series">Series / Anime</option>
              </select>
              <select
                value={editingMedia.status}
                onChange={(e) => setEditingMedia({ ...editingMedia, status: e.target.value as MediaStatus })}
                className="col-span-2 px-3 py-2 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="in_progress">Currently Reading / Watching</option>
                <option value="completed">Have Read / Have Watched</option>
                <option value="queue">Up Next</option>
              </select>
            </div>

            {/* Cover Preview, Progress & Metrics */}
            <div className="flex gap-3 items-start">
              {editingMedia.coverUrl && (
                <img
                  src={editingMedia.coverUrl}
                  alt={editingMedia.title}
                  referrerPolicy="no-referrer"
                  className="w-16 h-24 rounded-lg object-cover shrink-0"
                />
              )}
              <div className="flex-1 grid grid-cols-2 gap-2">
                {editingMedia.type === 'book' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Chapters Read
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.currentChapter || ''}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            currentChapter: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Chapters
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.totalChapters || ''}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            totalChapters: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Pages
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.pageCount || ''}
                        onChange={(e) =>
                          setEditingMedia({ ...editingMedia, pageCount: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                  </>
                )}
                {editingMedia.type === 'movie' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Minutes Watched
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.watchedMinutes || ''}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            watchedMinutes: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Runtime (mins)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.runtimeMinutes || ''}
                        onChange={(e) =>
                          setEditingMedia({ ...editingMedia, runtimeMinutes: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                  </>
                )}
                {editingMedia.type === 'series' && (
                  <>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Episodes Watched
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.currentEpisode || ''}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            currentEpisode: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Episodes
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.episodesCount || ''}
                        onChange={(e) =>
                          setEditingMedia({ ...editingMedia, episodesCount: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Seasons Finished
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.currentSeason || ''}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            currentSeason: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Total Seasons
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingMedia.seasonsCount || ''}
                        onChange={(e) =>
                          setEditingMedia({ ...editingMedia, seasonsCount: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                        Progress Ring Tracks
                      </label>
                      <select
                        value={computeMediaProgress(editingMedia).unit === 'seasons' ? 'seasons' : 'episodes'}
                        onChange={(e) =>
                          setEditingMedia({
                            ...editingMedia,
                            progressUnit: e.target.value as MediaProgressUnit,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <option value="episodes">Episodes watched</option>
                        <option value="seasons">Seasons finished</option>
                      </select>
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Year
                  </label>
                  <input
                    type="text"
                    value={editingMedia.releaseYear || ''}
                    onChange={(e) =>
                      setEditingMedia({ ...editingMedia, releaseYear: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
                <div className="flex items-center gap-2.5 pt-3">
                  <MediaProgressRing
                    progress={computeMediaProgress(editingMedia)}
                    size={38}
                    trackColor="var(--ring-track)"
                    labelColor="var(--ink-primary)"
                  />
                  <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                    {computeMediaProgress(editingMedia).shortLabel}
                  </span>
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Cover / Poster URL
                  </label>
                  <input
                    type="url"
                    value={editingMedia.coverUrl || ''}
                    onChange={(e) =>
                      setEditingMedia({
                        ...editingMedia,
                        coverUrl: e.target.value,
                        coverKind: editingMedia.coverKind || (editingMedia.type === 'book' ? 'cover' : 'poster'),
                      })
                    }
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
              </div>
            </div>

            {/* Trilogy / Series / Fandom */}
            <div
              className="rounded-xl border p-3 space-y-2.5"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingMedia.isPartOfSeries)}
                  onChange={(e) =>
                    setEditingMedia({ ...editingMedia, isPartOfSeries: e.target.checked })
                  }
                  className="accent-[var(--accent)]"
                />
                <span>Part of a Trilogy, Greater Series, or Fandom</span>
              </label>

              {editingMedia.isPartOfSeries && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    list="mizan-fandom-list"
                    value={editingMedia.fandomName || ''}
                    onChange={(e) =>
                      setEditingMedia({ ...editingMedia, fandomName: e.target.value })
                    }
                    placeholder="Fandom or trilogy name..."
                    className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  />
                  <input
                    type="text"
                    value={editingMedia.seriesOrderLabel || ''}
                    onChange={(e) =>
                      setEditingMedia({ ...editingMedia, seriesOrderLabel: e.target.value })
                    }
                    placeholder="e.g. Book 1"
                    className="px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
              )}
            </div>

            {/* Rating */}
            <div
              className="flex items-center justify-between px-3 py-2 rounded-lg border"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() =>
                      setEditingMedia({
                        ...editingMedia,
                        rating: editingMedia.rating === star ? 0 : star,
                      })
                    }
                    className="cursor-pointer"
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${star <= editingMedia.rating ? 'fill-current' : 'opacity-30'}`}
                      style={star <= editingMedia.rating ? { color: 'var(--accent)' } : undefined}
                    />
                  </button>
                ))}
              </div>
              <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                {editingMedia.rating === 0 ? 'Unrated' : `${editingMedia.rating}/5`}
              </span>
            </div>

            <input
              type="text"
              value={editingMedia.tags.join(', ')}
              onChange={(e) =>
                setEditingMedia({
                  ...editingMedia,
                  tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                })
              }
              placeholder="Tags (comma-separated)..."
              className="w-full px-3 py-2 text-xs rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                What I Learned From It (Enter adds bullet)
              </label>
              <textarea
                rows={4}
                value={editingMedia.lessonsLearned}
                onFocus={() => {
                  if (!editingMedia.lessonsLearned.trim()) {
                    setEditingMedia({ ...editingMedia, lessonsLearned: '• ' });
                  }
                }}
                onChange={(e) => setEditingMedia({ ...editingMedia, lessonsLearned: e.target.value })}
                onKeyDown={(e) =>
                  handleBulletKeyDown(e, editingMedia.lessonsLearned, (next) =>
                    setEditingMedia({ ...editingMedia, lessonsLearned: next })
                  )
                }
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none leading-relaxed"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Review
              </label>
              <textarea
                rows={4}
                value={editingMedia.review}
                onChange={(e) => setEditingMedia({ ...editingMedia, review: e.target.value })}
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMedia(null)}
                className="px-4 py-2 text-xs cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={async () => {
                  setSavingEdit(true);
                  try {
                    const cleaned =
                      editingMedia.lessonsLearned.trim() === '•' ? '' : editingMedia.lessonsLearned;
                    const updated: MediaItem = { ...editingMedia, lessonsLearned: cleaned };
                    await updateMediaItem(uid, updated);
                    const fn = updated.fandomName?.trim();
                    setEditingMedia(null);
                    if (updated.isPartOfSeries && fn) {
                      const exists = fandoms.some((f) => f.name.toLowerCase() === fn.toLowerCase());
                      if (!exists) {
                        void triggerFandomSyncInBackground(fn, 'series', updated.title).catch(() => {});
                      }
                    }
                  } finally {
                    setSavingEdit(false);
                  }
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      <datalist id="mizan-fandom-list">
        {knownFandomNames.map((fn) => (
          <option key={fn} value={fn} />
        ))}
      </datalist>
    </div>
  );
};
