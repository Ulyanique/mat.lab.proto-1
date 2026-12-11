import { useState, type ReactNode } from "react";
import { PHYS_DEFS, isAnimated, type MaterialDoc } from "@/lib/matgen";
import type { Backdrop, EnvName, Stage, ViewSettings } from "@/viewport/Viewport";
import { MAX_SPARK_COUNT, SPARK_SIZE_RANGE, SPARK_SPEED_RANGE } from "@/viewport/sparkParticles";
import { BLOOM_STRENGTH_RANGE } from "@/viewport/sceneBloom";
import { SMOKE_DENSITY_RANGE, SMOKE_SPEED_RANGE } from "@/viewport/smokeParticles";
import type { ToneMapping } from "@/viewport/toneMapping";
import { VIEW_TILING_RANGE } from "@/viewport/viewTiling";
import { exportProgressText, type ExportProgress } from "@/app/exportProgress";
import { ColorField, NumberField } from "./controls";

// ---------- Библиотека ----------
export function Library({
  presets, user, currentId, onPick, onDeleteUser,
}: {
  presets: MaterialDoc[];
  user: MaterialDoc[];
  currentId: string;
  onPick: (d: MaterialDoc) => void;
  onDeleteUser: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const all = [...user, ...presets].filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || p.category.toLowerCase().includes(q.toLowerCase()));
  const cats = Array.from(new Set(all.map((p) => p.category)));
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[34px] shrink-0 items-center border-b border-[#26262a] px-2">
        <input className="h-[22px] w-full rounded-[2px] border border-[#2a2a2e] bg-[#0f0f11] px-2 outline-none placeholder:text-[#55555c] focus:border-[#55555c]" placeholder={`Поиск · ${presets.length + user.length} материалов`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="scroll flex-1 overflow-y-auto pb-4">
        {cats.map((c) => (
          <div key={c}>
            <div className="lbl sticky top-0 z-10 flex items-center justify-between bg-[#131315] px-3 pb-1 pt-3">
              <span>{c}</span>
              <span className="text-[#55555c]">{all.filter((p) => p.category === c).length}</span>
            </div>
            {all.filter((p) => p.category === c).map((p) => {
              const on = p.id === currentId;
              const isUser = user.some((u) => u.id === p.id);
              return (
                <div key={p.id} className={`group flex h-[24px] cursor-pointer items-center px-3 text-[12px] ${on ? "bg-[#f2f2f3] font-medium text-[#0c0c0d]" : "text-[#c4c4c8] hover:bg-[#ffffff0e]"}`} onClick={() => onPick(p)}>
                  <span className="truncate">{p.name}</span>
                  {isUser && (
                    <button className={`ml-auto px-1 ${on ? "text-[#444]" : "text-[#666] hover:text-white"}`} title="Удалить из «Мои»" onClick={(e) => { e.stopPropagation(); onDeleteUser(p.id); }}>
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Инспектор ----------
function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  const [o, setO] = useState(open);
  return (
    <div className="border-b border-[#26262a]">
      <button className="lbl flex h-[28px] w-full items-center justify-between px-3 hover:text-white" onClick={() => setO(!o)}>
        <span>{title}</span>
        <span className="text-[#55555c]">{o ? "−" : "+"}</span>
      </button>
      {o && <div className="space-y-1.5 px-3 pb-3">{children}</div>}
    </div>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[92px] shrink-0 truncate text-[11px] text-[#8a8a92]">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role={label ? "group" : undefined} aria-label={label}>
      {options.map(([k, l]) => (
        <button key={String(k)} className={value === k ? "on" : ""} aria-pressed={value === k} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Inspector({
  doc, onEdit, settings, onSettings, exportSize, setExportSize, onExportZip, onExportJson, onCopyJson, onScreenshot, exportProgress,
}: {
  doc: MaterialDoc;
  onEdit: (fn: (d: MaterialDoc) => void, key?: string) => void;
  settings: ViewSettings;
  onSettings: (p: Partial<ViewSettings>) => void;
  exportSize: number;
  setExportSize: (n: number) => void;
  onExportZip: () => void;
  onExportJson: () => void;
  onCopyJson: () => void;
  onScreenshot: () => void;
  exportProgress: ExportProgress | null;
}) {
  const groups = Array.from(new Set(PHYS_DEFS.map((d) => d.group)));
  return (
    <div className="scroll h-full overflow-y-auto">
      <Section title="Материал">
        <input
          className="h-[24px] w-full rounded-[2px] border border-[#2a2a2e] bg-[#0f0f11] px-2 outline-none focus:border-[#55555c]"
          value={doc.name}
          onChange={(e) => onEdit((d) => void (d.name = e.target.value), "name")}
        />
        <div className="flex justify-between text-[10px] text-[#55555c]">
          <span>{doc.category}</span>
          <span>{doc.id}</span>
        </div>
      </Section>

      <Section title="Вид">
        <Row label="Окружение">
          <select value={settings.env} onChange={(e) => onSettings({ env: e.target.value as EnvName })}>
            <option value="studio">Студия</option>
            <option value="softbox">Софтбоксы</option>
            <option value="daylight">Дневной свет</option>
            <option value="sunset">Закат</option>
            <option value="overcast">Пасмурно</option>
          </select>
        </Row>
        <Row label="Фон">
          <Seg<Backdrop> value={settings.backdrop} options={[["dark", "Тёмный"], ["gray", "Серый"], ["env", "HDRI"]]} onChange={(v) => onSettings({ backdrop: v })} />
        </Row>
        <Row label="Сцена">
          <Seg<Stage> value={settings.stage} options={[["none", "Нет"], ["floor", "Пол"], ["checker", "Шахм."]]} onChange={(v) => onSettings({ stage: v })} />
        </Row>
        <Row label="Разрешение">
          <Seg<number> value={settings.resolution} options={[[512, "512"], [1024, "1K"], [2048, "2K"]]} onChange={(v) => onSettings({ resolution: v })} />
        </Row>
        <Row label="Повтор вида">
          <NumberField label="Повтор текстуры в виде" value={settings.viewTiling} min={VIEW_TILING_RANGE[0]} max={VIEW_TILING_RANGE[1]} step={0.25} onChange={(v) => onSettings({ viewTiling: v })} />
        </Row>
        <p className="text-[10px] text-[#8a8a92]">Множитель тайлинга материала только для объекта; карты и JSON не меняются.</p>
        <Row label="Тонмаппинг">
          <select aria-label="Тонмаппинг" value={settings.toneMapping} onChange={(e) => onSettings({ toneMapping: e.target.value as ToneMapping })}>
            <option value="aces">ACES</option>
            <option value="agx">AgX</option>
            <option value="neutral">Neutral</option>
            <option value="none">Без тонмаппинга</option>
          </select>
        </Row>
        <Row label="Экспозиция">
          <NumberField label="Экспозиция" value={settings.exposure} min={0.2} max={4} step={0.01} onChange={(v) => onSettings({ exposure: v })} />
        </Row>
        {settings.toneMapping === "none" && <p className="text-[10px] text-[#8a8a92]">Без тонмаппинга экспозиция не применяется; яркие области могут обрезаться.</p>}
        <Row label="Свет окруж.">
          <NumberField value={settings.envIntensity} min={0} max={4} step={0.01} onChange={(v) => onSettings({ envIntensity: v })} />
        </Row>
        <Row label="Вращение">
          <Seg<string> value={settings.autoRotate ? "on" : "off"} options={[["off", "Выкл"], ["on", "Авто"]]} onChange={(v) => onSettings({ autoRotate: v === "on" })} />
        </Row>
        <Row label="Искры сцены">
          <Seg<string> label="Искры сцены" value={settings.sceneSparks ? "on" : "off"} options={[["off", "Выкл"], ["on", "Вкл"]]} onChange={(v) => onSettings({ sceneSparks: v === "on" })} />
        </Row>
        {settings.sceneSparks && (
          <>
            <Row label="Количество">
              <NumberField label="Количество искр" value={settings.sparkCount} min={0} max={MAX_SPARK_COUNT} step={10} int onChange={(v) => onSettings({ sparkCount: v })} />
            </Row>
            <Row label="Размер">
              <NumberField label="Размер искр" value={settings.sparkSize} min={SPARK_SIZE_RANGE[0]} max={SPARK_SIZE_RANGE[1]} step={0.05} onChange={(v) => onSettings({ sparkSize: v })} />
            </Row>
            <Row label="Скорость">
              <NumberField label="Скорость искр" value={settings.sparkSpeed} min={SPARK_SPEED_RANGE[0]} max={SPARK_SPEED_RANGE[1]} step={0.1} onChange={(v) => onSettings({ sparkSpeed: v })} />
            </Row>
          </>
        )}
        <Row label="Дым сцены">
          <Seg<string> label="Дым сцены" value={settings.sceneSmoke ? "on" : "off"} options={[["off", "Выкл"], ["on", "Вкл"]]} onChange={(v) => onSettings({ sceneSmoke: v === "on" })} />
        </Row>
        {settings.sceneSmoke && (
          <>
            <Row label="Плотность">
              <NumberField label="Плотность дыма" value={settings.smokeDensity} min={SMOKE_DENSITY_RANGE[0]} max={SMOKE_DENSITY_RANGE[1]} step={0.05} onChange={(v) => onSettings({ smokeDensity: v })} />
            </Row>
            <Row label="Скорость">
              <NumberField label="Скорость дыма" value={settings.smokeSpeed} min={SMOKE_SPEED_RANGE[0]} max={SMOKE_SPEED_RANGE[1]} step={0.1} onChange={(v) => onSettings({ smokeSpeed: v })} />
            </Row>
          </>
        )}
        <Row label="Ореол">
          <Seg<string> label="Ореол" value={settings.sceneBloom ? "on" : "off"} options={[["off", "Выкл"], ["on", "Вкл"]]} onChange={(v) => onSettings({ sceneBloom: v === "on" })} />
        </Row>
        {settings.sceneBloom && (
          <Row label="Сила ореола">
            <NumberField label="Сила ореола" value={settings.bloomStrength} min={BLOOM_STRENGTH_RANGE[0]} max={BLOOM_STRENGTH_RANGE[1]} step={0.05} onChange={(v) => onSettings({ bloomStrength: v })} />
          </Row>
        )}
        {(settings.sceneSparks || settings.sceneSmoke || settings.sceneBloom) && <p className="text-[10px] text-[#8a8a92]">Эффекты вида видны в рендере PNG, но не входят в карты и JSON материала.</p>}
        {settings.sceneBloom && <p className="text-[10px] text-[#8a8a92]">Ореол увеличивает нагрузку на GPU.</p>}
        {(isAnimated(doc) || settings.sceneSparks || settings.sceneSmoke) && (
          <Row label="Анимация">
            <Seg<string> label="Анимация" value={settings.playing ? "on" : "off"} options={[["off", "Пауза"], ["on", "▶"]]} onChange={(v) => onSettings({ playing: v === "on" })} />
          </Row>
        )}
      </Section>

      {groups.map((g) => (
        <Section key={g} title={g} open={g === "Поверхность" || g === "Объём"}>
          {PHYS_DEFS.filter((d) => d.group === g).map((d) => (
            <Row key={d.key} label={d.label}>
              {d.type === "float" ? (
                <NumberField value={doc.phys[d.key] as number} min={d.min} max={d.max} step={d.step} onChange={(v) => onEdit((x) => void ((x.phys as unknown as Record<string, number>)[d.key] = v), "phys." + d.key)} />
              ) : (
                <ColorField value={doc.phys[d.key] as string} onChange={(v) => onEdit((x) => void ((x.phys as unknown as Record<string, string>)[d.key] = v), "phys." + d.key)} />
              )}
            </Row>
          ))}
        </Section>
      ))}

      <Section title="Экспорт">
        <Row label="Размер карт">
          <Seg<number> value={exportSize} options={[[512, "512"], [1024, "1K"], [2048, "2K"]]} onChange={setExportSize} />
        </Row>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button className="btn" disabled={!!exportProgress} onClick={onExportZip}>Карты PNG (zip)</button>
          <button className="btn" onClick={onScreenshot}>Рендер PNG</button>
          <button className="btn" onClick={onExportJson}>JSON файл</button>
          <button className="btn" onClick={onCopyJson}>Копировать JSON</button>
        </div>
        <div className="space-y-1 text-[11px] text-[#c4c4c8]" aria-label="Экспорт карт">
          <div role="status" aria-live="polite" aria-atomic="true">{exportProgress ? exportProgressText(exportProgress) : ""}</div>
          {exportProgress?.stage === "maps" && (
            <progress className="h-1.5 w-full accent-[#d8d8db]" aria-label="Готовность карт PNG" value={exportProgress.completed} max={exportProgress.total} />
          )}
        </div>
      </Section>
    </div>
  );
}
