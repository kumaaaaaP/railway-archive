"use client";

import { useState } from "react";
import Link from "next/link";
import { Depot, Photo, Unit } from "@/types/database";

export function SeriesUnitExplorer({
  depots,
  units,
  photos,
  unitType,
}: {
  depots: Depot[];
  units: Unit[];
  photos: Photo[];
  unitType: "formation" | "vehicle";
}) {
  const [selectedDepot, setSelectedDepot] = useState<string>("ALL");
  const [onlyPhotographed, setOnlyPhotographed] = useState<boolean>(false);

  const photoMap = new Map<string, Photo[]>();
  photos.forEach((p) => {
    const arr = photoMap.get(p.unit_id) ?? [];
    arr.push(p);
    photoMap.set(p.unit_id, arr);
  });

  const filteredUnits = units.filter((u) => {
    if (selectedDepot !== "ALL") {
      if (selectedDepot === "NONE" && u.depot_id !== null) return false;
      if (selectedDepot !== "NONE" && u.depot_id !== selectedDepot) return false;
    }
    if (onlyPhotographed && (photoMap.get(u.id)?.length ?? 0) === 0) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* 所属タブ & フィルター操作バー */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSelectedDepot("ALL")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              selectedDepot === "ALL"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            すべて ({units.length})
          </button>
          {depots.map((d) => (
            <button
              key={d.id}
              onClick={() => setSelectedDepot(d.id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                selectedDepot === d.id
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {d.name} ({units.filter((u) => u.depot_id === d.id).length})
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-200">
          <input
            type="checkbox"
            checked={onlyPhotographed}
            onChange={(e) => setOnlyPhotographed(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>撮影済みのみ表示</span>
        </label>
      </div>

      {/* 凡例 */}
      <div className="flex items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded border border-emerald-400 bg-emerald-50"></span>
          現存{unitType === "formation" ? "編成" : "車両"}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded border border-slate-300 bg-slate-200"></span>
          廃車・転属済（非現存）
        </span>
      </div>

      {/* 一覧グリッド */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {filteredUnits.map((unit) => {
          const unitPhotos = photoMap.get(unit.id) ?? [];
          const repPhoto = unitPhotos.find((p) => p.is_representative) ?? unitPhotos[0];

          return (
            <Link
              key={unit.id}
              href={`/unit/${unit.id}`}
              className={`overflow-hidden rounded-lg border transition hover:shadow-md ${
                unit.is_active
                  ? "border-emerald-300 bg-white"
                  : "border-slate-300 bg-slate-100 opacity-85"
              }`}
            >
              <div className="aspect-[3/2] w-full bg-slate-200">
                {repPhoto ? (
                  <img
                    src={repPhoto.image_url}
                    alt={unit.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    未撮影
                  </div>
                )}
              </div>
              <div className="p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{unit.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      unit.is_active
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {unit.is_active ? "現存" : "非現存"}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">写真 {unitPhotos.length}枚</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
