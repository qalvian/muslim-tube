import { useEffect, useRef } from 'react';

type BackHandler = () => void;

const backStack: Array<{ id: number; handler: BackHandler }> = [];
let nextHandlerId = 1;

export function registerBackHandler(handler: BackHandler): () => void {
  const id = nextHandlerId++;
  backStack.push({ id, handler });
  return () => {
    const idx = backStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) backStack.splice(idx, 1);
  };
}

export function dispatchTopBackHandler(): boolean {
  if (backStack.length === 0) return false;
  const top = backStack[backStack.length - 1];
  top.handler();
  return true;
}

/**
 * Registers an Android hardware back-button handler while `active` is true.
 * Handlers fire in LIFO order so the topmost drawer/viewer/sheet always closes first.
 */
export function useAndroidBackHandler(active: boolean, onBack: BackHandler): void {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!active) return;
    return registerBackHandler(() => onBackRef.current());
  }, [active]);
}
