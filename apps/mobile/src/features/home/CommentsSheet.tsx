import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  MAX_COMMENT_LENGTH,
  OFFICIAL_SUPERADMIN_NAME,
  formatRelativeTime,
  type CommentRecord,
  type PostRecord,
} from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { AuthorBadgeName, Avatar, Icon, IconButton, Skeleton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { apiRequest } from '@/lib/api';
import { COMMENTS_CACHE_TTL_MS, commentsCache } from '@/lib/commentsCache';
import { isDevPreviewEnabled } from '@/lib/env';
import { haptics } from '@/lib/haptics';
import { resolveAuthorBadgeRole, useStaffBadges } from '@/lib/staffBadges';
import { useAndroidBackHandler, useDialog } from '@/overlays';
import './home.css';

interface CommentsSheetProps {
  post: PostRecord | null;
  onClose: () => void;
  onCommentCountChange?: (postId: string, nextCount: number) => void;
}

interface CommentsBodyProps {
  post: PostRecord;
  onClose: () => void;
  onCommentCountChange?: (postId: string, nextCount: number) => void;
}

function CommentsScreen({ post, onClose, onCommentCountChange }: CommentsBodyProps) {
  const { user, session } = useAuth();
  const { alert, confirm, toast } = useDialog();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const initialCache = commentsCache.get(post.id);
  const [comments, setComments] = useState<CommentRecord[]>(() => initialCache?.comments ?? []);
  const [loading, setLoading] = useState(!initialCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const devPreview = isDevPreviewEnabled();
  const { badges: staffBadges, loaded: badgesLoaded } = useStaffBadges();
  const isStaff = session?.role === 'admin' || session?.role === 'superadmin';

  useAndroidBackHandler(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const loadComments = useCallback(async (force = false) => {
    const cached = commentsCache.get(post.id);
    if (!force && cached && Date.now() - cached.fetchedAt < COMMENTS_CACHE_TTL_MS) {
      setComments(cached.comments);
      setLoading(false);
      onCommentCountChange?.(post.id, cached.commentCount);
      return;
    }

    if (!cached) setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ comments: CommentRecord[]; commentCount: number }>(
        `/api/posts/${encodeURIComponent(post.id)}/comments`,
      );
      commentsCache.set(post.id, {
        comments: res.comments,
        commentCount: res.commentCount,
        fetchedAt: Date.now(),
      });
      setComments(res.comments);
      onCommentCountChange?.(post.id, res.commentCount);
    } catch (err) {
      if (!cached) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load comments.');
      }
    } finally {
      setLoading(false);
    }
  }, [onCommentCountChange, post.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadComments();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadComments]);

  const { topLevel, repliesByParent } = useMemo(() => {
    const roots: CommentRecord[] = [];
    const replyMap = new Map<string, CommentRecord[]>();

    for (const c of comments) {
      if (!c.parentId) {
        roots.push(c);
      } else {
        const list = replyMap.get(c.parentId) ?? [];
        list.push(c);
        replyMap.set(c.parentId, list);
      }
    }

    return { topLevel: roots, repliesByParent: replyMap };
  }, [comments]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (session?.suspended) {
      await alert({
        title: 'Account suspended',
        message: 'Suspended accounts cannot post comments.',
      });
      return;
    }

    const clean = text.trim();
    if (!clean) return;

    setSubmitting(true);
    haptics.light();
    try {
      const res = await apiRequest<{ comment: CommentRecord; commentCount: number }>(
        `/api/posts/${encodeURIComponent(post.id)}/comments`,
        {
          method: 'POST',
          body: {
            text: clean,
            parentId: replyTarget?.id ?? null,
          },
        },
      );
      setComments((prev) => {
        const nextList = [...prev, res.comment];
        commentsCache.set(post.id, {
          comments: nextList,
          commentCount: res.commentCount,
          fetchedAt: Date.now(),
        });
        return nextList;
      });
      setText('');
      if (inputRef.current) inputRef.current.style.height = 'auto';
      setReplyTarget(null);
      onCommentCountChange?.(post.id, res.commentCount);
      haptics.success();
      window.setTimeout(() => {
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      }, 60);
    } catch (err) {
      await alert({
        title: 'Could not post comment',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (comment: CommentRecord) => {
    const ok = await confirm({
      title: comment.parentId ? 'Delete reply?' : 'Delete comment?',
      message: comment.parentId
        ? 'This permanently removes this reply.'
        : 'This permanently removes this comment and its replies.',
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;

    try {
      const res = await apiRequest<{ deletedIds: string[]; commentCount: number }>(
        `/api/posts/${encodeURIComponent(post.id)}/comments/${encodeURIComponent(comment.id)}`,
        { method: 'DELETE' },
      );
      const removed = new Set(res.deletedIds);
      setComments((prev) => {
        const nextList = prev.filter((c) => !removed.has(c.id));
        commentsCache.set(post.id, {
          comments: nextList,
          commentCount: res.commentCount,
          fetchedAt: Date.now(),
        });
        return nextList;
      });
      onCommentCountChange?.(post.id, res.commentCount);
      haptics.light();
      toast({ message: 'Comment deleted', tone: 'info' });
    } catch (err) {
      await alert({
        title: 'Could not delete comment',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const beginReply = (comment: CommentRecord) => {
    haptics.light();
    setReplyTarget(comment);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };

  const canDeleteComment = (comment: CommentRecord) =>
    comment.authorId === user?.uid || post.authorId === user?.uid || isStaff;

  const displayCount = comments.length || (typeof post.commentCount === 'number' ? post.commentCount : 0);

  return (
    <m.div
      role="dialog"
      aria-modal="true"
      aria-label="Comments"
      className="mt-comments-page"
      initial={{ opacity: 0, y: '100%' }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: '100%' }}
      transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.9 }}
    >
      {/* Sticky mobile header */}
      <header className="mt-comments-page__header">
        <IconButton icon="arrow-left" label="Back" onClick={onClose} />
        <div className="mt-comments-page__title-wrap">
          <h1 className="mt-comments-page__title">
            Comments{displayCount > 0 ? ` (${displayCount})` : ''}
          </h1>
          <span className="mt-comments-page__subtitle">
            {resolveAuthorBadgeRole({
              authorId: post.authorId,
              fallbackRole: post.authorRole,
              badges: staffBadges,
              loaded: badgesLoaded,
              currentUid: user?.uid,
              currentRole: session?.role,
              devPreview,
            }) === 'superadmin'
              ? OFFICIAL_SUPERADMIN_NAME
              : post.authorName}
            {post.caption ? ` · ${post.caption}` : ''}
          </span>
        </div>
      </header>

      {/* Spacious scrollable comment stream */}
      <div ref={listRef} className="mt-comments-page__list no-scrollbar">
        <div className="mt-comments-page__inner">
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '8px' }}>
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                  <Skeleton width={36} height={36} radius={999} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <Skeleton width="35%" height={12} radius={6} />
                    <Skeleton width="88%" height={15} radius={6} />
                  </div>
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="mt-comments-empty">
              <Icon name="alert" size={28} style={{ color: 'var(--warning)' }} />
              <p>{errorMsg}</p>
              <button type="button" className="mt-comments-retry" onClick={() => void loadComments(true)}>
                Try again
              </button>
            </div>
          ) : topLevel.length === 0 ? (
            <div className="mt-comments-empty">
              <div className="mt-comments-empty__badge" aria-hidden="true">
                <Icon name="comment" size={24} />
              </div>
              <p style={{ fontWeight: 800, color: 'var(--ink)', fontSize: '16px' }}>No comments yet</p>
              <p style={{ maxWidth: '240px', lineHeight: 1.45 }}>
                Be the first to share a thoughtful reflection below.
              </p>
            </div>
          ) : (
            topLevel.map((comment) => {
              const replies = repliesByParent.get(comment.id) ?? [];
              const commentRole = resolveAuthorBadgeRole({
                authorId: comment.authorId,
                fallbackRole: comment.authorRole,
                badges: staffBadges,
                loaded: badgesLoaded,
                currentUid: user?.uid,
                currentRole: session?.role,
                devPreview,
              });
              return (
                <div key={comment.id} className="mt-comment-thread">
                  <div className="mt-comment-row">
                    <Avatar
                      src={commentRole === 'superadmin' ? logoUrl : comment.authorPhoto}
                      name={commentRole === 'superadmin' ? 'MuslimTube' : comment.authorName}
                      size={36}
                    />
                    <div className="mt-comment-body">
                      <div className="mt-comment-meta">
                        <AuthorBadgeName
                          name={comment.authorName}
                          role={commentRole}
                          badgeSize={14}
                          nameClassName="mt-comment-author"
                        />
                        <span className="mt-comment-time">{formatRelativeTime(comment.createdAt)}</span>
                      </div>
                      <p dir="auto" className="mt-comment-text">{comment.text}</p>
                      <div className="mt-comment-actions">
                        <button
                          type="button"
                          className="mt-comment-action-btn"
                          onClick={() => beginReply(comment)}
                        >
                          <Icon name="reply" size={14} />
                          <span>Reply</span>
                        </button>
                        <button
                          type="button"
                          className="mt-comment-action-btn"
                          onClick={() => {
                            void navigator.clipboard?.writeText(comment.text).then(() => {
                              haptics.light();
                              toast({ message: 'Comment copied', tone: 'info' });
                            });
                          }}
                        >
                          <span>Copy</span>
                        </button>
                        {canDeleteComment(comment) ? (
                          <button
                            type="button"
                            className="mt-comment-action-btn mt-comment-action-btn--danger"
                            onClick={() => void handleDelete(comment)}
                          >
                            Delete
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {replies.length > 0 ? (
                    <div className="mt-comment-replies">
                      {replies.map((reply) => {
                        const replyRole = resolveAuthorBadgeRole({
                          authorId: reply.authorId,
                          fallbackRole: reply.authorRole,
                          badges: staffBadges,
                          loaded: badgesLoaded,
                          currentUid: user?.uid,
                          currentRole: session?.role,
                          devPreview,
                        });
                        return (
                        <div key={reply.id} className="mt-comment-row mt-comment-row--reply">
                          <Avatar
                            src={replyRole === 'superadmin' ? logoUrl : reply.authorPhoto}
                            name={replyRole === 'superadmin' ? 'MuslimTube' : reply.authorName}
                            size={28}
                          />
                          <div className="mt-comment-body">
                            <div className="mt-comment-meta">
                              <AuthorBadgeName
                                name={reply.authorName}
                                role={replyRole}
                                badgeSize={13}
                                nameClassName="mt-comment-author"
                              />
                              <span className="mt-comment-time">
                                {formatRelativeTime(reply.createdAt)}
                              </span>
                            </div>
                            <p dir="auto" className="mt-comment-text">
                              {reply.replyToName ? (
                                <span className="mt-comment-mention">@{reply.replyToName} </span>
                              ) : null}
                              {reply.text}
                            </p>
                            <div className="mt-comment-actions">
                              <button
                                type="button"
                                className="mt-comment-action-btn"
                                onClick={() => beginReply(reply)}
                              >
                                <Icon name="reply" size={14} />
                                <span>Reply</span>
                              </button>
                              <button
                                type="button"
                                className="mt-comment-action-btn"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(reply.text).then(() => {
                                    haptics.light();
                                    toast({ message: 'Reply copied', tone: 'info' });
                                  });
                                }}
                              >
                                <span>Copy</span>
                              </button>
                              {canDeleteComment(reply) ? (
                                <button
                                  type="button"
                                  className="mt-comment-action-btn mt-comment-action-btn--danger"
                                  onClick={() => void handleDelete(reply)}
                                >
                                  Delete
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Android-friendly docked bottom composer */}
      <form className="mt-comments-page__composer" onSubmit={(e) => void handleSubmit(e)}>
        {replyTarget ? (
          <div className="mt-comment-reply-banner">
            <span>
              Replying to <strong>{replyTarget.authorName}</strong>
            </span>
            <button
              type="button"
              aria-label="Cancel reply"
              onClick={() => setReplyTarget(null)}
              className="mt-comment-reply-cancel"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : null}

        <div className="mt-comment-input-row">
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(e) => {
              setText(e.target.value);
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.min(116, el.scrollHeight)}px`;
            }}
            placeholder={
              replyTarget
                ? `Reply to ${replyTarget.authorName} (up to 1,000 chars)…`
                : 'Write a respectful comment…'
            }
            className="mt-comment-input"
            disabled={submitting}
          />
          <IconButton
            type="submit"
            icon="send"
            label={submitting ? 'Sending comment' : 'Post comment'}
            disabled={!text.trim() || submitting}
            style={{
              width: '38px',
              height: '38px',
              flexShrink: 0,
              background: text.trim() ? 'var(--emerald-deep)' : 'rgba(16, 25, 21, 0.07)',
              color: text.trim() ? '#ffffff' : 'var(--text-faint)',
            }}
          />
        </div>
        {text.length > 0 ? (
          <div
            style={{
              maxWidth: '560px',
              width: '100%',
              marginInline: 'auto',
              fontSize: '11px',
              fontWeight: 600,
              color: text.length >= MAX_COMMENT_LENGTH - 80 ? 'var(--warning)' : 'var(--text-faint)',
              textAlign: 'end',
              paddingInline: '6px',
            }}
          >
            {text.length.toLocaleString()} / {MAX_COMMENT_LENGTH.toLocaleString()}
          </div>
        ) : null}
      </form>
    </m.div>
  );
}

export function CommentsSheet({ post, onClose, onCommentCountChange }: CommentsSheetProps) {
  return createPortal(
    <AnimatePresence>
      {post ? (
        <CommentsScreen
          key={post.id}
          post={post}
          onClose={onClose}
          onCommentCountChange={onCommentCountChange}
        />
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
