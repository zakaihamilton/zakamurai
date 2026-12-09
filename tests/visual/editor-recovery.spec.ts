import { expect, test } from '@playwright/test';

const ORIGINAL_APP = 'export default function App() { return <main>Initial app</main>; }';
const CHECKPOINT_APP = 'export default function App() { return <main>Saved checkpoint</main>; }';
const LATEST_APP = 'export default function App() { return <main>Latest recovery edit</main>; }';
const ORIGINAL_PROPOSAL =
  'export default function Proposed() { return <main>Original proposal</main>; }';
const MODIFIED_PROPOSAL =
  'export default function Proposed() { return <main>AI proposal</main>; }';

const FILES = {
  'src/App.jsx': ORIGINAL_APP,
  'src/Proposed.jsx': MODIFIED_PROPOSAL,
};

const PENDING_DIFFS = {
  'src/Proposed.jsx': {
    originalContent: ORIGINAL_PROPOSAL,
    modifiedContent: MODIFIED_PROPOSAL,
    isNewFile: false,
    diffs: [],
  },
};

async function seedWorkspace(
  page: import('@playwright/test').Page,
  files: Record<string, string>,
  pendingDiffs: Record<string, unknown>,
) {
  await page.evaluate(
    async ({ seededFiles, seededDiffs }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('zakamurai-project', 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('kv')) {
            request.result.createObjectStore('kv');
          }
        };
        request.onerror = () => reject(request.error || new Error('Could not open test storage.'));
        request.onsuccess = () => resolve(request.result);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction('kv', 'readwrite');
        const store = transaction.objectStore('kv');
        store.put(seededFiles, 'zakamurai_file_contents');
        store.put(seededDiffs, 'zakamurai_pending_diffs');
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
          reject(transaction.error || new Error('Could not seed test storage.'));
      });
      database.close();

      localStorage.setItem('zakamurai_file_contents', JSON.stringify(seededFiles));
      localStorage.setItem('zakamurai_pending_diffs', JSON.stringify(seededDiffs));
      localStorage.setItem('zakamurai_pending_deletions', JSON.stringify({}));
      localStorage.setItem('zakamurai_is_sidebar_open', 'true');
      localStorage.setItem('zakamurai_expanded_folders', JSON.stringify({ src: true }));
    },
    { seededFiles: files, seededDiffs: pendingDiffs },
  );
}

async function waitForWorkspace(page: import('@playwright/test').Page) {
  await expect(page.getByText('Initializing workspace...')).not.toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('compile-btn').filter({ visible: true })).toBeVisible({
    timeout: 30_000,
  });
}

test.describe('editor recovery across saved buffers and AI review', () => {
  test(
    'restores the latest edit and pending AI diff after reload, then undoes the proposal',
    async ({ page }) => {
      test.setTimeout(120_000);

      await page.goto('/icon.png');
      await seedWorkspace(page, FILES, PENDING_DIFFS);
      await page.goto('/');
      await waitForWorkspace(page);

      await page.getByText('App.jsx', { exact: true }).first().click();
      const appEditor = page.getByRole('textbox', { name: 'Code editor: src/App.jsx' });
      await expect(appEditor).toHaveValue(ORIGINAL_APP);

      await appEditor.fill(CHECKPOINT_APP);
      await page.waitForTimeout(3_500);
      await appEditor.fill(LATEST_APP);
      await page.reload();
      await waitForWorkspace(page);

      const restoredEditor = page.getByRole('textbox', { name: 'Code editor: src/App.jsx' });
      await expect(restoredEditor).toHaveValue(LATEST_APP, { timeout: 30_000 });

      await page.getByText('Proposed.jsx', { exact: true }).first().click();
      const proposalEditor = page.getByRole('textbox', {
        name: 'Code editor: src/Proposed.jsx',
      });
      await expect(proposalEditor).toHaveValue(MODIFIED_PROPOSAL);
      await expect(page.getByText('Review AI Changes:')).toBeVisible();
      await page.getByText('Undo', { exact: true }).click();
      await expect(proposalEditor).toHaveValue(ORIGINAL_PROPOSAL);
      await expect(page.getByText('Review AI Changes:')).not.toBeVisible();
    },
  );
});
