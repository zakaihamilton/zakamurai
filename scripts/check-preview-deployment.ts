import { chromium } from '@playwright/test';

const SMOKE_HEADING = 'Zakamurai preview deployment smoke';
const FILES = {
  'src/main.jsx': [
    'import React from "react";',
    'import { createRoot } from "react-dom/client";',
    'import App from "./App";',
    '',
    'createRoot(document.getElementById("root")).render(<App />);',
  ].join('\n'),
  'src/App.jsx':
    `export default function App() { return <main><h1>${SMOKE_HEADING}</h1></main>; }`,
  'package.json': JSON.stringify(
    {
      name: 'zakamurai-preview-deployment-smoke',
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: { build: 'vite build' },
      dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
    },
    null,
    2,
  ),
};

function requireHttpsOrigin(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the deployed preview smoke check.`);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an HTTPS origin, such as https://www.zakamurai.com.`);
  }

  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${name} must contain only an HTTPS origin, without a path or query.`);
  }
  return url.origin;
}

async function seedWorkspace(page: import('@playwright/test').Page, ideOrigin: string) {
  await page.goto(new URL('/icon.png', ideOrigin).toString(), { waitUntil: 'load' });
  await page.evaluate(async (files) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('zakamurai-project', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('kv')) {
          request.result.createObjectStore('kv');
        }
      };
      request.onerror = () => reject(request.error || new Error('Could not open project storage.'));
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('kv', 'readwrite');
      transaction.objectStore('kv').put(files, 'zakamurai_file_contents');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error || new Error('Could not seed project storage.'));
    });
    database.close();

    localStorage.setItem('zakamurai_file_contents', JSON.stringify(files));
    localStorage.setItem('zakamurai_is_sidebar_open', 'true');
    localStorage.setItem('zakamurai_expanded_folders', JSON.stringify({ src: true }));
  }, FILES);
}

async function main() {
  const ideOrigin = requireHttpsOrigin('ZAKAMURAI_PREVIEW_SMOKE_IDE_ORIGIN');
  const previewOrigin = requireHttpsOrigin('ZAKAMURAI_PREVIEW_SMOKE_PREVIEW_ORIGIN');
  if (ideOrigin === previewOrigin) {
    throw new Error('The deployed IDE and preview origins must be different.');
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await seedWorkspace(page, ideOrigin);
    await page.goto(ideOrigin, { waitUntil: 'domcontentloaded', timeout: 60_000 });

    const actualIdeOrigin = new URL(page.url()).origin;
    if (actualIdeOrigin !== ideOrigin) {
      throw new Error(
        [
          `IDE redirected from ${ideOrigin} to ${actualIdeOrigin}.`,
          'Set ZAKAMURAI_PREVIEW_SMOKE_IDE_ORIGIN to the canonical IDE origin.',
        ].join(' '),
      );
    }

    const compileButton = page.getByTestId('compile-btn').filter({ visible: true });
    await compileButton.waitFor({ state: 'visible', timeout: 60_000 });
    await compileButton.click();

    const previewTab = page.getByTestId('preview-tab').filter({ visible: true });
    await previewTab.waitFor({ state: 'visible', timeout: 180_000 });
    await previewTab.click();

    const previewIframe = page.locator('iframe[title="Preview"]');
    await previewIframe.waitFor({ state: 'visible', timeout: 60_000 });
    const previewUrl = await previewIframe.getAttribute('src');
    if (!previewUrl) throw new Error('The IDE preview iframe has no source URL.');

    const actualPreviewOrigin = new URL(previewUrl, ideOrigin).origin;
    if (actualPreviewOrigin !== previewOrigin) {
      throw new Error(
        `The IDE opened preview origin ${actualPreviewOrigin}; expected ${previewOrigin}.`,
      );
    }

    const heading = page
      .frameLocator('iframe[title="Preview"]')
      .getByRole('heading', { name: SMOKE_HEADING, exact: true });
    await heading.waitFor({ state: 'visible', timeout: 60_000 });
    console.log(`Deployed preview handshake passed: ${ideOrigin} → ${previewOrigin}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
