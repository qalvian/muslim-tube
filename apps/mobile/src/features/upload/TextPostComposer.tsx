import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_TEXT_POST_LENGTH,
  resolveParagraphDir,
  type RichParagraph,
  type RichTextRun,
  type TextDirection,
} from '@muslimtube/shared';
import { Button } from '@/design/components';
import { haptics } from '@/lib/haptics';

interface TextPostComposerProps {
  disabled?: boolean;
  submitting?: boolean;
  onPublish: (payload: { textBlocks: RichParagraph[]; textDirection: TextDirection }) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface FormatFlags {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  highlight: boolean;
}

function isHighlightedColor(bg: string): boolean {
  if (!bg) return false;
  const lower = bg.replace(/\s+/g, '').toLowerCase();
  return (
    lower !== 'transparent' &&
    lower !== 'rgba(0,0,0,0)' &&
    lower !== 'inherit' &&
    lower !== 'initial' &&
    lower !== 'rgb(255,255,255)'
  );
}

function mergeAdjacentRuns(runs: RichTextRun[]): RichTextRun[] {
  const merged: RichTextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.underline) === Boolean(run.underline) &&
      Boolean(prev.highlight) === Boolean(run.highlight)
    ) {
      prev.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

function extractRunsFromNode(node: Node, inherited: FormatFlags, into: RichTextRun[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = (node.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
    if (val.length > 0) {
      into.push({
        text: val,
        ...(inherited.bold ? { bold: true } : {}),
        ...(inherited.italic ? { italic: true } : {}),
        ...(inherited.underline ? { underline: true } : {}),
        ...(inherited.highlight ? { highlight: true } : {}),
      });
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'BR') {
    into.push({ text: '\n' });
    return;
  }

  const nextFlags: FormatFlags = {
    bold:
      inherited.bold ||
      tag === 'B' ||
      tag === 'STRONG' ||
      el.style.fontWeight === 'bold' ||
      Number.parseInt(el.style.fontWeight || '0', 10) >= 600,
    italic: inherited.italic || tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic',
    underline:
      inherited.underline || tag === 'U' || el.style.textDecoration.toLowerCase().includes('underline'),
    highlight:
      inherited.highlight ||
      tag === 'MARK' ||
      el.dataset.mtHl === '1' ||
      isHighlightedColor(el.style.backgroundColor),
  };

  for (const child of Array.from(el.childNodes)) {
    extractRunsFromNode(child, nextFlags, into);
  }
}

function createHighlightMark(): HTMLElement {
  const mark = document.createElement('mark');
  mark.dataset.mtHl = '1';
  mark.style.backgroundColor = '#fef08a';
  mark.style.color = '#101915';
  mark.style.borderRadius = '3px';
  mark.style.padding = '0 2px';
  return mark;
}

function findHighlightAncestor(node: Node | null, root: HTMLElement): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE) {
      const el = curr as HTMLElement;
      if (
        el.tagName.toUpperCase() === 'MARK' ||
        el.dataset.mtHl === '1' ||
        isHighlightedColor(el.style.backgroundColor)
      ) {
        return el;
      }
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapElement(el: HTMLElement) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function collectSelectedTextNodes(range: Range, root: HTMLElement): Text[] {
  const result: Text[] = [];
  if (range.collapsed) return result;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const tn = current as Text;
    if (tn.length > 0 && range.intersectsNode(tn)) {
      result.push(tn);
    }
    current = walker.nextNode();
  }
  return result;
}

function splitRangeBoundaries(range: Range): Range {
  const next = range.cloneRange();
  if (next.endContainer.nodeType === Node.TEXT_NODE) {
    const endText = next.endContainer as Text;
    if (next.endOffset > 0 && next.endOffset < endText.length) {
      endText.splitText(next.endOffset);
    }
  }
  if (next.startContainer.nodeType === Node.TEXT_NODE) {
    const startText = next.startContainer as Text;
    if (next.startOffset > 0 && next.startOffset < startText.length) {
      const rightPart = startText.splitText(next.startOffset);
      const wasSameNode = next.startContainer === next.endContainer;
      const oldEndOffset = next.endOffset - next.startOffset;
      next.setStart(rightPart, 0);
      if (wasSameNode) {
        next.setEnd(rightPart, oldEndOffset);
      }
    }
  }
  return next;
}

function applyHighlightToggle(root: HTMLElement, sel: Selection): boolean {
  if (sel.rangeCount === 0 || !root.contains(sel.anchorNode)) {
    const endRange = document.createRange();
    endRange.selectNodeContents(root);
    endRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(endRange);
  }

  let range = sel.getRangeAt(0);

  if (range.collapsed) {
    const existingMark = findHighlightAncestor(range.startContainer, root);
    if (existingMark && existingMark.parentNode) {
      const parent = existingMark.parentNode;
      const afterRange = document.createRange();
      afterRange.setStart(range.startContainer, range.startOffset);
      afterRange.setEnd(existingMark, existingMark.childNodes.length);
      const afterFrag = afterRange.extractContents();

      const afterText = (afterFrag.textContent ?? '').replace(/\u200b/g, '');
      if (afterText.length > 0) {
        const afterMark = createHighlightMark();
        afterMark.appendChild(afterFrag);
        parent.insertBefore(afterMark, existingMark.nextSibling);
      }

      const remainingText = (existingMark.textContent ?? '').replace(/\u200b/g, '');
      const zwsp = document.createTextNode('\u200b');
      if (remainingText.length === 0) {
        parent.insertBefore(zwsp, existingMark);
        parent.removeChild(existingMark);
      } else {
        parent.insertBefore(zwsp, existingMark.nextSibling);
      }

      const caret = document.createRange();
      caret.setStart(zwsp, 1);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);
      return false;
    }

    const mark = createHighlightMark();
    const zwsp = document.createTextNode('\u200b');
    mark.appendChild(zwsp);
    range.insertNode(mark);

    const caret = document.createRange();
    caret.setStart(zwsp, 1);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    return true;
  }

  range = splitRangeBoundaries(range);
  const textNodes = collectSelectedTextNodes(range, root).filter(
    (tn) => tn.data.replace(/\u200b/g, '').length > 0,
  );
  if (textNodes.length === 0) return false;

  const allHighlighted = textNodes.every((tn) => findHighlightAncestor(tn, root) !== null);

  if (allHighlighted) {
    const marksToSplit = new Map<HTMLElement, Text[]>();
    for (const tn of textNodes) {
      const hl = findHighlightAncestor(tn, root);
      if (hl) {
        const list = marksToSplit.get(hl) ?? [];
        list.push(tn);
        marksToSplit.set(hl, list);
      }
    }

    for (const [hl, nodes] of marksToSplit.entries()) {
      const parent = hl.parentNode;
      if (!parent) continue;
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];

      const afterRange = document.createRange();
      afterRange.setStartAfter(lastNode);
      afterRange.setEnd(hl, hl.childNodes.length);
      const afterFrag = afterRange.extractContents();

      const beforeRange = document.createRange();
      beforeRange.setStart(hl, 0);
      beforeRange.setEndBefore(firstNode);
      const beforeFrag = beforeRange.extractContents();

      if ((beforeFrag.textContent ?? '').replace(/\u200b/g, '').length > 0) {
        const beforeMark = createHighlightMark();
        beforeMark.appendChild(beforeFrag);
        parent.insertBefore(beforeMark, hl);
      }
      if ((afterFrag.textContent ?? '').replace(/\u200b/g, '').length > 0) {
        const afterMark = createHighlightMark();
        afterMark.appendChild(afterFrag);
        parent.insertBefore(afterMark, hl.nextSibling);
      }
      unwrapElement(hl);
    }

    const first = textNodes[0];
    const last = textNodes[textNodes.length - 1];
    const restored = document.createRange();
    restored.setStart(first, 0);
    restored.setEnd(last, last.length);
    sel.removeAllRanges();
    sel.addRange(restored);
    return false;
  }

  for (const tn of textNodes) {
    if (!findHighlightAncestor(tn, root) && tn.parentNode) {
      const mark = createHighlightMark();
      tn.parentNode.insertBefore(mark, tn);
      mark.appendChild(tn);
    }
  }

  const first = textNodes[0];
  const last = textNodes[textNodes.length - 1];
  const restored = document.createRange();
  restored.setStart(first, 0);
  restored.setEnd(last, last.length);
  sel.removeAllRanges();
  sel.addRange(restored);
  return true;
}

function serializeEditor(root: HTMLElement, defaultDir: TextDirection): RichParagraph[] {
  const paragraphs: RichParagraph[] = [];
  let inlineRuns: RichTextRun[] = [];

  const flushInline = () => {
    if (inlineRuns.length === 0) return;
    const rawText = inlineRuns.map((r) => r.text).join('');
    // Split on explicit newlines created by <br> or soft breaks
    if (rawText.includes('\n')) {
      let currentRuns: RichTextRun[] = [];
      for (const run of inlineRuns) {
        const parts = run.text.split('\n');
        parts.forEach((part, idx) => {
          if (part.length > 0) {
            currentRuns.push({ ...run, text: part });
          }
          if (idx < parts.length - 1) {
            const cleanRuns = mergeAdjacentRuns(currentRuns);
            if (cleanRuns.length > 0) {
              const pText = cleanRuns.map((r) => r.text).join('');
              paragraphs.push({ dir: resolveParagraphDir(pText, defaultDir), runs: cleanRuns });
            }
            currentRuns = [];
          }
        });
      }
      const tail = mergeAdjacentRuns(currentRuns);
      if (tail.length > 0) {
        const pText = tail.map((r) => r.text).join('');
        paragraphs.push({ dir: resolveParagraphDir(pText, defaultDir), runs: tail });
      }
    } else {
      const cleanRuns = mergeAdjacentRuns(inlineRuns);
      if (cleanRuns.length > 0) {
        const pText = cleanRuns.map((r) => r.text).join('');
        paragraphs.push({ dir: resolveParagraphDir(pText, defaultDir), runs: cleanRuns });
      }
    }
    inlineRuns = [];
  };

  const baseFlags: FormatFlags = { bold: false, italic: false, underline: false, highlight: false };
  const blockTags = new Set(['DIV', 'P', 'SECTION', 'BLOCKQUOTE', 'LI', 'H1', 'H2', 'H3', 'H4']);

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE && blockTags.has((child as HTMLElement).tagName.toUpperCase())) {
      flushInline();
      const runs: RichTextRun[] = [];
      extractRunsFromNode(child, baseFlags, runs);
      const merged = mergeAdjacentRuns(runs.filter((r) => r.text !== '\n'));
      const pText = merged.map((r) => r.text).join('');
      if (pText.length > 0) {
        paragraphs.push({
          dir: resolveParagraphDir(pText, defaultDir),
          runs: merged,
        });
      }
    } else {
      extractRunsFromNode(child, baseFlags, inlineRuns);
    }
  }
  flushInline();

  return paragraphs;
}

export function TextPostComposer({
  disabled = false,
  submitting = false,
  onPublish,
  onDirtyChange,
}: TextPostComposerProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [charCount, setCharCount] = useState(0);
  const [isEmpty, setIsEmpty] = useState(true);
  const [activeFormats, setActiveFormats] = useState<FormatFlags>({
    bold: false,
    italic: false,
    underline: false,
    highlight: false,
  });

  const syncStats = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const rawText = (el.innerText ?? '').replace(/\u200b/g, '').replace(/\r\n/g, '\n').trim();
    const len = rawText.length;
    setCharCount(len);
    setIsEmpty(len === 0);
    onDirtyChange?.(len > 0);
  }, [onDirtyChange]);

  const syncToolbarState = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    try {
      const bold = document.queryCommandState('bold');
      const italic = document.queryCommandState('italic');
      const underline = document.queryCommandState('underline');
      let highlight = false;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        if (sel.isCollapsed) {
          highlight = findHighlightAncestor(sel.anchorNode, el) !== null;
        } else {
          const nodes = collectSelectedTextNodes(sel.getRangeAt(0), el).filter(
            (tn) => tn.data.replace(/\u200b/g, '').length > 0,
          );
          highlight =
            nodes.length > 0 && nodes.every((tn) => findHighlightAncestor(tn, el) !== null);
        }
      }
      setActiveFormats({ bold, italic, underline, highlight });
    } catch {
      // ignore selection query failures
    }
  }, []);

  useEffect(() => {
    const onSel = () => syncToolbarState();
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [syncToolbarState]);

  const runFormatCommand = (cmd: 'bold' | 'italic' | 'underline' | 'highlight' | 'clear') => {
    const el = editorRef.current;
    if (!el || disabled) return;
    el.focus();
    haptics.light();

    if (cmd === 'clear') {
      document.execCommand('removeFormat');
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        const range = splitRangeBoundaries(sel.getRangeAt(0));
        const nodes = collectSelectedTextNodes(range, el);
        const marks = new Set<HTMLElement>();
        nodes.forEach((n) => {
          const hl = findHighlightAncestor(n, el);
          if (hl) marks.add(hl);
        });
        marks.forEach((m) => unwrapElement(m));
      }
      syncToolbarState();
      syncStats();
      return;
    }

    if (cmd === 'highlight') {
      const sel = window.getSelection();
      if (sel) {
        const isOn = applyHighlightToggle(el, sel);
        setActiveFormats((prev) => ({ ...prev, highlight: isOn }));
      }
      syncToolbarState();
      syncStats();
      return;
    }

    document.execCommand(cmd);
    syncToolbarState();
    syncStats();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (plain) {
      document.execCommand('insertText', false, plain);
      syncStats();
    }
  };

  const handleSubmit = () => {
    const el = editorRef.current;
    if (!el || disabled || submitting) return;
    const blocks = serializeEditor(el, 'auto');
    const totalChars = blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n').trim().length;
    if (totalChars === 0 || totalChars > MAX_TEXT_POST_LENGTH) return;
    onPublish({ textBlocks: blocks, textDirection: 'auto' });
  };

  const overLimit = charCount > MAX_TEXT_POST_LENGTH;
  const nearLimit = charCount >= MAX_TEXT_POST_LENGTH - 500;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minHeight: 0 }}>
      {/* Multi-script formatting toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          padding: '6px 8px',
          borderRadius: '12px',
          background: 'var(--surface-tint)',
          border: '1px solid var(--stroke)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            aria-label="Bold"
            aria-pressed={activeFormats.bold}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runFormatCommand('bold')}
            style={{
              minWidth: '38px',
              height: '36px',
              borderRadius: '9px',
              fontWeight: 800,
              fontSize: '15px',
              background: activeFormats.bold ? 'var(--ink)' : 'var(--surface)',
              color: activeFormats.bold ? '#ffffff' : 'var(--ink)',
              border: '1px solid var(--stroke)',
            }}
          >
            B
          </button>

          <button
            type="button"
            aria-label="Italic"
            aria-pressed={activeFormats.italic}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runFormatCommand('italic')}
            style={{
              minWidth: '38px',
              height: '36px',
              borderRadius: '9px',
              fontStyle: 'italic',
              fontWeight: 700,
              fontSize: '15px',
              fontFamily: 'Georgia, serif',
              background: activeFormats.italic ? 'var(--ink)' : 'var(--surface)',
              color: activeFormats.italic ? '#ffffff' : 'var(--ink)',
              border: '1px solid var(--stroke)',
            }}
          >
            I
          </button>

          <button
            type="button"
            aria-label="Underline"
            aria-pressed={activeFormats.underline}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runFormatCommand('underline')}
            style={{
              minWidth: '38px',
              height: '36px',
              borderRadius: '9px',
              textDecoration: 'underline',
              fontWeight: 700,
              fontSize: '15px',
              background: activeFormats.underline ? 'var(--ink)' : 'var(--surface)',
              color: activeFormats.underline ? '#ffffff' : 'var(--ink)',
              border: '1px solid var(--stroke)',
            }}
          >
            U
          </button>

          <button
            type="button"
            aria-label="Highlight text"
            aria-pressed={activeFormats.highlight}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runFormatCommand('highlight')}
            style={{
              height: '36px',
              paddingInline: '10px',
              borderRadius: '9px',
              fontWeight: 700,
              fontSize: '12.5px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              background: activeFormats.highlight ? '#fef08a' : 'var(--surface)',
              color: '#101915',
              border: activeFormats.highlight ? '1px solid #ca8a04' : '1px solid var(--stroke)',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '3px',
                background: '#fde047',
                border: '1px solid rgba(0,0,0,0.2)',
              }}
            />
            <span>Highlight</span>
          </button>

          <button
            type="button"
            aria-label="Clear formatting"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runFormatCommand('clear')}
            style={{
              height: '36px',
              paddingInline: '8px',
              borderRadius: '9px',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-dim)',
              background: 'transparent',
            }}
          >
            Clear
          </button>
        </div>
      </div>

      {/* Rich-text writing surface filling available page height */}
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: '240px' }}>
        {isEmpty ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '16px',
              insetInline: '16px',
              pointerEvents: 'none',
              fontSize: '15.5px',
              lineHeight: 1.7,
              color: 'var(--text-faint)',
            }}
          >
            Write your post… Select text or tap formatting tools before typing.
          </div>
        ) : null}

        <div
          ref={editorRef}
          contentEditable={!disabled && !submitting}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Post text content"
          dir="auto"
          onInput={() => {
            syncStats();
            syncToolbarState();
          }}
          onPaste={handlePaste}
          style={{
            flex: 1,
            minHeight: '240px',
            overflowY: 'auto',
            padding: '16px',
            borderRadius: '14px',
            border: overLimit ? '1.5px solid var(--danger)' : '1px solid var(--stroke-strong)',
            background: 'var(--surface)',
            fontFamily: 'var(--font-multi)',
            fontSize: '16px',
            lineHeight: 1.85,
            color: 'var(--ink)',
            outline: 'none',
            wordBreak: 'break-word',
            unicodeBidi: 'plaintext',
            textAlign: 'start',
          }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
        <span
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: overLimit ? 'var(--danger)' : nearLimit ? 'var(--warning)' : 'var(--text-dim)',
          }}
        >
          {charCount.toLocaleString()} / {MAX_TEXT_POST_LENGTH.toLocaleString()}
        </span>
      </div>

      <Button
        variant="primary"
        fullWidth
        loading={submitting}
        disabled={disabled || isEmpty || overLimit}
        onClick={handleSubmit}
      >
        Publish text post
      </Button>
    </div>
  );
}
