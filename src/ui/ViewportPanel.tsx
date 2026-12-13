import { useEffect, useRef } from "react";
import type { MaterialDoc } from "@/lib/matgen";
import { Viewport, type BakeInfo, type Shape, type ViewMode, type ViewSettings } from "@/viewport/Viewport";

const SHAPES: [Shape, string][] = [["sphere", "Шар"], ["cube", "Куб"], ["cylinder", "Цилиндр"], ["torus", "Тор"], ["knot", "Узел"], ["plane", "Плоскость"]];
const VIEWS: [ViewMode, string][] = [
  ["final", "Итог"], ["color", "Цвет"], ["normal", "Нормаль"], ["roughness", "Rough"], ["metalness", "Metal"],
  ["ao", "AO"], ["height", "Высота"], ["emission", "Эмиссия"], ["transmission", "Transm."], ["node", "Нода"],
];

interface Props {
  doc: MaterialDoc;
  sig: string;
  settings: ViewSettings;
  onSettings: (p: Partial<ViewSettings>) => void;
  preview: { id: string; out: string; kind: "float" | "color" | "uv" } | null;
  onReady: (v: Viewport | null) => void;
  onBake: (i: BakeInfo) => void;
}

export default function ViewportPanel({ doc, sig, settings, onSettings, preview, onReady, onBake }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const vp = useRef<Viewport | null>(null);
  const onBakeRef = useRef(onBake);
  const docRef = useRef(doc);
  const setRef = useRef(settings);
  // «latest value» ref'ы: обновляем после коммита (читаются внутри effect'ов/событий)
  useEffect(() => {
    onBakeRef.current = onBake;
  });
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    setRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const v = new Viewport(host.current!);
    v.onBake = (i) => onBakeRef.current(i);
    v.set(setRef.current);
    v.setDoc(docRef.current);
    vp.current = v;
    onReady(v);
    return () => {
      onReady(null);
      v.dispose();
      vp.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    vp.current?.setDoc(docRef.current);
  }, [sig]);
  useEffect(() => {
    vp.current?.set(settings);
  }, [settings]);
  useEffect(() => {
    vp.current?.setPreviewNode(preview?.id ?? null, preview?.out ?? "", preview?.kind ?? "float");
  }, [preview]);

  return (
    <div className="relative h-full w-full bg-[#0e0e10]">
      <div ref={host} className="absolute inset-0" />
      <div className="absolute left-2 right-2 top-2 flex justify-center">
        <div className="seg w-auto bg-[#131315]/90 backdrop-blur-sm">
          {VIEWS.map(([k, l]) => (
            <button key={k} className={settings.view === k ? "on" : ""} style={{ padding: "0 8px" }} onClick={() => onSettings({ view: k })}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="absolute bottom-2 left-2 right-2 flex justify-center">
        <div className="seg w-auto bg-[#131315]/90 backdrop-blur-sm">
          {SHAPES.map(([k, l]) => (
            <button key={k} className={settings.shape === k ? "on" : ""} style={{ padding: "0 10px" }} onClick={() => onSettings({ shape: k })}>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
