import ContextMenu from '@/components/ui/ContextMenu';
import { Icons } from '@/components/ui/Icons';
import Tooltip from '@/components/ui/Tooltip';
import { isMediaFile } from '@/utils/file';
import sharedStyles from '../ContextMenuShared.module.css';
import styles from './TabContextMenu.module.css';
import type { TabContextMenuProps } from './tab-types';

export default function TabContextMenu({
  tab,
  position,
  onClose,
  onCloseTab,
  onCloseOthers,
  onCloseToLeft,
  onCloseToRight,
  onCloseAll,
}: TabContextMenuProps) {
  if (!tab) return null;

  const getSubLabel = () => {
    if (tab.type === 'file') {
      return `/${tab.id}`;
    }
    if (tab.type === 'logs') {
      return 'AI Logs';
    }
    if (tab.type === 'preview') {
      return 'Preview Pane';
    }
    if (tab.type === 'project-info') {
      return 'Project Info';
    }
    if (tab.type === 'start-options') {
      return 'Choose a starting point';
    }
    if (tab.type === 'readiness') {
      return 'Readiness';
    }
    return 'System Tab';
  };

  return (
    <ContextMenu position={position} onClose={onClose}>
      <div className={sharedStyles.contextMenuHeader}>
        <span className={`${sharedStyles.headerTypeIcon} ${sharedStyles.headerTypeIconAccent}`}>
          {tab.type === 'logs' ? (
            <Icons.BotSmall />
          ) : tab.type === 'preview' ? (
            <Icons.Globe />
          ) : tab.type === 'project-info' ? (
            <Icons.Info />
          ) : tab.type === 'start-options' ? (
            <Icons.Grid />
          ) : tab.type === 'readiness' ? (
            <Icons.AlertCircle />
          ) : isMediaFile(tab.file?.name) ? (
            <Icons.Image />
          ) : (
            <Icons.File />
          )}
        </span>
        <div className={sharedStyles.headerTextContainer}>
          <Tooltip content={tab.label} className={sharedStyles.headerTooltip}>
            <span className={sharedStyles.headerName}>{tab.label}</span>
          </Tooltip>
          <Tooltip content={getSubLabel()} className={sharedStyles.headerTooltip}>
            <span className={sharedStyles.headerPath}>{getSubLabel()}</span>
          </Tooltip>
        </div>
      </div>
      <div className={sharedStyles.divider} />

      <button
        type="button"
        onClick={() => {
          onCloseTab(tab.id);
          onClose();
        }}
        className={styles.contextMenuOption}
      >
        <Icons.Close />
        Close Tab
      </button>

      <button
        type="button"
        onClick={() => {
          onCloseOthers(tab.id);
          onClose();
        }}
        className={styles.contextMenuOption}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="2" y="5" width="14" height="14" rx="2" ry="2" />
          <path d="M16 9h4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-2" />
          <line x1="8" y1="10" x2="12" y2="14" />
          <line x1="12" y1="10" x2="8" y2="14" />
        </svg>
        Close Others
      </button>

      <button
        type="button"
        onClick={() => {
          onCloseToLeft(tab.id);
          onClose();
        }}
        className={styles.contextMenuOption}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="20" y1="12" x2="8" y2="12" />
          <polyline points="14 6 8 12 14 18" />
          <line x1="4" y1="6" x2="4" y2="18" />
        </svg>
        Close to the Left
      </button>

      <button
        type="button"
        onClick={() => {
          onCloseToRight(tab.id);
          onClose();
        }}
        className={styles.contextMenuOption}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="4" y1="12" x2="16" y2="12" />
          <polyline points="10 6 16 12 10 18" />
          <line x1="20" y1="6" x2="20" y2="18" />
        </svg>
        Close to the Right
      </button>

      <div className={sharedStyles.divider} />

      <button
        type="button"
        onClick={() => {
          onCloseAll();
          onClose();
        }}
        className={`${sharedStyles.deleteOption} ${styles.contextMenuOption}`}
      >
        <Icons.ListX />
        Close All Tabs
      </button>
    </ContextMenu>
  );
}
