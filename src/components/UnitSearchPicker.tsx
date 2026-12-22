"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Depot, Unit } from "@/types/database";

type Props = {
  seriesId: string;
  value: string;
  onChange: (unitId: string, unit: Unit | null) => void;
  unitLabel?: string;
};

const PAGE_SIZE = 100;

function escapeIlikePattern(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function findDepotName(depots: Depot[], depotId: string | null): string {
  if (!depotId) return "";
  const found = depots.find((d) => d.id === depotId);
  return found ? found.name : "";
}

export default function UnitSearchPicker({
  seriesId,
  value,
  onChange,
  unitLabel = "車両・編成",
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const lastSelectedIdRef = useRef("");

  const [depots, setDepots] = useState([] as Depot[]);
  const [units, setUnits] = useState([] as Unit[]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null as string | null);
  const [selectedUnit, setSelectedUnit] = useState(null as Unit | null);

  const [depotFilter, setDepotFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [keywordInput, setKeywordInput] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [page, setPage] = useState(0);

  // 入力から少し待って自動検索
  useEffect(() => {
    const trimmed = keywordInput.trim();
    if (trimmed === debouncedKeyword) return;

    const timer = window.setTimeout(() => {
      setDebouncedKeyword(trimmed);
      setPage(0);
    }, 300);

    return () => {
      window.clearTimeout(timer);
    };
  }, [keywordInput, debouncedKeyword]);

  // 形式が切り替わったら絞り込み条件を初期化し、所属一覧を取得
  useEffect(() => {
    setDepotFilter("");
    setStatusFilter("all");
    setKeywordInput("");
    setDebouncedKeyword("");
    setPage(0);
    setErrorMsg(null);

    if (!seriesId) {
      setDepots([]);
      setUnits([]);
      setTotalCount(0);
      return;
    }

    let active = true;

    async function loadDepots() {
      const { data, error } = await supabase
        .from("depots")
        .select("*")
        .eq("series_id", seriesId)
        .order("sort_order", { ascending: true });

      if (!active) return;

      if (error) {
        setErrorMsg(`所属一覧の取得に失敗しました: ${error.message}`);
        return;
      }

      setDepots((data ?? []) as Depot[]);
    }

    loadDepots();

    return () => {
      active = false;
    };
  }, [seriesId, supabase]);

  // 選択中の車両IDが外から渡された場合に表示用データを1件取得
  useEffect(() => {
    if (!value) {
      lastSelectedIdRef.current = "";
      setSelectedUnit(null);
      return;
    }

    if (lastSelectedIdRef.current === value) return;
    lastSelectedIdRef.current = value;

    let active = true;

    async function loadSelected() {
      const { data, error } = await supabase
        .from("units")
        .select("*")
        .eq("id", value)
        .maybeSingle();

      if (!active) return;

      if (error) {
        setErrorMsg(`選択中データの取得に失敗しました: ${error.message}`);
        return;
      }

      setSelectedUnit((data ?? null) as Unit | null);
    }

    loadSelected();

    return () => {
      active = false;
    };
  }, [value, supabase]);

  // 形式内の車両・編成をSupabaseから直接検索・100件ずつ取得
  useEffect(() => {
    if (!seriesId) return;

    let active = true;

    async function loadUnits() {
      setLoading(true);
      setErrorMsg(null);

      try {
        let query = supabase
          .from("units")
          .select("*", { count: "exact" })
          .eq("series_id", seriesId);

        if (depotFilter === "none") {
          query = query.is("depot_id", null);
        } else if (depotFilter) {
          query = query.eq("depot_id", depotFilter);
        }

        if (statusFilter === "active") {
          query = query.eq("is_active", true);
        } else if (statusFilter === "inactive") {
          query = query.eq("is_active", false);
        }

        if (debouncedKeyword) {
          const escaped = escapeIlikePattern(debouncedKeyword);
          query = query.ilike("name", `%${escaped}%`);
        }

        const from = page * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        const { data, count, error } = await query
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);

        if (!active) return;

        if (error) {
          setErrorMsg(`${unitLabel}一覧の取得に失敗しました: ${error.message}`);
          setUnits([]);
          setTotalCount(0);
          return;
        }

        const rows = (data ?? []) as Unit[];
        setUnits(rows);
        setTotalCount(count ?? rows.length);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadUnits();

    return () => {
      active = false;
    };
  }, [seriesId, depotFilter, statusFilter, debouncedKeyword, page, unitLabel, supabase]);

  function handleSelectUnit(unit: Unit) {
    lastSelectedIdRef.current = unit.id;
    setSelectedUnit(unit);
    onChange(unit.id, unit);
  }

  function handleClearSelection() {
    lastSelectedIdRef.current = "";
    setSelectedUnit(null);
    onChange("", null);
  }

  function handleSearchNow() {
    setDebouncedKeyword(keywordInput.trim());
    setPage(0);
  }

  function handleResetFilters() {
    setDepotFilter("");
    setStatusFilter("all");
    setKeywordInput("");
    setDebouncedKeyword("");
    setPage(0);
  }

  if (!seriesId) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-500">
        先に形式を選択すると、ここから{unitLabel}を検索・選択できます。
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const startNum = totalCount === 0 ? 0 : page * PAGE_SIZE + 1;
  const endNum = Math.min((page + 1) * PAGE_SIZE, totalCount);
  const visibleSelected =
    selectedUnit && value && selectedUnit.series_id === seriesId
      ? selectedUnit
      : null;
  const hasFilters = Boolean(
    depotFilter || statusFilter !== "all" || keywordInput.trim() || debouncedKeyword
  );

  return (
    <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50/70 p-3">
      {/* 選択中の表示バー */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="min-w-0">
          <span className="font-semibold text-slate-600">選択中の{unitLabel}: </span>
          {visibleSelected ? (
            <span className="font-bold text-blue-700">
              {visibleSelected.name}
              {visibleSelected.is_active ? "" : "（非現存）"}
              {findDepotName(depots, visibleSelected.depot_id)
                ? ` / ${findDepotName(depots, visibleSelected.depot_id)}`
                : ""}
            </span>
          ) : (
            <span className="text-slate-400">未選択（下の一覧からタップして選択）</span>
          )}
        </div>
        {visibleSelected && (
          <button
            type="button"
            onClick={handleClearSelection}
            className="shrink-0 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
          >
            選択解除
          </button>
        )}
      </div>

      {/* エラー表示 */}
      {errorMsg && (
        <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {/* 絞り込み・検索欄（親フォーム誤送信を防ぐためformタグ不使用） */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="flex gap-1.5 sm:col-span-2">
          <input
            type="text"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearchNow();
              }
            }}
            placeholder={`${unitLabel}番号で検索（例: 104-1234、1234）`}
            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={handleSearchNow}
            className="shrink-0 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            検索
          </button>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(0);
          }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="all">状態: すべて</option>
          <option value="active">現存のみ</option>
          <option value="inactive">非現存のみ</option>
        </select>
      </div>

      {depots.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={depotFilter}
            onChange={(e) => {
              setDepotFilter(e.target.value);
              setPage(0);
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">所属: すべて</option>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            <option value="none">所属未設定</option>
          </select>
        </div>
      )}

      {/* 件数・ページ切り替え */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            該当{unitLabel}:{" "}
            <strong>{totalCount.toLocaleString("ja-JP")}件</strong>
            {totalCount > 0 && (
              <span className="ml-1 text-slate-500">
                （{startNum.toLocaleString("ja-JP")}〜{endNum.toLocaleString("ja-JP")}件目 / {page + 1}/{totalPages}）
              </span>
            )}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[11px] text-blue-600 hover:underline"
            >
              条件クリア
            </button>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border bg-white px-2.5 py-1 text-[11px] disabled:opacity-40"
            >
              ◀ 前の{PAGE_SIZE}件
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border bg-white px-2.5 py-1 text-[11px] disabled:opacity-40"
            >
              次の{PAGE_SIZE}件 ▶
            </button>
          </div>
        )}
      </div>

      {/* 候補一覧 */}
      {loading ? (
        <div className="rounded border bg-white p-4 text-center text-xs text-slate-500">
          {unitLabel}を読み込み中...
        </div>
      ) : units.length === 0 ? (
        <div className="rounded border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
          条件に一致する{unitLabel}が見つかりませんでした。
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto rounded border border-slate-200 bg-white p-2">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
            {units.map((unit) => {
              const isSelected = unit.id === value;
              const depotName = findDepotName(depots, unit.depot_id);

              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => handleSelectUnit(unit)}
                  className={`flex flex-col items-start gap-0.5 rounded border px-2.5 py-1.5 text-left text-xs transition ${
                    isSelected
                      ? "border-blue-600 bg-blue-600 font-bold text-white"
                      : "border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50"
                  }`}
                >
                  <span className="w-full break-all leading-snug">{unit.name}</span>
                  <span
                    className={`flex flex-wrap gap-1 text-[10px] ${
                      isSelected ? "text-blue-100" : "text-slate-500"
                    }`}
                  >
                    <span>{unit.is_active ? "現存" : "非現存"}</span>
                    {depotName && <span>/ {depotName}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
