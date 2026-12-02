// Indicadores Operacionales · Brain Chile (maqueta de Control y Gestión, dic-2026)
// NS Operaciones: desde el Maestro (MELI por viaje con su CECO administrativo de la zona del día; Canon por guía de
// DispatchTrack). NS supervisor (ácido) = entregados ÷ cargados · NS transportista = (entregados + justificadas) ÷ cargados.
// Las justificadas de devoluciones son automáticas (las del Maestro). Supervisor = el de su CECO (fuente única).
// Gestión Cliente y Transportista: en construcción (Gestión Cliente rige desde enero 2027).
import { useEffect, useMemo, useState } from "react";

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

export default function IndicadoresCL() {
  const [vista, setVista] = useState("ns");
  return (
    <div className="pg">
      <div className="sec-title">Indicadores Operacionales</div>
      <div className="sec-sub">NS de Operaciones, Gestión de Clientes y Transportistas · datos del Maestro de Operaciones y de la bitácora</div>
      <div style={{ display: "flex", gap: 6, margin: "8px 0 14px", flexWrap: "wrap" }}>
        {[["ns", "NS Operaciones"], ["gc", "Gestión Cliente"], ["tr", "Transportista"]].map(([k, t]) => <button key={k} style={btn(vista !== k)} onClick={() => setVista(k)}>{t}</button>)}
      </div>
      {vista === "ns" ? <NsOperaciones /> : (
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: 30, textAlign: "center", color: C.suave }}>
          <div style={{ fontWeight: 800, color: C.navy, fontSize: 15, marginBottom: 6 }}>{vista === "gc" ? "Gestión Cliente" : "Transportista"}</div>
          {vista === "gc" ? "En construcción: rige desde enero de 2027 (casos con SLA de la bitácora, solicitudes de justificación y bandeja de Control y Gestión)." : "En construcción: falta definir cómo se ve en el portal del transportista."}
        </div>)}
    </div>
  );
}

function NsOperaciones() {
  const [modo, setModo] = useState("dia");
  const [dia, setDia] = useState(sumarDias(hoyCL(), -1));
  const [mes, setMes] = useState(hoyCL().slice(0, 7));
  const [sup, setSup] = useState(null), [tr, setTr] = useState([]), [err, setErr] = useState(""), [sel, setSel] = useState(null), [op, setOp] = useState("");
  const rango = useMemo(() => {
    if (modo === "dia") return [dia, dia];
    const d0 = `${mes}-01`; const d1 = sumarDias(sumarDias(d0, 32).slice(0, 7) + "-01", -1);
    return [d0, d1 > hoyCL() ? hoyCL() : d1];
  }, [modo, dia, mes]);
  useEffect(() => {
    setSup(null); setErr(""); setSel(null);
    Promise.all([rpc("fn_ns_supervisores", { p_desde: rango[0], p_hasta: rango[1] }), rpc("fn_ns_transportistas", { p_desde: rango[0], p_hasta: rango[1] })])
      .then(([s, t]) => { setSup(s || []); setTr(t || []); })
      .catch((e) => { setSup([]); setErr(e.message.includes("timeout") || e.message.includes("57014") ? "La consulta tardó demasiado: prueba con un día en vez del mes completo." : e.message); });
  }, [rango[0], rango[1]]);   // eslint-disable-line react-hooks/exhaustive-deps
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
        <div style={{ fontWeight: 800, color: C.navy, margin: "4px 0 6px" }}>Por supervisor <span style={{ fontWeight: 400, fontSize: 12, color: C.tenue }}>· pincha una fila para ver sus transportistas</span></div>
        <div style={{ background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, overflowX: "auto", marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead><tr style={{ background: C.fondo, textAlign: "left" }}>{["Operación", "Supervisor", "CECO", "Transportistas", "Cargados", "Entregados", "Devueltos", "Justificadas", "NS ácido", "NS prom. flota"].map((h) => <th key={h} style={{ ...celda, color: C.suave }}>{h}</th>)}</tr></thead>
            <tbody>{sups.map((s) => { const activo = sel && sel.supervisor === s.supervisor && sel.operacion === s.operacion; return (
              <tr key={s.operacion + s.supervisor} onClick={() => setSel(activo ? null : s)} style={{ cursor: "pointer", background: activo ? "#eef4fb" : undefined }}>
                <td style={celda}>{s.operacion}</td><td style={{ ...celda, fontWeight: 700, color: s.supervisor === "(sin supervisor)" ? C.rojo : C.navy }}>{s.supervisor}</td><td style={celda}>{s.cecos}</td>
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
    </div>
  );
}
