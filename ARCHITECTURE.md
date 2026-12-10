# Project Architecture & State Management Rules

**CRITICAL INSTRUCTION FOR AI ASSISTANTS:** This project does **not** use Redux, Zustand, Recoil, or React Context + `useState` for **shared domain state**. Shared state uses the hierarchical Proxy system provided by the `triactor` package.

`Node.js` does use React `createContext` internally to walk the component tree — do not add a second global store on top of that.

## 1. Core Concepts

| Module               | Path                      | Role                                                                                               |
| -------------------- | ------------------------- | -------------------------------------------------------------------------------------------------- |
| **StateRoot / Node** | `triactor`                | Isolated state tree mirroring the React hierarchy. Stores attach to nodes.                         |
| **Store**            | `triactor`                | Callable proxy wrapper; mutations notify subscribers (microtask-batched).                          |
| **State**            | `triactor`                | `createState(displayName)` factory → component + hooks.                                            |
| **StateUtils**       | `src/utils/StateUtils.ts` | `setInDraft`, `updateInDraft`, `deleteInDraft`, `remapKeysInDraft`, `deleteKeysWithPrefixInDraft`. |

The application is wrapped in `<StateRoot>`. Domain stores (`AppState`, `EditorState`, …) are **bootstrapped in `App.tsx` on the root node** via `XState.useState(null, initial)`. Per-file UI stores pass `initial` under `<Node id={filePath}>` so they are scoped to that node.

Worker and diagnostic callbacks that cannot subscribe through React bind a store handle with `bindWebLLMStore` / `bindDiagnosticsState` and must clear it on unmount. Do not add other module-level stores.

## 2. Reading State

```javascript
import { EditorState } from '@/components/App/Views/EditorArea';

function MyComponent() {
  // Selector only controls which key changes trigger re-render.
  // The return value is always the full proxy store — not a primitive slice.
  const editorState = EditorState.useState(['fileContents', 'pendingDiffs']);
  const { fileContents } = editorState;

  // Read without subscribing (callbacks / hot paths):
  const passive = EditorState.usePassiveState();
}
```

`State.useFutureState` listens up the hierarchy until a store appears (rarely needed in production UI).

## 3. Mutating State (STRICT RULES)

Mutate by assigning on the proxy or via a draft callback. **Never** return a cloned root object from a setter.

### Shallow Mutation Only

The draft is a shallow clone of top-level keys. Nested maps must be **replaced** (or updated via StateUtils):

```javascript
editorState((draft) => {
  draft.fileContents = { ...draft.fileContents, [path]: nextContent };
  // or: setInDraft(draft, ['fileContents', path], nextContent);
});
```

**FORBIDDEN:**

- `draft.fileContents[path] = x` without reassigning `draft.fileContents`
- `delete draft.pendingDiffs[path]` without replacing the map (use `deleteInDraft`)
- `useState` for shared domain state
- Nested in-place array mutation (`draft.items.push(...)`)

## 4. Editor Content Model

| Layer               | Store                                           | Role                                                                                                                |
| ------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Committed workspace | `EditorState.fileContents`                      | Existing serialized workspace shape used by browser storage                                                         |
| Dirty buffers       | `EditorState.dirtyBufferContents`               | Path-keyed typing overlay; updated per keystroke and folded into the committed workspace after persistence succeeds |
| Typing surface      | `EditorAreaUiState.localContent`                | Per-file Node; immediate editor rendering, synced with the effective buffer                                         |
| AI review           | `EditorState.pendingDiffs` / `pendingDeletions` | Side-by-side review and undo; blocks LocalFS auto-save                                                              |

`readEffectiveFileContent` resolves one path from the dirty overlay before the committed map. `createEffectiveFileContentsSnapshot` materializes a workspace for explicit actions and persistence; render-time consumers can use the no-copy effective view. Build, AI context/validation, export, navigation, saves, and unload recovery must use the latest effective buffers. Background indexing and project-health work may wait for the idle snapshot. Typing must not rebuild the whole committed workspace map on each keystroke.

Browser persistence keeps the existing `fileContents` record and IndexedDB/localStorage keys. Editor snapshots persist after 3 seconds idle, with a 10-second maximum wait during continuous edits. After a successful write, only dirty paths that still match that snapshot are committed and cleared. A failed write leaves dirty buffers available in memory and for the synchronous beforeunload flush.

`applyAgentChanges` writes proposed text into `fileContents` immediately and records `pendingDiffs` for review. Build and Preview compile effective buffers, including unapproved AI diffs. Approve/undo restores or confirms those buffers and unblocks disk flush. Manual edits clear `pendingDiffs[path]`.

## 5. Reliability Boundaries

- AI changes are validated as project-relative paths before entering `fileContents` or
  `pendingDiffs`; absolute paths, traversal, duplicate targets, and malformed content are rejected.
- Storage uses IndexedDB first and localStorage second. `StorageHealthState` is transient UI state:
  it records `healthy`, `fallback`, or `write-failed` without changing persisted settings formats.
- Preview bridge handshakes validate configured origin, active iframe window, protocol version,
  session ID, and an ephemeral per-session capability before accepting or reconnecting a
  `MessagePort`. The service worker validates the capability and trusted source path even when its
  scope is `/`. Handshake, error, and reconnect `postMessage` calls must use an exact IDE origin —
  never `*`.

## 6. Component Generation Strategy

1. Prefer presentational components that receive props.
2. Containers subscribe with `XState.useState(...)` / `usePassiveState` and pass primitives down.
3. Treat `triactor` as the state implementation; do not add a second shared-state library.
4. For nested map updates, prefer `StateUtils` helpers so Proxy notifications always fire.

## 7. AI Pipeline

| Module              | Path                                    | Role                                                                                                                      |
| ------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Prompts**         | `src/components/AI/Prompts.tsx`         | System prompts and output format instructions                                                                             |
| **Processor**       | `src/components/AI/Processor/`          | Legacy SEARCH/REPLACE parser (tests/fixtures). `DiffEngine` and `PathResolver` are still used when staging agent changes. |
| **ChangeValidator** | `src/components/AI/ChangeValidator.tsx` | Path safety, syntax checks before staging                                                                                 |
| **Agent**           | `src/components/AI/Agent/`              | `ManagerRunner.ts` (`runManager`), `ActionLoop.ts` (`runActionLoop`), applier                                             |
| **WebLLM**          | `src/components/AI/WebLLMAPI.tsx`       | In-browser model inference                                                                                                |

Flow: user prompt → `runManager` (`src/components/AI/Agent/ManagerRunner.ts`) routes and collects workspace context → `runActionLoop` (`src/components/AI/Agent/ActionLoop.ts`) executes tool/write turns → `validateAIChanges` (`src/components/AI/ChangeValidator.tsx`) → `applyAgentChanges` writes `fileContents` and `pendingDiffs` → user reviews in the editor. Build/Preview already see the proposed buffers. LocalFS flush waits for approve.

AI changes must use project-relative paths. `validateAIChanges` rejects absolute paths, traversal, duplicates, and malformed content before staging. `replace_file_content` runs the same content suite after an exact SEARCH match; SEARCH/REPLACE never falls back to fuzzy matching.

## 8. Preview Security Model

- IDE and preview run on **different origins** in configured production deployments
  (`NEXT_PUBLIC_IDE_ORIGIN`, `NEXT_PUBLIC_PREVIEW_ORIGIN`). Direct `*.vercel.app`
  deployment URLs fail closed; users must open the IDE through its configured domain.
- PR staging uses one-label branch aliases under `*.staging.zakamurai.com` for the IDE and
  `*.preview.staging.zakamurai.com` for previews. Only hosts matching those exact suffixes are
  paired; the preview host derives its IDE origin from the same branch label.
- almostnode's Next.js preview server dispatches compatible Pages API Routes and App Router Route
  Handlers inside the browser runtime. This is not a production serverless environment: do not rely
  on private environment secrets or unsupported Node.js/server features there.
- `PreviewBridge` (IDE side) and `PreviewHost` (preview origin) exchange a one-time `zakamurai-preview-connect` handshake with protocol version, session ID, and an ephemeral random capability before transferring a `MessagePort` to the service worker.
- Preview error and reconnect messages pin `postMessage` to the IDE origin (`window.__zakamuraiPreviewParentOrigin`). Do not use wildcard target origins.
- `isValidPreviewHandshake` in `previewOrigins.ts` is shared — do not relax checks on one side only.
- In isolated mode, user project code never receives same-origin access to IDE storage, cookies,
  or the parent DOM. Same-origin preview is restricted to explicit local development.

## 9. Testing Expectations

- Unit tests: Vitest (`pnpm run test`, `pnpm run test:coverage`). Global coverage thresholds: 80%. AI modules (`src/components/AI/**`) target 85% in `vitest.config.ts`.
- Architecture: `pnpm run check:architecture` enforces styling and state patterns in `src/components/`, `src/utils/`, and `src/contracts/`.
- AI golden fixtures: `tests/ai-golden/` + `pnpm run test:promptfoo`.
- E2E: Playwright smoke (`test:e2e`), isolated preview security (`test:e2e:isolated`), visual regression (`test:visual:chromium` in CI).
- Pre-commit: lint-staged runs Biome and `vitest related` on changed files.

Contributors and agents should run `pnpm run verify` before opening a PR.
