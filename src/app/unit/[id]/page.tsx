import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Car, ExternalLink, Photo } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function UnitPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: unit } = await supabase
    .from("units")
    .select("*")
    .eq("id", id)
    .single();

  if (!unit) {
    notFound();
  }

  const [{ data: series }, { data: depot }, { data: carsData }, { data: photosData }] =
    await Promise.all([
      supabase.from("series").select("*").eq("id", unit.series_id).single(),
      unit.depot_id
        ? supabase.from("depots").select("*").eq("id", unit.depot_id).single()
        : Promise.resolve({ data: null }),
      supabase
        .from("cars")
        .select("*")
        .eq("unit_id", unit.id)
        .order("position", { ascending: true }),
      supabase
        .from("photos")
        .select("*")
        .eq("unit_id", unit.id)
        .order("is_representative", { ascending: false })
        .order("shot_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
    ]);

  const { data: company } = series
    ? await supabase.from("companies").select("*").eq("id", series.company_id).single()
    : { data: null };

  const cars: Car[] = carsData ?? [];
  const photos: Photo[] = photosData ?? [];
  const links: ExternalLink[] = Array.isArray(unit.links) ? unit.links : [];
  const carMap = new Map<string, Car>(cars.map((c) => [c.id, c]));

  // 他車両から合体先として指定されている親車両IDも判定
  const carIds = cars.map((c) => c.id);
  const { data: incomingMerges } =
    carIds.length > 0
      ? await supabase
          .from("cars")
          .select("merged_into_car_id")
          .in("merged_into_car_id", carIds)
      : { data: [] };
  const mergeParentSet = new Set(
    (incomingMerges ?? [])
      .map((r) => r.merged_into_car_id)
      .filter((v): v is string => Boolean(v))
  );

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
        {series && (
          <>
            <span>/</span>
            <Link href={`/series/${series.slug}`} className="hover:underline">
              {series.name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-medium text-slate-800">{unit.name}</span>
      </nav>

      {/* ヘッダー情報 */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold text-slate-900">{unit.name}</h1>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              unit.is_active
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-200 text-slate-700"
            }`}
          >
            {unit.is_active ? "現存" : "非現存"}
          </span>
          {depot && (
            <span className="rounded border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-600">
              所属: {depot.name}
            </span>
          )}
        </div>

        {(unit.description || links.length > 0) && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-sm text-slate-700">
            {unit.description && (
              <p className="whitespace-pre-wrap leading-relaxed">{unit.description}</p>
            )}
            {links.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {links.map((lnk, idx) => (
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

      {/* 編成表（個別車両ページ作成済み車両のみリンク付与） */}
      {series?.unit_type === "formation" && cars.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">編成表</h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">号車</th>
                  <th className="px-4 py-2.5">車種</th>
                  <th className="px-4 py-2.5">車両番号</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cars.map((car) => {
                  const hasIndividualPage = Boolean(
                    car.has_page || car.merged_into_car_id || mergeParentSet.has(car.id)
                  );
                  const targetCarId = car.merged_into_car_id || car.id;
                  const isMerged = Boolean(
                    car.merged_into_car_id || mergeParentSet.has(car.id)
                  );

                  return (
                    <tr key={car.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {car.position}号車
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {car.car_type || "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {hasIndividualPage ? (
                          <span className="inline-flex items-center gap-2">
                            <Link
                              href={`/car/${targetCarId}`}
                              className="font-bold text-blue-600 hover:underline"
                            >
                              {car.car_number}
                            </Link>
                            {isMerged && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                合体ページ
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="font-medium text-slate-800">{car.car_number}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 写真一覧 */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">
          登録写真（{photos.length}枚）
        </h2>

        {photos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            まだ写真が登録されていません。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo) => {
              const linkedCar = photo.car_id ? carMap.get(photo.car_id) : undefined;
              return (
                <article
                  key={photo.id}
                  className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
                >
                  <a href={photo.image_url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={photo.image_url}
                      alt={unit.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </a>
                  <div className="space-y-1.5 p-3 text-xs text-slate-700">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {photo.is_representative && (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                          代表
                        </span>
                      )}
                      {linkedCar && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          {linkedCar.position}号車: {linkedCar.car_number}
                        </span>
                      )}
                      {photo.shot_date && (
                        <span className="text-slate-500">{photo.shot_date}</span>
                      )}
                    </div>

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
