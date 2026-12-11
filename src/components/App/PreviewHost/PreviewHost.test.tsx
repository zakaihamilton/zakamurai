import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_PROTOCOL_VERSION } from '../Views/PreviewArea/previewProtocol';
import PreviewHost from './PreviewHost';

const WORKER_CAPABILITY = 'a'.repeat(64);

function setLocation(url: string) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: new URL(url),
  });
}

describe('PreviewHost', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: new URL('http://localhost:3001/'),
    });
    Object.defineProperty(window, 'opener', { value: null, writable: true });
    window.name = '';
  });

  it('renders missing preview session error when no session present', () => {
    render(<PreviewHost />);
    expect(
      screen.getByText('Missing preview session. Return to Zakamurai and build the project again.'),
    ).toBeDefined();
  });

  it('waits for IDE handshake when window.opener is missing', () => {
    setLocation('http://localhost:3001/?session=s123');
    render(<PreviewHost />);
    expect(screen.getByText('Connecting isolated preview…')).toBeDefined();
    expect(
      screen.queryByText(
        'Preview must be opened from Zakamurai so it can access the in-memory build.',
      ),
    ).toBeNull();
  });

  it('shows connection error after timeout when no handshake arrives', () => {
    vi.useFakeTimers();
    setLocation('http://localhost:3001/?session=s123');
    render(<PreviewHost />);
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(
      screen.getByText(
        'Preview must be opened from Zakamurai so it can access the in-memory build.',
      ),
    ).toBeDefined();
    vi.useRealTimers();
  });

  it('posts PREVIEW_CONNECT when valid session and peerWindow exist', () => {
    setLocation('http://localhost:3001/?session=s123');
    const postMessageSpy = vi.fn();
    window.opener = { postMessage: postMessageSpy };

    render(<PreviewHost />);

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'zakamurai-preview-connect', sessionId: 's123' }),
      expect.stringMatching(/localhost:300[01]/),
    );
  });

  it('acknowledges the IDE after accepting a MessagePort handshake', () => {
    setLocation('http://localhost:3001/?session=s123');
    const ideWindow = { postMessage: vi.fn() };
    window.opener = ideWindow;

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn(() => new Promise(() => {})),
        ready: new Promise(() => {}),
        controller: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    render(<PreviewHost />);

    act(() => {
      const event = new MessageEvent('message', {
        data: {
          type: 'zakamurai-preview-connect',
          version: PREVIEW_PROTOCOL_VERSION,
          sessionId: 's123',
          workerCapability: WORKER_CAPABILITY,
        },
        origin: 'http://localhost:3000',
      });
      Object.defineProperty(event, 'source', { value: ideWindow });
      Object.defineProperty(event, 'ports', { value: [{}] });
      window.dispatchEvent(event);
    });

    expect(ideWindow.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'zakamurai-preview-connect-ack',
        version: PREVIEW_PROTOCOL_VERSION,
        sessionId: 's123',
        workerCapability: WORKER_CAPABILITY,
        surface: 'external',
      }),
      expect.stringMatching(/localhost:300[01]/),
    );
  });

  it('waits for a root-scoped worker to control the page before fetching the entry', async () => {
    setLocation('http://localhost:3001/?session=s123');
    const ideWindow = { postMessage: vi.fn() };
    window.opener = ideWindow;

    let controller: ServiceWorker | null = null;
    const worker = {
      state: 'activated' as ServiceWorkerState,
      scriptURL:
        'http://localhost:3001/__preview/sw.js?v=32&ideOrigin=http%3A%2F%2Flocalhost%3A3000',
      postMessage: vi.fn((message: { type?: string }) => {
        if (message.type !== 'claim') return;
        controller = worker as unknown as ServiceWorker;
        Object.defineProperty(navigator.serviceWorker, 'controller', {
          configurable: true,
          value: controller,
        });
        navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
      }),
    };
    const registration = {
      active: worker,
      installing: null,
      waiting: null,
    } as unknown as ServiceWorkerRegistration;
    const legacyRegistration = {
      scope: 'http://localhost:3001/__preview/',
      active: {
        scriptURL:
          'http://localhost:3001/__preview/sw.js?v=31&ideOrigin=http%3A%2F%2Flocalhost%3A3000',
      },
      unregister: vi.fn(async () => true),
    } as unknown as ServiceWorkerRegistration;
    const serviceWorker = Object.assign(new EventTarget(), {
      controller,
      getRegistration: vi.fn(async () => legacyRegistration),
      register: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      if (!controller) {
        return new Response('worker did not control page', { status: 503 });
      }
      return new Response('<!doctype html><html><body>Preview</body></html>');
    });

    render(<PreviewHost />);

    const channel = new MessageChannel();
    act(() => {
      const event = new MessageEvent('message', {
        data: {
          type: 'zakamurai-preview-connect',
          version: PREVIEW_PROTOCOL_VERSION,
          sessionId: 's123',
          workerCapability: WORKER_CAPABILITY,
        },
        origin: 'http://localhost:3000',
      });
      Object.defineProperty(event, 'source', { value: ideWindow });
      Object.defineProperty(event, 'ports', { value: [channel.port2] });
      window.dispatchEvent(event);
    });

    await act(async () => {
      await Promise.resolve();
    });

    const initCall = worker.postMessage.mock.calls.find(([message]) => message.type === 'init');
    expect(initCall).toBeDefined();
    expect(initCall?.[0]).toMatchObject({
      sessionId: 's123',
      workerCapability: WORKER_CAPABILITY,
    });
    act(() => {
      serviceWorker.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'init-ok',
            sessionId: 's123',
            workerCapability: WORKER_CAPABILITY,
          },
        }),
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/__preview/s123/dist/index.html',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(legacyRegistration.unregister).toHaveBeenCalledOnce();
    expect(serviceWorker.register).toHaveBeenCalledWith(
      expect.stringContaining('/__preview/sw.js?v=32'),
      { scope: '/' },
    );
    expect(controller).toBe(worker);
  });

  it('rejects a matching handshake from an unknown same-origin window', () => {
    setLocation('http://localhost:3001/?session=s123');
    const ideWindow = { postMessage: vi.fn() };
    const unknownWindow = { postMessage: vi.fn() };
    window.opener = ideWindow;

    render(<PreviewHost />);

    act(() => {
      const event = new MessageEvent('message', {
        data: {
          type: 'zakamurai-preview-connect',
          version: PREVIEW_PROTOCOL_VERSION,
          sessionId: 's123',
          workerCapability: WORKER_CAPABILITY,
        },
        origin: 'http://localhost:3000',
      });
      Object.defineProperty(event, 'source', { value: unknownWindow });
      Object.defineProperty(event, 'ports', { value: [{}] });
      window.dispatchEvent(event);
    });

    expect(
      ideWindow.postMessage.mock.calls.some(
        ([message]) => (message as { type?: string })?.type === 'zakamurai-preview-connect-ack',
      ),
    ).toBe(false);
    expect(unknownWindow.postMessage).not.toHaveBeenCalled();
  });

  it('reads session id from window.name when query param is absent', () => {
    window.name = 'zakamurai-preview-from-name';
    const postMessageSpy = vi.fn();
    window.opener = { postMessage: postMessageSpy };

    render(<PreviewHost />);

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'from-name' }),
      expect.stringMatching(/localhost:300[01]/),
    );
  });

  it('reads session id from external-tab window.name prefix', () => {
    window.name = 'zakamurai-preview-tab-external-session';
    const postMessageSpy = vi.fn();
    window.opener = { postMessage: postMessageSpy };

    render(<PreviewHost />);

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'external-session' }),
      expect.stringMatching(/localhost:300[01]/),
    );
  });

  it('posts PREVIEW_CONNECT to the derived IDE origin on branch preview hosts', () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: new URL('https://preview.example.com/?session=s123'),
    });
    const postMessageSpy = vi.fn();
    window.opener = { postMessage: postMessageSpy };

    render(<PreviewHost />);

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'zakamurai-preview-connect', sessionId: 's123' }),
      'https://example.com',
    );
  });

  it('accepts an apex IDE alias and keeps that exact origin for the bridge', () => {
    vi.stubEnv('NEXT_PUBLIC_IDE_ORIGIN', 'https://www.zakamurai.com');
    vi.stubEnv('NEXT_PUBLIC_PREVIEW_ORIGIN', 'https://preview.zakamurai.com');
    setLocation('https://preview.zakamurai.com/?session=s123');
    const ideWindow = { postMessage: vi.fn() };
    window.opener = ideWindow;

    render(<PreviewHost />);

    act(() => {
      const event = new MessageEvent('message', {
        data: {
          type: 'zakamurai-preview-connect',
          version: PREVIEW_PROTOCOL_VERSION,
          sessionId: 's123',
          workerCapability: WORKER_CAPABILITY,
        },
        origin: 'https://zakamurai.com',
      });
      Object.defineProperty(event, 'source', { value: ideWindow });
      Object.defineProperty(event, 'ports', { value: [{}] });
      window.dispatchEvent(event);
    });

    expect(ideWindow.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'zakamurai-preview-connect-ack',
        sessionId: 's123',
      }),
      'https://zakamurai.com',
    );
  });
});
