"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type SeriesUnitCardItem = {
  id: string;
  name: string;
  is_active: boolean;
  depot_name: string | null;
  thumbnail_url: string | null;
  photo_count: number;
};

export type DepotTabItem = {
  id: string;
  name: string;
  count: number;
};

type Props = {
  slug: string;
  unitLabel: string;
  pageSize: number;
  currentPage: number;
  totalPages: number;
  totalAllCount: number;
  totalFilteredCount: number;
  depots: DepotTabItem[];
  unassignedCount: number;
  activeDepot: string;
  activePhoto: string;
  activeStatus: string;
  activeQuery: string;
  units: SeriesUnitCardItem[];
  truncatedWarning?: string | null;
};

function buildSeriesHref(params: {
  slug: string;
  page: number;
  depot: string;
  photo: string;
  status: string;
  q: string;
}): string {
  const sp = new URLSearchParams();
  if (params.depot) sp.set("depot", params.depot);
  if (params.photo && params.photo !== "all") sp.set("photo", params.photo);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.q) sp.set("q", params.q);
  if (params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  const base = `/series/${encodeURIComponent(params.slug)}`;
  return qs ? `${base}?${qs}` : base;
}

function getVisiblePages(
  currentPage: number,
  totalPages: number
): (number | "ellipsis")[] {
  if (totalPages <= 10) {
    const all: number[] = [];
    for (let i = 1; i <= totalPages; i += 1) {
      all.push(i);
    }
    return all;
  }

  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push("ellipsis");
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  if (end < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

function formatRangeLabel(page: number, pageSize: number, total: number): string {
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return `${start.toLocaleString("ja-JP")}〜${end.toLocaleString("ja-JP")}`;
}

export default function SeriesUnitExplorer({
  slug,
  unitLabel,
  pageSize,
  currentPage,
  totalPages,
  totalAllCount,
  totalFilteredCount,
  depots,
  unassignedCount,
  activeDepot,
  activePhoto,
  activeStatus,
  activeQuery,
  units,
  truncatedWarning,
}: Props) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(activeQuery);

  useEffect(() => {
    setKeyword(activeQuery);
  }, [activeQuery]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const href = buildSeriesHref({
      slug,
      page: 1,
      depot: activeDepot,
      photo: activePhoto,
      status: activeStatus,
      q: keyword.trim(),
    });
    router.push(href);
  }

  function handleClearSearch() {
    setKeyword("");
    const href = buildSeriesHref({
      slug,
      page: 1,
      depot: activeDepot,
      photo: activePhoto,
      status: activeStatus,
      q: "",
    });
    router.push(href);
  }

  const startItem =
    totalFilteredCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalFilteredCount);
  const hasFilters = Boolean(
    activeDepot || activePhoto !== "all" || activeStatus !== "all" || activeQuery
  );
  const visiblePages = getVisiblePages(currentPage, totalPages);

  function renderPagination() {
    if (totalPages <= 1) return null;

    return (
      <nav
        aria-label="ページ切り替え"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
      >
        <div>
          {currentPage > 1 ? (
            <Link
              href={buildSeriesHref({
                slug,
                page: currentPage - 1,
                depot: activeDepot,
                photo: activePhoto,
                status: activeStatus,
                q: activeQuery,
              })}
              className="inline-block rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              ◀ 前の{pageSize.toLocaleString("ja-JP")}件を表示
            </Link>
          ) : (
            <span className="inline-block rounded border border-slate-200 bg-slate-100 px-3 py-1.5 text-slate-400">
              ◀ 前の{pageSize.toLocaleString("ja-JP")}件を表示
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1">
          {visiblePages.map((item, idx) => {
            if (item === "ellipsis") {
              return (
                <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                  …
                </span>
              );
            }
            const isCurrent = item === currentPage;
            return (
              <Link
                key={item}
                href={buildSeriesHref({
                  slug,
                  page: item,
                  depot: activeDepot,
                  photo: activePhoto,
                  status: activeStatus,
                  q: activeQuery,
                })}
                className={`rounded border px-2.5 py-1 transition ${
                  isCurrent
                    ? "border-blue-600 bg-blue-600 font-bold text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {formatRangeLabel(item, pageSize, totalFilteredCount)}
              </Link>
            );
          })}
        </div>

        <div>
          {currentPage < totalPages ? (
            <Link
              href={buildSeriesHref({
                slug,
                page: currentPage + 1,
                depot: activeDepot,
                photo: activePhoto,
                status: activeStatus,
                q: activeQuery,
              })}
              className="inline-block rounded border border-blue-300 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
            >
              次の{pageSize.toLocaleString("ja-JP")}件を表示 ▶
            </Link>
          ) : (
            <span className="inline-block rounded border border-slate-200 bg-slate-100 px-3 py-1.5 text-slate-400">
              次の{pageSize.toLocaleString("ja-JP")}件を表示 ▶
            </span>
          )}
        </div>
      </nav>
    );
  }

  return (
    <div className="space-y-4">
      {truncatedWarning && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {truncatedWarning}
        </div>
      )}

      {/* 所属タブ */}
      {depots.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          <Link
            href={buildSeriesHref({
              slug,
              page: 1,
              depot: "",
              photo: activePhoto,
              status: activeStatus,
              q: activeQuery,
            })}
            className={`rounded-full border px-3 py-1.5 transition ${
              activeDepot === ""
                ? "border-blue-600 bg-blue-600 font-semibold text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            すべて（{totalAllCount.toLocaleString("ja-JP")}）
          </Link>

          {depots.map((d) => (
            <Link
              key={d.id}
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: d.id,
                photo: activePhoto,
                status: activeStatus,
                q: activeQuery,
              })}
              className={`rounded-full border px-3 py-1.5 transition ${
                activeDepot === d.id
                  ? "border-blue-600 bg-blue-600 font-semibold text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {d.name}（{d.count.toLocaleString("ja-JP")}）
            </Link>
          ))}

          {unassignedCount > 0 && (
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: "none",
                photo: activePhoto,
                status: activeStatus,
                q: activeQuery,
              })}
              className={`rounded-full border px-3 py-1.5 transition ${
                activeDepot === "none"
                  ? "border-blue-600 bg-blue-600 font-semibold text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              所属未設定（{unassignedCount.toLocaleString("ja-JP")}）
            </Link>
          )}
        </div>
      )}

      {/* 絞り込み・検索バー */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-600">写真:</span>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: "all",
                status: activeStatus,
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activePhoto === "all"
                  ? "border-slate-800 bg-slate-800 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              すべて
            </Link>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: "with",
                status: activeStatus,
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activePhoto === "with"
                  ? "border-slate-800 bg-slate-800 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              撮影済みのみ
            </Link>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: "without",
                status: activeStatus,
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activePhoto === "without"
                  ? "border-slate-800 bg-slate-800 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              未撮影のみ
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-600">状態:</span>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: activePhoto,
                status: "all",
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activeStatus === "all"
                  ? "border-emerald-700 bg-emerald-700 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              すべて
            </Link>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: activePhoto,
                status: "active",
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activeStatus === "active"
                  ? "border-emerald-700 bg-emerald-700 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              現存のみ
            </Link>
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: activePhoto,
                status: "inactive",
                q: activeQuery,
              })}
              className={`rounded border px-2.5 py-1 ${
                activeStatus === "inactive"
                  ? "border-slate-700 bg-slate-700 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              非現存のみ
            </Link>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={`${unitLabel}名で検索（例: 104-1234、J14）`}
            className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="shrink-0 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            検索
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="shrink-0 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
            >
              検索クリア
            </button>
          )}
          {hasFilters && (
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: "",
                photo: "all",
                status: "all",
                q: "",
              })}
              className="shrink-0 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
            >
              条件リセット
            </Link>
          )}
        </form>
      </div>

      {/* 件数表示 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          該当{unitLabel}:{" "}
          <strong>{totalFilteredCount.toLocaleString("ja-JP")}件</strong>
          {totalFilteredCount > 0 && (
            <span className="ml-2 text-slate-500">
              （{startItem.toLocaleString("ja-JP")}〜
              {endItem.toLocaleString("ja-JP")}件目を表示中 / {currentPage} /{" "}
              {totalPages} ページ）
            </span>
          )}
        </span>
      </div>

      {/* ページ切り替え（上） */}
      {renderPagination()}

      {/* 編成・車両一覧グリッド */}
      {units.length === 0 ? (
        <div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          <p>
            {totalFilteredCount > 0 && currentPage > totalPages
              ? "指定されたページには該当データがありません。"
              : `条件に一致する${unitLabel}は見つかりませんでした。`}
          </p>
          {totalFilteredCount > 0 && currentPage > totalPages && (
            <Link
              href={buildSeriesHref({
                slug,
                page: 1,
                depot: activeDepot,
                photo: activePhoto,
                status: activeStatus,
                q: activeQuery,
              })}
              className="inline-block text-xs font-medium text-blue-600 hover:underline"
            >
              最初の{pageSize.toLocaleString("ja-JP")}件に戻る
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {units.map((unit) => (
            <Link
              key={unit.id}
              href={`/unit/${unit.id}`}
              className="group overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm transition hover:border-blue-300 hover:shadow"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {unit.thumbnail_url ? (
                  <img
                    src={unit.thumbnail_url}
                    alt={unit.name}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[11px] text-slate-400">
                    写真なし
                  </div>
                )}
              </div>

              <div className="space-y-1 p-2.5">
                <div className="flex items-start justify-between gap-1.5">
                  <span className="min-w-0 break-all text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    {unit.name}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      unit.is_active
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {unit.is_active ? "現存" : "非現存"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                  <span>
                    {unit.photo_count > 0
                      ? `写真 ${unit.photo_count}枚`
                      : "未撮影"}
                  </span>
                  {depots.length > 0 && activeDepot === "" && unit.depot_name && (
                    <span className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                      {unit.depot_name}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* ページ切り替え（下） */}
      {renderPagination()}
    </div>
  );
}
