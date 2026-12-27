import { forwardRef, useCallback } from "react";
import { VirtuosoGrid, type GridComponents } from "react-virtuoso";
import { useTranslation } from "react-i18next";
import type { MediaItem } from "../types";
import { thumbUrl } from "../api";
import { formatDateShort, formatDuration } from "../utils";
import { FolderIcon, SearchIcon } from "./icons";

interface Props {
  photos: MediaItem[];
  stale: boolean;
  onSelect: (index: number) => void;
  filtered: boolean;
  onResetFilters: () => void;
  onOpenFolder: () => void;
  onRescan: () => void;
}

// Virtuoso 需要稳定的容器组件来承载 grid 布局（用库的类型，避免 any）
const gridComponents: GridComponents = {
  List: forwardRef(({ style, children, className }, ref) => (
    <div
      ref={ref as React.Ref<HTMLDivElement>}
      style={style}
      className={`grid ${className ?? ""}`.trim()}
    >
      {children}
    </div>
  )),
  Item: ({ children, ...props }) => (
    <div {...props} className="grid__item">
      {children}
    </div>
  ),
};

export default function PhotoGrid({ photos, stale, onSelect, filtered, onResetFilters, onOpenFolder, onRescan }: Props) {
  const { t } = useTranslation();
  const itemContent = useCallback(
    (index: number) => {
      const p = photos[index];
      if (!p) return null;
      return (
        <button
          className="cell"
          onClick={() => onSelect(index)}
          disabled={stale}
          title={p.filename}
          aria-label={t("grid.view", { name: p.filename })}
        >
          <img
            className="cell__img"
            src={thumbUrl(p.id, p.mtime)}
            alt={p.filename}
            loading="lazy"
            draggable={false}
            // 虚拟滚动会复用 DOM：broken 类必须在下一次加载成功时对称清除，
            // 否则复用该节点的正常图片会被永久隐藏
            onError={(e) => e.currentTarget.classList.add("cell__img--broken")}
            onLoad={(e) => e.currentTarget.classList.remove("cell__img--broken")}
          />
          <span className="cell__fallback">{t("grid.previewUnavailable")}</span>
          {p.kind === "video" && (
            <>
              <span className="cell__play" aria-hidden>
                <svg viewBox="0 0 24 24" width="20" height="20">
                  <path d="M8 5v14l11-7z" fill="currentColor" />
                </svg>
              </span>
              {p.duration ? (
                <span className="cell__duration">{formatDuration(p.duration)}</span>
              ) : null}
            </>
          )}
          <div className="cell__overlay">
            <span className="cell__name">{p.filename}</span>
            <span className="cell__date">{formatDateShort(p.taken_at)}</span>
          </div>
        </button>
      );
    },
    [photos, stale, onSelect, t]
  );

  if (photos.length === 0) {
    return (
      <div className="grid-empty">
        {filtered ? <SearchIcon size={28} /> : <FolderIcon size={28} />}
        <p className="grid-empty__title">{t(filtered ? "grid.empty" : "grid.folderEmpty")}</p>
        <span className="grid-empty__hint">{t(filtered ? "grid.emptyHint" : "grid.folderEmptyHint")}</span>
        <div className="grid-empty__actions">
          {filtered ? (
            <button className="btn" onClick={onResetFilters}>{t("grid.resetFilters")}</button>
          ) : (
            <>
              <button className="btn" onClick={onOpenFolder}>{t("welcome.open")}</button>
              <button className="btn" onClick={onRescan}>{t("toolbar.rescan")}</button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <VirtuosoGrid
      className="grid-scroller"
      aria-busy={stale}
      totalCount={photos.length}
      overscan={600}
      components={gridComponents}
      itemContent={itemContent}
    />
  );
}
