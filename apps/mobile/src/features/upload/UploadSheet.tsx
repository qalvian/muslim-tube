import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { AnimatePresence, m } from 'motion/react';
import {
  MAX_CAPTION_LENGTH,
  STAFF_DAILY_POST_LIMIT,
  STAFF_DAILY_REEL_LIMIT,
  STAFF_DAILY_TEXT_LIMIT,
  USER_DAILY_POST_LIMIT,
  USER_DAILY_REEL_LIMIT,
  USER_DAILY_TEXT_LIMIT,
  formatWaitDuration,
  hasHashtag,
  type PostRecord,
  type RichParagraph,
  type TextDirection,
} from '@muslimtube/shared';
import { Button, Chip, Icon, IconButton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { apiRequest } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { useAndroidBackHandler, useDialog } from '@/overlays';
import { compressImageToLimit, type CompressedImage } from './compressImage';
import { ReelPostComposer } from './ReelPostComposer';
import { TextPostComposer } from './TextPostComposer';
import { useUploads } from './uploadContext';

interface UploadSheetProps {
  open: boolean;
  onClose: () => void;
}

type ComposeMode = 'text' | 'photo' | 'reel';

export default function UploadSheet({ open, onClose }: UploadSheetProps) {
  const { session, consumeLocalTextQuota, consumeLocalReelQuota, refreshSession } = useAuth();
  const { enqueueUpload, notifyPostCreated } = useUploads();
  const { alert, confirm, toast } = useDialog();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const quotaAlertedRef = useRef(false);

  const isStaff = session?.role === 'admin' || session?.role === 'superadmin';
  const dailyPhotoLimit = session?.dailyLimit ?? (isStaff ? STAFF_DAILY_POST_LIMIT : USER_DAILY_POST_LIMIT);
  const remainingPhotoToday = session?.remainingToday ?? dailyPhotoLimit;

  const dailyTextLimit =
    session?.dailyTextLimit ?? (isStaff ? STAFF_DAILY_TEXT_LIMIT : USER_DAILY_TEXT_LIMIT);
  const remainingTextToday = session?.remainingTextToday ?? dailyTextLimit;

  const dailyReelLimit =
    session?.dailyReelLimit ?? (isStaff ? STAFF_DAILY_REEL_LIMIT : USER_DAILY_REEL_LIMIT);
  const remainingReelsToday = session?.remainingReelsToday ?? dailyReelLimit;

  const canPostText = remainingTextToday > 0;
  const canPostPhoto = remainingPhotoToday > 0;
  const canPostReel = remainingReelsToday > 0;

  const [mode, setMode] = useState<ComposeMode>(() =>
    canPostText ? 'text' : canPostPhoto ? 'photo' : 'reel',
  );
  const [step, setStep] = useState<'pick' | 'compose'>('pick');
  const [compressing, setCompressing] = useState(false);
  const [compressed, setCompressed] = useState<CompressedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');

  const [textDirty, setTextDirty] = useState(false);
  const [reelDirty, setReelDirty] = useState(false);
  const [publishingText, setPublishingText] = useState(false);

  const resetPhotoForm = useCallback(() => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCompressed(null);
    setCaption('');
    setStep('pick');
    setCompressing(false);
  }, []);

  const handleCloseRequest = useCallback(async () => {
    const photoDirty = mode === 'photo' && step === 'compose' && (compressed || caption.trim().length > 0);
    const hasUnsavedText = mode === 'text' && textDirty;
    const hasUnsavedReel = mode === 'reel' && reelDirty;

    if (photoDirty || hasUnsavedText || hasUnsavedReel) {
      const discard = await confirm({
        title: 'Discard this post?',
        message: 'Your unsaved content will be lost.',
        confirmText: 'Discard',
        cancelText: 'Keep editing',
        destructive: true,
      });
      if (!discard) return;
    }
    resetPhotoForm();
    setTextDirty(false);
    setReelDirty(false);
    onClose();
  }, [caption, compressed, confirm, mode, onClose, reelDirty, resetPhotoForm, step, textDirty]);

  useAndroidBackHandler(open, () => void handleCloseRequest());

  useEffect(() => {
    if (!open) {
      quotaAlertedRef.current = false;
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void handleCloseRequest();
    };
    window.addEventListener('keydown', onKey);

    if (!quotaAlertedRef.current) {
      if (session?.suspended) {
        quotaAlertedRef.current = true;
        onClose();
        void alert({
          title: 'Account suspended',
          message: 'Your account is currently suspended and cannot post.',
        });
      } else if (!canPostPhoto && !canPostText && !canPostReel) {
        quotaAlertedRef.current = true;
        onClose();
        void alert({
          title: 'Daily limits reached',
          message: 'You have reached all daily photo, text, and reel upload limits.',
        });
      } else {
        const timer = window.setTimeout(() => {
          if (mode === 'text' && !canPostText) {
            setMode(canPostPhoto ? 'photo' : 'reel');
          } else if (mode === 'photo' && !canPostPhoto) {
            setMode(canPostText ? 'text' : 'reel');
          } else if (mode === 'reel' && !canPostReel) {
            setMode(canPostText ? 'text' : 'photo');
          }
        }, 0);
        return () => {
          window.clearTimeout(timer);
          window.removeEventListener('keydown', onKey);
        };
      }
    }

    return () => window.removeEventListener('keydown', onKey);
  }, [
    alert,
    canPostPhoto,
    canPostReel,
    canPostText,
    handleCloseRequest,
    mode,
    onClose,
    open,
    session?.suspended,
  ]);

  const processBlob = async (blob: Blob) => {
    setCompressing(true);
    try {
      const result = await compressImageToLimit(blob);
      const url = URL.createObjectURL(result.blob);
      setCompressed(result);
      setPreviewUrl(url);
      setStep('compose');
    } catch (err) {
      await alert({
        title: 'Image could not be prepared',
        message: err instanceof Error ? err.message : 'Please select another photo.',
      });
    } finally {
      setCompressing(false);
    }
  };

  const pickWithCapacitor = async (source: CameraSource) => {
    if (!Capacitor.isNativePlatform()) {
      if (fileInputRef.current) {
        if (source === CameraSource.Camera) {
          fileInputRef.current.setAttribute('capture', 'environment');
        } else {
          fileInputRef.current.removeAttribute('capture');
        }
        fileInputRef.current.click();
      }
      return;
    }

    try {
      const photo = await Camera.getPhoto({
        source,
        resultType: CameraResultType.Uri,
        quality: 90,
        allowEditing: false,
      });
      if (!photo.webPath) return;
      const res = await fetch(photo.webPath);
      const blob = await res.blob();
      await processBlob(blob);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('cancel')) {
        await alert({
          title: 'Could not open photo',
          message: msg || 'Please check photo permissions and try again.',
        });
      }
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
      await alert({
        title: 'Unsupported format',
        message: 'Please pick a JPEG, PNG, or WebP image.',
      });
      return;
    }
    await processBlob(file);
  };

  const trimmedCaption = caption.trim();
  const hashtagError = hasHashtag(caption);
  const lengthError = caption.length > MAX_CAPTION_LENGTH;
  const captionError = hashtagError
    ? 'Hashtags (#) are not allowed.'
    : lengthError
      ? `Caption must be ${MAX_CAPTION_LENGTH} characters or less.`
      : null;

  const handlePhotoPost = () => {
    if (!compressed || !previewUrl || captionError) return;
    haptics.light();

    const payload = {
      blob: compressed.blob,
      previewUrl,
      caption: trimmedCaption,
      width: compressed.width,
      height: compressed.height,
    };

    setPreviewUrl(null);
    setCompressed(null);
    setCaption('');
    setStep('pick');
    onClose();

    enqueueUpload(payload);
    toast({
      message: isStaff ? 'Uploading post…' : 'Uploading… it will appear after approval.',
      tone: 'info',
    });
  };

  const handlePublishTextPost = async (payload: {
    textBlocks: RichParagraph[];
    textDirection: TextDirection;
  }) => {
    setPublishingText(true);
    haptics.light();
    try {
      await apiRequest<{ id: string; status: string; createdAt: number; post: PostRecord }>(
        '/api/posts/text',
        {
          method: 'POST',
          body: payload,
        },
      );
      consumeLocalTextQuota();
      void refreshSession().catch(() => {});
      notifyPostCreated();
      setTextDirty(false);
      haptics.success();
      onClose();
      toast({
        message: isStaff ? 'Text post published to Home' : 'Submitted! Appears after approval.',
        tone: 'success',
      });
    } catch (err) {
      haptics.error();
      await alert({
        title: 'Could not publish text post',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setPublishingText(false);
    }
  };

  const photoLimitMsg = session?.nextAvailableAt
    ? `You can post another photo in ${formatWaitDuration(session.nextAvailableAt)}.`
    : 'You have reached your daily photo upload limit.';

  const textLimitMsg = session?.nextTextAvailableAt
    ? `You can publish another text post in ${formatWaitDuration(session.nextTextAvailableAt)}.`
    : 'You have reached your daily text post limit (5/day).';

  const reelLimitMsg = session?.nextReelAvailableAt
    ? `You can submit more Reels in ${formatWaitDuration(session.nextReelAvailableAt)}.`
    : 'You have reached your daily Reel upload limit (100/day).';

  const handleSelectMode = (nextMode: ComposeMode) => {
    haptics.light();
    setMode(nextMode);
    if (nextMode === 'photo' && !canPostPhoto) {
      void alert({
        title: 'Daily photo limit reached',
        message: photoLimitMsg,
      });
    } else if (nextMode === 'text' && !canPostText) {
      void alert({
        title: 'Daily text limit reached',
        message: textLimitMsg,
      });
    } else if (nextMode === 'reel' && !canPostReel) {
      void alert({
        title: 'Daily Reel limit reached',
        message: reelLimitMsg,
      });
    }
  };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <m.div
          role="dialog"
          aria-modal="true"
          aria-label="Create post"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 880,
            background: 'var(--bg-soft)',
            color: 'var(--ink)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFileChange(e)}
            style={{ display: 'none' }}
          />

          {/* Full-screen page header */}
          <header
            style={{
              paddingTop: 'calc(10px + var(--sat))',
              paddingInline: '12px 16px',
              paddingBottom: '10px',
              background: 'var(--surface)',
              borderBottom: '1px solid var(--stroke)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <IconButton
                icon="arrow-left"
                label="Back"
                onClick={() => void handleCloseRequest()}
              />
              <h1 style={{ fontSize: '18px', fontWeight: 800 }}>Create post</h1>
            </div>
          </header>

          {/* Main page content filling screen cleanly */}
          <div
            className="no-scrollbar"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '14px 16px',
              paddingBottom: 'calc(20px + var(--sab))',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                maxWidth: '580px',
                width: '100%',
                marginInline: 'auto',
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              {/* Mode selector: Text vs Photo vs Reel */}
              <div
                role="tablist"
                aria-label="Post type"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: '6px',
                  padding: '4px',
                  borderRadius: '14px',
                  background: 'var(--surface)',
                  border: '1px solid var(--stroke)',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'text'}
                  onClick={() => handleSelectMode('text')}
                  style={{
                    minHeight: '42px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                    background: mode === 'text' ? 'var(--emerald-soft)' : 'transparent',
                    color: mode === 'text' ? 'var(--emerald-deep)' : 'var(--text-dim)',
                  }}
                >
                  <Icon name="edit" size={15} />
                  <span>Text ({remainingTextToday}/{dailyTextLimit})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'photo'}
                  onClick={() => handleSelectMode('photo')}
                  style={{
                    minHeight: '42px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                    background: mode === 'photo' ? 'var(--emerald-soft)' : 'transparent',
                    color: mode === 'photo' ? 'var(--emerald-deep)' : 'var(--text-dim)',
                  }}
                >
                  <Icon name="image" size={15} />
                  <span>Photo ({remainingPhotoToday}/{dailyPhotoLimit})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'reel'}
                  onClick={() => handleSelectMode('reel')}
                  style={{
                    minHeight: '42px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                    background: mode === 'reel' ? 'var(--emerald-soft)' : 'transparent',
                    color: mode === 'reel' ? 'var(--emerald-deep)' : 'var(--text-dim)',
                  }}
                >
                  <Icon name="reels" size={15} />
                  <span>Reel ({remainingReelsToday}/{dailyReelLimit})</span>
                </button>
              </div>

              {mode === 'text' ? (
                !canPostText ? (
                  <div
                    className="mt-card"
                    style={{
                      padding: '24px 20px',
                      textAlign: 'center',
                      gap: '8px',
                    }}
                  >
                    <Icon name="alert" size={28} style={{ color: 'var(--warning)', marginInline: 'auto' }} />
                    <p style={{ fontWeight: 700, fontSize: '15px' }}>Daily text limit reached</p>
                    <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>{textLimitMsg}</p>
                  </div>
                ) : (
                  <TextPostComposer
                    submitting={publishingText}
                    onDirtyChange={setTextDirty}
                    onPublish={(payload) => void handlePublishTextPost(payload)}
                  />
                )
              ) : mode === 'reel' ? (
                !canPostReel ? (
                  <div
                    className="mt-card"
                    style={{
                      padding: '24px 20px',
                      textAlign: 'center',
                      gap: '8px',
                    }}
                  >
                    <Icon name="alert" size={28} style={{ color: 'var(--warning)', marginInline: 'auto' }} />
                    <p style={{ fontWeight: 700, fontSize: '15px' }}>Daily Reel limit reached</p>
                    <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>{reelLimitMsg}</p>
                  </div>
                ) : (
                  <ReelPostComposer
                    remainingToday={remainingReelsToday}
                    dailyLimit={dailyReelLimit}
                    isStaff={isStaff}
                    onDirtyChange={setReelDirty}
                    onSubmitted={(count, status) => {
                      consumeLocalReelQuota(count);
                      void refreshSession().catch(() => {});
                      setReelDirty(false);
                      haptics.success();
                      onClose();
                      toast({
                        message:
                          status === 'approved'
                            ? `${count} Short${count === 1 ? '' : 's'} published to Reels!`
                            : `${count} Short${count === 1 ? '' : 's'} submitted for approval.`,
                        tone: 'success',
                      });
                    }}
                  />
                )
              ) : !canPostPhoto ? (
                <div
                  className="mt-card"
                  style={{
                    padding: '24px 20px',
                    textAlign: 'center',
                    gap: '8px',
                  }}
                >
                  <Icon name="alert" size={28} style={{ color: 'var(--warning)', marginInline: 'auto' }} />
                  <p style={{ fontWeight: 700, fontSize: '15px' }}>Daily photo limit reached</p>
                  <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>{photoLimitMsg}</p>
                </div>
              ) : (
                <div className="mt-card" style={{ gap: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Chip tone="emerald">
                      {`${remainingPhotoToday} of ${dailyPhotoLimit} photos left today`}
                    </Chip>
                    {compressed ? (
                      <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>
                        {Math.round(compressed.bytes / 1024)} KB · {compressed.width}×{compressed.height}
                      </span>
                    ) : null}
                  </div>

                  {step === 'pick' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <button
                        type="button"
                        disabled={compressing}
                        onClick={() => void pickWithCapacitor(CameraSource.Photos)}
                        style={{
                          minHeight: '152px',
                          borderRadius: 'var(--r-card)',
                          background: 'var(--surface-tint)',
                          border: '1px solid var(--stroke)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '10px',
                          padding: '16px',
                        }}
                      >
                        <span
                          style={{
                            width: '48px',
                            height: '48px',
                            borderRadius: '999px',
                            background: 'var(--mint)',
                            color: 'var(--emerald-deep)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="image" size={24} />
                        </span>
                        <span style={{ fontWeight: 700, fontSize: '15px' }}>Photo library</span>
                      </button>

                      <button
                        type="button"
                        disabled={compressing}
                        onClick={() => void pickWithCapacitor(CameraSource.Camera)}
                        style={{
                          minHeight: '152px',
                          borderRadius: 'var(--r-card)',
                          background: 'var(--surface-tint)',
                          border: '1px solid var(--stroke)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '10px',
                          padding: '16px',
                        }}
                      >
                        <span
                          style={{
                            width: '48px',
                            height: '48px',
                            borderRadius: '999px',
                            background: 'var(--mint)',
                            color: 'var(--emerald-deep)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="camera" size={24} />
                        </span>
                        <span style={{ fontWeight: 700, fontSize: '15px' }}>Camera</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {previewUrl ? (
                        <div
                          style={{
                            position: 'relative',
                            borderRadius: 'var(--r-card)',
                            overflow: 'hidden',
                            border: '1.5px solid #161c19',
                            background: 'var(--surface-tint)',
                            maxHeight: '42dvh',
                          }}
                        >
                          <img
                            src={previewUrl}
                            alt="Selected upload preview"
                            style={{
                              width: '100%',
                              maxHeight: '42dvh',
                              objectFit: 'contain',
                              display: 'block',
                            }}
                          />
                        </div>
                      ) : null}

                      <div className="mt-field">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <label htmlFor="mt-caption-input" className="mt-field__label">
                            Caption (optional)
                          </label>
                          <span
                            style={{
                              fontSize: '12px',
                              fontWeight: 600,
                              color: lengthError || hashtagError ? 'var(--danger)' : 'var(--text-dim)',
                            }}
                          >
                            {caption.length}/{MAX_CAPTION_LENGTH}
                          </span>
                        </div>
                        <textarea
                          id="mt-caption-input"
                          rows={3}
                          value={caption}
                          onChange={(e) => setCaption(e.target.value)}
                          placeholder="Write a short note (no hashtags)…"
                          className={['mt-input', captionError ? 'mt-input--error' : ''].join(' ')}
                          style={{ resize: 'none', minHeight: '88px' }}
                        />
                        {captionError ? (
                          <span role="alert" className="mt-field__error">
                            {captionError}
                          </span>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', gap: '10px' }}>
                        <Button variant="secondary" onClick={resetPhotoForm}>
                          Change photo
                        </Button>
                        <Button
                          variant="primary"
                          fullWidth
                          disabled={!compressed || Boolean(captionError)}
                          onClick={handlePhotoPost}
                        >
                          Post
                        </Button>
                      </div>
                    </>
                  )}

                  {compressing ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        fontSize: '14px',
                        color: 'var(--text-dim)',
                      }}
                    >
                      <span className="mt-spinner" />
                      <span>Optimizing photo under 200 KB…</span>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
