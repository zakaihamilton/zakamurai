import { createState } from 'triactor';
import type { PreviewStateShape } from '@/types/domain-types';

export const PreviewState = createState<PreviewStateShape>('PreviewState');

/** Marker address for previews served dynamically by almostnode's Next.js server. */
export const NEXT_SERVER_PREVIEW_ADDRESS = '/preview/__next_server__';

/** Truthy preview state marker; the preview host loads the actual page from almostnode. */
export const NEXT_SERVER_PREVIEW_HTML =
  '<!doctype html><html><head><title>Next.js server preview</title></head><body></body></html>';
