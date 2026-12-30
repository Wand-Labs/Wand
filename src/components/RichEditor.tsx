import { useEffect, useId, useRef, useState, type FC } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold01, Dotpoints01, Eraser, Heading01, Heading02, Italic01, Link01, MessageTextSquare01, Strikethrough01, Underline01 } from '@untitledui/icons';
import { HintText } from '@/components/base/input/hint-text';
import { Label } from '@/components/base/input/label';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { t } from '@/i18n';
import { cx } from '@/utils/cx';
import { cleanHtml, htmlOf } from '../lib/richText';

/** execCommand's commands: a block one (formatBlock) turns back into a paragraph when it is on. */
const TOOLS: ({ label: string; command: string; block?: string; icon?: FC<{ className?: string }>; text?: string } | null)[] = [
  { label: 'Heading', command: 'formatBlock', block: 'h2', icon: Heading01 },
  { label: 'Subheading', command: 'formatBlock', block: 'h3', icon: Heading02 },
  null,
  { label: 'Bold', command: 'bold', icon: Bold01 },
  { label: 'Italic', command: 'italic', icon: Italic01 },
  { label: 'Underline', command: 'underline', icon: Underline01 },
  { label: 'Strikethrough', command: 'strikeThrough', icon: Strikethrough01 },
  null,
  { label: 'Bulleted list', command: 'insertUnorderedList', icon: Dotpoints01 },
  { label: 'Numbered list', command: 'insertOrderedList', text: '1.' },
  { label: 'Quote', command: 'formatBlock', block: 'blockquote', icon: MessageTextSquare01 },
  null,
  { label: 'Align left', command: 'justifyLeft', icon: AlignLeft },
  { label: 'Align center', command: 'justifyCenter', icon: AlignCenter },
  { label: 'Align right', command: 'justifyRight', icon: AlignRight },
  null,
  { label: 'Link', command: 'createLink', icon: Link01 },
  { label: 'Clear formatting', command: 'removeFormat', icon: Eraser },
];

const run = (command: string, value?: string) => document.execCommand(command, false, value);

/** The element of this name around the cursor, inside the editor. */
function around(editor: Element | null, name: string): Element | null {
  const node = window.getSelection()?.anchorNode;
  const el = (node instanceof Element ? node : node?.parentElement)?.closest(name);
  return el && editor?.contains(el) && el !== editor ? el : null;
}

/**
 * A text editor: headings, bold, italic, lists, quotes, alignment and links, kept as HTML (see
 * lib/richText). The browser's own editing does the work, so undo, spelling and the usual keys
 * (Ctrl+B, I, U, Z) are its own; what is pasted keeps only the formatting the editor has.
 *
 * In a line's cell (compact) the buttons show while it is being written in.
 */
export function RichEditor({
  label,
  labelTooltip,
  'aria-label': ariaLabel,
  hint,
  isRequired,
  isInvalid,
  isDisabled,
  compact,
  value,
  onChange,
  onBlur,
}: {
  label?: string;
  labelTooltip?: string;
  'aria-label'?: string;
  hint?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
  isDisabled?: boolean;
  compact?: boolean;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  const id = useId();
  const editor = useRef<HTMLDivElement>(null);
  /** What the editor shows, as its value: only another value redraws it, which would lose the cursor. */
  const drawn = useRef<string | null>(null);
  const [on, setOn] = useState<Record<string, boolean>>({});
  /** The link being written, for the text selected when it was opened. */
  const [link, setLink] = useState<{ range: Range; url: string; has: boolean } | null>(null);

  useEffect(() => {
    if (!editor.current || value === drawn.current) return;
    editor.current.innerHTML = cleanHtml(value);
    drawn.current = value;
  }, [value]);

  useEffect(() => {
    const read = () => {
      const node = window.getSelection()?.anchorNode;
      if (!node || !editor.current?.contains(node)) return;
      setOn(Object.fromEntries(TOOLS.flatMap((tool) => (tool ? [[tool.label, tool.block ? !!around(editor.current, tool.block) : tool.command === 'createLink' ? !!around(editor.current, 'a') : document.queryCommandState(tool.command)]] : []))));
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, []);

  const changed = () => {
    const html = htmlOf(editor.current!);
    if (html === drawn.current) return;
    drawn.current = html;
    onChange(html);
  };

  const press = (tool: NonNullable<(typeof TOOLS)[number]>) => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !editor.current!.contains(selection.anchorNode)) {
      editor.current!.focus();
    }
    if (tool.command === 'createLink') {
      const inside = around(editor.current, 'a');
      if (inside) window.getSelection()!.selectAllChildren(inside);
      setLink({ range: window.getSelection()!.getRangeAt(0).cloneRange(), url: inside?.getAttribute('href') ?? '', has: !!inside });
      return;
    }
    if (tool.block) run('formatBlock', around(editor.current, tool.block) ? 'p' : tool.block);
    else run(tool.command);
    if (tool.command === 'removeFormat') run('formatBlock', 'p');
    changed();
  };

  const setAddress = (url: string) => {
    const { range } = link!;
    setLink(null);
    editor.current!.focus();
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const address = url.trim();
    // "example.com" is a web address; so is anything with a scheme that isn't a link's.
    const full = /^(https?:|mailto:|tel:)/i.test(address) ? address : /^[^\s@/]+@[^\s@]+$/.test(address) ? `mailto:${address}` : `https://${address}`;
    if (!address) run('unlink');
    else if (range.collapsed) run('insertHTML', cleanHtml(`<a href="${full.replace(/"/g, '%22')}">${address.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a>`));
    else run('createLink', full);
    changed();
  };

  return (
    <div className={cx('flex w-full flex-col gap-1.5', label && 'float-room')}>
      <div
        data-invalid={isInvalid || undefined}
        className={cx(
          'group/editor float-field w-full rounded-lg bg-primary shadow-xs ring-1 ring-inset focus-within:ring-2',
          isInvalid ? 'ring-error_subtle focus-within:ring-error' : 'ring-primary focus-within:ring-brand',
          isDisabled && 'bg-secondary',
        )}
      >
        {label && (
          <Label floating id={`${id}-label`} onClick={() => editor.current?.focus()} isRequired={!!isRequired} isInvalid={isInvalid} tooltip={labelTooltip}>
            {label}
          </Label>
        )}
        {!isDisabled && (
          <div role="toolbar" aria-label={t('Formatting')} aria-controls={id} className={cx('flex flex-wrap items-center gap-0.5 mx-0.5 border-b border-secondary px-1.5 pt-2.5 pb-1.5', compact && 'hidden pt-1.5 group-focus-within/editor:flex')}>
            {TOOLS.map((tool, i) =>
              tool ? (
                <button
                  key={tool.label}
                  type="button"
                  title={t(tool.label)}
                  aria-label={t(tool.label)}
                  aria-pressed={!!on[tool.label]}
                  // Keeps the text selected.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => press(tool)}
                  className={cx(
                    'flex size-7 items-center justify-center rounded-md outline-focus-ring focus-visible:outline-2',
                    on[tool.label] ? 'bg-active text-fg-secondary' : 'text-fg-quaternary hover:bg-primary_hover hover:text-fg-secondary',
                  )}
                >
                  {tool.icon ? <tool.icon className="size-4" aria-hidden="true" /> : <span className="text-sm font-semibold tabular-nums">{tool.text}</span>}
                </button>
              ) : (
                <span key={i} className="mx-1 h-4 w-px bg-border-secondary" aria-hidden="true" />
              ),
            )}
          </div>
        )}
        {link && (
          <div
            className="flex flex-wrap items-center gap-2 mx-0.5 border-b border-secondary px-1.5 py-2"
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== 'Escape') return;
              // Neither saves the form nor closes its window.
              e.preventDefault();
              e.stopPropagation();
              if (e.key === 'Enter') setAddress(link.url);
              else setLink(null);
            }}
          >
            <div className="min-w-40 flex-1">
              <Input size="sm" autoFocus aria-label={t('Link address')} placeholder="https://" value={link.url} onChange={(url) => setLink({ ...link, url })} />
            </div>
            <Button size="sm" color="secondary" onPress={() => setAddress(link.url)}>
              {t('Apply')}
            </Button>
            <Button size="sm" color="tertiary" onPress={() => (link.has ? setAddress('') : setLink(null))}>
              {link.has ? t('Remove link') : t('Cancel')}
            </Button>
          </div>
        )}
        <div
          ref={editor}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          aria-labelledby={label ? `${id}-label` : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          aria-required={isRequired || undefined}
          aria-invalid={isInvalid || undefined}
          aria-disabled={isDisabled || undefined}
          contentEditable={!isDisabled}
          suppressContentEditableWarning
          onFocus={() => run('defaultParagraphSeparator', 'p')}
          onInput={changed}
          onBlur={onBlur}
          onPaste={(e) => {
            const html = e.clipboardData.getData('text/html');
            if (!html) return;
            e.preventDefault();
            run('insertHTML', cleanHtml(html));
          }}
          className={cx('rich-text overflow-y-auto text-primary outline-none', compact ? 'max-h-60 min-h-9 px-3 py-2 text-sm' : 'max-h-[60vh] min-h-32 px-3.5 py-3 text-md')}
        />
      </div>
      {hint && (
        <HintText id={`${id}-hint`} isInvalid={isInvalid}>
          {hint}
        </HintText>
      )}
    </div>
  );
}
