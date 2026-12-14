import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MetadataBlock } from "@/components/MetadataBlock";
import { SeriesUnitExplorer } from "@/components/SeriesUnitExplorer";

export const revalidate = 60;

export default async function SeriesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: series } = await supabase
    .from("series")
    .select("*, companies(name, slug)")
    .eq("slug", slug)
    .single();

  if (!series) notFound();

  const [{ data: depots }, { data: units }] = await Promise.all([
    supabase.from("depots").select("*").eq("series_id", series.id).order("sort_order"),
    supabase.from("units").select("*").eq("series_id", series.id).order("sort_order"),
  ]);

  const unitIds = units?.map((u) => u.id) ?? [];
  const { data: photos } = unitIds.length
    ? await supabase.from("photos").select("*").in("unit_id", unitIds)
    : { data: [] };

  const company = series.companies as { name: string; slug: string };

  return (
    <div className="space-y-6">
      <nav className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">トップ</Link> &gt;{" "}
        <Link href={`/company/${company.slug}`} className="hover:underline">{company.name}</Link> &gt;{" "}
        {series.name}
      </nav>

      <div>
        <h1 className="text-2xl font-bold">{series.name}</h1>
        <MetadataBlock description={series.description} links={series.links} />
      </div>

      <SeriesUnitExplorer
        depots={depots ?? []}
        units={units ?? []}
        photos={photos ?? []}
        unitType={series.unit_type}
      />
    </div>
  );
}
