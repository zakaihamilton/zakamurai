'use client';

import { useEffect, useState } from 'react';
import type { PreviewConnectMessage } from '@/components/App/Views/PreviewArea/preview-types';
import {
  expandOriginAliases,
  getPreviewConfigurationError,
  getPreviewOrigins,
  getPreviewServiceWorkerScope,
  isValidPreviewHandshake,
  originMatches,
  PREVIEW_SERVICE_WORKER_PATH,
  PREVIEW_SERVICE_WORKER_SCOPE,
  type PreviewHandshakeEvent,
} from '../Views/PreviewArea/previewOrigins';
import {
  isSafePreviewPath,
  isValidPreviewCapability,
  PREVIEW_CONNECT,
  PREVIEW_CONNECT_ACK,
  PREVIEW_PROTOCOL_VERSION,
} from '../Views/PreviewArea/previewProtocol';
import styles from './PreviewHost.module.css';

const SW_VERSION = '33';
const SESSION_WINDOW_NAME_PREFIXES = ['zakamurai-preview-tab-', 'zakamurai-preview-'];
const CONNECT_TIMEOUT_MS = 15000;

function getSessionIdFromWindowName(name: string): string | null {
  for (const prefix of SESSION_WINDOW_NAME_PREFIXES) {
    if (name.startsWith(prefix)) return name.slice(prefix.length);
  }
  return null;
}

function getSessionId(): string | null {
  const querySession = new URLSearchParams(window.location.search).get('session');
  if (querySession) return querySession;
  return getSessionIdFromWindowName(window.name);
}

function postMessageToOriginAliases(
  target: Window | null | undefined,
  message: PreviewConnectMessage,
  preferredOrigin: string | null | undefined,
) {
  if (!target?.postMessage || !preferredOrigin) return;
  const origins = new Set([preferredOrigin, ...expandOriginAliases(preferredOrigin)]);
  for (const origin of origins) {
    try {
      target.postMessage(message, origin);
    } catch {
      // Cross-origin WindowProxy may reject some targets under COOP.
    }
  }
}

function getPreviewEntryUrl(sessionId: string, target: string | null): string {
  const fallback = `/__preview/${encodeURIComponent(sessionId)}/dist/index.html`;
  if (!target) return fallback;

  try {
    const candidate = new URL(target, window.location.origin);
    const sessionPrefix = `/__preview/${encodeURIComponent(sessionId)}/`;
    if (
      candidate.origin !== window.location.origin ||
      !candidate.pathname.startsWith(sessionPrefix) ||
      !isSafePreviewPath(candidate.pathname)
    ) {
      return fallback;
    }
    return `${candidate.pathname}${candidate.search}`;
  } catch {
    return fallback;
  }
}

function getServiceWorkerUrl(ideOrigin: string): string {
  const url = new URL('/__preview/sw.js', window.location.origin);
  url.searchParams.set('v', SW_VERSION);
  url.searchParams.set('ideOrigin', ideOrigin);
  return url.toString();
}

async function waitForWorkerState(worker: ServiceWorker, state: ServiceWorkerState): Promise<void> {
  if (!worker || worker.state === state) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange);
      reject(new Error(`Preview service worker did not reach ${state}.`));
    }, 5000);
    const onStateChange = () => {
      if (worker.state !== state) return;
      window.clearTimeout(timeout);
      worker.removeEventListener('statechange', onStateChange);
      resolve();
    };
    worker.addEventListener('statechange', onStateChange);
  });
}

async function ensureActiveWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
  const activateWorker = async (worker: ServiceWorker | null) => {
    if (!worker) return;
    if (worker.state === 'activated') return;
    if (worker.state === 'installing') {
      await waitForWorkerState(worker, 'installed');
    }
    if (worker.state === 'installed') {
      worker.postMessage({ type: 'SKIP_WAITING' });
    }
    if ((worker.state as ServiceWorkerState) !== 'activated') {
      await waitForWorkerState(worker, 'activated');
    }
  };

  await activateWorker(registration.installing);
  await activateWorker(registration.waiting);
  await navigator.serviceWorker.ready;
  if (!registration.active) throw new Error('Preview service worker did not activate.');
  return registration.active;
}

async function unregisterLegacyPreviewWorker(swScope: string): Promise<void> {
  if (swScope !== '/' || typeof navigator.serviceWorker.getRegistration !== 'function') return;

  const legacyScope = new URL(PREVIEW_SERVICE_WORKER_SCOPE, window.location.origin).href;
  const legacyRegistration = await navigator.serviceWorker.getRegistration(legacyScope);
  if (!legacyRegistration || legacyRegistration.scope !== legacyScope) return;

  const workers = [
    legacyRegistration.active,
    legacyRegistration.waiting,
    legacyRegistration.installing,
  ];
  const isPreviewWorker = workers.some((worker) => {
    if (!worker) return false;
    try {
      const scriptUrl = new URL(worker.scriptURL);
      return (
        scriptUrl.origin === window.location.origin &&
        scriptUrl.pathname === PREVIEW_SERVICE_WORKER_PATH
      );
    } catch {
      return false;
    }
  });

  if (isPreviewWorker) await legacyRegistration.unregister();
}

async function waitForPreviewWorkerControl(registration: ServiceWorkerRegistration): Promise<void> {
  const controllingThisWorker = () =>
    Boolean(registration.active && navigator.serviceWorker.controller === registration.active);
  if (controllingThisWorker()) return;
  registration.active?.postMessage({ type: 'claim' });
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      reject(new Error('Preview service worker did not take control.'));
    }, 5000);
    const onControllerChange = () => {
      if (!controllingThisWorker()) return;
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      resolve();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    if (controllingThisWorker()) {
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      resolve();
    }
  });
}

async function waitForInitAck(sessionId: string, workerCapability: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      reject(new Error('Preview service worker did not acknowledge init.'));
    }, 5000);
    const onMessage = (
      event: MessageEvent<{ type?: string; sessionId?: string; workerCapability?: string }>,
    ) => {
      if (
        event.data?.type !== 'init-ok' ||
        event.data?.sessionId !== sessionId ||
        event.data?.workerCapability !== workerCapability
      )
        return;
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
  });
}

function installPreviewDocument(entryUrl: string, html: string) {
  window.stop();
  window.history.replaceState(null, '', entryUrl);
  document.open();
  // nosemgrep: zakamurai.js-document-write — intentionally replaces isolated preview host document
  document.write(html);
  document.close();
}

export default function PreviewHost() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sessionId = getSessionId();
    const peerWindow = window.opener || (window.parent !== window ? window.parent : null);
    const origins = getPreviewOrigins({ windowOrigin: window.location.origin });
    const { ideOrigin } = origins;
    const configurationError = getPreviewConfigurationError(origins);
    if (configurationError) {
      setError(configurationError);
      return undefined;
    }
    if (!sessionId || !ideOrigin) {
      setError('Missing preview session. Return to Zakamurai and build the project again.');
      return undefined;
    }

    let cancelled = false;
    const connectTimeout = window.setTimeout(() => {
      if (!cancelled) {
        setError('Preview must be opened from Zakamurai so it can access the in-memory build.');
      }
    }, CONNECT_TIMEOUT_MS);

    const connect = async (event: MessageEvent<PreviewConnectMessage>) => {
      if (!peerWindow) return;
      // Accept only the configured IDE origin or its explicit www/apex alias,
      // then keep the exact origin that actually sent the handshake for all
      // replies and runtime bridge messages.
      const originAllowed = originMatches(event.origin, ideOrigin);
      const handshakeOk =
        originAllowed &&
        isValidPreviewHandshake(event as PreviewHandshakeEvent, {
          expectedOrigin: event.origin,
          expectedSource: peerWindow,
          sessionId,
          type: PREVIEW_CONNECT,
          version: PREVIEW_PROTOCOL_VERSION,
        });
      const workerCapability = event.data?.workerCapability;
      if (!handshakeOk || !event.ports[0] || !isValidPreviewCapability(workerCapability)) {
        return;
      }
      const connectedIdeOrigin = event.origin;
      window.clearTimeout(connectTimeout);
      window.removeEventListener('message', connect);
      try {
        const ack = {
          type: PREVIEW_CONNECT_ACK,
          version: PREVIEW_PROTOCOL_VERSION,
          sessionId,
          workerCapability,
          surface: window.parent !== window ? ('iframe' as const) : ('external' as const),
        };
        postMessageToOriginAliases(event.source as Window, ack, connectedIdeOrigin);
      } catch {
        // Opener may be gone; the transferred port is what matters.
      }
      try {
        const swScope = getPreviewServiceWorkerScope(origins);
        // A prior deployment scoped the preview worker to /__preview/. That
        // more-specific registration wins on the host page even after a root
        // worker is installed, so remove only that legacy preview worker first.
        await unregisterLegacyPreviewWorker(swScope);
        const registration = await navigator.serviceWorker.register(
          getServiceWorkerUrl(ideOrigin),
          {
            scope: swScope,
          },
        );
        await ensureActiveWorker(registration);
        // An activated worker is not necessarily the worker controlling this
        // page yet. This matters for the root-scoped local preview: the first
        // entry fetch can otherwise escape to the IDE app shell while the
        // worker is still waiting for clients.claim() to take effect.
        await waitForPreviewWorkerControl(registration);
        const controlling =
          navigator.serviceWorker.controller &&
          registration.active &&
          navigator.serviceWorker.controller.scriptURL === registration.active.scriptURL
            ? navigator.serviceWorker.controller
            : registration.active;
        if (!controlling) throw new Error('Preview service worker is not available.');
        const recoveryTarget = new URLSearchParams(window.location.search).get('target');
        const entryUrl = getPreviewEntryUrl(sessionId, recoveryTarget);
        const initAck = waitForInitAck(sessionId, workerCapability);
        controlling.postMessage(
          { type: 'init', sessionId, ideOrigin: connectedIdeOrigin, workerCapability },
          [event.ports[0]],
        );
        await initAck;
        const response = await fetch(entryUrl, { credentials: 'same-origin' });
        const html = await response.text();
        if (!response.ok) {
          throw new Error(
            html
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 240) || `Preview failed (${response.status})`,
          );
        }
        if (!cancelled) {
          installPreviewDocument(entryUrl, html);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };

    window.addEventListener('message', connect);
    postMessageToOriginAliases(
      peerWindow,
      { type: PREVIEW_CONNECT, version: PREVIEW_PROTOCOL_VERSION, sessionId },
      ideOrigin,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(connectTimeout);
      window.removeEventListener('message', connect);
    };
  }, []);

  return (
    <main className={styles.main}>
      <p>{error || 'Connecting isolated preview…'}</p>
    </main>
  );
}
