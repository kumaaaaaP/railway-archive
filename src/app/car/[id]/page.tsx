import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Car, Company, ExternalLink, Photo, Series, Unit } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: car } = await supabase
    .from("cars")
    .select("*")
    .eq("id", id)
    .single();

  if (!car) {
    notFound();
  }

  // 合体先（親ページ）が設定されている場合は共通ページへ自動転送
  if (car.merged_into_car_id) {
    redirect(`/car/${car.merged_into_car_id}`);
  }

  // 合体グループ内の全車両を取得（自身 + 自身に合体された車両）
  const { data: groupCarsData } = await supabase
    .from("cars")
    .select("*")
    .or(`id.eq.${car.id},merged_into_car_id.eq.${car.id}`)
    .order("created_at", { ascending: true });

  const groupCars: Car[] = groupCarsData ?? [car];

  // 個別ページ未作成かつ合体対象でもない場合は404
  if (!car.has_page && groupCars.length <= 1) {
    notFound();
  }

  const groupCarIds = groupCars.map((c) => c.id);
  const unitIds = Array.from(new Set(groupCars.map((c) => c.unit_id)));

  const [{ data: unitsData }, { data: photosData }] = await Promise.all([
    supabase.from("units").select("*").in("id", unitIds),
    supabase
      .from("photos")
      .select("*")
      .in("car_id", groupCarIds)
      .order("shot_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  ]);

  const unitsList: Unit[] = unitsData ?? [];
  const seriesIds = Array.from(new Set(unitsList.map((u) => u.series_id)));

  const { data: seriesData } =
    seriesIds.length > 0
      ? await supabase.from("series").select("*").in("id", seriesIds)
      : { data: [] };
  const seriesList: Series[] = seriesData ?? [];

  const companyIds = Array.from(new Set(seriesList.map((s) => s.company_id)));
  const { data: companiesData } =
    companyIds.length > 0
      ? await supabase.from("companies").select("*").in("id", companyIds)
      : { data: [] };
  const companiesList: Company[] = companiesData ?? [];

  const unitMap = new Map<string, Unit>(unitsList.map((u) => [u.id, u]));
  const seriesMap = new Map<string, Series>(seriesList.map((s) => [s.id, s]));
  const companyMap = new Map<string, Company>(companiesList.map((c) => [c.id, c]));

  type CarIdentity = {
    car: Car;
    unit?: Unit;
    series?: Series;
    company?: Company;
    unitAndCarLabel: string;
    fullLabel: string;
  };

  const identityMap = new Map<string, CarIdentity>();
  for (const item of groupCars) {
    const u = unitMap.get(item.unit_id);
    const s = u ? seriesMap.get(u.series_id) : undefined;
    const comp = s ? companyMap.get(s.company_id) : undefined;
    const unitAndCarLabel = u ? `${u.name} ${item.car_number}` : item.car_number;
    const fullLabel = [s?.name, u?.name, item.car_number].filter(Boolean).join(" ");
    identityMap.set(item.id, {
      car: item,
      unit: u,
      series: s,
      company: comp,
      unitAndCarLabel,
      fullLabel,
    });
  }

  const mainIdentity = identityMap.get(car.id);
  const isMergedPage = groupCars.length > 1;
  const photos: Photo[] = photosData ?? [];

  // グループ内の全車両の説明文・リンクを整理
  const carsWithMeta = groupCars.filter(
    (c) =>
      (c.description && c.description.trim().length > 0) ||
      (Array.isArray(c.links) && c.links.length > 0)
  );

  return (
    <div className="space-y-6">
      {/* パンくずリスト */}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          トップ
        </Link>
        {mainIdentity?.company && (
          <>
            <span>/</span>
            <Link href={`/company/${mainIdentity.company.slug}`} className="hover:underline">
              {mainIdentity.company.name}
            </Link>
          </>
        )}
        {mainIdentity?.series && (
          <>
            <span>/</span>
            <Link href={`/series/${mainIdentity.series.slug}`} className="hover:underline">
              {mainIdentity.series.name}
            </Link>
          </>
        )}
        {mainIdentity?.unit && (
          <>
            <span>/</span>
            <Link href={`/unit/${mainIdentity.unit.id}`} className="hover:underline">
              {mainIdentity.unit.name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-medium text-slate-800">{car.car_number}</span>
      </nav>

      {/* ヘッダー情報 */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold text-slate-900">
            {isMergedPage
              ? groupCars.map((c) => c.car_number).join(" / ")
              : car.car_number}
          </h1>
          {isMergedPage && (
            <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
              個別車両合体ページ（{groupCars.length}形態統合）
            </span>
          )}
        </div>

        {/* 所属編成・形態一覧（クリックで各編成ページへ移動可能） */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-bold text-slate-600">
            {isMergedPage ? "合体されている車両形態・所属編成" : "所属編成"}
          </div>
          <div className="flex flex-wrap gap-2">
            {groupCars.map((item) => {
              const info = identityMap.get(item.id);
              const label = `${info?.fullLabel ?? item.car_number}（${item.position}号車${
                item.car_type ? `・${item.car_type}` : ""
              }）`;
              return info?.unit ? (
                <Link
                  key={item.id}
                  href={`/unit/${info.unit.id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <span>{label}</span>
                  <span>↗</span>
                </Link>
              ) : (
                <span
                  key={item.id}
                  className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  {label}
                </span>
              );
            })}
          </div>
        </div>

        {/* 説明文・外部リンク */}
        {carsWithMeta.length > 0 && (
          <div className="space-y-3">
            {carsWithMeta.map((item) => {
              const info = identityMap.get(item.id);
              const itemLinks: ExternalLink[] = Array.isArray(item.links) ? item.links : [];
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-sm text-slate-700"
                >
                  {isMergedPage && (
                    <div className="text-xs font-bold text-slate-500">
                      {info?.unitAndCarLabel ?? item.car_number}
                    </div>
                  )}
                  {item.description && (
                    <p className="whitespace-pre-wrap leading-relaxed">{item.description}</p>
                  )}
                  {itemLinks.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {itemLinks.map((lnk, idx) => (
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
              );
            })}
          </div>
        )}
      </header>

      {/* 写真一覧（各写真に所属編成・車両番号ラベルを表示） */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">
          登録写真（{photos.length}枚）
        </h2>

        {photos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            まだこの個別車両に紐づく写真が登録されていません。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo) => {
              const photoCarInfo = photo.car_id ? identityMap.get(photo.car_id) : undefined;
              const badgeText =
                seriesList.length > 1
                  ? photoCarInfo?.fullLabel
                  : photoCarInfo?.unitAndCarLabel;

              return (
                <article
                  key={photo.id}
                  className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
                >
                  <a href={photo.image_url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={photo.image_url}
                      alt={badgeText || car.car_number}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </a>
                  <div className="space-y-1.5 p-3 text-xs text-slate-700">
                    {/* 編成・車両番号の説明バッジ */}
                    {badgeText && (
                      <div>
                        <span className="inline-block rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-white">
                          {badgeText}
                        </span>
                      </div>
                    )}

                    {photo.shot_date && (
                      <div className="text-slate-500">撮影日: {photo.shot_date}</div>
                    )}

                    {(photo.train_type_dest || photo.train_number) && (
                      <div className="font-semibold text-slate-900">
                        {[photo.train_type_dest, photo.train_number]
                          .filter(Boolean)
                          .join(" / ")}
                      </div>
                    )}

                    {photo.location && (
                      <div className="text-slate-600">撮影地: {photo.location}</div>
                    )}

                    {photo.note && (
                      <p className="whitespace-pre-wrap pt-1 text-slate-600">{photo.note}</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
