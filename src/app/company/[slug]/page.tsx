import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MetadataBlock } from "@/components/MetadataBlock";

export const revalidate = 60;

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: company } = await supabase
    .from("companies")
    .select("*")
    .eq("slug", slug)
    .single();

  if (!company) notFound();

  const { data: seriesList } = await supabase
    .from("series")
    .select("*")
    .eq("company_id", company.id)
    .order("sort_order");

  return (
    <div className="space-y-6">
      <nav className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">トップ</Link> &gt; {company.name}
      </nav>

      <div>
        <h1 className="text-2xl font-bold">{company.name}</h1>
        <MetadataBlock description={company.description} links={company.links} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">形式一覧</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {seriesList?.map((s) => (
            <Link
              key={s.id}
              href={`/series/${s.slug}`}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-400"
            >
              <span className="font-semibold text-slate-900">{s.name}</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {s.unit_type === "formation" ? "編成単位" : "車両単位"}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
