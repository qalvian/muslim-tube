import { createContext, useContext } from 'react';

export interface OptimisticUploadItem {
  localId: string;
  previewUrl: string;
  caption: string;
  width: number;
  height: number;
  progress: number;
  status: 'uploading' | 'error';
  errorMessage?: string;
}

export interface UploadContextValue {
  items: OptimisticUploadItem[];
  enqueueUpload: (params: {
    blob: Blob;
    previewUrl: string;
    caption: string;
    width: number;
    height: number;
  }) => void;
  retryUpload: (localId: string) => void;
  discardUpload: (localId: string) => void;
  notifyPostCreated: () => void;
  onPostCreatedVersion: number;
}

export const UploadContext = createContext<UploadContextValue | null>(null);

export function useUploads(): UploadContextValue {
  const ctx = useContext(UploadContext);
  if (!ctx) {
    throw new Error('useUploads must be used inside UploadProvider');
  }
  return ctx;
}
