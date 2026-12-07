import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  MAX_CAPTION_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_ORIGINAL_BYTES,
  MAX_TEXT_POST_LENGTH,
  OFFICIAL_SUPERADMIN_NAME,
  extractPlainText,
  hasHashtag,
  resolveParagraphDir,
  type RichParagraph,
  type RichTextRun,
  type UploadSignResponse,
} from '@muslimtube/shared';
import { Button, Chip, Icon, IconButton } from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { adminApi } from '@/lib/api';
import { mockPosts } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useDialog } from '@/overlays';

const EDGE_STEPS = [1080, 900, 720, 600] as const;

interface BulkUploadItem {
  id: string;
  fileName: string;
  previewUrl: string;
  blob: Blob;
  width: number;
  height: number;
  caption: string;
  status: 'ready' | 'uploading' | 'done' | 'error';
  errorMsg?: string;
}

async function compressUnder200Kb(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error(`${file.name}: Original image must be under 10 MB.`);
  }
  const bitmap = await createImageBitmap(file);
  try {
    for (const edge of EDGE_STEPS) {
      const longest = Math.max(bitmap.width, bitmap.height);
      const scale = longest > edge ? edge / longest : 1;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(bitmap, 0, 0, w, h);

      for (let q = 0.82; q >= 0.449; q -= 0.06) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/webp', Number(q.toFixed(2))),
        );
        if (blob && blob.size <= MAX_IMAGE_BYTES) {
          return { blob, width: w, height: h };
        }
      }
    }
    throw new Error(`${file.name}: Could not compress under 200 KB.`);
  } finally {
    bitmap.close();
  }
}

function serializeEditorToBlocks(root: HTMLElement): RichParagraph[] {
  const paragraphs: RichParagraph[] = [];

  const collectRuns = (
    node: Node,
    flags: Omit<RichTextRun, 'text'>,
    out: RichTextRun[],
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent ?? '';
      if (txt) out.push({ text: txt, ...flags });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    const bg = el.style.backgroundColor || '';
    const nextFlags: Omit<RichTextRun, 'text'> = {
      ...flags,
      bold: flags.bold || tag === 'B' || tag === 'STRONG' || Number(el.style.fontWeight) >= 600,
      italic: flags.italic || tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic',
      underline:
        flags.underline ||
        tag === 'U' ||
        el.style.textDecoration.includes('underline') ||
        el.style.textDecorationLine.includes('underline'),
      highlight:
        flags.highlight ||
        tag === 'MARK' ||
        Boolean(bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'),
    };

    for (const child of Array.from(el.childNodes)) {
      if ((child as HTMLElement).tagName?.toUpperCase() === 'BR') {
        out.push({ text: '\n', ...nextFlags });
      } else {
        collectRuns(child, nextFlags, out);
      }
    }
  };

  const blocks = Array.from(root.childNodes);
  if (blocks.length === 0) return [];

  let currentInlineRuns: RichTextRun[] = [];
  const flushInline = () => {
    if (currentInlineRuns.length === 0) return;
    const plain = currentInlineRuns.map((r) => r.text).join('');
    paragraphs.push({
      dir: resolveParagraphDir(plain, 'auto'),
      runs: currentInlineRuns,
    });
    currentInlineRuns = [];
  };

  for (const node of blocks) {
    if (
      node.nodeType === Node.ELEMENT_NODE &&
      ['DIV', 'P', 'LI', 'BLOCKQUOTE'].includes((node as HTMLElement).tagName.toUpperCase())
    ) {
      flushInline();
      const runs: RichTextRun[] = [];
      collectRuns(node, {}, runs);
      const cleanRuns = runs.length > 0 ? runs : [{ text: '' }];
      const plain = cleanRuns.map((r) => r.text).join('');
      paragraphs.push({ dir: resolveParagraphDir(plain, 'auto'), runs: cleanRuns });
    } else if (
      node.nodeType === Node.ELEMENT_NODE &&
      (node as HTMLElement).tagName.toUpperCase() === 'BR'
    ) {
      flushInline();
    } else {
      collectRuns(node, {}, currentInlineRuns);
    }
  }
  flushInline();

  return paragraphs.filter((p) => p.runs.some((r) => r.text.length > 0));
}

export function StaffPostUploadSheet({
  open,
  onClose,
  onPublished,
}: {
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
}) {
  const { user } = useAdminAuth();
  const { alert, toast } = useDialog();
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<'photo' | 'text'>('photo');
  const [items, setItems] = useState<BulkUploadItem[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [textCharCount, setTextCharCount] = useState(0);

  if (!open) return null;

  const processFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    const imageFiles = fileList.filter((f) => /^image\/(jpeg|png|webp)$/i.test(f.type));
    if (imageFiles.length === 0) {
      await alert({
        title: 'Unsupported format',
        message: 'Please select JPG, PNG, or WebP images.',
      });
      return;
    }

    setPreparing(true);
    const added: BulkUploadItem[] = [];
    const errors: string[] = [];

    for (const file of imageFiles) {
      try {
        const res = await compressUnder200Kb(file);
        added.push({
          id: `bulk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          previewUrl: URL.createObjectURL(res.blob),
          blob: res.blob,
          width: res.width,
          height: res.height,
          caption: '',
          status: 'ready',
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to prepare ${file.name}`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    setPreparing(false);

    if (errors.length > 0) {
      await alert({
        title: 'Some images were skipped',
        message: errors.slice(0, 3).join('\n'),
      });
    }
  };

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    await processFiles(fileList);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const fileList = Array.from(e.dataTransfer.files ?? []);
    await processFiles(fileList);
  };

  const updateItem = (id: string, patch: Partial<BulkUploadItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
  };

  const publishableItems = items.filter(
    (it) => it.status !== 'done' && !hasHashtag(it.caption) && it.caption.length <= MAX_CAPTION_LENGTH,
  );
  const hasInvalidCaption = items.some(
    (it) => it.status !== 'done' && (hasHashtag(it.caption) || it.caption.length > MAX_CAPTION_LENGTH),
  );

  const uploadSingleItem = async (item: BulkUploadItem) => {
    const cleanCaption = item.caption.trim();
    if (isDevPreviewEnabled()) {
      await new Promise((r) => setTimeout(r, 120));
      mockPosts.unshift({
        id: `p-staff-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        postType: 'image',
        authorId: user?.uid || 'superadmin-demo',
        authorName: user?.role === 'superadmin' ? OFFICIAL_SUPERADMIN_NAME : user?.name || 'Staff',
        authorPhoto: null,
        authorRole: user?.role ?? 'superadmin',
        caption: cleanCaption,
        imageUrl: item.previewUrl,
        publicId: `muslimtube/posts/staff/${Date.now()}`,
        width: item.width,
        height: item.height,
        bytes: item.blob.size,
        status: 'approved',
        commentCount: 0,
        createdAt: Date.now(),
        approvedAt: Date.now(),
      });
      return;
    }

    const sign = await adminApi<UploadSignResponse>('/api/uploads/sign', { method: 'POST' });
    const form = new FormData();
    form.append('file', item.blob, 'upload.webp');
    form.append('api_key', sign.apiKey);
    form.append('timestamp', String(sign.timestamp));
    form.append('signature', sign.signature);
    form.append('folder', sign.folder);
    form.append('public_id', sign.publicId);
    form.append('transformation', sign.transformation);
    form.append('allowed_formats', sign.allowedFormats);

    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(sign.cloudName)}/image/upload`,
      { method: 'POST', body: form },
    );
    if (!uploadRes.ok) throw new Error('Cloudinary upload failed.');
    const uploaded = (await uploadRes.json()) as { public_id: string };
    await adminApi('/api/posts', {
      method: 'POST',
      body: { publicId: uploaded.public_id, caption: cleanCaption },
    });
  };

  const handlePublishAll = async () => {
    if (publishableItems.length === 0 || hasInvalidCaption) return;
    setUploading(true);
    let successCount = 0;

    for (const item of publishableItems) {
      updateItem(item.id, { status: 'uploading', errorMsg: undefined });
      try {
        await uploadSingleItem(item);
        updateItem(item.id, { status: 'done' });
        successCount += 1;
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          errorMsg: err instanceof Error ? err.message : 'Upload failed',
        });
      }
    }

    setUploading(false);
    if (successCount > 0) {
      onPublished();
      toast({
        message: `Published ${successCount} post${successCount === 1 ? '' : 's'} (auto-approved)`,
        tone: 'success',
      });
    }

    if (successCount === publishableItems.length) {
      if (!isDevPreviewEnabled()) {
        items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
      }
      setItems([]);
      onClose();
    }
  };

  const applyFormat = (cmd: 'bold' | 'italic' | 'underline' | 'highlight' | 'clear') => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    if (cmd === 'clear') {
      document.execCommand('removeFormat');
      return;
    }
    if (cmd === 'highlight') {
      document.execCommand('hiliteColor', false, '#fef08a');
      return;
    }
    document.execCommand(cmd);
  };

  const syncTextCount = () => {
    const el = editorRef.current;
    if (!el) {
      setTextCharCount(0);
      return;
    }
    const blocks = serializeEditorToBlocks(el);
    setTextCharCount(extractPlainText(blocks).length);
  };

  const handlePublishText = async () => {
    const el = editorRef.current;
    if (!el) return;
    const blocks = serializeEditorToBlocks(el);
    const plain = extractPlainText(blocks);
    if (!plain) {
      await alert({ title: 'Empty post', message: 'Write something before publishing.' });
      return;
    }
    if (plain.length > MAX_TEXT_POST_LENGTH) {
      await alert({
        title: 'Text too long',
        message: `Maximum length is ${MAX_TEXT_POST_LENGTH.toLocaleString()} characters.`,
      });
      return;
    }

    setUploading(true);
    try {
      if (isDevPreviewEnabled()) {
        mockPosts.unshift({
          id: `p-staff-txt-${Date.now()}`,
          postType: 'text',
          authorId: user?.uid || 'superadmin-demo',
          authorName: user?.role === 'superadmin' ? OFFICIAL_SUPERADMIN_NAME : user?.name || 'Staff',
          authorPhoto: null,
          authorRole: user?.role ?? 'superadmin',
          caption: plain.slice(0, 120),
          textContent: plain,
          textBlocks: blocks,
          textDirection: 'auto',
          imageUrl: '',
          publicId: '',
          width: 0,
          height: 0,
          bytes: 0,
          status: 'approved',
          commentCount: 0,
          createdAt: Date.now(),
          approvedAt: Date.now(),
        });
      } else {
        await adminApi('/api/posts/text', {
          method: 'POST',
          body: { textBlocks: blocks, textDirection: 'auto' },
        });
      }
      el.innerHTML = '';
      setTextCharCount(0);
      onPublished();
      toast({ message: 'Text post published (auto-approved)', tone: 'success' });
      onClose();
    } catch (err) {
      await alert({
        title: 'Publish failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleClose = () => {
    if (uploading) return;
    if (!isDevPreviewEnabled()) {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    }
    setItems([]);
    onClose();
  };

  return createPortal(
    <div
      className="adm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Create staff post"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="adm-modal-card">
        <div className="adm-modal-header">
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800 }}>Create Community Post</h2>
            <p style={{ fontSize: '12.5px', color: 'var(--text-dim)', marginTop: '2px' }}>
              {user?.role === 'superadmin'
                ? 'Publishes officially as MuslimTube with Gold badge (auto-approved).'
                : 'Publishes as verified Admin (auto-approved).'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="adm-tab-strip">
              <button
                type="button"
                className={`adm-tab-btn ${mode === 'photo' ? 'adm-tab-btn--active' : ''}`}
                onClick={() => setMode('photo')}
              >
                <Icon name="image" size={15} />
                Photos
              </button>
              <button
                type="button"
                className={`adm-tab-btn ${mode === 'text' ? 'adm-tab-btn--active' : ''}`}
                onClick={() => setMode('text')}
              >
                <Icon name="edit" size={15} />
                Text post
              </button>
            </div>
            <IconButton icon="close" label="Close composer" onClick={handleClose} />
          </div>
        </div>

        <div className="adm-modal-body">
          {mode === 'photo' ? (
            <>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleFiles(e)}
                style={{ display: 'none' }}
              />

              <div
                className={`adm-dropzone ${dragActive ? 'adm-dropzone--drag' : ''}`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => void handleDrop(e)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileRef.current?.click();
                  }
                }}
              >
                <Icon name="image" size={30} style={{ color: 'var(--emerald)' }} />
                <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--ink)' }}>
                  {preparing
                    ? 'Compressing selected images…'
                    : 'Drop images here or click to select photos'}
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-dim)', maxWidth: '420px' }}>
                  Select one or multiple JPG, PNG, or WebP photos. Automatically compressed under 200 KB each, with optional captions side-by-side.
                </p>
                {items.length > 0 ? <Chip tone="emerald">{items.length} queued</Chip> : null}
              </div>

              {items.length > 0 ? (
                <div className="adm-upload-grid">
                  {items.map((item) => {
                    const badTag = hasHashtag(item.caption);
                    const badLen = item.caption.length > MAX_CAPTION_LENGTH;
                    return (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          gap: '12px',
                          padding: '12px',
                          borderRadius: '16px',
                          border: '1px solid var(--stroke)',
                          background: 'var(--surface-tint)',
                          alignItems: 'flex-start',
                        }}
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.fileName}
                          style={{
                            width: '88px',
                            height: '88px',
                            borderRadius: '12px',
                            objectFit: 'cover',
                            flexShrink: 0,
                            border: '1px solid var(--stroke)',
                            background: '#fff',
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                            <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>
                              {Math.round(item.blob.size / 1024)} KB · {item.width}×{item.height}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Chip
                                tone={
                                  item.status === 'done'
                                    ? 'emerald'
                                    : item.status === 'error'
                                      ? 'danger'
                                      : item.status === 'uploading'
                                        ? 'warning'
                                        : 'neutral'
                                }
                              >
                                {item.status === 'done'
                                  ? 'Published'
                                  : item.status === 'error'
                                    ? 'Failed'
                                    : item.status === 'uploading'
                                      ? 'Uploading…'
                                      : 'Ready'}
                              </Chip>
                              {!uploading && item.status !== 'done' ? (
                                <IconButton
                                  icon="close"
                                  label={`Remove ${item.fileName}`}
                                  onClick={() => removeItem(item.id)}
                                />
                              ) : null}
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            value={item.caption}
                            disabled={uploading || item.status === 'done'}
                            onChange={(e) => updateItem(item.id, { caption: e.target.value })}
                            placeholder="Optional caption (no #hashtags)"
                            className={['mt-input', badTag || badLen ? 'mt-input--error' : ''].join(' ')}
                            style={{
                              minHeight: '58px',
                              padding: '8px 10px',
                              fontSize: '13px',
                              resize: 'vertical',
                            }}
                          />
                          {badTag ? (
                            <span className="mt-field__error">Hashtags (#) are not allowed.</span>
                          ) : badLen ? (
                            <span className="mt-field__error">
                              Max {MAX_CAPTION_LENGTH} characters.
                            </span>
                          ) : item.errorMsg ? (
                            <span className="mt-field__error">{item.errorMsg}</span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
                <Button variant="ghost" onClick={handleClose} disabled={uploading}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={uploading}
                  disabled={publishableItems.length === 0 || hasInvalidCaption}
                  onClick={() => void handlePublishAll()}
                >
                  {publishableItems.length > 1
                    ? `Publish all ${publishableItems.length} photos`
                    : 'Publish photo post'}
                </Button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                <Button size="sm" variant="secondary" onClick={() => applyFormat('bold')}>
                  <strong>B</strong>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => applyFormat('italic')}>
                  <em>I</em>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => applyFormat('underline')}>
                  <u>U</u>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => applyFormat('highlight')}>
                  Highlight
                </Button>
                <Button size="sm" variant="ghost" onClick={() => applyFormat('clear')}>
                  Clear format
                </Button>
                <span style={{ marginInlineStart: 'auto', fontSize: '12px', color: 'var(--text-dim)' }}>
                  {textCharCount.toLocaleString()} / {MAX_TEXT_POST_LENGTH.toLocaleString()} chars (Auto RTL/LTR)
                </span>
              </div>

              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                dir="auto"
                onInput={syncTextCount}
                aria-label="Write formatted text post"
                style={{
                  minHeight: '220px',
                  maxHeight: '42dvh',
                  overflowY: 'auto',
                  padding: '16px',
                  borderRadius: '16px',
                  border: '1px solid var(--stroke)',
                  background: '#ffffff',
                  fontSize: '15px',
                  lineHeight: 1.7,
                  outline: 'none',
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <Button variant="ghost" onClick={handleClose} disabled={uploading}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={uploading}
                  disabled={textCharCount === 0 || textCharCount > MAX_TEXT_POST_LENGTH}
                  onClick={() => void handlePublishText()}
                >
                  Publish text post
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
