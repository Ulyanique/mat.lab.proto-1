import JSZip from "jszip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NODE_DEFS, cloneDoc, getPresets, makeRng, varyDoc, type MaterialDoc } from "@/lib/matgen";
import { DEFAULT_VIEW, type BakeInfo, type Viewport, type ViewSettings } from "@/viewport/Viewport";
import { restoreCurrentDocument, restoreUserLibrary, restoreViewSettings } from "@/app/restoreState";
import { createHistory } from "@/app/history";
import { readText } from "@/app/persist";
import { StorageGuard, type StorageLock } from "@/app/storageGuard";
import { EMPTY_SAVE_FAILURES, recordSaveResult, saveFailureLabels, type SaveArea, type SaveFailures } from "@/app/storageStatus";
import { PendingSave } from "@/app/pendingSave";
import { download, slug } from "@/app/filename";
import { mapProgress, type ExportProgress } from "@/app/exportProgress";
import { prepareImport, type PreparedImport } from "@/app/importMaterial";
import { readImportFile } from "@/app/importLimits";
import GraphEditor from "@/ui/GraphEditor";
import { Inspector, Library } from "@/ui/panels";
import ViewportPanel from "@/ui/ViewportPanel";
import ImportReview from "@/ui/ImportReview";

const LS_DOC = "procmat.doc.v1";
const LS_USER = "procmat.user.v1";
const LS_VIEW = "procmat.view.v1";
const STORAGE_KEYS = { document: LS_DOC, library: LS_USER, view: LS_VIEW } as const;
const STORAGE_LABELS = { document: "текущий материал", library: "библиотека «Мои»", view: "настройки вида" } as const;

function parseStoredJSON(text: string | null): unknown {
  if (text === null) return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
}

export default function App() {
  const presets = useMemo(() => getPresets(), []);
  const [initialReads] = useState(() => ({ document: readText(LS_DOC), library: readText(LS_USER), view: readText(LS_VIEW) }));
  const [guards] = useState(() => ({
    document: new StorageGuard(LS_DOC, initialReads.document),
    library: new StorageGuard(LS_USER, initialReads.library),
    view: new StorageGuard(LS_VIEW, initialReads.view),
  }));
  const [locks, setLocks] = useState<Record<SaveArea, StorageLock | null>>(() => ({
    document: guards.document.reason, library: guards.library.reason, view: guards.view.reason,
  }));
  // Ошибка чтения или внешний конфликт блокирует запись ключа до перезагрузки.
  const [readChecks, setReadChecks] = useState(initialReads);
  const [restoredDoc] = useState(() => {
    const text = initialReads.document.ok ? initialReads.document.value : null;
    return {
      ...restoreCurrentDocument(text, cloneDoc(presets.find((p) => p.id === "wood_oak") ?? presets[0])),
      hadSaved: !initialReads.document.ok || text !== null,
    };
  });
  const initial = restoredDoc.doc;
  const [doc, setDoc] = useState<MaterialDoc>(initial);
  const initialDoc = useRef(doc);
  const documentChanged = useRef(false);
  const [documentRecovery, setDocumentRecovery] = useState(restoredDoc.recovery);
  const docRef = useRef(doc);
  const hist = useRef(createHistory<MaterialDoc>());
  // кнопки undo/redo читают состояние истории через state (не через ref в рендере)
  const [histState, setHistState] = useState({ canUndo: false, canRedo: false });
  const syncHist = useCallback(
    () => setHistState({ canUndo: hist.current.canUndo(), canRedo: hist.current.canRedo() }),
    [],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; out: string; kind: "float" | "color" | "uv" } | null>(null);
  const [settings, setSettings] = useState<ViewSettings>(() => restoreViewSettings(parseStoredJSON(initialReads.view.ok ? initialReads.view.value : null), DEFAULT_VIEW));
  const initialSettings = useRef(settings);
  const [restoredUser] = useState(() => restoreUserLibrary(initialReads.library.ok ? initialReads.library.value : null));
  const [user, setUser] = useState<MaterialDoc[]>(restoredUser.docs);
  const [recoveryData, setRecoveryData] = useState(restoredUser.recovery);
  // Не перезаписывать исходную библиотеку при открытии: повреждённые записи могут понадобиться для восстановления.
  const initialUser = useRef(user);
  const [info, setInfo] = useState<BakeInfo>({ ms: 0, error: null });
  const [exportSize, setExportSize] = useState(2048);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const exporting = useRef(false);
  const [toast, setToast] = useState("");
  const [saveFailures, setSaveFailures] = useState<SaveFailures>({ ...EMPTY_SAVE_FAILURES });
  const [pendingDoc] = useState(() => new PendingSave<MaterialDoc>());
  const lastSavedDoc = useRef<MaterialDoc | null>(null);
  const [pendingImport, setPendingImport] = useState<PreparedImport | null>(null);
  const [split, setSplit] = useState(0.55);
  const vp = useRef<Viewport | null>(null);
  // RNG создалится лениво при первом действии (не в рендере — правило чистоты React)
  const rngRef = useRef<ReturnType<typeof makeRng> | null>(null);
  const rng = useCallback(() => (rngRef.current ??= makeRng((Math.random() * 2 ** 32) >>> 0)), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const say = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((t) => (t === m ? "" : t)), 2200);
  }, []);

  // Отмечаем правку синхронно в обработчике: событие ухода может прийти до React effect.
  const queueDocument = useCallback((next: MaterialDoc) => {
    documentChanged.current = true;
    docRef.current = next;
    pendingDoc.stage(next);
    setDoc(next);
  }, [pendingDoc]);

  const commit = useCallback((next: MaterialDoc, key?: string) => {
    hist.current.push(docRef.current, key);
    setHistState({ canUndo: true, canRedo: false });
    queueDocument(next);
  }, [queueDocument]);

  const edit = useCallback(
    (fn: (d: MaterialDoc) => void, key?: string) => {
      const next = cloneDoc(docRef.current);
      fn(next);
      commit(next, key);
    },
    [commit],
  );

  const undo = useCallback(() => {
    const prev = hist.current.undo(docRef.current);
    if (!prev) return;
    queueDocument(prev);
    syncHist();
  }, [queueDocument, syncHist]);
  const redo = useCallback(() => {
    const next = hist.current.redo(docRef.current);
    if (!next) return;
    queueDocument(next);
    syncHist();
  }, [queueDocument, syncHist]);

  const [baseId, setBaseId] = useState(initial.id);
  const loadMaterial = useCallback(
    (d: MaterialDoc, vary = false) => {
      const next = vary ? varyDoc(d, rng(), 1) : cloneDoc(d);
      setBaseId(d.id);
      setSelected(null);
      setPreview(null);
      commit(next);
    },
    [commit, rng],
  );
  const variation = useCallback(() => {
    const next = varyDoc(docRef.current, rng(), 1);
    commit(next);
  }, [commit, rng]);
  const randomMaterial = useCallback(() => {
    const pool = presets.filter((p) => p.id !== docRef.current.id);
    loadMaterial(pool[Math.floor(rng().next() * pool.length)], true);
  }, [presets, loadMaterial, rng]);

  // hotkeys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (!mod && e.key.toLowerCase() === "v") variation();
      else if (!mod && e.key.toLowerCase() === "r") randomMaterial();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, variation, randomMaterial]);

  // Ошибка каждого ключа отслеживается независимо и не скрывается успехом других ключей.
  const persist = useCallback((area: SaveArea, value: unknown): boolean => {
    const guard = guards[area];
    const saved = guard.save(value);
    if (guard.reason) setLocks((previous) => previous[area] === guard.reason ? previous : { ...previous, [area]: guard.reason });
    setSaveFailures((previous) => recordSaveResult(previous, area, saved));
    return saved;
  }, [guards]);
  const persistDocument = useCallback((value: MaterialDoc): boolean => {
    const saved = persist("document", value);
    if (saved) {
      lastSavedDoc.current = value;
      pendingDoc.markSaved(value);
    }
    return saved;
  }, [pendingDoc, persist]);
  const flushDocument = useCallback(() => pendingDoc.flush(persistDocument), [pendingDoc, persistDocument]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      try { if (event.storageArea !== window.localStorage) return; } catch { return; }
      for (const area of Object.keys(STORAGE_KEYS) as SaveArea[]) {
        if (event.key !== null && event.key !== STORAGE_KEYS[area]) continue;
        const reason = guards[area].observe(event.key === null ? null : event.newValue);
        if (reason) setLocks((previous) => previous[area] === reason ? previous : { ...previous, [area]: reason });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [guards]);

  // persistence (ошибки квоты не должны ронять приложение)
  useEffect(() => {
    // Существующая строка не перезаписывается при открытии, даже если закрыть предупреждение.
    if (restoredDoc.hadSaved && !documentChanged.current) {
      if (doc === initialDoc.current) return;
      documentChanged.current = true;
    }
    if (lastSavedDoc.current === doc) {
      pendingDoc.markSaved(doc);
      return;
    }
    pendingDoc.stage(doc);
    const t = setTimeout(flushDocument, 500);
    return () => clearTimeout(t);
  }, [doc, restoredDoc.hadSaved, pendingDoc, flushDocument]);
  useEffect(() => {
    if (user !== initialUser.current) persist("library", user);
  }, [user, persist]);
  // Результат внешней записи необходим для предупреждения об ошибке квоты/доступа.
  useEffect(() => {
    if (initialReads.view.ok || settings !== initialSettings.current) persist("view", settings);
  }, [settings, persist, initialReads]);

  useEffect(() => {
    const onHidden = () => { if (document.visibilityState === "hidden") flushDocument(); };
    const onPageHide = () => { flushDocument(); };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!flushDocument()) {
        // Браузер может проигнорировать запрос диалога (например, без взаимодействия пользователя).
        event.preventDefault();
        event.returnValue = "";
      }
    };
    // Подписка существует лишь пока запись ожидает сохранения — не блокируем bfcache постоянно.
    const unsubscribe = pendingDoc.subscribe((pending) => {
      if (pending) window.addEventListener("beforeunload", onBeforeUnload);
      else window.removeEventListener("beforeunload", onBeforeUnload);
    });
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [pendingDoc, flushDocument]);

  // сигнатура содержимого (без позиций нод) — чтобы не перезапекать при перемещении
  const sig = useMemo(() => JSON.stringify([doc.phys, doc.nodes.map((n) => [n.id, n.type, n.params, n.inputs])]), [doc]);

  const onSettings = useCallback((p: Partial<ViewSettings>) => setSettings((s) => ({ ...s, ...p })), []);

  const onPreview = useCallback(
    (id: string | null, out?: string) => {
      if (!id) {
        setPreview(null);
        setSettings((s) => (s.view === "node" ? { ...s, view: "final" } : s));
        return;
      }
      const n = docRef.current.nodes.find((x) => x.id === id);
      const d = n && NODE_DEFS[n.type];
      const o = d?.outputs.find((x) => x.name === out) ?? d?.outputs[0];
      setPreview({ id, out: o?.name ?? "", kind: o?.kind ?? "float" });
      setSettings((s) => ({ ...s, view: "node" }));
    },
    [],
  );

  // ---- действия ----
  const saveUser = () => {
    const cur = docRef.current;
    if (user.some((u) => u.id === cur.id)) {
      // уже сохранён — обновляем на месте, без дубликатов
      const updated = cloneDoc(cur);
      updated.category = "Мои";
      setUser((u) => u.map((x) => (x.id === cur.id ? updated : x)));
      say("Обновлено в «Мои»");
      return;
    }
    const c = cloneDoc(cur);
    c.id = "user_" + Date.now().toString(36);
    c.category = "Мои";
    setUser((u) => [c, ...u]);
    // синхронизируем живой документ, чтобы следующее сохранение обновляло ту же запись
    setBaseId(c.id);
    queueDocument({ ...cur, id: c.id, category: "Мои" });
    say("Добавлено в «Мои»");
  };
  const exportJson = () => {
    download(new Blob([JSON.stringify(docRef.current, null, 2)], { type: "application/json" }), `${slug(docRef.current.name)}.procmat.json`);
  };
  const exportLibrary = () => {
    download(new Blob([JSON.stringify([...user, ...presets], null, 2)], { type: "application/json" }), "procmat-library.json");
  };
  const copyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(docRef.current, null, 2));
    say("JSON скопирован");
  };
  const applyImport = (prepared: PreparedImport) => {
    if (prepared.isLibrary) {
      const seen = new Set<string>();
      const fresh = prepared.docs.filter((d) => {
        if (presets.some((p) => p.id === d.id) || seen.has(d.id)) return false;
        seen.add(d.id);
        return true;
      }).map((d) => ({ ...d, category: d.category || "Мои" }));
      if (fresh.length) setUser((u) => [...fresh, ...u.filter((x) => !seen.has(x.id))]);
      if (prepared.docs[0]) loadMaterial(prepared.docs[0]);
      say(`Импортировано материалов: ${prepared.docs.length}`);
    } else {
      loadMaterial(prepared.docs[0]);
      say("Материал загружен");
    }
  };
  const importText = (text: string) => {
    try {
      const prepared = prepareImport(text, new Set(presets.map((p) => p.id)), new Set(user.map((u) => u.id)));
      if (prepared.warningCount) setPendingImport(prepared);
      else applyImport(prepared);
    } catch (e) {
      say("Ошибка импорта: " + (e instanceof Error ? e.message : String(e)));
    }
  };
  const exportZip = async () => {
    const viewport = vp.current;
    if (!viewport || exporting.current) return;
    exporting.current = true;
    const size = exportSize;
    setExportProgress({ stage: "baking" });
    try {
      const d = cloneDoc(docRef.current);
      await new Promise((r) => setTimeout(r, 30));
      const files = await viewport.exportMaps(size, d, (progress) => setExportProgress(mapProgress(progress)));
      setExportProgress({ stage: "zip", total: files.length });
      const zip = new JSZip();
      files.forEach((f) => zip.file(f.name, f.blob));
      zip.file("material.procmat.json", JSON.stringify(d, null, 2));
      download(await zip.generateAsync({ type: "blob" }), `${slug(d.name)}_${size}.zip`);
      say("Экспорт ZIP завершён");
    } catch (e) {
      say("Ошибка экспорта: " + (e as Error).message);
    } finally {
      exporting.current = false;
      setExportProgress(null);
    }
  };
  const screenshot = async () => {
    if (!vp.current) return;
    download(await vp.current.screenshot(), `${slug(docRef.current.name)}_render.png`);
  };

  const dragSplit = useRef<{ y: number; s: number; h: number } | null>(null);
  const failedAreas = saveFailureLabels(saveFailures);
  const unreadAreas = (Object.keys(STORAGE_KEYS) as SaveArea[]).filter((area) => !initialReads[area].ok);
  const changedAreas = (Object.keys(STORAGE_KEYS) as SaveArea[]).filter((area) => initialReads[area].ok && locks[area] !== null);
  const downloadStored = (area: SaveArea) => {
    const result = readText(STORAGE_KEYS[area]);
    if (!result.ok) { say("Не удалось прочитать сохранённую версию"); return; }
    if (result.value === null) { say("Сохранённая запись отсутствует"); return; }
    download(new Blob([result.value], { type: "application/json" }), `procmat-${area}-stored.json`);
  };
  const retryReads = () => {
    const next = { ...readChecks };
    for (const area of unreadAreas) next[area] = readText(STORAGE_KEYS[area]);
    setReadChecks(next);
  };
  const retryFailedSaves = () => {
    // Не трогаем другие ключи: там могут оставаться повреждённые исходные записи.
    if (saveFailures.document) persistDocument(doc);
    if (saveFailures.library) persist("library", user);
    if (saveFailures.view) persist("view", settings);
  };

  return (
    <div className="grid h-full" style={{ gridTemplateRows: "44px 1fr", gridTemplateColumns: "224px 1fr 268px" }}>
      {pendingImport && (
        <ImportReview report={pendingImport} onCancel={() => setPendingImport(null)} onConfirm={() => { applyImport(pendingImport); setPendingImport(null); }} />
      )}
      {(documentRecovery !== null || recoveryData !== null || failedAreas.length > 0 || unreadAreas.length > 0 || changedAreas.length > 0) && (
        <div className="fixed bottom-4 right-4 z-50 flex max-h-[calc(100vh-32px)] w-[min(360px,calc(100vw-32px))] flex-col gap-2 overflow-y-auto">
          {changedAreas.length > 0 && (
            <div role="alert" className="rounded border border-[#df776a] bg-[#2a1d1b] p-3 text-[12px] text-[#ffdfd9] shadow-xl">
              <p>Сохранённые данные изменились в другой вкладке или не удалось проверить их перед записью. Запись этих разделов заблокирована до перезагрузки, чтобы не затереть данные. Текущая вкладка не обновляется автоматически.</p>
              <ul className="mt-2">{changedAreas.map((area) => <li key={area}>{STORAGE_LABELS[area]} ({locks[area] === "conflict" ? "изменена сохранённая версия" : "ошибка чтения"}) <button className="btn" onClick={() => downloadStored(area)}>Скачать сохранённую версию</button></li>)}</ul>
              <p className="mt-2">Перед перезагрузкой скачайте текущий материал и «Мои» — несохранённые изменения будут потеряны. Настройки вида скачать нельзя. Неизменённые разделы продолжают сохраняться.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn" onClick={() => download(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `${slug(doc.name)}.procmat.json`)}>Скачать текущий материал</button>
                <button className="btn" onClick={() => download(new Blob([JSON.stringify(user, null, 2)], { type: "application/json" }), "procmat-my-library.json")}>Скачать текущие «Мои»</button>
              </div>
            </div>
          )}
          {unreadAreas.length > 0 && (
            <div role="alert" className="rounded border border-[#df776a] bg-[#2a1d1b] p-3 text-[12px] text-[#ffdfd9] shadow-xl">
              <p>Не удалось прочитать при запуске: {unreadAreas.map((area) => STORAGE_LABELS[area]).join(", ")}. Запись этих разделов заблокирована до перезагрузки, чтобы не затереть исходные данные. Показаны временные значения.</p>
              <p className="mt-2">Проверьте доступ и скачайте нужные копии. Перед перезагрузкой сохраните текущие материал и «Мои» в файлы: несохранённые изменения в этой вкладке будут потеряны, настройки вида скачать нельзя.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn" onClick={retryReads}>Проверить доступ к данным</button>
                <button className="btn" onClick={() => download(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `${slug(doc.name)}.procmat.json`)}>Скачать текущий материал</button>
                <button className="btn" onClick={() => download(new Blob([JSON.stringify(user, null, 2)], { type: "application/json" }), "procmat-my-library.json")}>Скачать текущие «Мои»</button>
              </div>
              <ul className="mt-2">
                {unreadAreas.map((area) => {
                  const result = readChecks[area];
                  return <li key={area}>{STORAGE_LABELS[area]}: {!result.ok ? "доступа нет" : result.value === null ? "запись отсутствует" : <button className="btn" onClick={() => download(new Blob([result.value!], { type: "application/json" }), `procmat-${area}-original.json`)}>Скачать исходные данные</button>}</li>;
                })}
              </ul>
            </div>
          )}
          {failedAreas.length > 0 && (
            <div role="alert" className="rounded border border-[#df776a] bg-[#2a1d1b] p-3 text-[12px] text-[#ffdfd9] shadow-xl">
              <p>Браузер не сохранил: {failedAreas.join(", ")}. Данные доступны только в этой вкладке и могут пропасть при закрытии. Скачайте копию или повторите сохранение после освобождения места / разрешения доступа. Разделы с ошибкой чтения или внешним изменением останутся заблокированы до перезагрузки.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {saveFailures.document && <button className="btn" onClick={() => download(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `${slug(doc.name)}.procmat.json`)}>Скачать текущий материал</button>}
                {saveFailures.library && <button className="btn" onClick={() => download(new Blob([JSON.stringify(user, null, 2)], { type: "application/json" }), "procmat-my-library.json")}>Скачать «Мои»</button>}
                <button className="btn" onClick={retryFailedSaves}>Повторить сохранение</button>
              </div>
            </div>
          )}
          {documentRecovery !== null && (
            <div role="alert" className="rounded border border-[#9f7444] bg-[#25201a] p-3 text-[12px] text-[#f3e4c9] shadow-xl">
              <p>Сохранённый материал исправлен или недоступен. Изменение материала или выбор другого заменит исходную запись; сначала можно скачать её для восстановления.</p>
              <div className="mt-2 flex gap-2">
                <button className="btn" onClick={() => download(new Blob([documentRecovery], { type: "application/json" }), "procmat-document-recovery.json")}>Скачать исходный материал</button>
                <button className="btn" aria-label="Закрыть предупреждение о материале" onClick={() => setDocumentRecovery(null)}>Закрыть</button>
              </div>
            </div>
          )}
          {recoveryData !== null && (
            <div role="alert" className="rounded border border-[#9f7444] bg-[#25201a] p-3 text-[12px] text-[#f3e4c9] shadow-xl">
              <p>Часть сохранённой библиотеки исправлена или недоступна. Изменение «Мои» заменит исходную запись; сначала можно скачать её для восстановления.</p>
              <div className="mt-2 flex gap-2">
                <button className="btn" onClick={() => download(new Blob([recoveryData], { type: "application/json" }), "procmat-library-recovery.json")}>Скачать исходные данные</button>
                <button className="btn" aria-label="Закрыть предупреждение о библиотеке" onClick={() => setRecoveryData(null)}>Закрыть</button>
              </div>
            </div>
          )}
        </div>
      )}
      {/* HEADER */}
      <header className="col-span-3 flex items-center gap-2 border-b border-[#26262a] bg-[#131315] px-3">
        <div className="mr-2 flex items-baseline gap-2">
          <span className="text-[13px] font-bold tracking-[0.28em] text-white">PROCMAT</span>
          <span className="text-[10px] text-[#55555c]">procedural materials</span>
        </div>
        <button className="btn" onClick={undo} disabled={!histState.canUndo} title="Ctrl+Z">↶</button>
        <button className="btn" onClick={redo} disabled={!histState.canRedo} title="Ctrl+Shift+Z">↷</button>
        <div className="mx-1 h-5 w-px bg-[#26262a]" />
        <button className="btn primary" onClick={variation} title="V — новая вариация текущего материала">Вариация</button>
        <button className="btn primary" onClick={randomMaterial} title="R — случайный материал со случайной вариацией">Случайный материал</button>
        <div className="mx-1 h-5 w-px bg-[#26262a]" />
        <button className="btn" onClick={saveUser}>В «Мои»</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Импорт JSON</button>
        <button
          className="btn"
          onClick={async () => importText(await navigator.clipboard.readText().catch(() => ""))}
          title="Вставить материал из буфера обмена"
        >
          Из буфера
        </button>
        <button className="btn" onClick={exportLibrary} title="Скачать всю библиотеку одним JSON">Библиотека JSON</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const input = e.currentTarget;
            const f = input.files?.[0];
            try {
              if (f) importText(await readImportFile(f));
            } catch (error) {
              say("Ошибка импорта: " + (error instanceof Error ? error.message : String(error)));
            } finally {
              input.value = "";
            }
          }}
        />
        <div className="ml-auto flex min-w-0 items-center gap-3 text-[10px] text-[#8a8a92]">
          <span role="status" aria-live="polite" aria-atomic="true" className="text-white">{toast}</span>
          {info.error ? (
            <span className="max-w-[420px] truncate text-[#ff7b72]" title={info.error}>
              Ошибка шейдера: {info.error.split("\n")[0]}
            </span>
          ) : (
            <span className="tabular-nums">
              bake {info.ms.toFixed(1)} мс · {settings.resolution}² · {doc.nodes.length} нод
            </span>
          )}
        </div>
      </header>

      {/* LIBRARY */}
      <aside className="min-h-0 border-r border-[#26262a] bg-[#131315]">
        <Library presets={presets} user={user} currentId={baseId} onPick={(d) => loadMaterial(d)} onDeleteUser={(id) => setUser((u) => u.filter((x) => x.id !== id))} />
      </aside>

      {/* CENTER */}
      <main
        className="relative flex min-h-0 min-w-0 flex-col"
        onPointerMove={(e) => {
          const d = dragSplit.current;
          if (!d) return;
          setSplit(Math.min(0.85, Math.max(0.2, d.s + (e.clientY - d.y) / d.h)));
        }}
        onPointerUp={() => (dragSplit.current = null)}
      >
        <div style={{ height: `${split * 100}%` }} className="min-h-0">
          <ViewportPanel
            doc={doc}
            sig={sig}
            settings={settings}
            onSettings={onSettings}
            preview={preview}
            onReady={(v) => (vp.current = v)}
            onBake={setInfo}
          />
        </div>
        <div
          className="z-10 h-[5px] shrink-0 cursor-row-resize border-y border-[#26262a] bg-[#131315] hover:bg-[#2a2a2e]"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragSplit.current = { y: e.clientY, s: split, h: (e.currentTarget.parentElement as HTMLElement).clientHeight };
          }}
        />
        <div className="min-h-0 flex-1">
          <GraphEditor doc={doc} selected={selected} previewId={preview?.id ?? null} onSelect={setSelected} onEdit={edit} onPreview={onPreview} onError={say} />
        </div>
      </main>

      {/* INSPECTOR */}
      <aside className="min-h-0 border-l border-[#26262a] bg-[#131315]">
        <Inspector
          doc={doc}
          onEdit={edit}
          settings={settings}
          onSettings={onSettings}
          exportSize={exportSize}
          setExportSize={setExportSize}
          onExportZip={exportZip}
          onExportJson={exportJson}
          onCopyJson={copyJson}
          onScreenshot={screenshot}
          exportProgress={exportProgress}
        />
      </aside>
    </div>
  );
}
