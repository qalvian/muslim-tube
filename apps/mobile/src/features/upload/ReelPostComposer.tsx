import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_CAPTION_LENGTH,
  extractYouTubeShortsId,
  hasHashtag,
  type ReelCheckItem,
} from '@muslimtube/shared';
import { Button, Chip, Icon } from '@/design/components';
import { apiRequest } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { useDialog } from '@/overlays';

interface YTPlayer {
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function ensureYtApi(): Promise<YTNamespace> {
  const win = window as unknown as {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prev = win.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube player script timed out'));
    }, 8000);

    win.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      prev?.();
      if (win.YT?.Player) resolve(win.YT);
      else reject(new Error('YouTube player unavailable'));
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        window.clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error('Could not load YouTube player'));
      };
      document.head.appendChild(s);
    }
  });

  return ytApiPromise;
}

function ShortEmbedVerifier({
  youtubeId,
  active,
  onResult,
}: {
  youtubeId: string;
  active: boolean;
  onResult: (youtubeId: string, ok: boolean, reason?: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    if (!active) return;
    settledRef.current = false;
    let player: YTPlayer | null = null;
    let cancelled = false;

    const finish = (ok: boolean, reason?: string) => {
      if (settledRef.current || cancelled) return;
      settledRef.current = true;
      onResult(youtubeId, ok, reason);
    };

    const timer = window.setTimeout(() => {
      finish(false, 'Embed check timed out — cannot be embedded.');
    }, 8000);

    void ensureYtApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const inner = document.createElement('div');
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(inner);

        player = new YT.Player(inner, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: {
            controls: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            mute: 1,
            autoplay: 1,
            origin: window.location.origin,
          },
          events: {
            onStateChange: (e) => {
              if (e.data === 1 || e.data === 3 || e.data === 5) {
                window.clearTimeout(timer);
                finish(true);
              }
            },
            onError: (e) => {
              window.clearTimeout(timer);
              finish(false, `Cannot be embedded in MuslimTube (error ${e.data}).`);
            },
          },
        });
      })
      .catch((err) => {
        window.clearTimeout(timer);
        finish(false, err instanceof Error ? err.message : 'Embed check failed.');
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        player?.destroy();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [active, onResult, youtubeId]);

  return (
    <div
      ref={hostRef}
      style={{
        width: '1px',
        height: '1px',
        opacity: 0.01,
        pointerEvents: 'none',
        position: 'absolute',
        overflow: 'hidden',
      }}
      aria-hidden="true"
    />
  );
}

interface CollectedShortToken {
  id: string;
  url: string;
}

interface RejectedToken {
  label: string;
  reason: string;
}

interface VerifyCandidateItem {
  youtubeId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSec: number;
  caption: string;
  embedStatus: 'queued' | 'checking' | 'ok' | 'failed';
  failReason?: string;
}

interface ReelPostComposerProps {
  remainingToday: number;
  dailyLimit: number;
  isStaff: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmitted: (count: number, status: 'approved' | 'pending') => void;
}

function splitInputIntoTokens(
  raw: string,
  flushUnrecognized: boolean,
): {
  shorts: CollectedShortToken[];
  rejected: RejectedToken[];
  remainder: string;
} {
  // Split glued URLs (even without whitespace between them!) and comma/whitespace runs
  const rawSegments = raw
    .split(/(?=(?:https?:\/\/)|(?:(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/))|[\s,]+/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const shorts: CollectedShortToken[] = [];
  const rejected: RejectedToken[] = [];
  const keepRemainder: string[] = [];
  const endsWithSeparator = /[\s,]$/.test(raw);

  rawSegments.forEach((seg, idx) => {
    const isLast = idx === rawSegments.length - 1;
    const parsed = extractYouTubeShortsId(seg);

    if (parsed.id) {
      shorts.push({ id: parsed.id, url: seg });
      return;
    }

    if (parsed.isNonShortsYouTubeUrl) {
      rejected.push({
        label: seg,
        reason: 'Long/regular YouTube video rejected — Shorts only (/shorts/...).',
      });
      return;
    }

    if (flushUnrecognized || !isLast || endsWithSeparator) {
      rejected.push({
        label: seg,
        reason: 'Not a valid YouTube Shorts link.',
      });
      return;
    }

    keepRemainder.push(seg);
  });

  return { shorts, rejected, remainder: keepRemainder.join(' ') };
}

export function ReelPostComposer({
  remainingToday,
  dailyLimit,
  isStaff,
  onDirtyChange,
  onSubmitted,
}: ReelPostComposerProps) {
  const { alert, toast } = useDialog();

  const [phase, setPhase] = useState<'collect' | 'verify_captions'>('collect');
  const [draftInput, setDraftInput] = useState('');
  const [collectedShorts, setCollectedShorts] = useState<CollectedShortToken[]>([]);
  const [rejectedTokens, setRejectedTokens] = useState<RejectedToken[]>([]);

  const [checkingApi, setCheckingApi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [candidates, setCandidates] = useState<VerifyCandidateItem[]>([]);

  useEffect(() => {
    onDirtyChange?.(
      draftInput.trim().length > 0 || collectedShorts.length > 0 || candidates.length > 0,
    );
  }, [candidates.length, collectedShorts.length, draftInput, onDirtyChange]);

  const absorbText = useCallback(
    (rawText: string, flushUnrecognized: boolean) => {
      const { shorts, rejected, remainder } = splitInputIntoTokens(rawText, flushUnrecognized);

      if (shorts.length > 0) {
        setCollectedShorts((prev) => {
          const existing = new Set(prev.map((p) => p.id));
          const added: CollectedShortToken[] = [];
          for (const item of shorts) {
            if (!existing.has(item.id)) {
              existing.add(item.id);
              added.push(item);
            }
          }
          return added.length > 0 ? [...prev, ...added] : prev;
        });
        haptics.light();
      }

      if (rejected.length > 0) {
        setRejectedTokens((prev) => {
          const existingLabels = new Set(prev.map((r) => r.label));
          const fresh = rejected.filter((r) => !existingLabels.has(r.label));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
      }

      setDraftInput(remainder);
    },
    [],
  );

  // Promote up to 2 queued Shorts at a time into live YouTube IFrame embed verification
  useEffect(() => {
    if (phase !== 'verify_captions') return;
    const activeCount = candidates.filter((c) => c.embedStatus === 'checking').length;
    if (activeCount >= 2) return;
    const queued = candidates.filter((c) => c.embedStatus === 'queued');
    if (queued.length === 0) return;

    const toActivate = new Set(queued.slice(0, 2 - activeCount).map((q) => q.youtubeId));
    const timer = window.setTimeout(() => {
      setCandidates((prev) =>
        prev.map((c) =>
          c.embedStatus === 'queued' && toActivate.has(c.youtubeId)
            ? { ...c, embedStatus: 'checking' }
            : c,
        ),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [candidates, phase]);

  const handleEmbedResult = useCallback((youtubeId: string, ok: boolean, reason?: string) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.youtubeId !== youtubeId) return c;
        if (ok) return { ...c, embedStatus: 'ok' };
        return {
          ...c,
          embedStatus: 'failed',
          failReason: reason || 'This Short cannot be embedded and cannot be uploaded.',
        };
      }),
    );
  }, []);

  const handleVerifyStep = async () => {
    // Absorb any un-flushed text first before verifying
    const finalParsed = draftInput.trim()
      ? splitInputIntoTokens(draftInput, true)
      : { shorts: [], rejected: [], remainder: '' };

    const mergedShorts = [...collectedShorts];
    const existingSet = new Set(mergedShorts.map((s) => s.id));
    for (const item of finalParsed.shorts) {
      if (!existingSet.has(item.id)) {
        existingSet.add(item.id);
        mergedShorts.push(item);
      }
    }
    const mergedRejected = [...rejectedTokens, ...finalParsed.rejected];
    setCollectedShorts(mergedShorts);
    setRejectedTokens(mergedRejected);
    setDraftInput('');

    if (mergedShorts.length === 0) {
      haptics.error();
      await alert({
        title: 'Paste a YouTube Short link',
        message: 'Add at least one valid YouTube Shorts URL (youtube.com/shorts/...) to verify.',
      });
      return;
    }

    if (remainingToday <= 0) {
      await alert({
        title: 'Daily Reel limit reached',
        message: `You can submit up to ${dailyLimit} Reels per day.`,
      });
      return;
    }

    const batchIds = mergedShorts.slice(0, Math.min(25, remainingToday)).map((s) => s.id);
    if (mergedShorts.length > batchIds.length) {
      toast({
        message: `Checking first ${batchIds.length} links (max ${batchIds.length} per batch)`,
        tone: 'info',
      });
    }

    setCheckingApi(true);
    try {
      const res = await apiRequest<{ items: ReelCheckItem[] }>('/api/reels/user-check', {
        method: 'POST',
        body: { youtubeIds: batchIds },
      });

      const nextCandidates: VerifyCandidateItem[] = res.items.map((item) =>
        item.ok
          ? {
              youtubeId: item.youtubeId,
              title: item.title || 'YouTube Short',
              channelTitle: item.channelTitle || 'YouTube',
              thumbnailUrl:
                item.thumbnailUrl || `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
              durationSec: item.durationSec ?? 0,
              caption: '',
              embedStatus: 'queued',
            }
          : {
              youtubeId: item.youtubeId,
              title: item.title || `shorts/${item.youtubeId}`,
              channelTitle: item.channelTitle || 'YouTube',
              thumbnailUrl:
                item.thumbnailUrl || `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
              durationSec: item.durationSec ?? 0,
              caption: '',
              embedStatus: 'failed',
              failReason: item.reason || 'Short failed verification.',
            },
      );

      setCandidates(nextCandidates);
      setPhase('verify_captions');
      haptics.light();
    } catch (err) {
      haptics.error();
      await alert({
        title: 'Verification failed',
        message: err instanceof Error ? err.message : 'Could not verify Shorts links.',
      });
    } finally {
      setCheckingApi(false);
    }
  };

  const readyItems = useMemo(
    () => candidates.filter((c) => c.embedStatus === 'ok'),
    [candidates],
  );
  const failedItems = useMemo(
    () => candidates.filter((c) => c.embedStatus === 'failed'),
    [candidates],
  );
  const checkingCount = useMemo(
    () => candidates.filter((c) => c.embedStatus === 'queued' || c.embedStatus === 'checking').length,
    [candidates],
  );

  const hasCaptionErrors = readyItems.some(
    (item) => item.caption.length > MAX_CAPTION_LENGTH || hasHashtag(item.caption),
  );

  const handleSubmitReels = async () => {
    if (readyItems.length === 0 || hasCaptionErrors || checkingCount > 0 || submitting) return;
    setSubmitting(true);
    haptics.light();
    try {
      const res = await apiRequest<{
        createdIds: string[];
        status: 'approved' | 'pending';
        skipped: ReelCheckItem[];
      }>('/api/reels/user-submit', {
        method: 'POST',
        body: {
          items: readyItems.slice(0, 25).map((item) => ({
            youtubeId: item.youtubeId,
            caption: item.caption.trim(),
          })),
        },
      });
      setCandidates([]);
      setCollectedShorts([]);
      setRejectedTokens([]);
      setDraftInput('');
      setPhase('collect');
      onSubmitted(res.createdIds.length, res.status);
    } catch (err) {
      haptics.error();
      await alert({
        title: 'Could not submit Shorts',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (phase === 'verify_captions') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minHeight: 0 }}>
        {/* Hidden staggered live embed verifiers */}
        {candidates.map((item) => (
          <ShortEmbedVerifier
            key={item.youtubeId}
            youtubeId={item.youtubeId}
            active={item.embedStatus === 'checking'}
            onResult={handleEmbedResult}
          />
        ))}

        {/* Dedicated Captions & Embed-Verification Page Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
            padding: '10px 12px',
            borderRadius: '14px',
            background: 'var(--surface)',
            border: '1px solid var(--stroke)',
          }}
        >
          <button
            type="button"
            disabled={submitting}
            onClick={() => setPhase('collect')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '13.5px',
              fontWeight: 700,
              color: 'var(--emerald-deep)',
              minHeight: '34px',
            }}
          >
            <Icon name="arrow-left" size={16} />
            <span>Edit links</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {checkingCount > 0 ? (
              <Chip tone="warning">Checking {checkingCount}…</Chip>
            ) : (
              <Chip tone="emerald">{readyItems.length} embeddable</Chip>
            )}
            {failedItems.length > 0 ? (
              <Chip tone="danger">{failedItems.length} blocked</Chip>
            ) : null}
          </div>
        </div>

        <p style={{ fontSize: '13px', color: 'var(--text-dim)', paddingInline: '2px' }}>
          Write an optional caption for each verified Short. Unembeddable videos are crossed out and
          cannot be submitted.
        </p>

        {/* Scrollable ergonomic caption writing list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {candidates.map((item) => {
            const isFailed = item.embedStatus === 'failed';
            const isOk = item.embedStatus === 'ok';
            const capErr = hasHashtag(item.caption)
              ? 'Hashtags (#) are not allowed.'
              : item.caption.length > MAX_CAPTION_LENGTH
                ? `Max ${MAX_CAPTION_LENGTH} chars.`
                : null;

            return (
              <article
                key={item.youtubeId}
                className="mt-card"
                style={{
                  padding: '14px',
                  gap: '12px',
                  borderColor: isFailed
                    ? 'rgba(217, 45, 58, 0.3)'
                    : isOk
                      ? 'rgba(13, 148, 104, 0.25)'
                      : 'var(--stroke)',
                  background: isFailed ? 'rgba(217, 45, 58, 0.04)' : 'var(--surface)',
                  opacity: isFailed ? 0.86 : 1,
                }}
              >
                <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      style={{
                        width: '66px',
                        height: '92px',
                        borderRadius: '10px',
                        objectFit: 'cover',
                        display: 'block',
                        border: '1px solid var(--stroke)',
                        filter: isFailed ? 'grayscale(0.9) opacity(0.6)' : 'none',
                      }}
                    />
                    {isFailed ? (
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          borderRadius: '10px',
                          background: 'rgba(217, 45, 58, 0.25)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '20px',
                        }}
                      >
                        ✕
                      </div>
                    ) : null}
                  </div>

                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '6px' }}>
                      <h3
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 700,
                          lineHeight: 1.35,
                          color: isFailed ? 'var(--text-dim)' : 'var(--ink)',
                          textDecoration: isFailed ? 'line-through' : 'none',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {item.title}
                      </h3>
                      <button
                        type="button"
                        aria-label={`Remove ${item.title}`}
                        onClick={() => {
                          setCandidates((prev) => prev.filter((c) => c.youtubeId !== item.youtubeId));
                          setCollectedShorts((prev) => prev.filter((s) => s.id !== item.youtubeId));
                        }}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--text-dim)',
                          flexShrink: 0,
                        }}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>

                    <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                      {item.channelTitle} · {item.durationSec}s
                    </div>

                    <div style={{ marginTop: '2px' }}>
                      {isFailed ? (
                        <Chip tone="danger">Cannot embed · Excluded</Chip>
                      ) : isOk ? (
                        <Chip tone="emerald">Embed verified</Chip>
                      ) : (
                        <Chip tone="warning">Verifying playback…</Chip>
                      )}
                    </div>
                  </div>
                </div>

                {isFailed ? (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: 'var(--surface)',
                      border: '1px solid rgba(217, 45, 58, 0.22)',
                      fontSize: '12.5px',
                      color: 'var(--danger)',
                      fontWeight: 600,
                    }}
                  >
                    {item.failReason}
                  </div>
                ) : (
                  <div className="mt-field" style={{ gap: '5px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label
                        htmlFor={`short-cap-${item.youtubeId}`}
                        className="mt-field__label"
                        style={{ fontSize: '12px' }}
                      >
                        Caption (optional)
                      </label>
                      <span
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: capErr ? 'var(--danger)' : 'var(--text-faint)',
                        }}
                      >
                        {item.caption.length}/{MAX_CAPTION_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id={`short-cap-${item.youtubeId}`}
                      rows={2}
                      maxLength={MAX_CAPTION_LENGTH + 15}
                      value={item.caption}
                      disabled={submitting}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setCandidates((prev) =>
                          prev.map((c) =>
                            c.youtubeId === item.youtubeId ? { ...c, caption: nextVal } : c,
                          ),
                        );
                      }}
                      placeholder="Write a helpful caption for this Short (optional)…"
                      className={['mt-input', capErr ? 'mt-input--error' : ''].join(' ')}
                      style={{
                        minHeight: '64px',
                        resize: 'vertical',
                        fontSize: '14px',
                        lineHeight: 1.45,
                        padding: '10px 12px',
                      }}
                    />
                    {capErr ? <span className="mt-field__error">{capErr}</span> : null}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* Sticky submit footer */}
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            paddingTop: '10px',
            paddingBottom: '4px',
            background: 'linear-gradient(to top, var(--bg-soft) 72%, transparent)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {failedItems.length > 0 ? (
            <p style={{ fontSize: '12px', color: 'var(--danger)', textAlign: 'center', fontWeight: 600 }}>
              {failedItems.length} unembeddable link{failedItems.length === 1 ? '' : 's'} excluded automatically.
            </p>
          ) : null}
          <Button
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={readyItems.length === 0 || checkingCount > 0 || hasCaptionErrors}
            onClick={() => void handleSubmitReels()}
          >
            {checkingCount > 0
              ? `Checking playback (${checkingCount} left)…`
              : readyItems.length === 0
                ? 'No embeddable Shorts to submit'
                : isStaff
                  ? `Publish ${readyItems.length} Verified Short${readyItems.length === 1 ? '' : 's'}`
                  : `Submit ${readyItems.length} Verified Short${readyItems.length === 1 ? '' : 's'}`}
          </Button>
        </div>
      </div>
    );
  }

  // Phase 1: Smart auto-separating Shorts collector
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="mt-card" style={{ gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <Chip tone="emerald">{remainingToday} of {dailyLimit} Reels left today</Chip>
          <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>
            YouTube Shorts only
          </span>
        </div>

        {/* Auto-separated Shorts elements list */}
        {collectedShorts.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--emerald-deep)' }}>
                Added Shorts ({collectedShorts.length})
              </span>
              <button
                type="button"
                onClick={() => setCollectedShorts([])}
                style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-dim)' }}
              >
                Clear all
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {collectedShorts.map((item, idx) => (
                <div
                  key={item.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '6px 8px 6px 10px',
                    borderRadius: '10px',
                    background: 'var(--emerald-soft)',
                    border: '1px solid rgba(13, 148, 104, 0.25)',
                    color: 'var(--emerald-deep)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    maxWidth: '100%',
                  }}
                >
                  <Icon name="reels" size={14} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    #{idx + 1} · shorts/{item.id}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${item.id}`}
                    onClick={() =>
                      setCollectedShorts((prev) => prev.filter((s) => s.id !== item.id))
                    }
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '999px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--emerald-deep)',
                    }}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Smart paste input that separates concatenated or consecutive links instantly */}
        <div className="mt-field">
          <label htmlFor="mt-reel-links" className="mt-field__label">
            Paste YouTube Shorts link
          </label>
          <textarea
            id="mt-reel-links"
            rows={2}
            value={draftInput}
            disabled={checkingApi || submitting}
            onChange={(e) => absorbText(e.target.value, false)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (!pasted) return;
              e.preventDefault();
              absorbText(`${draftInput ? `${draftInput} ` : ''}${pasted}`, true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draftInput.trim()) {
                e.preventDefault();
                absorbText(draftInput, true);
              }
            }}
            placeholder="Paste a youtube.com/shorts/... link — each link automatically separates into an item"
            className="mt-input"
            style={{ minHeight: '76px', resize: 'none', fontSize: '13.5px' }}
          />
          <span style={{ fontSize: '12px', color: 'var(--text-dim)', lineHeight: 1.4 }}>
            Paste one or more Shorts links back-to-back; next, verify playback and add optional captions.
          </span>
        </div>

        <Button
          variant="primary"
          fullWidth
          loading={checkingApi}
          disabled={collectedShorts.length === 0 && !draftInput.trim()}
          onClick={() => void handleVerifyStep()}
        >
          Verify Short links{collectedShorts.length > 0 ? ` (${collectedShorts.length})` : ''}
        </Button>
      </div>

      {/* Invalid / long video pasted tokens crossed out */}
      {rejectedTokens.length > 0 ? (
        <div
          className="mt-card"
          style={{
            gap: '8px',
            borderColor: 'rgba(217, 45, 32, 0.25)',
            background: 'rgba(217, 45, 32, 0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--danger)' }}>
              Excluded links ({rejectedTokens.length})
            </span>
            <button
              type="button"
              onClick={() => setRejectedTokens([])}
              style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-dim)' }}
            >
              Clear
            </button>
          </div>
          {rejectedTokens.map((item, idx) => (
            <div
              key={`${item.label}-${idx}`}
              style={{
                padding: '8px 10px',
                borderRadius: '10px',
                background: 'var(--surface)',
                border: '1px solid rgba(217, 45, 32, 0.2)',
                fontSize: '12px',
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  color: 'var(--text-dim)',
                  textDecoration: 'line-through',
                  wordBreak: 'break-all',
                }}
              >
                {item.label}
              </div>
              <div style={{ color: 'var(--danger)', marginTop: '2px', fontWeight: 600 }}>
                {item.reason}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
