// ═══════════════════════════════════════════════════════════════════════════
// ACEPTACIÓN DE RUTAS · CHILE  (módulo propio del Brain)
// Por SC y por día de ruta: rutas totales, aceptadas, rechazadas, canceladas y
// pendientes, y si el SC cumplió con aceptar todo antes de las 20:30 del día
// anterior (regla de Bigticket; MELI da 24 h).
//
// Fuentes en bigticket-cl (las llena el vigilante aceptacion-cl del VPS de Chile,
// que lee los pedidos de MELI cada 5 minutos):
//   • vw_aceptacion_sc_dia   → una fila por SC y día de ruta, con el corte de las 20:30
//   • cl_aceptacion_avisos   → correos enviados por rutas sin aceptar después del corte
//   • cl_aceptacion_fotos    → foto por SC cada 5 minutos de las rutas de mañana (avance)
//   • cl_aceptacion_hitos    → fotos fijas a las 14:00, 15:00, 17:30 y 20:30
//   • cl_aceptacion_sc + vw_supervisor_ceco → nombre del SC, CECO y supervisor
//
// Regla de cumplimiento: un SC cumple si todas las rutas que MELI ofreció antes
// del corte quedaron aceptadas a esa hora. Las canceladas por MELI no cuentan;
// una rechazada cuenta como no aceptada. Las rutas aceptadas antes de que
// existiera el vigilante (4-nov-2026) no tienen hora: quedan como "Sin dato".
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect, useMemo } from "react";

const NAVY = "#1a3a6b";
const VERDE = "#0d8043";
const ROJO = "#b42318";
const AMBAR = "#a16207";
const AZUL = "#2563eb";
const GRIS = "#8a94a6";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";
const PAGINA_MELI = "https://envios.adminml.com/logistics/travel-requests/last-mile";

async function api(path) {
  const r = await fetch(`${CL_URL}/rest/v1/${path}`, { headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}` } });
  if (!r.ok) throw new Error(`La consulta falló (HTTP ${r.status}). ${(await r.text()).slice(0, 250)}`);
  return r.json();
}

// ── Fechas y horas en Chile ─────────────────────────────────────────────────
const TZ = "America/Santiago";
const hoyChile = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const sumarDias = (iso, d) => { const t = new Date(iso + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const diaTexto = (f) => `${DIAS[new Date(f + "T12:00:00Z").getUTCDay()]} ${f.slice(8, 10)}/${f.slice(5, 7)}`;
const diaCorto = (f) => `${DIAS_CORTOS[new Date(f + "T12:00:00Z").getUTCDay()]} ${f.slice(8, 10)}/${f.slice(5, 7)}`;
const hora = (ts) => {
  if (!ts) return "—";
  try { return new Intl.DateTimeFormat("es-CL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts)); }
  catch (e) { return "—"; }
};
const fechaHora = (ts) => {
  if (!ts) return "—";
  try { return new Intl.DateTimeFormat("es-CL", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts)); }
  catch (e) { return "—"; }
};
const duracion = (ms) => {
  const min = Math.max(0, Math.round(ms / 60000)), h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};
const n = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));

// ── Estado de cumplimiento de un SC en un día ───────────────────────────────
const ESTADOS = {
  en_plazo:  { rotulo: "En plazo",   color: AZUL,  fondo: "#eaf1ff" },
  cumple:    { rotulo: "Cumplió",    color: VERDE, fondo: "#e7f6ee" },
  no_cumple: { rotulo: "No cumplió", color: ROJO,  fondo: "#fdecec" },
  sin_dato:  { rotulo: "Sin dato",   color: GRIS,  fondo: "#f1f5f9" },
};
function estadoDe(f, ahora) {
  if (!f.corte || ahora < new Date(f.corte).getTime()) return "en_plazo";
  if (n(f.sin_aceptar_al_corte) > 0) return "no_cumple";
  if (n(f.sin_hora) > 0) return "sin_dato";
  return "cumple";
}

function Etiqueta({ estado, extra }) {
  const e = ESTADOS[estado];
  return (
    <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 10, fontSize: 11, fontWeight: 700,
                   color: e.color, background: e.fondo, whiteSpace: "nowrap" }}>
      {e.rotulo}{extra ? ` · ${extra}` : ""}
    </span>
  );
}

// Dos líneas en una celda: el dato principal y una nota chica debajo
function Celda({ principal, nota, colorNota }) {
  return (
    <div style={{ lineHeight: 1.3 }}>
      <div>{principal}</div>
      {nota && <div style={{ fontSize: 11, color: colorNota || "#8a94a6", marginTop: 2 }}>{nota}</div>}
    </div>
  );
}

// Lo que pasó con las rutas que MELI publicó antes del corte, en palabras
function detalleCumplimiento(f, ahora) {
  const tarde = n(f.aceptadas_tarde);
  const siguen = Math.max(0, n(f.sin_aceptar_al_corte) - tarde);
  if (f.estado === "en_plazo") {
    const falta = f.corte ? duracion(new Date(f.corte).getTime() - ahora) : "";
    return n(f.pendientes) ? [`${n(f.pendientes)} por aceptar · quedan ${falta}`, AMBAR] : ["todo aceptado", VERDE];
  }
  if (f.estado === "cumple") return ["todo aceptado antes de las 20:30", VERDE];
  if (f.estado === "sin_dato") return ["aceptadas antes de que existiera el registro", GRIS];
  const partes = [];
  if (n(f.aceptadas_a_tiempo)) partes.push(`${n(f.aceptadas_a_tiempo)} a tiempo`);
  if (tarde) partes.push(`${tarde} aceptadas tarde`);
  if (siguen) partes.push(`${siguen} siguen sin aceptar`);
  return [partes.join(" · "), ROJO];
}

function Tarjeta({ titulo, valor, color, sub }) {
  return (
    <div style={{ background: "#fff", border: "0.5px solid #e4e7ec", borderRadius: 12, padding: "12px 16px", minWidth: 130, flex: 1 }}>
      <div style={{ fontSize: 11.5, color: "#667085", fontWeight: 600 }}>{titulo}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: color || NAVY, marginTop: 2 }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: "#8a94a6", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function descargarCSV(nombre, filas, columnas) {
  if (!filas.length) return;
  const esc = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cuerpo = [columnas.map((c) => esc(c.titulo)).join(";"), ...filas.map((f) => columnas.map((c) => esc(c.valor(f))).join(";"))].join("\r\n");
  const blob = new Blob(["\uFEFF" + cuerpo], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${nombre}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const th = { padding: "8px 10px", fontSize: 11.5, fontWeight: 700, color: "#475467", textAlign: "center", borderBottom: "1px solid #e4e7ec", whiteSpace: "nowrap", background: "#f8f9fb" };
const td = { padding: "8px 10px", fontSize: 13, textAlign: "center", borderBottom: "0.5px solid #eef0f3", whiteSpace: "nowrap" };
const DIAS_HISTORIAL = 14;

// ═══════════════════════════════════════════════════════════════════════════
// AVANCE DE LA ACEPTACIÓN (para gerencia)
// Vista 1 · Cada 5 minutos: la foto que elijas del día (por defecto la última), con la curva de cada SC.
// Vista 2 · Por hito: 14:00, 15:00, 17:30 y 20:30, con un selector y la diferencia contra el hito anterior.
// Por SC o por supervisor: rutas ofrecidas, aceptadas, no aceptadas y % de aceptación.
// Ofrecidas = totales − canceladas por MELI · No aceptadas = pendientes + rechazadas.
// ═══════════════════════════════════════════════════════════════════════════
const HITOS = ["14:00", "15:00", "17:30", "20:30"];
const normCeco = (c) => String(c || "").trim().toUpperCase().replace(/\s+/g, "_");
const pctTexto = (p) => (p === null ? "—" : `${Math.round(p * 100)} %`);
const colorPct = (p) => (p === null ? GRIS : p >= 1 ? VERDE : p >= 0.8 ? AMBAR : ROJO);

function medir(f) {
  const ofrecidas = Math.max(0, n(f.totales) - n(f.canceladas));
  const aceptadas = n(f.aceptadas);
  return { ofrecidas, aceptadas, noAceptadas: Math.max(0, ofrecidas - aceptadas), pct: ofrecidas ? aceptadas / ofrecidas : null };
}

async function apiTodo(path) {     // PostgREST entrega 1.000 filas por consulta: se pide por páginas
  const out = [];
  for (let off = 0; ; off += 1000) {
    const d = await api(`${path}&limit=1000&offset=${off}`);
    out.push(...(d || []));
    if (!d || d.length < 1000) break;
  }
  return out;
}

function Curva({ puntos }) {        // puntos: % de 0 a 1 en orden de tiempo
  const v = puntos.filter((x) => x !== null);
  if (v.length < 2) return <span style={{ color: "#d0d5dd" }}>—</span>;
  const W = 120, H = 26;
  const pts = v.map((p, i) => `${(i / (v.length - 1)) * W},${H - 2 - p * (H - 4)}`).join(" ");
  return (
    <svg width={W} height={H} style={{ display: "block", margin: "0 auto" }}>
      <line x1="0" x2={W} y1="2" y2="2" stroke="#e4e7ec" strokeDasharray="2 3" />
      <polyline points={pts} fill="none" stroke={colorPct(v[v.length - 1])} strokeWidth="1.8" />
    </svg>
  );
}

function Barra({ p }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center" }}>
      <div style={{ width: 70, height: 6, borderRadius: 3, background: "#eef0f3", overflow: "hidden" }}>
        <div style={{ width: `${Math.round((p || 0) * 100)}%`, height: "100%", background: colorPct(p) }} />
      </div>
      <b style={{ color: colorPct(p), minWidth: 40, textAlign: "right" }}>{pctTexto(p)}</b>
    </div>
  );
}

function TablaAvance({ filas, agrupar, curvas, anterior, etiquetaAnterior }) {
  // filas: [{ facility_id, nombre, supervisor, ofrecidas, aceptadas, noAceptadas, pct }]
  const grupos = useMemo(() => {
    if (agrupar === "sc") return filas.map((f) => ({ ...f, clave: f.facility_id }));
    const m = new Map();
    for (const f of filas) {
      const k = f.supervisor || "Sin supervisor";
      const g = m.get(k) || { clave: k, supervisor: k, scs: [], ofrecidas: 0, aceptadas: 0 };
      g.scs.push(f.nombre || f.facility_id); g.ofrecidas += f.ofrecidas; g.aceptadas += f.aceptadas; m.set(k, g);
    }
    return [...m.values()].map((g) => ({ ...g, noAceptadas: g.ofrecidas - g.aceptadas, pct: g.ofrecidas ? g.aceptadas / g.ofrecidas : null }));
  }, [filas, agrupar]);
  const orden = [...grupos].sort((a, b) => (a.pct ?? 2) - (b.pct ?? 2) || b.noAceptadas - a.noAceptadas);
  const tot = filas.reduce((t, f) => ({ o: t.o + f.ofrecidas, a: t.a + f.aceptadas }), { o: 0, a: 0 });
  const totAnt = anterior ? [...anterior.values()].reduce((t, f) => t + f.aceptadas, 0) : null;
  const antDe = (g) => {
    if (!anterior) return null;
    if (agrupar === "sc") return anterior.get(g.facility_id)?.aceptadas ?? null;
    return filas.filter((f) => (f.supervisor || "Sin supervisor") === g.clave).reduce((t, f) => t + (anterior.get(f.facility_id)?.aceptadas || 0), 0);
  };
  const delta = (ahoraN, antes) => (antes === null || antes === undefined ? "—" : ahoraN - antes > 0 ? <span style={{ color: VERDE }}>+{ahoraN - antes}</span> : <span style={{ color: "#98a2b3" }}>{ahoraN - antes}</span>);
  const cols = 5 + (agrupar === "sc" ? 1 : 0) + (curvas ? 1 : 0) + (anterior ? 1 : 0);
  return (
    <div style={{ background: "#fff", border: "0.5px solid #e4e7ec", borderRadius: 12, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>{agrupar === "sc" ? "SC" : "Supervisor"}</th>
            {agrupar === "sc" && <th style={{ ...th, textAlign: "left" }}>Supervisor</th>}
            <th style={th}>Rutas ofrecidas</th><th style={th}>Aceptadas</th><th style={th}>No aceptadas</th><th style={th}>% aceptación</th>
            {anterior && <th style={th}>Aceptadas desde {etiquetaAnterior}</th>}
            {curvas && <th style={th}>Avance del día</th>}
          </tr>
        </thead>
        <tbody>
          {!orden.length && <tr><td style={{ ...td, color: GRIS }} colSpan={cols}>No hay fotos para este momento.</td></tr>}
          {orden.map((g) => (
            <tr key={g.clave}>
              <td style={{ ...td, textAlign: "left" }}>
                {agrupar === "sc"
                  ? <><b style={{ color: NAVY }}>{g.nombre || g.facility_id}</b> <span style={{ color: GRIS, fontSize: 11.5 }}>({g.facility_id})</span></>
                  : <><b style={{ color: NAVY }}>{g.supervisor}</b><div style={{ fontSize: 11, color: GRIS, whiteSpace: "normal" }}>{g.scs.join(" · ")}</div></>}
              </td>
              {agrupar === "sc" && <td style={{ ...td, textAlign: "left", color: "#475467" }}>{g.supervisor || "—"}</td>}
              <td style={{ ...td, fontWeight: 700 }}>{g.ofrecidas}</td>
              <td style={{ ...td, color: VERDE, fontWeight: 600 }}>{g.aceptadas}</td>
              <td style={{ ...td, color: g.noAceptadas ? ROJO : "#98a2b3", fontWeight: g.noAceptadas ? 700 : 400 }}>{g.noAceptadas}</td>
              <td style={td}><Barra p={g.pct} /></td>
              {anterior && <td style={td}>{delta(g.aceptadas, antDe(g))}</td>}
              {curvas && <td style={td}>{agrupar === "sc" ? <Curva puntos={curvas.get(g.facility_id) || []} /> : <span style={{ color: "#d0d5dd" }}>—</span>}</td>}
            </tr>
          ))}
          {orden.length > 0 && (
            <tr style={{ background: "#f8f9fb" }}>
              <td style={{ ...td, textAlign: "left", fontWeight: 800, color: NAVY }}>Total Chile</td>
              {agrupar === "sc" && <td style={td} />}
              <td style={{ ...td, fontWeight: 800 }}>{tot.o}</td>
              <td style={{ ...td, fontWeight: 800, color: VERDE }}>{tot.a}</td>
              <td style={{ ...td, fontWeight: 800, color: tot.o - tot.a ? ROJO : "#98a2b3" }}>{tot.o - tot.a}</td>
              <td style={td}><Barra p={tot.o ? tot.a / tot.o : null} /></td>
              {anterior && <td style={{ ...td, fontWeight: 700 }}>{delta(tot.a, totAnt)}</td>}
              {curvas && <td style={td} />}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function AvanceAceptacion({ fecha }) {
  const [fotos, setFotos] = useState([]);
  const [hitos, setHitos] = useState([]);
  const [superDe, setSuperDe] = useState(new Map());
  const [vista, setVista] = useState("5min");
  const [agrupar, setAgrupar] = useState("sc");
  const [momento, setMomento] = useState(null);   // índice de la foto elegida; null = la última
  const [hito, setHito] = useState(null);
  const [error, setError] = useState("");

  const cargar = async () => {
    try {
      const [fo, hi, scs, sup] = await Promise.all([
        apiTodo(`cl_aceptacion_fotos?select=tomada_at,facility_id,nombre,totales,aceptadas,canceladas&fecha_ruta=eq.${fecha}&order=tomada_at`),
        api(`cl_aceptacion_hitos?select=tipo,tomada_at,facility_id,nombre,totales,aceptadas,canceladas&fecha_ruta=eq.${fecha}`),
        api(`cl_aceptacion_sc?select=facility_id,ceco`),
        api(`vw_supervisor_ceco?select=ceco,supervisor`),
      ]);
      const porCeco = new Map((sup || []).map((r) => [normCeco(r.ceco), r.supervisor]));
      setSuperDe(new Map((scs || []).map((r) => [r.facility_id, porCeco.get(normCeco(r.ceco)) || null])));
      setFotos(fo || []); setHitos(hi || []); setError("");
    } catch (e) { setError(e.message || String(e)); }
  };
  useEffect(() => { setMomento(null); setHito(null); cargar(); const t = setInterval(cargar, 60000); return () => clearInterval(t); }, [fecha]);   // eslint-disable-line react-hooks/exhaustive-deps

  const conMedida = (f) => ({ facility_id: f.facility_id, nombre: f.nombre, supervisor: superDe.get(f.facility_id) || null, ...medir(f) });

  // Vista 1: fotos agrupadas por momento
  const tiempos = useMemo(() => [...new Set(fotos.map((f) => f.tomada_at))].sort(), [fotos]);
  const idx = momento === null ? tiempos.length - 1 : Math.min(momento, tiempos.length - 1);
  const tElegido = tiempos[idx];
  const filasMomento = useMemo(() => fotos.filter((f) => f.tomada_at === tElegido).map(conMedida), [fotos, tElegido, superDe]);   // eslint-disable-line react-hooks/exhaustive-deps
  const curvas = useMemo(() => {
    const m = new Map();
    for (const f of fotos) {
      if (tElegido && f.tomada_at > tElegido) continue;
      if (!m.has(f.facility_id)) m.set(f.facility_id, []);
      m.get(f.facility_id).push(medir(f).pct);
    }
    return m;
  }, [fotos, tElegido]);

  // Vista 2: hitos
  const tomados = HITOS.filter((h) => hitos.some((x) => x.tipo === h));
  const hitoElegido = hito && tomados.includes(hito) ? hito : tomados[tomados.length - 1] || null;
  const filasHito = hitos.filter((x) => x.tipo === hitoElegido).map(conMedida);
  const hitoAnterior = hitoElegido ? tomados[tomados.indexOf(hitoElegido) - 1] : null;
  const anterior = hitoAnterior ? new Map(hitos.filter((x) => x.tipo === hitoAnterior).map((x) => [x.facility_id, medir(x)])) : null;
  const horaHito = hitos.find((x) => x.tipo === hitoElegido)?.tomada_at;

  const pestaña = (k, t) => (
    <button key={k} onClick={() => setVista(k)} style={{ padding: "7px 14px", fontSize: 13, fontFamily: "inherit", cursor: "pointer", border: "none",
      borderBottom: vista === k ? `2px solid ${NAVY}` : "2px solid transparent", background: "none", color: vista === k ? NAVY : "#667085", fontWeight: vista === k ? 700 : 500 }}>{t}</button>
  );
  const chip = (activo, onClick, texto, deshabilitado) => (
    <button onClick={onClick} disabled={deshabilitado} style={{ padding: "5px 12px", fontSize: 12.5, borderRadius: 8, fontFamily: "inherit",
      cursor: deshabilitado ? "default" : "pointer", opacity: deshabilitado ? 0.45 : 1,
      border: activo ? `1px solid ${NAVY}` : "0.5px solid #d0d5dd", background: activo ? "#eef2ff" : "#fff", color: activo ? NAVY : "#475467", fontWeight: activo ? 700 : 500 }}>{texto}</button>
  );

  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 2 }}>Avance de la aceptación · rutas del {diaTexto(fecha)}</div>
      <div style={{ fontSize: 12, color: "#667085", marginBottom: 8 }}>
        Fotos del {diaTexto(sumarDias(fecha, -1))}: una cada 5 minutos y las fijas de las 14:00, 15:00, 17:30 y 20:30. Ofrecidas no incluye las canceladas por MELI; no aceptadas = pendientes + rechazadas. El registro de fotos parte el 09/12/2026.
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottom: "0.5px solid #e4e7ec", marginBottom: 10 }}>
        <div>{pestaña("5min", "Cada 5 minutos")}{pestaña("hito", "Por hito")}</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", paddingBottom: 6 }}>
          <span style={{ fontSize: 12, color: "#667085" }}>Ver por</span>
          {chip(agrupar === "sc", () => setAgrupar("sc"), "SC")}
          {chip(agrupar === "supervisor", () => setAgrupar("supervisor"), "Supervisor")}
        </div>
      </div>
      {error && <div style={{ background: "#fdecec", color: ROJO, padding: "8px 12px", borderRadius: 10, fontSize: 12.5, marginBottom: 10 }}>{error}</div>}

      {vista === "5min" && (
        <>
          {tiempos.length > 0 ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 12.5, color: "#475467", flexWrap: "wrap" }}>
              <span>Foto de las <b style={{ color: NAVY }}>{hora(tElegido)}</b>{idx === tiempos.length - 1 ? " (la más reciente)" : ""}</span>
              <input type="range" min={0} max={tiempos.length - 1} value={idx}
                onChange={(e) => setMomento(Number(e.target.value) === tiempos.length - 1 ? null : Number(e.target.value))}
                style={{ flex: 1, minWidth: 180, maxWidth: 520 }} />
              <span style={{ color: GRIS }}>{hora(tiempos[0])} → {hora(tiempos[tiempos.length - 1])} · {tiempos.length} fotos</span>
            </div>
          ) : <div style={{ fontSize: 12.5, color: GRIS, marginBottom: 10 }}>Todavía no hay fotos para el {diaTexto(fecha)}.</div>}
          <TablaAvance filas={filasMomento} agrupar={agrupar} curvas={curvas} />
        </>
      )}

      {vista === "hito" && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
            {HITOS.map((h) => <span key={h}>{chip(h === hitoElegido, () => setHito(h), h, !tomados.includes(h))}</span>)}
            <span style={{ fontSize: 12, color: GRIS, marginLeft: 6 }}>
              {hitoElegido ? `Foto tomada a las ${hora(horaHito)}` : "Aún no se toma ningún hito para este día."}
              {tomados.length < HITOS.length ? " · los hitos en gris todavía no se toman" : ""}
            </span>
          </div>
          <TablaAvance filas={filasHito} agrupar={agrupar} anterior={anterior} etiquetaAnterior={hitoAnterior} />
        </>
      )}
    </div>
  );
}

export default function ModuloAceptacionCL() {
  const hoy = hoyChile();
  const [fecha, setFecha] = useState(sumarDias(hoy, 1));   // por defecto, las rutas de mañana (su corte es hoy a las 20:30)
  const [filas, setFilas] = useState([]);
  const [historial, setHistorial] = useState([]);
  const [avisos, setAvisos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [ahora, setAhora] = useState(Date.now());
  const [actualizado, setActualizado] = useState(null);

  const cargar = async () => {
    setError("");
    try {
      const desde = sumarDias(hoy, -(DIAS_HISTORIAL - 2)), hasta = sumarDias(hoy, 1);
      const [dia, hist, av] = await Promise.all([
        api(`vw_aceptacion_sc_dia?fecha_ruta=eq.${fecha}&order=facility_id`),
        api(`vw_aceptacion_sc_dia?select=fecha_ruta,facility_id,nombre,totales,canceladas,sin_aceptar_al_corte,sin_hora,corte&fecha_ruta=gte.${desde}&fecha_ruta=lte.${hasta}&order=fecha_ruta`),
        api(`cl_aceptacion_avisos?fecha_ruta=eq.${fecha}&order=enviado_at`),
      ]);
      setFilas(dia || []); setHistorial(hist || []); setAvisos(av || []);
      setActualizado(new Date());
    } catch (e) { setError(e.message || String(e)); }
    finally { setCargando(false); }
  };
  useEffect(() => { setCargando(true); cargar(); const t = setInterval(cargar, 60000); return () => clearInterval(t); }, [fecha]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t); }, []);

  // El corte de la fecha elegida: 20:30 del día anterior (lo trae la vista; si no hay filas, se muestra igual)
  const corte = filas[0]?.corte || null;
  const corteCerrado = corte ? ahora >= new Date(corte).getTime() : false;

  const conEstado = useMemo(() => filas.map((f) => ({ ...f, estado: estadoDe(f, ahora) }))
    .sort((a, b) => ["no_cumple", "en_plazo", "sin_dato", "cumple"].indexOf(a.estado) - ["no_cumple", "en_plazo", "sin_dato", "cumple"].indexOf(b.estado)
      || (a.nombre || a.facility_id).localeCompare(b.nombre || b.facility_id)), [filas, ahora]);

  const tot = useMemo(() => conEstado.reduce((t, f) => ({
    totales: t.totales + n(f.totales), aceptadas: t.aceptadas + n(f.aceptadas), rechazadas: t.rechazadas + n(f.rechazadas),
    canceladas: t.canceladas + n(f.canceladas), pendientes: t.pendientes + n(f.pendientes),
    cumplen: t.cumplen + (f.estado === "cumple" ? 1 : 0), noCumplen: t.noCumplen + (f.estado === "no_cumple" ? 1 : 0),
  }), { totales: 0, aceptadas: 0, rechazadas: 0, canceladas: 0, pendientes: 0, cumplen: 0, noCumplen: 0 }), [conEstado]);

  // Historial: SC × día de ruta
  const hist = useMemo(() => {
    const fechas = [...new Set(historial.map((h) => h.fecha_ruta))].sort();
    const porSc = new Map();
    for (const h of historial) {
      const k = h.facility_id;
      if (!porSc.has(k)) porSc.set(k, { facility_id: k, nombre: h.nombre, dias: {} });
      porSc.get(k).dias[h.fecha_ruta] = { ...h, estado: estadoDe(h, ahora) };
    }
    const scs = [...porSc.values()].sort((a, b) => (a.nombre || a.facility_id).localeCompare(b.nombre || b.facility_id));
    for (const s of scs) {
      const cerrados = Object.values(s.dias).filter((d) => d.estado === "cumple" || d.estado === "no_cumple");
      s.cumplidos = cerrados.filter((d) => d.estado === "cumple").length;
      s.medidos = cerrados.length;
    }
    return { fechas, scs };
  }, [historial, ahora]);

  const exportar = () => descargarCSV(`aceptacion_rutas_${fecha}`, conEstado, [
    { titulo: "Fecha ruta", valor: () => fecha },
    { titulo: "SC", valor: (f) => f.nombre || f.facility_id },
    { titulo: "Código MELI", valor: (f) => f.facility_id },
    { titulo: "CECO", valor: (f) => f.ceco || "" },
    { titulo: "Totales", valor: (f) => n(f.totales) },
    { titulo: "Aceptadas", valor: (f) => n(f.aceptadas) },
    { titulo: "Rechazadas", valor: (f) => n(f.rechazadas) },
    { titulo: "Canceladas", valor: (f) => n(f.canceladas) },
    { titulo: "Pendientes", valor: (f) => n(f.pendientes) },
    { titulo: "Sin aceptar al corte", valor: (f) => n(f.sin_aceptar_al_corte) },
    { titulo: "MELI publicó (primeras)", valor: (f) => fechaHora(f.publicada_desde) },
    { titulo: "MELI publicó (últimas antes del corte)", valor: (f) => fechaHora(f.publicada_hasta) },
    { titulo: "Publicadas después del corte", valor: (f) => n(f.ofrecidas_post_corte) },
    { titulo: "Bigticket aceptó (primeras)", valor: (f) => fechaHora(f.aceptada_desde) },
    { titulo: "Bigticket aceptó (últimas)", valor: (f) => fechaHora(f.aceptada_hasta) },
    { titulo: "Aceptadas a tiempo", valor: (f) => n(f.aceptadas_a_tiempo) },
    { titulo: "Aceptadas tarde", valor: (f) => n(f.aceptadas_tarde) },
    { titulo: "Cumplimiento 20:30", valor: (f) => ESTADOS[f.estado].rotulo },
  ]);

  const botonDia = (f, texto) => (
    <button onClick={() => setFecha(f)}
      style={{ padding: "6px 12px", fontSize: 12.5, borderRadius: 8, cursor: "pointer", fontFamily: "inherit",
               border: fecha === f ? `1px solid ${NAVY}` : "0.5px solid #d0d5dd", background: fecha === f ? "#eef2ff" : "#fff",
               color: fecha === f ? NAVY : "#475467", fontWeight: fecha === f ? 700 : 500 }}>{texto}</button>
  );

  return (
    <div style={{ padding: "18px 20px", maxWidth: 1300, margin: "0 auto" }}>
      {/* Encabezado */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, color: NAVY }}>Aceptación de Rutas</div>
          <div style={{ fontSize: 12.5, color: "#667085", marginTop: 3, maxWidth: 720 }}>
            Rutas de MELI por SC. MELI da 24 h para aceptar, pero en Bigticket todas las rutas deben quedar aceptadas
            antes de las <b>20:30 del día anterior</b>. Se actualiza cada 5 minutos.
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {botonDia(hoy, "Hoy")}
          {botonDia(sumarDias(hoy, 1), "Mañana")}
          <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)}
            style={{ padding: "5px 8px", fontSize: 12.5, borderRadius: 8, border: "0.5px solid #d0d5dd", fontFamily: "inherit" }} />
          <button onClick={exportar} disabled={!conEstado.length}
            style={{ padding: "6px 12px", fontSize: 12.5, borderRadius: 8, border: "0.5px solid #d0d5dd", background: "#fff", cursor: "pointer", fontFamily: "inherit", color: NAVY }}>
            ⬇ Descargar
          </button>
        </div>
      </div>

      {/* Corte */}
      <div style={{ background: corteCerrado ? (tot.noCumplen ? "#fdecec" : "#e7f6ee") : "#eaf1ff", border: "0.5px solid #e4e7ec",
                    borderRadius: 12, padding: "10px 16px", marginBottom: 14, fontSize: 13, color: "#344054",
                    display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <span>
          Rutas del <b>{diaTexto(fecha)}</b> · corte: <b>{diaTexto(sumarDias(fecha, -1))} a las 20:30</b>
          {corte && !corteCerrado && <> · faltan <b>{duracion(new Date(corte).getTime() - ahora)}</b>{tot.pendientes ? <> y hay <b style={{ color: ROJO }}>{tot.pendientes} por aceptar</b></> : null}</>}
          {corte && corteCerrado && <> · corte cerrado: <b style={{ color: tot.noCumplen ? ROJO : VERDE }}>{tot.cumplen} de {conEstado.length} SC cumplieron</b></>}
        </span>
        <span style={{ color: "#8a94a6", fontSize: 12 }}>
          {actualizado ? `Actualizado ${hora(actualizado)}` : ""} · <a href={PAGINA_MELI} target="_blank" rel="noreferrer" style={{ color: AZUL }}>Pedidos de vehículos en MELI</a>
        </span>
      </div>

      {error && <div style={{ background: "#fdecec", color: ROJO, padding: "10px 14px", borderRadius: 10, fontSize: 13, marginBottom: 12 }}>{error}</div>}

      {/* Avance cada 5 minutos y por hito */}
      <AvanceAceptacion fecha={fecha} />

      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 8 }}>Cierre del corte de las 20:30</div>

      {/* Totales */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <Tarjeta titulo="Rutas totales" valor={tot.totales} />
        <Tarjeta titulo="Aceptadas" valor={tot.aceptadas} color={VERDE} sub={tot.totales ? `${Math.round((tot.aceptadas * 100) / tot.totales)} %` : null} />
        <Tarjeta titulo="Rechazadas" valor={tot.rechazadas} color={tot.rechazadas ? ROJO : NAVY} sub="incluye vencidas" />
        <Tarjeta titulo="Canceladas" valor={tot.canceladas} color={GRIS} sub="canceladas por MELI" />
        <Tarjeta titulo="Pendientes" valor={tot.pendientes} color={tot.pendientes ? AMBAR : NAVY} />
        <Tarjeta titulo="SC que cumplen" valor={corteCerrado ? `${tot.cumplen}/${conEstado.length}` : "—"} color={corteCerrado ? (tot.noCumplen ? ROJO : VERDE) : GRIS}
          sub={corteCerrado ? "todo aceptado a las 20:30" : "se mide al cierre del corte"} />
      </div>

      {/* Tabla por SC */}
      <div style={{ background: "#fff", border: "0.5px solid #e4e7ec", borderRadius: 12, overflowX: "auto", marginBottom: 18 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: "left" }}>SC</th>
              <th style={th}>Totales</th><th style={th}>Aceptadas</th><th style={th}>Rechazadas</th>
              <th style={th}>Canceladas</th><th style={th}>Pendientes</th>
              <th style={th}>MELI las publicó</th><th style={th}>Bigticket las aceptó</th>
              <th style={th}>Cumplimiento corte 20:30</th>
            </tr>
          </thead>
          <tbody>
            {cargando && !conEstado.length && <tr><td style={{ ...td, color: GRIS }} colSpan={9}>Cargando…</td></tr>}
            {!cargando && !conEstado.length && <tr><td style={{ ...td, color: GRIS }} colSpan={9}>MELI todavía no ofrece rutas para el {diaTexto(fecha)}.</td></tr>}
            {conEstado.map((f) => (
              <tr key={f.facility_id}>
                <td style={{ ...td, textAlign: "left" }}>
                  <b style={{ color: NAVY }}>{f.nombre || f.facility_id}</b> <span style={{ color: GRIS, fontSize: 11.5 }}>({f.facility_id})</span>
                </td>
                <td style={{ ...td, fontWeight: 700 }}>{n(f.totales)}</td>
                <td style={{ ...td, color: VERDE, fontWeight: 600 }}>{n(f.aceptadas)}</td>
                <td style={{ ...td, color: n(f.rechazadas) ? ROJO : "#98a2b3" }}>{n(f.rechazadas)}</td>
                <td style={{ ...td, color: "#98a2b3" }}>{n(f.canceladas)}</td>
                <td style={{ ...td, color: n(f.pendientes) ? AMBAR : "#98a2b3", fontWeight: n(f.pendientes) ? 700 : 400 }}>{n(f.pendientes)}</td>
                <td style={td}>
                  {f.publicada_hasta
                    ? <Celda principal={fechaHora(f.publicada_hasta)}
                        nota={[fechaHora(f.publicada_desde) !== fechaHora(f.publicada_hasta) ? `primeras: ${fechaHora(f.publicada_desde)}` : null,
                               n(f.ofrecidas_post_corte) ? `+${n(f.ofrecidas_post_corte)} después del corte` : null].filter(Boolean).join(" · ") || null} />
                    : n(f.ofrecidas_post_corte) ? <Celda principal="—" nota={`${n(f.ofrecidas_post_corte)} después del corte`} /> : "—"}
                </td>
                <td style={td}>
                  {f.aceptada_hasta
                    ? <Celda principal={fechaHora(f.aceptada_hasta)}
                        nota={fechaHora(f.aceptada_desde) !== fechaHora(f.aceptada_hasta) ? `primeras: ${fechaHora(f.aceptada_desde)}` : null}
                        colorNota={undefined} />
                    : "—"}
                </td>
                <td style={td}>
                  {(() => { const [texto, color] = detalleCumplimiento(f, ahora);
                    return <Celda principal={<Etiqueta estado={f.estado} />} nota={texto} colorNota={color} />; })()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ fontSize: 11.5, color: "#667085", margin: "-10px 0 18px", lineHeight: 1.5 }}>
        <b>MELI las publicó:</b> hora de la última ruta que MELI publicó antes del corte (debajo, desde cuándo había rutas y cuántas llegaron después del corte, que no cuentan).{" "}
        <b>Bigticket las aceptó:</b> hora de la última aceptación de esas rutas.{" "}
        <b>Cumplimiento:</b> <span style={{ color: VERDE }}>Cumplió</span> si a las 20:30 todas las rutas publicadas antes estaban aceptadas;{" "}
        <span style={{ color: ROJO }}>No cumplió</span> detalla cuántas se aceptaron a tiempo, cuántas tarde y cuántas siguen sin aceptar. Horas de Chile; precisión de 5 minutos.
      </div>

      {/* Historial */}
      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 4 }}>Cumplimiento de los últimos días</div>
      <div style={{ fontSize: 12, color: "#667085", marginBottom: 8 }}>
        ✓ todo aceptado antes de las 20:30 · ✗ quedaron rutas sin aceptar (el número) · · sin dato · ⏳ en plazo. El registro parte el 04/11/2026.
      </div>
      <div style={{ background: "#fff", border: "0.5px solid #e4e7ec", borderRadius: 12, overflowX: "auto", marginBottom: 18 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: "left" }}>SC</th>
              {hist.fechas.map((f) => <th key={f} style={th}>{diaCorto(f)}</th>)}
              <th style={th}>Cumple</th>
            </tr>
          </thead>
          <tbody>
            {!hist.scs.length && <tr><td style={{ ...td, color: GRIS }} colSpan={hist.fechas.length + 2}>Sin datos todavía.</td></tr>}
            {hist.scs.map((s) => (
              <tr key={s.facility_id}>
                <td style={{ ...td, textAlign: "left" }}><b style={{ color: NAVY }}>{s.nombre || s.facility_id}</b></td>
                {hist.fechas.map((f) => {
                  const d = s.dias[f];
                  if (!d) return <td key={f} style={{ ...td, color: "#d0d5dd" }}>—</td>;
                  const marca = { cumple: ["✓", VERDE], no_cumple: [`✗ ${n(d.sin_aceptar_al_corte)}`, ROJO], sin_dato: ["·", GRIS], en_plazo: ["⏳", AZUL] }[d.estado];
                  return <td key={f} style={{ ...td, color: marca[1], fontWeight: 700, cursor: "pointer" }} title={`${d.nombre || d.facility_id} · ${diaTexto(f)} · ${ESTADOS[d.estado].rotulo}`}
                    onClick={() => setFecha(f)}>{marca[0]}</td>;
                })}
                <td style={{ ...td, fontWeight: 700, color: s.medidos ? (s.cumplidos === s.medidos ? VERDE : ROJO) : GRIS }}>
                  {s.medidos ? `${s.cumplidos}/${s.medidos}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Avisos enviados */}
      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 8 }}>Avisos enviados por correo · rutas del {diaTexto(fecha)}</div>
      <div style={{ background: "#fff", border: "0.5px solid #e4e7ec", borderRadius: 12, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr><th style={{ ...th, textAlign: "left" }}>SC</th><th style={th}>Rutas pendientes</th><th style={th}>Enviado</th><th style={{ ...th, textAlign: "left" }}>Destinatarios</th></tr>
          </thead>
          <tbody>
            {!avisos.length && <tr><td style={{ ...td, color: GRIS }} colSpan={4}>No se han enviado avisos para este día.</td></tr>}
            {avisos.map((a) => {
              const sc = filas.find((f) => f.facility_id === a.facility_id);
              return (
                <tr key={a.id}>
                  <td style={{ ...td, textAlign: "left" }}><b style={{ color: NAVY }}>{sc?.nombre || a.facility_id}</b> <span style={{ color: GRIS, fontSize: 11.5 }}>({a.facility_id})</span></td>
                  <td style={td}>{n(a.pendientes)}</td>
                  <td style={td}>{fechaHora(a.enviado_at)}</td>
                  <td style={{ ...td, textAlign: "left", whiteSpace: "normal", fontSize: 12, color: "#475467" }}>{a.destinatarios || "—"}{a.error ? <span style={{ color: ROJO }}> · {a.error}</span> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
