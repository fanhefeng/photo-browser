import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import i18n, { translateBackendError } from "./i18n";
import "./App.css";

import type { Facets, Filter, MediaItem } from "./types";
import { emptyFilter } from "./types";
import {
  appInfo,
  cancelScan,
  dragWindow,
  getFacets,
  pickDirectory,
  queryPhotos,
  scanDirectory,
  setLocale,
  videoSupport,
} from "./api";
import Toolbar from "./components/Toolbar";
import Sidebar, { facetLabel } from "./components/Sidebar";
import PhotoGrid from "./components/PhotoGrid";
import Lightbox from "./components/Lightbox";
import UpdateBanner from "./components/UpdateBanner";
import SettingsDialog from "./components/SettingsDialog";
import { CloseIcon, GearIcon } from "./components/icons";
import Welcome from "./components/Welcome";
import { clearRecentFolders, readRecentFolders, rememberFolder } from "./recentFolders";

export default function App() {
  const { t } = useTranslation();
  const [recentFolders, setRecentFolders] = useState(readRecentFolders);
  const scanIdRef = useRef(0);
  useEffect(() => () => { scanIdRef.current += 1; }, []);
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(emptyFilter());
  const [photos, setPhotos] = useState<MediaItem[]>([]);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [scanning, setScanning] = useState(false);
  const scanInFlight = useRef(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanIncomplete, setScanIncomplete] = useState(false);
  const [queryState, setQueryState] = useState<"loading" | "ready" | "failed">("loading");
  const [queryError, setQueryError] = useState("");
  const [facetError, setFacetError] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // 查询命中结果上限（独立于 notice：扫描完成的提示不该把它顶掉，反之亦然）
  const [truncated, setTruncated] = useState(false);
  const [videoOk, setVideoOk] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 扫描完成后 +1，触发重新查询（避免事件监听里捕获到过期的 refresh）
  const [reloadKey, setReloadKey] = useState(0);
  // 侧边栏宽度（可拖拽调整，记忆到 localStorage）
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("sidebarWidth"));
      return saved >= 180 && saved <= 480 ? saved : 224;
    } catch { return 224; }
  });
  const [resizing, setResizing] = useState(false);

  // —— 启动时检测视频工具是否可用，并打印环境/目录信息 ——
  useEffect(() => {
    let alive = true;
    videoSupport()
      .then(setVideoOk)
      .catch(() => setVideoOk(true));
    appInfo()
      .then((info) => {
        if (!alive) return;
        // Explicit debug-only smoke test, limited to the marked QA data root.
        if (import.meta.env.DEV && info.qa_directory) openDirectory(info.qa_directory);
        console.info(
          `[环境] ${info.env}\n数据目录: ${info.data_dir}\n缓存目录: ${info.cache_dir}\n日志目录: ${info.log_dir}\n索引库: ${info.db_path}`
        );
      })
      .catch(() => {});
    // 同步实际语言给后端，让原生菜单跟随
    setLocale(i18n.language.startsWith("zh") ? "zh" : "en").catch(() => {});
    // 监听原生菜单的语言切换，同步前端 i18n
    const un = listen<string>("locale-changed", (e) => {
      void i18n.changeLanguage(e.payload);
    });
    // 原生菜单「设置…」(⌘,) 打开设置弹窗
    const unSettings = listen("open-settings", () => setSettingsOpen(true));
    return () => {
      alive = false;
      void un.then((f) => f());
      void unSettings.then((f) => f());
    };
  }, []);

  // —— 监听扫描进度事件 ——
  useEffect(() => {
    const unlistenProgress = listen<{ done: number; total: number }>(
      "scan-progress",
      (e) => { if (scanInFlight.current) setProgress(e.payload); }
    );
    // scan-done arrives before Rust releases the scan lock. The resolved command
    // carries the same report; only that response can unlock controls and refresh.
    // 查看器窗口里删除了文件：刷新网格（未打开目录时 reloadKey 变化无副作用）
    const unlistenTrashed = listen("media-trashed", () => setReloadKey((k) => k + 1));
    return () => {
      void unlistenProgress.then((f) => f());
      void unlistenTrashed.then((f) => f());
    };
  }, []);

  // —— 拉取照片列表 + 分面（带防抖，避免连续勾选时频繁查询）——
  // 请求序号：只采纳最新一次请求的响应，丢弃在途的过期响应（防乱序覆盖）
  const reqIdRef = useRef(0);
  // photos 的实时镜像：列表刷新时按 id 重定位大图，避免闭包读到旧列表
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => {
    // 新意图立即使旧请求过期，不能等到防抖结束才作废：旧目录的响应
    // 可能恰好在这 120ms 内回来，把已清空的新目录重新填成旧照片。
    const myId = ++reqIdRef.current;
    if (!rootPath) return;
    setQueryState("loading");
    const timer = window.setTimeout(() => {
      const f = { ...filter, root: rootPath };
      // Each response owns its own state. Facet/count failure must not discard
      // successfully loaded media, and a late previous request owns neither.
      void getFacets(rootPath).then((fc) => {
        if (myId !== reqIdRef.current) return;
        setFacets(fc);
        setFacetError(false);
      }).catch(() => {
        if (myId !== reqIdRef.current) return;
        setFacets(null);
        setFacetError(true);
      });
      void queryPhotos(f).then((list) => {
        if (myId !== reqIdRef.current) return;
        // 大图开着时列表被替换（查看器删除/重扫）：按 id 重定位，
        // 原图已不在则关闭大图——不能让下标静默指向另一张
        setLightboxIndex((prev) => {
          if (prev === null) return prev;
          const curId = photosRef.current[prev]?.id;
          const ni = list.items.findIndex((p) => p.id === curId);
          return ni >= 0 ? ni : null;
        });
        setPhotos(list.items);
        // 结果被上限截断：必须显式告诉用户还有照片没显示出来，
        // 否则"少了几万张"和"就这么多"在界面上长得一模一样
        setTruncated(list.truncated);
        setQueryState("ready");
      }).catch((e) => {
        if (myId !== reqIdRef.current) return;
        setPhotos([]);
        setLightboxIndex(null);
        setTruncated(false);
        setQueryState("failed");
        setQueryError(i18n.t("error.loadFailed", { msg: String(e) }));
      });
    }, 120);
    return () => {
      window.clearTimeout(timer);
      ++reqIdRef.current;
    };
  }, [filter, rootPath, reloadKey]);

  // —— 选目录并扫描 ——
  const handleOpen = async () => {
    // 后端拒绝并发扫描；扫描中先切了 rootPath 会造成"新目录 + 空网格 + 报错"的撕裂态
    if (scanInFlight.current) return;
    // onClick 不接管返回的 Promise：这里不自己 catch 的话，选目录失败会变成
    // 一个没人处理的 rejection，用户界面上什么也看不到。
    let dir: string | null;
    try {
      dir = await pickDirectory();
    } catch (e) {
      setError(i18n.t("error.loadFailed", { msg: String(e) }));
      return;
    }
    if (!dir) return;
    openDirectory(dir);
  };

  const openDirectory = (dir: string) => {
    if (scanInFlight.current) return;
    ++reqIdRef.current;
    setRootPath(dir);
    setFilter(emptyFilter());
    // 切换目录时清空上一目录的网格/分面与大图，避免短暂残留与误点
    setPhotos([]);
    setFacets(null);
    setFacetError(false);
    setQueryState("loading");
    setLightboxIndex(null);
    setTruncated(false);
    startScan(dir, rootPath === null);
  };

  const startScan = (dir: string, returnHomeOnError = false) => {
    if (scanInFlight.current) return;
    scanInFlight.current = true;
    const scanId = ++scanIdRef.current;
    setError(null);
    setScanError(null);
    setScanIncomplete(false);
    setNotice(null);
    setScanning(true);
    setProgress({ done: 0, total: 0 });
    scanDirectory(dir).then((summary) => {
      if (scanId !== scanIdRef.current) return;
      const incomplete = summary.cancelled || summary.walk_errors > 0 || summary.failed > 0;
      setScanIncomplete(incomplete);
      if (!incomplete) {
        setRecentFolders(rememberFolder(dir));
      }
      const notices = summary.cancelled
        ? [i18n.t("error.scanCancelled")]
        : [
            summary.failed > 0 ? i18n.t("error.filesUnprocessed", { count: summary.failed }) : null,
            summary.walk_errors > 0 ? i18n.t("error.dirsUnreadable", { count: summary.walk_errors }) : null,
          ].filter((s): s is string => s !== null);
      setNotice(notices.length > 0 ? notices.join(" ") : null);
      ++reqIdRef.current;
      setQueryState("loading");
      setReloadKey((k) => k + 1);
    }).catch((err) => {
      if (scanId !== scanIdRef.current) return;
      const message = i18n.t("error.scanFailed", { msg: translateBackendError(err) });
      if (returnHomeOnError) {
        setError(message);
        ++reqIdRef.current;
        setRootPath(null);
      } else {
        setScanError(message);
      }
    }).finally(() => {
      if (scanId !== scanIdRef.current) return;
      scanInFlight.current = false;
      setScanning(false);
      setProgress(null);
    });
  };

  const patchFilter = (patch: Partial<Filter>) => {
    ++reqIdRef.current;
    setQueryState("loading");
    setFilter((f) => ({ ...f, ...patch }));
  };
  const reload = () => {
    ++reqIdRef.current;
    setQueryState("loading");
    setReloadKey((k) => k + 1);
  };
  const hasFilters = Boolean(filter.text?.trim() || (filter.group_dim && filter.group_key));
  const clearFilters = () =>
    patchFilter({ text: "", group_dim: undefined, group_key: undefined });
  const collectionTitle = filter.text?.trim()
    ? t("grid.searchResults")
    : filter.group_dim && filter.group_key
      ? facetLabel(filter.group_dim, filter.group_key, t)
      : t("sidebar.allMedia");

  // 拖拽调整侧边栏宽度：限制在 180–480px，松手时记忆
  const startResize = (startX: number) => {
    const startW = sidebarWidth;
    let lastW = startW;
    setResizing(true);
    const onMove = (ev: MouseEvent) => {
      lastW = Math.min(480, Math.max(180, startW + ev.clientX - startX));
      setSidebarWidth(lastW);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setResizing(false);
      try { localStorage.setItem("sidebarWidth", String(lastW)); } catch { /* keep current session */ }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="app">
      {rootPath ? (
        <Toolbar
          rootPath={rootPath}
          filter={filter}
          onChange={patchFilter}
          onOpen={handleOpen}
          onRescan={() => rootPath && startScan(rootPath)}
          onCancel={() => cancelScan().catch(() => {})}
          onSettings={() => setSettingsOpen(true)}
          scanning={scanning}
          // 首次导入时主区域已有唯一的进度显示（Importing），工具栏不再重复；
          // 增量重扫（网格有内容、主区域不显示导入页）仍走工具栏进度
          progress={photos.length === 0 ? null : progress}
        />
      ) : (
        // 空状态：不显示工具栏，拖动条容纳红绿灯 + 右侧设置入口
        <div
          className="dragbar"
          onMouseDown={(e) => {
            // 仅空白区拖动窗口，别把齿轮按钮的点击吃掉
            if (e.target === e.currentTarget) {
              dragWindow(e.nativeEvent.offsetX, e.buttons);
            }
          }}
        >
          <button
            className="btn btn--icon"
            onClick={() => setSettingsOpen(true)}
            title={t("settings.title")}
            aria-label={t("settings.title")}
          >
            <GearIcon />
          </button>
        </div>
      )}

      <UpdateBanner />
      {!videoOk && (
        <Banner
          tone="warn"
          text={t("banner.ffmpegMissing")}
          onDismiss={() => setVideoOk(true)}
        />
      )}
      {error && <Banner tone="error" text={error} onDismiss={() => setError(null)} />}
      {notice && <Banner tone="warn" text={notice} onDismiss={() => setNotice(null)} />}
      {truncated && (
        <Banner
          tone="warn"
          text={t("error.tooManyResults", { n: photos.length })}
          onDismiss={() => setTruncated(false)}
        />
      )}

      {rootPath ? (
        <div className="body">
          <Sidebar
            width={sidebarWidth}
            facets={facets}
            unavailable={facetError}
            onRetry={reload}
            filter={filter}
            onChange={patchFilter}
          />
          <div
            className={`resizer ${resizing ? "resizer--active" : ""}`}
            role="separator"
            aria-label={t("sidebar.resize")}
            aria-orientation="vertical"
            aria-valuemin={180}
            aria-valuemax={480}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              const next = Math.min(480, Math.max(180, sidebarWidth + (e.key === "ArrowLeft" ? -16 : 16)));
              setSidebarWidth(next);
              try { localStorage.setItem("sidebarWidth", String(next)); } catch { /* keep current session */ }
            }}
            onMouseDown={(e) => startResize(e.clientX)}
          />
          <main className="content">
            <div className="collection-head">
              <div className="collection-head__title">
                <h1>{collectionTitle}</h1>
                <span className="collection-head__count" role="status" aria-live="polite">
                  {scanning && photos.length === 0
                    ? t("grid.importing")
                    : queryState === "failed" || scanError
                      ? t("grid.resultsUnavailable")
                      : queryState === "loading"
                        ? t(photos.length === 0 ? "grid.loading" : "grid.updating")
                        : t(scanIncomplete ? "grid.partialCount" : "grid.resultCount", { count: photos.length })}
                </span>
              </div>
              {hasFilters && (
                <button className="btn btn--sm" onClick={clearFilters}>
                  {t("grid.clearFilters")}
                </button>
              )}
            </div>
            {scanning && photos.length === 0 ? (
              <Importing progress={progress} onCancel={() => cancelScan().catch(() => {})} />
            ) : scanError || queryState === "failed" ? (
              <div className="grid-empty" role="alert">
                <p className="grid-empty__title">{t("grid.resultsUnavailable")}</p>
                <span className="grid-empty__hint">{scanError || queryError}</span>
                <div className="grid-empty__actions">
                  <button className="btn btn--primary" onClick={scanError ? () => startScan(rootPath) : reload}>
                    {t("detail.retry")}
                  </button>
                  <button className="btn" onClick={handleOpen}>{t("welcome.open")}</button>
                </div>
              </div>
            ) : queryState === "loading" && photos.length === 0 ? (
              <div className="grid-empty" role="status">{t("grid.loading")}</div>
            ) : scanIncomplete && photos.length === 0 ? (
              <div className="grid-empty">
                <p className="grid-empty__title">{t("grid.incomplete")}</p>
                <button className="btn" onClick={() => startScan(rootPath)}>{t("toolbar.rescan")}</button>
              </div>
            ) : (
              <PhotoGrid
                photos={photos}
                stale={queryState === "loading"}
                onSelect={setLightboxIndex}
                filtered={hasFilters}
                onResetFilters={clearFilters}
                onOpenFolder={handleOpen}
                onRescan={() => startScan(rootPath)}
              />
            )}
          </main>
        </div>
      ) : (
        <Welcome
          recentFolders={recentFolders}
          onOpen={handleOpen}
          onOpenRecent={openDirectory}
          onClearRecent={() => { clearRecentFolders(); setRecentFolders([]); }}
          restoreFocus={error !== null}
        />
      )}

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <Lightbox
          photos={photos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      )}

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function Banner({
  tone,
  text,
  onDismiss,
}: {
  tone: "warn" | "error";
  text: string;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={`banner banner--${tone}`} role="alert">
      <span className="banner__text">{text}</span>
      <button className="banner__close" onClick={onDismiss} aria-label={t("banner.close")}>
        <CloseIcon size={13} />
      </button>
    </div>
  );
}

/** 首次导入时的友好占位：网格还没有内容，用进度替代"没有照片"的空状态。
 *  导入进度只在这里显示（工具栏不重复），取消也收在这里。 */
function Importing({
  progress,
  onCancel,
}: {
  progress: { done: number; total: number } | null;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const counting = progress !== null && progress.total > 0;
  const pct = counting ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="importing" role="status">
      <div className="importing__spinner" aria-hidden />
      <div className="importing__title">{t("grid.importing")}</div>
      <div className="importing__sub">
        {counting
          ? t("grid.importingCount", { done: progress.done, total: progress.total })
          : t("grid.importingScan")}
      </div>
      {counting && (
        <div className="importing__bar">
          <div className="importing__fill" style={{ width: `${pct}%` }} />
        </div>
      )}
      <button className="btn btn--sm importing__cancel" onClick={onCancel}>
        {t("toolbar.cancel")}
      </button>
    </div>
  );
}
