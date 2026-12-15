import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ExternalLink, Series } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: company } = await supabase
    .from("companies")
    .select("*")
    .eq("slug", slug)
    .single();

  if (!company) {
    notFound();
  }

  const { data: seriesData } = await supabase
    .from("series")
    .select("*")
    .eq("company_id", company.id)
    .order("sort_order", { ascending: true });

  const seriesList: Series[] = seriesData ?? [];
  const links: ExternalLink[] = Array.isArray(company.links) ? company.links : [];

  // 会社内見出し（category_name）ごとに形式をグループ化（sort_order順を維持）
  const groupedMap = new Map<string, Series[]>();
  for (const item of seriesList) {
    const heading = (item.category_name ?? "").trim();
    const list = groupedMap.get(heading) ?? [];
    list.push(item);
    groupedMap.set(heading, list);
  }

  const groups = Array.from(groupedMap.entries());
  const hasNamedHeadings = groups.some(([heading]) => heading !== "");

  return (
    <div className="space-y-6">
      <nav className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          トップ
        </Link>
        <span className="mx-1.5">/</span>
        <span className="font-medium text-slate-800">{company.name}</span>
      </nav>

      <header className="space-y-3">
        <h1 className="text-2xl font-bold text-slate-900">{company.name}</h1>

        {(company.description || links.length > 0) && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-sm text-slate-700">
            {company.description && (
              <p className="whitespace-pre-wrap leading-relaxed">{company.description}</p>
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

      {seriesList.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          まだ形式が登録されていません。
        </p>
      ) : (
        <div className="space-y-8">
          {groups.map(([heading, items]) => (
            <section key={heading || "__unclassified__"} className="space-y-3">
              {hasNamedHeadings && (
                <h2 className="border-l-4 border-blue-600 pl-3 text-lg font-bold text-slate-800">
                  {heading || "その他"}
                </h2>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {items.map((s) => (
                  <Link
                    key={s.id}
                    href={`/series/${s.slug}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-400 hover:shadow"
                  >
                    <span className="font-bold text-slate-900">{s.name}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {s.unit_type === "formation" ? "編成" : "車両"}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
