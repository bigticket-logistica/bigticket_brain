// ═══════════════════════════════════════════════════════════════════════════
// PADRÓN MELI · conductores y vehículos (altas, bajas y cambios diarios),
// cursos, rechazados, limpieza, salud de flujos y corridas del día.
// 7-dic-2026: se movió desde Pagos (Administración) a Certificaciones.
// Es el mismo código que tenía Pagos.jsx, sin cambios de lógica.
// ═══════════════════════════════════════════════════════════════════════════
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { descargarExcelMultihoja, sb } from "./shared";

function fmtFechaHoraMX(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/Mexico_City",
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(new Date(iso)) + " hrs";
  } catch { return iso; }
}

const PADRON_CFG = {
  drivers: {
    tabla: "meli_drivers_master",
    rpcDiff: "get_drivers_padron_diff",
    llave: "driver_id",
    label: "conductores",
    icono: "ti-user",
    selectData: "driver_id,nombre,first_name,last_name,document_type,document_value,status,disabled,is_only_helper,carrier_id,email,phone,fecha_snapshot,created_at",
    cols: ["driver_id", "nombre", "document_value", "status", "disabled", "is_only_helper", "carrier_id", "email", "phone", "first_name", "last_name", "created_at"],
    diffCols: [
      { k: "driver_id", l: "Driver ID", mono: true },
      { k: "nombre", l: "Nombre", bold: true },
      { k: "document_value", l: "CURP", mono: true, small: true },
      { k: "status", l: "Status", badge: true },
      { k: "carrier_id", l: "Carrier", mono: true, small: true },
      { k: "detalle", l: "Detalle", muted: true },
    ],
    cambioTipos: ["cambio_status", "cambio_disabled", "cambio_carrier"],
    tieneRepetidas: false,
  },
  vehiculos: {
    tabla: "meli_vehicles_master",
    rpcDiff: "get_vehiculos_padron_diff",
    llave: "vehicle_id",
    label: "vehículos",
    icono: "ti-truck",
    selectData: "vehicle_id,placa,tipo_nombre,tipo_id,capacidad,es_sdd,is_traction,status,carrier_id,amount_plate,fecha_snapshot,created_at",
    cols: ["vehicle_id", "placa", "tipo_nombre", "capacidad", "es_sdd", "is_traction", "status", "carrier_id", "amount_plate", "created_at"],
    diffCols: [
      { k: "vehicle_id", l: "Vehicle ID", mono: true },
      { k: "placa", l: "Placa", bold: true, mono: true },
      { k: "tipo_nombre", l: "Tipo", small: true },
      { k: "capacidad", l: "Cap.", mono: true, small: true },
      { k: "status", l: "Status", badge: true },
      { k: "detalle", l: "Detalle", muted: true },
    ],
    cambioTipos: ["cambio_tipo", "cambio_status"],
    tieneRepetidas: true,
  },
};

function padronCsv(headers, rows, filename) {
  const csv = [headers.join(",")].concat(
    rows.map(r => r.map(v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`).join(","))
  ).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${filename}_${new Date().toISOString().split("T")[0]}.csv`;
  a.click();
}

function padronFmt(v) {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v);
}

// Trae TODAS las filas de una consulta paginando con range().
// Necesario porque la API de Supabase corta en 1000 filas por request,
// aunque se pida un limit mayor. Sin esto, las tablas que superan ese
// tamaño devuelven datos incompletos SIN error (bug silencioso).
async function padronTraerTodo(construir) {
  const PASO = 1000;
  let desde = 0; const acumulado = [];
  for (;;) {
    const { data, error } = await construir().range(desde, desde + PASO - 1);
    if (error) throw error;
    const lote = data || [];
    acumulado.push(...lote);
    if (lote.length < PASO) break;
    desde += PASO;
    if (desde > 100000) break; // corte de seguridad
  }
  return acumulado;
}
function padronRolMeta(isOnlyHelper) {
  if (isOnlyHelper === true)  return { label: "Helper", color: "#FF6600", bg: "#fff3e6" };
  if (isOnlyHelper === false) return { label: "Driver", color: "#002E5D", bg: "#e8edf5" };
  return { label: "Sin dato", color: "#94a3b8", bg: "#f1f5f9" };
}

function PadronRolBadge({ value }) {
  const m = padronRolMeta(value);
  return <span style={{ background: m.bg, color: m.color, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 4 }}>{m.label}</span>;
}

function padronInfraccionLabel(key) {
  if (!key) return "Infracción";
  const map = {
    driver_advertencia: "Advertencia",
    driver_suspension: "Suspensión",
    driver_bloqueo: "Bloqueo",
  };
  return map[key] || String(key).replace(/^driver_/, "").replace(/_/g, " ");
}

function PadronDriversData({ fecha }) {
  const [masterRows, setMasterRows] = useState([]);
  const [detalleMap, setDetalleMap] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [soloInfractores, setSoloInfractores] = useState(false);
  const [expandidos, setExpandidos] = useState(new Set());

  const PNAVY = "#002E5D", PMUTED = "#64748b", PLIGHT = "#94a3b8", PBORDER = "#e4e7ec";

  useEffect(() => {
    if (!fecha) return;
    let alive = true;
    (async () => {
      setLoading(true); setError(null); setExpandidos(new Set());
      try {
        // Snapshot del día (universo operativo) + detalle enriquecido (1 fila por driver)
        // OJO: Supabase corta en 1000 filas por request aunque se pida limit mayor,
        // así que se pagina con range() hasta agotar. Sin esto, los conductores
        // nuevos (insertados último) quedaban fuera del cruce y salían sin
        // correo / teléfono / fecha de creación / rol.
        const [masterData, detalleData] = await Promise.all([
          padronTraerTodo(() => sb.from("meli_drivers_master")
            .select("driver_id,nombre,first_name,last_name,document_value,status")
            .eq("fecha_snapshot", fecha)
            .order("driver_id", { ascending: true })),
          padronTraerTodo(() => sb.from("meli_drivers_detalle")
            .select("driver_id,first_name,last_name,document_value,email,phone,creation_date,status,tiene_infraccion,infraction_status,esta_bloqueado,blocking_reason,is_only_helper")
            .order("driver_id", { ascending: true })),
        ]);
        const map = new Map(detalleData.map(d => [Number(d.driver_id), d]));
        if (alive) { setMasterRows(masterData); setDetalleMap(map); }
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [fecha]);

  // Merge master + detalle por driver_id
  const rows = useMemo(() => {
    return masterRows.map(m => {
      const d = detalleMap.get(Number(m.driver_id)) || null;
      const nombre = (d && (d.first_name || d.last_name))
        ? `${d.first_name || ""} ${d.last_name || ""}`.trim()
        : (m.first_name || m.last_name) ? `${m.first_name || ""} ${m.last_name || ""}`.trim()
        : (m.nombre || "—");
      return {
        driver_id: m.driver_id,
        nombre_completo: nombre || "—",
        curp: m.document_value || (d && d.document_value) || "—",
        creation_date: d ? d.creation_date : null,
        email: d ? d.email : null,
        phone: d ? d.phone : null,
        status: m.status || (d && d.status) || "—",
        is_only_helper: d ? d.is_only_helper : null,
        tiene_infraccion: !!(d && d.tiene_infraccion),
        infraction_status: d ? d.infraction_status : null,
        esta_bloqueado: !!(d && d.esta_bloqueado),
        blocking_reason: d ? d.blocking_reason : null,
        enriquecido: !!d,
      };
    });
  }, [masterRows, detalleMap]);

  const kpis = useMemo(() => ({
    total: rows.length,
    infractores: rows.filter(r => r.tiene_infraccion).length,
    conEmail: rows.filter(r => r.email).length,
    conTel: rows.filter(r => r.phone).length,
    sinDetalle: rows.filter(r => !r.enriquecido).length,
  }), [rows]);

  const filtradas = useMemo(() => {
    let res = rows;
    if (soloInfractores) res = res.filter(r => r.tiene_infraccion);
    const q = busqueda.toLowerCase().trim();
    if (q) {
      res = res.filter(r =>
        [r.driver_id, r.nombre_completo, r.curp, r.email, r.phone]
          .some(v => String(v ?? "").toLowerCase().includes(q))
      );
    }
    // Más recientes primero por driver_id: los IDs de MELI son secuenciales,
    // así que un conductor recién dado de alta queda arriba aunque todavía no
    // tenga detalle. Antes se ordenaba por creation_date y los sin enriquecer
    // se iban al fondo de la tabla, justo los que el analista viene a buscar.
    return [...res].sort((a, b) => Number(b.driver_id) - Number(a.driver_id));
  }, [rows, busqueda, soloInfractores]);

  const toggleExpand = (id) => {
    setExpandidos(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const exportar = () => {
    const headers = ["ID conductor", "Nombre completo", "CURP", "Fecha de creación (MX)", "Correo", "Teléfono", "Estado", "Infracción"];
    const filas = filtradas.map(r => {
      const inf = r.tiene_infraccion && r.infraction_status
        ? `${padronInfraccionLabel(r.infraction_status.key)} ${r.infraction_status.date || ""}`.trim()
        : "";
      return [r.driver_id, r.nombre_completo, r.curp, fmtFechaHoraMX(r.creation_date), r.email || "", r.phone || "", r.status, inf];
    });
    padronCsv(headers, filas, "padron_conductores");
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: PMUTED, fontSize: 13 }}>Cargando conductores…</div>;
  if (error) return <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 14, fontSize: 12, color: "#991b1b" }}>{error}</div>;

  const COLS = 9;

  return (
    <div>
      {/* KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 12 }}>
        <PKpi l="Total conductores" v={kpis.total} s={`snapshot ${fecha || "—"}`} accent={PNAVY} />
        <PKpi l="⚠️ Con infracción" v={kpis.infractores} s="advertencias / sanciones" accent="#d97706" />
        <PKpi l="Con correo" v={kpis.conEmail} s={`${kpis.total ? Math.round(100 * kpis.conEmail / kpis.total) : 0}% del padrón`} accent="#10b981" />
        <PKpi l="Con teléfono" v={kpis.conTel} s={`${kpis.total ? Math.round(100 * kpis.conTel / kpis.total) : 0}% del padrón`} accent="#10b981" />
      </div>

      {/* Toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder={`Buscar por nombre, CURP, correo, teléfono o ID…`}
          style={{ flex: 1, minWidth: 240, maxWidth: 400, padding: "7px 10px", border: `1px solid #d0d5dd`, borderRadius: 6, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }} />
        <button onClick={() => setSoloInfractores(v => !v)} style={{
          fontSize: 12, fontWeight: 700, padding: "7px 12px", borderRadius: 8, cursor: "pointer",
          border: soloInfractores ? "none" : `1px solid ${PBORDER}`,
          background: soloInfractores ? "#d97706" : "#fff",
          color: soloInfractores ? "#fff" : PMUTED,
          fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 6,
        }}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 14 }} />
          {soloInfractores ? `Mostrando infractores (${kpis.infractores})` : "Solo infractores"}
        </button>
        <span style={{ fontSize: 12, color: PMUTED }}>{filtradas.length} de {rows.length}</span>
        <button onClick={exportar} style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, padding: "6px 11px", borderRadius: 6, border: "none", background: PNAVY, color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-download" style={{ fontSize: 12 }} />Exportar CSV
        </button>
      </div>

      {/* Tabla */}
      <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
        <div style={{ maxHeight: "60vh", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
              <tr>
                <ApTh>ID conductor</ApTh>
                <ApTh>Nombre completo</ApTh>
                <ApTh>CURP</ApTh>
                <ApTh>Fecha de creación (MX)</ApTh>
                <ApTh>Correo</ApTh>
                <ApTh>Teléfono</ApTh>
                <ApTh>Estado</ApTh>
                <ApTh>Rol</ApTh>
                <ApTh>Infracción</ApTh>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && (
                <tr><td colSpan={COLS} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin resultados</td></tr>
              )}
              {filtradas.map((r, i) => {
                const abierto = expandidos.has(r.driver_id);
                const inf = r.infraction_status || {};
                return (
                  <Fragment key={r.driver_id ?? i}>
                    <tr
                      onClick={() => r.tiene_infraccion && toggleExpand(r.driver_id)}
                      style={{ borderBottom: abierto ? "none" : "0.5px solid #f4f5f7", cursor: r.tiene_infraccion ? "pointer" : "default", background: abierto ? "#fffbeb" : "transparent" }}>
                      <ApTd mono>{r.driver_id}</ApTd>
                      <ApTd bold>{r.nombre_completo}</ApTd>
                      <ApTd mono small>{r.curp}</ApTd>
                      <ApTd small>{fmtFechaHoraMX(r.creation_date)}</ApTd>
                      <ApTd small>{r.email || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd mono small>{r.phone || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd>
                        <span style={{ background: r.status === "active" ? "#d1fae5" : "#fef3c7", color: r.status === "active" ? "#065f46" : "#92400e", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>{r.status}</span>
                      </ApTd>
                      <ApTd><PadronRolBadge value={r.is_only_helper} /></ApTd>
                      <ApTd>
                        {r.tiene_infraccion ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#fef3c7", color: "#92400e", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 4 }}>
                            <i className="ti ti-alert-triangle" style={{ fontSize: 12 }} />
                            {padronInfraccionLabel(inf.key)}
                            <i className={`ti ${abierto ? "ti-chevron-up" : "ti-chevron-down"}`} style={{ fontSize: 12 }} />
                          </span>
                        ) : (
                          <span style={{ color: PLIGHT }}>—</span>
                        )}
                      </ApTd>
                    </tr>
                    {abierto && r.tiene_infraccion && (
                      <tr style={{ borderBottom: "0.5px solid #f4f5f7", background: "#fffbeb" }}>
                        <td colSpan={COLS} style={{ padding: "10px 16px 14px 16px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 24, fontSize: 12, color: "#1a1a1a" }}>
                            <div><span style={{ color: PMUTED, fontWeight: 700, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 2 }}>Tipo</span>{padronInfraccionLabel(inf.key)}</div>
                            <div><span style={{ color: PMUTED, fontWeight: 700, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 2 }}>Fecha infracción</span>{inf.date || "—"}</div>
                            <div><span style={{ color: PMUTED, fontWeight: 700, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 2 }}>Clasificación</span>{inf.sentenceType || "—"}</div>
                            <div><span style={{ color: PMUTED, fontWeight: 700, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 2 }}>Clave MELI</span><code style={{ fontSize: 11 }}>{inf.key || "—"}</code></div>
                            {r.esta_bloqueado && (
                              <div><span style={{ color: "#991b1b", fontWeight: 700, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 2 }}>🔒 Bloqueado</span>{JSON.stringify(r.blocking_reason)}</div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 10, fontSize: 11, color: PLIGHT, fontStyle: "italic" }}>
        ℹ️ Contacto, fecha de creación e infracciones provienen del detalle de MELI (tabla de enriquecimiento){kpis.sinDetalle > 0 ? `; hoy hay ${kpis.sinDetalle} conductor${kpis.sinDetalle === 1 ? "" : "es"} del padrón sin detalle todavía, ordenados arriba por ID` : ""}. Conductores sin estos datos aún no fueron enriquecidos o MELI no los expone. Clic en una fila con <strong style={{ color: "#92400e" }}>infracción</strong> para ver el detalle.
      </div>
    </div>
  );
}

function PadronCursos() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [soloOperan, setSoloOperan] = useState(false);
  const PNAVY = "#002E5D", PMUTED = "#64748b", PLIGHT = "#94a3b8", PBORDER = "#e4e7ec";

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const data = await padronTraerTodo(() => sb.from("vw_cursos_actividad").select("*").order("driver_id", { ascending: true }));
        if (alive) setRows(data);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);

  const kpis = useMemo(() => ({
    total: rows.length,
    operan: rows.filter(r => r.opera_hoy).length,
    sin_op: rows.filter(r => !r.opera_hoy).length,
  }), [rows]);

  const filtradas = useMemo(() => {
    let res = rows;
    if (soloOperan) res = res.filter(r => r.opera_hoy);
    const q = busqueda.toLowerCase().trim();
    if (q) res = res.filter(r =>
      [r.driver_id, r.nombre, r.email, r.telefono, r.curp].some(v => String(v ?? "").toLowerCase().includes(q)));
    return res;
  }, [rows, busqueda, soloOperan]);

  const exportar = () => {
    const headers = ["ID conductor", "Nombre", "Curso", "Estado", "Correo", "Teléfono", "CURP", "Opera hoy"];
    const filas = filtradas.map(r => [r.driver_id, r.nombre, r.course_name, r.status,
      r.email || "", r.telefono || "", r.curp || "", r.opera_hoy ? "Sí" : "No"]);
    padronCsv(headers, filas, "cursos_pendientes");
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: PMUTED, fontSize: 13 }}>Cargando cursos…</div>;
  if (error) return <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 14, fontSize: 12, color: "#991b1b" }}>{error}</div>;

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 12 }}>
        <PKpi l="Cursos pendientes" v={kpis.total} s='"Cómo hacer entregas con la app"' accent={PNAVY} />
        <PKpi l="Operan hoy" v={kpis.operan} s="en el padrón operativo · accionables" accent="#d97706" />
        <PKpi l="No operan hoy" v={kpis.sin_op} s="pendientes fuera de operación" accent={PLIGHT} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre, ID, correo, teléfono…"
          style={{ flex: 1, minWidth: 240, maxWidth: 400, padding: "7px 10px", border: "1px solid #d0d5dd", borderRadius: 6, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }} />
        <button onClick={() => setSoloOperan(v => !v)} style={{
          fontSize: 12, fontWeight: 700, padding: "7px 12px", borderRadius: 8, cursor: "pointer",
          border: soloOperan ? "none" : `1px solid ${PBORDER}`,
          background: soloOperan ? "#d97706" : "#fff", color: soloOperan ? "#fff" : PMUTED,
          fontFamily: "'Open Sans', sans-serif",
        }}>{soloOperan ? `Mostrando operativos (${kpis.operan})` : "Solo los que operan hoy"}</button>
        <span style={{ fontSize: 12, color: PMUTED }}>{filtradas.length} de {rows.length}</span>
        <button onClick={exportar} style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, padding: "6px 11px", borderRadius: 6, border: "none", background: PNAVY, color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-download" style={{ fontSize: 12 }} />Exportar CSV
        </button>
      </div>

      <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
        <div style={{ maxHeight: "60vh", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
              <tr>
                <ApTh>ID conductor</ApTh><ApTh>Nombre</ApTh><ApTh>Curso</ApTh>
                <ApTh>Estado</ApTh><ApTh>Rol</ApTh><ApTh>Correo</ApTh><ApTh>Teléfono</ApTh><ApTh>Opera hoy</ApTh>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && (
                <tr><td colSpan={8} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin resultados</td></tr>
              )}
              {filtradas.map((r, i) => (
                <tr key={r.driver_id ?? i} style={{ borderBottom: "0.5px solid #f4f5f7" }}>
                  <ApTd mono>{r.driver_id}</ApTd>
                  <ApTd bold>{r.nombre || "—"}</ApTd>
                  <ApTd small>{r.course_name}</ApTd>
                  <ApTd>
                    <span style={{ background: "#fef3c7", color: "#92400e", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>
                      {r.status === "urgent" ? "Urgente" : r.status}
                    </span>
                  </ApTd>
                  <ApTd><PadronRolBadge value={r.is_only_helper} /></ApTd>
                  <ApTd small>{r.email || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                  <ApTd mono small>{r.telefono || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                  <ApTd center>
                    {r.opera_hoy
                      ? <span style={{ background: "#d1fae5", color: "#065f46", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>Opera</span>
                      : <span style={{ color: PLIGHT }}>—</span>}
                  </ApTd>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 10, fontSize: 11, color: PLIGHT, fontStyle: "italic" }}>
        ℹ️ Cursos pendientes capturados desde el hub de capacitación de MELI. "Opera hoy" = aparece en el último snapshot del padrón operativo.
      </div>
    </div>
  );
}

function PadronRechazados() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [soloActivos, setSoloActivos] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);
  const PNAVY = "#002E5D", PMUTED = "#64748b", PLIGHT = "#94a3b8", PBORDER = "#e4e7ec";

  async function cargar() {
    setLoading(true); setError(null);
    try {
      const data = await padronTraerTodo(() => sb.from("vw_rechazados_actividad").select("*").order("curp", { ascending: true }));
      setRows(data);
    } catch (e) { setError(e.message || "Error"); }
    finally { setLoading(false); }
  }
  useEffect(() => { cargar(); }, []);

  // Parsea fechas tipo Excel a ISO (o null)
  function aFecha(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return v.toISOString();
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  async function onArchivo(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setCargando(true); setMsg(null); setError(null);
    try {
      // Asegurar SheetJS
      if (!window.XLSX) {
        await new Promise((res, rej) => {
          const s = document.createElement("script");
          s.src = "https://cdn.sheetjs.com/xlsx-0.20.0/package/dist/xlsx.full.min.js";
          s.onload = res; s.onerror = rej; document.head.appendChild(s);
        });
      }
      const XLSX = window.XLSX;
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      const hoja = wb.Sheets["DATOS"] || wb.Sheets[wb.SheetNames[0]];
      const arr = XLSX.utils.sheet_to_json(hoja, { defval: null });

      // Mapeo por nombre de columna (formato estable del reporte)
      const norm = s => String(s ?? "").trim();
      const filas = arr.map(r => ({
        svc:            norm(r["SVC"]),
        nombre:         norm(r["Nombres"]),
        cargo:          norm(r["CARGO"]),
        empresa:        norm(r["EMPRESA"]),
        fecha_llegada:  aFecha(r["F. LLEGADA"]),
        enviado_meli:   aFecha(r["ENVIADO MELI"]),
        respuesta_meli: norm(r["RESPUESTA MELI"]).toUpperCase(),
        respuesta_at:   aFecha(r["H. RESPUESTA MELI"]),
        validacion_bt:  norm(r["VALIDACION BIGTICKET"]),
        rfc:            norm(r["RFC"]),
        curp:           norm(r["CURP"]).toUpperCase(),
        email:          norm(r["Email"]),
        telefono:       norm(r["Teléfono"]),
        lote:           new Date().toISOString().slice(0, 10),
      })).filter(f => f.curp || f.nombre);

      if (filas.length === 0) throw new Error("No se encontraron filas en la hoja DATOS. ¿El archivo tiene el formato esperado?");

      // REEMPLAZAR: borrar todo e insertar lo nuevo
      const { error: eDel } = await sb.from("meli_validacion_tripulaciones").delete().neq("id", -1);
      if (eDel) throw new Error("No pude limpiar la tabla: " + eDel.message);
      for (let i = 0; i < filas.length; i += 200) {
        const { error: eIns } = await sb.from("meli_validacion_tripulaciones").insert(filas.slice(i, i + 200));
        if (eIns) throw new Error("Error al insertar: " + eIns.message);
      }
      const rech = filas.filter(f => f.respuesta_meli === "RECHAZADO").length;
      setMsg(`✓ Cargadas ${filas.length} filas (${rech} rechazados). Cruzando con el padrón…`);
      await cargar();
      setMsg(`✓ Carga completa: ${filas.length} filas · ${rech} rechazados. Tabla actualizada.`);
    } catch (err) {
      setError(err.message || "Error al procesar el archivo");
    } finally {
      setCargando(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // Dedup por CURP: la vista trae filas repetidas cuando una persona tiene
  // más de un driver_id en el padrón (universos MELI rostering vs operación).
  // Colapsamos a una fila por persona tomando el máximo de actividad.
  const rowsUnicas = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const k = String(r.curp ?? "").toUpperCase().trim();
      const prev = m.get(k);
      if (!prev) { m.set(k, { ...r }); continue; }
      prev.viajes_ayer = Math.max(prev.viajes_ayer || 0, r.viajes_ayer || 0);
      prev.viajes_7d   = Math.max(prev.viajes_7d   || 0, r.viajes_7d   || 0);
      prev.viajes_15d  = Math.max(prev.viajes_15d  || 0, r.viajes_15d  || 0);
      prev.viajes_30d  = Math.max(prev.viajes_30d  || 0, r.viajes_30d  || 0);
      prev.esta_en_padron = prev.esta_en_padron || r.esta_en_padron;
      if (!prev.driver_id && r.driver_id) prev.driver_id = r.driver_id;
      if (r.ultimo_viaje && (!prev.ultimo_viaje || r.ultimo_viaje > prev.ultimo_viaje)) {
        prev.ultimo_viaje = r.ultimo_viaje;
        prev.sc_ultimo = r.sc_ultimo;
        prev.supervisor_ultimo = r.supervisor_ultimo;
      }
    }
    return [...m.values()];
  }, [rows]);

  const kpis = useMemo(() => ({
    total: rowsUnicas.length,
    en_padron: rowsUnicas.filter(r => r.esta_en_padron).length,
    con_act: rowsUnicas.filter(r => r.viajes_30d > 0).length,
    ayer: rowsUnicas.filter(r => r.viajes_ayer > 0).length,
    semana: rowsUnicas.filter(r => r.viajes_7d > 0).length,
  }), [rowsUnicas]);

  const filtradas = useMemo(() => {
    let res = rowsUnicas;
    if (soloActivos) res = res.filter(r => r.viajes_30d > 0);
    const q = busqueda.toLowerCase().trim();
    if (q) res = res.filter(r =>
      [r.curp, r.driver_id, r.nombre, r.empresa, r.sc_ultimo, r.supervisor_ultimo].some(v => String(v ?? "").toLowerCase().includes(q)));
    // orden: viajes_30d desc
    return [...res].sort((a, b) => (b.viajes_30d || 0) - (a.viajes_30d || 0));
  }, [rowsUnicas, busqueda, soloActivos]);

  const exportar = () => {
    const headers = ["CURP", "ID conductor", "Nombre", "Empresa", "SC último", "Supervisor último",
      "Último viaje", "Viajes ayer", "Viajes 7d", "Viajes 15d", "Viajes 30d"];
    const filas = filtradas.map(r => [r.curp, r.driver_id ?? "", r.nombre || "", r.empresa || "",
      r.sc_ultimo || "", r.supervisor_ultimo || "", r.ultimo_viaje || "",
      r.viajes_ayer, r.viajes_7d, r.viajes_15d, r.viajes_30d]);
    padronCsv(headers, filas, "rechazados_meli");
  };

  return (
    <div style={{ padding: 20 }}>
      {/* Barra de carga */}
      <div style={{ background: "#fff", border: `1px solid ${PBORDER}`, borderRadius: 10, padding: "12px 16px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: PNAVY }}>Validación de tripulaciones</div>
          <div style={{ fontSize: 11, color: PMUTED }}>Cargá el Excel de validación. Reemplaza la carga anterior y vuelve a cruzar con el padrón.</div>
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={onArchivo} style={{ display: "none" }} id="rech-file" />
        <button onClick={() => fileRef.current && fileRef.current.click()} disabled={cargando} style={{
          fontSize: 12, fontWeight: 700, padding: "9px 16px", borderRadius: 8, border: "none",
          background: cargando ? "#94a3b8" : "#FF6600", color: "#fff", cursor: cargando ? "default" : "pointer",
          fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 6,
        }}>
          <i className={`ti ${cargando ? "ti-loader-2" : "ti-upload"}`} style={{ fontSize: 15 }} />
          {cargando ? "Procesando…" : "Cargar Excel"}
        </button>
      </div>
      {msg && <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#065f46", marginBottom: 12 }}>{msg}</div>}
      {error && <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#991b1b", marginBottom: 12 }}>{error}</div>}

      {/* KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 12 }}>
        <PKpi l="Rechazados (total)" v={kpis.total} s={`únicos por CURP · ${kpis.en_padron} en el padrón`} accent={PNAVY} />
        <PKpi l="Con actividad 30d" v={kpis.con_act} s="rechazados que operaron" accent="#d97706" />
        <PKpi l="⚠️ Operaron ayer" v={kpis.ayer} s="rechazados en ruta ayer" accent="#c0392b" />
        <PKpi l="Operaron 7 días" v={kpis.semana} s="actividad reciente" accent="#d97706" />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por CURP, nombre, empresa, SC, supervisor…"
          style={{ flex: 1, minWidth: 240, maxWidth: 400, padding: "7px 10px", border: "1px solid #d0d5dd", borderRadius: 6, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }} />
        <button onClick={() => setSoloActivos(v => !v)} style={{
          fontSize: 12, fontWeight: 700, padding: "7px 12px", borderRadius: 8, cursor: "pointer",
          border: soloActivos ? "none" : `1px solid ${PBORDER}`,
          background: soloActivos ? "#c0392b" : "#fff", color: soloActivos ? "#fff" : PMUTED,
          fontFamily: "'Open Sans', sans-serif",
        }}>{soloActivos ? `Solo con viajes (${kpis.con_act})` : "Solo con viajes"}</button>
        <span style={{ fontSize: 12, color: PMUTED }}>{filtradas.length} de {rowsUnicas.length}</span>
        <button onClick={exportar} style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, padding: "6px 11px", borderRadius: 6, border: "none", background: PNAVY, color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-download" style={{ fontSize: 12 }} />Exportar CSV
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: PMUTED, fontSize: 13 }}>Cargando…</div>
      ) : rowsUnicas.length === 0 ? (
        <div style={{ background: "#fff", border: `1px dashed ${PBORDER}`, borderRadius: 10, padding: 40, textAlign: "center", color: PLIGHT, fontSize: 13 }}>
          No hay datos de validación cargados. Usá "Cargar Excel" para subir el archivo de tripulaciones.
        </div>
      ) : (
        <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
          <div style={{ maxHeight: "55vh", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
                <tr>
                  <ApTh>CURP</ApTh><ApTh>ID</ApTh><ApTh>Nombre</ApTh><ApTh>Empresa</ApTh><ApTh>Rol</ApTh>
                  <ApTh>SC último</ApTh><ApTh>Supervisor último</ApTh><ApTh>Último viaje</ApTh>
                  <ApTh>Ayer</ApTh><ApTh>7d</ApTh><ApTh>15d</ApTh><ApTh>30d</ApTh>
                </tr>
              </thead>
              <tbody>
                {filtradas.length === 0 && (
                  <tr><td colSpan={12} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin resultados</td></tr>
                )}
                {filtradas.map((r, i) => {
                  const ayer = r.viajes_ayer > 0, sem = r.viajes_7d > 0;
                  const bg = ayer ? "#fbeceb" : sem ? "#fffbeb" : "transparent";
                  return (
                    <tr key={(r.curp || "") + (r.driver_id || i)} style={{ borderBottom: "0.5px solid #f4f5f7", background: bg }}>
                      <ApTd mono small>{r.curp}</ApTd>
                      <ApTd mono>{r.driver_id || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd bold>{r.nombre || "—"}</ApTd>
                      <ApTd small>{r.empresa || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd><PadronRolBadge value={r.is_only_helper} /></ApTd>
                      <ApTd center small>{r.sc_ultimo || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd small>{r.supervisor_ultimo || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd center small>{r.ultimo_viaje || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                      <ApTd center>{r.viajes_ayer > 0
                        ? <span style={{ color: "#c0392b", fontWeight: 800 }}>{r.viajes_ayer}</span>
                        : <span style={{ color: PLIGHT }}>0</span>}</ApTd>
                      <ApTd center>{r.viajes_7d || <span style={{ color: PLIGHT }}>0</span>}</ApTd>
                      <ApTd center>{r.viajes_15d || <span style={{ color: PLIGHT }}>0</span>}</ApTd>
                      <ApTd center bold>{r.viajes_30d || <span style={{ color: PLIGHT }}>0</span>}</ApTd>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div style={{ marginTop: 10, fontSize: 11, color: PLIGHT, fontStyle: "italic" }}>
        🔴 Fila roja = rechazado que operó <strong>ayer</strong> · 🟡 ámbar = operó en los últimos 7 días. El cruce es por CURP contra el padrón enriquecido; ventanas relativas a hoy.
      </div>
    </div>
  );
}

function PadronLimpieza() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEsc, setFiltroEsc] = useState(null); // escalón seleccionado del embudo
  const PNAVY = "#002E5D", PMUTED = "#64748b", PLIGHT = "#94a3b8", PBORDER = "#e4e7ec";

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const data = await padronTraerTodo(() => sb.from("vw_padron_embudo").select("*").order("driver_id", { ascending: true }));
        if (alive) setRows(data);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);

  // Definición del embudo (orden y etiquetas)
  const ESCALONES = [
    { id: "ayer",  label: "Operó ayer/hoy",   color: "#10b981" },
    { id: "7d",    label: "Últimos 7 días",   color: "#22c55e" },
    { id: "15d",   label: "Últimos 15 días",  color: "#84cc16" },
    { id: "30d",   label: "Últimos 30 días",  color: "#eab308" },
    { id: "45d",   label: "Últimos 45 días",  color: "#f59e0b" },
    { id: "60d",   label: "Últimos 60 días",  color: "#f97316" },
    { id: "mas60", label: "Inactivo +60 días", color: "#ef4444" },
    { id: "nunca", label: "Nunca operó",      color: "#991b1b" },
  ];

  const conteos = useMemo(() => {
    const c = {};
    ESCALONES.forEach(e => c[e.id] = 0);
    rows.forEach(r => { if (c[r.escalon] != null) c[r.escalon]++; });
    return c;
  }, [rows]);

  const alertas = useMemo(() => ({
    a7:  rows.filter(r => r.alerta === "alerta_7").length,
    a15: rows.filter(r => r.alerta === "alerta_15").length,
    a30: rows.filter(r => r.alerta === "alerta_30").length,
    dep: rows.filter(r => r.alerta === "depurar").length,
  }), [rows]);

  const maxC = useMemo(() => Math.max(1, ...ESCALONES.map(e => conteos[e.id] || 0)), [conteos]);

  const filtradas = useMemo(() => {
    let res = rows;
    if (filtroEsc) res = res.filter(r => r.escalon === filtroEsc);
    const q = busqueda.toLowerCase().trim();
    if (q) res = res.filter(r => [r.driver_id, r.nombre].some(v => String(v ?? "").toLowerCase().includes(q)));
    // orden: más inactivos primero (nunca arriba, luego por días desc)
    const rank = { nunca: 999, mas60: 998 };
    return [...res].sort((a, b) => {
      const ra = rank[a.escalon] ?? (a.dias_sin_operar || 0);
      const rb = rank[b.escalon] ?? (b.dias_sin_operar || 0);
      return rb - ra;
    });
  }, [rows, busqueda, filtroEsc]);

  const escMeta = (id) => ESCALONES.find(e => e.id === id) || { label: id, color: PMUTED };

  const exportar = () => {
    const headers = ["driver_id", "Nombre", "Estado", "Escalón", "Último viaje", "Días sin operar", "Total viajes", "Alerta"];
    const filas = filtradas.map(r => [r.driver_id, r.nombre || "", r.status, escMeta(r.escalon).label,
      r.ultimo_viaje || "", r.dias_sin_operar ?? "", r.total_viajes,
      r.alerta === "depurar" ? "DEPURAR" : r.alerta === "alerta_30" ? "+30 días" :
      r.alerta === "alerta_15" ? "+15 días" : r.alerta === "alerta_7" ? "+7 días" : "OK"]);
    padronCsv(headers, filas, "padron_limpieza");
  };

  // Descarga un Excel con TODOS los conductores, una hoja por escalón + resumen
  const descargarExcelPorEscalon = async () => {
    const H = ["ID conductor", "Nombre", "Estado", "Último viaje", "Días sin operar", "Total viajes"];
    const filaDe = r => [r.driver_id, r.nombre || "(sin nombre)", r.status, r.ultimo_viaje || "—",
      r.dias_sin_operar != null ? r.dias_sin_operar : "nunca", r.total_viajes || 0];

    // Hoja resumen (embudo)
    const resumen = [["Escalón", "Conductores", "% del padrón"]];
    ESCALONES.forEach(e => {
      const n = conteos[e.id] || 0;
      resumen.push([e.label, n, (total ? Math.round(100 * n / total) : 0) + "%"]);
    });
    resumen.push(["", "", ""]);
    resumen.push(["TOTAL PADRÓN", total, "100%"]);
    resumen.push(["Candidatos a depurar (nunca + +60d)", depurar, ""]);
    resumen.push(["Activos (≤60 días)", activos, ""]);

    const hojas = [{ nombre: "Resumen embudo", datos: resumen }];

    // Una hoja por escalón (ordenado del más activo al más inactivo)
    ESCALONES.forEach(e => {
      const grupo = rows
        .filter(r => r.escalon === e.id)
        .sort((a, b) => (b.dias_sin_operar || 0) - (a.dias_sin_operar || 0));
      const datos = [H, ...grupo.map(filaDe)];
      if (grupo.length === 0) datos.push(["(sin conductores en este escalón)", "", "", "", "", ""]);
      // nombre de hoja: Excel no admite > 31 chars ni ciertos símbolos
      const nombreHoja = `${e.label} (${grupo.length})`.replace(/[\\/?*:\[\]]/g, "").slice(0, 31);
      hojas.push({ nombre: nombreHoja, datos });
    });

    await descargarExcelMultihoja(hojas, "padron_limpieza_por_escalon");
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: PMUTED, fontSize: 13 }}>Cargando embudo…</div>;
  if (error) return <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 14, fontSize: 12, color: "#991b1b" }}>{error}</div>;

  const total = rows.length;
  const activos = (conteos.ayer || 0) + (conteos["7d"] || 0) + (conteos["15d"] || 0) + (conteos["30d"] || 0) + (conteos["45d"] || 0) + (conteos["60d"] || 0);
  const depurar = (conteos.nunca || 0) + (conteos.mas60 || 0);

  return (
    <div style={{ padding: 20 }}>
      {/* KPIs + alertas */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 14 }}>
        <PKpi l="Padrón total" v={total} s="conductores en snapshot" accent={PNAVY} />
        <PKpi l="Activos (≤60 días)" v={activos} s="operaron en el período" accent="#10b981" />
        <PKpi l="⚠️ Candidatos a depurar" v={depurar} s="nunca operó o +60 días" accent="#ef4444" />
        <PKpi l="Alerta +30 días" v={alertas.a30} s="sin operar (revisar)" accent="#f59e0b" />
      </div>

      {/* EMBUDO */}
      <div style={{ background: "#fff", border: `1px solid ${PBORDER}`, borderRadius: 12, padding: "16px 18px", marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: PNAVY, marginBottom: 12 }}>Embudo de actividad
          <span style={{ fontWeight: 400, color: PLIGHT, fontSize: 11, marginLeft: 8 }}>· clic en un escalón para filtrar la tabla</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {ESCALONES.map(e => {
            const n = conteos[e.id] || 0;
            const pct = Math.round((n / maxC) * 100);
            const sel = filtroEsc === e.id;
            return (
              <div key={e.id} onClick={() => setFiltroEsc(sel ? null : e.id)}
                style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", opacity: filtroEsc && !sel ? 0.5 : 1 }}>
                <div style={{ width: 130, fontSize: 12, fontWeight: sel ? 800 : 600, color: sel ? e.color : PMUTED, textAlign: "right", flexShrink: 0 }}>{e.label}</div>
                <div style={{ flex: 1, background: "#f1f5f9", borderRadius: 6, height: 26, position: "relative", overflow: "hidden" }}>
                  <div style={{ width: `${Math.max(pct, n > 0 ? 4 : 0)}%`, height: "100%", background: e.color, borderRadius: 6, transition: "width .3s", display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 8 }}>
                    {pct > 12 && <span style={{ color: "#fff", fontSize: 11, fontWeight: 800 }}>{n}</span>}
                  </div>
                  {pct <= 12 && <span style={{ position: "absolute", left: `calc(${Math.max(pct,4)}% + 6px)`, top: 5, fontSize: 11, fontWeight: 800, color: e.color }}>{n}</span>}
                </div>
                <div style={{ width: 42, fontSize: 11, color: PLIGHT, textAlign: "left", flexShrink: 0 }}>{total ? Math.round(100*n/total) : 0}%</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Banda de alertas de limpieza */}
      <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        {[
          { k: "alerta_7",  label: "+7 días sin operar",  n: alertas.a7,  c: "#eab308" },
          { k: "alerta_15", label: "+15 días sin operar", n: alertas.a15, c: "#f59e0b" },
          { k: "alerta_30", label: "+30 días sin operar", n: alertas.a30, c: "#f97316" },
          { k: "depurar",   label: "Nunca operó",         n: alertas.dep, c: "#ef4444" },
        ].map(a => (
          <div key={a.k} style={{ flex: 1, minWidth: 140, background: "#fff", border: `1px solid ${PBORDER}`, borderLeft: `4px solid ${a.c}`, borderRadius: 8, padding: "8px 12px" }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: a.c }}>{a.n}</div>
            <div style={{ fontSize: 11, color: PMUTED }}>{a.label}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre o ID…"
          style={{ flex: 1, minWidth: 220, maxWidth: 360, padding: "7px 10px", border: "1px solid #d0d5dd", borderRadius: 6, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }} />
        {filtroEsc && (
          <button onClick={() => setFiltroEsc(null)} style={{ fontSize: 12, fontWeight: 700, padding: "7px 12px", borderRadius: 8, cursor: "pointer", border: "none", background: escMeta(filtroEsc).color, color: "#fff", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 6 }}>
            {escMeta(filtroEsc).label} <i className="ti ti-x" style={{ fontSize: 13 }} />
          </button>
        )}
        <span style={{ fontSize: 12, color: PMUTED }}>{filtradas.length} de {total}</span>
        <button onClick={descargarExcelPorEscalon} style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, padding: "6px 12px", borderRadius: 6, border: "none", background: "#1f7a4d", color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-file-spreadsheet" style={{ fontSize: 13 }} />Excel por escalón
        </button>
        <button onClick={exportar} style={{ fontSize: 11, fontWeight: 600, padding: "6px 11px", borderRadius: 6, border: `1px solid ${PBORDER}`, background: "#fff", color: PMUTED, cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-download" style={{ fontSize: 12 }} />CSV vista
        </button>
      </div>

      {/* Tabla */}
      <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
        <div style={{ maxHeight: "50vh", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
              <tr>
                <ApTh>ID conductor</ApTh><ApTh>Nombre</ApTh><ApTh>Rol</ApTh><ApTh>Escalón</ApTh>
                <ApTh>Último viaje</ApTh><ApTh>Días sin operar</ApTh><ApTh>Total viajes</ApTh>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && (
                <tr><td colSpan={7} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin resultados</td></tr>
              )}
              {filtradas.map((r, i) => {
                const meta = escMeta(r.escalon);
                const depurar = r.escalon === "nunca" || r.escalon === "mas60";
                return (
                  <tr key={r.driver_id ?? i} style={{ borderBottom: "0.5px solid #f4f5f7", background: depurar ? "#fef2f2" : "transparent" }}>
                    <ApTd mono>{r.driver_id}</ApTd>
                    <ApTd bold>{r.nombre || <span style={{ color: PLIGHT }}>(sin nombre)</span>}</ApTd>
                    <ApTd><PadronRolBadge value={r.is_only_helper} /></ApTd>
                    <ApTd>
                      <span style={{ background: meta.color + "22", color: meta.color, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 4 }}>{meta.label}</span>
                    </ApTd>
                    <ApTd center small>{r.ultimo_viaje || <span style={{ color: PLIGHT }}>—</span>}</ApTd>
                    <ApTd center>{r.dias_sin_operar != null
                      ? <span style={{ fontWeight: depurar ? 800 : 400, color: depurar ? "#ef4444" : "inherit" }}>{r.dias_sin_operar}</span>
                      : <span style={{ color: "#ef4444", fontWeight: 800 }}>nunca</span>}</ApTd>
                    <ApTd center>{r.total_viajes || <span style={{ color: PLIGHT }}>0</span>}</ApTd>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 10, fontSize: 11, color: PLIGHT, fontStyle: "italic" }}>
        ℹ️ Combina histórico cargado + operación diaria. Filas en rojo = candidatos a depurar (nunca operó o +60 días sin operar). Ventanas relativas a hoy; se actualiza solo con los viajes diarios.
      </div>
    </div>
  );
}

// ── PANEL SALUD DE FLUJOS · Padrón MELI ─────────────────────────────────────
// Resumen del padrón vigente + estado de las fuentes de carga manual.
// El detalle de corridas automáticas vive en <PadronCorridasHoy />.
function psHoyMX(offsetDias = 0) {
  const d = new Date();
  if (offsetDias) d.setDate(d.getDate() + offsetDias);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}
function psDiasDesde(valor) {
  if (!valor) return null;
  const f = String(valor).slice(0, 10);
  const a = new Date(f + "T00:00:00Z").getTime();
  const b = new Date(psHoyMX() + "T00:00:00Z").getTime();
  if (isNaN(a)) return null;
  return Math.round((b - a) / 86400000);
}
function psFechaHoraCL(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 16).replace("T", " ");
  return d.toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" })
    + " " + d.toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false });
}

function PadronSaludFlujos() {
  const [f, setF] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [err, setErr] = useState(null);
  const [chequeado, setChequeado] = useState(null);

  const cargar = async () => {
    setCargando(true); setErr(null);
    const ultimo = async (tabla, col) => {
      const { data, error } = await sb.from(tabla).select(col).not(col, "is", null)
        .order(col, { ascending: false }).limit(1);
      if (error) throw error;
      return data && data[0] ? data[0][col] : null;
    };
    const contar = async (tabla, aplicar) => {
      let q = sb.from(tabla).select("*", { count: "exact", head: true });
      if (aplicar) q = aplicar(q);
      const { count, error } = await q;
      if (error) throw error;
      return count || 0;
    };
    const seguro = async (fn) => { try { return await fn(); } catch (e) { return { _err: e.message || "error" }; } };

    try {
      const [drv, veh, det, cur, rec, via] = await Promise.all([
        seguro(async () => {
          const fecha = await ultimo("meli_drivers_master", "fecha_snapshot");
          return { fecha, n: fecha ? await contar("meli_drivers_master", q => q.eq("fecha_snapshot", fecha)) : 0 };
        }),
        seguro(async () => {
          const fecha = await ultimo("meli_vehicles_master", "fecha_snapshot");
          return { fecha, n: fecha ? await contar("meli_vehicles_master", q => q.eq("fecha_snapshot", fecha)) : 0 };
        }),
        seguro(async () => ({ fecha: await ultimo("meli_drivers_detalle", "enriquecido_at"), n: await contar("meli_drivers_detalle") })),
        seguro(async () => ({ fecha: await ultimo("meli_drivers_cursos", "capturado_at"), n: await contar("meli_drivers_cursos") })),
        seguro(async () => ({ fecha: await ultimo("meli_validacion_tripulaciones", "cargado_at"), n: await contar("meli_validacion_tripulaciones") })),
        seguro(async () => ({ fecha: await ultimo("meli_viajes_historico", "fecha"), n: await contar("meli_viajes_historico") })),
      ]);
      setF({ drv, veh, det, cur, rec, via });
      setChequeado(new Date());
    } catch (e) {
      setErr(e.message || "Error consultando estado");
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => { cargar(); }, []);

  const MANUALES = [
    { k: "cur", label: "Cursos pendientes", icon: "ti-school", unidad: "cursos",    nota: "carga manual" },
    { k: "rec", label: "Rechazados MELI",   icon: "ti-user-x", unidad: "registros", nota: "carga Excel" },
    { k: "via", label: "Viajes histórico",  icon: "ti-route",  unidad: "viajes",    nota: "alimenta Limpieza" },
  ];

  // Estado del padrón vigente (mira drivers / vehicles / detalle)
  const vig = (() => {
    if (!f) return { color: "#94a3b8", bg: "#f1f5f9", txt: "Consultando…", dias: null };
    const d = f.drv;
    if (!d || d._err) return { color: "#991b1b", bg: "#fef2f2", txt: "Error al consultar", dias: null };
    if (!d.fecha) return { color: "#b45309", bg: "#fffbeb", txt: "Sin datos", dias: null };
    const dias = psDiasDesde(d.fecha);
    if (dias === 0) return { color: "#065f46", bg: "#ecfdf5", txt: "Padrón al día", dias };
    if (dias === 1) return { color: "#b45309", bg: "#fffbeb", txt: "Pendiente de hoy", dias };
    return { color: "#991b1b", bg: "#fef2f2", txt: `Atrasado ${dias} días`, dias };
  })();

  const num = (x) => (x == null ? "—" : Number(x).toLocaleString("es-CL"));

  return (
    <div style={{ background: "#fff", borderBottom: "1px solid #e4e7ec", padding: "12px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.5 }}>
          Estado del padrón
        </span>
        <span style={{ background: vig.bg, color: vig.color, border: `1px solid ${vig.color}22`, fontSize: 12, fontWeight: 800, padding: "3px 10px", borderRadius: 999 }}>
          {cargando ? "Consultando…" : vig.txt}
        </span>
        {chequeado && !cargando && (
          <span style={{ fontSize: 11, color: "#94a3b8" }}>verificado {psFechaHoraCL(chequeado.toISOString()).slice(11)} hrs</span>
        )}
        <button onClick={cargar} disabled={cargando}
          style={{ marginLeft: "auto", border: "1px solid #e4e7ec", background: "#fff", color: "#64748b", cursor: cargando ? "default" : "pointer", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className={`ti ${cargando ? "ti-loader-2" : "ti-refresh"}`} style={{ fontSize: 13 }} />Verificar
        </button>
      </div>

      {err && (
        <div style={{ marginTop: 8, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "7px 12px", fontSize: 12, color: "#991b1b" }}>{err}</div>
      )}

      {/* Línea compacta del snapshot vigente */}
      {!cargando && f && (
        <div style={{ marginTop: 9, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", background: vig.bg, border: `1px solid ${vig.color}22`, borderRadius: 8, padding: "8px 12px" }}>
          <span style={{ fontSize: 11.5, color: "#64748b" }}>
            Snapshot vigente <strong style={{ color: "#002E5D", fontSize: 12.5 }}>{f.drv && !f.drv._err ? (f.drv.fecha || "—") : "—"}</strong>
          </span>
          <span style={{ fontSize: 11.5, color: "#475569", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <i className="ti ti-user" style={{ fontSize: 13, color: "#002E5D" }} />
            <strong style={{ color: "#002E5D" }}>{f.drv && !f.drv._err ? num(f.drv.n) : "—"}</strong> conductores
          </span>
          <span style={{ fontSize: 11.5, color: "#475569", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <i className="ti ti-truck" style={{ fontSize: 13, color: "#002E5D" }} />
            <strong style={{ color: "#002E5D" }}>{f.veh && !f.veh._err ? num(f.veh.n) : "—"}</strong> vehículos
          </span>
          <span style={{ fontSize: 11.5, color: "#475569", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <i className="ti ti-id" style={{ fontSize: 13, color: "#002E5D" }} />
            <strong style={{ color: "#002E5D" }}>{f.det && !f.det._err ? num(f.det.n) : "—"}</strong> con data completa
          </span>
          <span style={{ fontSize: 10.5, color: "#94a3b8", marginLeft: "auto" }}>
            conductores y vehículos salen del mismo flujo master
          </span>
        </div>
      )}

      {/* Fuentes de carga manual */}
      <div style={{ marginTop: 9, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(205px, 1fr))", gap: 8 }}>
        {MANUALES.map(fu => {
          const d = f && f[fu.k];
          const dias = d && !d._err ? psDiasDesde(d.fecha) : null;
          const cuando = d && !d._err && d.fecha ? (fu.k === "via" ? String(d.fecha).slice(0, 10) : psFechaHoraCL(d.fecha)) : "—";
          return (
            <div key={fu.k} style={{ background: "#f8fafc", border: "1px solid #e4e7ec", borderLeft: "3px solid #94a3b8", borderRadius: 8, padding: "8px 11px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
                <i className={`ti ${fu.icon}`} style={{ fontSize: 13, color: "#64748b" }} />
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#002E5D" }}>{fu.label}</span>
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#334155", marginBottom: 2 }}>
                {cargando ? "…" : (d && d._err ? "Error" : dias === 0 ? "Hoy" : dias == null ? "Sin datos" : `hace ${dias} d`)}
              </div>
              <div style={{ fontSize: 10.5, color: "#64748b", lineHeight: 1.45 }}>
                {cuando}
                {d && !d._err && d.n != null && <> · <strong style={{ color: "#334155" }}>{num(d.n)}</strong> {fu.unidad}</>}
              </div>
              <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 3 }}>{fu.nota}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── CORRIDAS DE HOY · padrón master ─────────────────────────────────────────
// El padrón se refresca SOLO a mano, con el botón "Ejecutar ahora".
// Ya no hay horarios programados: el cron se retiró porque la sesión de MELI
// vence a diario y hay que capturarla con Don B antes de correr.
const PC_WEBHOOK = "https://bigticket2026.app.n8n.cloud/webhook/disparar-master-mx";

function pcFechaCL(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
}
function pcHoraCL(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false });
}
function pcAhoraCL() {
  return new Date().toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false });
}
function pcEsManual(r) {
  if (r.origen) return String(r.origen).toLowerCase() === "manual";
  return String(r.mensaje || "").toLowerCase().includes("manual"); // respaldo para filas viejas
}
function pcResumen(r) {
  if (r.ok) {
    const p = [];
    if (r.drivers != null) p.push(r.drivers + " conductores");
    if (r.vehicles != null) p.push(r.vehicles + " vehículos");
    if (r.duracion_s != null) p.push(r.duracion_s + "s");
    return p.join(" · ") || "sin detalle";
  }
  return r.motivo === "sesion_expirada" ? "sesión MELI expirada" : (r.motivo || "error");
}

// Lee la expiración real de la sesión MELI desde la cookie session_id_expires.
// minutos negativos = sesión vencida.
function pcSesionEstado(fila) {
  if (!fila) return null;
  let vence = null;
  try {
    const cks = JSON.parse(fila.cookies || "[]");
    const c = cks.find(x => x.name === "session_id_expires");
    if (c && c.value) {
      const d = new Date(decodeURIComponent(c.value));
      if (!isNaN(d.getTime())) vence = d;
    }
    if (!vence) {
      const sid = cks.find(x => x.name === "session_id");
      if (sid && sid.expires > 0) vence = new Date(sid.expires * 1000);
    }
  } catch { /* cookies ilegibles */ }
  return {
    vence,
    usuario: fila.usuario_id || "—",
    minutos: vence ? Math.round((vence.getTime() - Date.now()) / 60000) : null,
  };
}

function PadronCorridasHoy() {
  const [ejec, setEjec] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errTabla, setErrTabla] = useState(null);
  const [ejecutando, setEjecutando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [corriendo, setCorriendo] = useState(() => {
    try { return sessionStorage.getItem("padron_t0") || null; } catch { return null; }
  });
  const [vuelta, setVuelta] = useState(0);
  const [sesion, setSesion] = useState(null);

  const cargar = async () => {
    setCargando(true); setErrTabla(null);
    try {
      const { data, error } = await sb
        .from("flujos_ejecuciones")
        .select("ok,motivo,mensaje,drivers,vehicles,duracion_s,ejecutado_at,origen")
        .eq("flujo", "master_mx")
        .order("ejecutado_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      const hoy = pcFechaCL(new Date().toISOString());
      setEjec((data || []).filter(r => pcFechaCL(r.ejecutado_at) === hoy));
    } catch (e) {
      setErrTabla(e.message || "No pude leer flujos_ejecuciones");
    } finally {
      setCargando(false);
    }
  };

  const cargarSesion = async () => {
    try {
      const { data } = await sb.from("sesiones_meli")
        .select("usuario_id,actualizado_at,cookies").eq("id", "sesion_activa").limit(1);
      setSesion(data && data[0] ? pcSesionEstado(data[0]) : null);
    } catch { setSesion(null); }
  };

  useEffect(() => { cargar(); cargarSesion(); }, []);

  const ejecutarAhora = async () => {
    if (ejecutando || corriendo) return;
    const ts = new Date().toISOString();
    setEjecutando(true); setAviso(null);
    try {
      const r = await fetch(PC_WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origen: "brain", ts }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      try { sessionStorage.setItem("padron_t0", ts); } catch {}
      setCorriendo(ts); setVuelta(0);
      setAviso("run:Corrida en curso desde las " + pcAhoraCL() + " hrs. Tarda unos 8 minutos; te aviso acá cuando termine.");
    } catch (e) {
      setAviso("err:No se pudo disparar: " + (e.message || "error"));
    } finally {
      setEjecutando(false);
    }
  };

  // Con una corrida en curso, sondea flujos_ejecuciones cada 15s buscando
  // una fila posterior al ts con el que se disparó. El botón queda bloqueado.
  useEffect(() => {
    if (!corriendo) return;
    const soltar = () => {
      try { sessionStorage.removeItem("padron_t0"); } catch {}
      setCorriendo(null); setVuelta(0);
    };
    const iv = setInterval(async () => {
      if (vuelta >= 64) { // 16 min, algo más que el tope del ciclo en n8n
        soltar();
        setAviso("err:La corrida no reportó resultado en 16 minutos. Revisa el flujo en n8n.");
        return;
      }
      setVuelta(v => v + 1);
      const { data, error } = await sb
        .from("flujos_ejecuciones")
        .select("ok,motivo,drivers,vehicles,duracion_s,ejecutado_at")
        .eq("flujo", "master_mx")
        .gt("ejecutado_at", corriendo)
        .order("ejecutado_at", { ascending: false })
        .limit(1);
      if (error || !data || !data[0]) return; // sigue corriendo
      const r = data[0];
      soltar();
      setAviso(r.ok
        ? `ok:Padrón actualizado · ${r.drivers} conductores · ${r.vehicles} vehículos · ${r.duracion_s}s`
        : `err:La corrida falló (${r.motivo || "sin motivo"}). Revisa el detalle abajo.`);
      cargar();
    }, 15000);
    return () => clearInterval(iv);
  }, [corriendo, vuelta]);

  const ahora = pcAhoraCL();
  const ultimaOk = ejec.find(r => r.ok) || null;

  const btnStyle = {
    border: "none", color: "#fff",
    padding: "7px 14px", borderRadius: 7, fontSize: 12, fontWeight: 800,
    fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 6,
  };

  return (
    <div style={{ background: "#fff", borderBottom: "1px solid #e4e7ec", padding: "12px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.5 }}>
          Padrón master · refresco manual
        </span>
        <span style={{ fontSize: 11, color: "#94a3b8" }}>hora de Chile · ahora {ahora} hrs</span>
        <button onClick={ejecutarAhora} disabled={ejecutando || !!corriendo}
          title={corriendo ? "Ya hay una corrida en curso" : "Corre el flujo master en este momento (queda como corrida manual)"}
          style={{
            ...btnStyle, marginLeft: "auto",
            background: (ejecutando || corriendo) ? "#94a3b8" : "#FF6600",
            cursor: (ejecutando || corriendo) ? "not-allowed" : "pointer",
          }}>
          <i className={`ti ${(ejecutando || corriendo) ? "ti-loader-2" : "ti-player-play"}`} style={{ fontSize: 14 }} />
          {ejecutando ? "Disparando…" : corriendo ? `Corriendo… ${Math.floor(vuelta * 15 / 60)} min` : "Ejecutar ahora"}
        </button>
        <button onClick={() => { cargar(); cargarSesion(); }} disabled={cargando}
          style={{ border: "1px solid #e4e7ec", background: "#fff", color: "#64748b", cursor: cargando ? "default" : "pointer", padding: "6px 11px", borderRadius: 6, fontSize: 11, fontWeight: 700, fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i className={`ti ${cargando ? "ti-loader-2" : "ti-refresh"}`} style={{ fontSize: 13 }} />Actualizar
        </button>
      </div>

      {errTabla && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#92400e", marginBottom: 10 }}>
          No pude leer el historial ({errTabla}). Revisa que exista la tabla <strong>flujos_ejecuciones</strong> con la columna <strong>origen</strong>.
        </div>
      )}
      {aviso && (
        <div style={{
          borderRadius: 8, padding: "8px 12px", fontSize: 12, marginBottom: 10,
          background: aviso.startsWith("ok:") ? "#ecfdf5" : aviso.startsWith("run:") ? "#fffbeb" : "#fef2f2",
          border: "1px solid " + (aviso.startsWith("ok:") ? "#a7f3d0" : aviso.startsWith("run:") ? "#fde68a" : "#fecaca"),
          color: aviso.startsWith("ok:") ? "#065f46" : aviso.startsWith("run:") ? "#92400e" : "#991b1b",
        }}>{aviso.slice(aviso.indexOf(":") + 1)}</div>
      )}

      {sesion && (() => {
        const m = sesion.minutos;
        const est = m == null
          ? { bg: "#fffbeb", bd: "#fde68a", tx: "#92400e", ico: "ti-help-circle", msg: "No pude leer la expiración de la sesión. Verifica con Don B antes de correr." }
          : m <= 0
          ? { bg: "#fef2f2", bd: "#fecaca", tx: "#991b1b", ico: "ti-lock-off", msg: "Sesión de MELI vencida. Captúrala con Don B antes de ejecutar: la corrida va a fallar." }
          : m < 60
          ? { bg: "#fffbeb", bd: "#fde68a", tx: "#92400e", ico: "ti-clock-exclamation", msg: `Sesión de MELI vence en ${m} min (${pcHoraCL(sesion.vence.toISOString())} hrs). Conviene recapturar con Don B.` }
          : { bg: "#f6fdf9", bd: "#a7f3d0", tx: "#065f46", ico: "ti-lock-check", msg: `Sesión de MELI válida hasta las ${pcHoraCL(sesion.vence.toISOString())} hrs (${Math.floor(m / 60)} h ${m % 60} min).` };
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: est.bg, border: `1px solid ${est.bd}`, color: est.tx, borderRadius: 8, padding: "7px 12px", fontSize: 11.5, marginBottom: 10 }}>
            <i className={`ti ${est.ico}`} style={{ fontSize: 14 }} />
            <span style={{ flex: 1 }}>{est.msg}</span>
            <span style={{ fontSize: 10, opacity: 0.75 }}>usuario {sesion.usuario}</span>
          </div>
        );
      })()}

      {ultimaOk && (
        <div style={{ fontSize: 11.5, color: "#065f46", background: "#f6fdf9", border: "1px solid #a7f3d0", borderRadius: 8, padding: "7px 12px", marginBottom: 10 }}>
          <strong>Última corrida OK:</strong> {pcHoraCL(ultimaOk.ejecutado_at)} hrs · {pcResumen(ultimaOk)}
        </div>
      )}

      <div style={{ fontSize: 10.5, color: "#94a3b8", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 5 }}>
        Corridas de hoy {ejec.length > 0 && <span style={{ color: "#64748b" }}>· {ejec.length}</span>}
      </div>
      {ejec.length === 0 ? (
        <div style={{ fontSize: 11.5, color: "#94a3b8", background: "#f8fafc", border: "1px dashed #e4e7ec", borderRadius: 8, padding: "8px 12px" }}>
          {cargando ? "…" : "Ninguna todavía. Captura la sesión de MELI con Don B y usa “Ejecutar ahora”."}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 5 }}>
          {ejec.map((m, i) => (
            <div key={i} style={{
              display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
              background: m.ok ? "#f6fdf9" : "#fef6f5", border: "1px solid #e4e7ec",
              borderLeft: `3px solid ${m.ok ? "#10b981" : "#ef4444"}`, borderRadius: 8, padding: "7px 12px",
            }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#002E5D", minWidth: 52, fontVariantNumeric: "tabular-nums" }}>{pcHoraCL(m.ejecutado_at)}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#fff", border: `1px solid ${m.ok ? "#10b98144" : "#ef444444"}`, color: m.ok ? "#065f46" : "#991b1b", fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 999, minWidth: 100, justifyContent: "center" }}>
                <i className={`ti ${m.ok ? "ti-circle-check" : "ti-circle-x"}`} style={{ fontSize: 13 }} />{m.ok ? "OK" : "Falló"}
              </span>
              <span style={{ fontSize: 11.5, color: "#475569", flex: 1, minWidth: 160 }}>{pcResumen(m)}</span>
              <span style={{ fontSize: 10, color: "#94a3b8", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <i className={`ti ${pcEsManual(m) ? "ti-hand-click" : "ti-clock"}`} style={{ fontSize: 11 }} />
                {pcEsManual(m) ? "manual" : "cron"}
              </span>
            </div>
          ))}
        </div>
      )}

    </div>
  );
}

function PadronMeliAdmin({ usuario }) {
  const [mundo, setMundo] = useState("drivers"); // drivers (principal) | vehiculos
  return (
    <div style={{ fontFamily: "'Open Sans', sans-serif", background: "#f0f2f5", minHeight: "60vh" }}>
      <PadronSaludFlujos />
      <PadronCorridasHoy />
      <div style={{ background: "#fff", borderBottom: "1px solid #e4e7ec", padding: "10px 24px", display: "flex", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.5, marginRight: 4 }}>Padrón MELI</span>
        {[
          { id: "drivers", label: "Conductores", icon: "ti-user" },
          { id: "vehiculos", label: "Vehículos", icon: "ti-truck" },
          { id: "cursos", label: "Cursos", icon: "ti-school" },
          { id: "rechazados", label: "Rechazados", icon: "ti-user-x" },
          { id: "limpieza", label: "Limpieza", icon: "ti-filter" },
        ].map(m => (
          <button key={m.id} onClick={() => setMundo(m.id)} style={{
            border: "none", cursor: "pointer", padding: "7px 16px", borderRadius: 8,
            fontSize: 13, fontWeight: 700, fontFamily: "'Open Sans', sans-serif",
            background: mundo === m.id ? "#002E5D" : "#eef2f7",
            color: mundo === m.id ? "#fff" : "#64748b",
            display: "inline-flex", alignItems: "center", gap: 6,
          }}>
            <i className={`ti ${m.icon}`} style={{ fontSize: 15 }} />{m.label}
          </button>
        ))}
      </div>
      {mundo === "cursos" ? <PadronCursos key="cursos" />
        : mundo === "rechazados" ? <PadronRechazados key="rechazados" />
        : mundo === "limpieza" ? <PadronLimpieza key="limpieza" />
        : <PadronMundo key={mundo} tipo={mundo} />}
    </div>
  );
}

function PadronMundo({ tipo }) {
  const cfg = PADRON_CFG[tipo];
  const [vista, setVista] = useState("data"); // data | altasbajas | repetidas | cambios
  const [fechasDisp, setFechasDisp] = useState([]);
  const [fechaSel, setFechaSel] = useState(null);       // data + repetidas
  const [fechaA, setFechaA] = useState(null);           // altas/bajas A
  const [fechaB, setFechaB] = useState(null);           // altas/bajas B
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState("");

  const [dataRows, setDataRows] = useState([]);
  const [diffRows, setDiffRows] = useState([]);
  const [repRows, setRepRows] = useState([]);
  const [cambiosDia, setCambiosDia] = useState([]);   // [{fecha, altas, bajas, cambios, rows}]
  const [diaDetalle, setDiaDetalle] = useState(null); // fecha seleccionada en "cambios"

  // 1) Fechas disponibles
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const { data, error } = await sb
          .from(cfg.tabla)
          .select("fecha_snapshot")
          .order("fecha_snapshot", { ascending: false })
          .limit(5000);
        if (error) throw error;
        const fechas = [...new Set((data || []).map(f => f.fecha_snapshot))];
        if (!alive) return;
        setFechasDisp(fechas);
        setFechaSel(fechas[0] || null);
        setFechaB(fechas[0] || null);
        setFechaA(fechas[1] || fechas[0] || null);
      } catch (e) {
        if (alive) { setError(e.message || "Error cargando fechas"); }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tipo]);

  // 2) Data completa del snapshot seleccionado
  useEffect(() => {
    if (vista !== "data" || !fechaSel || tipo === "drivers") return;
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const data = await padronTraerTodo(() => sb
          .from(cfg.tabla).select(cfg.selectData)
          .eq("fecha_snapshot", fechaSel)
          .order(cfg.llave, { ascending: true }));
        if (alive) setDataRows(data || []);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [vista, fechaSel, tipo]);

  // 3) Altas / bajas / cambios entre A y B
  useEffect(() => {
    if (vista !== "altasbajas" || !fechaA || !fechaB) return;
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const { data, error } = await sb.rpc(cfg.rpcDiff, { fecha_a: fechaA, fecha_b: fechaB });
        if (error) throw error;
        let filas = data || [];
        // Atribución de altas (solo conductores): quién invitó, según auditoría
        if (tipo === "drivers") {
          const idsAltas = filas.filter(r => r.tipo_cambio === "alta" && r.driver_id != null).map(r => r.driver_id);
          if (idsAltas.length > 0) {
            try {
              const { data: attr } = await sb
                .from("vw_altas_padron_atribuidas")
                .select("driver_id,invitado_por_ldap,invitado_por_email,invitacion_at,con_registro_auditoria")
                .in("driver_id", idsAltas);
              const mapa = {};
              (attr || []).forEach(a => { mapa[a.driver_id] = a; });
              filas = filas.map(r => {
                if (r.tipo_cambio !== "alta") return r;
                const a = mapa[r.driver_id];
                if (a && a.con_registro_auditoria) {
                  const quien = a.invitado_por_ldap || a.invitado_por_email || "?";
                  const cuando = a.invitacion_at ? String(a.invitacion_at).slice(0, 10) : "";
                  return { ...r, dado_alta_por: cuando ? `${quien} · ${cuando}` : quien };
                }
                return { ...r, dado_alta_por: "sin registro" };
              });
            } catch (e) { /* sin atribución no bloqueamos el diff */ }
          }
        }
        if (alive) setDiffRows(filas);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [vista, fechaA, fechaB, tipo]);

  // 4) Placas repetidas SDD (solo vehículos)
  useEffect(() => {
    if (vista !== "repetidas" || !cfg.tieneRepetidas || !fechaSel) return;
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const data = await padronTraerTodo(() => sb
          .from(cfg.tabla)
          .select("vehicle_id,placa,tipo_nombre,capacidad,es_sdd")
          .eq("fecha_snapshot", fechaSel)
          .order("vehicle_id", { ascending: true }));
        const norm = p => String(p || "").replace(/^SDD-/, "");
        const baseTipo = t => String(t || "").replace(/\s*SDD$/i, "").trim();
        const grupos = {};
        (data || []).forEach(r => {
          const k = norm(r.placa);
          (grupos[k] = grupos[k] || []).push(r);
        });
        const out = Object.keys(grupos).filter(k => grupos[k].length > 1).map(k => {
          const items = grupos[k].sort((a, b) => (a.es_sdd === b.es_sdd ? 0 : a.es_sdd ? 1 : -1));
          const tiposBase = new Set(items.map(i => baseTipo(i.tipo_nombre)));
          return {
            placa_norm: k,
            variantes: items.length,
            mismo_tipo: tiposBase.size === 1,
            detalle: items.map(i => `${i.placa} = ${i.tipo_nombre}`).join("  |  "),
            items,
          };
        }).sort((a, b) => (a.mismo_tipo === b.mismo_tipo ? a.placa_norm.localeCompare(b.placa_norm) : a.mismo_tipo ? 1 : -1));
        if (alive) setRepRows(out);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [vista, fechaSel, tipo]);

  // 5) Cambios por día (últimos 30 pares consecutivos)
  useEffect(() => {
    if (vista !== "cambios" || fechasDisp.length < 2) return;
    let alive = true;
    (async () => {
      setLoading(true); setError(null); setDiaDetalle(null);
      try {
        const asc = [...fechasDisp].sort();
        const pares = [];
        for (let i = 1; i < asc.length; i++) pares.push([asc[i - 1], asc[i]]);
        const ultimos = pares.slice(-30);
        const res = await Promise.all(ultimos.map(([a, b]) =>
          sb.rpc(cfg.rpcDiff, { fecha_a: a, fecha_b: b })
            .then(r => ({ a, b, rows: r.data || [] }))
        ));
        const filas = res.map(({ a, b, rows }) => ({
          fecha: b, prev: a,
          altas: rows.filter(x => x.tipo_cambio === "alta").length,
          bajas: rows.filter(x => x.tipo_cambio === "baja").length,
          cambios: rows.filter(x => cfg.cambioTipos.includes(x.tipo_cambio)).length,
          rows,
        })).sort((x, y) => (x.fecha < y.fecha ? 1 : -1));
        if (alive) setCambiosDia(filas);
      } catch (e) { if (alive) setError(e.message || "Error"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [vista, fechasDisp, tipo]);

  // ── derivados ──
  const altas = useMemo(() => diffRows.filter(r => r.tipo_cambio === "alta"), [diffRows]);
  const bajas = useMemo(() => diffRows.filter(r => r.tipo_cambio === "baja"), [diffRows]);
  const cambios = useMemo(() => diffRows.filter(r => cfg.cambioTipos.includes(r.tipo_cambio)), [diffRows, tipo]);

  const dataFiltrada = useMemo(() => {
    if (!busqueda.trim()) return dataRows;
    const q = busqueda.toLowerCase().trim();
    return dataRows.filter(r => cfg.cols.some(c => String(r[c] ?? "").toLowerCase().includes(q)));
  }, [dataRows, busqueda, tipo]);

  const PNAVY = "#002E5D", PMUTED = "#64748b", PLIGHT = "#94a3b8", PBORDER = "#e4e7ec", PORANGE = "#FF6600";

  const subTabs = [
    { id: "data", label: "Data completa", icon: "ti-table" },
    { id: "altasbajas", label: "Altas y bajas", icon: "ti-arrows-diff" },
    ...(cfg.tieneRepetidas ? [{ id: "repetidas", label: "Placas repetidas (SDD)", icon: "ti-copy" }] : []),
    { id: "cambios", label: "Cambios por día", icon: "ti-history" },
  ];

  const selStyle = {
    fontSize: 12, fontWeight: 600, padding: "6px 10px", borderRadius: 6,
    border: `1px solid ${PBORDER}`, background: "#fff", color: PNAVY,
    fontFamily: "'Open Sans', sans-serif", cursor: "pointer", outline: "none",
  };

  return (
    <div>
      {/* Sub-tabs de vista */}
      <div style={{ background: "#fff", borderBottom: `1px solid ${PBORDER}`, padding: "0 24px", display: "flex", gap: 0, flexWrap: "wrap" }}>
        {subTabs.map(t => (
          <button key={t.id} onClick={() => setVista(t.id)} style={{
            background: "transparent", border: "none", padding: "11px 16px", cursor: "pointer",
            fontSize: 12.5, fontWeight: 600, color: vista === t.id ? PNAVY : PMUTED,
            borderBottom: vista === t.id ? `2px solid ${PORANGE}` : "2px solid transparent",
            display: "inline-flex", alignItems: "center", gap: 6,
          }}>
            <i className={`ti ${t.icon}`} style={{ fontSize: 14 }} />{t.label}
          </button>
        ))}
      </div>

      {/* Toolbar de fechas según vista */}
      <div style={{ background: "#fff", borderBottom: `1px solid ${PBORDER}`, padding: "10px 24px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {(vista === "data" || vista === "repetidas") && (
          <>
            <span style={{ fontSize: 11, fontWeight: 700, color: PMUTED, textTransform: "uppercase", letterSpacing: 0.5 }}>Snapshot</span>
            <select value={fechaSel || ""} onChange={e => setFechaSel(e.target.value)} style={selStyle}>
              {fechasDisp.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </>
        )}
        {vista === "altasbajas" && (
          <>
            <span style={{ fontSize: 11, fontWeight: 700, color: PMUTED, textTransform: "uppercase", letterSpacing: 0.5 }}>Comparar</span>
            <select value={fechaA || ""} onChange={e => setFechaA(e.target.value)} style={selStyle}>
              {fechasDisp.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <span style={{ color: PLIGHT }}>→</span>
            <select value={fechaB || ""} onChange={e => setFechaB(e.target.value)} style={selStyle}>
              {fechasDisp.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </>
        )}
      </div>

      <div style={{ padding: "16px 24px" }}>
        {error && (
          <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 14, marginBottom: 12, fontSize: 12, color: "#991b1b" }}>
            {error}
          </div>
        )}
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: PMUTED, fontSize: 13 }}>Cargando padrón de {cfg.label}…</div>
        ) : (
          <>
            {/* ── DATA COMPLETA ── */}
            {vista === "data" && (
              tipo === "drivers" ? (
                <PadronDriversData fecha={fechaSel} />
              ) : (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                  <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder={`Buscar en ${dataRows.length} ${cfg.label}…`}
                    style={{ flex: 1, maxWidth: 360, padding: "7px 10px", border: `1px solid #d0d5dd`, borderRadius: 6, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }} />
                  <span style={{ fontSize: 12, color: PMUTED }}>{dataFiltrada.length} de {dataRows.length}</span>
                  <button onClick={() => padronCsv(cfg.cols, dataFiltrada.map(r => cfg.cols.map(c => padronFmt(r[c]))), `padron_${tipo}`)}
                    style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, padding: "6px 11px", borderRadius: 6, border: "none", background: PNAVY, color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <i className="ti ti-download" style={{ fontSize: 12 }} />Exportar CSV
                  </button>
                </div>
                <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
                  <div style={{ maxHeight: "62vh", overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
                        <tr>{cfg.cols.map(c => <ApTh key={c}>{c}</ApTh>)}</tr>
                      </thead>
                      <tbody>
                        {dataFiltrada.length === 0 && (
                          <tr><td colSpan={cfg.cols.length} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin resultados</td></tr>
                        )}
                        {dataFiltrada.map((r, i) => (
                          <tr key={i} style={{ borderBottom: "0.5px solid #f4f5f7" }}>
                            {cfg.cols.map(c => (
                              <ApTd key={c} mono={["driver_id", "vehicle_id", "carrier_id", "document_value", "placa", "tipo_id", "amount_plate"].includes(c)} small>
                                {c === "status" ? (
                                  <span style={{ background: r[c] === "active" ? "#d1fae5" : "#fef3c7", color: r[c] === "active" ? "#065f46" : "#92400e", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>{padronFmt(r[c])}</span>
                                ) : padronFmt(r[c])}
                              </ApTd>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              )
            )}

            {/* ── ALTAS Y BAJAS ── */}
            {vista === "altasbajas" && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 14 }}>
                  <PKpi l="➕ Altas" v={altas.length} s={`nuevos en ${fechaB}`} accent="#10b981" />
                  <PKpi l="➖ Bajas" v={bajas.length} s={`removidos vs ${fechaA}`} accent="#dc2626" />
                  <PKpi l="🔄 Cambios" v={cambios.length} s="status / tipo / carrier" accent={PORANGE} />
                </div>
                <PadronDiffTabla titulo="Altas" rows={altas} cols={tipo === "drivers" ? [...cfg.diffCols, { k: "dado_alta_por", l: "Dado de alta por", small: true }] : cfg.diffCols} tipo={tipo} archivo={`altas_${tipo}`} vacio="Sin altas entre las fechas" />
                <div style={{ height: 14 }} />
                <PadronDiffTabla titulo="Bajas" rows={bajas} cols={cfg.diffCols} tipo={tipo} archivo={`bajas_${tipo}`} vacio="Sin bajas entre las fechas" />
                {cambios.length > 0 && (
                  <>
                    <div style={{ height: 14 }} />
                    <PadronDiffTabla titulo="Cambios" rows={cambios} cols={cfg.diffCols} tipo={tipo} archivo={`cambios_${tipo}`} vacio="Sin cambios" />
                  </>
                )}
              </div>
            )}

            {/* ── PLACAS REPETIDAS SDD ── */}
            {vista === "repetidas" && cfg.tieneRepetidas && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 14 }}>
                  <PKpi l="Placas con doble registro" v={repRows.length} s="normal + SDD el mismo día" accent={PNAVY} />
                  <PKpi l="Mismo tipo base" v={repRows.filter(r => r.mismo_tipo).length} s="solo difieren en SDD" accent="#10b981" />
                  <PKpi l="⚠️ Tipo distinto" v={repRows.filter(r => !r.mismo_tipo).length} s="normal vs SDD difieren" accent="#dc2626" />
                </div>
                <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden" }}>
                  <div style={{ padding: "8px 14px", borderBottom: `1px solid ${PBORDER}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontSize: 11, color: PMUTED }}>{repRows.length} placas con variante normal + SDD · snapshot {fechaSel}</div>
                    <button onClick={() => padronCsv(["placa", "variantes", "mismo_tipo_base", "detalle"], repRows.map(r => [r.placa_norm, r.variantes, r.mismo_tipo ? "Sí" : "No", r.detalle]), "placas_repetidas_sdd")}
                      style={{ fontSize: 11, fontWeight: 600, padding: "5px 10px", borderRadius: 6, border: "none", background: PNAVY, color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <i className="ti ti-download" style={{ fontSize: 12 }} />Exportar CSV
                    </button>
                  </div>
                  <div style={{ maxHeight: "58vh", overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
                        <tr><ApTh>Placa</ApTh><ApTh>Variantes</ApTh><ApTh>Tipo base</ApTh><ApTh>Detalle (placa = tipo)</ApTh></tr>
                      </thead>
                      <tbody>
                        {repRows.length === 0 && (
                          <tr><td colSpan={4} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin placas repetidas en este snapshot</td></tr>
                        )}
                        {repRows.map((r, i) => (
                          <tr key={i} style={{ borderBottom: "0.5px solid #f4f5f7", background: r.mismo_tipo ? "transparent" : "#fff7ed" }}>
                            <ApTd mono bold>{r.placa_norm}</ApTd>
                            <ApTd center>{r.variantes}</ApTd>
                            <ApTd>
                              <span style={{ background: r.mismo_tipo ? "#d1fae5" : "#fee2e2", color: r.mismo_tipo ? "#065f46" : "#991b1b", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>
                                {r.mismo_tipo ? "Mismo" : "DISTINTO"}
                              </span>
                            </ApTd>
                            <ApTd small>{r.detalle}</ApTd>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div style={{ marginTop: 10, fontSize: 11, color: PLIGHT, fontStyle: "italic" }}>
                  ℹ️ Las marcadas <strong style={{ color: "#991b1b" }}>DISTINTO</strong> tienen la variante SDD con un tipo base diferente al normal (ej. Large vs Small) — conviene revisarlas en MELI.
                </div>
              </div>
            )}

            {/* ── CAMBIOS POR DÍA ── */}
            {vista === "cambios" && (
              <div>
                <div style={{ background: "#fff", borderRadius: 12, border: `0.5px solid ${PBORDER}`, overflow: "hidden", marginBottom: 14 }}>
                  <div style={{ padding: "8px 14px", borderBottom: `1px solid ${PBORDER}`, fontSize: 11, color: PMUTED }}>
                    Cambios día a día (cada fila compara contra el snapshot anterior disponible) · clic en una fila para ver el detalle
                  </div>
                  <div style={{ maxHeight: "40vh", overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
                        <tr><ApTh>Día</ApTh><ApTh>vs</ApTh><ApTh>➕ Altas</ApTh><ApTh>➖ Bajas</ApTh><ApTh>🔄 Cambios</ApTh></tr>
                      </thead>
                      <tbody>
                        {cambiosDia.length === 0 && (
                          <tr><td colSpan={5} style={{ padding: 30, textAlign: "center", color: PLIGHT }}>Sin historial suficiente</td></tr>
                        )}
                        {cambiosDia.map((d, i) => (
                          <tr key={i} onClick={() => setDiaDetalle(diaDetalle === d.fecha ? null : d.fecha)}
                            style={{ borderBottom: "0.5px solid #f4f5f7", cursor: "pointer", background: diaDetalle === d.fecha ? "#eff6ff" : "transparent" }}>
                            <ApTd mono bold>{d.fecha}</ApTd>
                            <ApTd mono small muted>{d.prev}</ApTd>
                            <ApTd center><span style={{ color: d.altas ? "#059669" : PLIGHT, fontWeight: 700 }}>{d.altas}</span></ApTd>
                            <ApTd center><span style={{ color: d.bajas ? "#dc2626" : PLIGHT, fontWeight: 700 }}>{d.bajas}</span></ApTd>
                            <ApTd center><span style={{ color: d.cambios ? PORANGE : PLIGHT, fontWeight: 700 }}>{d.cambios}</span></ApTd>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                {diaDetalle && (() => {
                  const d = cambiosDia.find(x => x.fecha === diaDetalle);
                  if (!d) return null;
                  const det = d.rows;
                  return (
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: PNAVY, marginBottom: 8 }}>
                        Detalle {d.prev} → {d.fecha}
                      </div>
                      <PadronDiffTabla titulo="Altas" rows={det.filter(r => r.tipo_cambio === "alta")} cols={cfg.diffCols} tipo={tipo} archivo={`altas_${tipo}_${d.fecha}`} vacio="Sin altas" />
                      <div style={{ height: 12 }} />
                      <PadronDiffTabla titulo="Bajas" rows={det.filter(r => r.tipo_cambio === "baja")} cols={cfg.diffCols} tipo={tipo} archivo={`bajas_${tipo}_${d.fecha}`} vacio="Sin bajas" />
                      <div style={{ height: 12 }} />
                      <PadronDiffTabla titulo="Cambios" rows={det.filter(r => cfg.cambioTipos.includes(r.tipo_cambio))} cols={cfg.diffCols} tipo={tipo} archivo={`cambios_${tipo}_${d.fecha}`} vacio="Sin cambios" />
                    </div>
                  );
                })()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function PadronDiffTabla({ titulo, rows, cols, tipo, archivo, vacio }) {
  const color = titulo === "Altas" ? "#10b981" : titulo === "Bajas" ? "#dc2626" : "#FF6600";
  const exportar = () => padronCsv(
    cols.map(c => c.l),
    rows.map(r => cols.map(c => r[c.k] == null ? "" : r[c.k])),
    archivo
  );
  return (
    <div style={{ background: "#fff", borderRadius: 12, border: "0.5px solid #e4e7ec", overflow: "hidden" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid #e4e7ec", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc" }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#002E5D", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, display: "inline-block" }} />
          {titulo} <span style={{ color: "#94a3b8", fontWeight: 600 }}>({rows.length})</span>
        </div>
        {rows.length > 0 && (
          <button onClick={exportar} style={{ fontSize: 11, fontWeight: 600, padding: "5px 10px", borderRadius: 6, border: "none", background: "#002E5D", color: "#fff", cursor: "pointer", fontFamily: "'Open Sans', sans-serif", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <i className="ti ti-download" style={{ fontSize: 12 }} />CSV
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: 24, textAlign: "center", color: "#94a3b8", fontSize: 12 }}>{vacio}</div>
      ) : (
        <div style={{ maxHeight: "48vh", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc" }}>
              <tr>{cols.map(c => <ApTh key={c.k}>{c.l}</ApTh>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderBottom: "0.5px solid #f4f5f7" }}>
                  {cols.map(c => (
                    <ApTd key={c.k} mono={c.mono} bold={c.bold} small={c.small} muted={c.muted}>
                      {c.badge ? (
                        <span style={{ background: r[c.k] === "active" ? "#d1fae5" : "#fef3c7", color: r[c.k] === "active" ? "#065f46" : "#92400e", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 4 }}>{padronFmt(r[c.k])}</span>
                      ) : padronFmt(r[c.k])}
                    </ApTd>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PKpi({ l, v, s, accent }) {
  return (
    <div style={{ background: '#fff', borderRadius: 12, border: '0.5px solid #e4e7ec', padding: 14 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 }}>{l}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: accent || '#1a1a1a', letterSpacing: -0.5, lineHeight: 1 }}>{v}</div>
      <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>{s}</div>
    </div>
  );
}

function ApTh({ children }) {
  return <th style={{ padding: '8px 10px', fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#64748b', textAlign: 'left', borderBottom: '1px solid #e4e7ec', whiteSpace: 'nowrap' }}>{children}</th>;
}

function ApTd({ children, bold, muted, mono, center, small }) {
  return <td style={{ padding: '8px 10px', fontSize: small ? 11 : 12, fontFamily: mono ? 'monospace' : "'Open Sans', sans-serif", color: muted ? '#64748b' : '#1a1a1a', fontWeight: bold ? 600 : 'normal', textAlign: center ? 'center' : 'left' }}>{children}</td>;
}

export default PadronMeliAdmin;
