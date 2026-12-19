"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Company, Series } from "@/types/database";

export type CopiedCarRow = {
  position: number;
  car_number: string;
  car_type: string;
  has_page: false;
};

type Props = {
  companies: Company[];
  seriesList: Series[];
  currentUnitId?: string;
  defaultSeriesId?: string;
  onCopy: (rows: CopiedCarRow[], sourceLabel: string) => void;
};

type RawUnitWithCars = {
  id: string;
  name: string;
  series_id: string;
  is_active: boolean;
  cars: { id: string }[] | { id: string } | null;
};

type CandidateUnit = {
  id: string;
  name: string;
  series_id: string;
  is_active: boolean;
  carCount: number;
};

type PreviewCar = {
  id: string;
  position: number;
  car_number: string;
  car_type: string;
};

const PICKER_PAGE_SIZE = 50;

export default function FormationCopyPicker({
  companies,
  seriesList,
  currentUnitId,
  defaultSeriesId,
  onCopy,
}: Props) {
  const supabase = useMemo(() => createClient(), []);

  const [isOpen, setIsOpen] = useState(false);
  const [filterCompId, setFilterCompId] = useState("");
  const [filterSerId, setFilterSerId] = useState("");
  const [keywordInput, setKeywordInput] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [page, setPage] = useState(0);

  const [candidates, setCandidates] = useState<CandidateUnit[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [previewUnit, setPreviewUnit] = useState<CandidateUnit | null>(null);
  const [previewCars, setPreviewCars] = useState<PreviewCar[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const companyMap = useMemo(() => {
    const m = new Map<string, Company>();
    companies.forEach((c) => m.set(c.id, c));
    return m;
  }, [companies]);

  const seriesMap = useMemo(() => {
    const m = new Map<string, Series>();
    seriesList.forEach((s) => m.set(s.id, s));
    return m;
  }, [seriesList]);

  const selectableSeries = useMemo(() => {
    return seriesList.filter((s) => {
      if (s.unit_type !== "formation") return false;
      if (filterCompId && s.company_id !== filterCompId) return false;
      return true;
    });
  }, [seriesList, filterCompId]);

  function handleToggleOpen() {
    if (!isOpen) {
      if (defaultSeriesId) {
        const defSer = seriesMap.get(defaultSeriesId);
        setFilterCompId(defSer?.company_id ?? "");
        setFilterSerId(defaultSeriesId);
      } else {
        setFilterCompId("");
        setFilterSerId("");
      }
      setKeywordInput("");
      setAppliedKeyword("");
      setPage(0);
      setPreviewUnit(null);
      setPreviewCars([]);
      setErrorMsg(null);
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    async function loadCandidates() {
      setLoadingList(true);
      setErrorMsg(null);

      try {
        let query = supabase
          .from("units")
          .select("id, name, series_id, is_active, cars!inner(id)", { count: "exact" });

        if (filterSerId) {
          query = query.eq("series_id", filterSerId);
        } else if (filterCompId) {
          const compSeriesIds = seriesList
            .filter((s) => s.company_id === filterCompId)
            .map((s) => s.id);
          if (compSeriesIds.length === 0) {
            if (active) {
              setCandidates([]);
              setTotalCount(0);
            }
            return;
          }
          query = query.in("series_id", compSeriesIds);
        }

        if (currentUnitId) {
          query = query.neq("id", currentUnitId);
        }

        const trimmed = appliedKeyword.trim();
        if (trimmed) {
          query = query.ilike("name", `%${trimmed}%`);
        }

        const from = page * PICKER_PAGE_SIZE;
        const to = from + PICKER_PAGE_SIZE - 1;

        const { data, count, error } = await query
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
          .range(from, to);

        if (!active) return;

        if (error) {
          setErrorMsg(`一覧の読み込みに失敗しました: ${error.message}`);
          setCandidates([]);
          setTotalCount(0);
          return;
        }

        const rows = (data ?? []) as RawUnitWithCars[];
        const parsed: CandidateUnit[] = rows.map((row) => ({
          id: row.id,
          name: row.name,
          series_id: row.series_id,
          is_active: row.is_active,
          carCount: Array.isArray(row.cars) ? row.cars.length : row.cars ? 1 : 0,
        }));

        setCandidates(parsed);
        setTotalCount(count ?? parsed.length);
      } finally {
        if (active) setLoadingList(false);
      }
    }

    loadCandidates();
    return () => {
      active = false;
    };
  }, [isOpen, filterCompId, filterSerId, appliedKeyword, page, currentUnitId, seriesList, supabase]);

  async function handleSelectPreview(unit: CandidateUnit) {
    setPreviewUnit(unit);
    setPreviewCars([]);
    setLoadingPreview(true);
    setErrorMsg(null);

    const { data, error } = await supabase
      .from("cars")
      .select("id, position, car_number, car_type")
      .eq("unit_id", unit.id)
      .order("position", { ascending: true });

    setLoadingPreview(false);

    if (error) {
      setErrorMsg(`編成表の取得に失敗しました: ${error.message}`);
      return;
    }

    setPreviewCars((data ?? []) as PreviewCar[]);
  }

  function handleConfirmCopy() {
    if (!previewUnit || previewCars.length === 0) return;

    const copiedRows: CopiedCarRow[] = previewCars.map((c, idx) => ({
      position: c.position || idx + 1,
      car_number: c.car_number ?? "",
      car_type: c.car_type ?? "",
      has_page: false,
    }));

    const ser = seriesMap.get(previewUnit.series_id);
    const comp = ser ? companyMap.get(ser.company_id) : undefined;
    const sourceLabel = [comp?.name, ser?.name, previewUnit.name].filter(Boolean).join(" ");

    onCopy(copiedRows, sourceLabel);
    setIsOpen(false);
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PICKER_PAGE_SIZE));

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleToggleOpen}
        className="inline-flex items-center gap-1.5 rounded border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
      >
        {isOpen ? "編成表コピー一覧を閉じる" : "編成表をコピー"}
      </button>

      {isOpen && (
        <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-indigo-950">
              既存編成から編成表をコピー
            </h3>
            <button
              type="button"
              onClick={() => {
                setFilterCompId("");
                setFilterSerId("");
                setKeywordInput("");
                setAppliedKeyword("");
                setPage(0);
                setPreviewUnit(null);
                setPreviewCars([]);
              }}
              className="text-xs text-indigo-700 hover:underline"
            >
              絞り込みをリセット
            </button>
          </div>

          {errorMsg && (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {/* 絞り込み欄 */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={filterCompId}
              onChange={(e) => {
                setFilterCompId(e.target.value);
                setFilterSerId("");
                setPage(0);
                setPreviewUnit(null);
                setPreviewCars([]);
              }}
              className="rounded border bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">会社（すべて）</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={filterSerId}
              onChange={(e) => {
                setFilterSerId(e.target.value);
                setPage(0);
                setPreviewUnit(null);
                setPreviewCars([]);
              }}
              className="rounded border bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">形式（すべて）</option>
              {selectableSeries.map((s) => {
                const comp = companyMap.get(s.company_id);
                return (
                  <option key={s.id} value={s.id}>
                    {filterCompId ? s.name : comp ? `[${comp.name}] ${s.name}` : s.name}
                  </option>
                );
              })}
            </select>

            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="編成名で検索（例: J14）"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setAppliedKeyword(keywordInput);
                    setPage(0);
                  }
                }}
                className="min-w-0 flex-1 rounded border bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setAppliedKeyword(keywordInput);
                  setPage(0);
                }}
                className="shrink-0 rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                検索
              </button>
            </div>
          </div>

          {/* 候補編成一覧 */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                編成表のある編成: <strong>{totalCount}件</strong>（{page + 1} / {totalPages}）
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page === 0 || loadingList}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="rounded border bg-white px-2.5 py-1 disabled:opacity-40"
                  >
                    前へ
                  </button>
                  <button
                    type="button"
                    disabled={page + 1 >= totalPages || loadingList}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border bg-white px-2.5 py-1 disabled:opacity-40"
                  >
                    次へ
                  </button>
                </div>
              )}
            </div>

            {loadingList ? (
              <div className="rounded border bg-white p-4 text-center text-xs text-slate-500">
                編成一覧を読み込み中...
              </div>
            ) : candidates.length === 0 ? (
              <div className="rounded border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                条件に一致する「編成表登録済みの編成」が見つかりません。
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto rounded border border-slate-200 bg-white divide-y divide-slate-100">
                {candidates.map((unit) => {
                  const ser = seriesMap.get(unit.series_id);
                  const comp = ser ? companyMap.get(ser.company_id) : undefined;
                  const isSelected = previewUnit?.id === unit.id;

                  return (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() => handleSelectPreview(unit)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                        isSelected ? "bg-indigo-100 font-semibold text-indigo-950" : "hover:bg-slate-50"
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        {[comp?.name, ser?.name].filter(Boolean).join(" / ")}{" "}
                        <strong className="text-slate-900">{unit.name}</strong>
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        {unit.carCount}両
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* プレビュー & 反映ボタン */}
          {previewUnit && (
            <div className="space-y-2 rounded-lg border border-indigo-300 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">
                  コピー元の確認: {previewUnit.name}（{previewCars.length}両）
                </div>
                <button
                  type="button"
                  disabled={loadingPreview || previewCars.length === 0}
                  onClick={handleConfirmCopy}
                  className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  この編成表を入力する
                </button>
              </div>

              {loadingPreview ? (
                <p className="text-xs text-slate-500">編成表を読み込み中...</p>
              ) : previewCars.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-2 py-1">号車</th>
                        <th className="px-2 py-1">車種</th>
                        <th className="px-2 py-1">車両番号</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewCars.map((c) => (
                        <tr key={c.id}>
                          <td className="px-2 py-1 text-slate-600">{c.position}号車</td>
                          <td className="px-2 py-1 text-slate-600">{c.car_type || "-"}</td>
                          <td className="px-2 py-1 font-medium text-slate-900">{c.car_number}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <p className="text-[11px] text-slate-500">
                ※入力後、必要な車両番号だけ書き換えて保存してください。「個別車両ページを作成」はすべてオフの状態で入力されます。
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
