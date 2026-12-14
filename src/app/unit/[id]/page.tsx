import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MetadataBlock } from "@/components/MetadataBlock";

export const revalidate = 60;

export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: unit } = await supabase
    .from("units")
    .select("*, series(name, slug, unit_type, companies(name, slug)), depots(name)")
    .eq("id", id)
    .single();

  if (!unit) notFound();

  const [{ data: cars }, { data: photos }] = await Promise.all([
    supabase.from("cars").select("*").eq("unit_id", unit.id).order("position"),
    supabase.from("photos").select("*").eq("unit_id", unit.id).order("shot_date", { ascending: false }),
  ]);

  const series = unit.series as {
    name: string;
    slug: string;
    unit_type: "formation" | "vehicle";
    companies: { name: string; slug: string };
  };
  const depot = unit.depots as { name: string } | null;

  return (
    <div className="space-y-6">
      <nav className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">トップ</Link> &gt;{" "}
        <Link href={`/company/${series.companies.slug}`} className="hover:underline">
          {series.companies.name}
        </Link>{" "}
        &gt;{" "}
        <Link href={`/series/${series.slug}`} className="hover:underline">{series.name}</Link> &gt;{" "}
        {unit.name}
      </nav>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{unit.name}</h1>
        {depot && (
          <span className="rounded bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
            {depot.name}
          </span>
        )}
        <span
          className={`rounded px-2.5 py-1 text-xs font-medium ${
            unit.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"
          }`}
        >
          {unit.is_active ? "現存" : "非現存"}
        </span>
      </div>

      <MetadataBlock description={unit.description} links={unit.links} />

      {/* 編成表（編成単位かつ車両登録がある場合） */}
      {series.unit_type === "formation" && cars && cars.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-800">
            編成表（車両クリックで個別車両ページへ）
          </h2>
          <div className="overflow-x-auto">
            <div className="inline-flex border border-slate-300 bg-white">
              {cars.map((car) => (
                <Link
                  key={car.id}
                  href={`/car/${car.id}`}
                  className="min-w-[120px] border-r border-slate-300 p-3 text-center transition last:border-r-0 hover:bg-blue-50"
                >
                  <div className="text-[11px] text-slate-500">{car.position}号車</div>
                  <div className="mt-0.5 text-xs font-medium text-slate-600">{car.car_type || "-"}</div>
                  <div className="mt-1 font-bold text-blue-700 underline">{car.car_number}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 写真一覧 */}
      <section className="space-y-4">
        <h2 className="text-base font-bold text-slate-800">写真一覧 ({photos?.length ?? 0}枚)</h2>
        {(!photos || photos.length === 0) && (
          <p className="text-sm text-slate-500">まだ写真は登録されていません。</p>
        )}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {photos?.map((photo) => (
            <div key={photo.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <img src={photo.image_url} alt={unit.name} className="w-full object-contain bg-black" />
              <div className="space-y-1 p-4 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-medium text-slate-800">
                  {photo.shot_date && <span>撮影日: {photo.shot_date}</span>}
                  {photo.location && <span>撮影地: {photo.location}</span>}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  {photo.train_number && <span>列車番号: {photo.train_number}</span>}
                  {photo.train_type_dest && <span>種別・行先: {photo.train_type_dest}</span>}
                </div>
                {photo.note && <p className="pt-1 text-xs text-slate-600">{photo.note}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
