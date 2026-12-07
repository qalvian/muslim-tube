import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { addMockPost, MOCK_USER_PROFILE } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { haptics } from '@/lib/haptics';
import { useDialog } from '@/overlays';
import { useAuth } from '@/features/auth/authContext';
import { performSignedPostUpload } from './cloudinaryUpload';
import { UploadContext, type OptimisticUploadItem, type UploadContextValue } from './uploadContext';

interface InternalTask {
  localId: string;
  blob: Blob;
  previewUrl: string;
  caption: string;
  width: number;
  height: number;
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const { user, profile, session, consumeLocalUploadQuota, refreshSession } = useAuth();
  const { confirm, toast } = useDialog();

  const [items, setItems] = useState<OptimisticUploadItem[]>([]);
  const [onPostCreatedVersion, setOnPostCreatedVersion] = useState(0);
  const queueRef = useRef<InternalTask[]>([]);
  const tasksByIdRef = useRef<Map<string, InternalTask>>(new Map());
  const processingRef = useRef(false);

  const discardUpload = useCallback((localId: string) => {
    setItems((prev) => {
      const found = prev.find((i) => i.localId === localId);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
    tasksByIdRef.current.delete(localId);
  }, []);

  const runQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;

    const processNext = async (): Promise<void> => {
      const task = queueRef.current.shift();
      if (!task) {
        processingRef.current = false;
        return;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.localId === task.localId
            ? { ...item, status: 'uploading', progress: 5, errorMessage: undefined }
            : item,
        ),
      );

      try {
        const result = await performSignedPostUpload({
          blob: task.blob,
          caption: task.caption,
          onProgress: (progress) => {
            setItems((prev) =>
              prev.map((item) => (item.localId === task.localId ? { ...item, progress } : item)),
            );
          },
        });

        if (isDevPreviewEnabled()) {
          addMockPost({
            id: result.id,
            authorId: user?.uid ?? MOCK_USER_PROFILE.uid,
            authorName: profile?.name ?? MOCK_USER_PROFILE.name,
            authorPhoto: profile?.photoURL ?? null,
            caption: task.caption,
            imageUrl: task.previewUrl,
            publicId: result.publicId,
            width: task.width,
            height: task.height,
            bytes: task.blob.size,
            status: session?.role === 'admin' || session?.role === 'superadmin' ? 'approved' : 'pending',
            createdAt: result.createdAt,
          });
        } else {
          URL.revokeObjectURL(task.previewUrl);
        }

        setItems((prev) => prev.filter((item) => item.localId !== task.localId));
        tasksByIdRef.current.delete(task.localId);
        consumeLocalUploadQuota();
        void refreshSession().catch(() => {});
        setOnPostCreatedVersion((v) => v + 1);
        haptics.success();

        const isStaff = session?.role === 'admin' || session?.role === 'superadmin';
        toast({
          message: isStaff ? 'Posted to Home' : 'Posted. It will appear after approval.',
          tone: 'success',
        });
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Upload failed. Check your connection.';
        setItems((prev) =>
          prev.map((item) =>
            item.localId === task.localId
              ? { ...item, status: 'error', errorMessage }
              : item,
          ),
        );
        haptics.error();

        const retry = await confirm({
          title: 'Upload failed',
          message: errorMessage,
          confirmText: 'Retry',
          cancelText: 'Discard',
        });

        if (retry) {
          queueRef.current.unshift(task);
        } else {
          discardUpload(task.localId);
        }
      }

      await processNext();
    };

    await processNext();
  }, [
    confirm,
    consumeLocalUploadQuota,
    discardUpload,
    profile?.name,
    profile?.photoURL,
    refreshSession,
    session?.role,
    toast,
    user?.uid,
  ]);

  const enqueueUpload = useCallback(
    (params: {
      blob: Blob;
      previewUrl: string;
      caption: string;
      width: number;
      height: number;
    }) => {
      const localId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const task: InternalTask = { localId, ...params };
      tasksByIdRef.current.set(localId, task);
      queueRef.current.push(task);
      setItems((prev) => [
        {
          localId,
          previewUrl: params.previewUrl,
          caption: params.caption,
          width: params.width,
          height: params.height,
          progress: 2,
          status: 'uploading',
        },
        ...prev,
      ]);
      void runQueue();
    },
    [runQueue],
  );

  const retryUpload = useCallback(
    (localId: string) => {
      const task = tasksByIdRef.current.get(localId);
      if (!task) return;
      queueRef.current.push(task);
      void runQueue();
    },
    [runQueue],
  );

  const notifyPostCreated = useCallback(() => {
    setOnPostCreatedVersion((v) => v + 1);
  }, []);

  const value = useMemo<UploadContextValue>(
    () => ({
      items,
      enqueueUpload,
      retryUpload,
      discardUpload,
      notifyPostCreated,
      onPostCreatedVersion,
    }),
    [items, enqueueUpload, retryUpload, discardUpload, notifyPostCreated, onPostCreatedVersion],
  );

  return <UploadContext.Provider value={value}>{children}</UploadContext.Provider>;
}
