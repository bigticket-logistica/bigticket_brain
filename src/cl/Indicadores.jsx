// Indicadores Operacionales · Brain Chile (maqueta de Control y Gestión, dic-2026)
// NS Operaciones: desde el Maestro (MELI por viaje con su CECO administrativo de la zona del día; Canon por guía de
// DispatchTrack). NS supervisor (ácido) = entregados ÷ cargados · NS transportista = (entregados + justificadas) ÷ cargados.
// Las justificadas de devoluciones son automáticas (las del Maestro). Supervisor = el de su CECO (fuente única).
// Gestión Cliente (04-12-2026): casos con plazo por supervisor (vw_gc_casos_cl, fn_gc_resumen, fn_gc_resumen_zonas); las
// reglas se editan en Mantenedor › Indicadores › Gestión Cliente. Transportista (04-12-2026): fn_tr_indicadores por patente; empresa = suma de sus patentes.
import { Fragment, useEffect, useMemo, useState } from "react";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";
const C = { navy: "#002E5D", naranja: "#FF6600", borde: "#e4e7ec", suave: "#475569", tenue: "#94a3b8", fondo: "#f4f6f9", verde: "#0d8043", verdeT: "#e7f4ec", ambar: "#a16207", ambarT: "#fef3c7", rojo: "#9e3b1b", rojoT: "#faece6" };
async function rpc(fn, body) {
  const r = await fetch(`${CL_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error((j && (j.message || j.hint)) || `Error ${r.status}`);
  return j;
}
// width «auto»: el estilo general del Brain pone los campos a todo el ancho
const inp = { border: `1px solid ${C.borde}`, borderRadius: 8, padding: "7px 10px", fontSize: 13, fontFamily: "inherit", background: "#fff", width: "auto", flex: "0 0 auto" };
const btn = (sec) => ({ border: sec ? `1px solid ${C.borde}` : "none", background: sec ? "#fff" : C.navy, color: sec ? C.navy : "#fff", borderRadius: 10, padding: "8px 14px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" });
const n = (v) => Number(v || 0);
const fmt = (v) => n(v).toLocaleString("es-CL");
const pct = (v) => (v === null || v === undefined ? "—" : `${String(Number(v).toFixed(1)).replace(".", ",")} %`);
const hoyCL = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
const sumarDias = (d, k) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
const colorNs = (v) => (v === null || v === undefined ? C.tenue : v >= 99 ? C.verde : v >= 97 ? C.ambar : C.rojo);
const celda = { padding: "7px 9px", borderBottom: `1px solid ${C.borde}`, fontSize: 12.5 };

export default function IndicadoresCL({ usuario } = {}) {
  const [vista, setVista] = useState("ns");
  return (
    <div className="pg">
      <div className="sec-title">Indicadores Operacionales</div>
      <div className="sec-sub">NS de Operaciones, Gestión de Clientes y Transportistas · datos del Maestro de Operaciones y de la bitácora</div>
      <div style={{ display: "flex", gap: 6, margin: "8px 0 14px", flexWrap: "wrap" }}>
        {[["ns", "NS Operaciones"], ["gc", "Gestión Cliente"], ["tr", "Transportista"]].map(([k, t]) => <button key={k} style={btn(vista !== k)} onClick={() => setVista(k)}>{t}</button>)}
      </div>
      {vista === "ns" ? <NsOperaciones /> : vista === "gc" ? <GestionCliente usuario={usuario} /> : <Transportista />}
    </div>
  );
}

function NsOperaciones() {
  const [modo, setModo] = useState("dia");
  const [dia, setDia] = useState(sumarDias(hoyCL(), -1));
  const [mes, setMes] = useState(hoyCL().slice(0, 7));
  const [sup, setSup] = useState(null), [tr, setTr] = useState([]), [zon, setZon] = useState([]), [zmap, setZmap] = useState({}), [verZ, setVerZ] = useState(false), [err, setErr] = useState(""), [sel, setSel] = useState(null), [op, setOp] = useState("");
  const rango = useMemo(() => {
    if (modo === "dia") return [dia, dia];
    const d0 = `${mes}-01`; const d1 = sumarDias(sumarDias(d0, 32).slice(0, 7) + "-01", -1);
    return [d0, d1 > hoyCL() ? hoyCL() : d1];
  }, [modo, dia, mes]);
  useEffect(() => {
    setSup(null); setErr(""); setSel(null);
    Promise.all([rpc("fn_ns_supervisores", { p_desde: rango[0], p_hasta: rango[1] }), rpc("fn_ns_transportistas", { p_desde: rango[0], p_hasta: rango[1] }),
                 rpc("fn_ns_zonas", { p_desde: rango[0], p_hasta: rango[1] }).catch(() => [])])
      .then(([s, t, z]) => { setSup(s || []); setTr(t || []); setZon(z || []); })
      .catch((e) => { setSup([]); setErr(e.message.includes("timeout") || e.message.includes("57014") ? "La consulta tardó demasiado: prueba con un día en vez del mes completo." : e.message); });
  }, [rango[0], rango[1]]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cargarZonas = () => fetch(`${CL_URL}/rest/v1/ns_zona_ceco_cl?select=ceco,zona,cliente&order=zona,ceco`, { headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}` } })
    .then((r) => r.json()).then((l) => setZmap(Object.fromEntries((l || []).map((x) => [String(x.ceco).toUpperCase().replace(/[_ ]/g, ""), x])))).catch(() => {});
  useEffect(() => { cargarZonas(); }, []);
  const zonaDe = (cecos) => { const zs = [...new Set(String(cecos || "").split(",").map((c) => (zmap[c.trim().toUpperCase().replace(/[_ ]/g, "")] || {}).zona).filter(Boolean))]; return zs.join(" / ") || "—"; };
  const ops = useMemo(() => {
    const m = {};
    for (const s of sup || []) { const o = (m[s.operacion] ||= { operacion: s.operacion, cargados: 0, entregados: 0, devueltos: 0, justificadas: 0 }); o.cargados += n(s.cargados); o.entregados += n(s.entregados); o.devueltos += n(s.devueltos); o.justificadas += n(s.justificadas); }
    return Object.values(m).map((o) => ({ ...o, ns: o.cargados ? (100 * o.entregados) / o.cargados : null, nst: o.cargados ? (100 * (o.entregados + o.justificadas)) / o.cargados : null }));
  }, [sup]);
  const sups = (sup || []).filter((s) => !op || s.operacion === op).sort((a, b) => a.operacion.localeCompare(b.operacion) || n(a.ns_acido) - n(b.ns_acido));
  const trs = tr.filter((t) => (!op || t.operacion === op) && (!sel || ((t.supervisor || "(sin supervisor)") === sel.supervisor && t.operacion === sel.operacion))).sort((a, b) => n(a.ns_transportista) - n(b.ns_transportista));
  const exportar = () => {
    const filas = [["Operación", "CECO", "Supervisor", "Empresa", "Patente", "Conductor", "Viajes", "Cargados", "Entregados", "Devueltos", "Justificadas", "NS transportista %", "NS ácido %"],
      ...trs.map((t) => [t.operacion, t.ceco, t.supervisor || "(sin supervisor)", t.empresa || "", t.patente, t.conductor || "", t.viajes, t.cargados, t.entregados, t.devueltos, t.justificadas, t.ns_transportista, t.ns_acido])];
    const csv = "\ufeff" + filas.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `ns_transportistas_${rango[0]}_${rango[1]}.csv`; a.click();
  };
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <select style={inp} value={modo} onChange={(e) => setModo(e.target.value)}><option value="dia">Día operativo</option><option value="mes">Mes acumulado</option></select>
        {modo === "dia" ? <input type="date" style={inp} value={dia} max={hoyCL()} onChange={(e) => e.target.value && setDia(e.target.value)} />
          : <input type="month" style={inp} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />}
        <select style={inp} value={op} onChange={(e) => { setOp(e.target.value); setSel(null); }}><option value="">MELI y CANON</option><option value="MELI">MELI</option><option value="CANON">CANON</option></select>
        <span style={{ fontSize: 12, color: C.tenue }}>NS ácido = entregados ÷ cargados · NS transportista = (entregados + justificadas) ÷ cargados. Las justificadas son automáticas.</span>
      </div>
      {err && <div style={{ color: C.rojo, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
      {sup === null ? <div style={{ color: C.tenue }}>Calculando…</div> : <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginBottom: 14 }}>
          {ops.map((o) => (
            <div key={o.operacion} style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 14 }}>
              <div style={{ fontWeight: 800, color: C.navy }}>{o.operacion}</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: colorNs(o.ns) }}>{pct(o.ns)}</div>
              <div style={{ fontSize: 12, color: C.suave }}>NS ácido · {fmt(o.entregados)} de {fmt(o.cargados)} · {fmt(o.devueltos)} devueltos · {fmt(o.justificadas)} justificadas</div>
              <div style={{ fontSize: 12, color: C.suave }}>Con justificadas: <b>{pct(o.nst)}</b></div>
            </div>))}
          {ops.length === 0 && <div style={{ color: C.tenue }}>Sin datos para este período.</div>}
        </div>
        {zon.length > 0 && <>
          <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Por zona <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· jefe zonal y subgerencia</span></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10, marginBottom: 14 }}>
            {zon.filter((z) => !op || z.operacion === op).sort((a, b) => a.operacion.localeCompare(b.operacion) || ["NORTE", "SUR", "SIN ZONA", "TOTAL"].indexOf(a.zona) - ["NORTE", "SUR", "SIN ZONA", "TOTAL"].indexOf(b.zona)).map((z) => (
              <div key={z.operacion + z.zona} style={{ background: z.zona === "TOTAL" ? "#eef4fb" : "#fff", border: `1px solid ${z.zona === "SIN ZONA" ? C.rojo : C.borde}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, color: C.suave }}>{z.operacion} · {z.zona === "TOTAL" ? "Subgerencia (total)" : z.zona === "SIN ZONA" ? "CECO sin zona" : `Zona ${z.zona.toLowerCase()}`}</div>
                <div style={{ fontWeight: 700, color: C.navy }}>{z.jefe || "—"}</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: colorNs(z.ns_acido) }}>{pct(z.ns_acido)}</div>
                <div style={{ fontSize: 11.5, color: C.suave }}>{z.supervisores} supervisores · {z.transportistas} transportistas · prom. flota {pct(z.ns_flota_prom)}</div>
              </div>))}
          </div>
        </>}
        <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Por supervisor <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· pincha una fila para ver sus transportistas</span></div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto", marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Operación", "Zona", "Supervisor", "CECO", "Transportistas", "Cargados", "Entregados", "Devueltos", "Justificadas", "NS ácido", "NS prom. flota"].map((h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>)}</tr></thead>
            <tbody>{sups.map((s) => { const activo = sel && sel.supervisor === s.supervisor && sel.operacion === s.operacion; return (
              <tr key={s.operacion + s.supervisor} onClick={() => setSel(activo ? null : s)} style={{ cursor: "pointer", background: activo ? "#eef4fb" : undefined }}>
                <td style={celda}>{s.operacion}</td><td style={celda}>{zonaDe(s.cecos)}</td><td style={{ ...celda, fontWeight: 700, color: s.supervisor === "(sin supervisor)" ? C.rojo : C.navy }}>{s.supervisor}</td><td style={celda}>{s.cecos}</td>
                <td style={celda}>{s.transportistas}</td><td style={celda}>{fmt(s.cargados)}</td><td style={celda}>{fmt(s.entregados)}</td><td style={celda}>{fmt(s.devueltos)}</td><td style={celda}>{fmt(s.justificadas)}</td>
                <td style={{ ...celda, fontWeight: 800, color: colorNs(s.ns_acido) }}>{pct(s.ns_acido)}</td><td style={{ ...celda, color: colorNs(s.ns_flota_prom) }}>{pct(s.ns_flota_prom)}</td>
              </tr>); })}</tbody>
          </table>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 6px", flexWrap: "wrap" }}>
          <div style={{ fontWeight: 800, color: C.navy }}>Transportistas {sel ? `de ${sel.supervisor} (${sel.operacion})` : ""} <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· {trs.length} patentes, de menor a mayor NS</span></div>
          {sel && <a style={{ cursor: "pointer", fontSize: 12.5, color: C.navy }} onClick={() => setSel(null)}>Ver todos</a>}
          <span style={{ flex: 1 }} /><button style={btn(true)} onClick={exportar}>Exportar (CSV)</button>
        </div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1000 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Op.", "CECO", "Supervisor", "Empresa", "Patente", "Conductor", "Viajes", "Cargados", "Entregados", "Devueltos", "Justif.", "NS transportista", "NS ácido"].map((h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>)}</tr></thead>
            <tbody>{trs.slice(0, 500).map((t) => (
              <tr key={t.operacion + t.ceco + t.patente}>
                <td style={celda}>{t.operacion}</td><td style={celda}>{t.ceco}</td><td style={celda}>{t.supervisor || <span style={{ color: C.rojo }}>(sin supervisor)</span>}</td><td style={celda}>{t.empresa || "—"}</td>
                <td style={{ ...celda, fontWeight: 700 }}>{t.patente}</td><td style={celda}>{t.conductor || "—"}</td><td style={celda}>{t.viajes}</td><td style={celda}>{fmt(t.cargados)}</td><td style={celda}>{fmt(t.entregados)}</td>
                <td style={celda}>{fmt(t.devueltos)}</td><td style={celda}>{fmt(t.justificadas)}</td>
                <td style={{ ...celda, fontWeight: 800, color: colorNs(t.ns_transportista) }}>{pct(t.ns_transportista)}</td><td style={{ ...celda, color: colorNs(t.ns_acido) }}>{pct(t.ns_acido)}</td>
              </tr>))}</tbody>
          </table>
          {trs.length > 500 && <div style={{ padding: 8, fontSize: 12, color: C.tenue }}>Se muestran 500 de {trs.length}: usa «Exportar» para ver todas.</div>}
        </div>
      </>}
      <div style={{ marginTop: 16 }}>
        <a style={{ cursor: "pointer", color: C.navy, fontSize: 13, fontWeight: 700 }} onClick={() => setVerZ(!verZ)}>{verZ ? "▾" : "▸"} Zonas por CECO (Norte y Sur)</a>
        {verZ && <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 12, marginTop: 6, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
          {Object.values(zmap).sort((a, b) => a.ceco.localeCompare(b.ceco)).map((z) => (
            <label key={z.ceco} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
              <span><b>{z.ceco}</b> <span style={{ color: C.tenue }}>{z.cliente || ""}</span></span>
              <select style={inp} value={z.zona} onChange={async (e) => { try { await rpc("fn_ns_zona_guardar", { p_ceco: z.ceco, p_zona: e.target.value, p_por: "Brain" }); cargarZonas(); } catch (x) { alert(x.message); } }}>
                <option value="NORTE">Norte</option><option value="SUR">Sur</option></select>
            </label>))}
        </div>}
      </div>
    </div>
  );
}

// ═══ Gestión Cliente ═══
// Lectura paginada (Supabase entrega de a 1.000 filas)
async function leerTodo(path) {
  let todo = [];
  for (let off = 0; off < 20000; off += 1000) {
    const r = await fetch(`${CL_URL}/rest/v1/${path}${path.includes("?") ? "&" : "?"}offset=${off}&limit=1000`, { headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}` } });
    const j = await r.json();
    if (!r.ok) throw new Error((j && (j.message || j.hint)) || `Error ${r.status}`);
    todo = todo.concat(j);
    if (j.length < 1000) break;
  }
  return todo;
}
const GC_ESTADOS = {
  cumple: ["Cumple", C.verde, C.verdeT], justificado: ["Justificado", C.verde, C.verdeT], solicitud_enviada: ["Solicitud enviada", C.ambar, C.ambarT],
  no_cumple: ["No cumple", C.rojo, C.rojoT], pendiente: ["Pendiente", C.suave, C.fondo],
};
const fechaHora = (t) => (t ? new Date(t).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
function GestionCliente({ usuario }) {
  const [mes, setMes] = useState(hoyCL().slice(0, 7));
  const [cfg, setCfg] = useState({});
  const [res, setRes] = useState(null), [zon, setZon] = useState([]), [casos, setCasos] = useState([]), [err, setErr] = useState("");
  const [proc, setProc] = useState(""), [est, setEst] = useState(""), [sel, setSel] = useState(null);
  const [sub, setSub] = useState("resumen"), [sols, setSols] = useState([]), [motivos, setMotivos] = useState([]), [recarga, setRecarga] = useState(0);
  const puedeJustificar = String(cfg.gc_justifican || "").toLowerCase().replace(/\s/g, "").split(",").includes(String((usuario && usuario.email) || "").toLowerCase());
  useEffect(() => {
    leerTodo("vw_gc_solicitudes_cl?estado=eq.solicitada&select=*&order=solicitada_at").then(setSols).catch(() => setSols([]));
    leerTodo("gc_motivos_cl?activo=eq.true&select=codigo,nombre&order=orden,nombre").then(setMotivos).catch(() => {});
  }, [recarga]);
  useEffect(() => {
    leerTodo("ca_config_cl?or=(clave.like.gc_*,clave.like.ns_jefe_*)&select=clave,valor")
      .then((l) => setCfg(Object.fromEntries(l.map((x) => [x.clave, x.valor])))).catch(() => {});
  }, []);
  useEffect(() => {
    setRes(null); setErr(""); setSel(null);
    const d0 = `${mes}-01`;
    Promise.all([rpc("fn_gc_resumen", { p_mes: d0 }), rpc("fn_gc_resumen_zonas", { p_mes: d0 }),
      leerTodo(`vw_gc_casos_cl?mes=eq.${d0}&select=proceso,proceso_nombre,caso_id,referencia,ceco,supervisor_email,supervisor,inicio,limite,resuelto_at,resuelto_bit,resuelto_res,fallido,estado,peso,solicitud_estado,solicitud_motivo&order=limite.desc`)])
      .then(([r, z, c]) => { setRes(r || []); setZon(z || []); setCasos(c || []); })
      .catch((e) => { setRes([]); setErr(e.message.includes("does not exist") ? "Faltan los SQL 198 y 199 de Gestión Cliente." : e.message); });
  }, [mes, recarga]);
  const meta = Number(cfg.gc_meta || 95), amarillo = Number(cfg.gc_amarillo || 85);
  const color = (v) => (v === null || v === undefined ? C.tenue : v >= meta ? C.verde : v >= amarillo ? C.ambar : C.rojo);
  const marchaBlanca = cfg.gc_desde && `${mes}-01` < cfg.gc_desde;
  const jefe = (z) => (z === "NORTE" ? cfg.ns_jefe_norte : z === "SUR" ? cfg.ns_jefe_sur : z === "TOTAL" ? "Subgerencia" : "") || "";
  const procesos = useMemo(() => {
    const m = {};
    for (const c of casos) {
      const o = (m[c.proceso] ||= { proceso: c.proceso, nombre: c.proceso_nombre, casos: 0, ok: 0, pend: 0 });
      if (c.estado === "pendiente") o.pend += n(c.peso); else { o.casos += n(c.peso); if (c.estado === "cumple" || c.estado === "justificado") o.ok += n(c.peso); }
    }
    return Object.values(m).map((o) => ({ ...o, pct: o.casos ? (100 * o.ok) / o.casos : null }));
  }, [casos]);
  const sups = (res || []).slice().sort((a, b) => (a.pct === null) - (b.pct === null) || n(a.pct) - n(b.pct));
  const detalle = casos.filter((c) => (!proc || c.proceso === proc) && (!est || c.estado === est) && (!sel || (c.supervisor_email || "") === (sel.supervisor_email || "")));
  const como = (c) => (!c.resuelto_at ? "—" : c.resuelto_bit && c.resuelto_at === c.resuelto_bit ? "en la bitácora" : "resultado real");
  const exportar = () => {
    const filas = [["Proceso", "Referencia", "CECO", "Supervisor", "Inicio", "Límite", "Resuelto", "Cómo", "Estado", "Solicitud", "Motivo"],
      ...detalle.map((c) => [c.proceso_nombre, c.referencia, c.ceco, c.supervisor || "(sin supervisor)", fechaHora(c.inicio), fechaHora(c.limite), fechaHora(c.resuelto_at), como(c),
        (GC_ESTADOS[c.estado] || [c.estado])[0], c.solicitud_estado || "", c.solicitud_motivo || ""])];
    const csv = "﻿" + filas.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `gestion_cliente_${mes}.csv`; a.click();
  };
  const tarjeta = { background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 12 };
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <input type="month" style={inp} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
        <span style={{ fontSize: 12, color: C.tenue }}>% = (cumple + justificado) ÷ casos del mes sin contar los pendientes · meta {meta} % · las reglas se cambian en Mantenedor › Indicadores › Gestión Cliente</span>
      </div>
      {marchaBlanca && <div style={{ background: C.ambarT, color: C.ambar, borderRadius: 10, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>
        Marcha blanca: el indicador rige desde el {cfg.gc_desde.split("-").reverse().join("-")}. Estos números son informativos.</div>}
      <div style={{ display: "flex", gap: 18, borderBottom: `1px solid ${C.borde}`, marginBottom: 12 }}>
        {[["resumen", "Resumen"], ["solicitudes", "Solicitudes de justificación"]].map(([k, t]) => (
          <a key={k} onClick={() => setSub(k)} style={{ cursor: "pointer", padding: "6px 2px", fontWeight: 700, fontSize: 13, color: sub === k ? C.navy : C.suave, borderBottom: sub === k ? `3px solid ${C.naranja}` : "3px solid transparent" }}>
            {t}{k === "solicitudes" && <span style={{ marginLeft: 6, background: sols.length ? C.naranja : C.borde, color: sols.length ? "#fff" : C.suave, borderRadius: 20, padding: "1px 7px", fontSize: 11 }}>{sols.length}</span>}
          </a>))}
      </div>
      {err && <div style={{ color: C.rojo, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
      {sub === "solicitudes" && <SolicitudesGC sols={sols} casos={casos} motivos={motivos} puede={puedeJustificar} usuario={usuario} onListo={() => setRecarga((x) => x + 1)} />}
      {sub === "resumen" && (res === null ? <div style={{ color: C.tenue }}>Calculando…</div> : <>
        {(() => { const tot = zon.find((z) => z.zona === "TOTAL"); const k = (e) => casos.filter((c) => c.estado === e).reduce((a, c) => a + n(c.peso), 0);
          const cerrados = casos.filter((c) => c.estado !== "pendiente").reduce((a, c) => a + n(c.peso), 0);
          return (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
              <div style={{ ...tarjeta, background: C.navy, color: "#fff" }}><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>CUMPLIMIENTO EMPRESA</div>
                <div style={{ fontSize: 28, fontWeight: 800 }}>{pct(tot && tot.pct)}</div><div style={{ fontSize: 11.5, opacity: 0.8 }}>(cumple + justificado) ÷ casos</div></div>
              <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>CASOS</div><div style={{ fontSize: 24, fontWeight: 800, color: C.navy }}>{fmt(cerrados)}</div><div style={{ fontSize: 11.5, color: C.tenue }}>{fmt(k("pendiente"))} en plazo (no cuentan)</div></div>
              <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>CUMPLIMIENTO</div><div style={{ fontSize: 24, fontWeight: 800, color: C.verde }}>{fmt(k("cumple") + k("justificado"))}</div><div style={{ fontSize: 11.5, color: C.tenue }}>incluye {fmt(k("justificado"))} justificados</div></div>
              <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>NO CUMPLIMIENTO</div><div style={{ fontSize: 24, fontWeight: 800, color: C.rojo }}>{fmt(k("no_cumple") + k("solicitud_enviada"))}</div><div style={{ fontSize: 11.5, color: C.tenue }}>{fmt(k("solicitud_enviada"))} con solicitud enviada</div></div>
              <div style={{ ...tarjeta, cursor: "pointer" }} onClick={() => setSub("solicitudes")}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>SOLICITUDES PENDIENTES</div><div style={{ fontSize: 24, fontWeight: 800, color: sols.length ? C.naranja : C.navy }}>{sols.length}</div><div style={{ fontSize: 11.5, color: C.tenue }}>bandeja de justificación</div></div>
            </div>); })()}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 12 }}>
          {zon.slice().sort((a, b) => ["NORTE", "SUR", "SIN ZONA", "TOTAL"].indexOf(a.zona) - ["NORTE", "SUR", "SIN ZONA", "TOTAL"].indexOf(b.zona)).map((z) => (
            <div key={z.zona} style={{ ...tarjeta, background: z.zona === "TOTAL" ? "#eef4fb" : "#fff" }}>
              <div style={{ fontSize: 12, color: C.suave }}>{z.zona === "TOTAL" ? "Subgerencia (total)" : z.zona === "SIN ZONA" ? "Sin zona" : `Zona ${z.zona.toLowerCase()}`}</div>
              <div style={{ fontWeight: 700, color: C.navy }}>{jefe(z.zona) || "—"}</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: color(z.pct) }}>{pct(z.pct)}</div>
              <div style={{ fontSize: 11.5, color: C.suave }}>{z.supervisores} supervisores · {fmt(z.casos)} casos</div>
            </div>))}
          {zon.length === 0 && <div style={{ color: C.tenue }}>Sin casos cerrados en este mes.</div>}
        </div>
        <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Por proceso <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· pincha uno para filtrar el detalle</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 14 }}>
          {procesos.map((o) => (
            <div key={o.proceso} onClick={() => setProc(proc === o.proceso ? "" : o.proceso)} style={{ ...tarjeta, cursor: "pointer", borderColor: proc === o.proceso ? C.navy : C.borde }}>
              <div style={{ fontWeight: 700, color: C.navy, fontSize: 13 }}>{o.nombre}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: color(o.pct) }}>{pct(o.pct)}</div>
              <div style={{ fontSize: 11.5, color: C.suave }}>{fmt(o.ok)} de {fmt(o.casos)} a tiempo · {fmt(o.pend)} pendientes</div>
            </div>))}
        </div>
        <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Por supervisor <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· pincha una fila para ver sus casos</span></div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto", marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Zona", "Supervisor", "Casos", "Cumple", "Justificado", "Solicitud enviada", "No cumple", "Pendientes", "%"].map((h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>)}</tr></thead>
            <tbody>{sups.map((s) => { const activo = sel && (sel.supervisor_email || "") === (s.supervisor_email || ""); return (
              <tr key={s.supervisor_email || "-"} onClick={() => setSel(activo ? null : s)} style={{ cursor: "pointer", background: activo ? "#eef4fb" : undefined }}>
                <td style={celda}>{s.zona || "—"}</td>
                <td style={{ ...celda, fontWeight: 700, color: s.supervisor_email ? C.navy : C.rojo }}>{s.supervisor || "(CECO sin supervisor)"}</td>
                <td style={celda}>{fmt(s.casos)}</td><td style={celda}>{fmt(s.cumple)}</td><td style={celda}>{fmt(s.justificado)}</td><td style={celda}>{fmt(s.solicitud_enviada)}</td>
                <td style={celda}>{fmt(s.no_cumple)}</td><td style={celda}>{fmt(s.pendientes)}</td>
                <td style={{ ...celda, fontWeight: 800, color: color(s.pct) }}>{pct(s.pct)}</td>
              </tr>); })}</tbody>
          </table>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 6px", flexWrap: "wrap" }}>
          <div style={{ fontWeight: 800, color: C.navy }}>Casos {sel ? `de ${sel.supervisor || "(CECO sin supervisor)"}` : ""} <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· {detalle.length}</span></div>
          {(sel || proc) && <a style={{ cursor: "pointer", fontSize: 12.5, color: C.navy }} onClick={() => { setSel(null); setProc(""); }}>Ver todos</a>}
          <select style={inp} value={est} onChange={(e) => setEst(e.target.value)}><option value="">Todos los estados</option>
            {Object.entries(GC_ESTADOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
          <span style={{ flex: 1 }} /><button style={btn(true)} onClick={exportar}>Exportar (CSV)</button>
        </div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1000 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Proceso", "Referencia", "CECO", "Supervisor", "Inicio", "Límite", "Resuelto", "Cómo", "Estado"].map((h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>)}</tr></thead>
            <tbody>{detalle.slice(0, 500).map((c) => { const [t, col, fondo] = GC_ESTADOS[c.estado] || [c.estado, C.suave, C.fondo]; return (
              <tr key={c.proceso + c.caso_id + (c.supervisor_email || "")}>
                <td style={celda}>{c.proceso_nombre}</td><td style={{ ...celda, fontWeight: 700 }}>{c.referencia}</td><td style={celda}>{c.ceco || "—"}</td>
                <td style={celda}>{c.supervisor || <span style={{ color: C.rojo }}>(sin supervisor)</span>}</td>
                <td style={celda}>{fechaHora(c.inicio)}</td><td style={celda}>{fechaHora(c.limite)}</td><td style={celda}>{fechaHora(c.resuelto_at)}</td>
                <td style={{ ...celda, color: C.suave }}>{c.fallido ? "con penalidad / sin comprobante" : como(c)}</td>
                <td style={celda}><span style={{ background: fondo, color: col, borderRadius: 20, padding: "2px 9px", fontWeight: 700, fontSize: 11.5 }}>{t}</span>
                  {c.solicitud_motivo ? <div style={{ fontSize: 11, color: C.tenue }}>{c.solicitud_motivo}</div> : null}</td>
              </tr>); })}</tbody>
          </table>
          {detalle.length > 500 && <div style={{ padding: 8, fontSize: 12, color: C.tenue }}>Se muestran 500 de {detalle.length}: usa «Exportar» para ver todos.</div>}
        </div>
      </>)}
    </div>
  );
}

// Bandeja de solicitudes y justificación directa (solo Control y Gestión: gc_justifican)
function FormJustificar({ caso, motivoInicial, motivos, directa, usuario, onListo, onCancelar }) {
  const [motivo, setMotivo] = useState(motivoInicial || ""), [nota, setNota] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const enviar = async (decision) => {
    if (!motivo.trim()) { setMsg("El motivo es obligatorio."); return; }
    setBusy(true); setMsg("");
    try { await rpc("fn_gc_resolver", { p_proceso: caso.proceso, p_caso_id: caso.caso_id, p_decision: decision, p_motivo: motivo, p_nota: nota, p_por: (usuario && usuario.email) || "" }); onListo(); }
    catch (e) { setMsg(e.message); setBusy(false); }
  };
  const opciones = [...new Set([motivoInicial, ...motivos.map((m) => m.nombre)].filter(Boolean))];
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", padding: "6px 0" }}>
      <select style={inp} value={motivo} onChange={(e) => setMotivo(e.target.value)}><option value="">Motivo…</option>{opciones.map((m) => <option key={m} value={m}>{m}</option>)}</select>
      <input style={{ ...inp, minWidth: 220 }} placeholder="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
      <button style={btn(false)} disabled={busy} onClick={() => enviar("aprobada")}>{directa ? "Justificar" : "Aprobar"}</button>
      {!directa && <button style={{ ...btn(true), color: C.rojo, borderColor: C.rojo }} disabled={busy} onClick={() => enviar("rechazada")}>Rechazar</button>}
      <a style={{ cursor: "pointer", fontSize: 12.5, color: C.suave }} onClick={onCancelar}>Cancelar</a>
      {msg && <span style={{ color: C.rojo, fontSize: 12.5, fontWeight: 700 }}>{msg}</span>}
    </div>
  );
}
function SolicitudesGC({ sols, casos, motivos, puede, usuario, onListo }) {
  const [abierto, setAbierto] = useState(null), [ok, setOk] = useState("");
  const listo = (t) => { setAbierto(null); setOk(t); onListo(); };
  const noCumple = [];
  const vistos = new Set();
  for (const c of casos) { const k = c.proceso + "|" + c.caso_id; if (c.estado === "no_cumple" && !vistos.has(k)) { vistos.add(k); noCumple.push(c); } }
  noCumple.sort((a, b) => new Date(b.limite) - new Date(a.limite));
  const caja = { background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 14, marginBottom: 14, overflowX: "auto" };
  const th = (h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>;
  return (
    <div>
      {!puede && <div style={{ background: C.ambarT, color: C.ambar, borderRadius: 10, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>Solo Control y Gestión puede justificar (parámetro gc_justifican). Tú puedes ver la bandeja.</div>}
      {ok && <div style={{ color: C.verde, fontWeight: 700, marginBottom: 10 }}>✓ {ok}</div>}
      <div style={caja}>
        <div style={{ fontWeight: 800, color: C.navy }}>Bandeja de solicitudes de justificación</div>
        <div style={{ fontSize: 12, color: C.suave, margin: "2px 0 8px" }}>Llegan las solicitudes de supervisores, jefes zonales o subgerente. Al aprobar, el caso pasa a JUSTIFICADO y suma como cumple; al rechazar, queda NO CUMPLE. El motivo es obligatorio.</div>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
          <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Caso", "Proceso", "Supervisor", "Solicitado por", "Venció", "Motivo de la solicitud", "Acción"].map(th)}</tr></thead>
          <tbody>
            {sols.length === 0 && <tr><td colSpan={7} style={{ ...celda, color: C.tenue }}>No hay solicitudes pendientes.</td></tr>}
            {sols.map((s) => (<Fragment key={s.id}>
              <tr>
                <td style={{ ...celda, fontWeight: 700 }}>{s.referencia || s.caso_id}</td><td style={celda}>{s.proceso_nombre || s.proceso}</td><td style={celda}>{s.supervisor || "—"}</td>
                <td style={celda}>{s.solicitada_por_nombre}<div style={{ fontSize: 11, color: C.tenue }}>{fechaHora(s.solicitada_at)}</div></td>
                <td style={celda}>{fechaHora(s.limite)}</td>
                <td style={celda}><b>{s.motivo}</b>{s.comentario ? <div style={{ fontSize: 11.5, color: C.suave }}>{s.comentario}</div> : null}</td>
                <td style={celda}>{puede && abierto !== "s" + s.id && <button style={btn(true)} onClick={() => setAbierto("s" + s.id)}>Revisar</button>}</td>
              </tr>
              {abierto === "s" + s.id && <tr key={"f" + s.id}><td colSpan={7} style={{ ...celda, background: "#f8fafc" }}>
                <FormJustificar caso={s} motivoInicial={s.motivo} motivos={motivos} usuario={usuario} onListo={() => listo(`${s.referencia || s.caso_id}: resuelta`)} onCancelar={() => setAbierto(null)} /></td></tr>}
            </Fragment>))}
          </tbody>
        </table>
      </div>
      <div style={caja}>
        <div style={{ fontWeight: 800, color: C.navy }}>Justificación directa (sin solicitud) <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· {noCumple.length} casos no cumple del mes</span></div>
        <div style={{ fontSize: 12, color: C.suave, margin: "2px 0 8px" }}>Control y Gestión también puede justificar cualquier caso NO CUMPLE directamente, registrando el motivo.</div>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
          <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Caso", "Proceso", "CECO", "Supervisor", "Venció", "Resuelto", "Acción"].map(th)}</tr></thead>
          <tbody>
            {noCumple.length === 0 && <tr><td colSpan={7} style={{ ...celda, color: C.tenue }}>No hay casos no cumple en este mes.</td></tr>}
            {noCumple.slice(0, 300).map((c) => { const k = "d" + c.proceso + c.caso_id; return (<Fragment key={k}>
              <tr>
                <td style={{ ...celda, fontWeight: 700 }}>{c.referencia}</td><td style={celda}>{c.proceso_nombre}</td><td style={celda}>{c.ceco || "—"}</td><td style={celda}>{c.supervisor || "(sin supervisor)"}</td>
                <td style={celda}>{fechaHora(c.limite)}</td><td style={celda}>{c.fallido ? "con penalidad" : fechaHora(c.resuelto_at)}</td>
                <td style={celda}>{puede && abierto !== k && <button style={btn(true)} onClick={() => setAbierto(k)}>Justificar directo</button>}</td>
              </tr>
              {abierto === k && <tr key={"f" + k}><td colSpan={7} style={{ ...celda, background: "#f8fafc" }}>
                <FormJustificar caso={c} motivos={motivos} directa usuario={usuario} onListo={() => listo(`${c.referencia}: justificado`)} onCancelar={() => setAbierto(null)} /></td></tr>}
            </Fragment>); })}
          </tbody>
        </table>
        {noCumple.length > 300 && <div style={{ padding: 8, fontSize: 12, color: C.tenue }}>Se muestran 300 de {noCumple.length}.</div>}
      </div>
    </div>
  );
}

// ═══ Transportista (Control y Gestión) ═══
// Indicadores separados, cada uno con su meta (tr_meta_*). Geotab, auditorías y % visitado solo vehículos propios BT;
// mermas, cobros, PNRs y certificación por empresa. Mermas = cobros del mes ÷ valor vendido (pago de sus viajes).
function Transportista() {
  const [mes, setMes] = useState(sumarDias(hoyCL(), -1).slice(0, 7));
  const [filas, setFilas] = useState(null), [err, setErr] = useState(""), [meta, setMeta] = useState({}), [zonas, setZonas] = useState({});
  const [fz, setFz] = useState(""), [fs, setFs] = useState(""), [fo, setFo] = useState(""), [busca, setBusca] = useState(""), [orden, setOrden] = useState("ns");
  useEffect(() => {
    rpc("fn_tr_cfg").then((m) => setMeta(m || {})).catch(() => {});
    leerTodo("ns_zona_ceco_cl?select=ceco,zona").then((l) => setZonas(Object.fromEntries(l.map((x) => [String(x.ceco).toUpperCase().replace(/[_ ]/g, ""), x.zona])))).catch(() => {});
  }, []);
  useEffect(() => {
    setFilas(null); setErr("");
    rpc("fn_tr_indicadores", { p_mes: `${mes}-01` }).then((l) => setFilas(l || []))
      .catch((e) => { setFilas([]); setErr(e.message.includes("does not exist") ? "Falta el SQL 203 de Transportista." : e.message.includes("timeout") || e.message.includes("57014") ? "La consulta tardó demasiado. Inténtalo de nuevo en un momento." : e.message); });
  }, [mes]);
  const mNum = (k, d) => (meta[k] === "" || meta[k] === undefined || meta[k] === null ? d : Number(meta[k]));
  const mNs = mNum("tr_meta_ns", 100), mGeo = mNum("tr_meta_geotab", 90), mAud = mNum("tr_meta_aud", 100), mCert = mNum("tr_meta_cert", 100), mMer = mNum("tr_meta_merma", null);
  const zonaDe = (c) => zonas[String(c || "").toUpperCase().replace(/[_ ]/g, "")] || "SIN ZONA";
  const base = (filas || []).map((f) => ({ ...f, zona: zonaDe(f.ceco) }));
  const sups = [...new Set(base.map((f) => f.supervisor || "(sin supervisor)"))].sort();
  const vis = base.filter((f) => (!fz || f.zona === fz) && (!fs || (f.supervisor || "(sin supervisor)") === fs) && (!fo || f.operacion === fo)
    && (!busca || `${f.empresa} ${f.patente} ${f.conductor}`.toLowerCase().includes(busca.toLowerCase())));
  // Por empresa: mermas = cobros ÷ vendido
  const emp = useMemo(() => {
    const m = {};
    for (const f of vis) {
      const e = (m[f.empresa || "(sin empresa)"] ||= { empresa: f.empresa || "(sin empresa)", vendido: 0, cobros: 0, cobrosN: 0, pnr: 0, cert: f.cert_pct, patentes: 0 });
      e.vendido += n(f.vendido); e.cobros += n(f.cobros_monto); e.cobrosN += n(f.cobros_n); e.pnr += n(f.pnr_n); e.patentes++;
    }
    return m;
  }, [vis]);
  const merma = (e) => (e && e.vendido > 0 ? (100 * e.cobros) / e.vendido : null);
  const cargados = vis.reduce((a, f) => a + n(f.cargados), 0), okNs = vis.reduce((a, f) => a + n(f.entregados) + n(f.justificadas), 0);
  const multas = vis.filter((f) => f.es_bt && f.geotab !== null && f.geotab !== undefined && Number(f.geotab) < mGeo);
  const audPend = vis.filter((f) => f.es_bt && n(f.aud_programadas) > n(f.aud_realizadas));
  const empresas = Object.values(emp).filter((e) => e.empresa !== "(sin empresa)");
  const certOk = empresas.filter((e) => e.cert !== null && e.cert !== undefined && Number(e.cert) >= mCert).length;
  const sinCert = empresas.filter((e) => e.cert === null || e.cert === undefined || Number(e.cert) < mCert);
  const alertas = [
    ...multas.map((f) => ({ empresa: f.empresa, patente: f.patente, supervisor: f.supervisor, zona: f.zona, alerta: `Geotab ${String(f.geotab).replace(".", ",")} (bajo ${mGeo})`, estado: "Multa Anexo III", rojo: true })),
    ...audPend.map((f) => ({ empresa: f.empresa, patente: f.patente, supervisor: f.supervisor, zona: f.zona, alerta: `Auditorías ${f.aud_realizadas || 0}/${f.aud_programadas}`, estado: "Pendiente" })),
    ...sinCert.map((e) => ({ empresa: e.empresa, patente: "—", supervisor: "", zona: "", alerta: e.cert === null || e.cert === undefined ? "Sin certificación en el Brain" : `Certificación ${pct(e.cert)}`, estado: "Incompleta" })),
  ];
  const ordenar = { ns: (a, b) => n(a.ns) - n(b.ns), geotab: (a, b) => (a.geotab == null) - (b.geotab == null) || n(a.geotab) - n(b.geotab), merma: (a, b) => n(merma(emp[b.empresa])) - n(merma(emp[a.empresa])), empresa: (a, b) => String(a.empresa).localeCompare(String(b.empresa)) };
  const lista = vis.slice().sort(ordenar[orden] || ordenar.ns);
  const col = (v, m, menor) => (v === null || v === undefined || m === null ? C.suave : (menor ? v <= m : v >= m) ? C.verde : C.rojo);
  const exportar = () => {
    const filasCsv = [["Empresa", "Patente", "Conductor", "Operación", "CECO", "Supervisor", "Zona", "Vehículo BT", "Viajes", "Cargados", "Entregados", "Justificadas", "NS entrega %", "Geotab", "Días Geotab", "Auditorías realizadas", "Auditorías programadas", "Valor vendido", "Cobros (N)", "Cobros ($)", "PNRs", "Merma empresa %", "Certificación empresa %"],
      ...lista.map((f) => [f.empresa, f.patente, f.conductor, f.operacion, f.ceco, f.supervisor, f.zona, f.es_bt ? "Sí" : "No", f.viajes, f.cargados, f.entregados, f.justificadas, f.ns, f.geotab ?? "", f.geotab_dias ?? "", f.aud_realizadas ?? "", f.aud_programadas ?? "", f.vendido ?? "", f.cobros_n, f.cobros_monto, f.pnr_n, merma(emp[f.empresa]) ?? "", f.cert_pct ?? ""])];
    const csv = "﻿" + filasCsv.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `transportistas_${mes}.csv`; a.click();
  };
  const tarjeta = { background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 12 };
  const th = (h, k) => <th key={h} onClick={k ? () => setOrden(k) : undefined} style={{ ...celda, color: orden === k ? C.navy : C.suave, cursor: k ? "pointer" : "default" }}>{h}{k ? " ↕" : ""}</th>;
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <input type="month" style={inp} value={mes} max={hoyCL().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} />
        <select style={inp} value={fz} onChange={(e) => setFz(e.target.value)}><option value="">Todas las zonas</option><option value="NORTE">Norte</option><option value="SUR">Sur</option><option value="SIN ZONA">Sin zona</option></select>
        <select style={inp} value={fs} onChange={(e) => setFs(e.target.value)}><option value="">Todos los supervisores</option>{sups.map((x) => <option key={x}>{x}</option>)}</select>
        <select style={inp} value={fo} onChange={(e) => setFo(e.target.value)}><option value="">MELI y CANON</option><option value="MELI">MELI</option><option value="CANON">CANON</option></select>
        <input style={{ ...inp, minWidth: 200 }} placeholder="Buscar empresa, patente o conductor" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <div style={{ fontSize: 12, color: C.tenue, marginBottom: 10 }}>Fuentes: Maestro de Operaciones (NS), Geotab (Safety Scorecard), auditorías de Cuidado de Activo, Tarifario y pagos (valor vendido), Conciliaciones (cobros), Posventa (PNR) y Certificaciones. Geotab, auditorías y % visitado aplican solo a vehículos propios BigTicket.</div>
      {err && <div style={{ color: C.rojo, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
      {filas === null ? <div style={{ color: C.tenue }}>Calculando… (el mes completo puede tardar unos segundos)</div> : <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ ...tarjeta, background: C.navy, color: "#fff" }}><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>NS DE ENTREGA DE LA FLOTA</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{pct(cargados ? (100 * okNs) / cargados : null)}</div><div style={{ fontSize: 11.5, opacity: 0.8 }}>(entregados + justificadas) ÷ cargados · meta {mNs} %</div></div>
          <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>TRANSPORTISTAS</div><div style={{ fontSize: 24, fontWeight: 800, color: C.navy }}>{fmt(empresas.length)}</div><div style={{ fontSize: 11.5, color: C.tenue }}>{fmt(vis.length)} patentes · {fmt(vis.filter((f) => f.es_bt).length)} vehículos BT</div></div>
          <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>MULTAS GEOTAB</div><div style={{ fontSize: 24, fontWeight: 800, color: multas.length ? C.rojo : C.verde }}>{multas.length}</div><div style={{ fontSize: 11.5, color: C.tenue }}>nota bajo {mGeo} · Anexo III</div></div>
          <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>AUDITORÍAS PENDIENTES</div><div style={{ fontSize: 24, fontWeight: 800, color: audPend.length ? C.ambar : C.verde }}>{audPend.length}</div><div style={{ fontSize: 11.5, color: C.tenue }}>vehículos BT con auditorías sin hacer</div></div>
          <div style={tarjeta}><div style={{ fontSize: 11, color: C.suave, fontWeight: 700 }}>CERTIFICACIÓN</div><div style={{ fontSize: 24, fontWeight: 800, color: C.navy }}>{certOk}/{empresas.length}</div><div style={{ fontSize: 11.5, color: C.tenue }}>empresas al {mCert} %</div></div>
        </div>
        <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Alertas del mes <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· {alertas.length}</span></div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto", marginBottom: 14, maxHeight: 320, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Empresa", "Patente", "Supervisor", "Zona", "Alerta", "Estado"].map((h) => th(h))}</tr></thead>
            <tbody>{alertas.length === 0 && <tr><td colSpan={6} style={{ ...celda, color: C.tenue }}>Sin alertas.</td></tr>}
              {alertas.slice(0, 300).map((a, i) => (
                <tr key={i}><td style={{ ...celda, fontWeight: 700 }}>{a.empresa}</td><td style={celda}>{a.patente}</td><td style={celda}>{a.supervisor || "—"}</td><td style={celda}>{a.zona || "—"}</td>
                  <td style={{ ...celda, color: a.rojo ? C.rojo : C.ambar, fontWeight: 700 }}>{a.alerta}</td>
                  <td style={celda}><span style={{ background: a.rojo ? C.rojoT : C.ambarT, color: a.rojo ? C.rojo : C.ambar, borderRadius: 20, padding: "2px 9px", fontWeight: 700, fontSize: 11.5 }}>{a.estado}</span></td></tr>))}</tbody>
          </table>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 6px", flexWrap: "wrap" }}>
          <div style={{ fontWeight: 800, color: C.navy }}>Flota <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· {lista.length} patentes · pincha un título para ordenar</span></div>
          <span style={{ flex: 1 }} /><button style={btn(true)} onClick={exportar}>Exportar (CSV)</button>
        </div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1200 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>
              {th("Empresa (Certronic)", "empresa")}{th("Patente")}{th("Op.")}{th("Supervisor")}{th("NS entrega", "ns")}{th("Geotab", "geotab")}{th("Auditorías")}{th("% visitado")}{th("Mermas", "merma")}{th("Cobros")}{th("PNRs")}{th("Cert.")}
            </tr></thead>
            <tbody>{lista.slice(0, 600).map((f) => { const e = emp[f.empresa]; const mm = merma(e); return (
              <tr key={f.operacion + f.ceco + f.patente}>
                <td style={{ ...celda, fontWeight: 700 }}>{f.empresa || <span style={{ color: C.rojo }}>(sin empresa)</span>}{f.es_bt && <span style={{ marginLeft: 6, background: "#e0e7ff", color: C.navy, borderRadius: 4, padding: "1px 5px", fontSize: 10, fontWeight: 800 }}>VEHÍCULO BT</span>}</td>
                <td style={{ ...celda, fontWeight: 700 }}>{f.patente}</td><td style={celda}>{f.operacion}</td><td style={celda}>{f.supervisor || "—"}</td>
                <td style={{ ...celda, fontWeight: 800, color: col(f.ns, mNs) }}>{pct(f.ns)}</td>
                <td style={{ ...celda, fontWeight: 800, color: col(f.geotab, mGeo) }}>{f.geotab == null ? "—" : String(f.geotab).replace(".", ",")}{f.geotab != null && Number(f.geotab) < mGeo && <span style={{ marginLeft: 6, background: C.rojoT, color: C.rojo, borderRadius: 4, padding: "1px 5px", fontSize: 10, fontWeight: 800 }}>MULTA ANEXO III</span>}</td>
                <td style={{ ...celda, color: f.aud_programadas ? col(100 * n(f.aud_realizadas) / n(f.aud_programadas), mAud) : C.suave }}>{f.es_bt ? (f.aud_programadas ? `${f.aud_realizadas || 0}/${f.aud_programadas}` : "sin programar") : "—"}</td>
                <td style={{ ...celda, color: C.tenue }}>—</td>
                <td style={{ ...celda, color: col(mm, mMer, true) }}>{pct(mm)}</td>
                <td style={celda}>{e ? `${e.cobrosN}${e.cobros ? " · $" + fmt(Math.round(e.cobros)) : ""}` : "—"}</td>
                <td style={celda}>{e ? e.pnr : "—"}</td>
                <td style={{ ...celda, fontWeight: 700, color: col(f.cert_pct, mCert) }}>{pct(f.cert_pct)}</td>
              </tr>); })}</tbody>
          </table>
          {lista.length > 600 && <div style={{ padding: 8, fontSize: 12, color: C.tenue }}>Se muestran 600 de {lista.length}: usa «Exportar» para ver todas.</div>}
        </div>
        <div style={{ fontSize: 12, color: C.tenue, marginTop: 8 }}>Geotab bajo {mGeo} se marca con MULTA ANEXO III. Mermas = valor de los cobros del mes de la empresa ÷ valor vendido (pago de sus viajes, desde el Tarifario). Cobros, PNRs, mermas y certificación son de la empresa (se repiten en cada patente). % visitado: por confirmar.</div>
      </>}
    </div>
  );
}
