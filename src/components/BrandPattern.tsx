import pattern from '../assets/brand-pattern.svg';

/**
 * The moving pattern of the logo in the bottom corners of its (positioned) parent and between them; wide screens only.
 * `soft` where text can lie over it, `fixed` to stay in the window while the page scrolls.
 */
export function BrandPattern({ soft = false, fixed = false }: { soft?: boolean; fixed?: boolean }) {
  return [
    'left-0 h-[90%] w-1/2 object-left-bottom [mask-image:linear-gradient(to_bottom_left,transparent_50%,black_85%)]',
    'right-0 h-[90%] w-1/2 object-right-bottom [mask-image:linear-gradient(to_bottom_right,transparent_50%,black_85%)]',
    'left-[28%] h-[20%] w-[44%] object-bottom [mask-image:radial-gradient(50%_100%_at_bottom,black_20%,transparent)]',
  ].map((place) => (
    <img key={place} src={pattern} alt="" className={`pointer-events-none bottom-0 hidden object-cover lg:block ${soft ? 'opacity-40 dark:opacity-30' : 'dark:opacity-60'} ${fixed ? 'fixed' : 'absolute'} ${place}`} />
  ));
}
