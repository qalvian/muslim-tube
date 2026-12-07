import {
  hasArabicScript,
  hasDevanagariScript,
  hasUrduSpecificChars,
  resolveParagraphDir,
  type RichParagraph,
  type TextDirection,
} from '@muslimtube/shared';

interface RichTextRendererProps {
  textBlocks?: RichParagraph[];
  textContent?: string;
  textDirection?: TextDirection;
  clamped?: boolean;
}

export function RichTextRenderer({
  textBlocks,
  textContent,
  textDirection = 'auto',
  clamped = false,
}: RichTextRendererProps) {
  const blocks: RichParagraph[] =
    textBlocks && textBlocks.length > 0
      ? textBlocks
      : (textContent ?? '')
          .split(/\r?\n/)
          .filter((line) => line.length > 0)
          .map((line) => ({ runs: [{ text: line }] }));

  if (blocks.length === 0) return null;

  return (
    <div className={['mt-rt-root', clamped ? 'mt-rt-root--clamped' : ''].filter(Boolean).join(' ')}>
      {blocks.map((block, bIdx) => {
        const plain = block.runs.map((r) => r.text).join('');
        const dir = resolveParagraphDir(plain, block.dir ?? textDirection);
        const isUrdu = hasUrduSpecificChars(plain);
        const isArabic = !isUrdu && hasArabicScript(plain);
        const isHindi = hasDevanagariScript(plain);

        const pClass = [
          'mt-rt-p',
          isUrdu ? 'mt-rt-p--urdu' : '',
          isArabic ? 'mt-rt-p--arabic' : '',
          isHindi ? 'mt-rt-p--hindi' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <p key={bIdx} dir={dir} className={pClass}>
            {block.runs.map((run, rIdx) => {
              let node: React.ReactNode = run.text;
              if (run.bold) node = <strong>{node}</strong>;
              if (run.italic) node = <em>{node}</em>;
              if (run.underline) node = <u className="mt-rt-underline">{node}</u>;
              if (run.highlight) node = <mark className="mt-rt-highlight">{node}</mark>;
              return <span key={rIdx}>{node}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}
