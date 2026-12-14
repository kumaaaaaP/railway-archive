"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { expandSerialInput } from "@/lib/serial-parser";
import { processPhotoForUpload } from "@/lib/image-processor";
import { Category, Company, Series, Depot, Unit, Car, ExternalLink } from "@/types/database";

export default function AdminPage() {
  const supabase = createClient();
  const [tab, setTab] = useState<"hierarchy" | "units" | "formation" | "photos" | "meta">("hierarchy");

  // マスターデータ状態
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [cars, setCars] = useState<Car[]>([]);

  async function loadAll() {
    const [c1, c2, s1, d1, u1, car1] = await Promise.all([
      supabase.from("categories").select("*").order("sort_order"),
      supabase.from("companies").select("*").order("sort_order"),
      supabase.from("series").select("*").order("sort_order"),
      supabase.from("depots").select("*").order("sort_order"),
      supabase.from("units").select("*").order("sort_order"),
      supabase.from("cars").select("*").order("position"),
    ]);
    if (c1.data) setCategories(c1.data);
    if (c2.data) setCompanies(c2.data);
    if (s1.data) setSeriesList(s1.data);
    if (d1.data) setDepots(d1.data);
    if (u1.data) setUnits(u1.data);
    if (car1.data) setCars(car1.data);
  }

  useEffect(() => {
    loadAll();
  }, []);

  // --- Tab 1: 見出し・会社・形式・所属の登録 ---
  const [catName, setCatName] = useState("");
  const [catOrder, setCatOrder] = useState(0);

  const [compCatId, setCompCatId] = useState("");
  const [compName, setCompName] = useState("");
  const [compSlug, setCompSlug] = useState("");
  const [compOrder, setCompOrder] = useState(0);

  const [serCompId, setSerCompId] = useState("");
  const [serName, setSerName] = useState("");
  const [serSlug, setSerSlug] = useState("");
  const [serType, setSerType] = useState<"formation" | "vehicle">("formation");
  const [serOrder, setSerOrder] = useState(0);

  const [depotSerId, setDepotSerId] = useState("");
  const [depotName, setDepotName] = useState("");
  const [depotOrder, setDepotOrder] = useState(0);

  // --- Tab 2: 編成・車両の連番一括登録 & 現存切替 ---
  const [unitSerId, setUnitSerId] = useState("");
  const [unitDepotId, setUnitDepotId] = useState("");
  const [serialInput, setSerialInput] = useState("");
  const [startSortOrder, setStartSortOrder] = useState(1);
  const expandedPreview = expandSerialInput(serialInput);

  // --- Tab 3: 編成表エディタ ---
  const [targetUnitId, setTargetUnitId] = useState("");
  const [carRows, setCarRows] = useState<{ car_number: string; car_type: string }[]>([
    { car_number: "", car_type: "" },
  ]);

  // --- Tab 4: 写真アップロード ---
  const [photoUnitId, setPhotoUnitId] = useState("");
  const [photoCarId, setPhotoCarId] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [shotDate, setShotDate] = useState("");
  const [location, setLocation] = useState("");
  const [trainNumber, setTrainNumber] = useState("");
  const [trainTypeDest, setTrainTypeDest] = useState("");
  const [note, setNote] = useState("");
  const [isRep, setIsRep] = useState(false);
  const [uploading, setUploading] = useState(false);

  // --- Tab 5: 自由説明・Wikipediaリンク編集 ---
  const [metaTable, setMetaTable] = useState<"companies" | "series" | "units" | "cars">("series");
  const [metaTargetId, setMetaTargetId] = useState("");
  const [metaDesc, setMetaDesc] = useState("");
  const [metaLinks, setMetaLinks] = useState<ExternalLink[]>([]);

  // ファイル選択時にEXIFから撮影日を自動セット
  async function handleFileSelect(file: File | null) {
    setPhotoFile(file);
    if (!file) return;
    try {
      const processed = await processPhotoForUpload(file);
      if (processed.shotDate) setShotDate(processed.shotDate);
    } catch {
      // EXIF読み取り失敗時は無視
    }
  }

  // Supabase StorageへWebP最適化画像をアップロード
  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!photoFile || !photoUnitId) return;
    setUploading(true);
    try {
      const { blob } = await processPhotoForUpload(photoFile);
      const filePath = `${Date.now()}-${crypto.randomUUID()}.webp`;

      const { error: uploadError } = await supabase.storage
        .from("photos")
        .upload(filePath, blob, { contentType: "image/webp" });

      if (uploadError) throw new Error(uploadError.message);

      const { data: urlData } = supabase.storage
        .from("photos")
        .getPublicUrl(filePath);

      const { error: dbError } = await supabase.from("photos").insert({
        unit_id: photoUnitId,
        car_id: photoCarId || null,
        image_url: urlData.publicUrl,
        shot_date: shotDate || null,
        location,
        train_number: trainNumber,
        train_type_dest: trainTypeDest,
        note,
        is_representative: isRep,
      });

      if (dbError) throw new Error(dbError.message);

      alert("WebP最適化のうえアップロード完了しました！");
      setPhotoFile(null);
      setNote("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">一元管理ダッシュボード</h1>
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            window.location.href = "/";
          }}
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs hover:bg-slate-100"
        >
          ログアウト
        </button>
      </div>

      {/* 管理メニュータブ */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: "hierarchy", label: "1. 区分・会社・形式・所属" },
          { id: "units", label: "2. 編成・車両一括登録 & 現存管理" },
          { id: "formation", label: "3. 編成表作成" },
          { id: "photos", label: "4. 写真アップロード" },
          { id: "meta", label: "5. 説明文・Wikipediaリンク編集" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-md px-3 py-2 text-sm font-medium ${
              tab === t.id ? "bg-blue-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 階層登録 */}
      {tab === "hierarchy" && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* 見出し区分 */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">見出し区分（JR・地方私鉄・海外国名）</h2>
            <input
              placeholder="例: JR / 関西大手私鉄 / フィンランド"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <input
              type="number"
              placeholder="表示順 (0, 1, 2...)"
              value={catOrder}
              onChange={(e) => setCatOrder(Number(e.target.value))}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <button
              onClick={async () => {
                if (!catName) return;
                await supabase.from("categories").insert({ name: catName, sort_order: catOrder });
                setCatName("");
                loadAll();
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              見出しを追加
            </button>
          </div>

          {/* 鉄道会社 */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">鉄道会社の追加</h2>
            <select
              value={compCatId}
              onChange={(e) => setCompCatId(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            >
              <option value="">見出し区分を選択</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input
              placeholder="会社名（例: JR西日本）"
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <input
              placeholder="URLスラッグ（半角英数字 例: jr-west）"
              value={compSlug}
              onChange={(e) => setCompSlug(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <input
              type="number"
              placeholder="表示順"
              value={compOrder}
              onChange={(e) => setCompOrder(Number(e.target.value))}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <button
              onClick={async () => {
                if (!compCatId || !compName || !compSlug) return;
                await supabase.from("companies").insert({
                  category_id: compCatId,
                  name: compName,
                  slug: compSlug,
                  sort_order: compOrder,
                });
                setCompName("");
                setCompSlug("");
                loadAll();
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              会社を追加
            </button>
          </div>

          {/* 形式 */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">形式の追加</h2>
            <select
              value={serCompId}
              onChange={(e) => setSerCompId(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            >
              <option value="">鉄道会社を選択</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input
              placeholder="形式名（例: 223系 / EF65形）"
              value={serName}
              onChange={(e) => setSerName(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <input
              placeholder="URLスラッグ（半角英数字 例: jr-west-223）"
              value={serSlug}
              onChange={(e) => setSerSlug(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <select
              value={serType}
              onChange={(e) => setSerType(e.target.value as "formation" | "vehicle")}
              className="w-full rounded border px-3 py-2 text-sm"
            >
              <option value="formation">編成ページ（電車・気動車など編成表あり）</option>
              <option value="vehicle">車両ページ（機関車・貨車など単行車両）</option>
            </select>
            <input
              type="number"
              placeholder="表示順"
              value={serOrder}
              onChange={(e) => setSerOrder(Number(e.target.value))}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <button
              onClick={async () => {
                if (!serCompId || !serName || !serSlug) return;
                await supabase.from("series").insert({
                  company_id: serCompId,
                  name: serName,
                  slug: serSlug,
                  unit_type: serType,
                  sort_order: serOrder,
                });
                setSerName("");
                setSerSlug("");
                loadAll();
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              形式を追加
            </button>
          </div>

          {/* 所属区所 */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">所属区所（タブ）の追加</h2>
            <select
              value={depotSerId}
              onChange={(e) => setDepotSerId(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            >
              <option value="">形式を選択</option>
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              placeholder="所属名（例: 網干総合車両所 / 吹田機関区）"
              value={depotName}
              onChange={(e) => setDepotName(e.target.value)}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <input
              type="number"
              placeholder="タブ表示順"
              value={depotOrder}
              onChange={(e) => setDepotOrder(Number(e.target.value))}
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <button
              onClick={async () => {
                if (!depotSerId || !depotName) return;
                await supabase.from("depots").insert({
                  series_id: depotSerId,
                  name: depotName,
                  sort_order: depotOrder,
                });
                setDepotName("");
                loadAll();
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              所属を追加
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: 連番一括登録 & 現存/非現存の切り替え */}
      {tab === "units" && (
        <div className="space-y-6">
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <h2 className="font-bold">編成・車両番号の連番一括登録</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <select
                value={unitSerId}
                onChange={(e) => setUnitSerId(e.target.value)}
                className="rounded border px-3 py-2 text-sm"
              >
                <option value="">形式を選択</option>
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={unitDepotId}
                onChange={(e) => setUnitDepotId(e.target.value)}
                className="rounded border px-3 py-2 text-sm"
              >
                <option value="">所属を選択（任意）</option>
                {depots
                  .filter((d) => d.series_id === unitSerId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
              </select>
              <input
                type="number"
                placeholder="開始表示順 (1など)"
                value={startSortOrder}
                onChange={(e) => setStartSortOrder(Number(e.target.value))}
                className="rounded border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <input
                placeholder="例: V1,V3,V6～V11 または F01～F04 または 1000F～1003F または B4-101～B4-103"
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              />
              {expandedPreview.length > 0 && (
                <div className="mt-2 rounded bg-slate-50 p-3 text-xs">
                  <span className="font-bold text-slate-700">
                    展開プレビュー（{expandedPreview.length}件）:{" "}
                  </span>
                  <span className="text-blue-700">{expandedPreview.join(", ")}</span>
                </div>
              )}
            </div>

            <button
              onClick={async () => {
                if (!unitSerId || expandedPreview.length === 0) return;
                const rows = expandedPreview.map((name, idx) => ({
                  series_id: unitSerId,
                  depot_id: unitDepotId || null,
                  name,
                  is_active: true,
                  sort_order: startSortOrder + idx,
                }));
                await supabase.from("units").insert(rows);
                setSerialInput("");
                loadAll();
                alert(`${rows.length}件を一括登録しました`);
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              一括登録を実行
            </button>
          </div>

          {/* 登録済み編成の現存・非現存切り替え */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">現存 / 非現存の切り替え</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {units
                .filter((u) => !unitSerId || u.series_id === unitSerId)
                .map((u) => (
                  <button
                    key={u.id}
                    onClick={async () => {
                      await supabase
                        .from("units")
                        .update({ is_active: !u.is_active })
                        .eq("id", u.id);
                      loadAll();
                    }}
                    className={`rounded border px-3 py-2 text-left text-xs ${
                      u.is_active
                        ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                        : "border-slate-300 bg-slate-200 text-slate-600"
                    }`}
                  >
                    <div className="font-bold">{u.name}</div>
                    <div>{u.is_active ? "現存（クリックで切替）" : "非現存（クリックで切替）"}</div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 編成表エディタ */}
      {tab === "formation" && (
        <div className="rounded-lg border bg-white p-4 space-y-4">
          <h2 className="font-bold">編成表の作成（号車ごとの個別車両登録）</h2>
          <select
            value={targetUnitId}
            onChange={(e) => {
              const uid = e.target.value;
              setTargetUnitId(uid);
              const existing = cars.filter((c) => c.unit_id === uid);
              setCarRows(
                existing.length > 0
                  ? existing.map((c) => ({ car_number: c.car_number, car_type: c.car_type }))
                  : [{ car_number: "", car_type: "" }]
              );
            }}
            className="w-full rounded border px-3 py-2 text-sm"
          >
            <option value="">編成を選択してください</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>

          {targetUnitId && (
            <div className="space-y-2">
              {carRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-16 text-xs font-bold">{idx + 1}号車</span>
                  <input
                    placeholder="車種記号 (例: Mc, T, M)"
                    value={row.car_type}
                    onChange={(e) => {
                      const next = [...carRows];
                      next[idx].car_type = e.target.value;
                      setCarRows(next);
                    }}
                    className="w-36 rounded border px-2 py-1.5 text-sm"
                  />
                  <input
                    placeholder="車両番号 (例: クモハ223-1001)"
                    value={row.car_number}
                    onChange={(e) => {
                      const next = [...carRows];
                      next[idx].car_number = e.target.value;
                      setCarRows(next);
                    }}
                    className="flex-1 rounded border px-2 py-1.5 text-sm"
                  />
                  <button
                    onClick={() => setCarRows(carRows.filter((_, i) => i !== idx))}
                    className="text-xs text-red-600"
                  >
                    削除
                  </button>
                </div>
              ))}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setCarRows([...carRows, { car_number: "", car_type: "" }])}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs"
                >
                  ＋ 号車を追加
                </button>
                <button
                  onClick={async () => {
                    await supabase.from("cars").delete().eq("unit_id", targetUnitId);
                    const validRows = carRows
                      .filter((r) => r.car_number.trim())
                      .map((r, i) => ({
                        unit_id: targetUnitId,
                        car_number: r.car_number.trim(),
                        car_type: r.car_type.trim(),
                        position: i + 1,
                      }));
                    if (validRows.length > 0) {
                      await supabase.from("cars").insert(validRows);
                    }
                    loadAll();
                    alert("編成表を保存しました");
                  }}
                  className="rounded bg-blue-600 px-4 py-1.5 text-xs text-white"
                >
                  編成表を保存
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 写真アップロード */}
      {tab === "photos" && (
        <form onSubmit={handlePhotoUpload} className="rounded-lg border bg-white p-4 space-y-4">
          <h2 className="font-bold">写真アップロード（自動WebP圧縮・EXIF読み取り）</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <select
              required
              value={photoUnitId}
              onChange={(e) => {
                setPhotoUnitId(e.target.value);
                setPhotoCarId("");
              }}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="">編成 / 車両を選択（必須）</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>

            <select
              value={photoCarId}
              onChange={(e) => setPhotoCarId(e.target.value)}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="">個別車両にも紐づける場合のみ選択</option>
              {cars
                .filter((c) => c.unit_id === photoUnitId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.position}号車: {c.car_number}
                  </option>
                ))}
            </select>
          </div>

          <input
            type="file"
            accept="image/*"
            required
            onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            className="block w-full text-sm"
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              type="date"
              value={shotDate}
              onChange={(e) => setShotDate(e.target.value)}
              className="rounded border px-3 py-2 text-sm"
            />
            <input
              placeholder="撮影地（路線・駅間 例: 東海道本線 山崎〜島本）"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="rounded border px-3 py-2 text-sm"
            />
            <input
              placeholder="列車番号（例: 3421M）"
              value={trainNumber}
              onChange={(e) => setTrainNumber(e.target.value)}
              className="rounded border px-3 py-2 text-sm"
            />
            <input
              placeholder="種別・行先（例: 新快速 姫路）"
              value={trainTypeDest}
              onChange={(e) => setTrainTypeDest(e.target.value)}
              className="rounded border px-3 py-2 text-sm"
            />
          </div>

          <textarea
            placeholder="備考・メモ"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border px-3 py-2 text-sm"
            rows={2}
          />

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isRep}
              onChange={(e) => setIsRep(e.target.checked)}
            />
            <span>この編成・車両の代表サムネイルにする</span>
          </label>

          <button
            type="submit"
            disabled={uploading}
            className="rounded bg-blue-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {uploading ? "最適化してアップロード中..." : "アップロード実行"}
          </button>
        </form>
      )}

      {/* TAB 5: 説明・Wikipediaリンク編集 */}
      {tab === "meta" && (
        <div className="rounded-lg border bg-white p-4 space-y-4">
          <h2 className="font-bold">各ページの説明文・Wikipediaリンク編集</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <select
              value={metaTable}
              onChange={(e) => {
                setMetaTable(e.target.value as typeof metaTable);
                setMetaTargetId("");
              }}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="companies">鉄道会社ページ</option>
              <option value="series">形式ページ</option>
              <option value="units">編成 / 車両ページ</option>
              <option value="cars">個別車両ページ</option>
            </select>

            <select
              value={metaTargetId}
              onChange={(e) => {
                const id = e.target.value;
                setMetaTargetId(id);
                const list =
                  metaTable === "companies"
                    ? companies
                    : metaTable === "series"
                    ? seriesList
                    : metaTable === "units"
                    ? units
                    : cars;
                const found = list.find((item) => item.id === id);
                setMetaDesc(found?.description ?? "");
                setMetaLinks(found?.links ?? []);
              }}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="">編集対象を選択</option>
              {metaTable === "companies" &&
                companies.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              {metaTable === "series" &&
                seriesList.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              {metaTable === "units" &&
                units.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              {metaTable === "cars" &&
                cars.map((i) => <option key={i.id} value={i.id}>{i.car_number}</option>)}
            </select>
          </div>

          {metaTargetId && (
            <div className="space-y-3">
              <textarea
                placeholder="自由記述欄（解説や特徴など）"
                rows={4}
                value={metaDesc}
                onChange={(e) => setMetaDesc(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              />

              <div className="space-y-2">
                <div className="text-xs font-bold">外部リンク集（Wikipediaなど）</div>
                {metaLinks.map((lnk, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      placeholder="表示名（例: Wikipedia）"
                      value={lnk.label}
                      onChange={(e) => {
                        const next = [...metaLinks];
                        next[idx].label = e.target.value;
                        setMetaLinks(next);
                      }}
                      className="w-1/3 rounded border px-2 py-1 text-sm"
                    />
                    <input
                      placeholder="URL（https://...）"
                      value={lnk.url}
                      onChange={(e) => {
                        const next = [...metaLinks];
                        next[idx].url = e.target.value;
                        setMetaLinks(next);
                      }}
                      className="flex-1 rounded border px-2 py-1 text-sm"
                    />
                    <button
                      onClick={() => setMetaLinks(metaLinks.filter((_, i) => i !== idx))}
                      className="text-xs text-red-600"
                    >
                      削除
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => setMetaLinks([...metaLinks, { label: "", url: "" }])}
                  className="rounded border px-3 py-1 text-xs"
                >
                  ＋ リンクを追加
                </button>
              </div>

              <button
                onClick={async () => {
                  const cleanLinks = metaLinks.filter((l) => l.label && l.url);
                  await supabase
                    .from(metaTable)
                    .update({ description: metaDesc, links: cleanLinks })
                    .eq("id", metaTargetId);
                  loadAll();
                  alert("保存しました");
                }}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
              >
                変更を保存
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
