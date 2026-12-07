// ═══════════════════════════════════════════════════════════════════════════
// MANTENEDOR · CHILE
// Todo lo que define quién está a cargo de qué, en un solo lugar:
//   • Reemplazos           → quién cubre un CECO entre dos fechas (vacaciones,
//                            licencia, feriado…). En esas fechas el reemplazante
//                            ve el CECO en su bitácora con sus tareas obligatorias,
//                            el titular deja de verlo, y el Maestro le asigna los
//                            viajes de esos días (supervisor_reemplazos_cl).
//   • Supervisores y CECO  → los supervisores del Maestro (supervisores_cl) y los
//                            CECO que cada uno ve en la bitácora (supervisores_bt).
//                            Antes estaba en Maestro → Vehículos BT.
//   • Centros de colecta   → a qué CECO va cada centro de first mile de MELI
//                            (centros_colecta_cl: CLRM03 y CLRM04 → ML_RM_SRM1).
//   • Justificación de     → qué motivos de devolución se justifican solos: suben
//     devoluciones           el NS de la ruta y su pago (motivos_justificacion_cl).
//   • Pago de hitos        → montos de los hitos.
// CUIDADO DE ACTIVO (grupo aparte, 19-11-2026): TODOS sus mantenedores viven aquí,
//   ordenados por tema (General, Mantenciones, Auditorías, GPS y bitácora, WhatsApp).
//   La lista sale de CA_MANTENEDORES de CuidadoActivo.jsx; cada uno se dibuja allí.
//   Antes estaban repartidos en Cuidado de Activo (Mantenedores, Configuración y
//   Mantenciones); esas pestañas ahora avisan que se movieron aquí.
//
// Habla con la API REST del proyecto de Chile por fetch, igual que el Maestro.
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect, useMemo } from "react";
import { CalendarioRango, fechaCorta, difDias } from "./Maestro";
import CuidadoActivoCL, { CA_MANTENEDORES } from "./CuidadoActivo";
import { MantAccesosCL } from "./AccesosAvisos";
import CuidadoClienteMant, { CC_MANTENEDORES, editoresCC } from "./CuidadoClienteMant";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";
const NAVY = "#002E5D";
const AMBAR = "#a16207";
const VERDE = "#0d8043";
const ROJO = "#b42318";

// Supabase entrega como máximo 1.000 filas por consulta: si una lectura pide más, se trae por páginas y se juntan.
async function api(path, opciones) {
  const o = opciones || {};
  const lim = (path.match(/[?&]limit=(\d+)/) || [])[1];
  if (!o.method && lim && Number(lim) > 1000) {
    const total = Number(lim), base = path.replace(/([?&])limit=\d+&?/, "$1").replace(/[?&]$/, "");
    const sep = base.includes("?") ? "&" : "?";
    let todo = [];
    for (let off = 0; off < total; off += 1000) {
      const pag = await api1(`${base}${sep}offset=${off}&limit=${Math.min(1000, total - off)}`, o);
      if (!Array.isArray(pag)) return pag;
      todo = todo.concat(pag);
      if (pag.length < 1000) break;
    }
    return todo;
  }
  return api1(path, o);
}
async function api1(path, opciones) {
  const o = opciones || {};
  const r = await fetch(`${CL_URL}/rest/v1/${path}`, {
    method: o.method || "GET",
    headers: Object.assign({ apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, o.headers || {}),
    body: o.body,
  });
  const texto = await r.text();
  if (!r.ok) {
    let m = texto;
    try { const j = JSON.parse(texto); m = j.message || j.hint || texto; } catch (e) { /* texto plano */ }
    throw new Error(String(m).slice(0, 300));
  }
  if (!texto || !texto.trim()) return true;
  try { return JSON.parse(texto); } catch (e) { return true; }
}
const apiSuave = async (path, porDefecto) => { try { return await api(path); } catch (e) { return porDefecto; } };
const rpc = (fn, args) => api(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args || {}) });

const hoyCL = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const sumar = (s, k) => { const [y, m, d] = s.split("-").map(Number); const x = new Date(y, m - 1, d + k);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const listaCecos = (t) => [...new Set(String(t || "").split(",").map(x => x.trim().toUpperCase().replace(/\s+/g, " ")).filter(Boolean))];
const arr = (v) => (Array.isArray(v) ? v : []);
const MOTIVOS = ["Vacaciones", "Licencia médica", "Feriado", "Capacitación", "Permiso", "Otro"];

const CSS = `
.mt-wrap{font-family:inherit;color:#1f2937;}
.mt-card{background:#fff;border:1px solid #e6e9ef;border-radius:12px;padding:14px 16px;margin-bottom:14px;}
.mt-tit{font-size:14px;font-weight:800;color:${NAVY};}
.mt-sub{font-size:12px;color:#64748b;line-height:1.6;margin:3px 0 10px;max-width:980px;}
.mt-btn{border:1px solid ${NAVY};background:#fff;color:${NAVY};border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;}
.mt-btn:hover{background:${NAVY};color:#fff;}
.mt-btn:disabled{opacity:.55;cursor:default;}
.mt-btn.pri{background:${NAVY};color:#fff;}
.mt-btn.rojo{border-color:${ROJO};color:${ROJO};}
.mt-btn.rojo:hover{background:${ROJO};color:#fff;}
.mt-chip{border:1px solid #dfe4ec;background:#fff;border-radius:20px;padding:5px 12px;font-size:12.5px;cursor:pointer;font-family:inherit;color:#334155;}
.mt-chip.on{background:${NAVY};border-color:${NAVY};color:#fff;}
.mt-in{border:1px solid #dfe4ec;border-radius:8px;padding:6px 10px;font-size:12.5px;font-family:inherit;color:#1f2937;background:#fff;}
.mt-lbl{display:flex;flex-direction:column;gap:3px;font-size:10.5px;color:#64748b;font-weight:600;}
.mt-tabla{width:100%;border-collapse:collapse;font-size:12px;background:#fff;}
.mt-tabla th{background:${NAVY};color:#fff;font-size:10.5px;text-align:left;padding:7px 9px;letter-spacing:.3px;}
.mt-tabla td{padding:7px 9px;border-bottom:1px solid #eef1f5;vertical-align:middle;}
.mt-tabla tr:hover td{background:#f7faff;}
.mt-msg{font-size:12.5px;margin:6px 0;}
/* El calendario usa las clases del Maestro */
.mj-btn{border:1px solid ${NAVY};background:#fff;color:${NAVY};border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;}
.mj-btn:hover{background:${NAVY};color:#fff;}
.mj-chip{border:1px solid #dfe4ec;background:#fff;border-radius:20px;padding:4px 11px;font-size:12px;cursor:pointer;font-family:inherit;color:#334155;}
.mj-chip:hover{border-color:${NAVY};color:${NAVY};}
`;

const MAESTRO_MANT = [["vehiculos", "🚐 Vehículos (maestro único)"], ["empresas", "🏢 Empresas (terceros)"], ["sites", "📍 Sites de carga"], ["glosario", "📖 Glosario del Maestro"], ["cecos", "🏢 CECO y centros MELI"], ["dt", "🚚 Clientes DispatchTrack"], ["supervisores", "👤 Supervisores, CECO y reemplazos"], ["lideres", "👥 Líderes y supervisores"], ["colectas", "📦 Centros de colecta"],
  ["justif", "⚖️ Justificación de devoluciones"], ["hitos", "💲 Pago de hitos"], ["categorias", "🏷️ Categorías de observación"]];

export default function ModuloMantenedorCL({ usuario } = {}) {
  const [vista, setVista] = useState("reemplazos");
  const quien = (usuario && (usuario.nombre || usuario.email)) || "brain";
  const grupos = [...new Set(CA_MANTENEDORES.map((x) => x[2]))];
  const esCA = vista.startsWith("ca:");
  // Grupo Cuidado al Cliente: solo lo ven quienes están en postventa_config_cl.cc_editores.
  const [verCC, setVerCC] = useState(false);
  useEffect(() => { editoresCC().then((l) => setVerCC(l.includes(String((usuario && usuario.email) || "").toLowerCase()))); }, [usuario]);
  const titulo = (t, c) => <div style={{ fontSize: 11, fontWeight: 800, color: c || NAVY, letterSpacing: ".4px", textTransform: "uppercase", margin: "2px 0 6px" }}>{t}</div>;
  return (
    <div className="mt-wrap">
      <style>{CSS}</style>
      <div className="mt-card" style={{ padding: "10px 14px" }}>
        {titulo("Maestro y operación")}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {MAESTRO_MANT.map(([k, t]) => <button key={k} className={`mt-chip ${vista === k ? "on" : ""}`} onClick={() => setVista(k)}>{t}</button>)}
        </div>
      </div>
      <div className="mt-card" style={{ padding: "10px 14px" }}>
        {titulo("🔐 Brain: accesos y avisos")}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className={`mt-chip ${vista === "accesos" ? "on" : ""}`} onClick={() => setVista("accesos")}>👁 Quién ve qué · 🔔 avisos y sonidos · ↺ reemplazos</button>
        </div>
      </div>
      <div className="mt-card" style={{ padding: "10px 14px" }}>
        {titulo("📊 Indicadores")}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className={`mt-chip ${vista === "gc" ? "on" : ""}`} onClick={() => setVista("gc")}>🎯 Gestión Cliente: reglas</button>
        </div>
      </div>
      {verCC && (
        <div className="mt-card" style={{ padding: "10px 14px", borderColor: vista.startsWith("cc:") ? NAVY : undefined }}>
          {titulo("💬 Cuidado al Cliente")}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {CC_MANTENEDORES.map(([k, t]) => <button key={k} className={`mt-chip ${vista === "cc:" + k ? "on" : ""}`} onClick={() => setVista("cc:" + k)}>{t}</button>)}
          </div>
        </div>
      )}
      <div className="mt-card" style={{ padding: "10px 14px", borderColor: esCA ? "#FF6600" : undefined }}>
        {titulo("🛠️ Cuidado de Activo", "#c2410c")}
        {grupos.map((g) => (
          <div key={g} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, minWidth: 110 }}>{g}</span>
            {CA_MANTENEDORES.filter((x) => x[2] === g).map(([k, t]) => (
              <button key={k} className={`mt-chip ${vista === "ca:" + k ? "on" : ""}`} onClick={() => setVista("ca:" + k)}>{t}</button>
            ))}
          </div>
        ))}
      </div>
      {vista === "vehiculos" && <Vehiculos quien={quien} usuario={usuario} />}
      {vista === "sites" && <Sites quien={quien} usuario={usuario} />}
      {vista === "empresas" && <Empresas quien={quien} usuario={usuario} />}
      {vista === "glosario" && <Glosario />}
      {vista === "cecos" && <CecosCentros quien={quien} />}
      {vista === "dt" && <ClientesDT quien={quien} />}
      {(vista === "supervisores" || vista === "reemplazos") && <SupervisoresTodo quien={quien} />}
      {vista === "colectas" && <CentrosColecta quien={quien} />}
      {vista === "justif" && <JustificacionDevoluciones quien={quien} />}
      {vista === "hitos" && <PagoHitos quien={quien} />}
      {vista === "lideres" && <Lideres quien={quien} />}
      {vista === "categorias" && <CategoriasObs quien={quien} />}
      {vista === "accesos" && <MantAccesosCL usuario={usuario} />}
      {vista === "gc" && <GestionClienteReglas quien={quien} usuario={usuario} />}
      {verCC && vista.startsWith("cc:") && <CuidadoClienteMant sub={vista.slice(3)} quien={quien} />}
      {esCA && (
        <div>
          <div className="mt-sub">Cuidado de Activo › {(CA_MANTENEDORES.find((x) => "ca:" + x[0] === vista) || [])[2]} › <b>{(CA_MANTENEDORES.find((x) => "ca:" + x[0] === vista) || [])[1]}</b></div>
          <CuidadoActivoCL usuario={usuario} sub={"ca_mant:" + vista.slice(3)} />
        </div>
      )}
    </div>
  );
}

// ── Reemplazos ─────────────────────────────────────────────────────────────
// ═══ V-01 · Mantenedor único de vehículos (Ajustes del 25-11) ═══
// Fuente única: ca_activos_cl. Al guardar alimenta el portal de terceros, el Maestro (operación y Vehículos BT) y
// Cuidado de Activo. El «tipo para tarifa» solo cambia Vehículos BT si se cambia a propósito (con aviso).
// Editan Cuidado de Activo (veh_editores) y superadmin; el resto solo ve. Cada cambio queda con quién y cuándo.
const VEH_ESTADOS = ["ACTIVO", "INACTIVO", "VENDIDO", "SINIESTRADO", "DEVUELTO"];
const VEH_TARIFAS = ["COMBUSTION", "ELECTRICA", "BIG VAN", "COMBUSTION LARGE VAN"];
const VEH_CAMPOS = [
  ["Operación", [["ceco", "CECO"], ["site", "Site de carga", "site"], ["estado", "Status", "estado"], ["estado_motivo", "Motivo del status"]]],
  ["Vehículo", [["tipo_vehiculo", "Tipo (camioneta, camión…)"], ["energia", "Energía", "energia"], ["tipo_tarifa", "Tipo para tarifa", "tarifa"], ["marca", "Marca"], ["modelo", "Modelo"], ["anio", "Año", "num"], ["color", "Color"], ["vin", "Chasis o VIN"], ["motor", "Motor"], ["valor_compra", "Valor de compra", "num"]]],
  ["Empresa (tercero)", [["empresa", "Empresa", "empresa"], ["rut_empresa", "RUT empresa"], ["propietario", "Propietario (padrón)"], ["propietario_rut", "RUT propietario"]]],
  ["Estacionamiento y traslado", [["direccion_estacionamiento", "Dirección de estacionamiento", "largo"], ["km_domicilio_site", "Km domicilio–site (solo ida)", "num"]]],
  ["Documentos", [["soap_vence", "SOAP vence", "fecha"], ["rt_vence", "Revisión técnica vence", "fecha"], ["permiso_vence", "Permiso de circulación vence", "fecha"]]],
  ["Seguro y leasing", [["seguro_proveedor", "Aseguradora"], ["seguro_poliza", "Póliza"], ["seguro_vence", "Seguro vence", "fecha"], ["leasing_banco", "Banco leasing"], ["leasing_vence", "Leasing vence", "fecha"]]],
  ["Otros", [["observacion", "Observación", "largo"]]],
];
function puedeEditarVeh(usuario, editores) {
  if (!usuario) return false;
  if (usuario.rol === "superadmin") return true;
  const mail = String(usuario.email || "").toLowerCase();
  return !!mail && String(editores || "").toLowerCase().split(",").map((x) => x.trim()).includes(mail);
}
function Vehiculos({ quien, usuario }) {
  const [filas, setFilas] = useState(null);
  const [sites, setSites] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [editores, setEditores] = useState("");
  const [f, setF] = useState({ texto: "", estado: "ACTIVO", ceco: "", falta: "", tarifa: "" });
  const [ed, setEd] = useState(null);         // { nuevo, orig, datos }
  const [hist, setHist] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const cargar = async () => {
    const [v, s, e, c] = await Promise.all([
      apiSuave("ca_activos_cl?select=*&order=patente&limit=3000", []),
      apiSuave("ca_sites_cl?select=*&order=codigo", []),
      apiSuave("portal_empresas_cl?select=*&limit=2000", []),
      apiSuave("ca_config_cl?clave=eq.veh_editores&select=valor", []),
    ]);
    setFilas(v || []); setSites(s || []); setEmpresas(e || []); setEditores((c || [])[0]?.valor || "");
  };
  useEffect(() => { cargar(); }, []);
  if (filas === null) return <div className="mt-card">Cargando vehículos…</div>;
  const puede = puedeEditarVeh(usuario, editores);
  const cecos = [...new Set(filas.map((x) => x.ceco).filter(Boolean))].sort();
  const nomEmp = (x) => x.razon_social || x.empresa || x.nombre || "";
  const rutEmp = (x) => x.rut || x.rut_empresa || "";
  const vis = filas.filter((x) => (f.estado === "TODOS" || (f.estado === "ACTIVO" ? (x.estado || "ACTIVO").toUpperCase() === "ACTIVO" : (x.estado || "ACTIVO").toUpperCase() !== "ACTIVO"))
    && (!f.ceco || (f.ceco === "__sin" ? !x.ceco : x.ceco === f.ceco))
    && (!f.tarifa || (f.tarifa === "__sin" ? !x.tipo_tarifa : x.tipo_tarifa === f.tarifa))
    && (!f.falta || (f.falta === "dir" ? !x.direccion_estacionamiento : f.falta === "site" ? !x.site : f.falta === "km" ? x.km_domicilio_site === null || x.km_domicilio_site === undefined : f.falta === "empresa" ? !x.rut_empresa : !x.tipo_tarifa))
    && (!f.texto || `${x.patente} ${x.empresa || ""} ${x.marca || ""} ${x.modelo || ""} ${x.ceco || ""} ${x.direccion_estacionamiento || ""}`.toLowerCase().includes(f.texto.toLowerCase())));
  const abrir = (x) => { setMsg(""); setHist(null); setEd({ nuevo: !x, orig: x || {}, datos: x ? { ...x } : { patente: "", estado: "ACTIVO" } }); };
  const guardar = async () => {
    const d = ed.datos, o = ed.orig, cambios = {};
    const pat = String(d.patente || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (ed.nuevo && pat.length < 5) { setMsg("Escribe una patente válida."); return; }
    if (ed.nuevo && filas.some((x) => x.patente === pat)) { setMsg(`La ${pat} ya existe: búscala en la lista.`); return; }
    VEH_CAMPOS.forEach(([, cs]) => cs.forEach(([k, , t]) => {
      let v = d[k]; if (v === "") v = null;
      if ((t === "num") && v !== null && v !== undefined) v = Number(String(v).replace(",", "."));
      if ((o[k] ?? null) !== (v ?? null)) cambios[k] = v ?? null;
    }));
    if (!ed.nuevo && !Object.keys(cambios).length) { setMsg("No hay cambios."); return; }
    // Vigencia (pedido 27-11): el cambio de km o dirección rige desde la fecha indicada (por defecto, hoy)
    if (("km_domicilio_site" in cambios || "direccion_estacionamiento" in cambios) && d.km_vigente_desde) cambios.km_vigente_desde = d.km_vigente_desde;
    if (!ed.nuevo && "tipo_tarifa" in cambios && o.tipo_tarifa && !window.confirm(`Cambiar el tipo para tarifa de ${o.tipo_tarifa} a ${cambios.tipo_tarifa || "(vacío)"} cambia cómo se le paga a esta patente en el Maestro (Vehículos BT). ¿Continuar?`)) return;
    setBusy(true); setMsg("");
    try { await rpc("fn_ca_vehiculo_guardar", { p_patente: ed.nuevo ? pat : o.patente, p_datos: cambios, p_por: quien }); setMsg(`✓ ${ed.nuevo ? pat + " agregado" : o.patente + " guardado"}`); setEd(null); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); } finally { setBusy(false); }
  };
  const verHist = async (pat) => setHist(await apiSuave(`ca_activos_hist_cl?patente=eq.${encodeURIComponent(pat)}&order=at.desc&limit=80`, []));
  const campo = (k, lbl, t) => {
    const v = ed.datos[k] ?? "", set = (val) => setEd({ ...ed, datos: { ...ed.datos, [k]: val } });
    const dis = !puede;
    let input;
    if (t === "estado") input = <select className="mt-in" disabled={dis} value={v || "ACTIVO"} onChange={(e) => set(e.target.value)}>{VEH_ESTADOS.map((x) => <option key={x}>{x}</option>)}</select>;
    else if (t === "energia") input = <select className="mt-in" disabled={dis} value={v} onChange={(e) => set(e.target.value)}><option value="">—</option><option>COMBUSTION</option><option>ELECTRICA</option></select>;
    else if (t === "tarifa") input = <select className="mt-in" disabled={dis} value={v} onChange={(e) => set(e.target.value)}><option value="">—</option>{VEH_TARIFAS.map((x) => <option key={x}>{x}</option>)}</select>;
    else if (t === "site") input = <select className="mt-in" disabled={dis} value={v} onChange={(e) => set(e.target.value)}><option value="">Sin site</option>{sites.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo}{s.direccion ? ` · ${s.direccion}` : ""}</option>)}</select>;
    else if (t === "empresa") input = <><input className="mt-in" disabled={dis} list="veh-empresas" value={v} onChange={(e) => { const emp = empresas.find((x) => nomEmp(x) === e.target.value); setEd({ ...ed, datos: { ...ed.datos, empresa: e.target.value, rut_empresa: emp ? rutEmp(emp) : ed.datos.rut_empresa } }); }} />
      <datalist id="veh-empresas">{empresas.map((x, i) => <option key={i} value={nomEmp(x)}>{rutEmp(x)}</option>)}</datalist></>;
    else if (t === "largo") input = <textarea className="mt-in" disabled={dis} rows={2} value={v} onChange={(e) => set(e.target.value)} style={{ resize: "vertical" }} />;
    else input = <input className="mt-in" disabled={dis} type={t === "fecha" ? "date" : "text"} value={t === "fecha" ? String(v).slice(0, 10) : v} onChange={(e) => set(e.target.value)} />;
    return <label key={k} className="mt-lbl" style={{ flex: t === "largo" ? "1 1 100%" : "1 1 200px" }}>{lbl}{k === "km_domicilio_site" && ed.orig.km_fuente ? <span style={{ fontWeight: 400 }}> (fuente: {ed.orig.km_fuente})</span> : null}{input}</label>;
  };
  const faltan = (k) => filas.filter((x) => (x.estado || "ACTIVO").toUpperCase() === "ACTIVO" && (k === "km" ? x.km_domicilio_site === null || x.km_domicilio_site === undefined : !x[k])).length;
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">Vehículos · maestro único</div>
        <div className="mt-sub">Al cambiar la dirección de estacionamiento o el site, Google Maps calcula solo los km en auto hasta el site (si escribes los km a mano, mandan los tuyos). Una sola ficha por patente que alimenta el Maestro (Vehículos BT y operación), Cuidado de Activo y el portal de terceros. Status distinto de ACTIVO = sale de agendas, auditorías, tareas y combustible (conserva su historial). {puede ? "Puedes editar." : "Solo lectura: editan Cuidado de Activo y superadmin."}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <input className="mt-in" style={{ minWidth: 260 }} placeholder="Patente, empresa, marca, CECO o dirección" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          <select className="mt-in" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="ACTIVO">Activos</option><option value="OTROS">Inactivos, vendidos…</option><option value="TODOS">Todos</option></select>
          <select className="mt-in" value={f.tarifa} onChange={(e) => setF({ ...f, tarifa: e.target.value })}>
            <option value="">Todos los tipos de tarifa</option>
            {VEH_TARIFAS.map((t) => <option key={t} value={t}>{t} ({filas.filter((x) => x.tipo_tarifa === t && (x.estado || "ACTIVO").toUpperCase() === "ACTIVO").length})</option>)}
            <option value="__sin">Sin tipo de tarifa</option>
          </select>
          <select className="mt-in" value={f.ceco} onChange={(e) => setF({ ...f, ceco: e.target.value })}><option value="">Todos los CECO</option><option value="__sin">Sin CECO</option>{cecos.map((c) => <option key={c}>{c}</option>)}</select>
          <select className="mt-in" value={f.falta} onChange={(e) => setF({ ...f, falta: e.target.value })}>
            <option value="">Sin filtro de datos faltantes</option>
            <option value="dir">Sin dirección de estacionamiento ({faltan("direccion_estacionamiento")})</option>
            <option value="site">Sin site ({faltan("site")})</option>
            <option value="km">Sin km domicilio–site ({faltan("km")})</option>
            <option value="empresa">Sin empresa ({faltan("rut_empresa")})</option>
            <option value="tarifa">Sin tipo para tarifa ({faltan("tipo_tarifa")})</option>
          </select>
          <span style={{ flex: 1 }} />
          {puede && <button className="mt-btn pri" onClick={() => abrir(null)}>+ Agregar vehículo</button>}
        </div>
        {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      </div>
      {ed && (
        <div className="mt-card" style={{ borderColor: NAVY }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
            <div className="mt-tit">{ed.nuevo ? "Agregar vehículo" : ed.orig.patente}</div>
            {!ed.nuevo && <button className="mt-btn" onClick={() => verHist(ed.orig.patente)}>Historial de cambios</button>}
            <span style={{ flex: 1 }} />
            {puede && <button className="mt-btn pri" disabled={busy} onClick={guardar}>{busy ? "Guardando…" : "Guardar"}</button>}
            <button className="mt-btn" onClick={() => { setEd(null); setHist(null); }}>Cerrar</button>
          </div>
          {ed.nuevo && <label className="mt-lbl" style={{ maxWidth: 200, marginBottom: 8 }}>Patente<input className="mt-in" value={ed.datos.patente} onChange={(e) => setEd({ ...ed, datos: { ...ed.datos, patente: e.target.value.toUpperCase() } })} placeholder="TWGC52" /></label>}
          {VEH_CAMPOS.map(([g, cs]) => (
            <div key={g} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", textTransform: "uppercase", margin: "6px 0 4px" }}>{g}</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{cs.map(([k, lbl, t]) => campo(k, lbl, t))}</div>
            </div>
          ))}
          {!ed.nuevo && <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, margin: "2px 0 6px" }}>
            {ed.orig.km_calc_pendiente ? <span style={{ color: NAVY }}>Google Maps está calculando los km…</span>
              : ed.orig.km_calc_error ? <span style={{ color: ROJO }}>⚠ Google Maps no pudo calcular: {ed.orig.km_calc_error}. Corrige la dirección o escribe los km a mano.</span>
              : ed.orig.km_fuente === "calculado" ? <span style={{ color: VERDE }}>✓ Km calculados con Google Maps (en auto, solo ida){ed.orig.km_calc_at ? ` · ${new Date(ed.orig.km_calc_at).toLocaleDateString("es-CL")}` : ""}</span>
              : ed.orig.km_fuente ? <span style={{ color: "#64748b" }}>Km de origen: {ed.orig.km_fuente}</span> : null}
            {puede && ed.orig.direccion_estacionamiento && ed.orig.site && !ed.orig.km_calc_pendiente && <button className="mt-btn" onClick={async () => { try { setMsg(await rpc("fn_ca_km_recalcular", { p_patente: ed.orig.patente, p_por: quien })); setEd(null); await cargar(); } catch (e) { setMsg(e.message); } }}>Recalcular con Google Maps</button>}
          </div>}
          {ed.datos.km_domicilio_site !== null && ed.datos.km_domicilio_site !== undefined && ed.datos.km_domicilio_site !== "" && <div style={{ fontSize: 11.5, color: "#64748b" }}>Para combustible: ida de {Number(String(ed.datos.km_domicilio_site).replace(",", ".")).toFixed(1)} km por día con ruta; la vuelta se calcula desde la última parada (o es esta misma distancia si la ruta tuvo devoluciones).</div>}
          {!ed.nuevo && puede && (String(ed.datos.km_domicilio_site ?? "") !== String(ed.orig.km_domicilio_site ?? "") || String(ed.datos.direccion_estacionamiento ?? "") !== String(ed.orig.direccion_estacionamiento ?? "")) && (
            <label className="mt-lbl" style={{ maxWidth: 260, marginTop: 6, color: NAVY }}>El cambio de dirección o km rige desde
              <input className="mt-in" type="date" value={ed.datos.km_vigente_desde || new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })} onChange={(e) => setEd({ ...ed, datos: { ...ed.datos, km_vigente_desde: e.target.value } })} />
              <span style={{ fontWeight: 400, fontSize: 11 }}>Los días anteriores siguen con la dirección anterior en el cálculo de combustible.</span>
            </label>)}
          {hist && <div style={{ marginTop: 10, maxHeight: 260, overflowY: "auto" }}>
            <table className="mt-tabla"><thead><tr><th>Fecha</th><th>Campo</th><th>Antes</th><th>Después</th><th>Por</th></tr></thead>
              <tbody>{hist.length === 0 ? <tr><td colSpan={5}>Sin cambios registrados.</td></tr> : hist.map((h) => (
                <tr key={h.id}><td>{new Date(h.at).toLocaleString("es-CL", { timeZone: "America/Santiago" })}</td><td>{h.campo}</td><td>{h.antes ?? "—"}</td><td>{h.despues ?? "—"}</td><td>{h.por}</td></tr>))}</tbody></table>
          </div>}
        </div>
      )}
      <div className="mt-card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="mt-tabla" style={{ minWidth: 1100 }}>
          <thead><tr><th>Patente</th><th>CECO</th><th>Site</th><th>Tipo · energía</th><th>Tarifa</th><th>Empresa</th><th>Marca · modelo · año</th><th>Status</th><th>Dirección de estacionamiento</th><th>Km ida</th><th></th></tr></thead>
          <tbody>{vis.length === 0 ? <tr><td colSpan={11} style={{ color: "#64748b" }}>Sin vehículos con este filtro.</td></tr> : vis.map((x) => (
            <tr key={x.patente}>
              <td><b>{x.patente}</b></td><td>{x.ceco || <span style={{ color: AMBAR }}>sin CECO</span>}</td><td>{x.site || <span style={{ color: AMBAR }}>—</span>}</td>
              <td>{[x.tipo_vehiculo, x.energia].filter(Boolean).join(" · ") || "—"}</td><td>{x.tipo_tarifa || <span style={{ color: AMBAR }}>—</span>}</td>
              <td>{x.empresa || <span style={{ color: AMBAR }}>sin empresa</span>}{x.rut_empresa ? <div style={{ fontSize: 10.5, color: "#64748b" }}>{x.rut_empresa}</div> : null}</td>
              <td>{[x.marca, x.modelo, x.anio].filter(Boolean).join(" · ") || "—"}</td>
              <td style={{ color: (x.estado || "ACTIVO").toUpperCase() === "ACTIVO" ? VERDE : ROJO, fontWeight: 700 }}>{x.estado || "ACTIVO"}</td>
              <td style={{ maxWidth: 260 }}>{x.direccion_estacionamiento || <span style={{ color: AMBAR }}>sin dirección</span>}</td>
              <td>{x.km_calc_pendiente ? <span style={{ color: NAVY }} title="Google Maps está calculando">calculando…</span>
                : x.km_calc_error ? <span style={{ color: ROJO }} title={x.km_calc_error}>⚠ {x.km_domicilio_site ?? "error"}</span>
                : x.km_domicilio_site ?? <span style={{ color: AMBAR }}>—</span>}
                {x.km_fuente && !x.km_calc_pendiente && <div style={{ fontSize: 10, color: "#64748b" }}>{x.km_fuente === "calculado" ? "Google Maps" : x.km_fuente}</div>}</td>
              <td><button className="mt-btn" onClick={() => abrir(x)}>{puede ? "Editar" : "Ver"}</button></td>
            </tr>))}</tbody>
        </table>
      </div>
      <div style={{ fontSize: 11.5, color: "#64748b" }}>{vis.length} de {filas.length} vehículos.</div>
    </div>
  );
}

// ═══ V-03 · Mantenedor de empresas (terceros) ═══
// Sobre portal_empresas_cl (la del portal). La dirección de la empresa no es la de estacionamiento del vehículo.
function Empresas({ quien, usuario }) {
  const [filas, setFilas] = useState(null);
  const [vehs, setVehs] = useState([]);
  const [editores, setEditores] = useState("");
  const [f, setF] = useState({ texto: "", estado: "" });
  const [ed, setEd] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const cargar = async () => {
    const [e, v, c] = await Promise.all([apiSuave("portal_empresas_cl?select=*&order=empresa&limit=3000", []), apiSuave("ca_activos_cl?select=patente,rut_empresa,estado&limit=3000", []),
      apiSuave("ca_config_cl?clave=eq.veh_editores&select=valor", [])]);
    setFilas(e || []); setVehs(v || []); setEditores((c || [])[0]?.valor || "");
  };
  useEffect(() => { cargar(); }, []);
  if (filas === null) return <div className="mt-card">Cargando empresas…</div>;
  const puede = puedeEditarVeh(usuario, editores);
  const norm = (r) => String(r || "").toUpperCase().replace(/[^0-9K]/g, "");
  const nVeh = (rut) => vehs.filter((v) => norm(v.rut_empresa) === norm(rut) && (v.estado || "ACTIVO").toUpperCase() === "ACTIVO").length;
  const estados = [...new Set(filas.map((x) => x.estado).filter(Boolean))].sort();
  const tipos = [...new Set(filas.map((x) => x.tipo).filter(Boolean))].sort();
  const vis = filas.filter((x) => (!f.estado || x.estado === f.estado) && (!f.texto || `${x.empresa || ""} ${x.rut || ""} ${x.contacto || ""} ${(x.cecos || []).join(" ")}`.toLowerCase().includes(f.texto.toLowerCase())));
  const abrir = (x) => { setMsg(""); setEd({ nuevo: !x, orig: x || {}, d: x ? { ...x, cecos: (x.cecos || []).join(", "), correos: (x.correos || []).join(", ") } : { rut: "", empresa: "", estado: "ACTIVA" } }); };
  const guardar = async () => {
    const o = ed.orig, d = ed.d, cambios = {};
    ["empresa", "direccion", "contacto", "telefono", "tipo", "estado", "cecos", "correos"].forEach((k) => {
      const antes = k === "cecos" || k === "correos" ? (o[k] || []).join(", ") : (o[k] ?? ""); if (String(d[k] ?? "") !== String(antes)) cambios[k] = d[k] ?? "";
    });
    if (ed.nuevo && (!String(d.rut || "").trim() || !String(d.empresa || "").trim())) { setMsg("Faltan el RUT y el nombre."); return; }
    if (!ed.nuevo && !Object.keys(cambios).length) { setMsg("No hay cambios."); return; }
    setBusy(true); setMsg("");
    try { await rpc("fn_empresa_guardar", { p_rut: ed.nuevo ? d.rut : o.rut, p_datos: cambios, p_por: quien }); setMsg(`✓ ${d.empresa} guardada`); setEd(null); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); } finally { setBusy(false); }
  };
  const campo = (k, lbl, opts = {}) => (
    <label key={k} className="mt-lbl" style={{ flex: opts.largo ? "1 1 100%" : "1 1 220px" }}>{lbl}
      {opts.lista ? <><input className="mt-in" disabled={!puede} list={`emp-${k}`} value={ed.d[k] ?? ""} onChange={(e) => setEd({ ...ed, d: { ...ed.d, [k]: e.target.value } })} /><datalist id={`emp-${k}`}>{opts.lista.map((x) => <option key={x} value={x} />)}</datalist></>
        : <input className="mt-in" disabled={!puede || (k === "rut" && !ed.nuevo)} value={ed.d[k] ?? ""} onChange={(e) => setEd({ ...ed, d: { ...ed.d, [k]: e.target.value } })} placeholder={opts.ph || ""} />}
    </label>);
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">Empresas (terceros)</div>
        <div className="mt-sub">Las empresas del portal de terceros: nombre, RUT, dirección, contacto, correos, teléfono, estado y CECO. La dirección de la empresa es distinta de la dirección de estacionamiento de cada vehículo (esa está en Vehículos). {puede ? "Puedes editar." : "Solo lectura: editan Cuidado de Activo y superadmin."}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input className="mt-in" style={{ minWidth: 260 }} placeholder="Nombre, RUT, contacto o CECO" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          <select className="mt-in" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="">Todos los estados</option>{estados.map((x) => <option key={x}>{x}</option>)}</select>
          <span style={{ flex: 1 }} />
          {puede && <button className="mt-btn pri" onClick={() => abrir(null)}>+ Agregar empresa</button>}
        </div>
        {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      </div>
      {ed && (
        <div className="mt-card" style={{ borderColor: NAVY }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
            <div className="mt-tit">{ed.nuevo ? "Agregar empresa" : ed.orig.empresa}</div><span style={{ flex: 1 }} />
            {puede && <button className="mt-btn pri" disabled={busy} onClick={guardar}>{busy ? "Guardando…" : "Guardar"}</button>}
            <button className="mt-btn" onClick={() => setEd(null)}>Cerrar</button>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {campo("empresa", "Nombre")}{campo("rut", "RUT", { ph: "77132162-3" })}{campo("estado", "Estado", { lista: estados.length ? estados : ["ACTIVA", "INACTIVA"] })}{campo("tipo", "Tipo", { lista: tipos })}
            {campo("direccion", "Dirección de la empresa", { largo: true })}
            {campo("contacto", "Contacto (representante)")}{campo("telefono", "Teléfono", { ph: "+56 9 …" })}
            {campo("correos", "Correos (separados por coma)", { largo: true })}{campo("cecos", "CECO (separados por coma)", { largo: true })}
          </div>
        </div>
      )}
      <div className="mt-card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="mt-tabla" style={{ minWidth: 980 }}>
          <thead><tr><th>Empresa</th><th>RUT</th><th>Estado</th><th>Contacto</th><th>Teléfono</th><th>Correos</th><th>Dirección</th><th>CECO</th><th>Vehículos activos</th><th></th></tr></thead>
          <tbody>{vis.length === 0 ? <tr><td colSpan={10}>Sin empresas con este filtro.</td></tr> : vis.map((x) => (
            <tr key={x.rut}><td><b>{x.empresa}</b>{x.tipo ? <div style={{ fontSize: 10.5, color: "#64748b" }}>{x.tipo}</div> : null}</td><td>{x.rut}</td><td>{x.estado || "—"}</td>
              <td>{x.contacto || "—"}</td><td>{x.telefono || "—"}</td><td style={{ maxWidth: 200 }}>{(x.correos || []).join(", ") || "—"}</td>
              <td style={{ maxWidth: 220 }}>{x.direccion || <span style={{ color: AMBAR }}>sin dirección</span>}</td><td>{(x.cecos || []).join(", ") || "—"}</td>
              <td style={{ textAlign: "center" }}>{nVeh(x.rut) || "—"}</td><td><button className="mt-btn" onClick={() => abrir(x)}>{puede ? "Editar" : "Ver"}</button></td></tr>))}</tbody>
        </table>
      </div>
      <div style={{ fontSize: 11.5, color: "#64748b" }}>{vis.length} de {filas.length} empresas.</div>
    </div>
  );
}

function Sites({ quien, usuario }) {
  const [filas, setFilas] = useState(null);
  const [editores, setEditores] = useState("");
  const [n, setN] = useState({ codigo: "", direccion: "", comuna: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [s, c] = await Promise.all([apiSuave("ca_sites_cl?select=*&order=codigo", []), apiSuave("ca_config_cl?clave=eq.veh_editores&select=valor", [])]);
    setFilas(s || []); setEditores((c || [])[0]?.valor || "");
  };
  useEffect(() => { cargar(); }, []);
  if (filas === null) return <div className="mt-card">Cargando…</div>;
  const puede = puedeEditarVeh(usuario, editores);
  const g = async (codigo, datos) => { setMsg(""); try { await rpc("fn_ca_site_guardar", { p_codigo: codigo, p_datos: datos, p_por: quien }); setMsg("✓ Guardado"); await cargar(); } catch (e) { setMsg(e.message); } };
  return (
    <div className="mt-card">
      <div className="mt-tit">Sites de carga</div>
      <div className="mt-sub">Dirección de cada site, para calcular los km domicilio–site de cada vehículo (combustible). Se elige el site en la ficha del vehículo.</div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <table className="mt-tabla"><thead><tr><th>Código</th><th>Dirección</th><th>Comuna</th><th>Activo</th></tr></thead>
        <tbody>{filas.map((x) => (
          <tr key={x.codigo}><td><b>{x.codigo}</b></td>
            <td><input className="mt-in" disabled={!puede} style={{ width: "100%" }} defaultValue={x.direccion} onBlur={(e) => e.target.value !== x.direccion && g(x.codigo, { direccion: e.target.value })} /></td>
            <td><input className="mt-in" disabled={!puede} defaultValue={x.comuna || ""} onBlur={(e) => e.target.value !== (x.comuna || "") && g(x.codigo, { comuna: e.target.value })} /></td>
            <td><input type="checkbox" disabled={!puede} checked={!!x.activo} onChange={(e) => g(x.codigo, { activo: e.target.checked })} /></td></tr>))}</tbody></table>
      {puede && <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <input className="mt-in" placeholder="Código (ej.: ML_RM_SRM4)" value={n.codigo} onChange={(e) => setN({ ...n, codigo: e.target.value.toUpperCase() })} />
        <input className="mt-in" style={{ minWidth: 320 }} placeholder="Dirección" value={n.direccion} onChange={(e) => setN({ ...n, direccion: e.target.value })} />
        <input className="mt-in" placeholder="Comuna" value={n.comuna} onChange={(e) => setN({ ...n, comuna: e.target.value })} />
        <button className="mt-btn pri" disabled={!n.codigo.trim() || !n.direccion.trim()} onClick={async () => { await g(n.codigo.trim(), { direccion: n.direccion.trim(), comuna: n.comuna.trim() || null, nombre: n.codigo.trim() }); setN({ codigo: "", direccion: "", comuna: "" }); }}>Agregar site</button>
      </div>}
    </div>
  );
}

function Reemplazos({ quien }) {
  const hoy = hoyCL();
  const [lista, setLista] = useState(null);
  const [supBit, setSupBit] = useState([]);
  const [cecos, setCecos] = useState([]);
  const [f, setF] = useState({ ceco: "", reemplazante: "", desde: hoy, hasta: sumar(hoy, 6), motivo: "Vacaciones", nota: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [verHist, setVerHist] = useState(false);

  const cargar = async () => {
    const [r, sb, ca] = await Promise.all([
      apiSuave("vw_reemplazos_cl?select=*&order=desde.desc&limit=300", null),
      rpc("fn_supervisores_lista_cl", {}).then((l) => (l || []).filter((x) => x.activo)).catch(() => []),
      apiSuave("cecos_admin?select=nombre&activo=eq.true&order=nombre", []),
    ]);
    setLista(r); setSupBit(sb || []);
    setCecos([...new Set([...(ca || []).map(x => x.nombre), ...(sb || []).flatMap(b => arr(b.scs_asignados))].filter(c => /^ML_/.test(c)))].sort());
  };
  useEffect(() => { cargar(); }, []);

  const titulares = (ceco) => supBit.filter(b => !b.es_prueba && arr(b.scs_asignados).includes(ceco)).map(b => b.nombre);
  const guardar = async () => {
    setBusy(true); setMsg("");
    try {
      await rpc("fn_reemplazo_guardar", { p_ceco: f.ceco, p_reemplazante: f.reemplazante, p_desde: f.desde, p_hasta: f.hasta,
        p_motivo: f.motivo, p_nota: f.nota || null, p_por: quien });
      const nom = supBit.find(b => b.email === f.reemplazante)?.nombre || f.reemplazante;
      setMsg(`✓ Guardado: ${nom} queda a cargo de ${f.ceco} del ${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)}.`);
      setF({ ...f, ceco: "", reemplazante: "", nota: "" });
      await cargar();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
    finally { setBusy(false); }
  };
  const cambiar = async (x, accion) => {
    const txt = accion === "terminar"
      ? `¿Terminar hoy el reemplazo de ${x.reemplazante_nombre} en ${x.ceco}? Desde hoy ${x.ceco} vuelve a su titular.`
      : `¿Anular el reemplazo de ${x.reemplazante_nombre} en ${x.ceco} (${fechaCorta(x.desde)} al ${fechaCorta(x.hasta)})? Queda en el historial como anulado.`;
    if (!window.confirm(txt)) return;
    try { const r = await rpc("fn_reemplazo_cambiar", { p_id: x.id, p_accion: accion, p_por: quien });
      setMsg(r === "terminado" ? `✓ Reemplazo terminado: ${x.ceco} vuelve a su titular desde hoy.` : "✓ Reemplazo anulado."); await cargar(); }
    catch (e) { setMsg("No se pudo cambiar: " + e.message); }
  };

  if (lista === null) return (
    <div className="mt-card"><div className="mt-tit">Reemplazos</div>
      <div className="mt-sub" style={{ color: AMBAR }}>No se pudo leer la tabla de reemplazos: faltan los SQL de esta pasada (vw_reemplazos_cl).</div></div>
  );

  const activos = lista.filter(x => x.activo);
  const grupos = {
    vigentes: activos.filter(x => x.desde <= hoy && hoy <= x.hasta),
    proximos: activos.filter(x => x.desde > hoy).sort((a, b) => a.desde.localeCompare(b.desde)),
    historial: lista.filter(x => !x.activo || x.hasta < hoy),
  };
  const choque = f.ceco && activos.find(x => x.ceco === f.ceco && x.desde <= f.hasta && x.hasta >= f.desde);
  const esTitular = f.ceco && f.reemplazante && arr(supBit.find(b => b.email === f.reemplazante)?.scs_asignados).includes(f.ceco);
  const valido = f.ceco && f.reemplazante && f.desde && f.hasta && f.motivo && !choque && !esTitular && (f.motivo !== "Otro" || f.nota.trim());

  const fila = (x, acciones) => (
    <tr key={x.id} style={!x.activo ? { opacity: 0.5 } : {}}>
      <td style={{ fontWeight: 700, color: NAVY }}>{x.ceco}</td>
      <td>{x.titular || <span style={{ color: "#94a3b8" }}>—</span>}</td>
      <td style={{ fontWeight: 700 }}>{x.reemplazante_nombre}</td>
      <td style={{ whiteSpace: "nowrap" }}>{fechaCorta(x.desde)} → {fechaCorta(x.hasta)}
        <span style={{ color: "#94a3b8" }}> · {difDias(x.desde, x.hasta) + 1} días</span></td>
      <td>{x.motivo}{x.nota ? <div style={{ color: "#64748b", fontSize: 11 }}>{x.nota}</div> : null}</td>
      <td style={{ fontSize: 11, color: "#64748b" }}>{x.creado_por || "—"}
        {!x.activo && <div style={{ color: ROJO }}>Anulado por {x.cambiado_por || "—"}</div>}</td>
      <td style={{ whiteSpace: "nowrap" }}>{acciones}</td>
    </tr>
  );
  const tabla = (filas, acciones) => (
    <div style={{ overflowX: "auto" }}>
      <table className="mt-tabla">
        <thead><tr><th>CECO</th><th>Titular</th><th>Reemplaza</th><th>Fechas</th><th>Motivo</th><th>Registró</th><th></th></tr></thead>
        <tbody>{filas.map(x => fila(x, acciones(x)))}</tbody>
      </table>
    </div>
  );

  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">Nuevo reemplazo</div>
        <div className="mt-sub">
          Durante las fechas marcadas, el reemplazante ve el CECO en su bitácora con todas sus tareas obligatorias (colectas,
          PNR, viajes…) y el titular deja de verlo. En el Maestro, los viajes de ese CECO en esas fechas quedan a nombre del
          reemplazante. El día siguiente al término, todo vuelve solo al titular.
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 260, flex: "1 1 260px", maxWidth: 360 }}>
            <label className="mt-lbl">CECO
              <select className="mt-in" value={f.ceco} onChange={e => setF({ ...f, ceco: e.target.value })}>
                <option value="">Elige el CECO</option>
                {cecos.map(c => <option key={c} value={c}>{c}</option>)}
              </select></label>
            {f.ceco && (
              <div style={{ fontSize: 12, color: "#475569" }}>
                Titular hoy: <b>{titulares(f.ceco).join(", ") || "nadie tiene este CECO en la bitácora"}</b>
              </div>
            )}
            <label className="mt-lbl">Quién reemplaza
              <select className="mt-in" value={f.reemplazante} onChange={e => setF({ ...f, reemplazante: e.target.value })}>
                <option value="">Elige al supervisor</option>
                {supBit.map(b => <option key={b.email} value={b.email}>{b.nombre}{b.es_prueba ? " (prueba)" : ""}</option>)}
              </select></label>
            {esTitular && <div className="mt-msg" style={{ color: AMBAR }}>Esa persona ya tiene {f.ceco} en su bitácora: no es un reemplazo.</div>}
            <label className="mt-lbl">Motivo
              <select className="mt-in" value={f.motivo} onChange={e => setF({ ...f, motivo: e.target.value })}>
                {MOTIVOS.map(m => <option key={m}>{m}</option>)}
              </select></label>
            <label className="mt-lbl">Nota {f.motivo === "Otro" ? "(obligatoria)" : "(opcional)"}
              <input className="mt-in" value={f.nota} onChange={e => setF({ ...f, nota: e.target.value })} placeholder="Ej.: vacaciones de verano" /></label>
            <div style={{ padding: "8px 10px", background: "#f6f8fb", borderRadius: 8, fontSize: 12.5 }}>
              <b style={{ color: NAVY }}>{fechaCorta(f.desde)}</b> al <b style={{ color: NAVY }}>{fechaCorta(f.hasta)}</b>
              <span style={{ color: "#64748b" }}> · {difDias(f.desde, f.hasta) + 1} días, ambos incluidos</span>
            </div>
            {choque && <div className="mt-msg" style={{ color: ROJO }}>
              Ya hay un reemplazo en {f.ceco} que se cruza con esas fechas ({choque.reemplazante_nombre}, {fechaCorta(choque.desde)} al {fechaCorta(choque.hasta)}).</div>}
            <button className="mt-btn pri" disabled={!valido || busy} onClick={guardar}>{busy ? "Guardando…" : "Guardar reemplazo"}</button>
            {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
          </div>
          <div style={{ flex: "1 1 520px" }}>
            <CalendarioRango futuro desde={f.desde} hasta={f.hasta} min={sumar(hoy, -30)}
                             onCambio={(a, b) => setF(v => ({ ...v, desde: a, hasta: b }))} />
          </div>
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">Vigentes hoy ({grupos.vigentes.length})</div>
        {grupos.vigentes.length ? tabla(grupos.vigentes, x => (
          <span style={{ display: "flex", gap: 6 }}>
            <button className="mt-btn" onClick={() => cambiar(x, "terminar")} title="El titular vuelve a cargo desde hoy">Terminar hoy</button>
            <button className="mt-btn rojo" onClick={() => cambiar(x, "anular")} title="Como si no hubiera existido">Anular</button>
          </span>
        )) : <div className="mt-sub">No hay reemplazos vigentes.</div>}
      </div>

      <div className="mt-card">
        <div className="mt-tit">Próximos ({grupos.proximos.length})</div>
        {grupos.proximos.length ? tabla(grupos.proximos, x => (
          <button className="mt-btn rojo" onClick={() => cambiar(x, "anular")}>Anular</button>
        )) : <div className="mt-sub">No hay reemplazos programados.</div>}
      </div>

      <div className="mt-card">
        <button className="mt-btn" onClick={() => setVerHist(v => !v)}>{verHist ? "▾" : "▸"} Historial ({grupos.historial.length})</button>
        {verHist && <div style={{ marginTop: 10 }}>{grupos.historial.length ? tabla(grupos.historial, () => null) : <div className="mt-sub">Sin historial.</div>}</div>}
      </div>
    </div>
  );
}

// ── Supervisores y CECO (antes en Maestro → Vehículos BT) ──────────────────
// ═══ Supervisores unidos (02-12-2026): una sola fuente = la bitácora (+ reemplazos vigentes) ═══
// Aquí se editan los CECO de cada supervisor (bitácora y WhatsApp en un paso) y su teléfono de WhatsApp; abajo, los
// reemplazos. Todo lo usan: las tareas de la bitácora, el Maestro, la ficha del activo, los WhatsApp y Biggy.
// ═══ Mantenedor único por CECO (03-12-2026): cliente, zona, supervisor(es) y activo en una fila ═══
// Guardar propaga a todas partes: bitácora (CECO de cada supervisor), Maestro, ficha, WhatsApp, Biggy, indicadores, zonas
// y la vista de los jefes zonales y el subgerente.
// Campo para escribir el nombre de un supervisor, con sugerencias; al elegir uno (o Enter), lo agrega
// Normaliza para buscar: sin tildes, minúsculas y espacios simples
const normBus = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function AgregarSupervisor({ supervisores, excluir, onElegir, ph }) {
  const [t, setT] = useState("");
  const id = useMemo(() => "sup-" + Math.random().toString(36).slice(2), []);
  const disp = supervisores.filter((b) => !excluir.includes(String(b.email).toLowerCase()));
  // coincide si cada palabra escrita está en el nombre o en el correo
  const buscar = (q) => { const ps = normBus(q).split(" ").filter(Boolean); return ps.length ? disp.filter((b) => ps.every((w) => normBus(`${b.nombre} ${b.email}`).includes(w))) : []; };
  const tomar = (v) => {
    const q = normBus(v); if (!q) return;
    const ex = disp.find((b) => normBus(b.nombre) === q || normBus(b.email) === q);
    const m = ex ? [ex] : buscar(v);
    if (m.length >= 1) { onElegir(m[0]); setT(""); }
  };
  const coinciden = t ? buscar(t) : [];
  return (<>
    <input className="mt-in" style={{ width: 170, padding: "3px 8px" }} list={id} placeholder={ph || "Escribe un supervisor…"} value={t}
      onChange={(e) => { setT(e.target.value); if (disp.some((b) => b.nombre === e.target.value)) tomar(e.target.value); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); tomar(t); } }} />
    <datalist id={id}>{disp.map((b) => <option key={b.email} value={b.nombre}>{b.email}</option>)}</datalist>
    {t && coinciden.length > 1 && <span style={{ fontSize: 11.5, color: "#64748b" }}>{coinciden.length} coinciden: Enter toma «{coinciden[0].nombre}»</span>}
    {t && coinciden.length === 0 && <span style={{ fontSize: 11.5, color: ROJO }}>No está en la bitácora: primero hay que crearle la cuenta</span>}
  </>);
}

function CecosSupervisores({ quien, supervisores: supProp, onCambio }) {
  const [filas, setFilas] = useState(null), [f, setF] = useState(""), [msg, setMsg] = useState(""), [nuevo, setNuevo] = useState(null);
  const [supBD, setSupBD] = useState(null);   // lista propia, directo de la base (no depende de la pantalla de personas)
  const cargar = async () => {
    const [v, s] = await Promise.all([apiSuave("vw_cecos_mant_cl?select=*&order=ceco", []),
      rpc("fn_supervisores_lista_cl", {}).catch(() => null)]);
    setFilas(v); setSupBD(s);
  };
  const supervisores = ((supBD && supBD.length ? supBD : supProp) || [])
    .filter((b) => b.activo !== false && !b.es_prueba && !["jefe_zonal", "subgerente"].includes(b.rol))
    .map((b) => ({ ...b, email: String(b.email || "").toLowerCase() }));
  useEffect(() => { cargar(); }, []);
  const avisar = (t) => { setMsg(t); setTimeout(() => setMsg(""), 4000); };
  const guardar = async (x, cambios) => {
    const v = { ...x, ...cambios };
    try {
      await rpc("fn_ceco_guardar", { p_ceco: v.ceco, p_cliente: v.cliente || null, p_zona: v.zona || null,
        p_supervisores: (v.supervisores || []).map((s) => s.email), p_activo: v.activo !== false, p_codigo_meli: v.codigo_nuevo || null, p_por: quien });
      avisar(`✓ ${v.ceco} guardado: ya se ve en la bitácora, el Maestro y los indicadores`); await cargar(); onCambio && onCambio();
    } catch (e) { avisar(e.message); }
  };
  if (filas === null) return <div className="mt-card mt-sub">Cargando CECO…</div>;
  const vis = filas.filter((x) => !f || `${x.ceco} ${x.cliente || ""} ${(x.supervisores || []).map((s) => s.nombre).join(" ")}`.toLowerCase().includes(f.toLowerCase()))
    .sort((a, b) => (a.activo === b.activo ? 0 : a.activo ? -1 : 1) || ((a.supervisores || []).length ? 1 : 0) - ((b.supervisores || []).length ? 1 : 0) || a.ceco.localeCompare(b.ceco));
  const sinSup = filas.filter((x) => x.activo && !(x.supervisores || []).length).length;
  return (
    <div className="mt-card">
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, color: NAVY, fontSize: 15 }}>🏢 CECO y supervisores</div>
        {sinSup > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: ROJO }}>{sinSup} CECO activos sin supervisor</span>}
        <span style={{ fontSize: 12, color: supervisores.length ? "#64748b" : ROJO }}>{supervisores.length ? `${supervisores.length} supervisores disponibles` : "No se pudo cargar la lista de supervisores: recarga la página (Ctrl + F5)"}</span>
        <span style={{ flex: 1 }} />
        <input className="mt-in" style={{ width: 220 }} placeholder="Buscar CECO, cliente o supervisor" value={f} onChange={(e) => setF(e.target.value)} />
        <button className="mt-btn" onClick={() => setNuevo({ ceco: "", cliente: "", zona: "", codigo_nuevo: "", supervisores: [], activo: true })}>+ Agregar CECO</button>
      </div>
      <div className="mt-sub" style={{ margin: "4px 0 8px" }}>Un solo lugar para cada operación. Lo que se guarda aquí llega solo a la bitácora de cada supervisor, al Maestro, a la ficha de vehículos, a los WhatsApp, a Biggy y a los indicadores. Los jefes zonales ven los CECO de su zona y el subgerente, todos.</div>
      {msg && <div style={{ margin: "6px 0", fontWeight: 700, color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      {nuevo && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 10, marginBottom: 8 }}>
          <input className="mt-in" style={{ width: 170 }} placeholder="CECO (ej.: ML_TALCA)" value={nuevo.ceco} onChange={(e) => setNuevo({ ...nuevo, ceco: e.target.value.toUpperCase() })} />
          <input className="mt-in" style={{ width: 130 }} placeholder="Cliente (ej.: MELI)" value={nuevo.cliente} onChange={(e) => setNuevo({ ...nuevo, cliente: e.target.value.toUpperCase() })} />
          <input className="mt-in" style={{ width: 150 }} placeholder="Código MELI (opcional)" value={nuevo.codigo_nuevo} onChange={(e) => setNuevo({ ...nuevo, codigo_nuevo: e.target.value.toUpperCase() })} />
          <select className="mt-in" style={{ width: 110 }} value={nuevo.zona} onChange={(e) => setNuevo({ ...nuevo, zona: e.target.value })}><option value="">Zona…</option><option value="NORTE">Norte</option><option value="SUR">Sur</option></select>
          {nuevo.supervisores.map((s) => <span key={s.email} style={{ fontSize: 12, border: "1px solid #e2e8f0", borderRadius: 14, padding: "2px 8px", background: "#fff" }}>{s.nombre} <a style={{ cursor: "pointer", color: ROJO }} onClick={() => setNuevo({ ...nuevo, supervisores: nuevo.supervisores.filter((y) => y.email !== s.email) })}>×</a></span>)}
          <AgregarSupervisor supervisores={supervisores} excluir={nuevo.supervisores.map((s) => String(s.email).toLowerCase())} ph="Supervisor (escribe el nombre)" onElegir={(b) => setNuevo({ ...nuevo, supervisores: [...nuevo.supervisores, { email: String(b.email).toLowerCase(), nombre: b.nombre }] })} />
          <button className="mt-btn" disabled={!nuevo.ceco.trim()} onClick={async () => { await guardar(nuevo, {}); setNuevo(null); }}>Guardar</button>
          <a style={{ cursor: "pointer", fontSize: 13 }} onClick={() => setNuevo(null)}>Cancelar</a>
        </div>)}
      <div style={{ overflowX: "auto" }}>
        <table className="mt-tabla">
          <thead><tr><th>CECO</th><th>Cliente</th><th>Zona</th><th>Supervisor(es)</th><th>Activo</th></tr></thead>
          <tbody>{vis.map((x) => {
            const sups = x.supervisores || [];
            return (
              <tr key={x.ceco} style={{ opacity: x.activo ? 1 : 0.5, background: x.activo && !sups.length ? "#fdecea" : undefined }}>
                <td><b>{x.ceco}</b>{x.codigos_meli && <div className="mt-sub">{x.codigos_meli}</div>}</td>
                <td><input className="mt-in" style={{ width: 110 }} defaultValue={x.cliente || ""} onBlur={(e) => e.target.value.toUpperCase() !== (x.cliente || "") && guardar(x, { cliente: e.target.value })} /></td>
                <td><select className="mt-in" style={{ width: 100 }} value={x.zona || ""} onChange={(e) => guardar(x, { zona: e.target.value })}><option value="">—</option><option value="NORTE">Norte</option><option value="SUR">Sur</option></select></td>
                <td>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                    {sups.map((s) => <span key={s.email} style={{ fontSize: 12, border: "1px solid #e2e8f0", borderRadius: 14, padding: "2px 8px", background: "#fff" }}>{s.nombre} <a style={{ cursor: "pointer", color: ROJO, marginLeft: 2 }} title="Quitar" onClick={() => window.confirm(`¿Quitar a ${s.nombre} de ${x.ceco}?`) && guardar(x, { supervisores: sups.filter((y) => y.email !== s.email) })}>×</a></span>)}
                    {!sups.length && <span style={{ fontSize: 12, color: ROJO, fontWeight: 700 }}>sin supervisor</span>}
                    <AgregarSupervisor supervisores={supervisores} excluir={sups.map((s) => s.email)} ph="+ escribe un supervisor" onElegir={(b) => guardar(x, { supervisores: [...sups, { email: String(b.email).toLowerCase(), nombre: b.nombre }] })} />
                  </div>
                </td>
                <td><input type="checkbox" checked={!!x.activo} onChange={(e) => (e.target.checked || window.confirm(`¿Desactivar ${x.ceco}? Deja de aparecer en las listas de operaciones.`)) && guardar(x, { activo: e.target.checked })} /></td>
              </tr>);
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

function SupervisoresTodo({ quien }) {
  const [bit, setBit] = useState(null), [cont, setCont] = useState([]), [hoy, setHoy] = useState([]), [msg, setMsg] = useState(""), [verLista, setVerLista] = useState(false);
  const cargar = async () => {
    const [b, c, h] = await Promise.all([
      rpc("fn_supervisores_lista_cl", {}).catch(() => []),
      apiSuave("ca_wa_contactos_cl?tipo=eq.supervisor&select=nombre,correo,telefono,recibe&limit=2000", []),
      apiSuave("vw_ceco_supervisor_hoy_cl?select=*&order=ceco", []),
    ]);
    setBit(b || []); setCont(c || []); setHoy(h || []);
  };
  useEffect(() => { cargar(); }, []);
  const avisar = (t) => { setMsg(t); setTimeout(() => setMsg(""), 4000); };
  const arr = (x) => (Array.isArray(x) ? x : []);
  const tel = (email) => (cont.find((c) => c.recibe && String(c.correo || "").toLowerCase() === String(email).toLowerCase()) || {}).telefono || "";
  const guardarCecos = async (b, texto) => {
    const l = listaCecos(texto);
    if (l.join(",") === arr(b.scs_asignados).join(",")) return;
    try { await rpc("fn_sup_cecos_guardar", { p_email: b.email, p_cecos: l, p_por: quien }); avisar(`✓ ${b.nombre}: CECO guardados (bitácora y WhatsApp)`); await cargar(); } catch (e) { avisar(e.message); }
  };
  const guardarTel = async (b, t) => {
    if (!t.trim() || t.replace(/\D/g, "").endsWith(tel(b.email).slice(-8)) && tel(b.email)) return;
    try { const r = await rpc("fn_sup_whatsapp_guardar", { p_email: b.email, p_nombre: b.nombre, p_telefono: t, p_por: quien }); avisar(`✓ ${b.nombre}: WhatsApp +${r}`); await cargar(); } catch (e) { avisar(e.message); }
  };
  const activo = async (b, v) => {
    if (!v && !window.confirm(`¿Desactivar a ${b.nombre}? Deja de entrar a la bitácora y de recibir tareas y WhatsApp.`)) return;
    try { await rpc("fn_sup_activo_guardar", { p_email: b.email, p_activo: v, p_por: quien }); avisar(v ? `✓ ${b.nombre} activado` : `✓ ${b.nombre} desactivado: ya no es titular de sus CECO`); await cargar(); } catch (e) { avisar(e.message); }
  };
  if (bit === null) return <div className="mt-card mt-sub">Cargando…</div>;
  const lista = bit.filter((b) => !b.es_prueba);
  return (
    <div>
      <div className="mt-card">
        <div style={{ fontWeight: 800, color: NAVY, fontSize: 15 }}>👤 Supervisores y sus CECO</div>
        <div className="mt-sub">Una sola fuente: lo que se guarda aquí lo usan la bitácora (tareas), el Maestro, la ficha del activo, los WhatsApp y Biggy. El supervisor de una camioneta es siempre el de su CECO. Para una ausencia o urgencia, usa los reemplazos de más abajo: el reemplazante recibe todo mientras dure, y después vuelve solo al titular.</div>
        {msg && <div style={{ margin: "6px 0", fontWeight: 700, color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla">
            <thead><tr><th>Supervisor</th><th>Correo (bitácora)</th><th>WhatsApp</th><th>CECO a cargo (separados por coma)</th><th>Activo</th></tr></thead>
            <tbody>{lista.map((b) => (
              <tr key={b.email} style={{ opacity: b.activo ? 1 : 0.5 }}>
                <td><b>{b.nombre}</b></td>
                <td style={{ fontSize: 12 }}>{b.email}</td>
                <td><input className="mt-in" style={{ width: 150 }} defaultValue={tel(b.email) ? `+${tel(b.email)}` : ""} placeholder="+56 9 …" onBlur={(e) => guardarTel(b, e.target.value)} /></td>
                <td>{["jefe_zonal", "subgerente"].includes(b.rol) ? <span className="mt-sub">{b.rol === "subgerente" ? "Subgerente: ve todos los CECO" : "Jefe zonal: ve los CECO de su zona"} (automático, según la zona de cada CECO)</span> : <input className="mt-in" style={{ minWidth: 260 }} defaultValue={arr(b.scs_asignados).join(", ")} onBlur={(e) => guardarCecos(b, e.target.value)} />}</td>
                <td><input type="checkbox" checked={!!b.activo} onChange={(e) => activo(b, e.target.checked)} /></td>
              </tr>))}</tbody>
          </table>
        </div>
        <div className="mt-sub" style={{ marginTop: 6 }}>Las cuentas nuevas de la bitácora se crean con la invitación de siempre; aquí se ajustan sus CECO y su WhatsApp.</div>
      </div>
      <CecosSupervisores quien={quien} supervisores={lista.filter((b) => b.activo && !["jefe_zonal", "subgerente"].includes(b.rol))} onCambio={cargar} />
      <Reemplazos quien={quien} />
      <div className="mt-card">
        <a style={{ cursor: "pointer", color: NAVY, fontSize: 13 }} onClick={() => setVerLista(!verLista)}>{verLista ? "▾" : "▸"} Lista de nombres del Maestro (nombres cortos de supervisores)</a>
        {verLista && <div style={{ marginTop: 8 }}><Supervisores quien={quien} /></div>}
      </div>
    </div>
  );
}

function Supervisores({ quien }) {
  const [sup, setSup] = useState(null);       // supervisores_cl (Maestro)
  const [supBit, setSupBit] = useState([]);   // supervisores_bt (bitácora)
  const [cecos, setCecos] = useState([]);
  const [nVeh, setNVeh] = useState({});
  const [nuevo, setNuevo] = useState({ nombre: "", correo: "", telefono: "", cecos: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(null);

  const cargar = async () => {
    const [sp, sb, ca, vo] = await Promise.all([
      apiSuave("supervisores_cl?order=nombre", []),
      rpc("fn_supervisores_lista_cl", {}).catch(() => []),
      apiSuave("cecos_admin?select=nombre&order=nombre", []),
      apiSuave("vw_vehiculos_bt?select=supervisor_id&supervisor_id=not.is.null&limit=5000", []),
    ]);
    setSup(sp || []); setSupBit(sb || []);
    setCecos([...new Set((ca || []).map(x => x.nombre))]);
    setNVeh((vo || []).reduce((m, x) => { m[x.supervisor_id] = (m[x.supervisor_id] || 0) + 1; return m; }, {}));
  };
  useEffect(() => { cargar(); }, []);

  const errorSup = (e) => {
    const m = String((e && e.message) || e || "");
    if (m.includes("supervisores_cl_nombre_uq") || m.includes("23505")) return "Ya existe un supervisor con ese nombre.";
    if (m.includes("supervisores_cl_nombre_chk")) return "El nombre del supervisor debe tener al menos 3 letras.";
    return m;
  };
  const avisar = (t) => { setMsg(t); setTimeout(() => setMsg(""), 3500); };
  const actualizar = async (id, campos) => {
    setBusy(id);
    try { await api(`supervisores_cl?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ ...campos, actualizado_at: new Date().toISOString(), actualizado_por: quien }) });
          await cargar(); avisar("✓ Guardado"); }
    catch (e) { avisar(errorSup(e)); } finally { setBusy(null); }
  };
  const agregar = async () => {
    const nombre = nuevo.nombre.trim().replace(/\s+/g, " ");
    if (nombre.length < 3) { avisar("El nombre del supervisor debe tener al menos 3 letras."); return; }
    setBusy("__nuevo__");
    try { await api("supervisores_cl", { method: "POST", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ nombre, correo: nuevo.correo.trim() || null, telefono: nuevo.telefono.trim() || null,
                                   cecos_a_cargo: listaCecos(nuevo.cecos), actualizado_por: quien }) });
          setNuevo({ nombre: "", correo: "", telefono: "", cecos: "" }); await cargar(); avisar(`✓ Supervisor ${nombre} agregado`); }
    catch (e) { avisar(errorSup(e)); } finally { setBusy(null); }
  };
  const actualizarBit = async (email, campos) => {
    try {
      // la tabla de la bitácora está protegida: se guarda con funciones
      if ("scs_asignados" in campos) await rpc("fn_sup_cecos_guardar", { p_email: email, p_cecos: campos.scs_asignados, p_por: quien });
      if ("es_prueba" in campos) await rpc("fn_sup_prueba_guardar", { p_email: email, p_prueba: campos.es_prueba, p_por: quien });
      await cargar(); avisar("✓ Guardado en la bitácora"); }
    catch (e) { avisar(e.message); }
  };

  if (sup === null) return <div className="mt-card mt-sub">Cargando…</div>;
  const norm = (c) => String(c || "").toUpperCase().replace(/[_ ]/g, "");
  const cubiertos = new Set([
    ...supBit.filter(b => b.activo && !b.es_prueba).flatMap(b => arr(b.scs_asignados).map(norm)),
    ...sup.filter(x => x.activo).flatMap(x => arr(x.cecos_a_cargo).map(norm))]);
  const sinSup = cecos.filter(c => /^ML_/.test(c) && !cubiertos.has(norm(c)));

  return (
    <div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div className="mt-card">
        <div className="mt-tit">CECO que ve cada supervisor en la bitácora</div>
        <div className="mt-sub">
          Es el titular de cada CECO: lo ve en su bitácora con sus tareas, y en el Maestro un viaje sin supervisor por patente
          toma al titular de su CECO. Para una ausencia con fechas usa <b>Reemplazos</b> en vez de cambiar esto.
          Los usuarios de prueba siguen en la bitácora, pero no cuentan como titulares.
        </div>
        {sinSup.length > 0 && <div className="mt-msg" style={{ color: AMBAR }}>⚠ CECO sin supervisor: <b>{sinSup.join(", ")}</b></div>}
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla">
            <thead><tr><th>Supervisor</th><th>Correo</th><th>CECO a cargo (separados por coma)</th><th>Prueba</th></tr></thead>
            <tbody>
              {supBit.filter(b => b.activo).map(b => (
                <tr key={b.email} style={b.es_prueba ? { opacity: 0.55 } : {}}>
                  <td style={{ fontWeight: 600 }}>{b.nombre}</td>
                  <td style={{ fontSize: 11.5, color: "#64748b" }}>{b.email}</td>
                  <td><input className="mt-in" defaultValue={arr(b.scs_asignados).join(", ")} style={{ minWidth: 300 }}
                             onBlur={e => { const l = listaCecos(e.target.value);
                               if (l.join(",") !== arr(b.scs_asignados).join(",")) actualizarBit(b.email, { scs_asignados: l }); }} /></td>
                  <td><label style={{ fontSize: 11.5, color: "#64748b", whiteSpace: "nowrap" }}>
                    <input type="checkbox" checked={!!b.es_prueba} onChange={e => actualizarBit(b.email, { es_prueba: e.target.checked })} />
                    {" "}{b.es_prueba ? "de prueba" : "oficial"}</label></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-sub" style={{ marginTop: 8 }}>Las cuentas nuevas de la bitácora se crean con la invitación de siempre; aquí se ajustan sus CECO.</div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">Supervisores del Maestro</div>
        <div className="mt-sub">
          Cambiar un nombre se refleja en todos sus vehículos y en el Maestro. Un supervisor que deja la operación se
          desactiva (no se borra): sus vehículos conservan el historial.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla" style={{ marginBottom: 10 }}>
            <thead><tr><th>Nombre completo</th><th title="Como aparece en el Maestro y en el export">Nombre en el maestro</th>
              <th>Correo</th><th>Teléfono</th><th title="CECO que supervisa, aunque no use la bitácora">CECO a cargo</th>
              <th>Vehículos</th><th>Estado</th></tr></thead>
            <tbody>
              {sup.map(sp => (
                <tr key={sp.id} style={!sp.activo ? { opacity: 0.55 } : {}}>
                  <td><input className="mt-in" defaultValue={sp.nombre} style={{ minWidth: 220 }}
                             onBlur={e => { const v = e.target.value.trim().replace(/\s+/g, " "); if (v && v !== sp.nombre) actualizar(sp.id, { nombre: v }); }} /></td>
                  <td><input className="mt-in" defaultValue={sp.nombre_corto || ""} placeholder="NOMBRE APELLIDO" style={{ minWidth: 150, fontWeight: 700 }}
                             onBlur={e => { const v = e.target.value.trim().replace(/\s+/g, " ").toUpperCase(); if (v && v !== (sp.nombre_corto || "")) actualizar(sp.id, { nombre_corto: v }); }} /></td>
                  <td><input className="mt-in" defaultValue={sp.correo || ""} placeholder="correo" style={{ minWidth: 190 }}
                             onBlur={e => { const v = e.target.value.trim(); if (v !== (sp.correo || "")) actualizar(sp.id, { correo: v || null }); }} /></td>
                  <td><input className="mt-in" defaultValue={sp.telefono || ""} placeholder="teléfono" style={{ width: 120 }}
                             onBlur={e => { const v = e.target.value.trim(); if (v !== (sp.telefono || "")) actualizar(sp.id, { telefono: v || null }); }} /></td>
                  <td><input className="mt-in" defaultValue={arr(sp.cecos_a_cargo).join(", ")} placeholder="ej. ML_MELIPILLA" style={{ minWidth: 170 }}
                             onBlur={e => { const v = listaCecos(e.target.value); if (v.join(",") !== arr(sp.cecos_a_cargo).join(",")) actualizar(sp.id, { cecos_a_cargo: v }); }} /></td>
                  <td style={{ textAlign: "right" }}>{nVeh[sp.id] || 0}</td>
                  <td><label style={{ fontSize: 11.5, color: "#64748b", whiteSpace: "nowrap" }}>
                    <input type="checkbox" checked={!!sp.activo} disabled={busy === sp.id} onChange={e => actualizar(sp.id, { activo: e.target.checked })} />
                    {" "}{sp.activo ? "activo" : "inactivo"}</label></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label className="mt-lbl">Nombre<input className="mt-in" value={nuevo.nombre} placeholder="NOMBRE APELLIDO APELLIDO" style={{ width: 230 }}
                 onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} /></label>
          <label className="mt-lbl">Correo<input className="mt-in" value={nuevo.correo} placeholder="nombre@bigticket.cl" style={{ width: 200 }}
                 onChange={e => setNuevo({ ...nuevo, correo: e.target.value })} /></label>
          <label className="mt-lbl">Teléfono<input className="mt-in" value={nuevo.telefono} placeholder="+56 9…" style={{ width: 120 }}
                 onChange={e => setNuevo({ ...nuevo, telefono: e.target.value })} /></label>
          <label className="mt-lbl">CECO a cargo<input className="mt-in" value={nuevo.cecos} placeholder="ML_MELIPILLA"
                 onChange={e => setNuevo({ ...nuevo, cecos: e.target.value })} /></label>
          <button className="mt-btn pri" disabled={busy === "__nuevo__" || !nuevo.nombre.trim()} onClick={agregar}>
            {busy === "__nuevo__" ? "Agregando…" : "➕ Agregar supervisor"}</button>
        </div>
      </div>
    </div>
  );
}

// ── Centros de colecta (first mile) ────────────────────────────────────────
// ═══ Indicadores › Gestión Cliente: reglas (04-12-2026) ═══
// Todo lo que define el indicador se cambia aquí, sin desarrollo: procesos (plazo, domingos, qué es «resuelto»,
// penalidad, anulados), reglas generales (mes, CECO con dos supervisores, promedios, meta y colores) y justificaciones
// (quién aprueba, plazo y motivos). Se escribe solo por funciones (fn_gc_*) y cada cambio queda en gc_cambios_cl.
const GC_RESUELTO = [["cualquiera", "Cualquiera (lo primero)"], ["bitacora", "Solo bitácora"], ["resultado", "Solo resultado real"]];
const GC_RESULTADO = {
  pnr_meli: "comprobante cargado en MELI", postventa_ol: "respuesta enviada al cliente",
  aud_limpieza: "auditoría realizada", aud_programada: "auditoría realizada", cierre_bitacora: "—",
};
const GC_REGLAS = [
  ["gc_desde", "Rige desde", "fecha", "Antes de esta fecha el indicador es marcha blanca."],
  ["gc_mes_por", "Mes del caso", [["vencimiento", "Mes del vencimiento"], ["creacion", "Mes de creación"]], ""],
  ["gc_ceco_dos", "CECO con dos supervisores", [["ambos", "El caso cuenta para ambos"], ["repartir", "Se reparte (medio caso a cada uno)"]], ""],
  ["gc_jefes_promedio", "Resultado de cada jefe zonal", [["simple", "Promedio simple de sus supervisores"], ["ponderado", "Ponderado por cantidad de casos"]], ""],
  ["gc_total_promedio", "Resultado total (subgerencia)", [["supervisores", "Promedio de todos los supervisores"], ["jefes", "Promedio de las zonas"]], ""],
  ["gc_meta", "Meta (verde desde, %)", "num", ""],
  ["gc_amarillo", "Amarillo desde (%)", "num", "Bajo este valor se muestra en rojo."],
];
function GestionClienteReglas({ quien, usuario }) {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState("");
  const [nuevoMotivo, setNuevoMotivo] = useState("");
  const mesHoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 8) + "01";
  const cargar = async () => {
    const [procesos, cfg, motivos, cambios, zonas] = await Promise.all([
      apiSuave("gc_procesos_cl?select=*&order=orden", null),
      apiSuave("ca_config_cl?clave=like.gc_*&select=clave,valor", []),
      apiSuave("gc_motivos_cl?select=*&order=orden,nombre", []),
      apiSuave("gc_cambios_cl?select=*&order=id.desc&limit=40", []),
      apiSuave(`rpc/fn_gc_resumen_zonas?p_mes=${mesHoy}`, []),
    ]);
    setD({ procesos, cfg: Object.fromEntries((cfg || []).map((x) => [x.clave, x.valor])), motivos: motivos || [], cambios: cambios || [], zonas: zonas || [] });
  };
  useEffect(() => { cargar(); }, []);
  if (d === null) return <div className="mt-card mt-sub">Cargando…</div>;
  if (!d.procesos) return <div className="mt-card"><div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL 198 y 199 de Gestión Cliente.</div></div>;
  const yo = String((usuario && usuario.email) || "").toLowerCase();
  const puede = String(d.cfg.gc_editores || "").toLowerCase().split(/[,\s]+/).includes(yo);
  const hecho = async (f, texto) => {
    setMsg("");
    try { await f(); setMsg("✓ " + texto); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); await cargar(); }
  };
  const proc = (p, campo, valor) => hecho(() => rpc("fn_gc_proceso_guardar", { p_codigo: p.codigo, p_campo: campo, p_valor: String(valor), p_por: quien }), `${p.nombre}: guardado`);
  const regla = (clave, valor, etiqueta) => hecho(() => rpc("fn_gc_config_guardar", { p_clave: clave, p_valor: String(valor).trim(), p_por: quien }), `${etiqueta}: guardado`);
  const motivo = (m, cambios) => hecho(() => rpc("fn_gc_motivo_guardar", { p_codigo: m.codigo || null, p_nombre: cambios.nombre ?? m.nombre, p_activo: cambios.activo ?? m.activo ?? true, p_orden: Number(cambios.orden ?? m.orden ?? 100), p_por: quien }), "Motivo guardado");
  const chk = (p, campo, aplica = true) => aplica
    ? <input type="checkbox" disabled={!puede || (p.codigo === "cierre_bitacora" && campo === "activo")} checked={!!p[campo]} onChange={(e) => proc(p, campo, e.target.checked)} />
    : <span style={{ color: "#cbd5e1" }}>—</span>;
  const color = (pct) => pct == null ? "#94a3b8" : pct >= Number(d.cfg.gc_meta || 95) ? VERDE : pct >= Number(d.cfg.gc_amarillo || 85) ? AMBAR : ROJO;
  const fmt = (x) => x == null ? "—" : String(x).replace(".", ",");
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">🎯 Gestión Cliente: reglas del indicador</div>
        <div className="mt-sub">
          Cada tarea con plazo de un supervisor es un caso (vale 1). % = (cumple + justificado) ÷ casos del mes sin contar los pendientes.
          Todo lo de esta pantalla cambia el indicador al momento, también para los meses anteriores, y queda en el historial con quién y cuándo.
          {puede ? "" : " Solo pueden editar las personas autorizadas (gc_editores); tú puedes verlo."}
        </div>
        {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "4px 0 2px" }}>
          {d.zonas.map((z) => (
            <div key={z.zona} style={{ border: "1px solid #e6e9ef", borderRadius: 10, padding: "8px 14px", minWidth: 120 }}>
              <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>{z.zona} · este mes</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: color(z.pct) }}>{z.pct == null ? "—" : fmt(z.pct) + " %"}</div>
              <div style={{ fontSize: 10.5, color: "#94a3b8" }}>{fmt(z.casos)} casos · {z.supervisores} sup.</div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">1 · Procesos</div>
        <div className="mt-sub">
          <b>Resuelto por</b>: «Solo bitácora» = cuenta solo la respuesta del supervisor en su bitácora · «Solo resultado real» = cuenta solo el resultado (columna de la derecha) ·
          «Cualquiera» = lo primero que ocurra. <b>Sin domingos</b>: el plazo no corre los domingos. <b>Penalidad = no cumple</b>: un PNR que MELI deja con penalidad o sin
          comprobante es no cumple aunque se haya respondido. <b>Anulados cuentan</b>: incluir los PNR que MELI anuló sin comprobante.
          <b> Justif. de Cuidado de Activo</b>: una auditoría no realizada y justificada por Cuidado de Activo cuenta como justificada.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla">
            <thead><tr><th>Proceso</th><th>Activo</th><th>Plazo (horas)</th><th>Sin domingos</th><th>Resuelto por</th><th>Resultado real</th><th>Penalidad = no cumple</th><th>Anulados cuentan</th><th>Justif. de Cuidado de Activo</th></tr></thead>
            <tbody>
              {d.procesos.map((p) => (
                <tr key={p.codigo} style={{ opacity: p.activo ? 1 : 0.55 }}>
                  <td><b style={{ color: NAVY }}>{p.nombre}</b><div style={{ fontSize: 10.5, color: "#94a3b8" }}>{p.nota}</div></td>
                  <td>{chk(p, "activo")}</td>
                  <td><input className="mt-in" type="number" min="1" style={{ width: 80 }} defaultValue={p.sla_horas} disabled={!puede} key={"sla" + p.sla_horas}
                             onBlur={(e) => Number(e.target.value) !== Number(p.sla_horas) && proc(p, "sla_horas", e.target.value)} /></td>
                  <td>{chk(p, "sin_domingos")}</td>
                  <td><select className="mt-in" value={p.resuelto_por} disabled={!puede} onChange={(e) => proc(p, "resuelto_por", e.target.value)}>
                    {GC_RESUELTO.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
                  <td style={{ fontSize: 11.5, color: "#475569" }}>{GC_RESULTADO[p.codigo] || "—"}</td>
                  <td>{chk(p, "penalidad_no_cumple", p.codigo === "pnr_meli")}</td>
                  <td>{chk(p, "anulados_cuentan", p.codigo === "pnr_meli")}</td>
                  <td>{chk(p, "just_ca_cuenta", p.codigo.startsWith("aud_"))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-sub" style={{ marginTop: 8, color: "#94a3b8" }}>El cierre de bitácora no se puede activar hasta que exista su registro por supervisor. Cambiar un plazo recalcula el límite de todos los casos.</div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">2 · Reglas generales</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12, marginTop: 8 }}>
          {GC_REGLAS.map(([k, et, tipo, ayuda]) => (
            <label key={k} className="mt-lbl">{et}
              {Array.isArray(tipo)
                ? <select className="mt-in" value={d.cfg[k] || ""} disabled={!puede} onChange={(e) => regla(k, e.target.value, et)}>
                    {tipo.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                : <input className="mt-in" type={tipo === "fecha" ? "date" : "number"} defaultValue={d.cfg[k] || ""} key={k + (d.cfg[k] || "")} disabled={!puede}
                         onBlur={(e) => e.target.value && e.target.value !== d.cfg[k] && regla(k, e.target.value, et)} />}
              {ayuda && <span style={{ fontWeight: 400, color: "#94a3b8" }}>{ayuda}</span>}
            </label>
          ))}
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">3 · Justificaciones</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12, marginTop: 8 }}>
          <label className="mt-lbl">Quién las aprueba (correos separados por coma)
            <input className="mt-in" defaultValue={d.cfg.gc_justifican || ""} key={"j" + (d.cfg.gc_justifican || "")} disabled={!puede}
                   onBlur={(e) => e.target.value.trim() !== (d.cfg.gc_justifican || "") && regla("gc_justifican", e.target.value, "Quién aprueba")} /></label>
          <label className="mt-lbl">Plazo para pedirla después del vencimiento (horas)
            <input className="mt-in" type="number" min="0" defaultValue={d.cfg.gc_just_plazo_h || ""} key={"p" + (d.cfg.gc_just_plazo_h || "")} disabled={!puede}
                   onBlur={(e) => e.target.value && e.target.value !== d.cfg.gc_just_plazo_h && regla("gc_just_plazo_h", e.target.value, "Plazo para pedirla")} /></label>
        </div>
        <div className="mt-lbl" style={{ marginTop: 14 }}>Motivos</div>
        <table className="mt-tabla" style={{ maxWidth: 720, marginTop: 4 }}>
          <thead><tr><th>Orden</th><th>Motivo</th><th>Activo</th></tr></thead>
          <tbody>
            {d.motivos.map((m) => (
              <tr key={m.codigo} style={{ opacity: m.activo ? 1 : 0.55 }}>
                <td><input className="mt-in" type="number" style={{ width: 64 }} defaultValue={m.orden} key={"o" + m.orden} disabled={!puede}
                           onBlur={(e) => Number(e.target.value) !== m.orden && motivo(m, { orden: e.target.value })} /></td>
                <td><input className="mt-in" style={{ width: "100%" }} defaultValue={m.nombre} key={"n" + m.nombre} disabled={!puede}
                           onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== m.nombre && motivo(m, { nombre: e.target.value })} /></td>
                <td><input type="checkbox" checked={!!m.activo} disabled={!puede} onChange={(e) => motivo(m, { activo: e.target.checked })} /></td>
              </tr>
            ))}
            {puede && (
              <tr>
                <td></td>
                <td><input className="mt-in" style={{ width: "100%" }} placeholder="Nuevo motivo" value={nuevoMotivo} onChange={(e) => setNuevoMotivo(e.target.value)} /></td>
                <td><button className="mt-btn pri" disabled={!nuevoMotivo.trim()} onClick={async () => { await motivo({ codigo: null, activo: true, orden: (d.motivos.length + 1) * 10 }, { nombre: nuevoMotivo }); setNuevoMotivo(""); }}>Agregar</button></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-card">
        <div className="mt-tit">Historial de cambios</div>
        {d.cambios.length ? (
          <table className="mt-tabla" style={{ marginTop: 6 }}>
            <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Antes</th><th>Después</th></tr></thead>
            <tbody>{d.cambios.map((c) => (
              <tr key={c.id}>
                <td style={{ whiteSpace: "nowrap" }}>{new Date(c.at).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}</td>
                <td>{c.por}</td><td>{c.clave}{c.campo ? " · " + c.campo : ""}</td><td style={{ color: "#94a3b8" }}>{c.antes ?? "—"}</td><td><b>{c.despues ?? "—"}</b></td>
              </tr>))}</tbody>
          </table>
        ) : <div className="mt-sub">Todavía no hay cambios.</div>}
      </div>
    </div>
  );
}

function CentrosColecta({ quien }) {
  const [filas, setFilas] = useState(null);
  const [cecos, setCecos] = useState([]);
  const [nuevo, setNuevo] = useState({ centro: "", ceco: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [c, ca] = await Promise.all([
      apiSuave("centros_colecta_cl?select=centro,ceco&order=centro", []),
      apiSuave("cecos_admin?select=nombre&activo=eq.true&order=nombre", []),
    ]);
    setFilas(c || []); setCecos([...new Set((ca || []).map(x => x.nombre))].filter(x => /^ML_/.test(x)));
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (centro, ceco) => {
    setMsg("");
    try { await rpc("fn_centro_colecta_guardar", { p_centro: centro, p_ceco: ceco, p_por: quien });
          setMsg(ceco ? `✓ ${centro.toUpperCase()} → ${ceco}` : `✓ ${centro} quitado`); setNuevo({ centro: "", ceco: "" }); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (filas === null) return <div className="mt-card mt-sub">Cargando…</div>;
  return (
    <div className="mt-card">
      <div className="mt-tit">Centros de colecta</div>
      <div className="mt-sub">
        MELI informa las colectas de first mile con su centro (CLRM03, CLRM04…). Aquí se define a qué CECO pertenece cada
        centro: ese CECO queda en el Maestro y en el pago, y su supervisor (o quien lo reemplace) confirma las colectas en
        su bitácora. Un cambio rige para las colectas que se recalculen desde ahora.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <table className="mt-tabla" style={{ maxWidth: 640 }}>
        <thead><tr><th>Centro MELI</th><th>CECO</th><th></th></tr></thead>
        <tbody>
          {filas.map(x => (
            <tr key={x.centro}>
              <td style={{ fontWeight: 700, color: NAVY }}>{x.centro}</td>
              <td><select className="mt-in" value={x.ceco || ""} onChange={e => e.target.value && guardar(x.centro, e.target.value)}>
                {[...new Set([x.ceco, ...cecos].filter(Boolean))].map(c => <option key={c}>{c}</option>)}
              </select></td>
              <td><button className="mt-btn rojo" onClick={() => window.confirm(`¿Quitar ${x.centro}? Sus colectas quedarán sin CECO en el Maestro hasta asignarlo de nuevo.`) && guardar(x.centro, null)}>Quitar</button></td>
            </tr>
          ))}
          <tr>
            <td><input className="mt-in" value={nuevo.centro} placeholder="CLRM05" style={{ width: 110 }}
                       onChange={e => setNuevo({ ...nuevo, centro: e.target.value.toUpperCase().trim() })} /></td>
            <td><select className="mt-in" value={nuevo.ceco} onChange={e => setNuevo({ ...nuevo, ceco: e.target.value })}>
              <option value="">Elige el CECO</option>{cecos.map(c => <option key={c}>{c}</option>)}</select></td>
            <td><button className="mt-btn pri" disabled={!nuevo.centro || !nuevo.ceco} onClick={() => guardar(nuevo.centro, nuevo.ceco)}>Agregar</button></td>
          </tr>
        </tbody>
      </table>
      <div className="mt-sub" style={{ marginTop: 8, color: "#94a3b8" }}>
        Ojo: la colecta de un centro que no está aquí queda sin CECO y con alerta en Revisión zonas. Esta regla rige
        solo para las colectas de los lunes; los otros días las rutas de entrega y retiro son de cada SC.
      </div>
      <RecolectaEnRuta quien={quien} cecos={cecos} />
    </div>
  );
}

// CECO donde la recolecta va dentro de la ruta UM (hoy Arica): su supervisor la
// marca en la bitácora y cada recolecta se paga como una guía más de la ruta.
function RecolectaEnRuta({ quien, cecos }) {
  const [hab, setHab] = useState(null);
  const [nuevo, setNuevo] = useState("");
  const [msg, setMsg] = useState("");
  const cargar = async () => setHab(await apiSuave("cecos_recolecta_ruta_cl?select=ceco,activo,actualizado_por&order=ceco", null));
  useEffect(() => { cargar(); }, []);
  const guardar = async (ceco, activo) => {
    setMsg("");
    try { await rpc("fn_ceco_recolecta_guardar", { p_ceco: ceco, p_activo: activo, p_por: quien });
          setMsg(`✓ ${ceco}: recolecta en ruta ${activo ? "activa" : "desactivada"}`); setNuevo(""); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (hab === null) return <div className="mt-sub" style={{ marginTop: 16, color: AMBAR }}>Falta el SQL de recolectas en ruta (cecos_recolecta_ruta_cl).</div>;
  return (
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid #eef1f5" }}>
      <div className="mt-tit">Recolecta dentro de la ruta UM</div>
      <div className="mt-sub">
        En estos CECO la recolecta es un punto más de la ruta de última milla. Su supervisor marca en la bitácora
        (ítem "Recolectas en ruta") qué rutas recolectaron y cuántas veces; cada recolecta se paga como una guía más.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {hab.map(x => (
          <label key={x.ceco} className="mt-chip" style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={!!x.activo} onChange={e => guardar(x.ceco, e.target.checked)} />{x.ceco}
          </label>
        ))}
        <select className="mt-in" value={nuevo} onChange={e => setNuevo(e.target.value)}>
          <option value="">Agregar CECO…</option>
          {cecos.filter(c => !hab.some(x => x.ceco === c)).map(c => <option key={c}>{c}</option>)}
        </select>
        <button className="mt-btn pri" disabled={!nuevo} onClick={() => guardar(nuevo, true)}>Agregar</button>
      </div>
    </div>
  );
}

// ── Justificación automática de devoluciones ───────────────────────────────
// Cada motivo de devolución de MELI tiene un grupo y una regla Sí/No. Las
// devoluciones con un motivo que justifica cuentan como cumplidas en el NS de su
// ruta: (entregados + justificadas) ÷ cargados, y con eso en el pago.
const GRUPOS = { A: "Causa del comprador o la dirección", B: "Causa de MELI o la planificación",
                 C: "Causa operativa del conductor", D: "Fuerza mayor" };
function JustificacionDevoluciones({ quien }) {
  const [reglas, setReglas] = useState(null);
  const [sinRegla, setSinRegla] = useState([]);
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const desde = sumar(hoyCL(), -30);
    const [r, d] = await Promise.all([
      apiSuave("motivos_justificacion_cl?select=*&order=grupo,motivo", null),
      apiSuave(`vw_devoluciones_justif_cl?fecha=gte.${desde}&regla=is.null&select=motivo_codigo,motivo&limit=5000`, []),
    ]);
    setReglas(r);
    const cuenta = {};
    (d || []).forEach(x => { const k = x.motivo_codigo || x.motivo || "(sin motivo)";
      cuenta[k] = cuenta[k] || { clave: k, codigo: x.motivo_codigo || null, motivo: x.motivo || "", casos: 0 }; cuenta[k].casos++; });
    setSinRegla(Object.values(cuenta).sort((a, b) => b.casos - a.casos));
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (x, grupo, justifica) => {
    setMsg("");
    try { await rpc("fn_motivo_justif_guardar", { p_clave: x.clave, p_codigo: x.codigo || null, p_motivo: x.motivo || x.clave,
            p_grupo: grupo, p_justifica: justifica, p_por: quien });
          setMsg(`✓ ${x.motivo || x.clave}: ${justifica ? "justifica" : "no justifica"} (grupo ${grupo})`); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (reglas === null) return (
    <div className="mt-card"><div className="mt-tit">Justificación de devoluciones</div>
      <div className="mt-sub" style={{ color: AMBAR }}>No se pudo leer la tabla de reglas: faltan los SQL de esta pasada (motivos_justificacion_cl).</div></div>
  );
  return (
    <div>
      <div className="mt-card">
        <div className="mt-tit">Motivos que se justifican solos</div>
        <div className="mt-sub">
          Si una devolución tiene un motivo marcado <b>Sí</b>, se justifica automáticamente: cuenta como cumplida en el NS
          de su ruta, (entregados + justificadas) ÷ cargados, y con eso en el pago. En el Maestro, la línea muestra
          <b style={{ color: "#FF6600" }}> J</b> con cuántas se justificaron, y cada devolución dice si quedó justificada.
          Un cambio aquí rige para todos los días que se vuelvan a consultar, incluidos los pasados.
        </div>
        {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla">
            <thead><tr><th>Código MELI</th><th>Motivo</th><th>Grupo</th><th>¿Justifica?</th><th>Último cambio</th></tr></thead>
            <tbody>
              {reglas.map(x => (
                <tr key={x.clave}>
                  <td style={{ fontFamily: "monospace", fontSize: 11.5, color: "#475569" }}>{x.codigo || "(sin código)"}</td>
                  <td>{x.motivo}</td>
                  <td><select className="mt-in" value={x.grupo} onChange={e => guardar(x, e.target.value, x.justifica)}>
                    {Object.entries(GRUPOS).map(([g, t]) => <option key={g} value={g}>{g} · {t}</option>)}
                  </select></td>
                  <td>
                    <span style={{ display: "inline-flex", border: "1px solid #dfe4ec", borderRadius: 8, overflow: "hidden" }}>
                      {[[true, "Sí"], [false, "No"]].map(([v, t]) => (
                        <button key={t} onClick={() => x.justifica !== v && guardar(x, x.grupo, v)}
                                style={{ border: 0, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                                         background: x.justifica === v ? (v ? VERDE : ROJO) : "#fff", color: x.justifica === v ? "#fff" : "#64748b" }}>{t}</button>
                      ))}
                    </span>
                  </td>
                  <td style={{ fontSize: 11, color: "#64748b" }}>{x.actualizado_por || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ExcepcionesCeco quien={quien} reglas={reglas} />
      <div className="mt-card">
        <div className="mt-tit">Motivos sin regla (últimos 30 días)</div>
        <div className="mt-sub">Si MELI empieza a usar un motivo nuevo, aparece aquí. Mientras no tenga regla, sus devoluciones no se justifican.</div>
        {sinRegla.length === 0 ? <div className="mt-sub" style={{ color: VERDE }}>✓ Todos los motivos tienen regla.</div> : (
          <table className="mt-tabla" style={{ maxWidth: 820 }}>
            <thead><tr><th>Código</th><th>Motivo</th><th>Casos</th><th>Definir</th></tr></thead>
            <tbody>
              {sinRegla.map(x => (
                <tr key={x.clave}>
                  <td style={{ fontFamily: "monospace", fontSize: 11.5 }}>{x.codigo || "(sin código)"}</td>
                  <td>{x.motivo}</td>
                  <td style={{ textAlign: "right" }}>{x.casos}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="mt-btn" onClick={() => guardar(x, "A", true)} style={{ marginRight: 6 }}>Justifica (A)</button>
                    <button className="mt-btn rojo" onClick={() => guardar(x, "C", false)}>No justifica (C)</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Excepciones por CECO ───────────────────────────────────────────────────
// Un CECO puede tratar un motivo distinto a la regla general. "Con evidencia":
// la devolución le pide al supervisor de ese CECO, en su bitácora, la observación
// y la foto (p. ej. faltante o dañado detectado en la carga); administración la
// aprueba en el Maestro (Devoluciones) y recién ahí se justifica.
const MODOS = { si: ["Sí, automático", VERDE], evidencia: ["Con evidencia del supervisor", "#1d4ed8"], no: ["No justifica", ROJO] };
function ExcepcionesCeco({ quien, reglas }) {
  const [filas, setFilas] = useState(null);
  const [cecos, setCecos] = useState([]);
  const [f, setF] = useState({ ceco: "", clave: "", modo: "evidencia" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [x, ca] = await Promise.all([
      apiSuave("justif_ceco_cl?select=*&order=ceco,clave", null),
      apiSuave("cecos_admin?select=nombre&activo=eq.true&order=nombre", []),
    ]);
    setFilas(x); setCecos([...new Set((ca || []).map(c => c.nombre))].filter(c => /^ML_/.test(c)));
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (ceco, clave, modo) => {
    setMsg("");
    try { await rpc("fn_justif_ceco_guardar", { p_ceco: ceco, p_clave: clave, p_modo: modo, p_por: quien });
          setMsg(modo ? `✓ ${ceco}: guardado` : `✓ ${ceco}: vuelve a la regla general`); setF({ ...f, clave: "" }); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const motivo = (clave) => (reglas || []).find(r => r.clave === clave)?.motivo || clave;
  const general = (clave) => { const r = (reglas || []).find(x => x.clave === clave); return r ? (r.justifica ? "Sí" : "No") : "sin regla"; };
  if (filas === null) return (
    <div className="mt-card"><div className="mt-tit">Excepciones por CECO</div>
      <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (justif_ceco_cl).</div></div>
  );
  return (
    <div className="mt-card">
      <div className="mt-tit">Excepciones por CECO</div>
      <div className="mt-sub">
        Un CECO puede justificar un motivo que en general no se justifica, o al revés. Con <b>"Con evidencia del supervisor"</b>,
        cada devolución con ese motivo le pide al supervisor del CECO, en su bitácora, la observación y la foto (por ejemplo,
        un faltante que no llegó a la bodega o un dañado detectado en la carga). Administración la aprueba en
        Maestro → Devoluciones, y recién ahí cuenta en el NS y en el pago. Rige para devoluciones desde el 20-nov-2026.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      {filas.length > 0 && (
        <table className="mt-tabla" style={{ marginBottom: 12 }}>
          <thead><tr><th>CECO</th><th>Motivo</th><th>Regla general</th><th>En este CECO</th><th>Último cambio</th><th></th></tr></thead>
          <tbody>
            {filas.map(x => (
              <tr key={x.ceco + x.clave}>
                <td style={{ fontWeight: 700, color: NAVY }}>{x.ceco}</td>
                <td>{motivo(x.clave)}</td>
                <td style={{ color: "#64748b" }}>{general(x.clave)}</td>
                <td><select className="mt-in" value={x.modo} onChange={e => guardar(x.ceco, x.clave, e.target.value)}
                            style={{ color: MODOS[x.modo]?.[1], fontWeight: 700 }}>
                  {Object.entries(MODOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
                </select></td>
                <td style={{ fontSize: 11, color: "#64748b" }}>{x.actualizado_por || "—"}</td>
                <td><button className="mt-btn rojo" onClick={() => window.confirm(`¿Quitar la excepción de ${x.ceco}? Ese motivo vuelve a la regla general en ese CECO.`) && guardar(x.ceco, x.clave, null)}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label className="mt-lbl">CECO
          <select className="mt-in" value={f.ceco} onChange={e => setF({ ...f, ceco: e.target.value })}>
            <option value="">Elige el CECO</option>{cecos.map(c => <option key={c}>{c}</option>)}
          </select></label>
        <label className="mt-lbl">Motivo
          <select className="mt-in" value={f.clave} onChange={e => setF({ ...f, clave: e.target.value })}>
            <option value="">Elige el motivo</option>
            {(reglas || []).map(r => <option key={r.clave} value={r.clave}>{r.motivo}{r.codigo ? ` (${r.codigo})` : ""}</option>)}
          </select></label>
        <label className="mt-lbl">En este CECO
          <select className="mt-in" value={f.modo} onChange={e => setF({ ...f, modo: e.target.value })}>
            {Object.entries(MODOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
          </select></label>
        <button className="mt-btn pri" disabled={!f.ceco || !f.clave} onClick={() => guardar(f.ceco, f.clave, f.modo)}>Agregar excepción</button>
      </div>
    </div>
  );
}

// ── Pago de hitos (Bitácora → Hitos Maestro) ───────────────────────────────
// Cómo se paga cada sorting y cada ambulancia interna, por CECO o para todos.
// Sorting: monto fijo por servicio. Ambulancia: el supervisor consigna el valor
// en la bitácora (se le sugiere el de aquí) y administración lo puede corregir
// en el Maestro. Desactivar una regla deja de pagar ese tipo de hito en ese CECO.
const TIPOS_HITO = { sorting: "Sorting", ambulancia: "Ambulancia interna" };
const MODOS_HITO = { fijo: "Monto fijo por servicio", por_entregado: "Monto por entregado" };
const pesos = (v) => "$" + Math.round(Number(v) || 0).toLocaleString("es-CL");
function PagoHitos({ quien }) {
  const [filas, setFilas] = useState(null);
  const [cecos, setCecos] = useState([]);
  const [f, setF] = useState({ tipo: "sorting", ceco: "TODOS", modo: "fijo", monto: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [x, ca] = await Promise.all([
      apiSuave("hitos_tarifas_cl?select=*&order=tipo,ceco", null),
      apiSuave("cecos_admin?select=nombre&activo=eq.true&order=nombre", []),
    ]);
    setFilas(x); setCecos([...new Set((ca || []).map(c => c.nombre))].filter(c => /^ML_/.test(c)));
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (r) => {
    setMsg("");
    if (!(Number(r.monto) >= 0) || r.monto === "") { setMsg("Indica el monto."); return; }
    try { await rpc("fn_hito_tarifa_guardar2", { p_tipo: r.tipo, p_ceco: r.ceco, p_modo: r.modo, p_monto: Number(r.monto), p_activo: r.activo !== false,
            p_desde: r.vigente_desde || null, p_hasta: r.vigente_hasta || null, p_por: quien });
          setMsg(`✓ ${TIPOS_HITO[r.tipo]} · ${r.ceco}: guardado`); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (filas === null) return (
    <div className="mt-card"><div className="mt-tit">Pago de hitos</div>
      <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (hitos_tarifas_cl).</div></div>
  );
  return (
    <div className="mt-card">
      <div className="mt-tit">Pago de hitos de la bitácora</div>
      <div className="mt-sub">
        Cómo se paga cada <b>sorting</b> y cada <b>ambulancia interna</b> que registran los supervisores en Hitos Maestro.
        Una regla de un CECO manda sobre la de "TODOS". En la ambulancia, el supervisor consigna el valor en la bitácora
        (se le sugiere el de aquí) y administración lo puede corregir en el Maestro. Una regla desactivada deja de pagar ese
        tipo de hito en ese CECO. La ruta madre paga sus entregados menos los de la ambulancia.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      {filas.length > 0 && (
        <table className="mt-tabla" style={{ marginBottom: 12, maxWidth: 900 }}>
          <thead><tr><th>Hito</th><th>CECO</th><th>Cómo se paga</th><th>Monto</th><th>Vigente desde</th><th>Vigente hasta</th><th>Activa</th><th>Último cambio</th></tr></thead>
          <tbody>
            {filas.map(x => (
              <tr key={x.tipo + x.ceco} style={!x.activo ? { opacity: 0.55 } : undefined}>
                <td style={{ fontWeight: 700, color: NAVY }}>{TIPOS_HITO[x.tipo]}</td>
                <td>{x.ceco}</td>
                <td><select className="mt-in" value={x.modo} onChange={e => guardar({ ...x, modo: e.target.value })}>
                  {Object.entries(MODOS_HITO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
                <td><input className="mt-in" type="number" min="0" defaultValue={x.monto} style={{ width: 120 }}
                           onBlur={e => Number(e.target.value) !== Number(x.monto) && guardar({ ...x, monto: e.target.value })} />
                  <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 6 }}>{pesos(x.monto)}</span></td>
                <td><input className="mt-in" type="date" defaultValue={x.vigente_desde || ""} onBlur={e => e.target.value !== (x.vigente_desde || "") && guardar({ ...x, vigente_desde: e.target.value || null })} /></td>
                <td><input className="mt-in" type="date" defaultValue={x.vigente_hasta || ""} onBlur={e => e.target.value !== (x.vigente_hasta || "") && guardar({ ...x, vigente_hasta: e.target.value || null })} />
                  {!x.vigente_hasta && <div style={{ fontSize: 10.5, color: "#94a3b8" }}>sin término</div>}</td>
                <td><input type="checkbox" checked={!!x.activo} onChange={e => guardar({ ...x, activo: e.target.checked })} /></td>
                <td style={{ fontSize: 11, color: "#64748b" }}>{x.actualizado_por || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label className="mt-lbl">Hito
          <select className="mt-in" value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>
            {Object.entries(TIPOS_HITO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="mt-lbl">CECO
          <select className="mt-in" value={f.ceco} onChange={e => setF({ ...f, ceco: e.target.value })}>
            <option value="TODOS">TODOS</option>{cecos.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="mt-lbl">Cómo se paga
          <select className="mt-in" value={f.modo} onChange={e => setF({ ...f, modo: e.target.value })}>
            {Object.entries(MODOS_HITO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="mt-lbl">Monto ($)
          <input className="mt-in" type="number" min="0" value={f.monto} onChange={e => setF({ ...f, monto: e.target.value })} style={{ width: 120 }} /></label>
        <button className="mt-btn pri" disabled={f.monto === ""} onClick={() => guardar({ ...f, activo: true })}>Agregar regla</button>
      </div>
    </div>
  );
}

// ── Glosario del Maestro ───────────────────────────────────────────────────
// Qué significa cada origen, columna nueva y estado interno, y qué decide si una
// línea se tarifica sola o queda para el analista. Es la referencia común para
// administración, analistas y supervisores.
const GLOSARIO = [
  { tit: "Origen de la línea", filas: [
    ["API", "#1E3A6E", "#E8EEF8", "La línea viene de la conexión con el sistema del cliente: MELI (Logistic y First Mile), DispatchTrack en Canon, Driv.in en Rosen. Sus cifras (paradas, cargados, entregados) nunca se editan a mano. ID: el de la ruta del cliente, por ejemplo 73294575."],
    ["Interno", "#A3440B", "#FDEBDD", "La línea nace en la Bitácora del supervisor porque el cliente no la informa: una ambulancia interna o un sorting. Tiene un ID propio para no mezclarse con las del cliente: 73294575-AI1 (ambulancia 1 de la ruta 73294575) o SORT-SRM1-201126-01."],
  ]},
  { tit: "Tipos de línea interna", filas: [
    ["Ambulancia interna", "#E8651A", "#FFF7F1", "Otro vehículo se lleva parte de la carga de una ruta (la ruta madre). Sus paquetes se RESTAN de la madre: la madre paga sus entregados menos los de la ambulancia y la ambulancia paga los suyos. La suma de ambas nunca supera lo que informa la API. El supervisor consigna el monto acordado y ese monto lo aprueba su jefe."],
    ["Sorting", "#1E3A6E", "#F4F8FF", "Servicio interno de clasificación en bodega: se paga al transporte, no se cobra al cliente. Cuenta como 1 servicio (paradas, cargados y entregados = 1) y se paga según Mantenedor → Pago de hitos."],
    ["Observación", "#1D6B45", "#F3FAF6", "Nota del supervisor sobre una ruta API (incidencia, descuento, cobro adicional, pago especial u otro). No cambia las cifras; si es «Pago especial» la ruta pasa a tarificación manual."],
  ]},
  { tit: "Columnas nuevas del Maestro", filas: [
    ["Observación", "#334155", "#F6F8FB", "Observaciones de la bitácora sobre esa ruta, con quién y cuándo."],
    ["Ajuste AI", "#A82E22", "#FDECEC", "Paquetes que pasan de la ruta madre a sus ambulancias internas: −25 en la madre, +25 en la ambulancia."],
    ["Entr. pago", "#0D2B52", "#F7F9FC", "Entregados que se pagan: entregados de la API − ambulancias + recolectas en ruta. Es lo que alimenta Maestro Pago con el tarificador de cada CECO."],
    ["Estado cliente", "#475569", "#EEF2F9", "Lo que informa el cliente (MELI, etc.) sobre la ruta. En las líneas internas va «—»."],
    ["Estado interno", "#1E3A6E", "#E8EEF8", "En qué paso del proceso de pago está la línea (ver abajo). Decide si se tarifica sola o queda para el analista."],
  ]},
  { tit: "Estados internos (qué se tarifica solo)", filas: [
    ["En ventana", "#1E3A6E", "#E8EEF8", "El supervisor todavía puede editar el hito (24 h desde que lo registró). Todavía no se paga."],
    ["Por revisar", "#7A4A00", "#FFF1DB", "Algo lo debe revisar el analista antes de pagar: empresa sin certificar, ambulancia sin el ok del jefe, ruta sin tarifa o sin CECO. No se paga hasta resolverlo."],
    ["Tarificación manual", "#A3440B", "#FDEBDD", "No se tarifica automático: la decide el analista. Por ejemplo, una ruta con observación de «Pago especial»: el analista ingresa el monto en Maestro Pago."],
    ["Lista para pago", "#1E6B3A", "#E6F4EA", "Pasa automático: el tarificador la valoriza y entra al pago."],
    ["En prefactura", "#3E4656", "#EEF0F3", "La línea ya se incluyó en una prefactura enviada a la empresa. Ya no cambia."],
  ]},
];
function Glosario() {
  return (
    <div>
      {GLOSARIO.map(g => (
        <div key={g.tit} className="mt-card">
          <div className="mt-tit">{g.tit}</div>
          <table className="mt-tabla" style={{ marginTop: 8 }}>
            <tbody>
              {g.filas.map(([t, c, f, d]) => (
                <tr key={t}>
                  <td style={{ width: 190, verticalAlign: "top" }}>
                    <span style={{ display: "inline-block", padding: "3px 9px", borderRadius: 8, fontWeight: 800, fontSize: 12, color: c, background: f }}>{t}</span>
                  </td>
                  <td style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.55 }}>{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="mt-card">
        <div className="mt-tit">El camino de una línea</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, marginTop: 8 }}>
          {[["En ventana", "#E8EEF8", "#1E3A6E"], ["Por revisar / Tarificación manual", "#FFF1DB", "#7A4A00"], ["Lista para pago", "#E6F4EA", "#1E6B3A"], ["En prefactura", "#EEF0F3", "#3E4656"]]
            .map(([t, f, c], i) => (
              <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                {i > 0 && <span style={{ color: "#94a3b8" }}>→</span>}
                <span style={{ padding: "4px 10px", borderRadius: 8, fontWeight: 700, background: f, color: c }}>{t}</span>
              </span>
            ))}
        </div>
        <div className="mt-sub" style={{ marginTop: 8 }}>
          Las cifras de la API nunca se editan: los ajustes viven en las líneas internas y en las columnas Ajuste AI y Entr. pago.
        </div>
      </div>
    </div>
  );
}

// ── Líderes y supervisores ─────────────────────────────────────────────────
// Qué supervisores administra cada líder (jefe de zona). El líder da el ok al
// monto de las ambulancias internas de sus supervisores. Para vacaciones del
// líder, se registra quién lo cubre y entre qué fechas.
function Lideres({ quien }) {
  const hoy = hoyCL();
  const [filas, setFilas] = useState(null);
  const [rem, setRem] = useState([]);
  const [supBit, setSupBit] = useState([]);
  const [nuevo, setNuevo] = useState({ supervisor_nombre: "", lider_nombre: "", zona: "" });
  const [r, setR] = useState({ lider_nombre: "", reemplazante_nombre: "", desde: hoy, hasta: sumar(hoy, 6), nota: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [x, y, sb] = await Promise.all([
      apiSuave("lideres_supervisores_cl?select=*&order=zona,lider_nombre,supervisor_nombre", null),
      apiSuave("lideres_reemplazos_cl?select=*&activo=eq.true&order=desde.desc&limit=100", []),
      rpc("fn_supervisores_lista_cl", {}).then((l) => (l || []).filter((x) => x.activo && !x.es_prueba)).catch(() => []),
    ]);
    setFilas(x); setRem(y || []); setSupBit(sb || []);
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (f) => {
    setMsg("");
    try { await rpc("fn_lider_supervisor_guardar", { p_supervisor: f.supervisor_nombre, p_supervisor_email: f.supervisor_email || null,
            p_lider: f.lider_nombre, p_lider_email: f.lider_email || null, p_zona: f.zona || null, p_activo: f.activo !== false, p_por: quien });
          setMsg(`✓ ${f.supervisor_nombre}: guardado`); setNuevo({ supervisor_nombre: "", lider_nombre: "", zona: "" }); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const guardarRem = async (accion, x) => {
    setMsg("");
    try { await rpc("fn_lider_reemplazo", { p_id: x?.id || null, p_lider: r.lider_nombre, p_reemplazante: r.reemplazante_nombre,
            p_desde: r.desde, p_hasta: r.hasta, p_nota: r.nota || null, p_accion: accion, p_por: quien });
          setMsg(accion === "anular" ? "✓ Reemplazo anulado" : `✓ ${r.reemplazante_nombre} cubre a ${r.lider_nombre} del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}`);
          await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (filas === null) return <div className="mt-card"><div className="mt-tit">Líderes y supervisores</div>
    <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (lideres_supervisores_cl).</div></div>;
  const lideres = [...new Set(filas.map(x => x.lider_nombre))].sort();
  const porLider = lideres.map(l => [l, filas.filter(x => x.lider_nombre === l)]);
  return (
    <div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div className="mt-card">
        <div className="mt-tit">Supervisores que administra cada líder</div>
        <div className="mt-sub">El líder da el ok al monto de las ambulancias internas de sus supervisores. Cambia el líder de un supervisor con la lista; la cuenta de la bitácora se enlaza por correo.</div>
        {porLider.map(([l, xs]) => (
          <div key={l} style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 800, color: NAVY, fontSize: 13 }}>{l} <span style={{ color: "#94a3b8", fontWeight: 600 }}>· {xs[0]?.zona || ""} · {xs.length} supervisores</span></div>
            <table className="mt-tabla" style={{ marginTop: 6, maxWidth: 980 }}>
              <thead><tr><th>Supervisor</th><th>Cuenta en la bitácora</th><th>Líder</th><th>Zona</th><th>Activo</th></tr></thead>
              <tbody>
                {xs.map(x => (
                  <tr key={x.supervisor_nombre} style={!x.activo ? { opacity: 0.5 } : undefined}>
                    <td style={{ fontWeight: 600 }}>{x.supervisor_nombre}</td>
                    <td><select className="mt-in" value={x.supervisor_email || ""} onChange={e => guardar({ ...x, supervisor_email: e.target.value })}
                                style={{ color: x.supervisor_email ? undefined : ROJO }}>
                      <option value="">Sin enlazar</option>{supBit.map(b => <option key={b.email} value={b.email}>{b.nombre} · {b.email}</option>)}</select></td>
                    <td><select className="mt-in" value={x.lider_nombre} onChange={e => guardar({ ...x, lider_nombre: e.target.value, lider_email: filas.find(y => y.lider_nombre === e.target.value)?.lider_email })}>
                      {lideres.map(y => <option key={y}>{y}</option>)}</select></td>
                    <td><input className="mt-in" defaultValue={x.zona || ""} style={{ width: 90 }} onBlur={e => e.target.value !== (x.zona || "") && guardar({ ...x, zona: e.target.value })} /></td>
                    <td><input type="checkbox" checked={!!x.activo} onChange={e => guardar({ ...x, activo: e.target.checked })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: 6, fontSize: 12, color: "#64748b", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              Correo del líder (para que apruebe en la bitácora):
              <select className="mt-in" value={xs[0]?.lider_email || ""} onChange={e => xs.forEach(x => guardar({ ...x, lider_email: e.target.value }))}>
                <option value="">Sin cuenta</option>{supBit.map(b => <option key={b.email} value={b.email}>{b.nombre} · {b.email}</option>)}</select>
            </div>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginTop: 14 }}>
          <label className="mt-lbl">Supervisor nuevo<input className="mt-in" value={nuevo.supervisor_nombre} onChange={e => setNuevo({ ...nuevo, supervisor_nombre: e.target.value.toUpperCase() })} placeholder="NOMBRE APELLIDO" /></label>
          <label className="mt-lbl">Líder<input className="mt-in" list="lideres-lista" value={nuevo.lider_nombre} onChange={e => setNuevo({ ...nuevo, lider_nombre: e.target.value.toUpperCase() })} />
            <datalist id="lideres-lista">{lideres.map(l => <option key={l} value={l} />)}</datalist></label>
          <label className="mt-lbl">Zona<input className="mt-in" value={nuevo.zona} onChange={e => setNuevo({ ...nuevo, zona: e.target.value.toUpperCase() })} style={{ width: 90 }} /></label>
          <button className="mt-btn pri" disabled={!nuevo.supervisor_nombre || !nuevo.lider_nombre} onClick={() => guardar(nuevo)}>Agregar</button>
        </div>
      </div>
      <div className="mt-card">
        <div className="mt-tit">Reemplazos de líder (vacaciones, licencia…)</div>
        <div className="mt-sub">En esas fechas, el reemplazante da el ok a las ambulancias de los supervisores del líder ausente.</div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label className="mt-lbl">Líder ausente<select className="mt-in" value={r.lider_nombre} onChange={e => setR({ ...r, lider_nombre: e.target.value })}>
            <option value="">Elige</option>{lideres.map(l => <option key={l}>{l}</option>)}</select></label>
          <label className="mt-lbl">Lo reemplaza<input className="mt-in" list="lideres-lista" value={r.reemplazante_nombre} onChange={e => setR({ ...r, reemplazante_nombre: e.target.value.toUpperCase() })} placeholder="NOMBRE" /></label>
          <label className="mt-lbl">Desde<input className="mt-in" type="date" value={r.desde} onChange={e => setR({ ...r, desde: e.target.value })} /></label>
          <label className="mt-lbl">Hasta<input className="mt-in" type="date" value={r.hasta} onChange={e => setR({ ...r, hasta: e.target.value })} /></label>
          <label className="mt-lbl">Nota<input className="mt-in" value={r.nota} onChange={e => setR({ ...r, nota: e.target.value })} placeholder="Vacaciones" /></label>
          <button className="mt-btn pri" disabled={!r.lider_nombre || !r.reemplazante_nombre || !r.desde || !r.hasta} onClick={() => guardarRem("guardar")}>Guardar</button>
        </div>
        {rem.length > 0 && (
          <table className="mt-tabla" style={{ marginTop: 10, maxWidth: 820 }}>
            <thead><tr><th>Líder</th><th>Lo reemplaza</th><th>Fechas</th><th>Nota</th><th></th></tr></thead>
            <tbody>{rem.map(x => (
              <tr key={x.id} style={x.hasta < hoy ? { opacity: 0.5 } : undefined}>
                <td style={{ fontWeight: 700 }}>{x.lider_nombre}</td><td>{x.reemplazante_nombre}</td>
                <td>{fechaCorta(x.desde)} → {fechaCorta(x.hasta)}</td><td>{x.nota || "—"}</td>
                <td><button className="mt-btn rojo" onClick={() => guardarRem("anular", x)}>Anular</button></td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Categorías de observación (Hitos Maestro) ──────────────────────────────
// Qué categorías puede usar el supervisor al dejar una observación, qué efecto
// tiene su monto en el pago, con qué rango de monto y en qué fechas rige.
const EFECTOS = { informativo: "Solo informativo (no cambia el pago)", suma: "Se suma al pago de la ruta",
                  descuenta: "Se descuenta del pago de la ruta", cobro: "Se cobra a la empresa (prefactura)",
                  reemplaza: "Reemplaza el pago de la ruta (tarificación manual)" };
function CategoriasObs({ quien }) {
  const [filas, setFilas] = useState(null);
  const [f, setF] = useState({ categoria: "", efecto: "informativo", monto_min: "", monto_max: "", vigente_desde: "", vigente_hasta: "", descripcion: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => setFilas(await apiSuave("hitos_categorias_cl?select=*&order=orden,categoria", null));
  useEffect(() => { cargar(); }, []);
  const n = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
  const guardar = async (x) => {
    setMsg("");
    if (n(x.monto_min) != null && n(x.monto_max) != null && n(x.monto_min) > n(x.monto_max)) { setMsg("El mínimo no puede ser mayor que el máximo."); return; }
    try { await rpc("fn_hito_categoria_guardar", { p_categoria: x.categoria, p_efecto: x.efecto, p_min: n(x.monto_min), p_max: n(x.monto_max),
            p_desde: x.vigente_desde || null, p_hasta: x.vigente_hasta || null, p_activa: x.activa !== false, p_descripcion: x.descripcion || null, p_por: quien });
          setMsg(`✓ ${x.categoria}: guardada`); setF({ categoria: "", efecto: "informativo", monto_min: "", monto_max: "", vigente_desde: "", vigente_hasta: "", descripcion: "" }); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (filas === null) return <div className="mt-card"><div className="mt-tit">Categorías de observación</div>
    <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (hitos_categorias_cl).</div></div>;
  return (
    <div className="mt-card">
      <div className="mt-tit">Categorías de observación</div>
      <div className="mt-sub">
        Son las que ve el supervisor en Hitos Maestro → Observación. El monto es obligatorio y la bitácora no deja registrar
        uno fuera del rango. Una categoría fuera de su vigencia o inactiva no aparece en la bitácora.
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div style={{ overflowX: "auto" }}>
        <table className="mt-tabla" style={{ marginBottom: 12 }}>
          <thead><tr><th>Categoría</th><th>Efecto en el pago</th><th>Monto mínimo</th><th>Monto máximo</th><th>Vigente desde</th><th>Vigente hasta</th><th>Descripción para el supervisor</th><th>Activa</th></tr></thead>
          <tbody>
            {filas.map(x => (
              <tr key={x.categoria} style={!x.activa ? { opacity: 0.55 } : undefined}>
                <td style={{ fontWeight: 700, color: NAVY }}>{x.categoria}</td>
                <td><select className="mt-in" value={x.efecto} onChange={e => guardar({ ...x, efecto: e.target.value })}>
                  {Object.entries(EFECTOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
                <td><input className="mt-in" type="number" min="0" defaultValue={x.monto_min ?? ""} style={{ width: 110 }} placeholder="sin mínimo"
                           onBlur={e => n(e.target.value) !== n(x.monto_min) && guardar({ ...x, monto_min: e.target.value })} /></td>
                <td><input className="mt-in" type="number" min="0" defaultValue={x.monto_max ?? ""} style={{ width: 110 }} placeholder="sin tope"
                           onBlur={e => n(e.target.value) !== n(x.monto_max) && guardar({ ...x, monto_max: e.target.value })} /></td>
                <td><input className="mt-in" type="date" defaultValue={x.vigente_desde || ""} onBlur={e => e.target.value !== (x.vigente_desde || "") && guardar({ ...x, vigente_desde: e.target.value })} /></td>
                <td><input className="mt-in" type="date" defaultValue={x.vigente_hasta || ""} onBlur={e => e.target.value !== (x.vigente_hasta || "") && guardar({ ...x, vigente_hasta: e.target.value })} /></td>
                <td><input className="mt-in" defaultValue={x.descripcion || ""} style={{ minWidth: 220 }} onBlur={e => e.target.value !== (x.descripcion || "") && guardar({ ...x, descripcion: e.target.value })} /></td>
                <td><input type="checkbox" checked={!!x.activa} onChange={e => guardar({ ...x, activa: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label className="mt-lbl">Categoría nueva<input className="mt-in" value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })} placeholder="Ej.: Peaje" /></label>
        <label className="mt-lbl">Efecto<select className="mt-in" value={f.efecto} onChange={e => setF({ ...f, efecto: e.target.value })}>
          {Object.entries(EFECTOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="mt-lbl">Mínimo<input className="mt-in" type="number" value={f.monto_min} onChange={e => setF({ ...f, monto_min: e.target.value })} style={{ width: 100 }} /></label>
        <label className="mt-lbl">Máximo<input className="mt-in" type="number" value={f.monto_max} onChange={e => setF({ ...f, monto_max: e.target.value })} style={{ width: 100 }} /></label>
        <label className="mt-lbl">Desde<input className="mt-in" type="date" value={f.vigente_desde} onChange={e => setF({ ...f, vigente_desde: e.target.value })} /></label>
        <label className="mt-lbl">Hasta<input className="mt-in" type="date" value={f.vigente_hasta} onChange={e => setF({ ...f, vigente_hasta: e.target.value })} /></label>
        <button className="mt-btn pri" disabled={!f.categoria.trim()} onClick={() => guardar({ ...f, categoria: f.categoria.trim(), activa: true })}>Agregar</button>
      </div>
    </div>
  );
}

// ── CECO y centros MELI ────────────────────────────────────────────────────
// Los centros de MELI (SRM1, SIL1, SLT1…) de los que el VPS captura rutas salen
// de la tabla cecos (capturar = sí): el scraper la lee en cada vuelta, así que
// un CECO nuevo se agrega aquí sin tocar el servidor. Debajo, lo que le falta a
// cada CECO para que su operación se pague bien, y la regla de Same Day.
function CecosCentros({ quien }) {
  const [centros, setCentros] = useState(null);
  const [admin, setAdmin] = useState([]);
  const [chk, setChk] = useState({});
  const [f, setF] = useState({ nombre: "ML_", codigo: "" });
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [c, a, sbt, tar, bono, seg] = await Promise.all([
      apiSuave("cecos?select=codigo,capturar,fuente&order=codigo", null),
      apiSuave("cecos_admin?select=nombre,codigo_meli,activo&order=nombre", []),
      rpc("fn_supervisores_lista_cl", {}).then((l) => (l || []).filter((x) => x.activo)).catch(() => []),
      apiSuave("tarifas?select=cecos_admin,servicio&activa=eq.true&limit=2000", []),
      apiSuave("bono_ns_tramos?select=cecos_admin&activo=eq.true&limit=2000", []),
      apiSuave("segmentaciones?select=nombre,cecos_admin&limit=2000", []),
    ]);
    setCentros(c); setAdmin(a || []);
    const m = {};
    (a || []).filter(x => /^ML_/.test(x.nombre)).forEach(x => {
      const n = x.nombre;
      m[n] = m[n] || { centros: new Set(), sup: [], tarifas: new Set(), bono: 0, seg: 0 };
      if (x.codigo_meli) m[n].centros.add(x.codigo_meli);
    });
    Object.keys(m).forEach(n => {
      m[n].sup = (sbt || []).filter(b => !b.es_prueba && arr(b.scs_asignados).includes(n)).map(b => b.nombre);
      (tar || []).filter(t => t.cecos_admin === n).forEach(t => m[n].tarifas.add(t.servicio));
      m[n].bono = (bono || []).filter(b => b.cecos_admin === n).length;
      m[n].seg = (seg || []).filter(x => x.cecos_admin === n).length;
    });
    setChk(m);
  };
  useEffect(() => { cargar(); }, []);
  const capt = new Set((centros || []).filter(c => c.capturar).map(c => c.codigo));
  const toggle = async (codigo, v) => {
    setMsg("");
    try { await api(`cecos?codigo=eq.${encodeURIComponent(codigo)}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ capturar: v, actualizado_por: quien }) });
          setMsg(`✓ ${codigo}: ${v ? "el VPS capturará sus rutas desde la próxima vuelta" : "el VPS deja de capturar sus rutas"}`); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const agregar = async () => {
    const nombre = f.nombre.trim().toUpperCase().replace(/\s+/g, " "), codigo = f.codigo.trim().toUpperCase();
    if (!/^ML_.+/.test(nombre) || codigo.length < 3) { setMsg("Escribe el CECO (ML_…) y el código del centro MELI (ej. SIL1)."); return; }
    setMsg("");
    try {
      await api("cecos?on_conflict=codigo", { method: "POST", headers: { Prefer: "return=minimal,resolution=merge-duplicates" },
        body: JSON.stringify([{ codigo, fuente: "manual", capturar: true, actualizado_por: quien }]) });
      await api("cecos_admin?on_conflict=nombre,codigo_meli", { method: "POST", headers: { Prefer: "return=minimal,resolution=merge-duplicates" },
        body: JSON.stringify([{ nombre, codigo_meli: codigo, actualizado_por: quien }]) });
      setMsg(`✓ ${nombre} (${codigo}) agregado: el VPS captura sus rutas desde la próxima vuelta. Completa lo que le falta en la tabla de abajo.`);
      setF({ nombre: "ML_", codigo: "" }); await cargar();
    } catch (e) { setMsg("No se pudo agregar: " + e.message); }
  };
  if (centros === null) return <div className="mt-card"><div className="mt-tit">CECO y centros MELI</div>
    <div className="mt-sub" style={{ color: AMBAR }}>No se pudo leer la tabla cecos: faltan los SQL de esta pasada.</div></div>;
  const ok = (b) => <span style={{ color: b ? VERDE : ROJO, fontWeight: 700 }}>{b ? "✓" : "✕"}</span>;
  const cecosML = Object.keys(chk).sort();
  return (
    <div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div className="mt-card">
        <div className="mt-tit">Agregar un CECO nuevo</div>
        <div className="mt-sub">El CECO del Brain (ML_…) y el código del centro de MELI de donde salen sus rutas. Al guardarlo, el VPS empieza a capturar ese centro en su próxima vuelta (cada pocos minutos), sin tocar el servidor.</div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label className="mt-lbl">CECO<input className="mt-in" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value.toUpperCase() })} placeholder="ML_TALCA" /></label>
          <label className="mt-lbl">Centro MELI<input className="mt-in" value={f.codigo} onChange={e => setF({ ...f, codigo: e.target.value.toUpperCase() })} placeholder="STL1" style={{ width: 100 }} /></label>
          <button className="mt-btn pri" onClick={agregar}>Agregar y capturar</button>
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">Qué le falta a cada CECO</div>
        <div className="mt-sub">Para que un CECO se pague bien necesita: centro MELI capturado, supervisor titular, tarifas, tramos de bono por NS y zonas o segmentación. Lo que tenga ✕ se completa en su mantenedor (Supervisores y CECO, Tarifario, Factores NS, Zonas de pago).</div>
        <div style={{ overflowX: "auto" }}>
          <table className="mt-tabla">
            <thead><tr><th>CECO</th><th>Centros MELI</th><th>Captura rutas</th><th>Supervisor</th><th>Tarifas (servicios)</th><th>Bono NS</th><th>Segmentación</th></tr></thead>
            <tbody>
              {cecosML.map(n => {
                const x = chk[n]; const cs = [...x.centros];
                return (
                  <tr key={n}>
                    <td style={{ fontWeight: 700, color: NAVY }}>{n}</td>
                    <td style={{ fontFamily: "monospace", fontSize: 11.5 }}>{cs.join(", ") || "—"}</td>
                    <td>{ok(cs.some(c => capt.has(c)))} <span style={{ fontSize: 11, color: "#64748b" }}>{cs.filter(c => capt.has(c)).join(", ")}</span></td>
                    <td>{ok(x.sup.length > 0)} <span style={{ fontSize: 11, color: "#64748b" }}>{x.sup.join(", ")}</span></td>
                    <td>{ok(x.tarifas.size > 0)} <span style={{ fontSize: 11, color: "#64748b" }}>{[...x.tarifas].sort().join(", ")}</span></td>
                    <td>{ok(x.bono > 0)} <span style={{ fontSize: 11, color: "#64748b" }}>{x.bono ? `${x.bono} tramos` : "factor 1,00"}</span></td>
                    <td>{ok(x.seg > 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-card">
        <div className="mt-tit">Centros MELI que captura el VPS</div>
        <div className="mt-sub">Encender o apagar un centro rige desde la próxima vuelta del scraper. Si un centro se apaga, sus rutas dejan de llegar al Maestro.</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {centros.map(c => (
            <label key={c.codigo} className="mt-chip" style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer",
                                                         borderColor: c.capturar ? VERDE : undefined }}>
              <input type="checkbox" checked={!!c.capturar} onChange={e => toggle(c.codigo, e.target.checked)} />
              <span style={{ fontFamily: "monospace" }}>{c.codigo}</span>
            </label>
          ))}
        </div>
      </div>

      <SameDayXpt quien={quien} />
    </div>
  );
}

// ── Same Day por XPT ───────────────────────────────────────────────────────
// Administración decide qué rutas son Same Day. Cada XPT (punto de MELI desde
// donde salen las rutas de un CECO) muestra sus ciclos con cuántas rutas tuvo en
// los últimos 30 días; se toca un ciclo para pasarlo de UM a Same Day.
function SameDayXpt({ quien }) {
  const [datos, setDatos] = useState(null);
  const [reglas, setReglas] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(null);
  const cargar = async () => {
    const [d, r] = await Promise.all([
      apiSuave("vw_xpt_ciclos_cl?select=*&order=facility_id,ciclo", null),
      apiSuave("reglas_same_day_xpt_cl?select=*&activo=eq.true", []),
    ]);
    setDatos(d); setReglas(r || []);
  };
  useEffect(() => { cargar(); }, []);
  const esSD = (f, c) => reglas.some(x => x.facility_id === f && (x.ciclo === "*" || x.ciclo === c));
  const alternar = async (f, c) => {
    const act = !esSD(f, c);
    setBusy(f + c); setMsg("");
    try { await rpc("fn_regla_same_day_xpt", { p_facility: f, p_ciclo: c, p_activo: act, p_por: quien });
          setMsg(`✓ ${f} ${c}: ${act ? "se paga como Same Day" : "vuelve a pagarse como UM"}`); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); } finally { setBusy(null); }
  };
  if (datos === null) return <div className="mt-card"><div className="mt-tit">Same Day</div>
    <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (vw_xpt_ciclos_cl).</div></div>;

  const xpts = [...new Set(datos.map(d => d.facility_id))].map(f => {
    const filas = datos.filter(d => d.facility_id === f);
    return { f, ceco: filas[0]?.cecos_admin, ciclos: filas.filter(d => d.ciclo), sinCiclo: filas.filter(d => !d.ciclo).reduce((a, d) => a + Number(d.rutas || 0), 0) };
  });
  const marcados = xpts.flatMap(x => x.ciclos.filter(c => esSD(x.f, c.ciclo)).map(c => `${x.ceco || x.f} (${x.f} ${c.ciclo})`));

  return (
    <div className="mt-card">
      <div className="mt-tit">Same Day</div>
      <div className="mt-sub">
        Las rutas de MELI salen de un <b>XPT</b> (punto de salida de cada CECO) y en un <b>ciclo</b>: AM1 es la mañana,
        PM1 y PM2 la tarde. Toca un ciclo para decidir cómo se paga: <b>UM</b> (por entregado, lo normal) o <b>Same Day</b>
        (monto fijo por ruta, con la tarifa SAME DAY del Tarifario). El número es cuántas rutas tuvo ese ciclo en los últimos 30 días.
      </div>
      <div style={{ background: "#f6f8fb", borderRadius: 8, padding: "8px 12px", fontSize: 12.5, margin: "4px 0 12px" }}>
        <b style={{ color: NAVY }}>Hoy se pagan como Same Day:</b>{" "}
        {marcados.length ? marcados.join(" · ") : <span style={{ color: "#64748b" }}>ninguno (todas las rutas se pagan como UM)</span>}
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {xpts.map(x => (
          <div key={x.f} style={{ display: "grid", gridTemplateColumns: "190px 1fr", gap: 12, alignItems: "center",
                                  border: "1px solid #e6e9ef", borderRadius: 10, padding: "10px 12px" }}>
            <div>
              <div style={{ fontWeight: 800, color: NAVY, fontSize: 13 }}>{x.ceco || "Sin CECO"}</div>
              <div style={{ fontSize: 11, color: "#64748b" }}>XPT {x.f}</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {x.ciclos.map(c => {
                const sd = esSD(x.f, c.ciclo);
                return (
                  <button key={c.ciclo} disabled={busy === x.f + c.ciclo} onClick={() => alternar(x.f, c.ciclo)}
                          title={sd ? "Se paga como Same Day. Toca para volver a UM." : "Se paga como UM. Toca para pagarlo como Same Day."}
                          style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", minWidth: 120, cursor: "pointer",
                                   border: `1.5px solid ${sd ? "#7c3aed" : "#dfe4ec"}`, background: sd ? "#f3e8ff" : "#fff",
                                   borderRadius: 10, padding: "6px 10px", fontFamily: "inherit", textAlign: "left" }}>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: "#1f2937" }}>{c.ciclo}
                      <span style={{ fontWeight: 400, color: "#64748b" }}> · {Number(c.rutas).toLocaleString("es-CL")} rutas</span></span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: sd ? "#7c3aed" : "#64748b" }}>{sd ? "✓ Same Day" : "UM"}</span>
                  </button>
                );
              })}
              {x.sinCiclo > 0 && <span style={{ fontSize: 11, color: "#94a3b8" }}>+ {x.sinCiclo} rutas sin ciclo (se pagan como UM)</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Clientes DispatchTrack ──────────────────────────────────────────────────
// La cuenta de DispatchTrack de Bigticket es una sola; el cliente de cada guía
// (Canon, Hypnos…) viene en "Categorías y grupos → Cliente". El VPS lo lee guía
// por guía y lo guarda. Aquí aparecen solos los clientes que llegan, con cuántas
// guías tuvieron en los últimos 30 días; administración les asigna CECO y decide
// si se capturan.
function ClientesDT({ quien }) {
  const [vistos, setVistos] = useState(null);
  const [conf, setConf] = useState([]);
  const [cecos, setCecos] = useState([]);
  const [msg, setMsg] = useState("");
  const cargar = async () => {
    const [v, c, a] = await Promise.all([
      apiSuave("vw_clientes_dt_cl?select=*&order=guias_30d.desc", null),
      apiSuave("clientes_dt_cl?select=*&order=cliente", []),
      apiSuave("cecos_admin?select=nombre&activo=eq.true&order=nombre", []),
    ]);
    setVistos(v); setConf(c || []); setCecos([...new Set((a || []).map(x => x.nombre))]);
  };
  useEffect(() => { cargar(); }, []);
  const guardar = async (cliente, cambios) => {
    const actual = conf.find(x => x.cliente === cliente) || { capturar: true, cecos_admin: null };
    const n = { ...actual, ...cambios };
    setMsg("");
    try { await rpc("fn_cliente_dt_guardar", { p_cliente: cliente, p_cecos: n.cecos_admin || null, p_capturar: n.capturar !== false, p_por: quien });
          setMsg(`✓ ${cliente} guardado`); await cargar(); }
    catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  if (vistos === null) return <div className="mt-card"><div className="mt-tit">Clientes DispatchTrack</div>
    <div className="mt-sub" style={{ color: AMBAR }}>Faltan los SQL de esta pasada (vw_clientes_dt_cl).</div></div>;
  const nombres = [...new Set([...vistos.map(v => v.cliente), ...conf.map(c => c.cliente)])];
  return (
    <div className="mt-card">
      <div className="mt-tit">Clientes DispatchTrack</div>
      <div className="mt-sub">
        Todos los clientes llegan por la misma cuenta de DispatchTrack de Bigticket. El cliente de cada guía es el de
        "Categorías y grupos → Cliente" y el VPS lo lee solo. Un cliente nuevo aparece aquí en cuanto tiene guías:
        asígnale su CECO (si se deja "Por región", usa la regla de Canon: Metropolitana → C_RM, Valparaíso → C_VIÑA). Si se marca "no capturar", sus guías dejan de guardarse en el Maestro desde la próxima vuelta (cada 20 minutos).
      </div>
      {msg && <div className="mt-msg" style={{ color: msg.startsWith("✓") ? VERDE : ROJO }}>{msg}</div>}
      <table className="mt-tabla" style={{ maxWidth: 900 }}>
        <thead><tr><th>Cliente (en DispatchTrack)</th><th style={{ textAlign: "right" }}>Guías 30 días</th><th>Última guía</th><th>CECO</th><th>Capturar</th></tr></thead>
        <tbody>
          {nombres.map(n => {
            const v = vistos.find(x => x.cliente === n) || {};
            const c = conf.find(x => x.cliente === n) || {};
            const sinCliente = n === "(sin cliente aún)";
            return (
              <tr key={n} style={c.capturar === false ? { opacity: 0.55 } : undefined}>
                <td style={{ fontWeight: 700, color: sinCliente ? AMBAR : NAVY }}>{n}
                  {!c.cliente && !sinCliente && <span className="mt-chip" style={{ marginLeft: 6, color: AMBAR }}>nuevo</span>}</td>
                <td style={{ textAlign: "right" }}>{Number(v.guias_30d || 0).toLocaleString("es-CL")}</td>
                <td>{v.ultima_fecha ? v.ultima_fecha.split("-").reverse().join("-") : "—"}</td>
                <td>{sinCliente ? <span className="mt-sub">El VPS las completa en las próximas vueltas</span> : (
                  <select className="mt-in" value={c.cecos_admin || ""} onChange={e => guardar(n, { cecos_admin: e.target.value || null })}>
                    <option value="">Por región (C_RM / C_VIÑA)</option>{cecos.map(x => <option key={x}>{x}</option>)}
                  </select>)}</td>
                <td>{!sinCliente && <input type="checkbox" checked={c.capturar !== false} onChange={e => guardar(n, { capturar: e.target.checked })} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
