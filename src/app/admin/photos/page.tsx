"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Car, Company, Photo, Series, Unit } from "@/types/database";

type DbError = {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
} | null;

type PhotoDraft = {
  shot_date: string;
  location: string;
  train_number: string;
  train_type_dest: string;
  note: string;
  is_representative: boolean;
  car_id: string;
};

type RawPhotoRow = Photo & { units?: unknown };

const PAGE_SIZE = 30;

function extractStoragePath(imageUrl: string): string | null {
  const marker = "/storage/v1/object/public/photos/";
  const idx = imageUrl.indexOf(marker);
  if (idx === -1) return null;
  const raw = imageUrl.slice(idx + marker.length).split("?")[0];
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function toDraft(photo: Photo): PhotoDraft {
  return {
    shot_date: photo.shot_date ?? "",
    location: photo.location ?? "",
    train_number: photo.train_number ?? "",
    train_type_dest: photo.train_type_dest ?? "",
    note: photo.note ?? "",
    is_representative: Boolean(photo.is_representative),
    car_id: photo.car_id ?? "",
  };
}

function isPhotoDirty(photo: Photo, draft: PhotoDraft): boolean {
  return (
    draft.shot_date !== (photo.shot_date ?? "") ||
    draft.location !== (photo.location ?? "") ||
    draft.train_number !== (photo.train_number ?? "") ||
    draft.train_type_dest !== (photo.train_type_dest ?? "") ||
    draft.note !== (photo.note ?? "") ||
    draft.is_representative !== Boolean(photo.is_representative) ||
    draft.car_id !== (photo.car_id ?? "")
  );
}

export default function AdminPhotosPage() {
  const supabase = useMemo(() => createClient(), []);

  // 認証状態
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userEmail, setUserEmail] = useState("確認中...");

  // 通知メッセージ
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // 階層マスター
  const [companies, setCompanies] = useState<Company[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);

  // 絞り込み状態
  const [filterCompId, setFilterCompId] = useState("");
  const [filterSerId, setFilterSerId] = useState("");
  const [filterUnitId, setFilterUnitId] = useState("");
  const [filterCarId, setFilterCarId] = useState("");
  const [sortMode, setSortMode] = useState<"newest_upload" | "newest_shot" | "oldest_shot">(
    "newest_upload"
  );
  const [page, setPage] = useState(0);

  // 絞り込みプルダウン用データ
  const [filterUnits, setFilterUnits] = useState<Unit[]>([]);
  const [filterCars, setFilterCars] = useState<Car[]>([]);

  // 写真一覧と関連情報
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [unitInfoMap, setUnitInfoMap] = useState(() => new Map<string, Unit>());
  const [carsByUnitMap, setCarsByUnitMap] = useState(() => new Map<string, Car[]>());

  // 編集ドラフト・処理中ID
  const [drafts, setDrafts] = useState({} as Record<string, PhotoDraft>);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // 別の編成・車両への移動パネル状態
  const [movingPhotoId, setMovingPhotoId] = useState<string | null>(null);
  const [moveCompId, setMoveCompId] = useState("");
  const [moveSerId, setMoveSerId] = useState("");
  const [moveUnitId, setMoveUnitId] = useState("");
  const [moveCarId, setMoveCarId] = useState("");
  const [moveUnits, setMoveUnits] = useState<Unit[]>([]);
  const [moveCars, setMoveCars] = useState<Car[]>([]);
  const [movingSaving, setMovingSaving] = useState(false);

  const showDbError = useCallback((action: string, error: DbError): boolean => {
    if (!error) return false;
    const text = [
      `【${action}エラー】${error.message}`,
      error.code ? `コード: ${error.code}` : "",
      error.details ? `詳細: ${error.details}` : "",
      error.hint ? `ヒント: ${error.hint}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    setErrorMsg(text);
    return true;
  }, []);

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

  const fetchAllUnitsBySeries = useCallback(
    async (seriesId: string): Promise<Unit[]> => {
      const result: Unit[] = [];
      let offset = 0;
      const chunk = 1000;
      while (true) {
        const { data, error } = await supabase
          .from("units")
          .select("*")
          .eq("series_id", seriesId)
          .order("sort_order", { ascending: true })
          .range(offset, offset + chunk - 1);
        if (error) {
          showDbError("編成・車両読み込み", error);
          return result;
        }
        const batch = (data ?? []) as Unit[];
        result.push(...batch);
        if (batch.length < chunk) break;
        offset += chunk;
      }
      return result;
    },
    [supabase, showDbError]
  );

  // 初期ロード：認証 + 会社・形式マスター
  useEffect(() => {
    let active = true;
    async function init() {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (!active) return;

      if (userErr || !userData.user) {
        setUserEmail(userErr ? `認証エラー: ${userErr.message}` : "未ログイン");
        setIsLoggedIn(false);
        setAuthChecked(true);
        return;
      }

      setUserEmail(userData.user.email ?? "ログイン済み");
      setIsLoggedIn(true);

      const [cRes, sRes] = await Promise.all([
        supabase.from("companies").select("*").order("sort_order", { ascending: true }),
        supabase.from("series").select("*").order("sort_order", { ascending: true }),
      ]);

      if (!active) return;
      if (cRes.error) showDbError("会社一覧読み込み", cRes.error);
      if (sRes.error) showDbError("形式一覧読み込み", sRes.error);

      if (cRes.data) setCompanies(cRes.data as Company[]);
      if (sRes.data) setSeriesList(sRes.data as Series[]);
      setAuthChecked(true);
    }
    init();
    return () => {
      active = false;
    };
  }, [supabase, showDbError]);

  // 絞り込み：形式選択時に編成/車両一覧を読み込む
  useEffect(() => {
    let active = true;
    if (!filterSerId) {
      setFilterUnits([]);
      return;
    }
    fetchAllUnitsBySeries(filterSerId).then((list) => {
      if (active) setFilterUnits(list);
    });
    return () => {
      active = false;
    };
  }, [filterSerId, fetchAllUnitsBySeries]);

  // 絞り込み：編成選択時に号車一覧を読み込む
  useEffect(() => {
    let active = true;
    if (!filterUnitId) {
      setFilterCars([]);
      return;
    }
    const targetSer = seriesMap.get(filterSerId);
    if (targetSer && targetSer.unit_type !== "formation") {
      setFilterCars([]);
      return;
    }
    supabase
      .from("cars")
      .select("*")
      .eq("unit_id", filterUnitId)
      .order("position", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          showDbError("号車一覧読み込み", error);
          return;
        }
        setFilterCars((data ?? []) as Car[]);
      });
    return () => {
      active = false;
    };
  }, [filterUnitId, filterSerId, seriesMap, supabase, showDbError]);

  // 移動パネル：形式選択時に編成/車両一覧を読み込む
  useEffect(() => {
    let active = true;
    if (!moveSerId) {
      setMoveUnits([]);
      return;
    }
    fetchAllUnitsBySeries(moveSerId).then((list) => {
      if (active) setMoveUnits(list);
    });
    return () => {
      active = false;
    };
  }, [moveSerId, fetchAllUnitsBySeries]);

  // 移動パネル：編成選択時に号車一覧を読み込む
  useEffect(() => {
    let active = true;
    if (!moveUnitId) {
      setMoveCars([]);
      return;
    }
    const targetSer = seriesMap.get(moveSerId);
    if (targetSer && targetSer.unit_type !== "formation") {
      setMoveCars([]);
      return;
    }
    supabase
      .from("cars")
      .select("*")
      .eq("unit_id", moveUnitId)
      .order("position", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          showDbError("移動先号車読み込み", error);
          return;
        }
        setMoveCars((data ?? []) as Car[]);
      });
    return () => {
      active = false;
    };
  }, [moveUnitId, moveSerId, seriesMap, supabase, showDbError]);

  // 写真一覧読み込み
  const loadPhotos = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoadingPhotos(true);
    setErrorMsg(null);
    try {
      let query;
      if (filterCarId) {
        query = supabase
          .from("photos")
          .select("*", { count: "exact" })
          .eq("car_id", filterCarId);
      } else if (filterUnitId) {
        query = supabase
          .from("photos")
          .select("*", { count: "exact" })
          .eq("unit_id", filterUnitId);
      } else if (filterSerId) {
        query = supabase
          .from("photos")
          .select("*, units!inner(series_id)", { count: "exact" })
          .eq("units.series_id", filterSerId);
      } else if (filterCompId) {
        query = supabase
          .from("photos")
          .select("*, units!inner(series_id, series!inner(company_id))", { count: "exact" })
          .eq("units.series.company_id", filterCompId);
      } else {
        query = supabase.from("photos").select("*", { count: "exact" });
      }

      if (sortMode === "newest_upload") {
        query = query.order("created_at", { ascending: false });
      } else if (sortMode === "newest_shot") {
        query = query
          .order("shot_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false });
      } else {
        query = query
          .order("shot_date", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false });
      }

      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count, error } = await query.range(from, to);

      if (showDbError("写真一覧読み込み", error)) {
        setPhotos([]);
        setTotalCount(0);
        return;
      }

      const rows: Photo[] = ((data ?? []) as RawPhotoRow[]).map((row) => ({
        id: row.id,
        unit_id: row.unit_id,
        car_id: row.car_id,
        image_url: row.image_url,
        shot_date: row.shot_date,
        location: row.location ?? "",
        train_number: row.train_number ?? "",
        train_type_dest: row.train_type_dest ?? "",
        note: row.note ?? "",
        is_representative: Boolean(row.is_representative),
        created_at: row.created_at,
      }));

      setPhotos(rows);
      setTotalCount(count ?? rows.length);

      const nextDrafts: Record<string, PhotoDraft> = {};
      rows.forEach((p) => {
        nextDrafts[p.id] = toDraft(p);
      });
      setDrafts(nextDrafts);

      // 表示中の写真に紐づく編成・号車情報だけを取得
      const unitIds = Array.from(new Set(rows.map((r) => r.unit_id)));
      if (unitIds.length === 0) {
        setUnitInfoMap(new Map());
        setCarsByUnitMap(new Map());
        return;
      }

      const [uRes, carRes] = await Promise.all([
        supabase.from("units").select("*").in("id", unitIds),
        supabase
          .from("cars")
          .select("*")
          .in("unit_id", unitIds)
          .order("position", { ascending: true }),
      ]);

      if (uRes.error) showDbError("所属編成情報読み込み", uRes.error);
      if (carRes.error) showDbError("号車情報読み込み", carRes.error);

      const uMap = new Map<string, Unit>();
      ((uRes.data ?? []) as Unit[]).forEach((u) => uMap.set(u.id, u));
      setUnitInfoMap(uMap);

      const cMap = new Map<string, Car[]>();
      ((carRes.data ?? []) as Car[]).forEach((c) => {
        const list = cMap.get(c.unit_id) ?? [];
        list.push(c);
        cMap.set(c.unit_id, list);
      });
      setCarsByUnitMap(cMap);
    } finally {
      setLoadingPhotos(false);
    }
  }, [
    isLoggedIn,
    filterCompId,
    filterSerId,
    filterUnitId,
    filterCarId,
    sortMode,
    page,
    supabase,
    showDbError,
  ]);

  useEffect(() => {
    if (authChecked && isLoggedIn) {
      loadPhotos();
    }
  }, [authChecked, isLoggedIn, loadPhotos]);

  // 写真のメタ情報保存
  async function handleSavePhoto(photo: Photo) {
    const draft = drafts[photo.id];
    if (!draft) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setSavingId(photo.id);
    try {
      const payload = {
        shot_date: draft.shot_date.trim() || null,
        location: draft.location.trim(),
        train_number: draft.train_number.trim(),
        train_type_dest: draft.train_type_dest.trim(),
        note: draft.note,
        is_representative: draft.is_representative,
        car_id: draft.car_id || null,
      };

      const { data, error } = await supabase
        .from("photos")
        .update(payload)
        .eq("id", photo.id)
        .select("id");

      if (showDbError("写真情報保存", error)) return;
      if (!data || data.length === 0) {
        showDbError("写真情報保存", {
          message:
            "更新が反映されませんでした（権限不足、または対象の写真がすでに削除されている可能性があります）。",
        });
        return;
      }

      const updated: Photo = { ...photo, ...payload };
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? updated : p)));
      setDrafts((prev) => ({ ...prev, [photo.id]: toDraft(updated) }));
      setStatusMsg("写真の情報を保存しました。");
    } finally {
      setSavingId(null);
    }
  }

  // 写真削除（DB + Storage）
  async function handleDeletePhoto(photo: Photo) {
    if (
      !window.confirm(
        "この写真を完全に削除しますか？\n※データベースの記録と画像ファイルが削除され、元に戻せません。"
      )
    ) {
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setDeletingId(photo.id);
    try {
      const { data, error } = await supabase
        .from("photos")
        .delete()
        .eq("id", photo.id)
        .select("id");

      if (showDbError("写真削除", error)) return;
      if (!data || data.length === 0) {
        showDbError("写真削除", {
          message:
            "削除が反映されませんでした（権限不足、または対象の写真がすでに削除されている可能性があります）。",
        });
        return;
      }

      const storagePath = extractStoragePath(photo.image_url);
      let storageWarning = "";
      if (storagePath) {
        const { error: rmErr } = await supabase.storage.from("photos").remove([storagePath]);
        if (rmErr) {
          storageWarning = `（画像ファイルの自動削除のみ失敗: ${rmErr.message}）`;
        }
      }

      setStatusMsg(`写真を削除しました。${storageWarning}`);
      if (photos.length === 1 && page > 0) {
        setPage((p) => p - 1);
      } else {
        await loadPhotos();
      }
    } finally {
      setDeletingId(null);
    }
  }

  // 移動パネルを開く
  function openMovePanel(photo: Photo) {
    if (movingPhotoId === photo.id) {
      setMovingPhotoId(null);
      return;
    }
    const u = unitInfoMap.get(photo.unit_id);
    const s = u ? seriesMap.get(u.series_id) : undefined;
    setMovingPhotoId(photo.id);
    setMoveCompId(s?.company_id ?? "");
    setMoveSerId(s?.id ?? "");
    setMoveUnitId(photo.unit_id);
    setMoveCarId(photo.car_id ?? "");
  }

  // 所属編成・車両の変更を保存
  async function handleMovePhoto(photo: Photo) {
    if (!moveUnitId) {
      alert("移動先の編成 / 車両を選択してください。");
      return;
    }
    const targetSer = seriesMap.get(moveSerId);
    const isTargetFormation = targetSer?.unit_type === "formation";

    setErrorMsg(null);
    setStatusMsg(null);
    setMovingSaving(true);
    try {
      const { data, error } = await supabase
        .from("photos")
        .update({
          unit_id: moveUnitId,
          car_id: isTargetFormation && moveCarId ? moveCarId : null,
        })
        .eq("id", photo.id)
        .select("id");

      if (showDbError("所属変更", error)) return;
      if (!data || data.length === 0) {
        showDbError("所属変更", {
          message: "移動が反映されませんでした（権限不足の可能性があります）。",
        });
        return;
      }

      setMovingPhotoId(null);
      setStatusMsg("写真の所属編成・車両を変更しました。");
      await loadPhotos();
    } finally {
      setMovingSaving(false);
    }
  }

  const selectableFilterSeries = filterCompId
    ? seriesList.filter((s) => s.company_id === filterCompId)
    : seriesList;

  const selectableMoveSeries = moveCompId
    ? seriesList.filter((s) => s.company_id === moveCompId)
    : seriesList;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const selectedFilterSeries = filterSerId ? seriesMap.get(filterSerId) : undefined;

  if (!authChecked) {
    return (
      <div className="rounded-lg border bg-white p-6 text-sm text-slate-600">
        ログイン状態を確認中...
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="space-y-4 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">アップロード済み写真の編集・削除</h1>
        <p className="text-sm text-slate-600">
          このページを利用するには管理者ログインが必要です（状態: {userEmail}）。
        </p>
        <Link
          href="/login"
          className="inline-block rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white"
        >
          ログイン画面へ
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">アップロード済み写真の編集・削除</h1>
          <p className="text-xs text-slate-500">ログイン状態: {userEmail}</p>
        </div>
        <Link
          href="/admin"
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
        >
          ← 管理画面トップへ戻る
        </Link>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-400 bg-red-50 p-4 text-sm text-red-900">
          <div className="flex items-start justify-between gap-2">
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{errorMsg}</pre>
            <button
              onClick={() => setErrorMsg(null)}
              className="shrink-0 rounded border border-red-300 bg-white px-2 py-0.5 text-xs text-red-700"
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <div className="flex items-center justify-between gap-2">
            <span>{statusMsg}</span>
            <button
              onClick={() => setStatusMsg(null)}
              className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] text-emerald-800"
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      {/* 絞り込み・並び替えエリア */}
      <div className="rounded-lg border bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">写真の絞り込み・並び替え</h2>
          {(filterCompId || filterSerId || filterUnitId || filterCarId) && (
            <button
              onClick={() => {
                setFilterCompId("");
                setFilterSerId("");
                setFilterUnitId("");
                setFilterCarId("");
                setPage(0);
              }}
              className="text-xs text-blue-600 hover:underline"
            >
              絞り込みをリセット
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <select
            value={filterCompId}
            onChange={(e) => {
              setFilterCompId(e.target.value);
              setFilterSerId("");
              setFilterUnitId("");
              setFilterCarId("");
              setPage(0);
            }}
            className="rounded border bg-slate-50 px-3 py-2 text-sm"
          >
            <option value="">1. 鉄道会社（すべて表示）</option>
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
              setFilterUnitId("");
              setFilterCarId("");
              setPage(0);
            }}
            className="rounded border bg-slate-50 px-3 py-2 text-sm"
          >
            <option value="">2. 形式（すべて表示）</option>
            {selectableFilterSeries.map((s) => {
              const comp = companyMap.get(s.company_id);
              return (
                <option key={s.id} value={s.id}>
                  {filterCompId ? s.name : comp ? `[${comp.name}] ${s.name}` : s.name}
                </option>
              );
            })}
          </select>

          <select
            value={filterUnitId}
            onChange={(e) => {
              setFilterUnitId(e.target.value);
              setFilterCarId("");
              setPage(0);
            }}
            disabled={!filterSerId}
            className="rounded border bg-slate-50 px-3 py-2 text-sm disabled:opacity-50"
          >
            <option value="">
              {filterSerId
                ? `3. 編成 / 車両（${filterUnits.length}件）`
                : "3. 形式を選ぶと絞り込めます"}
            </option>
            {filterUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          {selectedFilterSeries?.unit_type === "formation" && filterUnitId && (
            <select
              value={filterCarId}
              onChange={(e) => {
                setFilterCarId(e.target.value);
                setPage(0);
              }}
              className="rounded border bg-slate-50 px-3 py-2 text-sm"
            >
              <option value="">4. 個別車両（すべて表示）</option>
              {filterCars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.position}号車: {c.car_number}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortMode}
            onChange={(e) => {
              setSortMode(e.target.value as typeof sortMode);
              setPage(0);
            }}
            className="rounded border px-3 py-2 text-sm"
          >
            <option value="newest_upload">並び順: アップロードが新しい順</option>
            <option value="newest_shot">並び順: 撮影日が新しい順</option>
            <option value="oldest_shot">並び順: 撮影日が古い順</option>
          </select>

          <button
            onClick={() => loadPhotos()}
            className="rounded border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50"
          >
            一覧を再読み込み
          </button>
        </div>
      </div>

      {/* 件数・ページ切り替え（上） */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          該当写真: <strong>{totalCount}枚</strong>（{page + 1} / {totalPages} ページ）
        </span>
        <div className="flex items-center gap-2">
          <button
            disabled={page === 0 || loadingPhotos}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded border bg-white px-3 py-1.5 disabled:opacity-40"
          >
            ◀ 前の{PAGE_SIZE}枚
          </button>
          <button
            disabled={page + 1 >= totalPages || loadingPhotos}
            onClick={() => setPage((p) => p + 1)}
            className="rounded border bg-white px-3 py-1.5 disabled:opacity-40"
          >
            次の{PAGE_SIZE}枚 ▶
          </button>
        </div>
      </div>

      {/* 写真一覧 */}
      {loadingPhotos ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-slate-500">
          写真を読み込み中...
        </div>
      ) : photos.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          条件に一致する写真はありません。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {photos.map((photo) => {
            const draft = drafts[photo.id] ?? toDraft(photo);
            const dirty = isPhotoDirty(photo, draft);
            const parentUnit = unitInfoMap.get(photo.unit_id);
            const parentSeries = parentUnit ? seriesMap.get(parentUnit.series_id) : undefined;
            const parentCompany = parentSeries ? companyMap.get(parentSeries.company_id) : undefined;
            const unitCars = carsByUnitMap.get(photo.unit_id) ?? [];
            const isFormation = parentSeries?.unit_type === "formation";
            const isMovingOpen = movingPhotoId === photo.id;

            const breadcrumbLabel = [parentCompany?.name, parentSeries?.name, parentUnit?.name]
              .filter(Boolean)
              .join(" / ");

            return (
              <div
                key={photo.id}
                className={`overflow-hidden rounded-lg border bg-white shadow-sm ${
                  dirty ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"
                }`}
              >
                {/* サムネイル & 所属表示 */}
                <div className="flex flex-col gap-3 border-b bg-slate-50 p-3 sm:flex-row">
                  <a
                    href={photo.image_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0"
                  >
                    <img
                      src={photo.image_url}
                      alt={breadcrumbLabel || "鉄道写真"}
                      className="h-32 w-full rounded object-cover sm:w-44"
                    />
                  </a>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dirty && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          未保存の変更あり
                        </span>
                      )}
                      {photo.is_representative && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                          代表
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-bold text-slate-800 break-all">
                      {breadcrumbLabel || "（所属情報なし）"}
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {parentUnit && (
                        <Link
                          href={`/unit/${parentUnit.id}`}
                          target="_blank"
                          className="text-blue-600 hover:underline"
                        >
                          公開ページを見る ↗
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openMovePanel(photo)}
                        className="text-slate-600 underline hover:text-slate-900"
                      >
                        {isMovingOpen ? "所属変更を閉じる" : "別の編成・車両へ移動"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 所属編成・車両の移動パネル */}
                {isMovingOpen && (
                  <div className="border-b border-blue-200 bg-blue-50/60 p-3 space-y-2">
                    <div className="text-xs font-bold text-blue-900">
                      別の編成・車両へ移動（※撮影日等の編集内容とは別に即反映されます）
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        value={moveCompId}
                        onChange={(e) => {
                          setMoveCompId(e.target.value);
                          setMoveSerId("");
                          setMoveUnitId("");
                          setMoveCarId("");
                        }}
                        className="rounded border bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">1. 鉄道会社</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={moveSerId}
                        onChange={(e) => {
                          setMoveSerId(e.target.value);
                          setMoveUnitId("");
                          setMoveCarId("");
                        }}
                        className="rounded border bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">2. 形式</option>
                        {selectableMoveSeries.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={moveUnitId}
                        onChange={(e) => {
                          setMoveUnitId(e.target.value);
                          setMoveCarId("");
                        }}
                        className="rounded border bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">3. 編成 / 車両を選択</option>
                        {moveUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>

                      {seriesMap.get(moveSerId)?.unit_type === "formation" && (
                        <select
                          value={moveCarId}
                          onChange={(e) => setMoveCarId(e.target.value)}
                          className="rounded border bg-white px-2 py-1.5 text-xs"
                        >
                          <option value="">4. 個別車両（任意）</option>
                          {moveCars.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.position}号車: {c.car_number}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setMovingPhotoId(null)}
                        className="rounded border bg-white px-3 py-1 text-xs"
                      >
                        キャンセル
                      </button>
                      <button
                        type="button"
                        disabled={movingSaving || !moveUnitId}
                        onClick={() => handleMovePhoto(photo)}
                        className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {movingSaving ? "移動中..." : "この編成・車両へ移動"}
                      </button>
                    </div>
                  </div>
                )}

                {/* 編集フォーム本体 */}
                <div className="space-y-3 p-3 text-xs">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">撮影日</label>
                      <div className="flex gap-1">
                        <input
                          type="date"
                          value={draft.shot_date}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [photo.id]: { ...draft, shot_date: e.target.value },
                            }))
                          }
                          className="min-w-0 flex-1 rounded border px-2 py-1.5 text-xs"
                        />
                        {draft.shot_date && (
                          <button
                            type="button"
                            onClick={() =>
                              setDrafts((prev) => ({
                                ...prev,
                                [photo.id]: { ...draft, shot_date: "" },
                              }))
                            }
                            className="shrink-0 rounded border bg-slate-50 px-2 text-[11px] text-slate-600"
                          >
                            クリア
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">撮影地</label>
                      <input
                        placeholder="例: 東海道本線 山崎〜島本"
                        value={draft.location}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, location: e.target.value },
                          }))
                        }
                        className="w-full rounded border px-2 py-1.5 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">列車番号</label>
                      <input
                        placeholder="例: 3421M"
                        value={draft.train_number}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, train_number: e.target.value },
                          }))
                        }
                        className="w-full rounded border px-2 py-1.5 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">種別・行先</label>
                      <input
                        placeholder="例: 新快速 姫路"
                        value={draft.train_type_dest}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, train_type_dest: e.target.value },
                          }))
                        }
                        className="w-full rounded border px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  {isFormation && unitCars.length > 0 && (
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">個別車両の紐づけ</label>
                      <select
                        value={draft.car_id}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, car_id: e.target.value },
                          }))
                        }
                        className="w-full rounded border bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">指定なし（編成全体）</option>
                        {unitCars.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.position}号車: {c.car_number}
                            {c.has_page ? "（個別ページあり）" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">備考・メモ</label>
                    <textarea
                      rows={2}
                      value={draft.note}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [photo.id]: { ...draft, note: e.target.value },
                        }))
                      }
                      className="w-full rounded border px-2 py-1.5 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.is_representative}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, is_representative: e.target.checked },
                          }))
                        }
                      />
                      <span>代表サムネイルにする</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      {dirty && (
                        <button
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => ({
                              ...prev,
                              [photo.id]: toDraft(photo),
                            }))
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-600"
                        >
                          戻す
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingId === photo.id || !dirty}
                        onClick={() => handleSavePhoto(photo)}
                        className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                      >
                        {savingId === photo.id ? "保存中..." : "変更を保存"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === photo.id}
                        onClick={() => handleDeletePhoto(photo)}
                        className="rounded border border-red-300 bg-white px-2.5 py-1.5 text-xs text-red-600 disabled:opacity-40"
                      >
                        {deletingId === photo.id ? "削除中..." : "削除"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ページ切り替え（下） */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2 text-xs">
          <button
            disabled={page === 0 || loadingPhotos}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded border bg-white px-3 py-1.5 disabled:opacity-40"
          >
            ◀ 前の{PAGE_SIZE}枚
          </button>
          <span className="text-slate-600">
            {page + 1} / {totalPages}
          </span>
          <button
            disabled={page + 1 >= totalPages || loadingPhotos}
            onClick={() => setPage((p) => p + 1)}
            className="rounded border bg-white px-3 py-1.5 disabled:opacity-40"
          >
            次の{PAGE_SIZE}枚 ▶
          </button>
        </div>
      )}
    </div>
  );
}
