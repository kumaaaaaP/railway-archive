import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const revalidate = 60;

export default async function HomePage() {
  const supabase = await createClient();
  const [{ data: categories }, { data: companies }] = await Promise.all([
    supabase.from("categories").select("*").order("sort_order"),
    supabase.from("companies").select("*").order("sort_order"),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">鉄道事業者一覧</h1>
        <p className="mt-1 text-sm text-slate-600">地域・区分ごとに事業者を選択してください。</p>
      </div>

      {(!categories || categories.length === 0) && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          データがまだありません。右上の「管理画面」から区分と鉄道会社を登録してください。
        </div>
      )}

      {categories?.map((cat) => {
        const catCompanies = companies?.filter((c) => c.category_id === cat.id) ?? [];
        return (
          <section key={cat.id} className="space-y-3">
            <h2 className="border-l-4 border-blue-600 pl-3 text-lg font-bold text-slate-800">
              {cat.name}
            </h2>
            {catCompanies.length === 0 ? (
              <p className="text-sm text-slate-400">登録された事業者はありません</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {catCompanies.map((company) => (
                  <Link
                    key={company.id}
                    href={`/company/${company.slug}`}
                    className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-400 hover:shadow"
                  >
                    <div className="font-semibold text-slate-900">{company.name}</div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
