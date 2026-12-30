import type { ReactNode } from 'react';
import { Logo } from '../components/AppShell';
import pattern from '../assets/sign-in-pattern.svg';

/** The sign-in pages (log in, sign up, passwords, start): the logo top left, the form in the middle of the screen, on wide ones a moving pattern of the logo in the bottom corners and between them. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-primary px-4 py-6 sm:px-12 sm:py-8">
      {[
        'left-0 h-[90%] w-1/2 object-left-bottom [mask-image:linear-gradient(to_bottom_left,transparent_50%,black_85%)]',
        'right-0 h-[90%] w-1/2 object-right-bottom [mask-image:linear-gradient(to_bottom_right,transparent_50%,black_85%)]',
        'left-[28%] h-[20%] w-[44%] object-bottom [mask-image:radial-gradient(50%_100%_at_bottom,black_20%,transparent)]',
      ].map((place) => (
        <img key={place} src={pattern} alt="" className={`pointer-events-none absolute bottom-0 hidden object-cover lg:block dark:opacity-60 ${place}`} />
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
