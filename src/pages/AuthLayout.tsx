import type { ReactNode } from 'react';
import { Logo } from '../components/AppShell';
import pattern from '../assets/sign-in-pattern.svg';

/** The sign-in pages (log in, sign up, passwords, start): the logo top left, the form in the middle of the screen, on wide ones a moving pattern of the logo beside it. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-primary px-4 py-6 sm:px-12 sm:py-8">
      <img src={pattern} alt="" className="pointer-events-none absolute top-20 bottom-0 left-0 hidden h-[calc(100%-5rem)] w-[calc(50%-13rem)] mask-t-from-85% mask-r-from-40% object-cover object-left lg:block dark:opacity-60" />
      <Logo />
      <main className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-90 py-12">
          <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">{title}</h1>
          <p className="mt-2 text-md text-tertiary">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
