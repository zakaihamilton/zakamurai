import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  collectPreviewStyleEvidence,
  injectPreviewErrorBridge,
  isTrustedPreviewMessage,
  PREVIEW_IFRAME_SANDBOX,
  PREVIEW_MESSAGE_SOURCE,
  PREVIEW_MESSAGE_TYPES,
  parsePreviewMessage,
  sanitizePreviewPath,
} from './previewSandbox';

describe('previewSandbox', () => {
  it('preserves the isolated preview origin for its service worker', () => {
    expect(PREVIEW_IFRAME_SANDBOX.split(/\s+/)).toEqual(
      expect.arrayContaining(['allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-popups']),
    );
  });

  it('injects the error bridge before </head>', () => {
    const html = '<html><head><title>t</title></head><body></body></html>';
    const next = injectPreviewErrorBridge(html);
    expect(next).toContain('__zakamuraiPreviewBridge');
    expect(next).toContain('__zakamuraiPreviewParentOrigin');
    expect(next).not.toMatch(/postMessage\([^)]*,\s*['"]\*['"]/);
    expect(next.indexOf('__zakamuraiPreviewBridge')).toBeLessThan(next.indexOf('</head>'));
    expect(next).toContain('control.labels');
    expect(next).toContain('matchesSurface');
    expect(next).toContain('firstElementChild');
  });

  it('pins the injected bridge to an explicit parent origin', () => {
    const html = '<html><head></head><body></body></html>';
    const next = injectPreviewErrorBridge(html, 'https://www.zakamurai.com');
    expect(next).toContain('window.__zakamuraiPreviewParentOrigin="https://www.zakamurai.com"');
    expect(next).not.toMatch(/postMessage\([^)]*,\s*['"]\*['"]/);
  });

  it('is idempotent', () => {
    const html = '<html><head></head><body></body></html>';
    const once = injectPreviewErrorBridge(html);
    const twice = injectPreviewErrorBridge(once);
    expect(twice).toBe(once);
  });

  it('parses only trusted preview messages', () => {
    expect(parsePreviewMessage(null)).toBeNull();
    expect(parsePreviewMessage({ source: 'other', type: 'runtime-error' })).toBeNull();
    expect(
      parsePreviewMessage({
        source: PREVIEW_MESSAGE_SOURCE,
        type: PREVIEW_MESSAGE_TYPES.RUNTIME_ERROR,
        message: 'boom',
      }),
    ).toEqual({
      source: PREVIEW_MESSAGE_SOURCE,
      type: PREVIEW_MESSAGE_TYPES.RUNTIME_ERROR,
      message: 'boom',
    });
    expect(
      parsePreviewMessage({
        source: PREVIEW_MESSAGE_SOURCE,
        type: PREVIEW_MESSAGE_TYPES.RUNTIME_ERROR,
        message: { nested: true },
      })?.message,
    ).toBe('[object Object]');
  });

  it('bounds and preserves computed style audit evidence', () => {
    const parsed = parsePreviewMessage({
      source: PREVIEW_MESSAGE_SOURCE,
      type: PREVIEW_MESSAGE_TYPES.EVIDENCE,
      styleAudit: {
        horizontalOverflow: true,
        collapsedControls: ['Save'],
        controlLayoutIssues: ['controls wrap unexpectedly in a wide row'],
        advisoryIssues: ['controls wrap unexpectedly'],
        missingExplicitColors: ['body background'],
        contrastFailures: ['button 1.2:1'],
        unnamedControls: ['input'],
        missingFocusVisible: true,
        issues: ['horizontal overflow'],
      },
    });
    expect(parsed?.styleAudit).toMatchObject({
      horizontalOverflow: true,
      collapsedControls: ['Save'],
      controlLayoutIssues: ['controls wrap unexpectedly in a wide row'],
      advisoryIssues: ['controls wrap unexpectedly'],
      missingFocusVisible: true,
      issues: ['horizontal overflow'],
    });
  });

  it('recognizes associated labels, scoped page colors, and per-control focus rules', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () => ({ width: 32, height: 32 }) as DOMRect;
    document.body.innerHTML = `<style>
      .root_hash { color: rgb(20, 20, 20); background: rgb(245, 245, 245); }
      .control_hash:focus-visible { outline: 2px solid currentColor; }
    </style><div id="root"><main class="root_hash"><label for="note">Note</label><input id="note" class="control_hash" /></main></div>`;
    try {
      const evidence = collectPreviewStyleEvidence(document, window);
      expect(evidence.styleAudit).toMatchObject({
        unnamedControls: [],
        missingExplicitColors: [],
        missingFocusVisible: false,
      });
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      document.body.innerHTML = '';
    }
  });

  it('flags wide form controls that wrap beside an action', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    document.body.innerHTML = `<style>
      .form_hash { display: flex; flex-wrap: wrap; gap: 1rem; }
      .form_hash input { width: 100%; }
    </style><div id="root"><main><h1>Settings</h1><form class="form_hash"><input aria-label="Name" /><button type="submit">Save</button></form></main></div>`;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.matches('.form_hash')) return { width: 800, height: 120, top: 0 } as DOMRect;
      if (this.matches('input')) return { width: 700, height: 44, top: 0 } as DOMRect;
      if (this.matches('button')) return { width: 80, height: 44, top: 70 } as DOMRect;
      return { width: 800, height: 44, top: 0 } as DOMRect;
    };
    try {
      const evidence = collectPreviewStyleEvidence(document, window);
      expect(evidence.styleAudit.controlLayoutIssues).toContain(
        'controls wrap unexpectedly in a wide row',
      );
      expect(evidence.styleAudit.advisoryIssues).toContain('controls wrap unexpectedly');
      expect(evidence.styleAudit.issues).not.toContain('controls wrap unexpectedly');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      document.body.innerHTML = '';
    }
  });

  it('reports low contrast, unnamed controls, small targets and horizontal overflow', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const originalWidth = Object.getOwnPropertyDescriptor(document.documentElement, 'scrollWidth');
    document.body.innerHTML = `<div id="root"><main style="color: rgb(20, 20, 20)">
      <h1>Settings</h1>
      <button style="color: rgb(120, 120, 120); background-color: rgb(130, 130, 130); opacity: 1">Save</button>
      <input style="opacity: 0" />
    </main></div>`;
    HTMLElement.prototype.getBoundingClientRect = function () {
      return { width: this.matches('input') ? 12 : 40, height: 40, top: 0 } as DOMRect;
    };
    Object.defineProperty(document.documentElement, 'scrollWidth', {
      configurable: true,
      value: window.innerWidth + 20,
    });
    try {
      const { styleAudit } = collectPreviewStyleEvidence(document, window);
      expect(styleAudit.horizontalOverflow).toBe(true);
      expect(styleAudit.collapsedControls).toContain('input');
      expect(styleAudit.unnamedControls).toContain('input');
      expect(styleAudit.contrastFailures).toEqual([expect.stringMatching(/^button /)]);
      expect(styleAudit.missingExplicitColors).toContain('page background');
      expect(styleAudit.missingFocusVisible).toBe(true);
      expect(styleAudit.issues).toEqual(
        expect.arrayContaining([
          'horizontal overflow',
          'collapsed controls',
          'contrast below 3:1',
          'unnamed controls',
          'missing focus-visible rules',
        ]),
      );
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      if (originalWidth)
        Object.defineProperty(document.documentElement, 'scrollWidth', originalWidth);
      else Reflect.deleteProperty(document.documentElement, 'scrollWidth');
      document.body.innerHTML = '';
    }
  });

  it('uses visible focus rules and explicit colors while ignoring narrow form wrapping', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    document.body.innerHTML = `<style>
      main { color: rgb(245, 245, 245); background: rgb(15, 15, 15); }
      .compact { display: flex; flex-wrap: wrap; }
      button:focus-visible, input:focus-visible { outline: 2px solid white; }
    </style><div id="root"><main><h1>Settings</h1><form class="compact">
      <input aria-label="Search" style="opacity: 1" />
      <button style="opacity: 1">Search</button>
    </form></main></div>`;
    HTMLElement.prototype.getBoundingClientRect = function () {
      return { width: 300, height: 40, top: this.matches('button') ? 50 : 0 } as DOMRect;
    };
    try {
      const { styleAudit } = collectPreviewStyleEvidence(document, window);
      expect(styleAudit.missingExplicitColors).toEqual([]);
      expect(styleAudit.missingFocusVisible).toBe(false);
      expect(styleAudit.controlLayoutIssues).toEqual([]);
      expect(styleAudit.contrastFailures).toEqual([]);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      document.body.innerHTML = '';
    }
  });

  it('reads accessible names from labels, titles and image alternatives', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    document.body.innerHTML = `<style>
      @media screen {
        main { color: rgb(255, 255, 255); background-color: rgb(0, 0, 0); }
        button:focus-visible, a:focus-visible, input:focus-visible { outline: 2px solid white; }
      }
    </style><main>
      <span id="action-name">Publish</span>
      <button aria-labelledby="action-name"></button>
      <button title="Close"></button>
      <a href="/home"><img alt="Home" /></a>
      <label for="search">Search</label><input id="search" />
    </main>`;
    HTMLElement.prototype.getBoundingClientRect = () => ({ width: 40, height: 40 }) as DOMRect;
    try {
      const { elements, styleAudit } = collectPreviewStyleEvidence(document, window);
      expect(elements).toEqual(
        expect.arrayContaining(['button: Publish', 'button: Close', 'a: Home', 'input: Search']),
      );
      expect(styleAudit.unnamedControls).toEqual([]);
      expect(styleAudit.missingExplicitColors).toEqual([]);
      expect(styleAudit.missingFocusVisible).toBe(false);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      document.body.innerHTML = '';
    }
  });

  it('sanitizes navigate paths to /preview only', () => {
    expect(sanitizePreviewPath('/preview/dist/index.html')).toBe('/preview/dist/index.html');
    expect(sanitizePreviewPath('/preview')).toBe('/preview');
    expect(sanitizePreviewPath('/app/preview/dist/index.html')).toBe(
      '/app/preview/dist/index.html',
    );
    expect(sanitizePreviewPath('https://evil.example/x')).toBeNull();
    expect(sanitizePreviewPath('//evil.example/x')).toBeNull();
    expect(sanitizePreviewPath('/dist/index.html')).toBeNull();
    expect(sanitizePreviewPath('/preview/../etc/passwd')).toBeNull();
    expect(sanitizePreviewPath('/preview/%2e%2e/etc/passwd')).toBeNull();
    expect(sanitizePreviewPath('/preview/%252e%252e/etc/passwd')).toBeNull();
    expect(sanitizePreviewPath('\\preview\\x')).toBeNull();
  });

  it('never accepts generated external or traversal navigation paths (property)', () => {
    fc.assert(
      fc.property(fc.string(), (suffix) => {
        expect(sanitizePreviewPath(`https://attacker.test/${suffix}`)).toBeNull();
        expect(sanitizePreviewPath(`/preview/../${suffix}`)).toBeNull();
      }),
    );
  });

  it('requires event.source to match the preview iframe window', () => {
    const iframeWindow = {} as Window;
    const good = {
      source: iframeWindow,
      origin: 'null',
      data: {
        source: PREVIEW_MESSAGE_SOURCE,
        type: PREVIEW_MESSAGE_TYPES.RUNTIME_ERROR,
        message: 'x',
      },
    } as MessageEvent;
    const spoofed = {
      source: {},
      origin: 'null',
      data: good.data,
    } as MessageEvent;
    expect(isTrustedPreviewMessage(good, iframeWindow)).toBe(true);
    expect(isTrustedPreviewMessage(spoofed, iframeWindow)).toBe(false);
    expect(isTrustedPreviewMessage(good, null)).toBe(false);
  });
});
