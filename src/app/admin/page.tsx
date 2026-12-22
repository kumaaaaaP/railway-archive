"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { expandSerialInput } from "@/lib/serial-parser";
import { processPhotoForUpload } from "@/lib/image-processor";
import { Category, Company, Series, Depot, Unit, Car, ExternalLink } from "@/types/database";
import FormationCopyPicker, { CopiedCarRow } from "@/components/FormationCopyPicker";
import UnitSearchPicker from "@/components/UnitSearchPicker";

type DbError = {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
} | null;

type EditableCarRow = {
  id?: string;
  car_number: string;
  car_type: string;
  has_page: boolean;
  merged_into_car_id?: string | null;
};

const UNITS_PAGE_SIZE = 200;

export default function AdminPage() {
  const supabase = createClient();
  const [tab, setTab] = useState<
    "hierarchy" | "units" | "formation" | "merge" | "photos" | "meta"
  >("hierarchy");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("確認中...");

  // 共通マスターデータ（区分・会社・形式・所属）
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);

  // 既存マスターデータ編集用ドラフト状態
  const [editCategories, setEditCategories] = useState<
    Record<string, { name: string; sort_order: number }>
  >({});
  const [editCompanies, setEditCompanies] = useState<
    Record<string, { category_id: string; name: string; slug: string; sort_order: number }>
  >({});
  const [editSeries, setEditSeries] = useState<
    Record<
      string,
      {
        company_id: string;
        category_name: string;
        name: string;
        slug: string;
        unit_type: "formation" | "vehicle";
        sort_order: number;
      }
    >
  >({});
  const [editDepots, setEditDepots] = useState<
    Record<string, { series_id: string; name: string; sort_order: number }>
  >({});

  // エラー表示ヘルパー
  function showDbError(action: string, error: DbError): boolean {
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
    alert(text);
    return true;
  }

  function safeInt(val: number): number {
    return Number.isNaN(val) ? 0 : Math.trunc(val);
  }

  // ID逆引きマップ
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

  function getSeriesFullLabel(s: Series): string {
    const comp = companyMap.get(s.company_id);
    return comp ? `[${comp.name}] ${s.name}` : s.name;
  }

  function getUnitFullLabel(u: Unit): string {
    const ser = seriesMap.get(u.series_id);
    if (!ser) return u.name;
    const comp = companyMap.get(ser.company_id);
    return comp ? `[${comp.name} / ${ser.name}] ${u.name}` : `[${ser.name}] ${u.name}`;
  }

  // マスターデータ初期読み込み
  async function loadMasterData() {
    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr) {
        setUserEmail(`認証エラー: ${userErr.message}`);
      } else {
        setUserEmail(userData.user?.email ?? "未ログイン（認証なし）");
      }

      const [c1, c2, s1, d1] = await Promise.all([
        supabase.from("categories").select("*").order("sort_order"),
        supabase.from("companies").select("*").order("sort_order"),
        supabase.from("series").select("*").order("sort_order"),
        supabase.from("depots").select("*").order("sort_order"),
      ]);

      const firstErr = c1.error || c2.error || s1.error || d1.error;
      if (firstErr) {
        showDbError("マスターデータ読み込み", firstErr);
      }

      if (c1.data) {
        setCategories(c1.data);
        const draft: Record<string, { name: string; sort_order: number }> = {};
        c1.data.forEach((c) => {
          draft[c.id] = { name: c.name, sort_order: c.sort_order };
        });
        setEditCategories(draft);
      }
      if (c2.data) {
        setCompanies(c2.data);
        const draft: Record<
          string,
          { category_id: string; name: string; slug: string; sort_order: number }
        > = {};
        c2.data.forEach((c) => {
          draft[c.id] = {
            category_id: c.category_id,
            name: c.name,
            slug: c.slug,
            sort_order: c.sort_order,
          };
        });
        setEditCompanies(draft);
      }
      if (s1.data) {
        setSeriesList(s1.data);
        const draft: Record<
          string,
          {
            company_id: string;
            category_name: string;
            name: string;
            slug: string;
            unit_type: "formation" | "vehicle";
            sort_order: number;
          }
        > = {};
        s1.data.forEach((s) => {
          draft[s.id] = {
            company_id: s.company_id,
            category_name: s.category_name ?? "",
            name: s.name,
            slug: s.slug,
            unit_type: s.unit_type as "formation" | "vehicle",
            sort_order: s.sort_order,
          };
        });
        setEditSeries(draft);
      }
      if (d1.data) {
        setDepots(d1.data);
        const draft: Record<string, { series_id: string; name: string; sort_order: number }> = {};
        d1.data.forEach((d) => {
          draft[d.id] = { series_id: d.series_id, name: d.name, sort_order: d.sort_order };
        });
        setEditDepots(draft);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`【通信・設定エラー】${msg}`);
      alert(`【通信・設定エラー】${msg}`);
    }
  }

  useEffect(() => {
    loadMasterData();
  }, []);

  // =========================================================================
  // TAB 1: 見出し・会社・形式・所属の登録
  // =========================================================================
  const [catName, setCatName] = useState("");
  const [catOrder, setCatOrder] = useState(0);

  const [compCatId, setCompCatId] = useState("");
  const [compName, setCompName] = useState("");
  const [compSlug, setCompSlug] = useState("");
  const [compOrder, setCompOrder] = useState(0);

  const [serCompId, setSerCompId] = useState("");
  const [serCatName, setSerCatName] = useState("");
  const [serName, setSerName] = useState("");
  const [serSlug, setSerSlug] = useState("");
  const [serType, setSerType] = useState<"formation" | "vehicle">("formation");
  const [serOrder, setSerOrder] = useState(0);

  const [depotCompId, setDepotCompId] = useState("");
  const [depotSerId, setDepotSerId] = useState("");
  const [depotName, setDepotName] = useState("");
  const [depotOrder, setDepotOrder] = useState(0);

  // =========================================================================
  // TAB 2: 編成・車両の連番一括登録 & 現存管理（200件ページネーション）
  // =========================================================================
  const [unitCompId, setUnitCompId] = useState("");
  const [unitSerId, setUnitSerId] = useState("");
  const [unitDepotId, setUnitDepotId] = useState("");
  const [serialInput, setSerialInput] = useState("");
  const [startSortOrder, setStartSortOrder] = useState(1);
  const expandedPreview = expandSerialInput(serialInput);

  const [pagedUnits, setPagedUnits] = useState<Unit[]>([]);
  const [unitPage, setUnitPage] = useState(0);
  const [totalUnitsCount, setTotalUnitsCount] = useState(0);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [editUnits, setEditUnits] = useState<
    Record<string, { depot_id: string; name: string; sort_order: number }>
  >({});

  async function fetchPagedUnits(
    pageIndex: number,
    compId: string,
    serId: string,
    depId: string
  ) {
    setLoadingUnits(true);
    try {
      let query = supabase
        .from("units")
        .select("*", { count: "exact" })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (serId) {
        query = query.eq("series_id", serId);
      } else if (compId) {
        const companySeriesIds = seriesList
          .filter((s) => s.company_id === compId)
          .map((s) => s.id);
        if (companySeriesIds.length === 0) {
          setPagedUnits([]);
          setTotalUnitsCount(0);
          setEditUnits({});
          setLoadingUnits(false);
          return;
        }
        query = query.in("series_id", companySeriesIds);
      }

      if (depId) {
        query = query.eq("depot_id", depId);
      }

      const from = pageIndex * UNITS_PAGE_SIZE;
      const to = from + UNITS_PAGE_SIZE - 1;
      const { data, count, error } = await query.range(from, to);

      if (error) {
        showDbError("編成・車両一覧取得", error);
        return;
      }

      const rows = data ?? [];
      setPagedUnits(rows);
      setTotalUnitsCount(count ?? 0);

      const draft: Record<string, { depot_id: string; name: string; sort_order: number }> = {};
      rows.forEach((u) => {
        draft[u.id] = {
          depot_id: u.depot_id ?? "",
          name: u.name,
          sort_order: u.sort_order,
        };
      });
      setEditUnits(draft);
    } finally {
      setLoadingUnits(false);
    }
  }

  useEffect(() => {
    if (tab === "units") {
      fetchPagedUnits(unitPage, unitCompId, unitSerId, unitDepotId);
    }
  }, [tab, unitPage, unitCompId, unitSerId, unitDepotId, seriesList]);

  // =========================================================================
  // TAB 3: 編成表・個別ページ作成（編成ページのみ対象）
  // =========================================================================
  const [formCompId, setFormCompId] = useState("");
  const [formSerId, setFormSerId] = useState("");
  const [formSelectableUnits, setFormSelectableUnits] = useState<Unit[]>([]);
  const [loadingFormUnits, setLoadingFormUnits] = useState(false);
  const [targetUnitId, setTargetUnitId] = useState("");
  const [initialCarIds, setInitialCarIds] = useState<string[]>([]);
  const [carRows, setCarRows] = useState<EditableCarRow[]>([
    { car_number: "", car_type: "", has_page: false },
  ]);
  const [loadingTargetCars, setLoadingTargetCars] = useState(false);
  const [savingFormation, setSavingFormation] = useState(false);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const formationSeriesAll = useMemo(
    () => seriesList.filter((s) => s.unit_type === "formation"),
    [seriesList]
  );

  const formSelectableSeries = useMemo(
    () =>
      formCompId
        ? formationSeriesAll.filter((s) => s.company_id === formCompId)
        : formationSeriesAll,
    [formationSeriesAll, formCompId]
  );

  const selectedTargetUnit = useMemo(
    () => formSelectableUnits.find((u) => u.id === targetUnitId),
    [formSelectableUnits, targetUnitId]
  );

  const targetSeriesId = formSerId || selectedTargetUnit?.series_id || "";

  // タブ3: 会社または形式選択時に該当編成一覧を取得
  useEffect(() => {
    if (tab !== "formation") return;
    let active = true;

    async function fetchFormationUnits() {
      const targetSeriesIds = formSerId
        ? [formSerId]
        : formCompId
        ? formationSeriesAll.filter((s) => s.company_id === formCompId).map((s) => s.id)
        : formationSeriesAll.map((s) => s.id);

      if (targetSeriesIds.length === 0) {
        if (active) setFormSelectableUnits([]);
        return;
      }
      setLoadingFormUnits(true);
      try {
        const { data, error } = await supabase
          .from("units")
          .select("*")
          .in("series_id", targetSeriesIds)
          .order("sort_order", { ascending: true })
          .limit(1000);
        if (!active) return;
        if (error) {
          showDbError("編成候補取得", error);
          return;
        }
        setFormSelectableUnits(data ?? []);
      } finally {
        if (active) setLoadingFormUnits(false);
      }
    }
    fetchFormationUnits();

    return () => {
      active = false;
    };
  }, [tab, formCompId, formSerId, formationSeriesAll]);

  // タブ3: 対象編成選択時に既存号車リストを取得
  async function loadTargetUnitCars(uid: string) {
    setFormNotice(null);
    if (!uid) {
      setInitialCarIds([]);
      setCarRows([{ car_number: "", car_type: "", has_page: false }]);
      return;
    }
    setLoadingTargetCars(true);
    try {
      const { data, error } = await supabase
        .from("cars")
        .select("*")
        .eq("unit_id", uid)
        .order("position", { ascending: true });
      if (error) {
        showDbError("編成表取得", error);
        return;
      }
      const existing = data ?? [];
      setInitialCarIds(existing.map((c) => c.id));
      if (existing.length > 0) {
        setCarRows(
          existing.map((c) => ({
            id: c.id,
            car_number: c.car_number,
            car_type: c.car_type,
            has_page: Boolean(c.has_page),
            merged_into_car_id: c.merged_into_car_id,
          }))
        );
      } else {
        setCarRows([{ car_number: "", car_type: "", has_page: false }]);
      }
    } finally {
      setLoadingTargetCars(false);
    }
  }

  // タブ3: 編成表の行操作
  function updateCarRow(index: number, patch: Partial<EditableCarRow>) {
    setCarRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function addCarRow() {
    setCarRows((prev) => [
      ...prev,
      { car_number: "", car_type: "", has_page: false },
    ]);
  }

  function removeCarRow(index: number) {
    setCarRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0
        ? next
        : [{ car_number: "", car_type: "", has_page: false }];
    });
  }

  function moveCarRow(index: number, direction: -1 | 1) {
    const dest = index + direction;
    setCarRows((prev) => {
      if (dest < 0 || dest >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[dest];
      next[dest] = temp;
      return next;
    });
  }

  // タブ3: 既存編成から編成表をコピーして入力欄へ反映
  function handleCopyFormation(rows: CopiedCarRow[], sourceLabel: string) {
    const hasExistingInput = carRows.some(
      (r) => r.car_number.trim() !== "" || r.car_type.trim() !== ""
    );

    if (hasExistingInput || initialCarIds.length > 0) {
      const warning =
        initialCarIds.length > 0
          ? `現在の編成表入力欄を「${sourceLabel}」（${rows.length}両）の内容で上書きしますか？\n※このまま保存すると、既存の個別車両ページの紐づけや合体設定が解除される場合があります。`
          : `現在の編成表入力欄を「${sourceLabel}」（${rows.length}両）の内容で上書きしますか？`;

      if (!window.confirm(warning)) {
        return;
      }
    }

    // 保存前のため initialCarIds は保持し、保存時に差し替え反映する
    setCarRows(
      rows.map((r) => ({
        car_number: r.car_number,
        car_type: r.car_type,
        has_page: false,
      }))
    );
    setFormNotice(
      `「${sourceLabel}」から ${rows.length}両分を入力しました。車両番号などを確認・修正のうえ「編成表を保存」を押してください。`
    );
  }

  // タブ3: 編成表の保存（既存車両のID・個別ページ設定を維持）
  async function handleSaveFormation() {
    if (!targetUnitId) {
      alert("編成表を保存する編成を選択してください。");
      return;
    }

    const validRows = carRows.filter((r) => r.car_number.trim() !== "");
    if (validRows.length === 0 && initialCarIds.length > 0) {
      if (
        !window.confirm(
          "車両番号がすべて空のため、この編成の編成表をすべて削除します。よろしいですか？"
        )
      ) {
        return;
      }
    }

    setFormNotice(null);
    setSavingFormation(true);
    try {
      const indexedRows = validRows.map((row, idx) => ({
        row,
        position: idx + 1,
      }));

      const keptIds = indexedRows
        .map((item) => item.row.id)
        .filter((id): id is string => Boolean(id));
      const removedIds = initialCarIds.filter((id) => !keptIds.includes(id));

      // 1. 削除・差し替え対象になった既存号車を削除
      if (removedIds.length > 0) {
        const { error: delError } = await supabase
          .from("cars")
          .delete()
          .in("id", removedIds)
          .eq("unit_id", targetUnitId);
        if (delError) {
          showDbError("編成表の旧データ削除", delError);
          return;
        }
      }

      // 2. 既存号車を更新（IDと合体設定を維持）
      for (const item of indexedRows) {
        if (!item.row.id) continue;
        const { error: updError } = await supabase
          .from("cars")
          .update({
            position: item.position,
            car_number: item.row.car_number.trim(),
            car_type: item.row.car_type.trim(),
            has_page: Boolean(item.row.has_page),
          })
          .eq("id", item.row.id)
          .eq("unit_id", targetUnitId);
        if (updError) {
          showDbError(`号車更新（${item.position}号車）`, updError);
          return;
        }
      }

      // 3. 新規追加・コピーされた号車を登録
      const toInsert = indexedRows
        .filter((item) => !item.row.id)
        .map((item) => ({
          unit_id: targetUnitId,
          position: item.position,
          car_number: item.row.car_number.trim(),
          car_type: item.row.car_type.trim(),
          has_page: Boolean(item.row.has_page),
        }));

      if (toInsert.length > 0) {
        const { error: insError } = await supabase.from("cars").insert(toInsert);
        if (insError) {
          showDbError("編成表の新規号車登録", insError);
          return;
        }
      }

      await loadTargetUnitCars(targetUnitId);
      setFormNotice(
        validRows.length > 0
          ? `編成表（${validRows.length}両）を保存しました。`
          : "編成表を削除しました。"
      );
    } finally {
      setSavingFormation(false);
    }
  }
  
  // =========================================================================
  // TAB 4: 個別車両ページ合体・解除管理
  // =========================================================================
  const [mergeCompId, setMergeCompId] = useState("");
  const [mergeSerId, setMergeSerId] = useState("");
  const [includeUncreatedCars, setIncludeUncreatedCars] = useState(false);
  const [mergeCandidateCars, setMergeCandidateCars] = useState<Car[]>([]);
  const [mergeUnitLookup, setMergeUnitLookup] = useState<Map<string, Unit>>(new Map());
  const [loadingMergeCandidates, setLoadingMergeCandidates] = useState(false);
  const [selectedMergeCarIds, setSelectedMergeCarIds] = useState<string[]>([]);
  const [baseMergeCarId, setBaseMergeCarId] = useState("");

  // 既存の合体グループ一覧
  const [mergedGroups, setMergedGroups] = useState<
    {
      parent: Car;
      children: Car[];
      unitLookup: Map<string, Unit>;
    }[]
  >([]);
  const [loadingMergedGroups, setLoadingMergedGroups] = useState(false);

  async function fetchMergeCandidates() {
    setLoadingMergeCandidates(true);
    try {
      // 編成ページ形式に属する編成のみ対象
      const targetSeriesIds = mergeSerId
        ? [mergeSerId]
        : mergeCompId
        ? formationSeriesAll.filter((s) => s.company_id === mergeCompId).map((s) => s.id)
        : formationSeriesAll.map((s) => s.id);

      if (targetSeriesIds.length === 0) {
        setMergeCandidateCars([]);
        setLoadingMergeCandidates(false);
        return;
      }

      const { data: unitsData, error: uErr } = await supabase
        .from("units")
        .select("*")
        .in("series_id", targetSeriesIds)
        .order("sort_order", { ascending: true })
        .limit(1000);

      if (uErr) {
        showDbError("合体候補編成取得", uErr);
        return;
      }

      const uList = unitsData ?? [];
      if (uList.length === 0) {
        setMergeCandidateCars([]);
        setLoadingMergeCandidates(false);
        return;
      }

      const uMap = new Map<string, Unit>(uList.map((u) => [u.id, u]));
      setMergeUnitLookup(uMap);

      let carQuery = supabase
        .from("cars")
        .select("*")
        .in(
          "unit_id",
          uList.map((u) => u.id)
        )
        .order("position", { ascending: true })
        .limit(1000);

      if (!includeUncreatedCars) {
        carQuery = carQuery.eq("has_page", true);
      }

      const { data: carsData, error: cErr } = await carQuery;
      if (cErr) {
        showDbError("合体候補車両取得", cErr);
        return;
      }

      const sortedCars = (carsData ?? []).sort((a, b) => {
        const ua = uMap.get(a.unit_id);
        const ub = uMap.get(b.unit_id);
        const sa = ua ? seriesMap.get(ua.series_id)?.sort_order ?? 0 : 0;
        const sb = ub ? seriesMap.get(ub.series_id)?.sort_order ?? 0 : 0;
        if (sa !== sb) return sa - sb;
        if ((ua?.sort_order ?? 0) !== (ub?.sort_order ?? 0)) {
          return (ua?.sort_order ?? 0) - (ub?.sort_order ?? 0);
        }
        return a.position - b.position;
      });

      setMergeCandidateCars(sortedCars);
    } finally {
      setLoadingMergeCandidates(false);
    }
  }

  async function fetchMergedGroups() {
    setLoadingMergedGroups(true);
    try {
      const { data: childCars, error: childErr } = await supabase
        .from("cars")
        .select("*")
        .not("merged_into_car_id", "is", null);

      if (childErr) {
        showDbError("合体グループ取得", childErr);
        return;
      }

      const children = childCars ?? [];
      if (children.length === 0) {
        setMergedGroups([]);
        return;
      }

      const parentIds = Array.from(
        new Set(
          children
            .map((c) => c.merged_into_car_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      const { data: parentCars, error: parentErr } = await supabase
        .from("cars")
        .select("*")
        .in("id", parentIds);

      if (parentErr) {
        showDbError("合体親車両取得", parentErr);
        return;
      }

      const parents = parentCars ?? [];
      const allRelatedCars = [...parents, ...children];
      const allUnitIds = Array.from(new Set(allRelatedCars.map((c) => c.unit_id)));

      const { data: unitsData } =
        allUnitIds.length > 0
          ? await supabase.from("units").select("*").in("id", allUnitIds)
          : { data: [] };

      const uMap = new Map<string, Unit>((unitsData ?? []).map((u) => [u.id, u]));

      const groups = parents.map((p) => ({
        parent: p,
        children: children.filter((c) => c.merged_into_car_id === p.id),
        unitLookup: uMap,
      }));

      setMergedGroups(groups);
    } finally {
      setLoadingMergedGroups(false);
    }
  }

  useEffect(() => {
    if (tab === "merge") {
      fetchMergeCandidates();
      fetchMergedGroups();
    }
  }, [tab, mergeCompId, mergeSerId, includeUncreatedCars, formationSeriesAll]);

  function toggleMergeCarSelection(carId: string) {
    setSelectedMergeCarIds((prev) => {
      if (prev.includes(carId)) {
        const next = prev.filter((id) => id !== carId);
        if (baseMergeCarId === carId) {
          setBaseMergeCarId(next[0] ?? "");
        }
        return next;
      } else {
        const next = [...prev, carId];
        if (!baseMergeCarId) {
          setBaseMergeCarId(carId);
        }
        return next;
      }
    });
  }

  async function executeMergeCars() {
    setErrorMsg(null);
    if (selectedMergeCarIds.length < 2) {
      alert("合体するには2両以上の車両を選択してください");
      return;
    }
    const parentId =
      baseMergeCarId && selectedMergeCarIds.includes(baseMergeCarId)
        ? baseMergeCarId
        : selectedMergeCarIds[0];
    const childIds = selectedMergeCarIds.filter((id) => id !== parentId);

    // 1. 親車両を個別ページ有効・合体先なしに設定
    const { error: parentErr } = await supabase
      .from("cars")
      .update({ has_page: true, merged_into_car_id: null })
      .eq("id", parentId);
    if (showDbError("合体親設定", parentErr)) return;

    // 2. 子車両を親車両へ合体
    const { error: childErr } = await supabase
      .from("cars")
      .update({ has_page: true, merged_into_car_id: parentId })
      .in("id", childIds);
    if (showDbError("合体子設定", childErr)) return;

    // 3. もし子車両が元々別の合体グループの親だった場合、その配下も新しい親へ付け替え
    const { error: chainErr } = await supabase
      .from("cars")
      .update({ merged_into_car_id: parentId })
      .in("merged_into_car_id", childIds);
    if (showDbError("合体連鎖更新", chainErr)) return;

    setSelectedMergeCarIds([]);
    setBaseMergeCarId("");
    await Promise.all([fetchMergeCandidates(), fetchMergedGroups()]);
    alert(`${selectedMergeCarIds.length}両を1つの共通個別車両ページに合体しました！`);
  }

  // =========================================================================
  // TAB 5: 写真アップロード（会社 → 形式 → 編成 / 車両 → 個別号車）
  // =========================================================================
  const [photoCompId, setPhotoCompId] = useState("");
  const [photoSerId, setPhotoSerId] = useState("");
  const [photoUnitId, setPhotoUnitId] = useState("");
  const [selectedPhotoUnit, setSelectedPhotoUnit] = useState(null as Unit | null);
  const [photoUnitCars, setPhotoUnitCars] = useState([] as Car[]);
  const [loadingPhotoCars, setLoadingPhotoCars] = useState(false);
  const [photoCarId, setPhotoCarId] = useState("");
  const [photoFile, setPhotoFile] = useState(null as File | null);
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [shotDate, setShotDate] = useState("");
  const [location, setLocation] = useState("");
  const [trainNumber, setTrainNumber] = useState("");
  const [trainTypeDest, setTrainTypeDest] = useState("");
  const [note, setNote] = useState("");
  const [isRep, setIsRep] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoUploadNotice, setPhotoUploadNotice] = useState(null as string | null);

  const photoSelectableSeries = useMemo(
    () =>
      photoCompId
        ? seriesList.filter((s) => s.company_id === photoCompId)
        : seriesList,
    [seriesList, photoCompId]
  );

  const selectedPhotoSeries = photoSerId
    ? seriesMap.get(photoSerId)
    : selectedPhotoUnit
    ? seriesMap.get(selectedPhotoUnit.series_id)
    : undefined;
  const isSelectedPhotoFormation = selectedPhotoSeries?.unit_type === "formation";

  useEffect(() => {
    if (!photoUnitId || !isSelectedPhotoFormation) {
      setPhotoUnitCars([]);
      setPhotoCarId("");
      return;
    }

    let active = true;

    async function fetchPhotoCars() {
      setLoadingPhotoCars(true);
      try {
        const { data, error } = await supabase
          .from("cars")
          .select("*")
          .eq("unit_id", photoUnitId)
          .order("position", { ascending: true });
        if (!active) return;
        if (error) {
          showDbError("個別号車取得", error);
          setPhotoUnitCars([]);
          return;
        }
        setPhotoUnitCars((data ?? []) as Car[]);
      } finally {
        if (active) setLoadingPhotoCars(false);
      }
    }

    fetchPhotoCars();

    return () => {
      active = false;
    };
  }, [photoUnitId, isSelectedPhotoFormation]);

  async function handleFileSelect(file: File | null) {
    setPhotoFile(file);
    setPhotoUploadNotice(null);
    if (!file) return;
    try {
      const processed = await processPhotoForUpload(file);
      if (processed.shotDate) setShotDate(processed.shotDate);
    } catch {
      // EXIF読み取り失敗時は無視
    }
  }

  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!photoFile) {
      alert("画像ファイルを選択してください。");
      return;
    }
    if (!photoUnitId) {
      alert("アップロード先の編成 / 車両を選択してください。");
      return;
    }
    setErrorMsg(null);
    setPhotoUploadNotice(null);
    setUploading(true);
    try {
      const { blob } = await processPhotoForUpload(photoFile);
      const filePath = `${Date.now()}-${crypto.randomUUID()}.webp`;

      const { error: uploadError } = await supabase.storage
        .from("photos")
        .upload(filePath, blob, { contentType: "image/webp" });

      if (uploadError) throw new Error(`Storageアップロード失敗: ${uploadError.message}`);

      const { data: urlData } = supabase.storage
        .from("photos")
        .getPublicUrl(filePath);

      const { error: dbError } = await supabase.from("photos").insert({
        unit_id: photoUnitId,
        car_id: isSelectedPhotoFormation && photoCarId ? photoCarId : null,
        image_url: urlData.publicUrl,
        shot_date: shotDate || null,
        location,
        train_number: trainNumber,
        train_type_dest: trainTypeDest,
        note,
        is_representative: isRep,
      });

      if (dbError) throw new Error(`DB保存失敗: ${dbError.message}`);

      const targetName = selectedPhotoUnit?.name ?? "選択中の編成・車両";
      setPhotoUploadNotice(`「${targetName}」へ写真をアップロードしました。`);
      alert("WebP最適化のうえアップロード完了しました！");
      setPhotoFile(null);
      setPhotoInputKey((k) => k + 1);
      setNote("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "エラーが発生しました";
      setErrorMsg(`【写真アップロードエラー】${msg}`);
      alert(`【写真アップロードエラー】${msg}`);
    } finally {
      setUploading(false);
    }
  }
  
  // =========================================================================
  // TAB 6: 自由説明・Wikipediaリンク編集
  // =========================================================================
  const [metaTable, setMetaTable] = useState<"companies" | "series" | "units" | "cars">("series");
  const [metaFilterCatId, setMetaFilterCatId] = useState("");
  const [metaFilterCompId, setMetaFilterCompId] = useState("");
  const [metaFilterSerId, setMetaFilterSerId] = useState("");
  const [metaFilterUnitId, setMetaFilterUnitId] = useState("");
  const [metaUnitsList, setMetaUnitsList] = useState<Unit[]>([]);
  const [metaCarsList, setMetaCarsList] = useState<Car[]>([]);
  const [metaTargetId, setMetaTargetId] = useState("");
  const [metaDesc, setMetaDesc] = useState("");
  const [metaLinks, setMetaLinks] = useState<ExternalLink[]>([]);

  useEffect(() => {
    if (tab !== "meta") return;
    if (metaTable !== "units" && metaTable !== "cars") return;

    async function fetchMetaUnits() {
      const targetSeriesIds = metaFilterSerId
        ? [metaFilterSerId]
        : metaFilterCompId
        ? seriesList
            .filter(
              (s) =>
                s.company_id === metaFilterCompId &&
                (metaTable === "units" || s.unit_type === "formation")
            )
            .map((s) => s.id)
        : [];

      if (targetSeriesIds.length === 0) {
        setMetaUnitsList([]);
        return;
      }

      const { data } = await supabase
        .from("units")
        .select("*")
        .in("series_id", targetSeriesIds)
        .order("sort_order", { ascending: true })
        .limit(1000);
      setMetaUnitsList(data ?? []);
    }
    fetchMetaUnits();
  }, [tab, metaTable, metaFilterCompId, metaFilterSerId, seriesList]);

  useEffect(() => {
    if (tab !== "meta" || metaTable !== "cars" || !metaFilterUnitId) {
      setMetaCarsList([]);
      return;
    }
    async function fetchMetaCars() {
      const { data } = await supabase
        .from("cars")
        .select("*")
        .eq("unit_id", metaFilterUnitId)
        .order("position", { ascending: true });
      setMetaCarsList(data ?? []);
    }
    fetchMetaCars();
  }, [tab, metaTable, metaFilterUnitId]);

  function handleMetaTargetChange(id: string) {
    setMetaTargetId(id);
    const list =
      metaTable === "companies"
        ? companies
        : metaTable === "series"
        ? seriesList
        : metaTable === "units"
        ? metaUnitsList
        : metaCarsList;
    const found = list.find((item) => item.id === id);
    setMetaDesc(found?.description ?? "");
    setMetaLinks(found?.links ?? []);
  }

  // Tab 1 絞り込み
  const filteredCompanies = compCatId
    ? companies.filter((c) => c.category_id === compCatId)
    : companies;
  const filteredSeries = serCompId
    ? seriesList.filter((s) => s.company_id === serCompId)
    : seriesList;
  const depotSelectableSeries = depotCompId
    ? seriesList.filter((s) => s.company_id === depotCompId)
    : seriesList;
  const filteredDepots = depots.filter((d) => {
    if (depotSerId) return d.series_id === depotSerId;
    if (depotCompId) {
      const ser = seriesMap.get(d.series_id);
      return ser?.company_id === depotCompId;
    }
    return true;
  });

  // Tab 2 絞り込み
  const unitSelectableSeries = unitCompId
    ? seriesList.filter((s) => s.company_id === unitCompId)
    : seriesList;

  // Tab 3 絞り込み
  const formationSelectableSeries = formCompId
    ? formationSeriesAll.filter((s) => s.company_id === formCompId)
    : formationSeriesAll;

  // Tab 4 絞り込み
  const mergeSelectableSeries = mergeCompId
    ? formationSeriesAll.filter((s) => s.company_id === mergeCompId)
    : formationSeriesAll;

  // Tab 6 絞り込み
  const metaFilteredCompanies = metaFilterCatId
    ? companies.filter((c) => c.category_id === metaFilterCatId)
    : companies;
  const metaFilteredSeries = seriesList.filter((s) => {
    if (metaTable === "cars" && s.unit_type !== "formation") return false;
    if (metaFilterCompId && s.company_id !== metaFilterCompId) return false;
    return true;
  });

  const seriesHeadingSuggestions = Array.from(
    new Set(
      filteredSeries
        .map((s) => (s.category_name ?? "").trim())
        .filter((name) => name.length > 0)
    )
  );

  const totalUnitPages = Math.max(1, Math.ceil(totalUnitsCount / UNITS_PAGE_SIZE));
  const unitRangeFrom = totalUnitsCount === 0 ? 0 : unitPage * UNITS_PAGE_SIZE + 1;
  const unitRangeTo = Math.min((unitPage + 1) * UNITS_PAGE_SIZE, totalUnitsCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">一元管理ダッシュボード</h1>
          <p className="text-xs text-slate-500">ログイン状態: {userEmail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/photos"
            className="rounded border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            写真情報の編集・削除
          </Link>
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
      </div>

      {/* エラー表示ボックス */}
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

      {/* 管理メニュータブ */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: "hierarchy", label: "1. 区分・会社・形式・所属" },
          { id: "units", label: "2. 編成・車両一括登録 & 現存管理" },
          { id: "formation", label: "3. 編成表・個別ページ作成" },
          { id: "merge", label: "4. 個別車両ページ合体" },
          { id: "photos", label: "5. 写真アップロード" },
          { id: "meta", label: "6. 説明文・Wikipediaリンク編集" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-md px-3 py-2 text-sm font-medium ${
              tab === t.id
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: 階層登録 & 編集・削除                                       */}
      {/* ================================================================= */}
      {tab === "hierarchy" && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* 1-1. 見出し区分 */}
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <div className="space-y-3">
              <h2 className="font-bold">見出し区分（JR・地方私鉄・海外国名）</h2>
              <input
                placeholder="例: JR / 関西大手私鉄 / フィンランド"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              />
              <input
                type="number"
                placeholder="表示順 (10, 20, 30...)"
                value={catOrder}
                onChange={(e) => setCatOrder(Number(e.target.value))}
                className="w-full rounded border px-3 py-2 text-sm"
              />
              <button
                onClick={async () => {
                  setErrorMsg(null);
                  if (!catName.trim()) {
                    alert("見出し名を入力してください");
                    return;
                  }
                  const { error } = await supabase
                    .from("categories")
                    .insert({ name: catName.trim(), sort_order: safeInt(catOrder) });
                  if (showDbError("見出し追加", error)) return;
                  setCatName("");
                  await loadMasterData();
                  alert("見出しを追加しました！");
                }}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
              >
                見出しを追加
              </button>
            </div>

            {categories.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-600">
                  登録済みの見出し編集・削除（{categories.length}件）
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {categories.map((c) => {
                    const draft = editCategories[c.id] ?? { name: c.name, sort_order: c.sort_order };
                    return (
                      <div key={c.id} className="flex items-center gap-1.5 rounded bg-slate-50 p-2">
                        <input
                          type="number"
                          title="表示順"
                          value={draft.sort_order}
                          onChange={(e) =>
                            setEditCategories({
                              ...editCategories,
                              [c.id]: { ...draft, sort_order: Number(e.target.value) },
                            })
                          }
                          className="w-16 rounded border bg-white px-2 py-1 text-xs"
                        />
                        <input
                          value={draft.name}
                          onChange={(e) =>
                            setEditCategories({
                              ...editCategories,
                              [c.id]: { ...draft, name: e.target.value },
                            })
                          }
                          className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs"
                        />
                        <button
                          onClick={async () => {
                            setErrorMsg(null);
                            if (!draft.name.trim()) return;
                            const { error } = await supabase
                              .from("categories")
                              .update({
                                name: draft.name.trim(),
                                sort_order: safeInt(draft.sort_order),
                              })
                              .eq("id", c.id);
                            if (showDbError("見出し更新", error)) return;
                            await loadMasterData();
                            alert("見出しを更新しました");
                          }}
                          className="shrink-0 rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                        >
                          保存
                        </button>
                        <button
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `見出し「${c.name}」を削除しますか？\n※配下の会社・形式・編成・写真もすべて削除されます。`
                              )
                            )
                              return;
                            setErrorMsg(null);
                            const { error } = await supabase
                              .from("categories")
                              .delete()
                              .eq("id", c.id);
                            if (showDbError("見出し削除", error)) return;
                            if (compCatId === c.id) setCompCatId("");
                            await loadMasterData();
                            alert("見出しを削除しました");
                          }}
                          className="shrink-0 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-600"
                        >
                          削除
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 1-2. 鉄道会社 */}
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <div className="space-y-3">
              <h2 className="font-bold">鉄道会社の追加</h2>
              <select
                value={compCatId}
                onChange={(e) => setCompCatId(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              >
                <option value="">見出し区分を選択（現在 {categories.length}件）</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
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
                  setErrorMsg(null);
                  if (!compCatId || !compName.trim() || !compSlug.trim()) {
                    alert("見出し区分・会社名・URLスラッグをすべて入力してください");
                    return;
                  }
                  const { error } = await supabase.from("companies").insert({
                    category_id: compCatId,
                    name: compName.trim(),
                    slug: compSlug.trim(),
                    sort_order: safeInt(compOrder),
                  });
                  if (showDbError("会社追加", error)) return;
                  setCompName("");
                  setCompSlug("");
                  await loadMasterData();
                  alert("鉄道会社を追加しました！");
                }}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
              >
                会社を追加
              </button>
            </div>

            {filteredCompanies.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-600">
                  登録済みの会社編集・削除（{compCatId ? "選択区分内 " : "全"}
                  {filteredCompanies.length}件）
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredCompanies.map((c) => {
                    const draft = editCompanies[c.id] ?? {
                      category_id: c.category_id,
                      name: c.name,
                      slug: c.slug,
                      sort_order: c.sort_order,
                    };
                    return (
                      <div key={c.id} className="space-y-1.5 rounded bg-slate-50 p-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            title="表示順"
                            value={draft.sort_order}
                            onChange={(e) =>
                              setEditCompanies({
                                ...editCompanies,
                                [c.id]: { ...draft, sort_order: Number(e.target.value) },
                              })
                            }
                            className="w-16 rounded border bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={draft.name}
                            onChange={(e) =>
                              setEditCompanies({
                                ...editCompanies,
                                [c.id]: { ...draft, name: e.target.value },
                              })
                            }
                            className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs"
                          />
                          <button
                            onClick={async () => {
                              setErrorMsg(null);
                              if (!draft.name.trim() || !draft.slug.trim()) return;
                              const { error } = await supabase
                                .from("companies")
                                .update({
                                  category_id: draft.category_id,
                                  name: draft.name.trim(),
                                  slug: draft.slug.trim(),
                                  sort_order: safeInt(draft.sort_order),
                                })
                                .eq("id", c.id);
                              if (showDbError("会社更新", error)) return;
                              await loadMasterData();
                              alert("会社を更新しました");
                            }}
                            className="shrink-0 rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                          >
                            保存
                          </button>
                          <button
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `会社「${c.name}」を削除しますか？\n※配下の形式・編成・写真もすべて削除されます。`
                                )
                              )
                                return;
                              setErrorMsg(null);
                              const { error } = await supabase
                                .from("companies")
                                .delete()
                                .eq("id", c.id);
                              if (showDbError("会社削除", error)) return;
                              if (serCompId === c.id) setSerCompId("");
                              await loadMasterData();
                              alert("会社を削除しました");
                            }}
                            className="shrink-0 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-600"
                          >
                            削除
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={draft.category_id}
                            onChange={(e) =>
                              setEditCompanies({
                                ...editCompanies,
                                [c.id]: { ...draft, category_id: e.target.value },
                              })
                            }
                            className="w-1/2 rounded border bg-white px-2 py-1 text-xs text-slate-600"
                          >
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                          <input
                            placeholder="slug"
                            value={draft.slug}
                            onChange={(e) =>
                              setEditCompanies({
                                ...editCompanies,
                                [c.id]: { ...draft, slug: e.target.value },
                              })
                            }
                            className="w-1/2 rounded border bg-white px-2 py-1 text-xs text-slate-600"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 1-3. 形式 */}
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <datalist id="series-category-suggestions">
              {seriesHeadingSuggestions.map((h) => (
                <option key={h} value={h} />
              ))}
            </datalist>

            <div className="space-y-3">
              <h2 className="font-bold">形式の追加</h2>
              <select
                value={serCompId}
                onChange={(e) => setSerCompId(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              >
                <option value="">鉄道会社を選択</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                list="series-category-suggestions"
                placeholder="会社内見出し（任意 例: 新幹線 / 近郊型電車 / 事業用車両）"
                value={serCatName}
                onChange={(e) => setSerCatName(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              />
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
                  setErrorMsg(null);
                  if (!serCompId || !serName.trim() || !serSlug.trim()) {
                    alert("鉄道会社・形式名・URLスラッグをすべて入力してください");
                    return;
                  }
                  const { error } = await supabase.from("series").insert({
                    company_id: serCompId,
                    category_name: serCatName.trim(),
                    name: serName.trim(),
                    slug: serSlug.trim(),
                    unit_type: serType,
                    sort_order: safeInt(serOrder),
                  });
                  if (showDbError("形式追加", error)) return;
                  setSerName("");
                  setSerSlug("");
                  await loadMasterData();
                  alert("形式を追加しました！");
                }}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
              >
                形式を追加
              </button>
            </div>

            {filteredSeries.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-600">
                  登録済みの形式編集・削除（{serCompId ? "選択会社内 " : "全"}
                  {filteredSeries.length}件）
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {filteredSeries.map((s) => {
                    const draft = editSeries[s.id] ?? {
                      company_id: s.company_id,
                      category_name: s.category_name ?? "",
                      name: s.name,
                      slug: s.slug,
                      unit_type: s.unit_type as "formation" | "vehicle",
                      sort_order: s.sort_order,
                    };
                    return (
                      <div key={s.id} className="space-y-1.5 rounded bg-slate-50 p-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            title="表示順"
                            value={draft.sort_order}
                            onChange={(e) =>
                              setEditSeries({
                                ...editSeries,
                                [s.id]: { ...draft, sort_order: Number(e.target.value) },
                              })
                            }
                            className="w-16 rounded border bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={draft.name}
                            onChange={(e) =>
                              setEditSeries({
                                ...editSeries,
                                [s.id]: { ...draft, name: e.target.value },
                              })
                            }
                            className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs font-bold"
                          />
                          <button
                            onClick={async () => {
                              setErrorMsg(null);
                              if (!draft.name.trim() || !draft.slug.trim()) return;
                              const { error } = await supabase
                                .from("series")
                                .update({
                                  category_name: draft.category_name.trim(),
                                  name: draft.name.trim(),
                                  slug: draft.slug.trim(),
                                  unit_type: draft.unit_type,
                                  sort_order: safeInt(draft.sort_order),
                                })
                                .eq("id", s.id);
                              if (showDbError("形式更新", error)) return;
                              await loadMasterData();
                              alert("形式を更新しました");
                            }}
                            className="shrink-0 rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                          >
                            保存
                          </button>
                          <button
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `形式「${s.name}」を削除しますか？\n※この形式に紐づく編成・写真もすべて削除されます。`
                                )
                              )
                                return;
                              setErrorMsg(null);
                              const { error } = await supabase
                                .from("series")
                                .delete()
                                .eq("id", s.id);
                              if (showDbError("形式削除", error)) return;
                              if (depotSerId === s.id) setDepotSerId("");
                              if (unitSerId === s.id) setUnitSerId("");
                              await loadMasterData();
                              alert("形式を削除しました");
                            }}
                            className="shrink-0 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-600"
                          >
                            削除
                          </button>
                        </div>
                        <input
                          list="series-category-suggestions"
                          placeholder="会社内見出し（例: 新幹線 / 近郊型電車）"
                          value={draft.category_name}
                          onChange={(e) =>
                            setEditSeries({
                              ...editSeries,
                              [s.id]: { ...draft, category_name: e.target.value },
                            })
                          }
                          className="w-full rounded border bg-white px-2 py-1 text-xs text-slate-700"
                        />
                        <div className="flex items-center gap-1.5">
                          <select
                            value={draft.unit_type}
                            onChange={(e) =>
                              setEditSeries({
                                ...editSeries,
                                [s.id]: {
                                  ...draft,
                                  unit_type: e.target.value as "formation" | "vehicle",
                                },
                              })
                            }
                            className="w-1/2 rounded border bg-white px-2 py-1 text-xs text-slate-600"
                          >
                            <option value="formation">編成ページ</option>
                            <option value="vehicle">車両ページ</option>
                          </select>
                          <input
                            placeholder="slug"
                            value={draft.slug}
                            onChange={(e) =>
                              setEditSeries({
                                ...editSeries,
                                [s.id]: { ...draft, slug: e.target.value },
                              })
                            }
                            className="w-1/2 rounded border bg-white px-2 py-1 text-xs text-slate-600"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 1-4. 所属区所 */}
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <div className="space-y-3">
              <h2 className="font-bold">所属区所（タブ）の追加</h2>
              <select
                value={depotCompId}
                onChange={(e) => {
                  setDepotCompId(e.target.value);
                  setDepotSerId("");
                }}
                className="w-full rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社で絞り込み（すべて表示）</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={depotSerId}
                onChange={(e) => setDepotSerId(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              >
                <option value="">2. 形式を選択（必須）</option>
                {depotSelectableSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {depotCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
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
                  setErrorMsg(null);
                  if (!depotSerId || !depotName.trim()) {
                    alert("形式と所属名を入力してください");
                    return;
                  }
                  const { error } = await supabase.from("depots").insert({
                    series_id: depotSerId,
                    name: depotName.trim(),
                    sort_order: safeInt(depotOrder),
                  });
                  if (showDbError("所属追加", error)) return;
                  setDepotName("");
                  await loadMasterData();
                  alert("所属を追加しました！");
                }}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
              >
                所属を追加
              </button>
            </div>

            {filteredDepots.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-600">
                  登録済みの所属編集・削除（{filteredDepots.length}件）
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredDepots.map((d) => {
                    const draft = editDepots[d.id] ?? {
                      series_id: d.series_id,
                      name: d.name,
                      sort_order: d.sort_order,
                    };
                    const parentSeries = seriesMap.get(d.series_id);
                    return (
                      <div key={d.id} className="space-y-1 rounded bg-slate-50 p-2">
                        {!depotSerId && parentSeries && (
                          <div className="text-[11px] text-slate-500">
                            {getSeriesFullLabel(parentSeries)}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            title="表示順"
                            value={draft.sort_order}
                            onChange={(e) =>
                              setEditDepots({
                                ...editDepots,
                                [d.id]: { ...draft, sort_order: Number(e.target.value) },
                              })
                            }
                            className="w-16 rounded border bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={draft.name}
                            onChange={(e) =>
                              setEditDepots({
                                ...editDepots,
                                [d.id]: { ...draft, name: e.target.value },
                              })
                            }
                            className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs"
                          />
                          <button
                            onClick={async () => {
                              setErrorMsg(null);
                              if (!draft.name.trim()) return;
                              const { error } = await supabase
                                .from("depots")
                                .update({
                                  name: draft.name.trim(),
                                  sort_order: safeInt(draft.sort_order),
                                })
                                .eq("id", d.id);
                              if (showDbError("所属更新", error)) return;
                              await loadMasterData();
                              alert("所属を更新しました");
                            }}
                            className="shrink-0 rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                          >
                            保存
                          </button>
                          <button
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `所属「${d.name}」を削除しますか？\n（※紐づいていた編成は「所属なし」になり消えません）`
                                )
                              )
                                return;
                              setErrorMsg(null);
                              const { error } = await supabase
                                .from("depots")
                                .delete()
                                .eq("id", d.id);
                              if (showDbError("所属削除", error)) return;
                              await loadMasterData();
                              alert("所属を削除しました");
                            }}
                            className="shrink-0 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-600"
                          >
                            削除
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: 連番一括登録 & 現存/非現存・編集・削除（200件ページ切替）    */}
      {/* ================================================================= */}
      {tab === "units" && (
        <div className="space-y-6">
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <h2 className="font-bold">編成・車両番号の連番一括登録</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <select
                value={unitCompId}
                onChange={(e) => {
                  setUnitCompId(e.target.value);
                  setUnitSerId("");
                  setUnitDepotId("");
                  setUnitPage(0);
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社で絞り込み（すべて表示）</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={unitSerId}
                onChange={(e) => {
                  setUnitSerId(e.target.value);
                  setUnitDepotId("");
                  setUnitPage(0);
                }}
                className="rounded border px-3 py-2 text-sm"
              >
                <option value="">2. 形式を選択（下の編集一覧も絞り込み）</option>
                {unitSelectableSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {unitCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
                ))}
              </select>

              <select
                value={unitDepotId}
                onChange={(e) => {
                  setUnitDepotId(e.target.value);
                  setUnitPage(0);
                }}
                className="rounded border px-3 py-2 text-sm"
              >
                <option value="">3. 所属を選択（任意・下の編集一覧も絞り込み）</option>
                {depots
                  .filter((d) => d.series_id === unitSerId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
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
                setErrorMsg(null);
                if (!unitSerId || expandedPreview.length === 0) {
                  alert("形式と編成・車両番号を入力してください");
                  return;
                }
                const startOrder = safeInt(startSortOrder);
                const rows = expandedPreview.map((name, idx) => ({
                  series_id: unitSerId,
                  depot_id: unitDepotId || null,
                  name,
                  is_active: true,
                  sort_order: startOrder + idx,
                }));
                const { error } = await supabase.from("units").insert(rows);
                if (showDbError("一括登録", error)) return;
                setSerialInput("");
                await fetchPagedUnits(unitPage, unitCompId, unitSerId, unitDepotId);
                alert(`${rows.length}件を一括登録しました`);
              }}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white"
            >
              一括登録を実行
            </button>
          </div>

          <div className="rounded-lg border bg-white p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold">
                  登録済み編成・車両の現存切替・編集・削除
                </h2>
                <p className="text-xs text-slate-500">
                  全 {totalUnitsCount}件中 {unitRangeFrom}〜{unitRangeTo}件目を表示（200件ずつ読み込み・ページ {unitPage + 1} / {totalUnitPages}）
                </p>
              </div>

              {/* 上部ページ切り替えバー */}
              <div className="flex items-center gap-2">
                <button
                  disabled={unitPage === 0 || loadingUnits}
                  onClick={() => setUnitPage((p) => Math.max(0, p - 1))}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  ◀ 前の200件
                </button>
                <span className="text-xs font-semibold text-slate-700">
                  {unitPage + 1} / {totalUnitPages}
                </span>
                <button
                  disabled={unitPage + 1 >= totalUnitPages || loadingUnits}
                  onClick={() => setUnitPage((p) => p + 1)}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  次の200件 ▶
                </button>
              </div>
            </div>

            {loadingUnits ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                データを読み込み中...
              </div>
            ) : pagedUnits.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                該当する編成・車両データがありません。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pagedUnits.map((u) => {
                  const draft = editUnits[u.id] ?? {
                    depot_id: u.depot_id ?? "",
                    name: u.name,
                    sort_order: u.sort_order,
                  };
                  const unitDepots = depots.filter((d) => d.series_id === u.series_id);
                  const parentSer = seriesMap.get(u.series_id);
                  return (
                    <div
                      key={u.id}
                      className={`space-y-2 rounded-lg border p-3 ${
                        u.is_active
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-slate-300 bg-slate-100"
                      }`}
                    >
                      {!unitSerId && parentSer && (
                        <div className="text-[11px] font-medium text-slate-500">
                          {getSeriesFullLabel(parentSer)}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">
                          {u.is_active ? "● 現存" : "○ 非現存"}
                        </span>
                        <button
                          onClick={async () => {
                            setErrorMsg(null);
                            const { error } = await supabase
                              .from("units")
                              .update({ is_active: !u.is_active })
                              .eq("id", u.id);
                            if (showDbError("現存切替", error)) return;
                            await fetchPagedUnits(unitPage, unitCompId, unitSerId, unitDepotId);
                          }}
                          className={`rounded px-2.5 py-1 text-xs font-medium ${
                            u.is_active
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-600 text-white"
                          }`}
                        >
                          {u.is_active ? "非現存にする" : "現存に戻す"}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          title="表示順"
                          value={draft.sort_order}
                          onChange={(e) =>
                            setEditUnits({
                              ...editUnits,
                              [u.id]: { ...draft, sort_order: Number(e.target.value) },
                            })
                          }
                          className="w-16 rounded border bg-white px-2 py-1 text-xs"
                        />
                        <input
                          value={draft.name}
                          onChange={(e) =>
                            setEditUnits({
                              ...editUnits,
                              [u.id]: { ...draft, name: e.target.value },
                            })
                          }
                          className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs font-bold"
                        />
                      </div>

                      {unitDepots.length > 0 && (
                        <select
                          value={draft.depot_id}
                          onChange={(e) =>
                            setEditUnits({
                              ...editUnits,
                              [u.id]: { ...draft, depot_id: e.target.value },
                            })
                          }
                          className="w-full rounded border bg-white px-2 py-1 text-xs text-slate-600"
                        >
                          <option value="">所属なし</option>
                          {unitDepots.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      )}

                      <div className="flex justify-end gap-1.5 pt-1">
                        <button
                          onClick={async () => {
                            setErrorMsg(null);
                            if (!draft.name.trim()) return;
                            const { error } = await supabase
                              .from("units")
                              .update({
                                name: draft.name.trim(),
                                depot_id: draft.depot_id || null,
                                sort_order: safeInt(draft.sort_order),
                              })
                              .eq("id", u.id);
                            if (showDbError("編成更新", error)) return;
                            await fetchPagedUnits(unitPage, unitCompId, unitSerId, unitDepotId);
                            alert("編成情報を更新しました");
                          }}
                          className="rounded bg-blue-600 px-3 py-1 text-xs text-white"
                        >
                          保存
                        </button>
                        <button
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `「${u.name}」を削除しますか？\n※この編成に紐づく編成表や写真データも削除されます。`
                              )
                            )
                              return;
                            setErrorMsg(null);
                            const { error } = await supabase
                              .from("units")
                              .delete()
                              .eq("id", u.id);
                            if (showDbError("編成削除", error)) return;
                            await fetchPagedUnits(unitPage, unitCompId, unitSerId, unitDepotId);
                            alert("削除しました");
                          }}
                          className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs text-red-600"
                        >
                          削除
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 下部ページ切り替えバー */}
            {totalUnitPages > 1 && (
              <div className="flex items-center justify-center gap-3 border-t pt-3">
                <button
                  disabled={unitPage === 0 || loadingUnits}
                  onClick={() => setUnitPage((p) => Math.max(0, p - 1))}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  ◀ 前の200件
                </button>
                <span className="text-xs font-semibold text-slate-700">
                  ページ {unitPage + 1} / {totalUnitPages}（全 {totalUnitsCount}件）
                </span>
                <button
                  disabled={unitPage + 1 >= totalUnitPages || loadingUnits}
                  onClick={() => setUnitPage((p) => p + 1)}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  次の200件 ▶
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: 編成表エディタ（編成ページのみ表示＆個別ページ作成チェック） */}
      {/* ================================================================= */}
      {tab === "formation" && (
        <div className="rounded-lg border bg-white p-4 space-y-4">
          <div>
            <h2 className="font-bold">編成表の作成・個別車両ページの有効化</h2>
            <p className="mt-1 text-xs text-slate-500">
              ※「編成ページ」として登録した形式のみ候補に表示されます（「車両ページ」は除外されます）。
              <br />
              ※初期状態では個別車両ページへのリンクは作成されません。個別ページが必要な車両のみ「個別車両ページを作成」にチェックを入れて保存してください。
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select
              value={formCompId}
              onChange={(e) => {
                setFormCompId(e.target.value);
                setFormSerId("");
                setTargetUnitId("");
              }}
              className="rounded border bg-slate-50 px-3 py-2 text-sm"
            >
              <option value="">1. 鉄道会社で絞り込み（すべて表示）</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={formSerId}
              onChange={(e) => {
                setFormSerId(e.target.value);
                setTargetUnitId("");
              }}
              className="rounded border bg-slate-50 px-3 py-2 text-sm"
            >
              <option value="">2. 形式で絞り込み（編成ページのみ）</option>
              {formationSelectableSeries.map((s) => (
                <option key={s.id} value={s.id}>
                  {formCompId ? s.name : getSeriesFullLabel(s)}
                </option>
              ))}
            </select>

            <select
              value={targetUnitId}
              onChange={async (e) => {
                const uid = e.target.value;
                setTargetUnitId(uid);
                await loadTargetUnitCars(uid);
              }}
              className="rounded border px-3 py-2 text-sm font-medium"
            >
              <option value="">
                {loadingFormUnits
                  ? "編成候補を読み込み中..."
                  : `3. 編成を選択（${formSelectableUnits.length}件）`}
              </option>
              {formSelectableUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {formSerId ? u.name : getUnitFullLabel(u)}
                </option>
              ))}
            </select>
          </div>

{targetUnitId && (
  <div className="space-y-3 border-t pt-4">
    <FormationCopyPicker
      companies={companies}
      seriesList={seriesList}
      currentUnitId={targetUnitId}
      defaultSeriesId={targetSeriesId}
      onCopy={handleCopyFormation}
    />

    {formNotice && (
      <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        {formNotice}
      </div>
    )}

    {loadingTargetCars ? (
      <p className="text-xs text-slate-500">編成表を読み込み中...</p>
    ) : (
                <>
                  <div className="space-y-2">
                    {carRows.map((row, idx) => (
                      <div
                        key={row.id ?? `new-${idx}`}
                        className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50/70 p-2"
                      >
                        <span className="w-14 text-xs font-bold text-slate-700">
                          {idx + 1}号車
                        </span>
                        <input
                          placeholder="車種記号 (例: Mc, T, M)"
                          value={row.car_type}
                          onChange={(e) => {
                            const next = [...carRows];
                            next[idx] = { ...next[idx], car_type: e.target.value };
                            setCarRows(next);
                          }}
                          className="w-32 rounded border bg-white px-2 py-1.5 text-sm"
                        />
                        <input
                          placeholder="車両番号 (例: クモハ223-1001)"
                          value={row.car_number}
                          onChange={(e) => {
                            const next = [...carRows];
                            next[idx] = { ...next[idx], car_number: e.target.value };
                            setCarRows(next);
                          }}
                          className="min-w-[160px] flex-1 rounded border bg-white px-2 py-1.5 text-sm"
                        />

                        <label className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={row.has_page}
                            onChange={(e) => {
                              const next = [...carRows];
                              next[idx] = { ...next[idx], has_page: e.target.checked };
                              setCarRows(next);
                            }}
                          />
                          <span>個別車両ページを作成</span>
                        </label>

                        {row.id && (row.has_page || row.merged_into_car_id) && (
                          <a
                            href={`/car/${row.merged_into_car_id || row.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            確認 ↗
                          </a>
                        )}

                        <button
                          onClick={() => setCarRows(carRows.filter((_, i) => i !== idx))}
                          className="px-2 py-1 text-xs text-red-600 hover:underline"
                        >
                          削除
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      onClick={() =>
                        setCarRows([
                          ...carRows,
                          { car_number: "", car_type: "", has_page: false },
                        ])
                      }
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                    >
                      ＋ 号車を追加
                    </button>
                    <button
                      onClick={async () => {
                        setErrorMsg(null);
                        const validRows = carRows
                          .map((r, i) => ({
                            ...r,
                            car_number: r.car_number.trim(),
                            car_type: r.car_type.trim(),
                            position: i + 1,
                          }))
                          .filter((r) => r.car_number.length > 0);

                        const keptIds = new Set(
                          validRows
                            .map((r) => r.id)
                            .filter((id): id is string => Boolean(id))
                        );
                        const deletedIds = initialCarIds.filter((id) => !keptIds.has(id));

                        // 1. 画面から削除された既存行のみ削除
                        if (deletedIds.length > 0) {
                          const { error: delErr } = await supabase
                            .from("cars")
                            .delete()
                            .in("id", deletedIds);
                          if (showDbError("編成表不要行削除", delErr)) return;
                        }

                        // 2. 既存行はIDを保ったまま更新（写真紐づけや合体設定を維持）
                        for (const row of validRows) {
                          if (row.id) {
                            const { error: updErr } = await supabase
                              .from("cars")
                              .update({
                                position: row.position,
                                car_type: row.car_type,
                                car_number: row.car_number,
                                has_page: row.has_page,
                              })
                              .eq("id", row.id);
                            if (showDbError("編成表行更新", updErr)) return;
                          }
                        }

                        // 3. 新規行のみ一括追加
                        const newRows = validRows
                          .filter((r) => !r.id)
                          .map((r) => ({
                            unit_id: targetUnitId,
                            position: r.position,
                            car_type: r.car_type,
                            car_number: r.car_number,
                            has_page: r.has_page,
                          }));
                        if (newRows.length > 0) {
                          const { error: insErr } = await supabase.from("cars").insert(newRows);
                          if (showDbError("編成表新規行追加", insErr)) return;
                        }

                        await loadTargetUnitCars(targetUnitId);
                        alert("編成表と個別ページ設定を保存しました！");
                      }}
                      className="rounded bg-blue-600 px-4 py-1.5 text-xs font-medium text-white"
                    >
                      編成表を保存
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: 個別車両ページ合体                                          */}
      {/* ================================================================= */}
      {tab === "merge" && (
        <div className="space-y-6">
          {/* 1. 新規合体・追加合体 */}
          <div className="rounded-lg border bg-white p-4 space-y-4">
            <div>
              <h2 className="font-bold">個別車両ページの合体（複数車両の共通ページ化）</h2>
              <p className="mt-1 text-xs text-slate-500">
                編成組み換え・改番などで別々の編成に登録された同一車両（例：223系 J14編成 クモハ223-2101 と P02編成 クモハ223-6101）を2両以上チェックして合体すると、両方の編成表から同じ共通ページへ飛ぶようになり、それぞれの写真に編成名・車番ラベル付きでまとめて表示されます。
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <select
                value={mergeCompId}
                onChange={(e) => {
                  setMergeCompId(e.target.value);
                  setMergeSerId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社で絞り込み（すべて表示）</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={mergeSerId}
                onChange={(e) => setMergeSerId(e.target.value)}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">2. 形式で絞り込み（編成ページのみ）</option>
                {mergeSelectableSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {mergeCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUncreatedCars}
                  onChange={(e) => setIncludeUncreatedCars(e.target.checked)}
                />
                <span>個別ページ未作成の車両も候補に含める</span>
              </label>
            </div>

            {loadingMergeCandidates ? (
              <p className="text-xs text-slate-500">車両候補を読み込み中...</p>
            ) : mergeCandidateCars.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                対象の車両が見つかりません。先に「3. 編成表・個別ページ作成」で個別車両ページを作成するか、「個別ページ未作成の車両も候補に含める」にチェックを入れてください。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-96 overflow-y-auto pr-1">
                {mergeCandidateCars.map((c) => {
                  const u = mergeUnitLookup.get(c.unit_id);
                  const ser = u ? seriesMap.get(u.series_id) : undefined;
                  const checked = selectedMergeCarIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer transition ${
                        checked
                          ? "border-blue-500 bg-blue-50"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMergeCarSelection(c.id)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-[11px] text-slate-500">
                          {[ser?.name, u?.name].filter(Boolean).join(" / ")}（{c.position}号車）
                        </div>
                        <div className="font-bold text-slate-900">{c.car_number}</div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {c.has_page ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                              個別ページあり
                            </span>
                          ) : (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                              未作成（合体時に自動作成）
                            </span>
                          )}
                          {c.merged_into_car_id && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              現在合体中
                            </span>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {/* 合体実行パネル */}
            {selectedMergeCarIds.length > 0 && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-900">
                    選択中の車両（{selectedMergeCarIds.length}両）
                  </span>
                  <button
                    onClick={() => {
                      setSelectedMergeCarIds([]);
                      setBaseMergeCarId("");
                    }}
                    className="text-xs text-slate-600 underline"
                  >
                    選択をすべてクリア
                  </button>
                </div>

                {selectedMergeCarIds.length >= 2 ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      共通ページURLのベース（親）にする車両を選択：
                    </label>
                    <select
                      value={baseMergeCarId}
                      onChange={(e) => setBaseMergeCarId(e.target.value)}
                      className="w-full rounded border bg-white px-3 py-2 text-sm"
                    >
                      {selectedMergeCarIds.map((cid) => {
                        const c = mergeCandidateCars.find((item) => item.id === cid);
                        const u = c ? mergeUnitLookup.get(c.unit_id) : undefined;
                        const ser = u ? seriesMap.get(u.series_id) : undefined;
                        return (
                          <option key={cid} value={cid}>
                            {[ser?.name, u?.name, c?.car_number].filter(Boolean).join(" / ")}
                          </option>
                        );
                      })}
                    </select>

                    <button
                      onClick={executeMergeCars}
                      className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white"
                    >
                      選択した {selectedMergeCarIds.length}両を合体する
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-blue-800">
                    合体するには、もう1両以上の車両にチェックを入れてください。
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 2. 現在の合体グループ一覧と個別解除 */}
          <div className="rounded-lg border bg-white p-4 space-y-3">
            <h2 className="font-bold">
              現在合体中の個別車両グループ（{mergedGroups.length}グループ）
            </h2>

            {loadingMergedGroups ? (
              <p className="text-xs text-slate-500">合体グループを読み込み中...</p>
            ) : mergedGroups.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                現在合体されている個別車両ページはありません。
              </p>
            ) : (
              <div className="space-y-3">
                {mergedGroups.map(({ parent, children, unitLookup }) => {
                  const parentUnit = unitLookup.get(parent.unit_id);
                  const parentSeries = parentUnit
                    ? seriesMap.get(parentUnit.series_id)
                    : undefined;
                  return (
                    <div
                      key={parent.id}
                      className="rounded-lg border border-amber-300 bg-amber-50/40 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          <span className="mr-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            ベース親車両
                          </span>
                          {[parentSeries?.name, parentUnit?.name, parent.car_number]
                            .filter(Boolean)
                            .join(" / ")}
                        </div>
                        <a
                          href={`/car/${parent.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          合体ページを確認 ↗
                        </a>
                      </div>

                      <div className="space-y-1.5 pl-2 border-l-2 border-amber-300">
                        {children.map((child) => {
                          const childUnit = unitLookup.get(child.unit_id);
                          const childSeries = childUnit
                            ? seriesMap.get(childUnit.series_id)
                            : undefined;
                          return (
                            <div
                              key={child.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-3 py-1.5 text-xs border border-slate-200"
                            >
                              <span className="font-medium text-slate-800">
                                合体車両:{" "}
                                {[childSeries?.name, childUnit?.name, child.car_number]
                                  .filter(Boolean)
                                  .join(" / ")}
                              </span>
                              <button
                                onClick={async () => {
                                  if (
                                    !window.confirm(
                                      `「${child.car_number}」の合体を解除して独立した個別ページに戻しますか？`
                                    )
                                  )
                                    return;
                                  setErrorMsg(null);
                                  const { error } = await supabase
                                    .from("cars")
                                    .update({ merged_into_car_id: null })
                                    .eq("id", child.id);
                                  if (showDbError("合体解除", error)) return;
                                  await Promise.all([
                                    fetchMergeCandidates(),
                                    fetchMergedGroups(),
                                  ]);
                                  alert("合体を解除しました");
                                }}
                                className="rounded border border-red-300 bg-white px-2 py-0.5 text-xs text-red-600 hover:bg-red-50"
                              >
                                合体解除
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: 写真アップロード（会社 → 形式 → 編成 / 車両 → 個別号車）     */}
      {/* ================================================================= */}
      {tab === "photos" && (
        <section className="space-y-4 rounded-lg border bg-white p-4">
          <h2 className="font-bold">写真アップロード（自動WebP圧縮・EXIF読み取り）</h2>

          {photoUploadNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
              <span>{photoUploadNotice}</span>
              <button
                type="button"
                onClick={() => setPhotoUploadNotice(null)}
                className="shrink-0 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] text-emerald-800"
              >
                閉じる
              </button>
            </div>
          )}

          <form onSubmit={handlePhotoUpload} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <select
                value={photoCompId}
                onChange={(e) => {
                  setPhotoCompId(e.target.value);
                  setPhotoSerId("");
                  setPhotoUnitId("");
                  setSelectedPhotoUnit(null);
                  setPhotoCarId("");
                  setPhotoUnitCars([]);
                  setPhotoUploadNotice(null);
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社を選択して絞り込み</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={photoSerId}
                onChange={(e) => {
                  setPhotoSerId(e.target.value);
                  setPhotoUnitId("");
                  setSelectedPhotoUnit(null);
                  setPhotoCarId("");
                  setPhotoUnitCars([]);
                  setPhotoUploadNotice(null);
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">2. 形式を選択（必須）</option>
                {photoSelectableSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {photoCompId ? s.name : getSeriesFullLabel(s)}（
                    {s.unit_type === "formation" ? "編成" : "車両"}）
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">
                3. 編成 / 車両を選択（必須）
              </label>
              <UnitSearchPicker
                key={photoSerId || "none"}
                seriesId={photoSerId}
                value={photoUnitId}
                unitLabel={isSelectedPhotoFormation ? "編成" : "車両"}
                onChange={(id, unit) => {
                  setPhotoUnitId(id);
                  setSelectedPhotoUnit(unit);
                  setPhotoCarId("");
                  setPhotoUploadNotice(null);
                }}
              />
            </div>

            {isSelectedPhotoFormation ? (
              <select
                value={photoCarId}
                onChange={(e) => setPhotoCarId(e.target.value)}
                disabled={loadingPhotoCars}
                className="w-full rounded border px-3 py-2 text-sm disabled:opacity-50"
              >
                <option value="">
                  {loadingPhotoCars
                    ? "号車一覧を読み込み中..."
                    : "4. 個別車両にも紐づける場合のみ選択（任意）"}
                </option>
                {photoUnitCars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.position}号車: {c.car_number}
                    {c.has_page || c.merged_into_car_id ? " ★個別ページあり" : ""}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center rounded border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                {photoUnitId
                  ? "単行車両ページのため個別号車の選択は不要です"
                  : "編成ページを選択すると個別号車も指定できます"}
              </div>
            )}

            <div className="space-y-1">
              <input
                key={photoInputKey}
                type="file"
                accept="image/*"
                required
                onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                className="block w-full text-sm"
              />
              {photoFile && (
                <p className="text-[11px] text-slate-500">
                  選択中: {photoFile.name}
                </p>
              )}
            </div>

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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={uploading || !photoFile || !photoUnitId}
                className="rounded bg-blue-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {uploading ? "最適化してアップロード中..." : "アップロード実行"}
              </button>

              {photoUnitId && (
                <a
                  href={`/unit/${photoUnitId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline"
                >
                  選択中の公開ページを確認 ↗
                </a>
              )}
            </div>
          </form>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 6: 説明・Wikipediaリンク編集（階層絞り込み対応）                */}
      {/* ================================================================= */}
      {tab === "meta" && (
        <div className="rounded-lg border bg-white p-4 space-y-4">
          <h2 className="font-bold">各ページの説明文・Wikipediaリンク編集</h2>

          {/* ステップ1: ページ種別 */}
          <div>
            <select
              value={metaTable}
              onChange={(e) => {
                setMetaTable(e.target.value as typeof metaTable);
                setMetaFilterCatId("");
                setMetaFilterCompId("");
                setMetaFilterSerId("");
                setMetaFilterUnitId("");
                setMetaTargetId("");
              }}
              className="w-full rounded border px-3 py-2 text-sm font-medium"
            >
              <option value="companies">ページ種別: 鉄道会社ページ</option>
              <option value="series">ページ種別: 形式ページ</option>
              <option value="units">ページ種別: 編成 / 車両ページ</option>
              <option value="cars">ページ種別: 個別車両ページ（編成ページのみ）</option>
            </select>
          </div>

          {/* ステップ2: 種別ごとの親階層絞り込み */}
          {metaTable === "companies" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <select
                value={metaFilterCatId}
                onChange={(e) => {
                  setMetaFilterCatId(e.target.value);
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">見出し区分で絞り込み（すべて表示）</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={metaTargetId}
                onChange={(e) => handleMetaTargetChange(e.target.value)}
                className="rounded border px-3 py-2 text-sm font-medium"
              >
                <option value="">鉄道会社を選択（{metaFilteredCompanies.length}件）</option>
                {metaFilteredCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {metaTable === "series" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <select
                value={metaFilterCompId}
                onChange={(e) => {
                  setMetaFilterCompId(e.target.value);
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">鉄道会社で絞り込み（すべて表示）</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={metaTargetId}
                onChange={(e) => handleMetaTargetChange(e.target.value)}
                className="rounded border px-3 py-2 text-sm font-medium"
              >
                <option value="">形式を選択（{metaFilteredSeries.length}件）</option>
                {metaFilteredSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {metaFilterCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {metaTable === "units" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <select
                value={metaFilterCompId}
                onChange={(e) => {
                  setMetaFilterCompId(e.target.value);
                  setMetaFilterSerId("");
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社で絞り込み</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={metaFilterSerId}
                onChange={(e) => {
                  setMetaFilterSerId(e.target.value);
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">2. 形式で絞り込み</option>
                {metaFilteredSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {metaFilterCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
                ))}
              </select>

              <select
                value={metaTargetId}
                onChange={(e) => handleMetaTargetChange(e.target.value)}
                className="rounded border px-3 py-2 text-sm font-medium"
              >
                <option value="">
                  {!metaFilterCompId && !metaFilterSerId
                    ? "先に会社または形式を選択"
                    : `3. 編成 / 車両を選択（${metaUnitsList.length}件）`}
                </option>
                {metaUnitsList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {metaFilterSerId ? u.name : getUnitFullLabel(u)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {metaTable === "cars" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <select
                value={metaFilterCompId}
                onChange={(e) => {
                  setMetaFilterCompId(e.target.value);
                  setMetaFilterSerId("");
                  setMetaFilterUnitId("");
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">1. 鉄道会社で絞り込み</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={metaFilterSerId}
                onChange={(e) => {
                  setMetaFilterSerId(e.target.value);
                  setMetaFilterUnitId("");
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">2. 形式で絞り込み（編成ページのみ）</option>
                {metaFilteredSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {metaFilterCompId ? s.name : getSeriesFullLabel(s)}
                  </option>
                ))}
              </select>

              <select
                value={metaFilterUnitId}
                onChange={(e) => {
                  setMetaFilterUnitId(e.target.value);
                  setMetaTargetId("");
                }}
                className="rounded border bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">
                  {!metaFilterCompId && !metaFilterSerId
                    ? "先に会社または形式を選択"
                    : `3. 編成で絞り込み（${metaUnitsList.length}件）`}
                </option>
                {metaUnitsList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {metaFilterSerId ? u.name : getUnitFullLabel(u)}
                  </option>
                ))}
              </select>

              <select
                value={metaTargetId}
                onChange={(e) => handleMetaTargetChange(e.target.value)}
                className="rounded border px-3 py-2 text-sm font-medium"
              >
                <option value="">
                  {!metaFilterUnitId
                    ? "先に3の編成を選択してください"
                    : `4. 個別車両を選択（${metaCarsList.length}件）`}
                </option>
                {metaCarsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.position}号車: {c.car_number}
                    {c.has_page || c.merged_into_car_id ? " ★個別ページあり" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {metaTargetId && (
            <div className="space-y-3 border-t pt-4">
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
                        next[idx] = { ...next[idx], label: e.target.value };
                        setMetaLinks(next);
                      }}
                      className="w-1/3 rounded border px-2 py-1 text-sm"
                    />
                    <input
                      placeholder="URL（https://...）"
                      value={lnk.url}
                      onChange={(e) => {
                        const next = [...metaLinks];
                        next[idx] = { ...next[idx], url: e.target.value };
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
                  setErrorMsg(null);
                  const cleanLinks = metaLinks.filter((l) => l.label && l.url);
                  const { error } = await supabase
                    .from(metaTable)
                    .update({ description: metaDesc, links: cleanLinks })
                    .eq("id", metaTargetId);
                  if (showDbError("説明・リンク保存", error)) return;
                  await loadMasterData();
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
