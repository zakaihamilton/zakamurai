import ContextMenu from '@/components/ui/ContextMenu';
import { Icons } from '@/components/ui/Icons';
import Tooltip from '@/components/ui/Tooltip';
import { isMediaFile } from '@/utils/file';
import { getFileViews } from '@/utils/fileViews';
import sharedStyles from '../ContextMenuShared.module.css';
import styles from './SidebarContextMenu.module.css';
import type { SidebarContextMenuProps } from './sidebar-types';

type IconName = keyof typeof Icons;

export default function SidebarContextMenu({
  item,
  pathStr,
  isLoading,
  isExpanded,
  position,
  onClose,
  onStartCreate,
  onStartRename,
  onStartDelete,
  onOpenWith,
}: SidebarContextMenuProps) {
  const openWithViews = item.type === 'file' ? getFileViews(item.name) : [];

  return (
    <ContextMenu position={position} onClose={onClose}>
      <div className={sharedStyles.contextMenuHeader}>
        <span
          className={`${sharedStyles.headerTypeIcon} ${
            item.type === 'folder'
              ? sharedStyles.headerTypeIconFolder
              : sharedStyles.headerTypeIconFile
          }`}
        >
          {isLoading ? (
            <div className={styles.spinner} />
          ) : item.type === 'folder' ? (
            <Icons.Folder open={isExpanded} />
          ) : isMediaFile(item.name) ? (
            <Icons.Image />
          ) : (
            <Icons.File />
          )}
        </span>
        <div className={sharedStyles.headerTextContainer}>
          <Tooltip content={item.name} className={sharedStyles.headerTooltip}>
            <span className={sharedStyles.headerName}>{item.name}</span>
          </Tooltip>
          <Tooltip
            content={item.isRoot ? item.name : `/${pathStr}`}
            className={sharedStyles.headerTooltip}
          >
            <span className={sharedStyles.headerPath}>{item.isRoot ? 'Root' : `/${pathStr}`}</span>
          </Tooltip>
        </div>
      </div>
      <div className={sharedStyles.divider} />

      {item.type === 'folder' && (
        <>
          <button
            type="button"
            onClick={() => onStartCreate('file')}
            className={sharedStyles.contextMenuOption}
          >
            <Icons.FilePlus />
            New File
          </button>
          <button
            type="button"
            onClick={() => onStartCreate('folder')}
            className={sharedStyles.contextMenuOption}
          >
            <Icons.FolderPlus />
            New Folder
          </button>
          <div className={sharedStyles.divider} />
        </>
      )}
      {item.type === 'file' && (
        <>
          <div className={styles.sectionLabel}>Open With</div>
          {openWithViews.map((view) => {
            const Icon = Icons[view.icon as IconName] || Icons.File;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => onOpenWith(view.id)}
                className={sharedStyles.contextMenuOption}
              >
                <Icon />
                {view.label}
              </button>
            );
          })}
          <div className={sharedStyles.divider} />
        </>
      )}
      <button type="button" onClick={onStartRename} className={sharedStyles.contextMenuOption}>
        <Icons.Edit />
        Rename
      </button>
      {!item.isRoot && (
        <button
          type="button"
          onClick={onStartDelete}
          className={`${sharedStyles.deleteOption} ${sharedStyles.contextMenuOption}`}
        >
          <Icons.Trash />
          Delete
        </button>
      )}
    </ContextMenu>
  );
}
