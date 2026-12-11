import { describe, expect, it } from 'vitest';
import {
  patchAppRouterPathCode,
  patchReactRuntimeCode,
  patchResolverCode,
  RUNTIME_ASSET_MANIFEST,
} from '../../scripts/runtime-assets';

describe('runtime asset manifest', () => {
  it('keeps the RAG WASM surface limited to the supported CPU paths', () => {
    expect(RUNTIME_ASSET_MANIFEST.onnx).toEqual([
      'ort-wasm-simd-threaded.mjs',
      'ort-wasm-simd-threaded.wasm',
      'ort-wasm-simd-threaded.asyncify.mjs',
      'ort-wasm-simd-threaded.asyncify.wasm',
    ]);
  });

  it('does not include source maps, declarations, or demo entrypoints', () => {
    const files = [
      ...RUNTIME_ASSET_MANIFEST.onnx,
      ...RUNTIME_ASSET_MANIFEST.almostnodeRoot,
      ...RUNTIME_ASSET_MANIFEST.esbuild,
    ];
    expect(files.some((file) => /\.(?:map|d\.ts)$/.test(file))).toBe(false);
    expect(files.some((file) => /demo|example/i.test(file))).toBe(false);
  });

  it('preserves the almostnode semver resolver compatibility patch', () => {
    const patched = patchResolverCode('range = range.trim();');
    expect(patched).toContain('range = range.trim();');
    expect(patched).toContain('.replace(/(^|\\s)(>=|<=|>|<|=)');

    expect(() => patchResolverCode('range = range.trim();\nrange = range.trim();')).toThrow(
      'Expected one npm resolver marker',
    );
  });

  it('fixes React JSX runtime URLs in the copied browser runtime', () => {
    const source = [
      '"react/jsx-runtime": `${REACT_CDN}&dev/jsx-runtime`,',
      '"react/jsx-dev-runtime": `${REACT_CDN}&dev/jsx-dev-runtime`,',
      '"react/": "${REACT_CDN}&dev/",',
      '"react/": "${REACT_CDN}&dev/",',
      '"react/": "${REACT_CDN}&dev/",',
      '"react-dom/": "${REACT_DOM_CDN}&dev/",',
      '"react-dom/": "${REACT_DOM_CDN}&dev/",',
      '"react-dom/": "${REACT_DOM_CDN}&dev/"',
    ].join('\n');

    const patched = patchReactRuntimeCode(source);

    expect(patched).toContain('"react/jsx-runtime": `${REACT_CDN}/jsx-runtime?dev`,');
    expect(patched).toContain('"react/jsx-dev-runtime": `${REACT_CDN}/jsx-dev-runtime?dev`,');
    expect(patched.match(/"react\/": "\$\{REACT_CDN\}\/"/g)).toHaveLength(3);
    expect(patched.match(/"react-dom\/": "\$\{REACT_DOM_CDN\}\/"[,]?/g)).toHaveLength(3);
  });

  it('rejects an unexpected almostnode React runtime bundle', () => {
    expect(() => patchReactRuntimeCode('')).toThrow(
      'Expected 1 React runtime mapping(s) in <inline>, found 0',
    );
  });

  it('loads the App Router page from the server-resolved path', () => {
    const source = [
      'function Router() {',
      '  const [Page, setPage] = React.useState(null);',
      'const [layouts, setLayouts] = React.useState([]);',
      '      const [path, setPath] = React.useState(window.location.pathname);',
      '}',
    ].join('\n');

    const patched = patchAppRouterPathCode(source);

    expect(patched).toContain('React.useState(initialPathname)');
  });

  it('rejects an unexpected almostnode App Router path template', () => {
    expect(() => patchAppRouterPathCode('')).toThrow(
      'Expected one App Router initial path marker in <inline>, found 0',
    );
  });
});
