import type { ReactNode } from 'react';
import { Logo } from '../components/AppShell';
import pattern from '../assets/sign-in-pattern.svg';

/** The sign-in pages (log in, sign up, passwords, start): the logo top left, the form in the middle of the screen, on wide ones a moving pattern of the logo in triangles in the bottom corners. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-primary px-4 py-6 sm:px-12 sm:py-8">
      {['left-0 object-left-bottom [mask-image:linear-gradient(to_bottom_left,transparent_50%,black_60%)]', 'right-0 object-right-bottom [mask-image:linear-gradient(to_bottom_right,transparent_50%,black_60%)]'].map((corner) => (
        <div key={corner} className={`pointer-events-none absolute bottom-0 hidden h-[70%] w-[42%] lg:block ${corner}`}>
          <img src={pattern} alt="" className="size-full object-cover [object-position:inherit] dark:opacity-60" />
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
