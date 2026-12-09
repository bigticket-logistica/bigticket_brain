// ═══════════════════════════════════════════════════════════════════════════
// MANTENEDOR · GRUPO CUIDADO AL CLIENTE (paso 1 del pedido de Adriana, 07-12-2026)
//
// Todo lo que define Cuidado al Cliente se cambia aquí, sin programar:
//   • Responsables  → quién recibe cada caso. NO se edita aquí: sale de
//                     "Supervisores, CECO y reemplazos" (vw_ceco_supervisor_hoy_cl),
//                     respetando los reemplazos. Aquí solo se muestra, con los CECO
//                     sin supervisor (sus casos van a "Por asignar").
//   • Plazos y SLA  → horas por casilla, pausa de los domingos, aviso previo y el
//                     horario de envío de correos (postventa_sla_cl y
//                     postventa_config_cl). Los plazos de la Casilla PNR y de la
//                     Casilla postventa se copian al indicador Gestión Cliente
//                     (fn_gc_proceso_guardar), para que el plazo del supervisor y el
//                     que mide el indicador sean siempre el mismo.
//   • Clientes del portal B2B y B2C → nombre del cliente en el portal y su CECO
//                     (cc_clientes_portal_cl), para la Casilla operador logístico.
//   • Buenas prácticas del Biggy → lo que se le enseña al revisar respuestas
//                     (cc_buenas_practicas_cl); canon-cl las usa al auditar.
//   • Historial de cambios (cc_cambios_cl): quién cambió qué y cuándo.
//
// Lo ven y editan solo las personas de postventa_config_cl.cc_editores
// (Esteban Dussaut, Maycol Olavarría y Adriana Giummarra). Las Automatizaciones
// se suman en el paso 3, junto con la Casilla postventa.
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect } from "react";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";
const NAVY = "#002E5D", AMBAR = "#a16207", VERDE = "#0d8043", ROJO = "#b42318";

async function api(path, o = {}) {
  const r = await fetch(`${CL_URL}/rest/v1/${path}`, {
    method: o.method || "GET",
    headers: Object.assign({ apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, o.headers || {}),
    body: o.body,
  });
  const t = await r.text();
  if (!r.ok) { let m = t; try { const j = JSON.parse(t); m = j.message || j.hint || t; } catch (e) { /* texto */ } throw new Error(String(m).slice(0, 300)); }
  if (!t || !t.trim()) return true;
  try { return JSON.parse(t); } catch (e) { return true; }
}
const suave = async (p, d) => { try { return await api(p); } catch (e) { return d; } };
const rpc = (fn, args) => api(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args || {}) });
const registrar = (mantenedor, detalle, por) => api("cc_cambios_cl", { method: "POST", headers: { Prefer: "return=minimal" },
  body: JSON.stringify({ mantenedor, detalle: String(detalle).slice(0, 600), por }) }).catch(() => {});
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

// Lista de quién ve y edita el grupo (postventa_config_cl.cc_editores).
export async function editoresCC() {
  const x = await suave("postventa_config_cl?clave=eq.cc_editores&select=valor", []);
  return String((x[0] && x[0].valor) || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
}

export const CC_MANTENEDORES = [
  ["automatizaciones", "⚙️ Automatizaciones de la casilla postventa"],
  ["responsables", "👤 Responsables por CECO"],
  ["plazos", "⏱️ Plazos y SLA"],
  ["clientes", "🏬 Clientes del portal B2B y B2C"],
  ["practicas", "🎓 Buenas prácticas del Biggy"],
  ["motivos", "🔒 Motivos de cierre de PNR vencidos"],
  ["cambios", "🕘 Historial de cambios"],
];

export default function CuidadoClienteMant({ sub, quien }) {
  return (
    <div>
      {sub === "automatizaciones" && <Automatizaciones quien={quien} />}
      {sub === "responsables" && <Responsables />}
      {sub === "plazos" && <Plazos quien={quien} />}
      {sub === "clientes" && <ClientesPortal quien={quien} />}
      {sub === "practicas" && <BuenasPracticas quien={quien} />}
      {sub === "motivos" && <MotivosCierre quien={quien} />}
      {sub === "cambios" && <Cambios />}
    </div>
  );
}

// ── Responsables (solo lectura: se editan en Supervisores, CECO y reemplazos) ─
function Responsables() {
  const [filas, setFilas] = useState(null);
  useEffect(() => { suave("vw_ceco_supervisor_hoy_cl?select=*&order=ceco", []).then(setFilas); }, []);
  if (filas === null) return <div className="mt-card mt-sub">Cargando…</div>;
  const sinSup = filas.filter((x) => !x.correos);
  return (
    <div className="mt-card">
      <div className="mt-tit">👤 Quién recibe cada caso hoy</div>
      <div className="mt-sub">
        Cuidado al Cliente no tiene una lista propia de supervisores: cada caso va al supervisor de su CECO según
        <b> Maestro y operación › Supervisores, CECO y reemplazos</b>, y durante un reemplazo, al reemplazante.
        Cuando un CECO tiene más de un supervisor, la tarea les aparece a todos. Para cambiar a alguien, se hace allá.
      </div>
      {sinSup.length > 0 && (
        <div className="mt-msg" style={{ color: ROJO, fontWeight: 700 }}>
          {sinSup.length} CECO sin supervisor: {sinSup.map((x) => x.ceco).join(", ")}. Sus casos van a «Por asignar» hasta que se les asigne uno.
        </div>)}
      <div style={{ overflowX: "auto" }}>
        <table className="mt-tabla" style={{ maxWidth: 900 }}>
          <thead><tr><th>CECO</th><th>Supervisor hoy</th><th>Correo</th><th></th></tr></thead>
          <tbody>{filas.map((x) => (
            <tr key={x.ceco} style={!x.correos ? { background: "#fdecea" } : undefined}>
              <td><b>{x.ceco}</b></td>
              <td>{x.supervisor || <span style={{ color: ROJO, fontWeight: 700 }}>sin supervisor</span>}</td>
              <td style={{ fontSize: 11.5, color: "#64748b" }}>{x.correos || "—"}</td>
              <td>{x.es_reemplazo ? <span style={{ fontSize: 11.5, color: AMBAR, fontWeight: 700 }}>reemplazo vigente</span> : null}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

// ── Plazos y SLA ───────────────────────────────────────────────────────────
// Cada fila agrupa los orígenes de postventa_sla_cl que usan los procesos y las
// vistas de Power BI; gc = proceso del indicador Gestión Cliente que se mantiene igual.
const PLAZOS = [
  { k: "pnr_sup", casilla: "Casilla PNR", quien: "Supervisor: cargar el comprobante en Logistic", origenes: ["pnr_supervisor"], gc: "pnr_meli", desde: "Creación del caso", dom: false },
  { k: "pnr_meli", casilla: "Casilla PNR", quien: "Plazo de Mercado Libre", origenes: ["pnr_meli"], desde: "Creación del reclamo en Logistic", dom: false },
  { k: "postventa", casilla: "Casilla postventa", quien: "Supervisor: responder al mandante", origenes: ["canon_correo", "canon_formulario"], gc: "postventa_ol", desde: "Creación del caso", dom: true },
  { k: "ol_reclamo", casilla: "Casilla operador logístico", quien: "Supervisor: reclamos y consultas", origenes: ["portal_reclamo"], desde: "Llegada del caso al Brain", dom: true },
  { k: "ol_cancel", casilla: "Casilla operador logístico", quien: "Supervisor: cancelación de envío", origenes: ["portal_cancelacion"], desde: "Llegada del caso al Brain", dom: true },
];

function Plazos({ quien }) {
  const [sla, setSla] = useState(null);
  const [cfg, setCfg] = useState({});
  const [edit, setEdit] = useState({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const cargar = async () => {
    const [s, c] = await Promise.all([
      suave("postventa_sla_cl?select=*&order=origen", []),
      suave("postventa_config_cl?clave=in.(envio_desde,envio_hasta)&select=clave,valor", []),
    ]);
    const m = Object.fromEntries((s || []).map((x) => [x.origen, x]));
    setSla(m);
    setCfg(Object.fromEntries((c || []).map((x) => [x.clave, x.valor])));
    setEdit(Object.fromEntries(PLAZOS.map((p) => {
      const b = m[p.origenes[0]] || {};
      return [p.k, { sla: b.sla_horas ?? "", aviso: b.aviso_horas ?? "", dom: !!b.sin_domingos }];
    })));
  };
  useEffect(() => { cargar(); }, []);
  if (sla === null) return <div className="mt-card mt-sub">Cargando…</div>;

  const desde = cfg.envio_desde || "00:00", hasta = cfg.envio_hasta || "00:00";
  const [hDesde, setHDesde] = [edit.__desde ?? desde, (v) => setEdit({ ...edit, __desde: v })];
  const [hHasta, setHHasta] = [edit.__hasta ?? hasta, (v) => setEdit({ ...edit, __hasta: v })];
  const sinHorario = (edit.__sin ?? desde === hasta);

  const guardar = async () => {
    setBusy(true); setMsg("");
    const hechos = [], avisos = [];
    try {
      for (const p of PLAZOS) {
        const e = edit[p.k], b = sla[p.origenes[0]] || {};
        const nSla = Number(e.sla), nAviso = Number(e.aviso);
        if (!(nSla > 0)) throw new Error(`${p.casilla} · ${p.quien}: el plazo debe ser mayor que 0`);
        if (!(nAviso >= 0) || nAviso >= nSla) throw new Error(`${p.casilla} · ${p.quien}: el aviso debe ser menor que el plazo`);
        const cambio = nSla !== Number(b.sla_horas) || nAviso !== Number(b.aviso_horas) || e.dom !== !!b.sin_domingos;
        if (!cambio) continue;
        for (const o of p.origenes) {
          // Quién y cuándo queda en cc_cambios_cl (abajo).
          await api(`postventa_sla_cl?origen=eq.${o}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ sla_horas: nSla, aviso_horas: nAviso, sin_domingos: e.dom }) });
        }
        const txt = `${p.casilla} · ${p.quien}: ${b.sla_horas} h → ${nSla} h · aviso ${b.aviso_horas} → ${nAviso} h · domingos ${b.sin_domingos ? "no cuentan" : "cuentan"} → ${e.dom ? "no cuentan" : "cuentan"}`;
        await registrar("plazos", txt, quien);
        hechos.push(`${p.casilla} (${p.quien.split(":")[0]})`);
        // El indicador Gestión Cliente mide con el mismo plazo.
        if (p.gc) {
          try {
            if (nSla !== Number(b.sla_horas)) await rpc("fn_gc_proceso_guardar", { p_codigo: p.gc, p_campo: "sla_horas", p_valor: String(nSla), p_por: quien });
            if (e.dom !== !!b.sin_domingos) await rpc("fn_gc_proceso_guardar", { p_codigo: p.gc, p_campo: "sin_domingos", p_valor: String(e.dom), p_por: quien });
          } catch (er) { avisos.push(`no se pudo copiar al indicador Gestión Cliente (${er.message}); cámbialo también en Indicadores › Gestión Cliente: reglas`); }
        }
      }
      const nd = sinHorario ? "00:00" : hDesde, nh = sinHorario ? "00:00" : hHasta;
      if (nd !== desde || nh !== hasta) {
        await api("postventa_config_cl?on_conflict=clave", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify([{ clave: "envio_desde", valor: nd, actualizado_por: quien, actualizado_en: new Date().toISOString() },
                                { clave: "envio_hasta", valor: nh, actualizado_por: quien, actualizado_en: new Date().toISOString() }]) });
        await registrar("plazos", `Horario de envío de correos: ${desde === hasta ? "a cualquier hora" : `${desde}–${hasta}`} → ${nd === nh ? "a cualquier hora" : `${nd}–${nh}`}`, quien);
        hechos.push("horario de envío");
      }
      setMsg(hechos.length ? `✓ Guardado: ${hechos.join(", ")}. Rige para los casos que nazcan desde ahora.${avisos.length ? " ⚠ " + avisos.join(" · ") : ""}` : "No había cambios.");
      await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
    finally { setBusy(false); }
  };

  const set = (k, campo, v) => setEdit({ ...edit, [k]: { ...edit[k], [campo]: v } });
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">⏱️ Plazos y SLA por casilla</div>
        <div className="mt-sub">
          El plazo corre desde que nace el caso. Si los domingos no cuentan, sus horas se saltan: un caso del viernes a las 18:00
          con 24 h vence el sábado a las 18:00, y uno del sábado a las 14:00 vence el lunes a las 14:00. El aviso es cuántas horas
          antes de vencer se avisa al supervisor. Los plazos de la Casilla PNR (supervisor) y de la Casilla postventa son los mismos
          que mide el indicador Gestión Cliente: al guardarlos aquí, se copian allá. Un cambio rige para los casos que nazcan desde ese momento.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla" style={{ maxWidth: 1000 }}>
            <thead><tr><th>Casilla</th><th>Quién</th><th>Desde cuándo corre</th><th>Plazo (h)</th><th>Aviso antes (h)</th><th>Domingos no cuentan</th></tr></thead>
            <tbody>{PLAZOS.map((p) => {
              const e = edit[p.k] || {};
              const falta = !sla[p.origenes[0]];
              return (
                <tr key={p.k}>
                  <td><b style={{ color: NAVY }}>{p.casilla}</b></td>
                  <td>{p.quien}</td>
                  <td style={{ fontSize: 11.5, color: "#64748b" }}>{p.desde}</td>
                  <td>{falta ? <span style={{ color: ROJO, fontSize: 11.5 }}>falta la fila {p.origenes[0]}</span>
                    : <input className="mt-in" type="number" min="1" style={{ width: 80 }} value={e.sla} onChange={(ev) => set(p.k, "sla", ev.target.value)} />}</td>
                  <td>{!falta && <input className="mt-in" type="number" min="0" style={{ width: 80 }} value={e.aviso} onChange={(ev) => set(p.k, "aviso", ev.target.value)} />}</td>
                  <td>{!falta && <input type="checkbox" checked={!!e.dom} onChange={(ev) => set(p.k, "dom", ev.target.checked)} />}
                    {!falta && !p.dom && e.dom && <span style={{ fontSize: 11, color: AMBAR }}> el pedido dice que en PNR sí cuentan</span>}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">✉️ Horario de envío de correos automáticos</div>
        <div className="mt-sub">Fuera de este horario, los correos automáticos (aviso PNR a postventa y respuestas del Biggy) quedan guardados y salen apenas se abre. Hora de Chile.</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={sinHorario} onChange={(e) => setEdit({ ...edit, __sin: e.target.checked })} /> Enviar a cualquier hora (sin restricción)
        </label>
        <div style={{ display: "flex", gap: 10, alignItems: "center", opacity: sinHorario ? 0.4 : 1, pointerEvents: sinHorario ? "none" : "auto" }}>
          <span style={{ fontSize: 13 }}>Desde</span><input className="mt-in" type="time" value={hDesde} onChange={(e) => setHDesde(e.target.value)} />
          <span style={{ fontSize: 13 }}>hasta</span><input className="mt-in" type="time" value={hHasta} onChange={(e) => setHHasta(e.target.value)} />
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="mt-btn pri" disabled={busy} onClick={guardar}>{busy ? "Guardando…" : "Guardar plazos y horario"}</button>
        {msg && <span className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : msg.startsWith("No había") ? "#64748b" : ROJO, fontWeight: 600 }}>{msg}</span>}
      </div>
    </div>
  );
}

// ── Clientes del portal B2B y B2C ──────────────────────────────────────────
function ClientesPortal({ quien }) {
  const [filas, setFilas] = useState(null);
  const [cecos, setCecos] = useState([]);
  const [nuevo, setNuevo] = useState({ cliente: "", ceco: "", nota: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [f, c] = await Promise.all([
      suave("cc_clientes_portal_cl?select=*&order=cliente", null),
      suave("vw_ceco_supervisor_hoy_cl?select=ceco,supervisor&order=ceco", []),
    ]);
    setFilas(f); setCecos(c || []);
  };
  useEffect(() => { cargar(); }, []);
  if (filas === null) return <div className="mt-card"><div className="mt-sub" style={{ color: AMBAR }}>Falta correr los SQL del paso 1 (cc_clientes_portal_cl).</div></div>;
  const supDe = (ceco) => (cecos.find((x) => x.ceco === ceco) || {}).supervisor;
  const guardar = async (cliente, cambios, antes) => {
    setMsg("");
    try {
      await api("cc_clientes_portal_cl?on_conflict=cliente", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([{ ...(antes || {}), cliente, ...cambios, actualizado_por: quien, actualizado_en: new Date().toISOString() }]) });
      await registrar("clientes_portal", antes
        ? `${cliente}: ${Object.entries(cambios).map(([k, v]) => `${k} ${antes[k] ?? "—"} → ${v ?? "—"}`).join(" · ")}`
        : `Nuevo cliente ${cliente} → ${cambios.ceco || "sin CECO"}`, quien);
      setMsg(`✓ ${cliente} guardado`); await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const existe = nuevo.cliente.trim() && filas.some((x) => x.cliente.toLowerCase() === nuevo.cliente.trim().toLowerCase());
  return (
    <div className="mt-card">
      <div className="mt-tit">🏬 Clientes del portal B2B y B2C</div>
      <div className="mt-sub">
        Cómo se llama cada cliente en el portal (tal cual lo informa el portal) y a qué CECO corresponde. Cuando un cliente crea un caso en
        su portal, este nombre define el CECO, y el CECO, el supervisor (ej.: Hypnos → HYPNOS_RM). Un cliente que no esté aquí, o que tenga un
        CECO sin supervisor, va a «Por asignar». Los nombres exactos se confirman con el equipo de Luisa.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO, fontWeight: 700 }}>{msg}</div>}
      <table className="mt-tabla" style={{ maxWidth: 1000 }}>
        <thead><tr><th>Cliente en el portal</th><th>CECO</th><th>Supervisor hoy</th><th>Nota</th><th>Activo</th></tr></thead>
        <tbody>
          {filas.map((x) => (
            <tr key={x.cliente} style={{ opacity: x.activo ? 1 : 0.5 }}>
              <td><b style={{ color: NAVY }}>{x.cliente}</b></td>
              <td><select className="mt-in" value={x.ceco || ""} onChange={(e) => guardar(x.cliente, { ceco: e.target.value || null }, x)}>
                <option value="">— sin CECO —</option>{cecos.map((c) => <option key={c.ceco} value={c.ceco}>{c.ceco}</option>)}</select></td>
              <td>{x.ceco ? (supDe(x.ceco) || <span style={{ color: ROJO, fontWeight: 700 }}>sin supervisor → «Por asignar»</span>) : <span style={{ color: ROJO }}>→ «Por asignar»</span>}</td>
              <td><input className="mt-in" style={{ minWidth: 220 }} defaultValue={x.nota || ""} onBlur={(e) => e.target.value.trim() !== (x.nota || "") && guardar(x.cliente, { nota: e.target.value.trim() || null }, x)} /></td>
              <td><input type="checkbox" checked={!!x.activo} onChange={(e) => guardar(x.cliente, { activo: e.target.checked }, x)} /></td>
            </tr>))}
          <tr style={{ background: "#f8fafc" }}>
            <td><input className="mt-in" placeholder="Nombre en el portal" value={nuevo.cliente} onChange={(e) => setNuevo({ ...nuevo, cliente: e.target.value })} /></td>
            <td><select className="mt-in" value={nuevo.ceco} onChange={(e) => setNuevo({ ...nuevo, ceco: e.target.value })}>
              <option value="">— CECO —</option>{cecos.map((c) => <option key={c.ceco} value={c.ceco}>{c.ceco}</option>)}</select></td>
            <td style={{ fontSize: 12, color: "#64748b" }}>{nuevo.ceco ? supDe(nuevo.ceco) || "sin supervisor" : ""}</td>
            <td><input className="mt-in" placeholder="Nota (opcional)" style={{ minWidth: 220 }} value={nuevo.nota} onChange={(e) => setNuevo({ ...nuevo, nota: e.target.value })} /></td>
            <td><button className="mt-btn" disabled={!nuevo.cliente.trim() || existe}
              onClick={async () => { await guardar(nuevo.cliente.trim(), { ceco: nuevo.ceco || null, nota: nuevo.nota.trim() || null, activo: true }); setNuevo({ cliente: "", ceco: "", nota: "" }); }}>
              {existe ? "Ya existe" : "+ Agregar"}</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ── Buenas prácticas del Biggy ─────────────────────────────────────────────
const TIPOS = [["", "Todos los casos"], ["postventa", "Casilla postventa"], ["operador_logistico", "Casilla operador logístico"], ["pnr", "Casilla PNR"]];
function BuenasPracticas({ quien }) {
  const [filas, setFilas] = useState(null);
  const [nuevo, setNuevo] = useState({ cliente: "", tipo_caso: "", texto: "" });
  const [msg, setMsg] = useState("");
  const [ver, setVer] = useState("activas");
  const cargar = async () => setFilas(await suave("cc_buenas_practicas_cl?select=*&order=activa.desc,id.desc", null));
  useEffect(() => { cargar(); }, []);
  if (filas === null) return <div className="mt-card"><div className="mt-sub" style={{ color: AMBAR }}>Falta correr los SQL del paso 1 (cc_buenas_practicas_cl).</div></div>;
  const guardar = async (x, cambios, texto) => {
    setMsg("");
    try {
      await api(`cc_buenas_practicas_cl?id=eq.${x.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ ...cambios, actualizado_por: quien, actualizado_en: new Date().toISOString() }) });
      await registrar("buenas_practicas", `#${x.id}: ${texto}`, quien); setMsg("✓ Guardado"); await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const agregar = async () => {
    setMsg("");
    try {
      await api("cc_buenas_practicas_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ cliente: nuevo.cliente.trim() || null, tipo_caso: nuevo.tipo_caso || null, texto: nuevo.texto.trim(), activa: true, actualizado_por: quien }) });
      await registrar("buenas_practicas", `Nueva: ${nuevo.texto.trim().slice(0, 300)}`, quien);
      setNuevo({ cliente: "", tipo_caso: "", texto: "" }); setMsg("✓ Buena práctica agregada: el Biggy la usa desde su próxima revisión"); await cargar();
    } catch (e) { setMsg("No se pudo agregar: " + e.message); }
  };
  const lista = filas.filter((x) => ver === "todas" || (ver === "activas" ? x.activa : !x.activa));
  return (
    <div className="mt-card">
      <div className="mt-tit">🎓 Buenas prácticas del Biggy</div>
      <div className="mt-sub">
        Lo que se le enseña al Biggy para auditar las respuestas de los supervisores. Escríbelas como una regla corta y concreta, por ejemplo:
        «Si la orden figura entregada, la respuesta debe mencionar la foto o la firma». Las activas se le entregan al Biggy en cada revisión
        (por cliente y tipo de caso, o para todos); al desactivar una, deja de usarla.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO, fontWeight: 700 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 10, marginBottom: 10 }}>
        <label className="mt-lbl">Cliente (vacío = todos)<input className="mt-in" style={{ width: 150 }} value={nuevo.cliente} placeholder="ej.: Canon" onChange={(e) => setNuevo({ ...nuevo, cliente: e.target.value })} /></label>
        <label className="mt-lbl">Tipo de caso<select className="mt-in" value={nuevo.tipo_caso} onChange={(e) => setNuevo({ ...nuevo, tipo_caso: e.target.value })}>
          {TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="mt-lbl" style={{ flex: "1 1 320px" }}>Buena práctica<input className="mt-in" value={nuevo.texto} placeholder="Regla corta para el Biggy" onChange={(e) => setNuevo({ ...nuevo, texto: e.target.value })} /></label>
        <button className="mt-btn pri" disabled={nuevo.texto.trim().length < 10} onClick={agregar}>+ Agregar</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {[["activas", "Activas"], ["inactivas", "Desactivadas"], ["todas", "Todas"]].map(([k, t]) => (
          <button key={k} className={`mt-chip ${ver === k ? "on" : ""}`} onClick={() => setVer(k)}>{t} · {k === "todas" ? filas.length : filas.filter((x) => (k === "activas") === !!x.activa).length}</button>))}
      </div>
      <table className="mt-tabla">
        <thead><tr><th>Cliente</th><th>Tipo de caso</th><th>Buena práctica</th><th>Última edición</th><th>Activa</th></tr></thead>
        <tbody>{lista.map((x) => (
          <tr key={x.id} style={{ opacity: x.activa ? 1 : 0.5 }}>
            <td style={{ width: 120 }}>{x.cliente || <span style={{ color: "#94a3b8" }}>Todos</span>}</td>
            <td style={{ width: 170 }}>{(TIPOS.find((t) => t[0] === (x.tipo_caso || "")) || [0, x.tipo_caso])[1]}</td>
            <td><textarea className="mt-in" rows={2} style={{ width: "100%", boxSizing: "border-box", resize: "vertical" }} defaultValue={x.texto}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.texto && guardar(x, { texto: e.target.value.trim() }, `texto editado: ${e.target.value.trim().slice(0, 300)}`)} /></td>
            <td style={{ fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>{x.actualizado_por || "—"}<div>{fechaHora(x.actualizado_en)}</div></td>
            <td><input type="checkbox" checked={!!x.activa} onChange={(e) => guardar(x, { activa: e.target.checked }, e.target.checked ? "activada" : "desactivada")} /></td>
          </tr>))}
          {!lista.length && <tr><td colSpan={5} className="mt-sub">No hay buenas prácticas en esta lista.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ── Motivos de cierre de PNR vencidos ──────────────────────────────────────
// Lista que ve el supervisor en la bitácora para cerrar una tarea PNR vencida
// (postventa_config_cl.pnr_motivos_cierre, un motivo por línea). "Otro" siempre
// está al final y pide escribir el motivo.
function MotivosCierre({ quien }) {
  const [texto, setTexto] = useState(null);
  const [antes, setAntes] = useState("");
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const x = await suave("postventa_config_cl?clave=eq.pnr_motivos_cierre&select=valor", []);
    const v = (x[0] && x[0].valor) || "";
    setTexto(v); setAntes(v);
  };
  useEffect(() => { cargar(); }, []);
  if (texto === null) return <div className="mt-card mt-sub">Cargando…</div>;
  const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  const guardar = async () => {
    setMsg("");
    if (!lineas.length) { setMsg("Deja al menos un motivo."); return; }
    try {
      const valor = lineas.join("\n");
      await api("postventa_config_cl?on_conflict=clave", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([{ clave: "pnr_motivos_cierre", valor, actualizado_por: quien, actualizado_en: new Date().toISOString() }]) });
      await registrar("motivos_cierre", `Motivos: ${antes.split("\n").filter(Boolean).join(" | ") || "—"} → ${lineas.join(" | ")}`, quien);
      setMsg("✓ Guardado: la bitácora muestra esta lista desde ahora."); await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  return (
    <div className="mt-card">
      <div className="mt-tit">🔒 Motivos de cierre de PNR vencidos</div>
      <div className="mt-sub">
        Cuando una tarea PNR vence, no se borra sola: el supervisor la cierra en su bitácora eligiendo uno de estos motivos, y el cierre
        queda en el historial del PNR. Escribe un motivo por línea. «Otro (escribir)» se agrega siempre al final y le pide al supervisor que lo explique.
      </div>
      <textarea className="mt-in" rows={8} style={{ width: "100%", maxWidth: 640, boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }}
        value={texto} onChange={(e) => setTexto(e.target.value)} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
        <button className="mt-btn pri" disabled={texto === antes} onClick={guardar}>Guardar motivos</button>
        <span className="mt-sub">{lineas.length} motivos + «Otro (escribir)»</span>
        {msg && <span className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO, fontWeight: 600 }}>{msg}</span>}
      </div>
    </div>
  );
}

// ── Automatizaciones de la Casilla postventa ───────────────────────────────
// Reglas que asignan solo cada correo que llega a postventa@ (cc_reglas_cl).
// Se evalúan en orden y gana la primera que calza; lo que no calza queda en
// "Por asignar". canon-cl.cjs usa exactamente la misma comparación (calzaRegla):
// sin mayúsculas ni tildes, y "contiene", "termina en" o "empieza con".
const CAMPOS = [["asunto", "Asunto"], ["remitente", "Remitente"], ["cuerpo", "Cuerpo del correo"]];
const OPERADORES = [["contiene", "contiene"], ["termina_en", "termina en"], ["empieza_con", "empieza con"]];
const normTxt = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function calzaRegla(r, m) {
  const valor = normTxt(r.campo === "remitente" ? m.de_correo : r.campo === "cuerpo" ? m.cuerpo : m.asunto);
  const t = normTxt(r.texto);
  if (!t) return false;
  if (r.operador === "termina_en") return valor.endsWith(t);
  if (r.operador === "empieza_con") return valor.startsWith(t);
  return valor.includes(t);
}
const describeAsignacion = (r) => r.asignacion === "ceco" ? `CECO fijo ${r.ceco || "—"}`
  : `Busca la orden en DispatchTrack: comuna de RM va a ${r.ceco_rm || "—"}, comuna de la V región va a ${r.ceco_v || "—"}`;
const REGLA_VACIA = { campo: "remitente", operador: "termina_en", texto: "", cliente: "", asignacion: "dt_comuna", ceco: "", ceco_rm: "", ceco_v: "", activa: true };

function Automatizaciones({ quien }) {
  const [reglas, setReglas] = useState(null);
  const [cecos, setCecos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [form, setForm] = useState(null);           // regla en edición (nueva o existente)
  const [prueba, setPrueba] = useState({ asunto: "", de_correo: "", cuerpo: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [r, c, m] = await Promise.all([
      suave("cc_reglas_cl?select=*&order=orden,id", null),
      suave("vw_ceco_supervisor_hoy_cl?select=ceco,supervisor,correos&order=ceco", []),
      suave("vw_cecos_mant_cl?select=cliente", []),
    ]);
    setReglas(r); setCecos(c || []);
    setClientes([...new Set([...(m || []).map((x) => x.cliente), ...((r || []).map((x) => x.cliente))].filter(Boolean))].sort());
  };
  useEffect(() => { cargar(); }, []);
  if (reglas === null) return <div className="mt-card"><div className="mt-sub" style={{ color: AMBAR }}>Falta correr los SQL del paso 3 (cc_reglas_cl).</div></div>;
  const supDe = (k) => (cecos.find((x) => x.ceco === k) || {}).supervisor;
  const opcionCeco = (k) => <option key={k.ceco} value={k.ceco}>{k.ceco} · {k.supervisor || "sin supervisor"}</option>;

  const guardar = async () => {
    setMsg("");
    const f = form;
    if (!f.texto.trim()) { setMsg("Escribe el texto de la condición."); return; }
    if (f.asignacion === "ceco" && !f.ceco) { setMsg("Elige el CECO fijo."); return; }
    if (f.asignacion === "dt_comuna" && !f.ceco_rm && !f.ceco_v) { setMsg("Elige al menos el CECO de RM o el de la V región."); return; }
    const fila = { campo: f.campo, operador: f.operador, texto: f.texto.trim(), cliente: f.cliente.trim() || null, asignacion: f.asignacion,
      ceco: f.asignacion === "ceco" ? f.ceco : null, ceco_rm: f.asignacion === "dt_comuna" ? f.ceco_rm || null : null,
      ceco_v: f.asignacion === "dt_comuna" ? f.ceco_v || null : null, activa: !!f.activa, actualizado_por: quien, actualizado_en: new Date().toISOString() };
    const txt = `Si ${(CAMPOS.find((c) => c[0] === fila.campo) || [])[1]} ${(OPERADORES.find((o) => o[0] === fila.operador) || [])[1]} «${fila.texto}» → ${fila.cliente || "sin cliente"} · ${describeAsignacion(fila)}${fila.activa ? "" : " (inactiva)"}`;
    try {
      if (f.id) {
        await api(`cc_reglas_cl?id=eq.${f.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(fila) });
        await registrar("automatizaciones", `Regla ${f.orden} editada: ${txt}`, quien);
      } else {
        const orden = reglas.length ? Math.max(...reglas.map((x) => Number(x.orden) || 0)) + 1 : 1;
        await api("cc_reglas_cl", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...fila, orden }) });
        await registrar("automatizaciones", `Regla nueva ${orden}: ${txt}`, quien);
      }
      setForm(null); setMsg("✓ Regla guardada: rige para los correos que lleguen desde ahora."); await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const mover = async (i, d) => {
    const a = reglas[i], b = reglas[i + d];
    if (!b) return;
    try {
      await api(`cc_reglas_cl?id=eq.${a.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ orden: b.orden }) });
      await api(`cc_reglas_cl?id=eq.${b.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ orden: a.orden }) });
      await registrar("automatizaciones", `Orden: la regla «${a.texto}» pasa a la posición ${b.orden} y «${b.texto}» a la ${a.orden}`, quien);
      await cargar();
    } catch (e) { setMsg("No se pudo ordenar: " + e.message); }
  };
  const activar = async (r) => {
    try {
      await api(`cc_reglas_cl?id=eq.${r.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ activa: !r.activa, actualizado_por: quien, actualizado_en: new Date().toISOString() }) });
      await registrar("automatizaciones", `Regla ${r.orden} «${r.texto}» ${r.activa ? "desactivada" : "activada"}`, quien);
      await cargar();
    } catch (e) { setMsg("No se pudo cambiar: " + e.message); }
  };

  // Prueba: qué regla calza con un correo de ejemplo (también la que se está editando).
  const activas = reglas.filter((r) => r.activa);
  const hayPrueba = prueba.asunto.trim() || prueba.de_correo.trim() || prueba.cuerpo.trim();
  const gana = hayPrueba ? activas.find((r) => calzaRegla(r, prueba)) : null;
  const calzaForm = hayPrueba && form && form.texto.trim() ? calzaRegla(form, prueba) : null;
  const ordenesPrueba = [...new Set(`${prueba.asunto} ${prueba.cuerpo}`.match(/(?<![\d+])\d{7,10}(?!\d)/g) || [])];

  const F = form;
  const setF = (k, v) => setForm({ ...form, [k]: v });
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">⚙️ Automatizaciones · reglas que asignan solo cada correo de la Casilla postventa</div>
        <div className="mt-sub">
          Se evalúan en orden: gana la primera que calza. Lo que no calza con ninguna queda en «Por asignar» para la ejecutiva. El supervisor siempre sale del CECO
          según Supervisores, CECO y reemplazos (por eso aquí se elige el CECO y no la persona). Para Canon se busca la orden en DispatchTrack, porque Canon tiene dos
          operaciones y solo la comuna dice cuál corresponde. Cada cambio queda en el historial con quién y cuándo.
        </div>
        {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO, fontWeight: 700 }}>{msg}</div>}
        <table className="mt-tabla">
          <thead><tr><th>Orden</th><th>Si el correo…</th><th>Cliente</th><th>Entonces se asigna a…</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {reglas.map((r, i) => (
              <tr key={r.id} style={{ opacity: r.activa ? 1 : .55, background: gana && gana.id === r.id ? "#e9f3ef" : undefined }}>
                <td style={{ whiteSpace: "nowrap" }}><b>{r.orden}</b>
                  <button className="mt-btn" style={{ marginLeft: 6, padding: "1px 6px" }} disabled={i === 0} onClick={() => mover(i, -1)}>▲</button>
                  <button className="mt-btn" style={{ padding: "1px 6px" }} disabled={i === reglas.length - 1} onClick={() => mover(i, 1)}>▼</button></td>
                <td>{(CAMPOS.find((c) => c[0] === r.campo) || [])[1]} {(OPERADORES.find((o) => o[0] === r.operador) || [])[1]} <b>«{r.texto}»</b></td>
                <td>{r.cliente || "—"}</td>
                <td style={{ fontSize: 12 }}>{describeAsignacion(r)}
                  {r.asignacion === "ceco" && r.ceco && <div style={{ color: "#64748b" }}>{supDe(r.ceco) || <span style={{ color: ROJO }}>sin supervisor → «Por asignar»</span>}</div>}</td>
                <td><button className={`mt-chip ${r.activa ? "on" : ""}`} onClick={() => activar(r)}>{r.activa ? "Activa" : "Inactiva"}</button></td>
                <td><button className="mt-btn" onClick={() => setForm({ ...REGLA_VACIA, ...r, cliente: r.cliente || "", ceco: r.ceco || "", ceco_rm: r.ceco_rm || "", ceco_v: r.ceco_v || "" })}>Editar</button></td>
              </tr>))}
            <tr style={{ background: "#f8fafc" }}><td><b>Final</b></td><td>no calza con ninguna regla</td><td>Sin identificar</td><td colSpan={3}>Queda en «Por asignar» de la Casilla postventa, para la ejecutiva de Cuidado al Cliente</td></tr>
          </tbody>
        </table>
        {!F && <button className="mt-btn pri" style={{ marginTop: 10 }} onClick={() => setForm({ ...REGLA_VACIA })}>+ Nueva regla</button>}
      </div>

      {F && (
        <div className="mt-card" style={{ borderColor: NAVY }}>
          <div className="mt-tit">{F.id ? `Editar la regla ${F.orden}` : "Nueva regla"}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 8 }}>
            <label className="mt-lbl">Si el campo<select className="mt-in" value={F.campo} onChange={(e) => setF("campo", e.target.value)}>{CAMPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label className="mt-lbl">Condición<select className="mt-in" value={F.operador} onChange={(e) => setF("operador", e.target.value)}>{OPERADORES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label className="mt-lbl" style={{ flex: "1 1 200px" }}>Texto<input className="mt-in" value={F.texto} placeholder="ej.: @canontex.cl" onChange={(e) => setF("texto", e.target.value)} /></label>
            <label className="mt-lbl">El cliente es<input className="mt-in" list="cc-clientes" value={F.cliente} placeholder="ej.: Canon" onChange={(e) => setF("cliente", e.target.value)} />
              <datalist id="cc-clientes">{clientes.map((c) => <option key={c} value={c} />)}</datalist></label>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 8 }}>
            <label className="mt-lbl">Y se asigna a<select className="mt-in" value={F.asignacion} onChange={(e) => setF("asignacion", e.target.value)}>
              <option value="dt_comuna">Buscar la orden y asignar por comuna</option><option value="ceco">Un CECO fijo (su supervisor según el Mantenedor)</option></select></label>
            {F.asignacion === "ceco" ? (
              <label className="mt-lbl">CECO<select className="mt-in" value={F.ceco} onChange={(e) => setF("ceco", e.target.value)}><option value="">— Elegir —</option>{cecos.map(opcionCeco)}</select></label>
            ) : (<>
              <label className="mt-lbl">Comuna de RM va a<select className="mt-in" value={F.ceco_rm} onChange={(e) => setF("ceco_rm", e.target.value)}><option value="">— Ninguno —</option>{cecos.map(opcionCeco)}</select></label>
              <label className="mt-lbl">Comuna de la V región va a<select className="mt-in" value={F.ceco_v} onChange={(e) => setF("ceco_v", e.target.value)}><option value="">— Ninguno —</option>{cecos.map(opcionCeco)}</select></label>
            </>)}
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={!!F.activa} onChange={(e) => setF("activa", e.target.checked)} /> Activa</label>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="mt-btn pri" onClick={guardar}>Guardar regla</button>
            <button className="mt-btn" onClick={() => { setForm(null); setMsg(""); }}>Cancelar</button>
          </div>
        </div>)}

      <div className="mt-card">
        <div className="mt-tit">🧪 Probar con un correo</div>
        <div className="mt-sub">Escribe un asunto y un remitente de ejemplo (y si quieres, parte del cuerpo) para ver qué regla lo asignaría antes de activarla.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <input className="mt-in" style={{ flex: "1 1 260px" }} placeholder="Asunto" value={prueba.asunto} onChange={(e) => setPrueba({ ...prueba, asunto: e.target.value })} />
          <input className="mt-in" style={{ flex: "1 1 220px" }} placeholder="Remitente (correo)" value={prueba.de_correo} onChange={(e) => setPrueba({ ...prueba, de_correo: e.target.value })} />
          <input className="mt-in" style={{ flex: "1 1 260px" }} placeholder="Cuerpo (opcional)" value={prueba.cuerpo} onChange={(e) => setPrueba({ ...prueba, cuerpo: e.target.value })} />
        </div>
        {hayPrueba && (
          <div className="mt-msg" style={{ marginTop: 10, fontWeight: 600, color: gana ? VERDE : ROJO }}>
            {gana ? <>Calza con la regla {gana.orden} · {gana.cliente || "sin cliente"}. {describeAsignacion(gana)}.
              {gana.asignacion === "dt_comuna" && <> {ordenesPrueba.length ? `Buscaría en DispatchTrack: ${ordenesPrueba.join(", ")}.` : "No trae un número de orden: quedaría en «Por asignar»."}</>}
              {gana.asignacion === "ceco" && <> Va a {supDe(gana.ceco) || "nadie: el CECO no tiene supervisor y quedaría en «Por asignar»"}.</>}</>
              : "No calza con ninguna regla activa: quedaría en «Por asignar»."}
            {calzaForm !== null && <div style={{ color: calzaForm ? VERDE : AMBAR, marginTop: 4 }}>La regla que estás editando {calzaForm ? "sí" : "no"} calza con este correo.</div>}
          </div>)}
      </div>
    </div>
  );
}

// ── Historial de cambios ───────────────────────────────────────────────────
const NOMBRE_MANT = { motivos_cierre: "Motivos de cierre PNR", plazos: "Plazos y SLA", clientes_portal: "Clientes del portal", buenas_practicas: "Buenas prácticas", automatizaciones: "Automatizaciones" };
function Cambios() {
  const [filas, setFilas] = useState(null);
  useEffect(() => { suave("cc_cambios_cl?select=*&order=id.desc&limit=300", null).then(setFilas); }, []);
  if (filas === null) return <div className="mt-card"><div className="mt-sub" style={{ color: AMBAR }}>Falta correr los SQL del paso 1 (cc_cambios_cl).</div></div>;
  return (
    <div className="mt-card">
      <div className="mt-tit">🕘 Historial de cambios de Cuidado al Cliente</div>
      <div className="mt-sub">Cada cambio en estos mantenedores, con quién lo hizo y cuándo. Los cambios de supervisores y reemplazos quedan en su propio mantenedor.</div>
      <table className="mt-tabla">
        <thead><tr><th>Cuándo</th><th>Quién</th><th>Mantenedor</th><th>Cambio</th></tr></thead>
        <tbody>{filas.map((x) => (
          <tr key={x.id}><td style={{ whiteSpace: "nowrap" }}>{fechaHora(x.creado_en)}</td><td>{x.por || "—"}</td>
            <td>{NOMBRE_MANT[x.mantenedor] || x.mantenedor}</td><td>{x.detalle}</td></tr>))}
          {!filas.length && <tr><td colSpan={4} className="mt-sub">Todavía no hay cambios registrados.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
