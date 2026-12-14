import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MetadataBlock } from "@/components/MetadataBlock";

export const revalidate = 60;

export default async function CarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: car } = await supabase
    .from("cars")
    .select("*, units(id, name, series(name, slug, companies(name, slug)))")
    .eq("id", id)
    .single();

  if (!car) notFound();

  const { data: photos } = await supabase
    .from("photos")
    .select("*")
    .eq("car_id", car.id)
    .order("shot_date", { ascending: false });

  const unit = car.units as {
    id: string;
    name: string;
    series: { name: string; slug: string; companies: { name: string; slug: string } };
  };

  return (
    <div className="space-y-6">
      <nav className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">トップ</Link> &gt;{" "}
        <Link href={`/company/${unit.series.companies.slug}`} className="hover:underline">
          {unit.series.companies.name}
        </Link>{" "}
        &gt;{" "}
        <Link href={`/series/${unit.series.slug}`} className="hover:underline">
          {unit.series.name}
        </Link>{" "}
        &gt;{" "}
        <Link href={`/unit/${unit.id}`} className="hover:underline">{unit.name}</Link> &gt;{" "}
        {car.car_number}
      </nav>

      <div>
        <div className="text-sm text-slate-500">
          {unit.name}・{car.position}号車（{car.car_type || "車両"}）
        </div>
        <h1 className="text-2xl font-bold">{car.car_number}</h1>
        <MetadataBlock description={car.description} links={car.links} />
      </div>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-slate-800">
          この車両の写真 ({photos?.length ?? 0}枚)
        </h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {photos?.map((photo) => (
            <div key={photo.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <img src={photo.image_url} alt={car.car_number} className="w-full object-contain bg-black" />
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
