import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AppState } from '@/components/App/AppState';
import { PromptState, SidebarState, TabState } from '@/components/App/Panes';
import {
  makeAppState,
  makePromptState,
  makeSidebarState,
  makeTabState,
} from '@/test-utils/stateMocks';
import WorkspaceArea from './WorkspaceArea';

const previewModule = vi.hoisted(() => ({
  promise: null as Promise<void> | null,
  resolve: null as (() => void) | null,
}));

vi.mock('@/components/App/AppState', () => ({ AppState: { useState: vi.fn() } }));
vi.mock('@/components/App/Panes', () => ({
  TabState: { useState: vi.fn() },
  SidebarState: { useState: vi.fn() },
  PromptState: { useState: vi.fn() },
  TabBar: () => <div data-testid="tab-bar" />,
  Prompt: () => <div data-testid="prompt" />,
}));
vi.mock('@/components/ui/Resizer', () => ({
  default: ({
    onResize,
    onResizeStart,
    onResizeEnd,
    onDoubleClick,
  }: {
    onResize?: (clientX: number) => void;
    onResizeStart?: () => void;
    onResizeEnd?: () => void;
    onDoubleClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label="Resize"
      data-testid="resizer"
      onMouseDown={onResizeStart}
      onMouseUp={onResizeEnd}
      onDoubleClick={onDoubleClick}
      onMouseMove={(e) => onResize?.(e.clientX)}
    />
  ),
}));
vi.mock('../Views/EditorArea', () => ({
  default: () => <div data-testid="editor-area" />,
}));
vi.mock('../Views/Welcome', () => ({
  default: () => <div data-testid="welcome" />,
}));
vi.mock('../Views/LogArea', () => ({ default: () => <div data-testid="log-area" /> }));
vi.mock('../Views/PreviewArea', () => ({
  default: () => {
    if (previewModule.promise) throw previewModule.promise;
    return <div data-testid="preview-area" />;
  },
}));
vi.mock('../Views/ProjectInfo', () => ({ default: () => <div data-testid="project-info" /> }));
vi.mock('../Views/Instructions', () => ({ default: () => <div data-testid="instructions" /> }));
vi.mock('../Views/Readiness', () => ({ default: () => <div data-testid="readiness" /> }));
vi.mock('../Views/TokenBreakdown', () => ({
  default: () => <div data-testid="token-breakdown" />,
}));
vi.mock('../Views/ImageViewer', () => ({ default: () => <div data-testid="image-viewer" /> }));
vi.mock('../Views/AISection', () => ({ default: () => <div data-testid="ai-section" /> }));
vi.mock('triactor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('triactor')>()),
  Node: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

describe('WorkspaceArea', () => {
  it('renders welcome when no active tab', () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(makeTabState({ openTabs: [], activeTabId: null }));
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: true }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    expect(screen.getByTestId('tab-bar')).toBeDefined();
    expect(screen.getByTestId('welcome')).toBeDefined();
    expect(screen.getByTestId('prompt')).toBeDefined();
  });

  it('renders the editor for a file tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [
          {
            id: 'src/App.jsx',
            type: 'file',
            label: 'App.jsx',
            file: { name: 'App.jsx', path: ['src', 'App.jsx'] },
          },
        ],
        activeTabId: 'src/App.jsx',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('editor-area')).toBeDefined());
  });

  it('renders log area for logs tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [{ id: 'logs', type: 'logs', label: 'Logs' }],
        activeTabId: 'logs',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('log-area')).toBeDefined());
  });

  it('keeps the editor visible while an inactive preview is still loading', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [
          {
            id: 'src/App.jsx',
            type: 'file',
            label: 'App.jsx',
            file: { name: 'App.jsx', path: ['src', 'App.jsx'] },
          },
        ],
        activeTabId: 'src/App.jsx',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    const { rerender } = render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('editor-area')).toBeDefined());

    let resolvePreviewLoad = () => {};
    previewModule.promise = new Promise<void>((resolve) => {
      resolvePreviewLoad = resolve;
    });
    previewModule.resolve = () => {
      previewModule.promise = null;
      resolvePreviewLoad();
    };
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [
          {
            id: 'src/App.jsx',
            type: 'file',
            label: 'App.jsx',
            file: { name: 'App.jsx', path: ['src', 'App.jsx'] },
          },
          { id: 'preview', type: 'preview', label: 'Preview' },
        ],
        activeTabId: 'src/App.jsx',
      }),
    );
    rerender(<WorkspaceArea />);

    expect(screen.getByTestId('editor-area')).toBeDefined();
    expect(screen.queryByTestId('preview-area')).toBeNull();

    await act(async () => {
      previewModule.resolve?.();
      await Promise.resolve();
    });
    expect(await screen.findByTestId('preview-area')).toBeDefined();
    previewModule.promise = null;
    previewModule.resolve = null;
  });

  it('renders project info for project-info tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [{ id: 'info', type: 'project-info', label: 'Info' }],
        activeTabId: 'info',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('project-info')).toBeDefined());
  });

  it('renders instructions for instructions tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [{ id: 'instructions', type: 'instructions', label: 'Instructions' }],
        activeTabId: 'instructions',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('instructions')).toBeDefined());
  });

  it('renders readiness for readiness tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [{ id: 'readiness', type: 'readiness', label: 'Readiness' }],
        activeTabId: 'readiness',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('readiness')).toBeDefined());
  });

  it('renders token breakdown tab type', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [{ id: 'tokens', type: 'token-breakdown', label: 'Tokens' }],
        activeTabId: 'tokens',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('token-breakdown')).toBeDefined());
  });

  it('renders an expanded AI pane section in a tab', async () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(
      makeTabState({
        openTabs: [
          { id: 'ai-section:reasoning', type: 'ai-section', label: 'Progress & Reasoning' },
        ],
        activeTabId: 'ai-section:reasoning',
      }),
    );
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: false }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    await waitFor(() => expect(screen.getByTestId('ai-section')).toBeDefined());
  });

  it('hides resizer on mobile', () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: true }));
    vi.mocked(TabState.useState).mockReturnValue(makeTabState());
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: true }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState());

    render(<WorkspaceArea />);
    expect(screen.queryByTestId('resizer')).toBeNull();
  });

  it('shows resizer on desktop when AI input is open', () => {
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(makeTabState());
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: true }));
    vi.mocked(PromptState.useState).mockReturnValue(makePromptState({ promptWidth: 360 }));

    render(<WorkspaceArea />);
    expect(screen.getByTestId('resizer')).toBeDefined();
  });

  it('updates prompt width on resize', () => {
    const promptState = makePromptState({ promptWidth: 360 });
    vi.mocked(AppState.useState).mockReturnValue(makeAppState({ isMobile: false }));
    vi.mocked(TabState.useState).mockReturnValue(makeTabState());
    vi.mocked(SidebarState.useState).mockReturnValue(makeSidebarState({ showAIInput: true }));
    vi.mocked(PromptState.useState).mockReturnValue(promptState);

    const { getByTestId } = render(<WorkspaceArea />);
    fireEvent.mouseMove(getByTestId('resizer'), { clientX: 100 });
    expect(promptState).toHaveBeenCalled();
  });
});
