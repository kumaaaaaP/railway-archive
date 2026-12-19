import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Car, Company, Photo, Series, Unit } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

function getMonthRange(ym: string): { start: string; end: string } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: `${ym}-01`,
    end: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

function formatMonthLabel(ym: string): string {
  if (ym === "unknown") return "撮影日未設定";
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  return `${Number(m[1])}年${Number(m[2])}月`;
}

function buildGalleryHref(month: string, page: number): string {
  const params = new URLSearchParams();
  if (month) params.set("month", month);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/gallery?${qs}` : "/gallery";
}

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();

  const rawMonth = (sp.month ?? "").trim();
  const isValidMonth = rawMonth === "unknown" || getMonthRange(rawMonth) !== null;
  const activeMonth = isValidMonth ? rawMonth : "";

  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const currentPage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  // 月別件数の集計（shot_date列のみを軽量に取得、最大20,000件まで）
  const monthCountMap = new Map<string, number>();
  let unknownCount = 0;
  let totalAllCount = 0;
  const chunkSize = 1000;

  for (let i = 0; i < 20; i++) {
    const from = i * chunkSize;
    const to = from + chunkSize - 1;
    const { data: dateRows, error: dateErr } = await supabase
      .from("photos")
      .select("shot_date")
      .order("shot_date", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, to);

    if (dateErr || !dateRows || dateRows.length === 0) break;

    for (const row of dateRows) {
      totalAllCount += 1;
      if (typeof row.shot_date === "string" && row.shot_date.length >= 7) {
        const ym = row.shot_date.slice(0, 7);
        monthCountMap.set(ym, (monthCountMap.get(ym) ?? 0) + 1);
      } else {
        unknownCount += 1;
      }
    }

    if (dateRows.length < chunkSize) break;
  }

  const monthEntries = Array.from(monthCountMap.entries()).sort((a, b) =>
    b[0].localeCompare(a[0])
  );
  const recentMonths = monthEntries.slice(0, 12);

  // 表示対象ページの写真を取得（最大100枚）
  let photoQuery = supabase.from("photos").select("*", { count: "exact" });
  const monthRange =
    activeMonth && activeMonth !== "unknown" ? getMonthRange(activeMonth) : null;

  if (activeMonth === "unknown") {
    photoQuery = photoQuery.is("shot_date", null);
  } else if (monthRange) {
    photoQuery = photoQuery
      .gte("shot_date", monthRange.start)
      .lt("shot_date", monthRange.end);
  }

  const offset = (currentPage - 1) * PAGE_SIZE;
  const { data: photosData, count: filteredCount } = await photoQuery
    .order("shot_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  const photos: Photo[] = (photosData ?? []) as Photo[];
  const totalFiltered = filteredCount ?? photos.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));

  // 表示中の100枚に紐づく所属情報だけを一括取得
  const unitIds = Array.from(new Set(photos.map((p) => p.unit_id)));
  const carIds = Array.from(
    new Set(photos.map((p) => p.car_id).filter((v): v is string => Boolean(v)))
  );

  const [unitsRes, carsRes, incomingMergesRes] = await Promise.all([
    unitIds.length > 0
      ? supabase.from("units").select("*").in("id", unitIds)
      : Promise.resolve({ data: [] }),
    carIds.length > 0
      ? supabase.from("cars").select("*").in("id", carIds)
      : Promise.resolve({ data: [] }),
    carIds.length > 0
      ? supabase
          .from("cars")
          .select("merged_into_car_id")
          .in("merged_into_car_id", carIds)
      : Promise.resolve({ data: [] }),
  ]);

  const unitsList: Unit[] = (unitsRes.data ?? []) as Unit[];
  const carsList: Car[] = (carsRes.data ?? []) as Car[];
  const mergeParentSet = new Set(
    (incomingMergesRes.data ?? [])
      .map((r) => r.merged_into_car_id)
      .filter((v): v is string => Boolean(v))
  );

  const seriesIds = Array.from(new Set(unitsList.map((u) => u.series_id)));
  const { data: seriesData } =
    seriesIds.length > 0
      ? await supabase.from("series").select("*").in("id", seriesIds)
      : { data: [] };
  const seriesList: Series[] = (seriesData ?? []) as Series[];

  const companyIds = Array.from(new Set(seriesList.map((s) => s.company_id)));
  const { data: companiesData } =
    companyIds.length > 0
      ? await supabase.from("companies").select("*").in("id", companyIds)
      : { data: [] };
  const companiesList: Company[] = (companiesData ?? []) as Company[];

  const unitMap = new Map<string, Unit>(unitsList.map((u) => [u.id, u]));
  const carMap = new Map<string, Car>(carsList.map((c) => [c.id, c]));
  const seriesMap = new Map<string, Series>(seriesList.map((s) => [s.id, s]));
  const companyMap = new Map<string, Company>(companiesList.map((c) => [c.id, c]));

  // ページ内の写真を月ごとにグループ化
  type PhotoGroup = { key: string; label: string; items: Photo[] };
  const groups: PhotoGroup[] = [];
  const groupIndexMap = new Map<string, number>();

  for (const p of photos) {
    const key =
      typeof p.shot_date === "string" && p.shot_date.length >= 7
        ? p.shot_date.slice(0, 7)
        : "unknown";
    const idx = groupIndexMap.get(key);
    if (idx !== undefined) {
      groups[idx].items.push(p);
    } else {
      groupIndexMap.set(key, groups.length);
      groups.push({ key, label: formatMonthLabel(key), items: [p] });
    }
  }

  return (
    <div className="space-y-6">
      {/* パンくず */}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          トップ
        </Link>
        <span>/</span>
        <span className="font-medium text-slate-800">月別ギャラリー</span>
      </nav>

      {/* ヘッダー */}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">
          月別ギャラリー
          {activeMonth && (
            <span className="ml-2 text-lg font-semibold text-slate-600">
              （{formatMonthLabel(activeMonth)}）
            </span>
          )}
        </h1>
        <p className="text-xs text-slate-500">
          全 {totalAllCount} 枚を撮影日順で表示しています（1ページ最大 {PAGE_SIZE} 枚）。
        </p>
      </header>

      {/* 月別フィルター */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="text-xs font-bold text-slate-700">撮影月で絞り込み</div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <Link
            href={buildGalleryHref("", 1)}
            className={`rounded-full border px-3 py-1 transition ${
              activeMonth === ""
                ? "border-blue-600 bg-blue-600 font-semibold text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            すべて（{totalAllCount}）
          </Link>

          {recentMonths.map(([ym, cnt]) => (
            <Link
              key={ym}
              href={buildGalleryHref(ym, 1)}
              className={`rounded-full border px-3 py-1 transition ${
                activeMonth === ym
                  ? "border-blue-600 bg-blue-600 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {formatMonthLabel(ym)}（{cnt}）
            </Link>
          ))}

          {unknownCount > 0 && (
            <Link
              href={buildGalleryHref("unknown", 1)}
              className={`rounded-full border px-3 py-1 transition ${
                activeMonth === "unknown"
                  ? "border-blue-600 bg-blue-600 font-semibold text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              撮影日未設定（{unknownCount}）
            </Link>
          )}
        </div>

        {monthEntries.length > 12 && (
          <details className="pt-1 text-xs">
            <summary className="cursor-pointer font-medium text-blue-600 hover:underline">
              すべての撮影月を表示（全 {monthEntries.length} ヶ月分）
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {monthEntries.map(([ym, cnt]) => (
                <Link
                  key={ym}
                  href={buildGalleryHref(ym, 1)}
                  className={`rounded border px-2.5 py-1 ${
                    activeMonth === ym
                      ? "border-blue-600 bg-blue-50 font-semibold text-blue-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {formatMonthLabel(ym)}（{cnt}）
                </Link>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* 件数・ページ切り替え（上） */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          該当写真: <strong>{totalFiltered}枚</strong>（{currentPage} / {totalPages} ページ）
        </span>
        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            {currentPage > 1 ? (
              <Link
                href={buildGalleryHref(activeMonth, currentPage - 1)}
                className="rounded border bg-white px-3 py-1.5 hover:bg-slate-50"
              >
                ◀ 前の{PAGE_SIZE}枚
              </Link>
            ) : (
              <span className="rounded border bg-slate-100 px-3 py-1.5 text-slate-400">
                ◀ 前の{PAGE_SIZE}枚
              </span>
            )}
            {currentPage < totalPages ? (
              <Link
                href={buildGalleryHref(activeMonth, currentPage + 1)}
                className="rounded border bg-white px-3 py-1.5 hover:bg-slate-50"
              >
                次の{PAGE_SIZE}枚 ▶
              </Link>
            ) : (
              <span className="rounded border bg-slate-100 px-3 py-1.5 text-slate-400">
                次の{PAGE_SIZE}枚 ▶
              </span>
            )}
          </div>
        )}
      </div>

      {/* 写真本体（月別見出し付きグリッド） */}
      {photos.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 space-y-2">
          <p>
            {totalFiltered > 0 && currentPage > totalPages
              ? "指定されたページには写真がありません。"
              : "条件に一致する写真はまだ登録されていません。"}
          </p>
          {totalFiltered > 0 && currentPage > totalPages && (
            <Link
              href={buildGalleryHref(activeMonth, 1)}
              className="inline-block text-xs text-blue-600 hover:underline"
            >
              1ページ目に戻る
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.key} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200 pb-1.5">
                <h2 className="text-lg font-bold text-slate-800">{group.label}</h2>
                <span className="text-xs text-slate-500">{group.items.length}枚</span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {group.items.map((photo) => {
                  const unit = unitMap.get(photo.unit_id);
                  const series = unit ? seriesMap.get(unit.series_id) : undefined;
                  const company = series ? companyMap.get(series.company_id) : undefined;
                  const linkedCar = photo.car_id ? carMap.get(photo.car_id) : undefined;
                  const hasCarPage = linkedCar
                    ? Boolean(
                        linkedCar.has_page ||
                          linkedCar.merged_into_car_id ||
                          mergeParentSet.has(linkedCar.id)
                      )
                    : false;
                  const targetCarId = linkedCar
                    ? linkedCar.merged_into_car_id || linkedCar.id
                    : "";

                  return (
                    <article
                      key={photo.id}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
                    >
                      <a href={photo.image_url} target="_blank" rel="noopener noreferrer">
                        <img
                          src={photo.image_url}
                          alt={unit ? `${unit.name} ${photo.shot_date ?? ""}` : "鉄道写真"}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[4/3] w-full object-cover"
                        />
                      </a>

                      <div className="space-y-1 p-2.5 text-[11px] text-slate-700">
                        {photo.shot_date && (
                          <div className="text-slate-500">{photo.shot_date}</div>
                        )}

                        {unit && (
                          <div className="leading-snug">
                            {(company || series) && (
                              <div className="truncate text-[10px] text-slate-500">
                                {[company?.name, series?.name].filter(Boolean).join(" / ")}
                              </div>
                            )}
                            <Link
                              href={`/unit/${unit.id}`}
                              className="font-bold text-blue-700 hover:underline"
                            >
                              {unit.name}
                            </Link>
                          </div>
                        )}

                        {linkedCar && (
                          <div>
                            {hasCarPage ? (
                              <Link
                                href={`/car/${targetCarId}`}
                                className="inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:underline"
                              >
                                {linkedCar.car_number}
                              </Link>
                            ) : (
                              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                {linkedCar.car_number}
                              </span>
                            )}
                          </div>
                        )}

                        {(photo.train_type_dest || photo.train_number) && (
                          <div className="truncate font-medium text-slate-900">
                            {[photo.train_type_dest, photo.train_number]
                              .filter(Boolean)
                              .join(" / ")}
                          </div>
                        )}

                        {photo.location && (
                          <div className="truncate text-slate-600">{photo.location}</div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* ページ切り替え（下） */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2 text-xs">
          {currentPage > 1 ? (
            <Link
              href={buildGalleryHref(activeMonth, currentPage - 1)}
              className="rounded border bg-white px-3 py-1.5 hover:bg-slate-50"
            >
              ◀ 前の{PAGE_SIZE}枚
            </Link>
          ) : (
            <span className="rounded border bg-slate-100 px-3 py-1.5 text-slate-400">
              ◀ 前の{PAGE_SIZE}枚
            </span>
          )}
          <span className="text-slate-600">
            {currentPage} / {totalPages}
          </span>
          {currentPage < totalPages ? (
            <Link
              href={buildGalleryHref(activeMonth, currentPage + 1)}
              className="rounded border bg-white px-3 py-1.5 hover:bg-slate-50"
            >
              次の{PAGE_SIZE}枚 ▶
            </Link>
          ) : (
            <span className="rounded border bg-slate-100 px-3 py-1.5 text-slate-400">
              次の{PAGE_SIZE}枚 ▶
            </span>
          )}
        </div>
      )}
    </div>
  );
}
