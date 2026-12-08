import { memo, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  buildCloudinaryDeliveryUrl,
  formatRelativeTime,
  type PostRecord,
} from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { AuthorBadgeName, Avatar, Icon, IconButton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { getAdaptiveImageWidth, usePerfTier } from '@/lib/performance';
import { useAppSettings } from '@/lib/settings';
import { resolveAuthorBadgeRole, useStaffBadges } from '@/lib/staffBadges';
import { LikeButton } from './LikeButton';
import { RichTextRenderer } from './RichTextRenderer';
import { ShareActions } from './ShareActions';
import './home.css';

interface PostCardProps {
  post: PostRecord;
  isPinned?: boolean;
  nowTick: number;
  isAppActive: boolean;
  onOpenViewer: (post: PostRecord) => void;
  onOpenComments: (post: PostRecord) => void;
  onMoreOptions: (post: PostRecord) => void;
}

export const PostCard = memo(function PostCard({
  post,
  isPinned = false,
  nowTick,
  isAppActive,
  onOpenViewer,
  onOpenComments,
  onMoreOptions,
}: PostCardProps) {
  const { user, session } = useAuth();
  const { badges: staffBadges, loaded: badgesLoaded } = useStaffBadges();
  const settings = useAppSettings();
  const cardRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const [likeTriggerSeq, setLikeTriggerSeq] = useState(0);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '160px 0px' },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  const devPreview = isDevPreviewEnabled();
  const { env } = validateEnv();
  const perfTier = usePerfTier();
  const isTextPost = post.postType === 'text';
  const isInlineData = !post.imageUrl || post.imageUrl.startsWith('data:');
  const hasPublicId = typeof post.publicId === 'string' && post.publicId.trim().length > 0 && !post.publicId.includes('..');

  const feedWidth = getAdaptiveImageWidth(perfTier);
  let deliveryUrl = post.imageUrl || '';
  let blurUrl: string | null = null;
  if (!isTextPost && !devPreview && !isInlineData && env.cloudinaryCloudName && hasPublicId) {
    try {
      deliveryUrl = buildCloudinaryDeliveryUrl(env.cloudinaryCloudName, post.publicId, feedWidth, false);
      blurUrl = buildCloudinaryDeliveryUrl(env.cloudinaryCloudName, post.publicId, 24, true);
    } catch {
      deliveryUrl = post.imageUrl || '';
      blurUrl = null;
    }
  }

  // Clamp frame proportions nicely between 4:5 (portrait) and 16:9 (landscape)
  const rawRatio = post.width > 0 && post.height > 0 ? post.width / post.height : 0.85;
  const clampedRatio = Math.max(0.78, Math.min(1.85, rawRatio));
  const isTallCropped = rawRatio < 0.78;
  const commentCount = typeof post.commentCount === 'number' ? post.commentCount : 0;
  const effectiveAuthorRole = resolveAuthorBadgeRole({
    authorId: post.authorId,
    fallbackRole: post.authorRole,
    badges: staffBadges,
    loaded: badgesLoaded,
    currentUid: user?.uid,
    currentRole: session?.role,
    devPreview,
  });
  const plainLen = (post.textContent ?? post.caption ?? '').length;
  const isLongText = isTextPost && (plainLen > 340 || (post.textBlocks?.length ?? 0) > 5);

  const handleImageTap = () => {
    if (!settings.doubleTapToLike) {
      onOpenViewer(post);
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      setHeartBurstKey((k) => k + 1);
      setLikeTriggerSeq((s) => s + 1);
    } else {
      lastTapRef.current = now;
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        onOpenViewer(post);
      }, 220);
    }
  };

  return (
    <article ref={cardRef} className="mt-post-card">
      {/* 1) Author Header (non-interactive name/avatar; no other-profile viewing) */}
      <header className="mt-post-card__header">
        <div className="mt-post-card__author-wrap">
          <Avatar
            src={effectiveAuthorRole === 'superadmin' ? logoUrl : post.authorPhoto}
            name={effectiveAuthorRole === 'superadmin' ? 'MuslimTube' : post.authorName}
            size={40}
          />
          <div className="mt-post-card__author-meta">
            <span className="mt-post-card__author-row">
              <AuthorBadgeName
                name={post.authorName}
                role={effectiveAuthorRole}
                badgeSize={15}
                nameClassName="mt-post-card__author-name"
              />
              {isPinned ? <span className="mt-pinned-chip">Pinned</span> : null}
            </span>
            <span className="mt-post-card__time">
              {formatRelativeTime(post.createdAt, nowTick)}
            </span>
          </div>
        </div>
        <IconButton icon="more" label="Post options" onClick={() => onMoreOptions(post)} />
      </header>

      {/* 2) Body: Framed Media OR Multi-script Formatted Text */}
      {isTextPost ? (
        <div className="mt-post-card__text-wrap">
          <div
            className="mt-post-card__text-surface"
            role="button"
            tabIndex={0}
            aria-label={`Read post by ${post.authorName}`}
            onClick={() => onOpenViewer(post)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenViewer(post);
              }
            }}
          >
            <RichTextRenderer
              textBlocks={post.textBlocks}
              textContent={post.textContent ?? post.caption}
              textDirection={post.textDirection}
              clamped={isLongText}
            />
            {isLongText ? (
              <span className="mt-post-card__text-read-more">
                <span>Read full post</span>
                <Icon name="chevron-right" size={14} />
              </span>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-post-card__media-frame">
            <div
              className="mt-post-card__media"
              style={{
                aspectRatio: `${clampedRatio}`,
                maxHeight: '460px',
              }}
              onClick={handleImageTap}
              role="button"
              tabIndex={0}
              aria-label={`View image posted by ${post.authorName}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenViewer(post);
                }
              }}
            >
              {blurUrl && perfTier !== 'low' && !loaded && !imgError ? (
                <img
                  src={blurUrl}
                  alt=""
                  aria-hidden="true"
                  className="mt-post-card__img mt-post-card__img--blur"
                />
              ) : null}

              {!imgError ? (
                <img
                  src={deliveryUrl}
                  alt={post.caption || `Post by ${post.authorName}`}
                  loading="lazy"
                  decoding="async"
                  onLoad={() => setLoaded(true)}
                  onError={() => setImgError(true)}
                  className={[
                    'mt-post-card__img mt-post-card__img--main',
                    isTallCropped ? 'mt-post-card__img--top' : '',
                    loaded || isInlineData ? 'mt-post-card__img--loaded' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
              ) : (
                <div className="mt-post-card__img-fallback">
                  <Icon name="image" size={28} />
                  <span>Image unavailable</span>
                </div>
              )}

              <AnimatePresence>
                {heartBurstKey > 0 ? (
                  <m.div
                    key={heartBurstKey}
                    className="mt-post-card__heart-burst"
                    initial={{ opacity: 0, scale: 0.45 }}
                    animate={{ opacity: [0, 1, 1, 0], scale: [0.45, 1.12, 1, 0.9] }}
                    transition={{ duration: 0.65, times: [0, 0.25, 0.7, 1] }}
                    onAnimationComplete={() => setHeartBurstKey(0)}
                  >
                    <Icon name="heart" size={38} filled />
                  </m.div>
                ) : null}
              </AnimatePresence>
            </div>
          </div>

          {/* 3) Caption attached clearly to the photo post above the action footer */}
          {settings.showCaptions && post.caption ? (
            <div className="mt-post-card__caption-wrap">
              <p className="mt-post-card__caption">{post.caption}</p>
            </div>
          ) : null}
        </>
      )}

      {/* 4) Anchored Action Bar: Like, Comment, Share, Copy link */}
      <div className="mt-post-card__actions">
        <div className="mt-post-card__action-group">
          <LikeButton
            postId={post.id}
            visible={visible && isAppActive}
            externalTriggerLikeSeq={likeTriggerSeq}
          />
          <button
            type="button"
            aria-label={`Comments, ${commentCount}`}
            className="mt-action-pill"
            onClick={() => onOpenComments(post)}
          >
            <Icon name="comment" size={18} />
            <span>{commentCount}</span>
          </button>
        </div>
        <ShareActions post={post} compact />
      </div>
    </article>
  );
});
