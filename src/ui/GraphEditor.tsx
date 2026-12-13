import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NODE_DEFS, NODE_LIST, addNode, autoLayout, canConnect, connect, disconnect, duplicateNode, removeNode,
  type MaterialDoc, type NodeInstance, type ParamDef, type RampStop, type SocketKind,
} from "@/lib/matgen";
import { HEADER_H, PAD, ROW_H, inputY, nodeHeight, nodeWidth, outputY, paramRowH } from "@/lib/matgen/layout";
import { ColorField, NumberField, RampEditor, Select, Toggle } from "./controls";

const KIND_COLOR: Record<SocketKind, string> = { float: "#a4a4ac", color: "#e0b84a", uv: "#6c93e0" };

interface Props {
  doc: MaterialDoc;
  selected: string | null;
  previewId: string | null;
  onSelect: (id: string | null) => void;
  onEdit: (fn: (d: MaterialDoc) => void, key?: string) => void;
  onPreview: (id: string | null, out?: string) => void;
  /** показать причину отказа (например, при попытке создать цикл) */
  onError?: (msg: string) => void;
}

type View = { x: number; y: number; k: number };
type LinkDrag =
  | { kind: "fromOut"; node: string; out: string; x: number; y: number }
  | { kind: "fromIn"; node: string; input: string; x: number; y: number };

export default function GraphEditor({ doc, selected, previewId, onSelect, onEdit, onPreview, onError }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 20, y: 20, k: 0.85 });
  const viewRef = useRef(view);
  const [link, setLink] = useState<LinkDrag | null>(null);
  const linkRef = useRef<LinkDrag | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; gx: number; gy: number } | null>(null);
  const pan = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; nx: number; ny: number } | null>(null);
  const docRef = useRef(doc);
  const errRef = useRef(onError);
  // «latest value» ref'ы: обновляем после коммита, читаем в обработчиках
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  useEffect(() => {
    linkRef.current = link;
  }, [link]);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    errRef.current = onError;
  }, [onError]);

  const nodeMap = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);

  const toGraph = (cx: number, cy: number) => {
    const r = root.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k };
  };

  const fit = useCallback(() => {
    const el = root.current;
    const d = docRef.current;
    if (!el || !d.nodes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of d.nodes) {
      x0 = Math.min(x0, n.x ?? 0); y0 = Math.min(y0, n.y ?? 0);
      x1 = Math.max(x1, (n.x ?? 0) + nodeWidth(n)); y1 = Math.max(y1, (n.y ?? 0) + nodeHeight(n));
    }
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.min(1.1, Math.max(0.2, Math.min((w - 60) / (x1 - x0), (h - 60) / (y1 - y0))));
    setView({ k, x: (w - (x1 - x0) * k) / 2 - x0 * k, y: Math.max(30, (h - (y1 - y0) * k) / 2) - y0 * k });
  }, []);

  useEffect(() => {
    const t = setTimeout(fit, 30);
    return () => clearTimeout(t);
  }, [doc.id, fit]);

  // wheel zoom (non-passive)
  useEffect(() => {
    const el = root.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const f = Math.exp(-e.deltaY * 0.0012);
      const k = Math.min(2.2, Math.max(0.2, v.k * f));
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      setView({ k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // link dragging
  const linkActive = !!link;
  useEffect(() => {
    if (!linkActive) return;
    const move = (e: PointerEvent) => {
      const p = toGraph(e.clientX, e.clientY);
      setLink((l) => (l ? { ...l, x: p.x, y: p.y } : l));
    };
    const up = (e: PointerEvent) => {
      const l = linkRef.current;
      setLink(null);
      if (!l) return;
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest("[data-sock]") as HTMLElement | null;
      if (!el) return;
      const sock = el.dataset.sock, node = el.dataset.node!, name = el.dataset.name!;
      let from: { node: string; out: string } | null = null;
      let to: { node: string; input: string } | null = null;
      if (l.kind === "fromOut" && sock === "in") {
        from = { node: l.node, out: l.out };
        to = { node, input: name };
      } else if (l.kind === "fromIn" && sock === "out") {
        from = { node, out: name };
        to = { node: l.node, input: l.input };
      }
      if (!from || !to) return;
      // проверяем ДО коммита: отказ не создаёт пустой undo-шаг
      const err = canConnect(docRef.current, from, to);
      if (err) {
        errRef.current?.(err);
        return;
      }
      onEdit((d) => void connect(d, from!, to!), "link");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkActive]);

  const outPos = (n: NodeInstance, out: string) => {
    const d = NODE_DEFS[n.type];
    const i = Math.max(0, d.outputs.findIndex((o) => o.name === out));
    return { x: (n.x ?? 0) + nodeWidth(n), y: (n.y ?? 0) + outputY(n, i) };
  };
  const inPos = (n: NodeInstance, input: string) => {
    const d = NODE_DEFS[n.type];
    const i = Math.max(0, d.inputs.findIndex((o) => o.name === input));
    return { x: n.x ?? 0, y: (n.y ?? 0) + inputY(n, i) };
  };

  /** Подсветка при перетаскивании: совместим ли сокет с тянемой связью. */
  const sockOk = (nodeId: string, sock: "in" | "out", name: string): boolean => {
    if (!link) return true;
    const targetRole = link.kind === "fromOut" ? "in" : "out";
    // сам перетаскиваемый сокет всегда яркий
    if (sock === (targetRole === "in" ? "out" : "in") && nodeId === link.node && name === (link.kind === "fromOut" ? link.out : link.input)) return true;
    if (sock !== targetRole) return false;
    const from = link.kind === "fromOut" ? { node: link.node, out: link.out } : { node: nodeId, out: name };
    const to = link.kind === "fromOut" ? { node: nodeId, input: name } : { node: link.node, input: link.input };
    // читаем проп doc (не ref) — функция вызывается во время рендера
    return canConnect(doc, from, to) === null;
  };

  const wires = useMemo(() => {
    const out: { key: string; d: string; color: string; to: string; from: string; input: string; sel: boolean }[] = [];
    for (const n of doc.nodes) {
      const d = NODE_DEFS[n.type];
      for (const inp of d.inputs) {
        const l = n.inputs[inp.name];
        if (typeof l !== "object" || !l) continue;
        const src = nodeMap.get(l.node);
        if (!src) continue;
        const sd = NODE_DEFS[src.type];
        const oname = l.out && sd.outputs.some((o) => o.name === l.out) ? l.out : sd.outputs[0]?.name;
        if (!oname) continue;
        const a = outPos(src, oname), b = inPos(n, inp.name);
        const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
        const kind = sd.outputs.find((o) => o.name === oname)!.kind;
        out.push({
          key: `${n.id}.${inp.name}`, d: `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`,
          color: KIND_COLOR[kind], to: n.id, from: src.id, input: inp.name, sel: selected === n.id || selected === src.id,
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.nodes, selected]);

  const tempWire = useMemo(() => {
    if (!link) return null;
    const n = nodeMap.get(link.node);
    if (!n) return null;
    const fixed = link.kind === "fromOut" ? outPos(n, link.out) : inPos(n, link.input);
    const a = link.kind === "fromOut" ? fixed : { x: link.x, y: link.y };
    const b = link.kind === "fromOut" ? { x: link.x, y: link.y } : fixed;
    const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
    return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
  }, [link, nodeMap]);

  const setParam = (id: string, name: string, v: NodeInstance["params"][string]) =>
    onEdit((d) => {
      const n = d.nodes.find((x) => x.id === id);
      if (n) n.params[name] = v;
    }, `${id}.${name}`);
  const setInput = (id: string, name: string, v: number | string) =>
    onEdit((d) => {
      const n = d.nodes.find((x) => x.id === id);
      if (n) n.inputs[name] = v;
    }, `${id}.in.${name}`);

  const renderParam = (n: NodeInstance, p: ParamDef) => {
    const v = n.params[p.name] ?? p.def;
    switch (p.type) {
      case "float":
      case "int":
        return <NumberField value={v as number} min={p.min} max={p.max} step={p.step} int={p.type === "int"} onChange={(x) => setParam(n.id, p.name, x)} />;
      case "enum":
        return <Select value={v as number} options={p.options!} onChange={(x) => setParam(n.id, p.name, x)} />;
      case "bool":
        return <Toggle value={!!v} onChange={(x) => setParam(n.id, p.name, x)} />;
      case "color":
        return <ColorField value={v as string} onChange={(x) => setParam(n.id, p.name, x)} />;
      case "seed":
        return (
          <div className="flex w-full gap-1">
            <NumberField value={v as number} min={0} max={99999} step={1} int bar={false} onChange={(x) => setParam(n.id, p.name, x)} />
            <button className="h-[18px] w-[22px] shrink-0 rounded-[2px] border border-[#34343a] text-[10px] text-[#8a8a92] hover:text-white" title="Новый seed" onPointerDown={(e) => e.stopPropagation()} onClick={() => setParam(n.id, p.name, Math.floor(Math.random() * 99999) + 1)}>
              ⚄
            </button>
          </div>
        );
      case "ramp":
        return <RampEditor stops={v as RampStop[]} onChange={(s) => setParam(n.id, p.name, s)} />;
    }
  };

  const del = (id: string) => {
    onEdit((d) => removeNode(d, id));
    if (selected === id) onSelect(null);
    if (previewId === id) onPreview(null);
  };

  const startNodeDrag = (e: React.PointerEvent, n: NodeInstance) => {
    e.stopPropagation();
    onSelect(n.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: n.id, sx: e.clientX, sy: e.clientY, nx: n.x ?? 0, ny: n.y ?? 0 };
  };
  const moveNodeDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const k = viewRef.current.k;
    const nx = d.nx + (e.clientX - d.sx) / k, ny = d.ny + (e.clientY - d.sy) / k;
    onEdit((doc2) => {
      const n = doc2.nodes.find((x) => x.id === d.id);
      if (n) { n.x = Math.round(nx); n.y = Math.round(ny); }
    }, "move:" + d.id);
  };
  const endNodeDrag = () => {
    drag.current = null;
  };

  const openMenu = (cx: number, cy: number) => {
    const r = root.current!.getBoundingClientRect();
    const g = toGraph(cx, cy);
    setMenu({ x: Math.min(cx - r.left, r.width - 230), y: Math.min(cy - r.top, r.height - 300), gx: g.x, gy: g.y });
  };

  return (
    <div
      ref={root}
      tabIndex={0}
      className="relative h-full w-full overflow-hidden outline-none"
      style={{
        background: "#0e0e10",
        backgroundImage: "radial-gradient(#26262b 1px, transparent 1px)",
        backgroundSize: `${22 * view.k}px ${22 * view.k}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
        touchAction: "none",
      }}
      onPointerDown={(e) => {
        if (menu) setMenu(null);
        (e.currentTarget as HTMLElement).focus({ preventScroll: true });
        if (e.button === 2) return;
        pan.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = pan.current;
        if (!p) return;
        if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 3) p.moved = true;
        setView((v) => ({ ...v, x: p.vx + e.clientX - p.x, y: p.vy + e.clientY - p.y }));
      }}
      onPointerUp={() => {
        if (pan.current && !pan.current.moved) onSelect(null);
        pan.current = null;
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "INPUT" || t.tagName === "SELECT") return;
        if ((e.key === "Delete" || e.key === "Backspace") && selected) del(selected);
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selected) {
          e.preventDefault();
          onEdit((d) => {
            const id = duplicateNode(d, selected);
            if (id) setTimeout(() => onSelect(id), 0);
          });
        } else if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey) fit();
      }}
    >
      <div style={{ position: "absolute", left: 0, top: 0, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: "0 0" }}>
        <svg width={1} height={1} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}>
          {wires.map((w) => (
            <g key={w.key}>
              <path d={w.d} fill="none" stroke={w.color} strokeWidth={w.sel ? 2 : 1.4} opacity={w.sel ? 1 : 0.55} />
              <path d={w.d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: "stroke", cursor: "pointer" }} onDoubleClick={() => onEdit((d) => disconnect(d, { node: w.to, input: w.input }))} />
            </g>
          ))}
          {tempWire && <path d={tempWire} fill="none" stroke="#ffffff" strokeWidth={1.5} strokeDasharray="4 3" />}
        </svg>

        {doc.nodes.map((n) => {
          const def = NODE_DEFS[n.type];
          const w = nodeWidth(n), h = nodeHeight(n);
          const sel = selected === n.id;
          return (
            <div
              key={n.id}
              className="absolute select-none"
              style={{ left: n.x ?? 0, top: n.y ?? 0, width: w, height: h }}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelect(n.id);
              }}
            >
              <div className="absolute inset-0 rounded-[3px]" style={{ background: "#17171a", boxShadow: sel ? "0 0 0 1px #f2f2f3, 0 6px 18px #0009" : "0 0 0 1px #2c2c31, 0 4px 12px #0008" }} />
              <div
                className="relative flex cursor-grab items-center gap-1 rounded-t-[3px] px-2 active:cursor-grabbing"
                style={{ height: HEADER_H, background: n.type === "output" ? "#e8e8ea" : "#202024", color: n.type === "output" ? "#0c0c0d" : "#e6e6e8", borderBottom: "1px solid #2c2c31" }}
                onPointerDown={(e) => startNodeDrag(e, n)}
                onPointerMove={moveNodeDrag}
                onPointerUp={endNodeDrag}
              >
                <span className="truncate text-[11px] font-semibold tracking-wide">{def.label}</span>
                <span className="ml-auto flex items-center gap-0.5">
                  {def.outputs.length > 0 && (
                    <button
                      className="h-[16px] w-[18px] text-[11px] leading-none"
                      style={{ color: previewId === n.id ? "#e0b84a" : "#77777f" }}
                      title="Просмотр ноды (карта в режиме «Нода»)"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onPreview(previewId === n.id ? null : n.id, def.outputs[0].name)}
                    >
                      ◉
                    </button>
                  )}
                  {n.type !== "output" && (
                    <button className="h-[16px] w-[18px] text-[12px] leading-none text-[#77777f] hover:text-white" title="Удалить" onPointerDown={(e) => e.stopPropagation()} onClick={() => del(n.id)}>
                      ×
                    </button>
                  )}
                </span>
              </div>
              <div className="relative" style={{ paddingTop: PAD }}>
                {def.outputs.map((o) => (
                  <div key={o.name} className="relative flex items-center justify-end px-2 text-[11px] text-[#b5b5bb]" style={{ height: ROW_H }}>
                    {o.label}
                    <div
                      className="sock"
                      data-sock="out" data-node={n.id} data-name={o.name}
                      style={{ right: -5, top: (ROW_H - 10) / 2, background: KIND_COLOR[o.kind], opacity: sockOk(n.id, "out", o.name) ? 1 : 0.2 }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const p = toGraph(e.clientX, e.clientY);
                        setLink({ kind: "fromOut", node: n.id, out: o.name, x: p.x, y: p.y });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPreview(n.id, o.name);
                      }}
                      title="Тянуть — связать · клик — просмотр"
                    />
                  </div>
                ))}
                {def.inputs.map((inp) => {
                  const l = n.inputs[inp.name];
                  const connected = typeof l === "object" && l !== null && nodeMap.has(l.node);
                  const val = connected ? undefined : (l ?? inp.def);
                  return (
                    <div key={inp.name} className="relative flex items-center gap-1 px-2 text-[11px] text-[#b5b5bb]" style={{ height: ROW_H }}>
                      <div
                        className="sock"
                        data-sock="in" data-node={n.id} data-name={inp.name}
                        style={{ left: -5, top: (ROW_H - 10) / 2, background: KIND_COLOR[inp.kind], opacity: !sockOk(n.id, "in", inp.name) ? 0.2 : connected ? 1 : 0.8 }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const p = toGraph(e.clientX, e.clientY);
                          if (connected && typeof l === "object") {
                            const src = { node: l.node, out: l.out ?? NODE_DEFS[nodeMap.get(l.node)!.type].outputs[0].name };
                            onEdit((d) => disconnect(d, { node: n.id, input: inp.name }));
                            setLink({ kind: "fromOut", node: src.node, out: src.out, x: p.x, y: p.y });
                          } else setLink({ kind: "fromIn", node: n.id, input: inp.name, x: p.x, y: p.y });
                        }}
                      />
                      <span className="w-[64px] shrink-0 truncate">{inp.label}</span>
                      {!connected && inp.kind === "float" && (
                        <NumberField value={typeof val === "number" ? val : 0} step={0.01} bar={false} onChange={(x) => setInput(n.id, inp.name, x)} />
                      )}
                      {!connected && inp.kind === "color" && <ColorField value={typeof val === "string" ? val : "#808080"} onChange={(x) => setInput(n.id, inp.name, x)} />}
                      {!connected && inp.kind === "uv" && <span className="text-[10px] text-[#55555c]">глобальные UV</span>}
                    </div>
                  );
                })}
                {def.params.map((p) => (
                  <div key={p.name} className="flex items-center gap-1 px-2 text-[11px] text-[#8a8a92]" style={{ height: paramRowH(p.type), paddingTop: p.type === "ramp" ? 6 : 0, alignItems: p.type === "ramp" ? "flex-start" : "center" }}>
                    {p.type !== "ramp" && <span className="w-[64px] shrink-0 truncate" title={p.label}>{p.label}</span>}
                    <div className="min-w-0 flex-1">{renderParam(n, p)}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* toolbar */}
      <div className="absolute left-2 top-2 flex gap-1" onPointerDown={(e) => e.stopPropagation()}>
        <button className="btn" style={{ height: 22, background: "#131315" }} onClick={() => { const r = root.current!.getBoundingClientRect(); openMenu(r.left + 110, r.top + 40); }}>
          + Нода
        </button>
        <button className="btn" style={{ height: 22, background: "#131315" }} onClick={() => { onEdit((d) => autoLayout(d)); setTimeout(fit, 20); }}>
          Выровнять
        </button>
        <button className="btn" style={{ height: 22, background: "#131315" }} onClick={fit}>
          Вписать
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 text-[10px] text-[#55555c]">
        ПКМ — добавить · колесо — масштаб · тянуть сокет — связь · 2× клик по связи — удалить · Del · Ctrl+D · F
      </div>

      {menu && (
        <AddMenu
          x={menu.x} y={menu.y}
          onClose={() => setMenu(null)}
          onPick={(type) => {
            onEdit((d) => {
              const id = addNode(d, type, Math.round(menu.gx), Math.round(menu.gy));
              setTimeout(() => onSelect(id), 0);
            });
            setMenu(null);
          }}
        />
      )}
    </div>
  );
}

function AddMenu({ x, y, onPick, onClose }: { x: number; y: number; onPick: (t: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = NODE_LIST.filter((d) => d.type !== "output" && (d.label.toLowerCase().includes(q.toLowerCase()) || d.type.toLowerCase().includes(q.toLowerCase())));
  const cats = Array.from(new Set(list.map((d) => d.category)));
  return (
    <div className="absolute z-20 w-[220px] rounded-[3px] border border-[#34343a] bg-[#131315] shadow-2xl" style={{ left: Math.max(4, x), top: Math.max(4, y) }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <input
        autoFocus
        placeholder="Поиск ноды…"
        className="h-[26px] w-full border-b border-[#26262a] bg-transparent px-2 text-[12px] outline-none"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && list[0]) onPick(list[0].type);
        }}
      />
      <div className="scroll max-h-[280px] overflow-y-auto py-1">
        {cats.map((c) => (
          <div key={c}>
            <div className="lbl px-2 pb-0.5 pt-1.5">{c}</div>
            {list.filter((d) => d.category === c).map((d) => (
              <button key={d.type} className="block h-[22px] w-full px-3 text-left text-[12px] hover:bg-[#ffffff12]" onClick={() => onPick(d.type)}>
                {d.label}
              </button>
            ))}
          </div>
        ))}
        {!list.length && <div className="px-3 py-2 text-[#55555c]">Ничего не найдено</div>}
      </div>
    </div>
  );
}

