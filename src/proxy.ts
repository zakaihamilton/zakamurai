import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  PREVIEW_HOST_PATH,
  PREVIEW_SERVICE_WORKER_PATH,
  PREVIEW_SURFACE_PARAM,
  PREVIEW_SURFACE_VALUE,
  deriveIdeHostFromPreview,
  expandOriginAliases,
  getPreviewFrameAncestors,
  getPreviewServiceWorkerAllowedHeader,
  isPreviewHost,
  isStagingBranchPreviewHost,
} from './components/App/Views/PreviewArea/previewOrigins';

function getPreviewOriginUrl(): URL {
  try {
    const configured = new URL(
      process.env.NEXT_PUBLIC_PREVIEW_ORIGIN || 'https://preview.zakamurai.com',
    );
    if (configured.protocol !== 'http:' && configured.protocol !== 'https:') throw new Error();
    return configured;
  } catch {
    return new URL('https://preview.zakamurai.com');
  }
}

const previewOriginUrl = getPreviewOriginUrl();

function isPreviewHostRequest(request: NextRequest): boolean {
  const configuredIdeOrigin = process.env.NEXT_PUBLIC_IDE_ORIGIN;
  if (configuredIdeOrigin) {
    try {
      if (new URL(configuredIdeOrigin).origin === previewOriginUrl.origin) return false;
    } catch {
      // Invalid IDE configuration must not prevent the rest of the proxy from handling requests.
    }
  }

  const host = request.headers.get('host');
  const previewOrigins = {
    ideOrigin: null,
    previewOrigin: previewOriginUrl.origin,
    isIsolated: true,
  };
  if (isPreviewHost(host, previewOrigins)) return true;

  const hostname = (host || '').split(':')[0].toLowerCase();
  return isStagingBranchPreviewHost(hostname);
}

function isLocalDevHost(request: NextRequest): boolean {
  const host = (request.headers.get('host') || '').split(':')[0].toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function isPreviewSurfaceRequest(request: NextRequest): boolean {
  if (isPreviewHostRequest(request)) return true;
  const hasSurfaceSignal =
    request.headers.get('x-zakamurai-surface') === 'preview' ||
    request.nextUrl.searchParams.get(PREVIEW_SURFACE_PARAM) === PREVIEW_SURFACE_VALUE ||
    isPreviewBootstrapPath(request.nextUrl.pathname) ||
    isPreviewVirtualPath(request.nextUrl.pathname);
  if (!hasSurfaceSignal) return false;

  // Single-port local development serves preview on the IDE origin with a surface
  // query (see getPreviewOrigins). Without this, /__preview/host 404s as a normal
  // Next route and the iframe shows "This page could not be found."
  if (isLocalDevHost(request)) return true;

  // Same-origin preview is limited to local development. Vercel deployments
  // must configure a distinct preview host before workspace code can execute.
  return false;
}

function resolveIdeOriginForPreviewHeaders(request: NextRequest): string | null {
  const hostHeader = request.headers.get('host') || '';
  const hostname = hostHeader.split(':')[0];
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  const portSuffix = hostHeader.includes(':') ? `:${hostHeader.split(':')[1]}` : '';
  if (isStagingBranchPreviewHost(hostname)) {
    return deriveIdeHostFromPreview(`${proto}://${hostname}${portSuffix}`);
  }
  if (hostname.startsWith('preview.')) {
    return `${proto}://${hostname.slice('preview.'.length)}${portSuffix}`;
  }
  if (isLocalDevHost(request) && isPreviewVirtualPath(request.nextUrl.pathname)) {
    try {
      const configuredIdeOrigin = process.env.NEXT_PUBLIC_IDE_ORIGIN;
      if (configuredIdeOrigin && new URL(configuredIdeOrigin).origin === configuredIdeOrigin) {
        const configuredHost = new URL(configuredIdeOrigin).hostname;
        if (configuredHost === 'localhost' || configuredHost === '127.0.0.1') {
          return configuredIdeOrigin;
        }
      }
      const localOrigin = new URL(`${proto}://${hostHeader}`);
      if (localOrigin.port === '3001') localOrigin.port = '3000';
      return localOrigin.origin;
    } catch {
      // Fall through to the branch origin when local host metadata is malformed.
    }
  }
  if (request.nextUrl.searchParams.get(PREVIEW_SURFACE_PARAM) === PREVIEW_SURFACE_VALUE) {
    return `${proto}://${hostname}${portSuffix}`;
  }
  return toHostOrigin(process.env.NEXT_PUBLIC_VERCEL_BRANCH_URL);
}

function withIdeHeaders(response: NextResponse): NextResponse {
  // Retain WindowProxy references to preview popups that opt out with
  // Cross-Origin-Opener-Policy: unsafe-none (see withPreviewHeaders).
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  return response;
}

function withPreviewHeaders(response: NextResponse, request: NextRequest): NextResponse {
  const ideOrigin = resolveIdeOriginForPreviewHeaders(request);

  response.headers.set(
    'Content-Security-Policy',
    `frame-ancestors ${getPreviewFrameAncestors({ ideOrigin })}`,
  );
  response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  // Same-origin requests need the session path so the preview service worker can
  // route root-absolute /dist assets to the correct workspace. Cross-origin
  // requests still omit the referrer.
  response.headers.set('Referrer-Policy', 'same-origin');
  // IDE uses COOP: same-origin-allow-popups. That only retains popup references
  // when the popup opts out with unsafe-none — otherwise window.open's
  // WindowProxy is severed and the MessagePort handshake never arrives.
  response.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  return response;
}

function toHostOrigin(host: string | undefined): string | null {
  if (typeof host !== 'string' || !host.trim()) return null;
  try {
    return new URL(host.includes('://') ? host : `https://${host}`).origin;
  } catch {
    return null;
  }
}

function isPreviewBootstrapPath(pathname: string): boolean {
  return pathname === PREVIEW_HOST_PATH || pathname.startsWith(`${PREVIEW_HOST_PATH}/`);
}

function isPreviewVirtualPath(pathname: string): boolean {
  return pathname.startsWith('/__preview/') && !isPreviewBootstrapPath(pathname);
}

function isPreviewServiceWorkerPath(pathname: string): boolean {
  return pathname === PREVIEW_SERVICE_WORKER_PATH;
}

function isPreviewDocumentNavigation(request: NextRequest): boolean {
  const destination = request.headers.get('sec-fetch-dest');
  return (
    request.method === 'GET' &&
    request.headers.get('sec-fetch-mode') === 'navigate' &&
    (destination === 'document' || destination === 'iframe')
  );
}

function escapeInlineJson(value: unknown): string {
  return (JSON.stringify(value) || 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function previewReconnectPage(path: string, ideOrigin: string | null): string {
  const origins = expandOriginAliases(ideOrigin);
  const reconnectScript = origins.length
    ? `<script>(function(){try{if(window.parent===window)return;var targets=${escapeInlineJson(origins)};var message=${escapeInlineJson({ source: 'zakamurai-preview', type: 'reconnect', path })};for(var i=0;i<targets.length;i++){try{window.parent.postMessage(message,targets[i]);}catch(_e){}}}catch(_e){}})();</script>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Reconnecting preview</title>${reconnectScript}</head><body><p>Reconnecting preview…</p></body></html>`;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (isPreviewServiceWorkerPath(pathname)) {
    const response = NextResponse.next();
    response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    response.headers.set(
      'Service-Worker-Allowed',
      getPreviewServiceWorkerAllowedHeader(isPreviewHostRequest(request)),
    );
    return response;
  }
  const isPreviewSurface = isPreviewSurfaceRequest(request);
  if (!isPreviewSurface) return withIdeHeaders(NextResponse.next());
  if (
    pathname === '/preview-error-bridge.js' ||
    pathname === '/isolated-preview-test.html' ||
    pathname.startsWith('/_next/')
  ) {
    const response = NextResponse.next();
    response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    // Preview asset responses should not re-isolate the tab if a document
    // navigation somehow shares this path; COOP only matters on documents.
    return response;
  }

  // Session preview documents are served by the preview service worker. If the
  // worker missed the navigation, ask the IDE to reopen PreviewHost. It will
  // establish a fresh, capability-checked bridge and retry this session URL.
  if (isPreviewVirtualPath(pathname)) {
    if (isPreviewDocumentNavigation(request)) {
      const response = new NextResponse(
        previewReconnectPage(
          `${pathname}${request.nextUrl.search}`,
          resolveIdeOriginForPreviewHeaders(request),
        ),
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store',
            'Content-Type': 'text/html; charset=utf-8',
          },
        },
      );
      return withPreviewHeaders(response, request);
    }
    return withPreviewHeaders(
      new NextResponse('Preview service worker is not controlling this page. Rebuild to retry.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      }),
      request,
    );
  }

  // Already on the handshake route — do not rewrite /preview-host → /preview-host/preview-host.
  if (pathname === '/preview-host' || pathname.startsWith('/preview-host/')) {
    return withPreviewHeaders(NextResponse.next(), request);
  }

  const url = request.nextUrl.clone();
  if (pathname === '/' || isPreviewBootstrapPath(pathname)) {
    url.pathname = '/preview-host';
  } else {
    url.pathname = `/preview-host${pathname}`;
  }
  return withPreviewHeaders(NextResponse.rewrite(url), request);
}

export const config = {
  matcher: ['/((?!api|preview-error-bridge\\.js|_next/static|_next/image|favicon.ico).*)'],
};
