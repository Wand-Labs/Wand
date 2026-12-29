import { api, tokenStore } from './api';
import { metaApi } from './metaApi';
import { screenFor, type Screen } from './screenApi';

const ask = <T>(path: string) => api<T>(path, { notify: false });

/** A meta's setup, asked for the way the screens do, so they share the answer (see SETUP in api.ts). */
const warmMeta = (id: number) => Promise.all([metaApi.get(id, true), metaApi.params(id, true, true)]);

/**
 * On page load, asks at once for what the first screen needs, instead of each request waiting for
 * the one before it to be drawn. The screens still ask for themselves and get these answers;
 * a failure here is left to them to tell.
 */
export function warmStart(pathname = window.location.pathname): void {
  if (!tokenStore.get()) return;
  const quiet = (asked: Promise<unknown>) => void asked.catch(() => undefined);

  ['/user', '/user/access', '/user/session', '/themes', '/menu-styles'].forEach((path) => quiet(ask(path)));

  // /app/:code opens that meta; for builders inside the app that holds /metas.
  const [, first, code] = pathname.split('/');
  const run = first === 'app' && !!code;
  quiet(
    ask<Screen[]>('/screens').then((screens) => {
      const app = screenFor(screens, run ? '/metas' : pathname)?.app_ids[0];
      return app ? warmMeta(app) : undefined;
    }),
  );
  if (run) {
    quiet(
      (/^\d+$/.test(code) ? Promise.resolve({ id: Number(code) }) : ask<{ id: number }>(`/run/meta?code=${code}`)).then(({ id }) =>
        Promise.all([warmMeta(id), metaApi.actions(id, true, true)]),
      ),
    );
  }
}
