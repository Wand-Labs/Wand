import { useState } from 'react';
import { createAvatar } from '@dicebear/core';
import * as shapes from '@dicebear/shapes';
import type { Meta } from '../lib/metaApi';
import { appImageUrl, type AppImageKind } from '../lib/appImageApi';
import { cx } from '@/utils/cx';

// Drawn once per seed: every grid of apps asks again on each render.
const drawn = new Map<string, string>();

/** DiceBear shapes drawn in the browser, the same for the same seed every time. */
function generatedArt(seed: string): string {
  let uri = drawn.get(seed);
  if (!uri) {
    uri = createAvatar(shapes, { seed }).toDataUri();
    drawn.set(seed, uri);
  }
  return uri;
}

/**
 * An app's icon or cover: its own upload (image_path / cover_path). Without one, or when it fails
 * to load, DiceBear shapes drawn from the app's id, so the app looks the same everywhere.
 */
export function AppImage({ app, variant, className }: { app: Pick<Meta, 'id'> & Partial<Pick<Meta, 'image_path' | 'cover_path'>>; variant: AppImageKind; className?: string }) {
  const own = appImageUrl(app, variant);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={cx('block overflow-hidden', className)} aria-hidden="true">
      <img src={own && broken !== own ? own : generatedArt(`app-${app.id}`)} alt="" className="size-full object-cover" onError={() => setBroken(own)} />
    </span>
  );
}
