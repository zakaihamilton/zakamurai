import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppState } from '@/components/App/AppState';
import { SidebarState } from '@/components/App/Panes/Sidebar';
import { TabState } from '@/components/App/Panes/TabBar';
import {
  NEXT_SERVER_PREVIEW_ADDRESS,
  NEXT_SERVER_PREVIEW_HTML,
  PreviewState,
} from '@/components/App/PreviewState';
import { EditorState } from '@/components/App/Views/EditorArea';
import { LogState } from '@/components/App/Views/LogArea';
import { useFileSystem } from '@/components/Storage';
import { ProblemsState } from '@/components/Workspace';
import { createMockEditorState } from '@/test-utils/editorMocks';
import { asMockUseFileSystem } from '@/test-utils/fsMocks';
import {
  makeAppState,
  makeLogState,
  makePreviewState,
  makeProblemsState,
  makeSidebarState,
  makeTabState,
} from '@/test-utils/stateMocks';
import useProjectCompiler from './ProjectCompiler';

const addNotification = vi.fn();
const compilerReset = vi.fn();
const compilerCompile = vi.fn();
let compilerContainer: {
  devServerKind?: 'next' | 'vite';
  serverBridge?: Record<string, unknown>;
  vfs: {
    existsSync: (path: string) => boolean;
    readFileSync: (path: string, encoding: string) => string;
    writeFileSync: (path: string, contents: string) => void;
  };
} | null = null;

vi.mock('@/components/ui/Notification', () => ({
  useNotification: () => ({
    addNotification,
  }),
}));

vi.mock('@/components/Storage', () => ({
  useFileSystem: vi.fn(() => ({ mode: null, rootHandle: null })),
}));

vi.mock('@/components/App/AppState', () => ({
  AppState: {
    useState: vi.fn(),
  },
}));

vi.mock('@/components/App/Panes/TabBar', () => ({
  TabState: {
    usePassiveState: vi.fn(() => Object.assign(vi.fn(), { activeTabId: null, openTabs: [] })),
  },
}));

vi.mock('@/components/App/Panes/Sidebar', () => ({
  SidebarState: {
    useState: vi.fn(() => ({ folderTree: [] })),
  },
}));

vi.mock('@/components/App/Views/EditorArea', () => ({
  EditorState: {
    usePassiveState: vi.fn(() => ({ fileContents: {} })),
  },
}));

vi.mock('@/components/App/Views/LogArea', () => ({
  LogState: {
    usePassiveState: vi.fn(() => vi.fn()),
    useState: vi.fn(() => ({ isSystemProcessing: false })),
  },
}));

vi.mock('@/components/App/PreviewState', () => ({
  NEXT_SERVER_PREVIEW_ADDRESS: '/preview/__next_server__',
  NEXT_SERVER_PREVIEW_HTML:
    '<!doctype html><html><head><title>Next.js server preview</title></head><body></body></html>',
  PreviewState: {
    usePassiveState: vi.fn(),
  },
}));

vi.mock('@/components/Workspace', () => ({
  ProblemsState: {
    usePassiveState: vi.fn(),
  },
}));

vi.mock('@/utils/compiler', () => ({
  Compiler: class {
    static reset(...args: unknown[]) {
      return compilerReset(...args);
    }

    container = compilerContainer;

    compile(...args: unknown[]) {
      return compilerCompile(...args);
    }
  },
}));

function renderCompilerHook(editorState = createMockEditorState()) {
  const mockLogState = makeLogState();
  const mockPreviewState = makePreviewState();
  const mockTabState = makeTabState();
  vi.mocked(LogState.usePassiveState).mockReturnValue(mockLogState);
  vi.mocked(PreviewState.usePassiveState).mockReturnValue(mockPreviewState);
  vi.mocked(TabState.usePassiveState).mockReturnValue(mockTabState);
  vi.mocked(useFileSystem).mockReturnValue(asMockUseFileSystem());
  vi.mocked(AppState.useState).mockReturnValue(makeAppState());
  vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState());
  vi.mocked(EditorState.usePassiveState).mockReturnValue(editorState);
  vi.mocked(LogState.useState).mockReturnValue(makeLogState({ isSystemProcessing: false }));
  vi.mocked(ProblemsState.usePassiveState).mockReturnValue(makeProblemsState());

  const rendered = renderHook(() => useProjectCompiler());
  return { ...rendered, mockTabState, mockLogState, mockPreviewState };
}

describe('useProjectCompiler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    compilerContainer = null;
    compilerReset.mockResolvedValue(undefined);
    compilerCompile.mockResolvedValue(undefined);
  });

  it('returns compilation control functions', () => {
    const { result } = renderCompilerHook();

    expect(result.current.handleCompile).toBeTypeOf('function');
    expect(result.current.handleRebuild).toBeTypeOf('function');
    expect(result.current.handleOpenLog).toBeTypeOf('function');
    expect(result.current.handleOpenPreview).toBeTypeOf('function');
    expect(result.current.handleClearFS).toBeTypeOf('function');
  });

  it('triggers log sync layout requests', () => {
    const { result, mockTabState } = renderCompilerHook();

    act(() => {
      result.current.handleOpenLog();
    });

    expect(mockTabState).toHaveBeenCalled();
  });

  it('clears the filesystem and logs success', async () => {
    const { result, mockPreviewState, mockLogState, mockTabState } = renderCompilerHook();

    await act(async () => {
      await result.current.handleClearFS();
    });

    expect(compilerReset).toHaveBeenCalled();
    expect(mockPreviewState).toHaveBeenCalled();
    expect(mockLogState).toHaveBeenCalled();
    const logUpdater = mockLogState.mock.calls.at(-1)?.[0];
    expect(logUpdater).toBeTypeOf('function');
    const draft = { logs: [] as Array<{ text: string }> };
    logUpdater?.(draft);
    expect(draft.logs.at(-1)?.text).toBe(
      'Virtual filesystem cleared. Next compile will start fresh.',
    );
    expect(mockTabState).toHaveBeenCalled();
    expect(addNotification).not.toHaveBeenCalledWith(expect.anything(), 'error');
  });

  it('resets the compiler before compiling on rebuild', async () => {
    const { result } = renderCompilerHook();

    await act(async () => {
      await result.current.handleRebuild();
    });

    expect(compilerReset).toHaveBeenCalledBefore(compilerCompile);
    expect(compilerCompile).toHaveBeenCalled();
  });

  it('builds with the latest dirty editor buffers', async () => {
    const editorState = createMockEditorState({
      fileContents: { 'src/App.jsx': 'committed source' },
      dirtyBufferContents: { 'src/App.jsx': 'latest typed source' },
    });
    const { result } = renderCompilerHook(editorState);

    await act(async () => {
      await result.current.handleCompile(true);
    });

    expect(compilerCompile).toHaveBeenCalledWith(expect.anything(), [], {
      'src/App.jsx': 'latest typed source',
    });
  });

  it('preserves an AI preview while finalizing silent compile state', async () => {
    const html = '<!doctype html><html><body>Preview</body></html>';
    const existingHtml = `${html}\n<!-- zakamurai-ai-preview:123 -->`;
    const readFileSync = vi.fn(() => html);
    const writeFileSync = vi.fn();
    compilerContainer = {
      vfs: {
        existsSync: vi.fn(() => true),
        readFileSync,
        writeFileSync,
      },
    };
    const { result, mockPreviewState, mockTabState } = renderCompilerHook();
    mockPreviewState((draft) => {
      draft.htmlContent = existingHtml;
    });

    await act(async () => {
      await result.current.handleCompile(true);
    });

    expect(mockPreviewState.htmlContent).toBe(existingHtml);
    expect(mockPreviewState.compileStatus).toBe('success');
    expect(mockPreviewState.compilePhase).toBeNull();
    expect(mockPreviewState.lastCompileAt).toEqual(expect.any(Number));
    expect(writeFileSync).toHaveBeenCalledWith('/index.html', html);
    expect(mockTabState.activeTabId).toBeNull();
    expect(addNotification).toHaveBeenCalledWith('Project compiled successfully', 'success');
    expect(readFileSync).toHaveBeenCalledWith('/dist/index.html', 'utf8');
  });

  it('removes the AI preview marker on a normal compile', async () => {
    const html = '<!doctype html><html><body>Preview</body></html>';
    compilerContainer = {
      vfs: {
        existsSync: vi.fn(() => true),
        readFileSync: vi.fn(() => html),
        writeFileSync: vi.fn(),
      },
    };
    const { result, mockPreviewState } = renderCompilerHook();
    mockPreviewState((draft) => {
      draft.htmlContent = `${html}\n<!-- zakamurai-ai-preview:123 -->`;
    });

    await act(async () => {
      await result.current.handleCompile();
    });

    expect(mockPreviewState.htmlContent).toBe(html);
  });

  it('opens the isolated preview against the running Next.js server', async () => {
    compilerContainer = {
      devServerKind: 'next',
      serverBridge: {},
      vfs: {
        existsSync: vi.fn(() => false),
        readFileSync: vi.fn(() => ''),
        writeFileSync: vi.fn(),
      },
    };
    const { result, mockPreviewState, mockTabState } = renderCompilerHook();

    await act(async () => {
      await result.current.handleCompile();
    });

    expect(mockPreviewState.htmlContent).toBe(NEXT_SERVER_PREVIEW_HTML);
    expect(mockPreviewState.previewAddress).toBe(NEXT_SERVER_PREVIEW_ADDRESS);
    expect(mockPreviewState.isCompilerReady).toBe(true);
    expect(mockTabState.activeTabId).toBe('preview');
  });

  it('notifies and logs on clear filesystem failure without throwing', async () => {
    compilerReset.mockRejectedValue(new Error('OPFS locked'));
    const { result, mockLogState } = renderCompilerHook();

    await act(async () => {
      await expect(result.current.handleClearFS()).resolves.toBeUndefined();
    });

    expect(addNotification).toHaveBeenCalledWith(
      'Failed to clear filesystem: OPFS locked',
      'error',
    );
    expect(mockLogState).toHaveBeenCalled();
    const logUpdater = mockLogState.mock.calls.at(-1)?.[0];
    expect(logUpdater).toBeTypeOf('function');
    const draft = { logs: [] as Array<{ text: string }> };
    logUpdater?.(draft);
    expect(draft.logs.at(-1)?.text).toBe('Failed to clear filesystem: OPFS locked');
  });
});
