import { HelpCircle } from '@untitledui/icons';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { cx } from '@/utils/cx';

/** A help icon showing text on hover or focus, for a heading or label that isn't a field's own (Label has one built in). Nothing without text. */
export function HelpTip({ text, className }: { text?: string | null; className?: string }) {
  if (!text) return null;
  return (
    <Tooltip title={text} placement="top">
      <TooltipTrigger aria-label={text} className={cx('ml-1 inline-flex cursor-pointer align-middle text-fg-quaternary transition duration-200 hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover', className)}>
        <HelpCircle className="size-4" />
      </TooltipTrigger>
    </Tooltip>
  );
}
