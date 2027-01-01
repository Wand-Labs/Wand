import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/base/buttons/button';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { BrandPattern } from '../components/BrandPattern';
import { Logo, LogoMark } from '../components/AppShell';
import { setLocale, t, useLocale } from '@/i18n';
import assetRegister from '../assets/landing/asset-register.png';
import assetForm from '../assets/landing/asset-form.png';
import metasList from '../assets/landing/metas.png';
import exchangeRates from '../assets/landing/exchange-rates.png';
import assetRegisterMn from '../assets/landing/asset-register-mn.png';
import exchangeRatesMn from '../assets/landing/exchange-rates-mn.png';
import './landing.css';

type Screen = 'form' | 'builder';

/** The screens the switcher shows: real captures of the app, each with what it shows. */
const SCREENS: Record<Screen, { src: string; alt: string; caption: string }> = {
  form: {
    src: assetForm,
    alt: 'The asset form with a numbered tag, lookups and required fields',
    caption: 'A form that numbers its records and checks required fields on save.',
  },
  builder: {
    src: metasList,
    alt: 'The list of metas: forms, grids, charts and pages to build from',
    caption: 'Every grid, form, chart and page, in one list you build from.',
  },
};

/**
 * The public front page for signed-out visitors at /: what Wand Studio is, shown in real screens
 * of the app, and the way in (create an account, or sign in). In the app's own tokens, so a
 * theme meta repaints it like every other screen.
 */
/** English or Mongolian, remembered for the next visit (and for after signing up). */
function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  return (
    <SlidingButtonGroup
      aria-label={t('Language')}
      className={className}
      value={locale === 'mn' ? 'mn' : 'en'}
      options={[
        { id: 'en', label: 'English' },
        { id: 'mn', label: 'Монгол' },
      ]}
      onChange={(code) => void setLocale(code)}
    />
  );
}

export default function LandingPage() {
  // Re-rendered in the new language when it changes.
  const locale = useLocale();
  const [screen, setScreen] = useState<Screen>('form');
  const shown = SCREENS[screen];
  // The app captured in the visitor's language where its screens translate.
  const mn = locale === 'mn';

  useEffect(() => {
    const before = document.title;
    document.title = `Wand Studio · ${t('Build the apps your company runs on')}`;
    return () => {
      document.title = before;
    };
  }, [locale]);

  return (
    <div className="landing bg-primary text-primary">
      <header className="landing-container flex h-18 items-center justify-between gap-4">
        <Link to="/" aria-label="Wand Studio" className="flex rounded-md outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2">
          {/* Phones: the mark alone, so the two actions fit beside it (as HomeHeader does). */}
          <span className="sm:hidden">
            <LogoMark />
          </span>
          <span className="hidden sm:inline-flex">
            <Logo />
          </span>
        </Link>
        <nav aria-label={t('Account')} className="flex items-center gap-2">
          <LanguageSwitch className="mr-2 hidden md:inline-flex" />
          <Button size="md" color="link-gray" href="/login">
            {t('Sign in')}
          </Button>
          <Button size="md" href="/register">
            {t('Create account')}
          </Button>
        </nav>
      </header>

      <main>
        {/* Stage: the head on five columns, the real asset register on seven. */}
        <section className="landing-hero landing-container">
          <div className="landing-hero-text">
            <h1 className="landing-display font-semibold text-primary">{t('Build the apps your company runs on')}</h1>
            <p className="mt-6 max-w-[34ch] text-xl text-tertiary">{t('Forms, grids, workflows and documents, set up in settings instead of code.')}</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button size="xl" href="/register">
                {t('Create account')}
              </Button>
              <Button size="xl" color="secondary" href="/login">
                {t('Sign in')}
              </Button>
            </div>
          </div>
          <figure className="landing-shot landing-hero-shot">
            <img src={mn ? assetRegisterMn : assetRegister} alt={t('The asset register grid with filters by category and location')} width={1440} height={900} fetchPriority="high" />
          </figure>
        </section>

        {/* Switcher: one area, three real screens. */}
        <section className="landing-section landing-container" aria-labelledby="landing-screens">
          <div className="landing-split-head">
            <h2 id="landing-screens" className="landing-section-head font-semibold text-primary">
              {t('Every screen is a setting')}
            </h2>
            <p className="text-lg text-tertiary">{t('Pick a table and its columns; the grid, form and filters follow.')}</p>
          </div>
          <SlidingButtonGroup
            aria-label={t('Screen to show')}
            className="mt-12"
            value={screen}
            options={[
              { id: 'form', label: t('Form') },
              { id: 'builder', label: t('Builder') },
            ]}
            onChange={(v) => setScreen(v as Screen)}
          />
          <figure className="landing-shot mt-6">
            <img key={screen} src={shown.src} alt={t(shown.alt)} width={1440} height={900} loading="lazy" />
            <figcaption className="landing-caption">{t(shown.caption)}</figcaption>
          </figure>
        </section>

        {/* Split: the exchange rates screen beside its line. */}
        <section className="landing-section landing-container landing-split" aria-labelledby="landing-rates">
          <figure className="landing-shot landing-crop">
            <img src={mn ? exchangeRatesMn : exchangeRates} alt={t('Mongolbank exchange rates by day for six currencies')} width={1440} height={900} loading="lazy" />
          </figure>
          <div>
            <h2 id="landing-rates" className="landing-section-head font-semibold text-primary">
              {t('Mongolbank rates, already in')}
            </h2>
            <p className="mt-5 max-w-[40ch] text-lg text-tertiary">{t('Official rates arrive twice a day, and rate() works in any form script.')}</p>
          </div>
        </section>

        {/* Statement. */}
        <section className="landing-statement landing-container" aria-label={t('Your data')}>
          <p className="landing-display-s font-semibold text-primary">{t('Each company keeps its data in a database of its own.')}</p>
        </section>

        {/* Close: the action again, with what a new company starts with. */}
        <section className="landing-band landing-close relative bg-secondary" aria-labelledby="landing-start">
          <BrandPattern soft />
          <div className="landing-container landing-close-grid relative">
            <div>
              <h2 id="landing-start" className="landing-section-head font-semibold text-primary">
                {t('Your first apps are already inside')}
              </h2>
              <p className="mt-5 max-w-[48ch] text-lg text-tertiary">
                {t('Every new company starts with Meta studio, User management, Website management and Project manager.')}
              </p>
            </div>
            <Button size="xl" href="/register" className="justify-self-start lg:justify-self-end">
              {t('Create account')}
            </Button>
          </div>
        </section>
      </main>

      <footer className="landing-container landing-footer">
        <div className="flex items-center gap-4">
          <LogoMark size={56} />
          <span className="landing-wordmark font-semibold text-primary">Wand Studio</span>
        </div>
        <nav aria-label={t('Footer')} className="flex flex-wrap gap-x-8 gap-y-3 text-md">
          <Link to="/login" className="landing-link">
            {t('Sign in')}
          </Link>
          <Link to="/register" className="landing-link">
            {t('Create account')}
          </Link>
          <Link to="/forgot-password" className="landing-link">
            {t('Forgot password')}
          </Link>
        </nav>
        <LanguageSwitch className="justify-self-start" />
        <p className="text-sm text-tertiary">© 2026 Wand Studio</p>
      </footer>
    </div>
  );
}
