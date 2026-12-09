// ═══════════════════════════════════════════════════════════════════════════
// CUIDADO AL CLIENTE · CASILLA PNR (paso 2 del pedido de Adriana, 09-12-2026)
//
// Réplica de la maqueta "Casilla PNR": los reclamos PNR de Mercado Libre llegan
// desde Logistic, se crean aquí y bajan como tarea a la bitácora del supervisor.
//
// Datos (bigticket-cl):
//   pnr_casos_cl        un caso por fila (lo escribe pnr-cl cada 5 min)
//   pnr_historial_cl    cada cambio de estado de Mercado Libre
//   pnr_avisos_cl       el aviso por correo ("El Biggy informó")
//   fn_cc_pnr_tareas    la tarea de la bitácora de cada caso (evidencia, cierre)
//   vw_ceco_supervisor_hoy_cl   supervisor de cada CECO según el Mantenedor
//   postventa_sla_cl    plazo del supervisor (pnr_supervisor) y de MELI (pnr_meli)
//   pnr_solicitudes_cl  "Elegir CECO y crear tarea": pnr-cl la atiende en 30 s
//
// Indicadores del periodo (quincena de MELI). Las listas de trabajo (casos por
// CECO y PNR sin comprobante) muestran todo lo abierto, sea del periodo que sea.
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect, useMemo, useCallback, Fragment } from "react";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";

const C = {
  navy: "#002E5D", navyTenue: "#eef2f8", naranja: "#FF6600", naranjaTenue: "#fdf1e6",
  rojo: "#b42318", rojoTenue: "#fdecea", verde: "#1f7a5c", verdeTenue: "#e9f3ef",
  ambar: "#b8651c", gris: "#8a94a6", grisTenue: "#f4f6f9", borde: "#e4e7ec",
  texto: "#1f2937", suave: "#475569", tenue: "#94a3b8",
};
const TZ = "America/Santiago";
const BUCKET = "pnr-pruebas-cl";
const ABIERTOS = ["WAITING_RECEIPT", "TO_BILL"];
const NOMBRE = {
  WAITING_RECEIPT: "Esperando comprobante", TO_BILL: "Con penalidad", UPLOADED_RECEIPT: "Comprobante cargado",
  ASSIGNED: "Pendiente de revisión", ON_REVIEW: "En revisión", WITHOUT_RECEIPT: "Sin comprobante cargado",
  NOT_BILLED: "Anulado", BILLED: "Enviado a facturación",
};
const CLASIF = {
  caja_vacia: "Caja vacía", entrega_tercero: "Entrega a un tercero", paquete_incompleto: "Paquete incompleto",
  paquete_danado: "Paquete dañado", paquete_extraviado: "Paquete extraviado", reclamo_proveedor: "Reclamo al proveedor", otros: "Otros",
};
// CECO válidos en las bodegas compartidas (mismo mapa que pnr-cl.cjs).
const COMPARTIDAS = {
  SRM1: ["ML_RM_SRM1", "ML_CORDILLERA", "ML_PICHILEMU", "ML_SALAMANCA"],
  SRM2: ["ML_RM_SRM2", "ML_MELIPILLA", "ML_SAN_ANTONIO"],
  SRM3: ["ML_RM_SRM3", "ML_MELIPILLA"],
  SBB1: ["ML_ARAUCO", "ML_CAÑETE"],
};

async function api(path, o = {}) {
  const r = await fetch(`${CL_URL}/rest/v1/${path}`, {
    method: o.method || "GET",
    headers: Object.assign({ apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, o.headers || {}),
    body: o.body,
  });
  const t = await r.text();
  if (!r.ok) { let m = t; try { m = JSON.parse(t).message || t; } catch (e) { /* texto */ } throw new Error(String(m).slice(0, 250)); }
  return t && t.trim() ? JSON.parse(t) : true;
}
async function urlFirmada(path) {
  const r = await fetch(`${CL_URL}/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST", headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }),
  });
  const j = await r.json().catch(() => ({}));
  return j.signedURL ? `${CL_URL}/storage/v1${j.signedURL}` : null;
}

const dinero = (v) => "$" + Math.round(Number(v) || 0).toLocaleString("es-CL");
const claveCeco = (x) => String(x || "").toUpperCase().replace(/[\s_]+/g, "");
const diaCL = (iso) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ }) : "");
const hoyCL = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const fecha = (iso) => {
  if (!iso) return "—";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}-${MESES[Number(p.month) - 1]} ${p.hour}:${p.minute}`;
};
const duracion = (ms) => {
  const min = Math.round(Math.abs(ms) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return h >= 24 ? `${h} h` : `${h} h${m ? ` ${m} min` : ""}`;
};
const enProceso = (s) => ["UPLOADED_RECEIPT", "ASSIGNED", "ON_REVIEW"].includes(s);
const cobrado = (s) => ["BILLED", "WITHOUT_RECEIPT"].includes(s);

// ── Estilos ────────────────────────────────────────────────────────────────
const tarjeta = { background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 14, padding: "16px 18px" };
const th = { textAlign: "left", fontSize: 10.5, fontWeight: 700, color: C.suave, textTransform: "uppercase", letterSpacing: .4, padding: "8px 10px", borderBottom: `1px solid ${C.borde}`, background: C.grisTenue };
const td = { padding: "10px", borderBottom: `1px solid ${C.borde}`, fontSize: 12.5, verticalAlign: "middle" };
const boton = (lleno, color = C.navy) => ({ fontSize: 12.5, fontWeight: 700, padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontFamily: "inherit",
  border: `1px solid ${color}`, background: lleno ? color : "#fff", color: lleno ? "#fff" : color });

export default function CasillaPnr({ onVistaAnterior }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [abierto, setAbierto] = useState(null);
  const [verSinCeco, setVerSinCeco] = useState(false);
  const [verHistoricos, setVerHistoricos] = useState(false);
  const [ahora, setAhora] = useState(Date.now());

  const cargar = useCallback(async () => {
    try {
      const desde = new Date(Date.now() - 60 * 864e5).toISOString();
      const [casos, hist, avisos, tareas, sups, sla, sols] = await Promise.all([
        api("pnr_casos_cl?select=case_id,fecha_caso,route_code,route_id,service_center,conductor,shipment_id,monto,sub_estado,periodo,ceco,supervisor&order=fecha_caso.desc&limit=6000"),
        api("pnr_historial_cl?select=case_id,sub_estado_desde,sub_estado_hacia,cambiado_en&order=cambiado_en.asc&limit=30000"),
        api("pnr_avisos_cl?canal=eq.correo&select=case_id,destino,enviado_en,error,ceco,supervisor,patente,origen&limit=10000"),
        api("rpc/fn_cc_pnr_tareas", { method: "POST", body: JSON.stringify({ p_desde: desde }) }).catch(() => null),
        api("vw_ceco_supervisor_hoy_cl?select=ceco,supervisor,correos,es_reemplazo"),
        api("postventa_sla_cl?origen=in.(pnr_supervisor,pnr_meli)&select=origen,sla_horas"),
        api("pnr_solicitudes_cl?estado=eq.pendiente&select=case_id,ceco,solicitado_en"),
      ]);
      const h = {}; for (const m of hist || []) (h[m.case_id] = h[m.case_id] || []).push(m);
      const av = {}; for (const a of avisos || []) av[a.case_id] = a;
      const ta = {}; for (const t of tareas || []) ta[t.case_id] = t;
      const sp = {}; for (const s of sups || []) sp[claveCeco(s.ceco)] = s;
      const pl = Object.fromEntries((sla || []).map((x) => [x.origen, Number(x.sla_horas)]));
      setDatos({ casos: casos || [], hist: h, avisos: av, tareas: ta, sinTareas: tareas === null, sups: sp,
        cecos: (sups || []).map((s) => s.ceco), slaSup: pl.pnr_supervisor || 72, slaMeli: pl.pnr_meli || 96,
        cola: Object.fromEntries((sols || []).map((s) => [s.case_id, s])) });
      setError("");
    } catch (e) { setError("No se pudieron cargar los PNR: " + e.message); }
  }, []);
  useEffect(() => { cargar(); const t = setInterval(cargar, 60000); return () => clearInterval(t); }, [cargar]);
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t); }, []);

  const periodos = useMemo(() => datos ? [...new Set(datos.casos.map((c) => c.periodo).filter(Boolean))].sort().reverse() : [], [datos]);
  useEffect(() => { if (!periodo && periodos.length) setPeriodo(periodos[0]); }, [periodos, periodo]);

  if (error && !datos) return <div style={{ ...tarjeta, color: C.rojo }}>{error}</div>;
  if (!datos) return <div style={{ ...tarjeta, color: C.suave }}>Cargando la Casilla PNR…</div>;

  const { casos, hist, avisos, tareas, sups, slaSup, slaMeli } = datos;
  const supDe = (ceco) => { const s = sups[claveCeco(ceco)]; return s && s.supervisor ? s : null; };
  const venceSup = (c) => new Date(c.fecha_caso).getTime() + slaSup * 3600000;
  const venceMeli = (c) => new Date(c.fecha_caso).getTime() + slaMeli * 3600000;
  const sinCecoCaso = (c) => !c.ceco || c.ceco === "POR CLASIFICAR" || !supDe(c.ceco);

  // Indicadores del periodo
  const per = casos.filter((c) => !periodo || c.periodo === periodo);
  const suma = (l) => l.reduce((s, c) => s + Number(c.monto || 0), 0);
  const g = {
    sinCompr: per.filter((c) => ABIERTOS.includes(c.sub_estado)),
    cargado: per.filter((c) => c.sub_estado === "UPLOADED_RECEIPT"),
    revision: per.filter((c) => ["ASSIGNED", "ON_REVIEW"].includes(c.sub_estado)),
    anulado: per.filter((c) => c.sub_estado === "NOT_BILLED"),
    facturado: per.filter((c) => c.sub_estado === "BILLED"),
    sinRespaldo: per.filter((c) => c.sub_estado === "WITHOUT_RECEIPT"),
  };
  const pendientes = [...g.sinCompr, ...g.cargado, ...g.revision];
  const cobran = [...g.facturado, ...g.sinRespaldo];
  const resueltos = g.anulado.length + cobran.length;
  const tasa = per.length ? Math.round((g.anulado.length * 100) / per.length) : 0;

  // Trabajo abierto (todos los periodos)
  const abiertos = casos.filter((c) => ABIERTOS.includes(c.sub_estado) && c.fecha_caso);
  const sinCeco = abiertos.filter(sinCecoCaso);
  const conResp = abiertos.filter((c) => !sinCecoCaso(c)).sort((a, b) => venceSup(a) - venceSup(b));
  const porCeco = {};
  for (const c of conResp) {
    const k = c.ceco; const x = porCeco[k] = porCeco[k] || { ceco: k, casos: 0, monto: 0, vencidos: 0, hoy: 0 };
    x.casos++; x.monto += Number(c.monto || 0);
    const v = venceSup(c);
    const t = tareas[c.case_id];
    const cerrada = t && t.cerrada_en;
    if (!cerrada && v < ahora) x.vencidos++; else if (!cerrada && diaCL(new Date(v).toISOString()) === hoyCL()) x.hoy++;
  }
  const filasCeco = Object.values(porCeco).sort((a, b) => b.monto - a.monto);
  const maxMonto = Math.max(1, ...filasCeco.map((x) => x.monto));

  // Movimiento de hoy
  const hoy = hoyCL();
  const nuevosHoy = casos.filter((c) => diaCL(c.fecha_caso) === hoy).length;
  const movHoy = (estado) => Object.values(hist).flat().filter((m) => m.sub_estado_hacia === estado && diaCL(m.cambiado_en) === hoy).length;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 300 }}>
          <div style={{ fontSize: 26, fontWeight: 800, color: C.navy, letterSpacing: -.3 }}>Casilla PNR</div>
          <div style={{ fontSize: 13, color: C.suave }}>Los reclamos PNR de Mercado Libre: llegan desde Logistic, se crean aquí y bajan como tarea a la bitácora del supervisor</div>
        </div>
        <label style={{ fontSize: 11.5, color: C.suave, display: "flex", flexDirection: "column", gap: 3 }}>Periodo de MELI
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value)} style={{ fontSize: 12.5, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.borde}`, fontFamily: "inherit" }}>
            {periodos.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        {onVistaAnterior && <button style={{ ...boton(false), alignSelf: "flex-end" }} onClick={onVistaAnterior}>Ver la lista anterior</button>}
      </div>
      {error && <div style={{ ...tarjeta, color: C.rojo, marginBottom: 12, padding: "10px 14px" }}>{error}</div>}
      {datos.sinTareas && (
        <div style={{ ...tarjeta, background: C.naranjaTenue, borderColor: C.naranja, color: C.ambar, marginBottom: 12, padding: "10px 14px", fontSize: 12.5 }}>
          Falta correr los SQL del paso 2 (fn_cc_pnr_tareas): sin ella no se ve el estado de la tarea ni la evidencia.
        </div>)}

      {sinCeco.length > 0 && (
        <div style={{ ...tarjeta, background: C.rojoTenue, borderColor: "#f1b5ae", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, fontSize: 13, color: C.texto }}>
            <b>{sinCeco.length} {sinCeco.length === 1 ? "caso sin CECO" : "casos sin CECO"}.</b> No se pudo asignar responsable y la tarea no se creó. Con el Mantenedor al día esto no debería ocurrir.
          </div>
          <button style={boton(true, C.rojo)} onClick={() => setVerSinCeco(!verSinCeco)}>{verSinCeco ? "Ocultar" : "Elegir CECO y crear tarea"}</button>
          {verSinCeco && <AsignarCeco casos={sinCeco} cecos={datos.cecos} supDe={supDe} cola={datos.cola} onListo={cargar} />}
        </div>)}

      <div style={{ ...tarjeta, marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: C.suave, letterSpacing: .6, marginBottom: 10 }}>CÓMO CORRE UN PNR</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          {[["1 · Se crea en Logistic", "El Brain lo trae y le asigna CECO y supervisor"],
            ["2 · Tarea en la bitácora", `Al supervisor, con su SLA de ${slaSup} h`],
            ["3 · El supervisor responde", "En su bitácora, y con el botón abre Logistic para cargar el comprobante"],
            ["4 · El Biggy sigue el estado", "Revisa en Logistic hasta que queda anulado o enviado a facturación"]].map(([t, d], i) => (
            <div key={t} style={{ background: i === 3 ? C.naranjaTenue : C.grisTenue, border: `1px solid ${i === 3 ? C.naranja : C.grisTenue}`, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.navy }}>{t}</div>
              <div style={{ fontSize: 12.5, color: C.suave }}>{d}</div>
            </div>))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 14 }}>
        <Kpi oscuro titulo="Casos PNR del periodo" valor={per.length} monto={dinero(suma(per))} />
        <Kpi destacado titulo="Pendientes de resolución" valor={pendientes.length} monto={dinero(suma(pendientes))}
          nota={`${g.sinCompr.length} sin comprobante · ${g.cargado.length} esperando a MELI · ${g.revision.length} en revisión`} />
        <Kpi titulo="Tasa de éxito" valor={`${tasa}%`} color={C.verde} monto={`${g.anulado.length} anulados de ${per.length}`}
          nota={`${dinero(suma(g.anulado))} recuperados · ${resueltos ? Math.round((g.anulado.length * 100) / resueltos) : 0}% de los ${resueltos} ya resueltos`} />
        <Kpi titulo="Se cobran a BigTicket" valor={cobran.length} color={C.rojo} monto={dinero(suma(cobran))}
          nota={`${g.facturado.length} enviados a facturación · ${g.sinRespaldo.length} sin respaldo`} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(280px, 1fr)", gap: 14, marginBottom: 14 }}>
        <div style={{ ...tarjeta, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "16px 18px 8px" }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>Casos por CECO</div>
            <div style={{ fontSize: 12.5, color: C.suave }}>Sin comprobante, con el supervisor responsable según Mantenedor</div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>CECO</th><th style={th}>Supervisor</th><th style={{ ...th, textAlign: "right" }}>Casos</th><th style={th}>Monto en riesgo</th></tr></thead>
            <tbody>
              {filasCeco.map((x) => {
                const s = supDe(x.ceco);
                return (
                  <tr key={x.ceco}>
                    <td style={{ ...td, fontWeight: 600 }}>{x.ceco}</td>
                    <td style={td}>{s ? s.supervisor : "—"}
                      {x.vencidos > 0 && <span style={{ color: C.rojo }}> · {x.vencidos} {x.vencidos === 1 ? "vencido" : "vencidos"}</span>}
                      {!x.vencidos && x.hoy > 0 && <span style={{ color: C.naranja }}> · vence hoy</span>}</td>
                    <td style={{ ...td, textAlign: "right" }}>{x.casos}</td>
                    <td style={td}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <b style={{ minWidth: 76 }}>{dinero(x.monto)}</b>
                        <div style={{ flex: 1, height: 7, background: C.grisTenue, borderRadius: 4 }}>
                          <div style={{ width: `${Math.max(2, (x.monto * 100) / maxMonto)}%`, height: 7, borderRadius: 4, background: x.vencidos ? C.rojo : x.hoy ? C.naranja : C.navy }} />
                        </div>
                      </div>
                    </td>
                  </tr>);
              })}
              {!filasCeco.length && <tr><td colSpan={4} style={{ ...td, color: C.suave }}>No hay PNR sin comprobante. ¡Todo al día!</td></tr>}
            </tbody>
          </table>
        </div>

        <div style={tarjeta}>
          <div style={{ fontSize: 18, fontWeight: 800, color: C.navy, marginBottom: 10 }}>Recorrido del reclamo</div>
          {[["1 · Falta comprobante", "Tarea abierta en la bitácora", g.sinCompr, C.texto],
            ["2 · Comprobante cargado", "Esperando a Mercado Libre", g.cargado, C.texto],
            ["3 · En revisión MELI", "", g.revision, C.texto],
            ["4a · Anulado", "", g.anulado, C.verde],
            ["4b · A facturación o sin respaldo", "", cobran, C.rojo]].map(([t, d, l, col]) => (
            <div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: `1px solid ${C.borde}` }}>
              <div><div style={{ fontSize: 13, fontWeight: 700, color: col }}>{t}</div>{d && <div style={{ fontSize: 12, color: C.suave }}>{d}</div>}</div>
              <div style={{ textAlign: "right" }}><div style={{ fontSize: 13, fontWeight: 700 }}>{l.length}</div><div style={{ fontSize: 12, color: C.suave }}>{dinero(suma(l))}</div></div>
            </div>))}
          <div style={{ fontSize: 12, color: C.suave, marginTop: 10 }}>
            Hoy: {nuevosHoy} {nuevosHoy === 1 ? "caso nuevo" : "casos nuevos"} · {movHoy("UPLOADED_RECEIPT")} con comprobante cargado · {movHoy("NOT_BILLED")} anulados.
          </div>
        </div>
      </div>

      <div style={{ ...tarjeta, padding: 0, overflow: "hidden", marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "16px 18px 8px", flexWrap: "wrap" }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>PNR sin comprobante</div>
          <div style={{ fontSize: 12.5, color: C.suave }}>{conResp.length} casos · haz clic en un PNR para ver su historial</div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
            <thead><tr>
              <th style={th}>Caso</th><th style={th}>Conductor</th><th style={th}>CECO · Supervisor</th><th style={th}>Tarea en bitácora</th>
              <th style={th}>Plazo supervisor ({slaSup} h)</th><th style={th}>Plazo MELI</th><th style={{ ...th, textAlign: "right" }}>Monto</th>
            </tr></thead>
            <tbody>
              {conResp.map((c) => {
                const t = tareas[c.case_id];
                const v = venceSup(c), quedaMs = v - ahora;
                const frac = Math.min(1, Math.max(0, (ahora - new Date(c.fecha_caso).getTime()) / (slaSup * 3600000)));
                const cerrada = t && t.cerrada_en;
                const color = cerrada ? C.gris : quedaMs <= 0 ? C.rojo : quedaMs < 12 * 3600000 ? C.naranja : C.navy;
                const s = supDe(c.ceco);
                const esta = abierto === c.case_id;
                return (
                  <Fragment key={c.case_id}>
                    <tr style={{ cursor: "pointer", background: esta ? C.navyTenue : undefined }} onClick={() => setAbierto(esta ? null : c.case_id)}>
                      <td style={td}><span style={{ color: C.navy, fontWeight: 700, textDecoration: "underline" }}>PNR {c.case_id}</span>
                        <div style={{ fontSize: 11.5, color: C.suave }}>Ruta {c.route_code || "—"} · {c.service_center || "—"}</div></td>
                      <td style={td}>{c.conductor || "—"}</td>
                      <td style={td}><b>{c.ceco}</b><div style={{ fontSize: 11.5, color: C.suave }}>{s ? s.supervisor : "—"}</div></td>
                      <td style={td}><EstadoTarea t={t} c={c} /></td>
                      <td style={{ ...td, minWidth: 170 }}>
                        <div style={{ height: 7, background: C.grisTenue, borderRadius: 4, marginBottom: 5 }}>
                          <div style={{ width: `${Math.max(3, frac * 100)}%`, height: 7, borderRadius: 4, background: color }} />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color }}>
                          {cerrada ? "Tarea cerrada" : quedaMs <= 0 ? `Vencido hace ${duracion(quedaMs)}` : `Quedan ${duracion(quedaMs)}`}</span>
                      </td>
                      <td style={{ ...td, color: C.suave }}>{venceMeli(c) <= ahora ? <span style={{ color: C.rojo }}>vencido</span> : `en ${duracion(venceMeli(c) - ahora)}`}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{dinero(c.monto)}</td>
                    </tr>
                    {esta && <tr><td colSpan={7} style={{ padding: 0 }}><Historial c={c} t={t} aviso={avisos[c.case_id]} movs={hist[c.case_id] || []} sup={s} ahora={ahora} venceSup={v} venceMeli={venceMeli(c)} /></td></tr>}
                  </Fragment>);
              })}
              {!conResp.length && <tr><td colSpan={7} style={{ ...td, color: C.suave }}>No hay PNR sin comprobante.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div style={tarjeta}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>PNR históricos</div>
            <div style={{ fontSize: 12.5, color: C.suave }}>Todos los PNR creados, abiertos y cerrados · {per.filter((c) => !ABIERTOS.includes(c.sub_estado) && !enProceso(c.sub_estado)).length} cerrados en este periodo</div>
          </div>
          <button style={boton(true)} onClick={() => setVerHistoricos(!verHistoricos)}>{verHistoricos ? "Ocultar históricos" : "Abrir históricos"}</button>
        </div>
        {verHistoricos && <Historicos casos={casos} tareas={tareas} avisos={avisos} hist={hist} supDe={supDe} ahora={ahora} venceSup={venceSup} venceMeli={venceMeli} />}
      </div>
    </div>
  );
}

function Kpi({ titulo, valor, monto, nota, color, oscuro, destacado }) {
  return (
    <div style={{ ...tarjeta, background: oscuro ? C.navy : "#fff", borderColor: destacado ? C.naranja : C.borde, borderWidth: destacado ? 2 : 1 }}>
      <div style={{ fontSize: 12.5, color: oscuro ? "#dbe4f0" : C.suave }}>{titulo}</div>
      <div style={{ fontSize: 38, fontWeight: 800, lineHeight: 1.1, color: oscuro ? "#fff" : color || C.texto }}>{valor}</div>
      {monto && <div style={{ fontSize: 17, fontWeight: 800, color: oscuro ? "#fff" : C.texto }}>{monto}</div>}
      {nota && <div style={{ fontSize: 11.5, color: C.suave, marginTop: 4 }}>{nota}</div>}
    </div>
  );
}

function EstadoTarea({ t, c }) {
  const pen = c.sub_estado === "TO_BILL" ? " · con penalidad" : "";
  if (!t) return <span style={{ color: C.rojo, fontWeight: 600 }}>Sin tarea{pen}</span>;
  const txt = t.estado === "completada" ? ["Cargado en Logistic", C.navy]
    : t.estado === "sin_pruebas" ? ["Informado sin pruebas", C.ambar]
    : t.estado === "cerrada_vencida" ? ["Cerrada vencida", C.gris]
    : t.estado === "aprobada" ? ["Aprobada", C.verde]
    : ["Sin respuesta", C.naranja];
  return (
    <div><span style={{ color: txt[1], fontWeight: 600 }}>{txt[0]}{pen}</span>
      <div style={{ fontSize: 11.5, color: C.suave }}>Creada {fecha(t.creada_en)}{(t.fotos || []).length ? ` · ${(t.fotos || []).length} foto(s)` : ""}</div></div>
  );
}

// ── Historial de un PNR: los 5 pasos de la maqueta + cada cambio de estado ──
function Historial({ c, t, aviso, movs, sup, ahora, venceSup, venceMeli }) {
  const [fotos, setFotos] = useState([]);
  useEffect(() => {
    let vivo = true;
    Promise.all(((t && t.fotos) || []).map((p) => urlFirmada(p).then((u) => ({ p, u })))).then((l) => vivo && setFotos(l));
    return () => { vivo = false; };
  }, [t]);
  const abierto = ABIERTOS.includes(c.sub_estado);
  const cargoLogistic = (t && t.estado === "completada") || enProceso(c.sub_estado) || c.sub_estado === "NOT_BILLED" || c.sub_estado === "BILLED";
  const final = ["NOT_BILLED", "BILLED", "WITHOUT_RECEIPT"].includes(c.sub_estado);
  const pasos = [
    ["Se creó el caso", `${fecha(c.fecha_caso)} · llegó desde Logistic`, true],
    ["El Biggy informó", aviso && aviso.enviado_en
      ? `${fecha(aviso.enviado_en)} · correo a ${aviso.destino || "postventa"}${t ? ` y tarea a ${sup ? sup.supervisor : c.ceco}` : ""}`
      : aviso && aviso.destino === "sin_ceco" ? "No se informó: el caso no tenía CECO" : t ? `Tarea creada ${fecha(t.creada_en)} a ${sup ? sup.supervisor : c.ceco} · sin correo registrado` : "Todavía no se informa", !!(aviso && aviso.enviado_en) || !!t],
    ["Evidencia", t && ((t.fotos || []).length || t.clasificacion)
      ? `${CLASIF[t.clasificacion] || t.clasificacion || "Sin clasificar"}${t.clasificacion_nota ? ` (${t.clasificacion_nota})` : ""} · ${(t.fotos || []).length} foto(s)${t.comentario ? ` · «${t.comentario}»` : ""}${t.completada_por ? ` · ${t.completada_por} ${fecha(t.completada_en)}` : ""}`
      : t && t.estado === "sin_pruebas" ? "El supervisor informó que no hay pruebas" : "Aún no hay evidencia cargada en la bitácora", !!(t && ((t.fotos || []).length || t.estado === "sin_pruebas"))],
    ["Carga en Logistic", cargoLogistic ? (ABIERTOS.includes(c.sub_estado)
        ? `El supervisor avisó que lo cargó ${fecha(t.completada_en)} · Mercado Libre todavía muestra «${NOMBRE[c.sub_estado]}»`
        : `${NOMBRE[c.sub_estado] || c.sub_estado}${t && t.completada_en ? ` · el supervisor avisó ${fecha(t.completada_en)}` : ""}`)
      : abierto ? (venceSup > ahora ? `Sin comprobante · quedan ${duracion(venceSup - ahora)}` : `Sin comprobante · venció hace ${duracion(venceSup - ahora)}`) : NOMBRE[c.sub_estado] || "—", cargoLogistic],
    ["Resultado de Mercado Libre", final ? NOMBRE[c.sub_estado] : venceMeli > ahora ? `Plazo final en ${duracion(venceMeli - ahora)}` : "Plazo de MELI vencido", final],
  ];
  return (
    <div style={{ background: C.grisTenue, padding: "14px 18px", borderBottom: `1px solid ${C.borde}` }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 10 }}>Historial del PNR {c.case_id}</div>
      <div style={{ display: "grid", gap: 8 }}>
        {pasos.map(([tit, det, hecho], i) => (
          <div key={tit} style={{ display: "grid", gridTemplateColumns: "26px 1fr auto", gap: 10, alignItems: "center", background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 10, padding: "8px 12px" }}>
            <span style={{ width: 24, height: 24, borderRadius: 12, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800,
              background: hecho ? C.verde : C.grisTenue, color: hecho ? "#fff" : C.suave }}>{i + 1}</span>
            <div><div style={{ fontSize: 13, fontWeight: 700 }}>{tit}</div><div style={{ fontSize: 12, color: C.suave }}>{det}</div></div>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: hecho ? C.verde : C.ambar }}>{hecho ? "Hecho" : "Pendiente"}</span>
          </div>))}
      </div>
      {fotos.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {fotos.map((f) => f.u
            ? <a key={f.p} href={f.u} target="_blank" rel="noreferrer"><img src={f.u} alt="evidencia" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.borde}` }} /></a>
            : <span key={f.p} style={{ fontSize: 11.5, color: C.rojo }}>No se pudo abrir {f.p.split("/").pop()}</span>)}
        </div>)}
      {t && t.estado === "cerrada_vencida" && (
        <div style={{ marginTop: 10, fontSize: 12.5, background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 10, padding: "8px 12px" }}>
          <b>Tarea vencida cerrada por el supervisor</b> · {fecha(t.cerrada_en)} · {t.cierre_por || "—"} · motivo: <b>{t.cierre_motivo || "—"}</b>{t.cierre_nota ? ` · «${t.cierre_nota}»` : ""}
        </div>)}
      {movs.length > 0 && (
        <div style={{ marginTop: 10, fontSize: 12, color: C.suave }}>
          <b style={{ color: C.texto }}>Estados en Mercado Libre:</b>{" "}
          {movs.map((m) => `${fecha(m.cambiado_en)} ${NOMBRE[m.sub_estado_hacia] || m.sub_estado_hacia}`).join(" → ")}
        </div>)}
      <a href={`https://envios.adminml.com/logistics/case-center/cases/${c.case_id}`} target="_blank" rel="noreferrer"
        style={{ display: "inline-block", marginTop: 10, fontSize: 12.5, fontWeight: 700, color: C.navy }}>Abrir el caso en Logistic ↗</a>
    </div>
  );
}

// ── Elegir CECO y crear tarea ──────────────────────────────────────────────
// Deja la solicitud en pnr_solicitudes_cl; pnr-cl la atiende en 30 s: fija el
// CECO del caso (y con él la tarea), envía el correo si no salió y recuerda la
// elección para la patente y el conductor.
function AsignarCeco({ casos, cecos, supDe, cola, onListo }) {
  const [eleccion, setEleccion] = useState({});
  const [msg, setMsg] = useState("");
  const pedir = async (c) => {
    const ceco = eleccion[c.case_id];
    if (!ceco) { setMsg("Elige un CECO."); return; }
    try {
      await api("pnr_solicitudes_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ case_id: c.case_id, solicitado_por: "Casilla PNR", ceco, recordar: true }) });
      setMsg(`✓ ${c.case_id} → ${ceco}: en 1 minuto queda con su supervisor y su tarea.`); onListo();
    } catch (e) { setMsg("No se pudo pedir: " + e.message); }
  };
  return (
    <div style={{ width: "100%", background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 10, padding: 10 }}>
      {msg && <div style={{ fontSize: 12.5, marginBottom: 8, color: msg.startsWith("✓") ? C.verde : C.rojo, fontWeight: 600 }}>{msg}</div>}
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={th}>Caso</th><th style={th}>SC · conductor</th><th style={th}>Por qué</th><th style={th}>CECO</th><th style={th}></th></tr></thead>
        <tbody>{casos.map((c) => {
          const opciones = COMPARTIDAS[c.service_center] || cecos.filter((x) => /^ML_/.test(x));
          const enCola = cola[c.case_id];
          return (
            <tr key={c.case_id}>
              <td style={td}><b>{c.case_id}</b><div style={{ fontSize: 11.5, color: C.suave }}>{dinero(c.monto)}</div></td>
              <td style={td}>{c.service_center || "—"}<div style={{ fontSize: 11.5, color: C.suave }}>{c.conductor || "—"}</div></td>
              <td style={{ ...td, fontSize: 12 }}>{!c.ceco || c.ceco === "POR CLASIFICAR" ? "No se pudo resolver el CECO" : `${c.ceco} no tiene supervisor en el Mantenedor`}</td>
              <td style={td}>{enCola ? <span style={{ color: C.ambar, fontWeight: 600 }}>Pedido: {enCola.ceco}, en proceso…</span> : (
                <select value={eleccion[c.case_id] || ""} onChange={(e) => setEleccion({ ...eleccion, [c.case_id]: e.target.value })}
                  style={{ fontSize: 12.5, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.borde}`, fontFamily: "inherit" }}>
                  <option value="">— Elegir —</option>
                  {opciones.map((x) => { const s = supDe(x); return <option key={x} value={x}>{x}{s ? ` · ${s.supervisor}` : " · sin supervisor"}</option>; })}
                </select>)}</td>
              <td style={td}>{!enCola && <button style={boton(true)} onClick={() => pedir(c)}>Crear tarea</button>}</td>
            </tr>);
        })}</tbody>
      </table>
      <div style={{ fontSize: 11.5, color: C.suave, marginTop: 6 }}>
        Si el CECO existe pero no tiene supervisor, asígnalo en el Mantenedor (Supervisores, CECO y reemplazos): el caso queda con su tarea apenas se guarde.
      </div>
    </div>
  );
}

// ── PNR históricos ─────────────────────────────────────────────────────────
function Historicos({ casos, tareas, avisos, hist, supDe, ahora, venceSup, venceMeli }) {
  const [f, setF] = useState({ desde: "", hasta: "", estado: "todos", ceco: "todos", q: "" });
  const [abierto, setAbierto] = useState(null);
  const cecos = [...new Set(casos.map((c) => c.ceco).filter(Boolean))].sort();
  const lista = casos.filter((c) => {
    const d = diaCL(c.fecha_caso);
    if (f.desde && d < f.desde) return false;
    if (f.hasta && d > f.hasta) return false;
    if (f.estado === "anulado" && c.sub_estado !== "NOT_BILLED") return false;
    if (f.estado === "facturado" && c.sub_estado !== "BILLED") return false;
    if (f.estado === "sin_respaldo" && c.sub_estado !== "WITHOUT_RECEIPT") return false;
    if (f.estado === "abiertos" && !(ABIERTOS.includes(c.sub_estado) || enProceso(c.sub_estado))) return false;
    if (f.ceco !== "todos" && c.ceco !== f.ceco) return false;
    const q = f.q.trim().toLowerCase();
    if (q && ![c.case_id, c.conductor, c.route_code, c.shipment_id, (avisos[c.case_id] || {}).patente].some((v) => String(v || "").toLowerCase().includes(q))) return false;
    return true;
  });
  const exportar = () => {
    const cab = ["Caso", "Fecha", "SC", "Ruta", "Conductor", "CECO", "Supervisor", "Patente", "El Biggy informó", "Estado", "Tarea", "Clasificación", "Fotos", "Monto"];
    const filas = lista.map((c) => {
      const a = avisos[c.case_id] || {}, t = tareas[c.case_id] || {}, s = supDe(c.ceco);
      return [c.case_id, fecha(c.fecha_caso), c.service_center, c.route_code, c.conductor, c.ceco, s ? s.supervisor : c.supervisor, a.patente,
        a.enviado_en ? fecha(a.enviado_en) : "", NOMBRE[c.sub_estado] || c.sub_estado, t.estado || "", CLASIF[t.clasificacion] || t.clasificacion || "",
        (t.fotos || []).length || "", Math.round(Number(c.monto || 0))];
    });
    const csv = "﻿" + [cab, ...filas].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `pnr_historicos_${hoyCL()}.csv`; a.click();
  };
  const inp = { fontSize: 12.5, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.borde}`, fontFamily: "inherit" };
  const lbl = { fontSize: 11, color: C.suave, display: "flex", flexDirection: "column", gap: 3 };
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
        <label style={lbl}>Desde<input type="date" style={inp} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></label>
        <label style={lbl}>Hasta<input type="date" style={inp} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></label>
        <label style={lbl}>Estado<select style={inp} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}>
          <option value="todos">Todos</option><option value="anulado">Anulado</option><option value="facturado">Enviado a facturación</option>
          <option value="sin_respaldo">Sin respaldo</option><option value="abiertos">Abiertos</option></select></label>
        <label style={lbl}>CECO<select style={inp} value={f.ceco} onChange={(e) => setF({ ...f, ceco: e.target.value })}>
          <option value="todos">Todos</option>{cecos.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label style={{ ...lbl, flex: "1 1 200px" }}>Buscar<input style={inp} placeholder="Caso, conductor, ruta, envío o patente" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        <button style={boton(false)} onClick={exportar}>Exportar</button>
      </div>
      <div style={{ fontSize: 12, color: C.suave, marginBottom: 6 }}>{lista.length} casos{lista.length > 300 ? " · se muestran los 300 más recientes; Exportar trae todos" : ""}</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 800 }}>
          <thead><tr><th style={th}>Caso</th><th style={th}>CECO · Supervisor</th><th style={th}>Patente</th><th style={th}>El Biggy informó</th><th style={th}>Estado</th><th style={{ ...th, textAlign: "right" }}>Monto</th></tr></thead>
          <tbody>{lista.slice(0, 300).map((c) => {
            const a = avisos[c.case_id] || {}, s = supDe(c.ceco), esta = abierto === c.case_id;
            const col = c.sub_estado === "NOT_BILLED" ? C.verde : cobrado(c.sub_estado) ? C.rojo : C.navy;
            return (
              <Fragment key={c.case_id}>
                <tr style={{ cursor: "pointer", background: esta ? C.navyTenue : undefined }} onClick={() => setAbierto(esta ? null : c.case_id)}>
                  <td style={td}><span style={{ color: C.navy, fontWeight: 700, textDecoration: "underline" }}>PNR {c.case_id}</span><div style={{ fontSize: 11.5, color: C.suave }}>SC {c.service_center || "—"} · {fecha(c.fecha_caso)}</div></td>
                  <td style={td}><b>{c.ceco || "—"}</b><div style={{ fontSize: 11.5, color: C.suave }}>{s ? s.supervisor : c.supervisor || "—"}</div></td>
                  <td style={td}>{a.patente || "—"}</td>
                  <td style={td}>{a.enviado_en ? fecha(a.enviado_en) : "—"}</td>
                  <td style={{ ...td, color: col, fontWeight: 600 }}>{NOMBRE[c.sub_estado] || c.sub_estado}</td>
                  <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{dinero(c.monto)}</td>
                </tr>
                {esta && <tr><td colSpan={6} style={{ padding: 0 }}><Historial c={c} t={tareas[c.case_id]} aviso={avisos[c.case_id]} movs={hist[c.case_id] || []} sup={s} ahora={ahora} venceSup={venceSup(c)} venceMeli={venceMeli(c)} /></td></tr>}
              </Fragment>);
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
