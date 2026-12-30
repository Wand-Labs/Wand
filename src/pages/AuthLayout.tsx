import type { ReactNode } from 'react';
import { Logo } from '../components/AppShell';
import pattern from '../assets/sign-in-pattern.svg';

/** The sign-in pages (log in, sign up, passwords, start): the logo top left, the form in the middle of the screen, on wide ones a moving pattern of the logo in triangles in the bottom corners. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-primary px-4 py-6 sm:px-12 sm:py-8">
      {[
        { at: 'left-0 object-left-bottom', to: '[--to:to_bottom_left]' },
        { at: 'right-0 object-right-bottom', to: '[--to:to_bottom_right]' },
      ].map(({ at, to }) => (
        <div key={at} className={`pointer-events-none absolute bottom-0 hidden h-[90%] w-1/2 lg:block dark:opacity-60 ${at} ${to}`}>
          {/* Blurred along the slanted edge, sharp further in. */}
          <img src={pattern} alt="" className="absolute size-full object-cover [object-position:inherit] blur-[5px] [mask-image:linear-gradient(var(--to),transparent_50%,black_62%,black_68%,transparent_80%)]" />
          <img src={pattern} alt="" className="absolute size-full object-cover [object-position:inherit] [mask-image:linear-gradient(var(--to),transparent_64%,black_80%)]" />
        </div>
      ))}
      <Logo />
      <main className="relative flex flex-1 items-center justify-center">
        <div className="w-full max-w-90 py-12">
          <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">{title}</h1>
          <p className="mt-2 text-md text-tertiary">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
