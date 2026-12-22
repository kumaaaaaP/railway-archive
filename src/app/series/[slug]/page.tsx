import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SeriesUnitExplorer, {
  DepotTabItem,
  SeriesUnitCardItem,
} from "@/components/SeriesUnitExplorer";
import { Company, Depot, ExternalLink, Series, Unit } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const DB_CHUNK = 1000;
const UNIT_ID_CHUNK = 100;
const MAX_LOOP_CHUNKS = 50;

type PhotoSummaryRow = {
  id: string;
  unit_id: string;
  image_url: string;
  is_representative: boolean;
  shot_date: string | null;
  created_at: string;
};

function escapeIlikePattern(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export default async function SeriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    page?: string;
    depot?: string;
    photo?: string;
    status?: string;
    q?: string;
  }>;
}) {
  const { slug: rawSlug } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  let slug = rawSlug;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    slug = rawSlug;
  }

  let { data: seriesData } = await supabase
    .from("series")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (!seriesData && slug !== rawSlug) {
    const fallbackRes = await supabase
      .from("series")
      .select("*")
      .eq("slug", rawSlug)
      .maybeSingle();
    seriesData = fallbackRes.data;
  }

  if (!seriesData) {
    notFound();
  }

  const series = seriesData as Series;
  const unitLabel = series.unit_type === "formation" ? "編成" : "車両";
  const seriesLinks: ExternalLink[] = Array.isArray(series.links)
    ? series.links
    : [];

  const [companyRes, depotsRes] = await Promise.all([
    supabase
      .from("companies")
      .select("*")
      .eq("id", series.company_id)
      .maybeSingle(),
    supabase
      .from("depots")
      .select("*")
      .eq("series_id", series.id)
      .order("sort_order", { ascending: true }),
  ]);

  const company = (companyRes.data ?? null) as Company | null;
  const depots = (depotsRes.data ?? []) as Depot[];
  const depotNameMap: Record<string, string> = {};
  for (const d of depots) {
    depotNameMap[d.id] = d.name;
  }

  // URLパラメータの検証
  const rawDepot = (sp.depot ?? "").trim();
  const activeDepot =
    rawDepot === "none" && depots.length > 0
      ? "none"
      : depots.some((d) => d.id === rawDepot)
      ? rawDepot
      : "";

  const activePhoto =
    sp.photo === "with" || sp.photo === "without" ? sp.photo : "all";
  const activeStatus =
    sp.status === "active" || sp.status === "inactive" ? sp.status : "all";
  const activeQuery = (sp.q ?? "").trim();

  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const currentPage =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const offset = (currentPage - 1) * PAGE_SIZE;

  // 全体・所属ごとの件数を正確に集計（1,000件上限の影響なし）
  const [totalAllRes, depotCountResults, unassignedRes] = await Promise.all([
    supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("series_id", series.id),
    Promise.all(
      depots.map((d) =>
        supabase
          .from("units")
          .select("id", { count: "exact", head: true })
          .eq("series_id", series.id)
          .eq("depot_id", d.id)
      )
    ),
    depots.length > 0
      ? supabase
          .from("units")
          .select("id", { count: "exact", head: true })
          .eq("series_id", series.id)
          .is("depot_id", null)
      : Promise.resolve({ count: 0 }),
  ]);

  const totalAllCount = totalAllRes.count ?? 0;
  const depotTabs: DepotTabItem[] = depots.map((d, idx) => ({
    id: d.id,
    name: d.name,
    count: depotCountResults[idx]?.count ?? 0,
  }));
  const unassignedCount = unassignedRes.count ?? 0;

  let pageUnits: Unit[] = [];
  let totalFilteredCount = 0;
  const thumbMap: Record<string, string> = {};
  const photoCountMap: Record<string, number> = {};
  let truncatedWarning: string | null = null;

  const escapedQuery = activeQuery ? escapeIlikePattern(activeQuery) : "";

  if (activePhoto === "all") {
    // 1. 該当件数のみを正確に取得
    let countQuery = supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("series_id", series.id);

    if (activeDepot === "none") {
      countQuery = countQuery.is("depot_id", null);
    } else if (activeDepot) {
      countQuery = countQuery.eq("depot_id", activeDepot);
    }
    if (activeStatus === "active") {
      countQuery = countQuery.eq("is_active", true);
    } else if (activeStatus === "inactive") {
      countQuery = countQuery.eq("is_active", false);
    }
    if (escapedQuery) {
      countQuery = countQuery.ilike("name", `%${escapedQuery}%`);
    }

    const { count: filteredCount } = await countQuery;
    totalFilteredCount = filteredCount ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalFilteredCount / PAGE_SIZE));

    // 2. 表示対象ページの1,000件のみを取得
    if (totalFilteredCount > 0 && currentPage <= totalPages) {
      let unitsQuery = supabase
        .from("units")
        .select("*")
        .eq("series_id", series.id);

      if (activeDepot === "none") {
        unitsQuery = unitsQuery.is("depot_id", null);
      } else if (activeDepot) {
        unitsQuery = unitsQuery.eq("depot_id", activeDepot);
      }
      if (activeStatus === "active") {
        unitsQuery = unitsQuery.eq("is_active", true);
      } else if (activeStatus === "inactive") {
        unitsQuery = unitsQuery.eq("is_active", false);
      }
      if (escapedQuery) {
        unitsQuery = unitsQuery.ilike("name", `%${escapedQuery}%`);
      }

      const { data: unitsData } = await unitsQuery
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      pageUnits = (unitsData ?? []) as Unit[];
    }

    // 3. 表示中の1,000件に紐づく写真のみを100件単位のバッチで取得
    const unitIds = pageUnits.map((u) => u.id);
    const idChunks: string[][] = [];
    for (let i = 0; i < unitIds.length; i += UNIT_ID_CHUNK) {
      idChunks.push(unitIds.slice(i, i + UNIT_ID_CHUNK));
    }

    await Promise.all(
      idChunks.map(async (chunkIds) => {
        for (let loop = 0; loop < MAX_LOOP_CHUNKS; loop += 1) {
          const from = loop * DB_CHUNK;
          const to = from + DB_CHUNK - 1;
          const { data: photoData, error: photoErr } = await supabase
            .from("photos")
            .select("id, unit_id, image_url, is_representative, shot_date, created_at")
            .in("unit_id", chunkIds)
            .order("is_representative", { ascending: false })
            .order("shot_date", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(from, to);

          if (photoErr || !photoData || photoData.length === 0) break;

          const rows = photoData as PhotoSummaryRow[];
          for (const row of rows) {
            photoCountMap[row.unit_id] = (photoCountMap[row.unit_id] ?? 0) + 1;
            if (!thumbMap[row.unit_id]) {
              thumbMap[row.unit_id] = row.image_url;
            }
          }

          if (rows.length < DB_CHUNK) break;
        }
      })
    );
  } else {
    // 撮影済み / 未撮影で絞り込む場合は、この形式内の写真・対象車両を1,000件刻みで全件確認
    let photoTruncated = false;
    for (let loop = 0; loop < MAX_LOOP_CHUNKS; loop += 1) {
      const from = loop * DB_CHUNK;
      const to = from + DB_CHUNK - 1;
      const { data: photoData, error: photoErr } = await supabase
        .from("photos")
        .select(
          "id, unit_id, image_url, is_representative, shot_date, created_at, units!inner(series_id)"
        )
        .eq("units.series_id", series.id)
        .order("is_representative", { ascending: false })
        .order("shot_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);

      if (photoErr || !photoData || photoData.length === 0) break;

      const rows = photoData as PhotoSummaryRow[];
      for (const row of rows) {
        photoCountMap[row.unit_id] = (photoCountMap[row.unit_id] ?? 0) + 1;
        if (!thumbMap[row.unit_id]) {
          thumbMap[row.unit_id] = row.image_url;
        }
      }

      if (rows.length < DB_CHUNK) break;
      if (loop === MAX_LOOP_CHUNKS - 1) photoTruncated = true;
    }

    const allMatchingUnits: Unit[] = [];
    let unitTruncated = false;
    for (let loop = 0; loop < MAX_LOOP_CHUNKS; loop += 1) {
      const from = loop * DB_CHUNK;
      const to = from + DB_CHUNK - 1;
      let unitsQuery = supabase
        .from("units")
        .select("*")
        .eq("series_id", series.id);

      if (activeDepot === "none") {
        unitsQuery = unitsQuery.is("depot_id", null);
      } else if (activeDepot) {
        unitsQuery = unitsQuery.eq("depot_id", activeDepot);
      }
      if (activeStatus === "active") {
        unitsQuery = unitsQuery.eq("is_active", true);
      } else if (activeStatus === "inactive") {
        unitsQuery = unitsQuery.eq("is_active", false);
      }
      if (escapedQuery) {
        unitsQuery = unitsQuery.ilike("name", `%${escapedQuery}%`);
      }

      const { data: unitsData, error: unitsErr } = await unitsQuery
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);

      if (unitsErr || !unitsData || unitsData.length === 0) break;

      const batch = unitsData as Unit[];
      allMatchingUnits.push(...batch);
      if (batch.length < DB_CHUNK) break;
      if (loop === MAX_LOOP_CHUNKS - 1) unitTruncated = true;
    }

    if (photoTruncated || unitTruncated) {
      truncatedWarning =
        "登録件数が非常に多いため、一部のデータのみを対象に絞り込んでいます。所属タブや検索と組み合わせてご利用ください。";
    }

    const filteredUnits = allMatchingUnits.filter((u) => {
      const hasPhoto = (photoCountMap[u.id] ?? 0) > 0;
      return activePhoto === "with" ? hasPhoto : !hasPhoto;
    });

    totalFilteredCount = filteredUnits.length;
    pageUnits = filteredUnits.slice(offset, offset + PAGE_SIZE);
  }

  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / PAGE_SIZE));
  const cardItems: SeriesUnitCardItem[] = pageUnits.map((u) => ({
    id: u.id,
    name: u.name,
    is_active: u.is_active,
    depot_name: u.depot_id ? depotNameMap[u.depot_id] ?? null : null,
    thumbnail_url: thumbMap[u.id] ?? null,
    photo_count: photoCountMap[u.id] ?? 0,
  }));

  return (
    <div className="space-y-6">
      {/* パンくずリスト */}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          トップ
        </Link>
        {company && (
          <>
            <span>/</span>
            <Link href={`/company/${company.slug}`} className="hover:underline">
              {company.name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-medium text-slate-800">{series.name}</span>
      </nav>

      {/* ヘッダー情報 */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-2xl font-bold text-slate-900">{series.name}</h1>
          <span className="text-xs font-medium text-slate-500">
            全 {totalAllCount.toLocaleString("ja-JP")} {unitLabel}
          </span>
        </div>

        {(series.description || seriesLinks.length > 0) && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
            {series.description && (
              <p className="whitespace-pre-wrap leading-relaxed">
                {series.description}
              </p>
            )}
            {seriesLinks.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {seriesLinks.map((lnk, idx) => (
                  <a
                    key={idx}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    {lnk.label} ↗
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {/* 編成・車両一覧（1,000件分割・絞り込み・検索） */}
      <SeriesUnitExplorer
        slug={series.slug}
        unitLabel={unitLabel}
        pageSize={PAGE_SIZE}
        currentPage={currentPage}
        totalPages={totalPages}
        totalAllCount={totalAllCount}
        totalFilteredCount={totalFilteredCount}
        depots={depotTabs}
        unassignedCount={unassignedCount}
        activeDepot={activeDepot}
        activePhoto={activePhoto}
        activeStatus={activeStatus}
        activeQuery={activeQuery}
        units={cardItems}
        truncatedWarning={truncatedWarning}
      />
    </div>
  );
}
