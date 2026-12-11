// ═══════════════════════════════════════════════════════════════════════════
// CUIDADO AL CLIENTE · CASILLA POSTVENTA (paso 3 del pedido de Adriana, 09-12-2026)
//
// Todo lo que llega a postventa@bigticket.cl se ve aquí como un caso, sin Pipefy.
// Los crea y asigna canon-cl en el VPS (cc_casos_cl) según Mantenedor ›
// Automatizaciones; la tarea va a la bitácora del supervisor (postventa_tareas_cl,
// card_id "cc:<id>"), el Biggy audita la respuesta y la envía al mandante en el
// mismo hilo. Lo que la ejecutiva hace aquí:
//   · Por asignar: elegir el CECO (y con él el supervisor) de lo que ninguna regla resolvió
//   · Seguimiento: veredicto sobre la auditoría del Biggy y guardar una buena práctica
//   · Reasignar un caso
// El histórico suma los casos que entraron por Pipefy (canon_casos_cl) hasta
// que se apagó esa conexión, marcados "Registrada en Pipefy".
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect, useMemo, useCallback, Fragment } from "react";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";

const C = {
  navy: "#002E5D", navyTenue: "#eef2f8", naranja: "#FF6600", naranjaTenue: "#fdf1e6",
  rojo: "#b42318", rojoTenue: "#fdecea", verde: "#1f7a5c", verdeTenue: "#e9f3ef",
  ambar: "#b8651c", ambarTenue: "#fdf3e3", gris: "#8a94a6", grisTenue: "#f4f6f9", borde: "#e4e7ec",
  texto: "#1f2937", suave: "#475569", tenue: "#94a3b8",
};
const TZ = "America/Santiago";
const BUCKET = "postventa-cl";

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
const suave = async (p, d) => { try { return await api(p); } catch (e) { return d; } };
async function urlFirmada(path) {
  const r = await fetch(`${CL_URL}/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST", headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }),
  });
  const j = await r.json().catch(() => ({}));
  return j.signedURL ? `${CL_URL}/storage/v1${j.signedURL}` : null;
}

const claveCeco = (x) => String(x || "").toUpperCase().replace(/[\s_]+/g, "");
// CECO del equipo: casos que responde Cuidado al Cliente desde el Brain (sin tarea en la bitácora).
const CECO_EQUIPO = "CUIDADO_CLIENTE";
const esEquipo = (k) => claveCeco(k) === claveCeco(CECO_EQUIPO);
// Vencimiento: horas corridas desde que llega el correo; si sinDomingos, el domingo no cuenta (igual que canon-cl.cjs).
function vencimiento(inicioISO, horas, sinDomingos) {
  let t = new Date(inicioISO).getTime(), resta = Math.round(horas * 60);
  if (!sinDomingos) return t + resta * 60000;
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  for (let i = 0; i < 400 && resta > 0; i++) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const min = (Number(p.hour) % 24) * 60 + Number(p.minute), hasta = 1440 - min;
    if (p.weekday === "Sun") { t += hasta * 60000; continue; }
    const paso = Math.min(resta, hasta); t += paso * 60000; resta -= paso;
  }
  return t;
}
const pesoTxt = (b) => (b == null ? "" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const diaCL = (iso) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ }) : "");
const hoyCL = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const fecha = (iso, conHora = true) => {
  if (!iso) return "—";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}-${MESES[Number(p.month) - 1]}${conHora ? ` ${p.hour}:${p.minute}` : ""}`;
};
const duracion = (ms) => {
  const min = Math.round(Math.abs(ms) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `${h} h${m && h < 24 ? ` ${m} min` : ""}`;
};
const zona = (region) => {
  const r = String(region || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return r === "METROPOLITANA" ? "RM" : r === "VALPARAISO" ? "V región" : region || "";
};
const CALIF = { correcta: ["Respuesta correcta", C.verde], incompleta: ["Respuesta incompleta", C.ambar], fuera_de_lugar: ["Fuera de lugar", C.rojo] };

const tarjeta = { background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 14, padding: "16px 18px" };
const th = { textAlign: "left", fontSize: 10.5, fontWeight: 700, color: C.suave, textTransform: "uppercase", letterSpacing: .4, padding: "8px 10px", borderBottom: `1px solid ${C.borde}`, background: C.grisTenue };
const td = { padding: "10px", borderBottom: `1px solid ${C.borde}`, fontSize: 12.5, verticalAlign: "top" };
const inp = { fontSize: 12.5, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.borde}`, fontFamily: "inherit" };
const boton = (lleno, color = C.navy) => ({ fontSize: 12.5, fontWeight: 700, padding: "7px 13px", borderRadius: 8, cursor: "pointer", fontFamily: "inherit",
  border: `1px solid ${color}`, background: lleno ? color : "#fff", color: lleno ? "#fff" : color });

// ── Una fila de la lista, venga del buzón (nuevo) o de Pipefy (histórico) ────
function filaNueva(c, tareas, sups, evals, ahora, resps = [], sla = {}) {
  const ts = tareas.filter((t) => t.estado !== "reasignada");
  const ordenes = Array.isArray(c.ordenes) ? c.ordenes : [];
  const respondio = ts.filter((t) => t.respondida_en);
  const dev = ts.find((t) => t.estado === "devuelta");
  const vence = ts.length ? Math.min(...ts.map((t) => new Date(t.vence_en).getTime())) : null;
  const cerrado = c.estado === "cerrado";
  const aud = (ts.find((t) => t.revision_calificacion && t.estado !== "aprobada") || ts.find((t) => t.revision_calificacion) || {});
  const cecos = ts.length ? [...new Set(ts.map((t) => t.ceco))] : String(c.ceco || "").split(",").map((x) => x.trim()).filter(Boolean);
  const equipo = c.estado !== "por_asignar" && cecos.some(esEquipo);
  if (equipo) {
    const venceEq = vencimiento(c.recibido_en, Number(sla.sla_horas) || 24, !!sla.sin_domingos);
    const ult = resps[resps.length - 1];
    return {
      clave: `cc:${c.id}`, tipo: "nuevo", caso: c, tareas: ts, respuestasBrain: resps, equipo: true, fechaIso: c.recibido_en, asunto: c.asunto || "(sin asunto)",
      canal: c.origen === "portal" ? `Portal · ${c.ticket_tipo || "solicitud"}` : "Correo", cliente: c.cliente, de: c.origen === "portal" ? (c.contacto_nombre || c.contacto_correo) : (c.de_nombre || c.de_correo),
      ordenes: ordenes.map((o) => o.orden).join(" · "), zona: "",
      cecos: [CECO_EQUIPO], supervisores: ["Equipo Cuidado al Cliente"], porAsignar: false, cerrado, abierto: !cerrado,
      respuesta: cerrado ? ["Respondida al cliente", C.verde, `Desde el Brain · ${fecha(c.cerrado_en)}`]
        : ult && ult.estado === "por_enviar" ? ["Enviando…", C.navy, `Escrita por ${ult.por || "el equipo"}`]
        : ult && ult.estado === "error" ? ["No se pudo enviar", C.rojo, ult.error || ""]
        : ["Por responder desde el Brain", C.naranja, "Equipo Cuidado al Cliente"],
      sla: cerrado ? (new Date(c.cerrado_en).getTime() > venceEq ? ["Respondido fuera de plazo", C.rojo] : ["Respondido a tiempo", C.verde])
        : venceEq <= ahora ? [`Vencido hace ${duracion(venceEq - ahora)}`, C.rojo]
        : [`Quedan ${duracion(venceEq - ahora)} · vence ${fecha(new Date(venceEq).toISOString())}`, venceEq - ahora < 5 * 3600000 ? C.naranja : C.navy],
      auditoria: ["Comentario del Biggy", C.gris], calificacion: null, veredicto: evals[`cc:${c.id}`] || null,
    };
  }
  return {
    clave: `cc:${c.id}`, tipo: "nuevo", caso: c, tareas: ts, fechaIso: c.recibido_en, asunto: c.asunto || "(sin asunto)",
    canal: c.origen === "portal" ? `Portal · ${c.ticket_tipo || "solicitud"}` : "Correo", cliente: c.cliente, de: c.origen === "portal" ? (c.contacto_nombre || c.contacto_correo) : (c.de_nombre || c.de_correo),
    ordenes: ordenes.map((o) => o.orden).join(" · "), zona: [...new Set(ordenes.filter((o) => o.encontrada).map((o) => [o.comuna, zona(o.region)].filter(Boolean).join(" · ")))].join(", "),
    cecos, supervisores: cecos.map((k) => (sups[claveCeco(k)] || {}).supervisor || "sin supervisor"),
    porAsignar: c.estado === "por_asignar", cerrado, abierto: !cerrado,
    respuesta: c.estado === "por_asignar" ? ["Por asignar", C.rojo, c.motivo || ""]
      : cerrado ? ["Respondida al mandante", C.verde, fecha(c.cerrado_en)]
      : dev ? ["Devuelta por el Biggy", C.ambar, `Falta: ${dev.revision_falta || "—"}`]
      : respondio.length ? ["Respondió", C.navy, `En su bitácora · ${fecha(respondio[0].respondida_en)}`]
      : ts.length ? ["Sin respuesta", C.naranja, "Tarea en su bitácora"] : ["Asignando…", C.gris, ""],
    sla: cerrado ? (vence && new Date(c.cerrado_en).getTime() > vence ? ["Respondido fuera de plazo", C.rojo] : ["Respondido a tiempo", C.verde])
      : vence ? (vence <= ahora ? [`Vencido hace ${duracion(vence - ahora)}`, C.rojo] : [`Quedan ${duracion(vence - ahora)} · vence ${fecha(new Date(vence).toISOString())}`, vence - ahora < 5 * 3600000 ? C.naranja : C.navy])
      : ["—", C.gris],
    auditoria: aud.revision_calificacion ? [CALIF[aud.revision_calificacion][0] + (aud.estado === "devuelta" ? " · devuelta" : ""), CALIF[aud.revision_calificacion][1]] : ["Pendiente", C.gris],
    calificacion: aud.revision_calificacion || null, veredicto: evals[`cc:${c.id}`] || null,
  };
}
function filaPipefy(c, sups, evals) {
  const cecos = c.ceco ? [c.ceco] : [];
  return {
    clave: c.card_id, tipo: "pipefy", caso: c, tareas: [], fechaIso: c.creado_en,
    asunto: c.canal === "formulario" ? `Formulario ${c.pedido || ""}`.trim() : (c.titulo || "Correo de Canon"),
    canal: c.canal === "formulario" ? "Formulario del cliente (canal dado de baja)" : "Correo", cliente: c.mandante || "Canon", de: c.remitente,
    ordenes: c.pedido || c.ordenes_resumen || "", zona: [c.comuna, zona(c.region)].filter(Boolean).join(" · "),
    cecos, supervisores: cecos.map((k) => (sups[claveCeco(k)] || {}).supervisor || c.supervisor || "—"),
    porAsignar: false, cerrado: !!c.cerrado_en, abierto: !c.cerrado_en,
    respuesta: c.respuesta ? ["Respondió", C.navy, "Registrada en Pipefy"] : ["Sin respuesta", C.naranja, "En Pipefy"],
    sla: ["Sin registro de hora", C.gris],
    auditoria: c.revision_calificacion ? [CALIF[c.revision_calificacion][0], CALIF[c.revision_calificacion][1]] : ["Pendiente", C.gris],
    calificacion: c.revision_calificacion || null, veredicto: evals[c.card_id] || null,
  };
}

// canal="portal": Casilla operador logístico (solicitudes del portal B2B y B2C, paso 5).
export default function CasillaPostventa({ usuario, canal = "correo" }) {
  const OL = canal === "portal";
  const NOMBRE = OL ? "Casilla operador logístico" : "Casilla postventa";
  const quien = (usuario && (usuario.nombre || usuario.email)) || "Brain";
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [abierto, setAbierto] = useState(null);
  const [f, setF] = useState({ desde: "", hasta: "", estado: "todos", q: "" });
  const [ahora, setAhora] = useState(Date.now());

  const cargar = useCallback(async () => {
    try {
      const [casos, tareas, viejos, sups, evals, sla, cfg, resps, manual] = await Promise.all([
        suave(`cc_casos_cl?${OL ? "origen=eq.portal" : "or=(origen.is.null,origen.neq.portal)"}&select=*&order=recibido_en.desc&limit=3000`, null),
        api("postventa_tareas_cl?card_id=like.cc:*&select=*&limit=6000"),
        api(`canon_casos_cl?canal=${OL ? "eq.portal" : "in.(correo,formulario)"}&select=card_id,canal,creado_en,cerrado_en,titulo,pedido,mandante,remitente,correo,texto,ceco,supervisor,comuna,region,estado_pedido,ordenes_resumen,respuesta,revision_calificacion,revision_falta,revision_razon,biggy_resumen,fase&order=creado_en.desc&limit=3000`),
        api("vw_ceco_supervisor_hoy_cl?select=ceco,supervisor,correos"),
        api("postventa_evaluacion_cl?tema=eq.revision&select=card_id,veredicto,comentario,creado_en&order=creado_en"),
        api(`postventa_sla_cl?origen=eq.${OL ? "portal_reclamo" : "canon_correo"}&select=sla_horas,aviso_horas,sin_domingos`),
        api("postventa_config_cl?clave=in.(casilla_postventa_desde,pipefy_activo,biggy_conversa)&select=clave,valor"),
        suave("cc_respuestas_cl?select=*&order=id&limit=5000", []),
        suave(`postventa_tareas_cl?estado=eq.revision_manual&${OL ? "origen=eq.casilla_portal" : "or=(origen.is.null,origen.neq.casilla_portal)"}&select=*&order=respondida_en&limit=300`, []),
      ]);
      const rp = {}; for (const r of resps || []) (rp[r.caso_id] = rp[r.caso_id] || []).push(r);
      const sp = {}; for (const s of sups || []) sp[claveCeco(s.ceco)] = s;
      const ev = {}; for (const e of evals || []) ev[e.card_id] = e;
      const tk = {}; for (const t of tareas || []) (tk[t.card_id] = tk[t.card_id] || []).push(t);
      setD({ casos, tareas: tk, viejos: (viejos || []).filter((c) => c.canal === "formulario" ? /canon/i.test(c.mandante || "") : true),
        sups: sp, listaSups: sups || [], evals: ev, evalsLista: evals || [], resps: rp, manual: manual || [], sla: (sla || [])[0] || {}, cfg: Object.fromEntries((cfg || []).map((x) => [x.clave, x.valor])) });
      setError("");
    } catch (e) { setError(`No se pudo cargar la ${NOMBRE}: ` + e.message); }
  }, []);
  useEffect(() => { cargar(); const t = setInterval(cargar, 60000); return () => clearInterval(t); }, [cargar]);
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t); }, []);

  const filas = useMemo(() => {
    if (!d) return [];
    const nuevas = (d.casos || []).map((c) => filaNueva(c, d.tareas[`cc:${c.id}`] || [], d.sups, d.evals, ahora, d.resps[c.id] || [], d.sla));
    // Hasta que se apague Pipefy, los correos de Canon llegan por los dos lados: se muestra el de Pipefy solo si es anterior a la Casilla.
    const desde = d.cfg.casilla_postventa_desde ? Date.parse(d.cfg.casilla_postventa_desde) : Infinity;
    const viejas = d.viejos.filter((c) => new Date(c.creado_en).getTime() < desde).map((c) => filaPipefy(c, d.sups, d.evals));
    return [...nuevas, ...viejas].sort((a, b) => new Date(b.fechaIso) - new Date(a.fechaIso));
  }, [d, ahora]);

  if (error && !d) return <div style={{ ...tarjeta, color: C.rojo }}>{error}</div>;
  if (!d) return <div style={{ ...tarjeta, color: C.suave }}>Cargando la {NOMBRE}…</div>;

  const sinTabla = d.casos === null;
  const encendida = !!d.cfg.casilla_postventa_desde;
  const porAsignar = filas.filter((x) => x.porAsignar);
  const tareasAbiertas = Object.values(d.tareas).flat().filter((t) => t.estado !== "reasignada");
  const sinResp = tareasAbiertas.filter((t) => t.estado === "pendiente").length;
  const devueltas = tareasAbiertas.filter((t) => t.estado === "devuelta").length;
  const porRevisar = filas.filter((x) => x.calificacion && !x.veredicto).length;
  const cerrados = filas.filter((x) => x.cerrado).length;
  const equipoPend = filas.filter((x) => x.equipo && x.abierto).length;
  const slaH = Number(d.sla.sla_horas) || 24, avisoH = Number(d.sla.aviso_horas) || 5;

  const lista = filas.filter((x) => {
    const dia = diaCL(x.fechaIso);
    if (f.desde && dia < f.desde) return false;
    if (f.hasta && dia > f.hasta) return false;
    if (f.estado === "abiertos" && !x.abierto) return false;
    if (f.estado === "cerrados" && !x.cerrado) return false;
    const q = f.q.trim().toLowerCase();
    if (q && ![x.asunto, x.ordenes, x.de, x.cliente, x.cecos.join(" "), x.supervisores.join(" ")].some((v) => String(v || "").toLowerCase().includes(q))) return false;
    return true;
  });
  const exportar = () => {
    const cab = ["Fecha", "Asunto", "Canal", "Cliente", "Remitente", "Órdenes", "Zona", "CECO", "Supervisor", "Respuesta", "SLA", "Auditoría del Biggy", "Veredicto", "Origen"];
    const rows = lista.map((x) => [fecha(x.fechaIso), x.asunto, x.canal, x.cliente || "", x.de || "", x.ordenes, x.zona, x.cecos.join(", "), x.supervisores.join(", "),
      `${x.respuesta[0]} ${x.respuesta[2] || ""}`.trim(), x.sla[0], x.auditoria[0], x.veredicto ? x.veredicto.veredicto : "", x.tipo === "pipefy" ? "Pipefy" : "Brain"]);
    const csv = "﻿" + [cab, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${OL ? "casilla_operador_logistico" : "casilla_postventa"}_${hoyCL()}.csv`; a.click();
  };

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 26, fontWeight: 800, color: C.navy, letterSpacing: -.3 }}>{NOMBRE}</div>
        <div style={{ fontSize: 13, color: C.suave }}>{OL ? "Las solicitudes que los clientes B2B y B2C crean en su portal (Post Venta) se ven aquí; la respuesta les llega por correo desde postventa@" : "Todo lo que llega al correo postventa@bigticket.cl se ve aquí, para que nada se pierda"} · SLA de {slaH} horas{d.sla.sin_domingos ? " sin contar el domingo" : ""} · aviso cuando quedan {avisoH}</div>
      </div>
      {error && <div style={{ ...tarjeta, color: C.rojo, marginBottom: 12, padding: "10px 14px" }}>{error}</div>}
      {(sinTabla || !encendida) && (
        <div style={{ ...tarjeta, background: C.ambarTenue, borderColor: "#f0c98a", color: C.ambar, marginBottom: 12, padding: "10px 14px", fontSize: 12.5 }}>
          {sinTabla ? "Falta correr los SQL del paso 3 (cc_casos_cl)." : "La Casilla postventa todavía no está encendida: por ahora se ve el histórico que llegó por Pipefy. Se enciende con una fecha de partida, sin tocar el código."}
        </div>)}

      <div style={{ ...tarjeta, marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: C.suave, letterSpacing: .6, marginBottom: 10 }}>{OL ? "CÓMO SE ASIGNA SOLA CADA SOLICITUD" : "CÓMO SE ASIGNA SOLO CADA CORREO"}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          {(OL ? [["1 · El cliente crea la solicitud", "En su portal, sobre una OT (reclamo, cancelación o finanzas)"], ["2 · El cliente define el CECO", "Mantenedor › Clientes del portal. Finanzas: lo responde el equipo"],
            ["3 · Tarea al supervisor", "En su bitácora, con el estado de la OT en el portal"], ["4 · El Biggy audita", "Completa: sale al cliente. Incompleta: vuelve"],
            ["5 · Respuesta por correo", "Desde postventa@ al correo del cliente; queda anotada en la solicitud"], ["6 · Tú haces seguimiento", "Y le enseñas buenas prácticas al Biggy"]] : [["1 · Llega el correo", "Se crea el caso con su asunto"], ["2 · Una regla reconoce al cliente", "Por asunto o remitente (Mantenedor › Automatizaciones)"],
            ["3 · Se asigna el CECO", "Canon: por comuna de la orden. Otros: por su regla"], ["4 · Tarea al supervisor", "En su bitácora, según Mantenedor"],
            ["5 · El Biggy audita", "Completa: sale al mandante. Incompleta: vuelve"], ["6 · Tú haces seguimiento", "Y le enseñas buenas prácticas al Biggy"]]).map(([t, x], i) => (
            <div key={t} style={{ background: i === 5 ? C.naranjaTenue : C.grisTenue, border: `1px solid ${i === 5 ? C.naranja : C.grisTenue}`, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.navy }}>{t}</div><div style={{ fontSize: 12, color: C.suave }}>{x}</div>
            </div>))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 14 }}>
        {[["Por asignar", porAsignar.length, "el sistema no encontró CECO", porAsignar.length ? C.rojo : C.texto],
          ["Sin respuesta del supervisor", sinResp, `dentro de las ${slaH} h`, C.naranja],
          ["Devueltas por el Biggy", devueltas, "respuesta que no salió al mandante", C.ambar],
          ["Revisión manual", d.manual.length, "el Biggy no estaba seguro o volvió a fallar", d.manual.length ? C.rojo : C.texto],
          ["Equipo por responder", equipoPend, `${CECO_EQUIPO}: se responden desde el Brain`, equipoPend ? C.naranja : C.texto],
          ["Auditorías por revisar", porRevisar, "tu veredicto ajusta al Biggy", C.navy],
          ["Cerrados", cerrados, "gestiones guardadas en el Brain", C.verde]].map(([t, v, n, col]) => (
          <div key={t} style={tarjeta}>
            <div style={{ fontSize: 12.5, color: C.suave }}>{t}</div>
            <div style={{ fontSize: 34, fontWeight: 800, color: col, lineHeight: 1.15 }}>{v}</div>
            <div style={{ fontSize: 11.5, color: C.suave }}>{n}</div>
          </div>))}
      </div>

      <div style={{ ...tarjeta, marginBottom: 14, borderColor: porAsignar.length ? "#f1b5ae" : C.borde }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>Por asignar · revisión manual de la ejecutiva</div>
        <div style={{ fontSize: 12.5, color: C.suave, marginBottom: 10 }}>
          Aquí caen los correos sin número de orden, con una orden que no aparece en DispatchTrack, con comuna fuera de RM y V región, o de un remitente sin regla
          en Automatizaciones. La ejecutiva elige el CECO, y con él el supervisor según el Mantenedor.
        </div>
        {porAsignar.length ? porAsignar.map((x) => <AsignarFila key={x.clave} x={x} sups={d.listaSups} quien={quien} onListo={cargar} />)
          : <div style={{ fontSize: 13, color: C.verde, fontWeight: 600 }}>Nada por asignar</div>}
      </div>

      <RevisionManual tareas={d.manual} sups={d.sups} quien={quien} onListo={cargar} />

      <Entrenamiento evals={d.evalsLista} modo={d.cfg.biggy_conversa === "activo" ? "activo" : "sombra"} quien={quien} onListo={cargar} />

      <div style={{ ...tarjeta, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "16px 18px 8px" }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>Casos e histórico</div>
          <div style={{ fontSize: 12.5, color: C.suave }}>Haz clic en un caso para ver todo su historial</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
            {[["Desde", "desde"], ["Hasta", "hasta"]].map(([et, k]) => (
              <label key={k} style={{ fontSize: 11, color: C.suave, display: "flex", flexDirection: "column", gap: 3 }}>{et}
                <input type="date" style={inp} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>))}
            <label style={{ fontSize: 11, color: C.suave, display: "flex", flexDirection: "column", gap: 3 }}>Estado
              <select style={inp} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}>
                <option value="todos">Todos (abiertos y cerrados)</option><option value="abiertos">Abiertos</option><option value="cerrados">Cerrados</option></select></label>
            <label style={{ fontSize: 11, color: C.suave, display: "flex", flexDirection: "column", gap: 3, flex: "1 1 220px" }}>Buscar
              <input style={inp} placeholder="Asunto, orden, cliente, CECO o supervisor" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
            <button style={boton(false)} onClick={exportar}>Exportar</button>
          </div>
          <div style={{ fontSize: 12, color: C.suave, marginTop: 8 }}>{lista.length} casos{lista.length > 300 ? " · se muestran los 300 más recientes; Exportar trae todos" : ""}</div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
            <thead><tr><th style={th}>Asunto del correo</th><th style={th}>Orden · zona</th><th style={th}>CECO · supervisor</th><th style={th}>Respuesta</th><th style={th}>SLA {slaH} h</th><th style={th}>Auditoría del Biggy</th></tr></thead>
            <tbody>{lista.slice(0, 300).map((x) => {
              const esta = abierto === x.clave;
              return (
                <Fragment key={x.clave}>
                  <tr style={{ cursor: "pointer", background: esta ? C.navyTenue : x.porAsignar ? C.rojoTenue : undefined }} onClick={() => setAbierto(esta ? null : x.clave)}>
                    <td style={{ ...td, maxWidth: 320 }}><span style={{ color: C.navy, fontWeight: 700 }}>{x.asunto}</span>
                      <div style={{ fontSize: 11.5, color: C.suave }}>{fecha(x.fechaIso)} · {x.canal}{x.cliente ? ` · ${x.cliente}` : ""}{x.caso.nuevo_mensaje_en ? " · ✉ correo nuevo en el hilo" : ""}</div></td>
                    <td style={td}>{x.ordenes || "—"}<div style={{ fontSize: 11.5, color: C.suave }}>{x.zona}</div></td>
                    <td style={td}>{x.cecos.length ? x.cecos.map((k, i) => <div key={k}><b>{k}</b><div style={{ fontSize: 11.5, color: C.suave }}>{x.supervisores[i]}</div></div>) : "—"}</td>
                    <td style={td}><span style={{ color: x.respuesta[1], fontWeight: 600 }}>{x.respuesta[0]}</span><div style={{ fontSize: 11.5, color: C.suave }}>{x.respuesta[2]}</div></td>
                    <td style={{ ...td, color: x.sla[1], fontWeight: 600, fontSize: 12 }}>{x.sla[0]}</td>
                    <td style={td}><span style={{ color: x.auditoria[1], fontWeight: 600 }}>{x.auditoria[0]}</span>
                      {x.veredicto && <div style={{ fontSize: 11.5, color: C.suave }}>Tu veredicto: {({ justa: "justa", exagerada: "demasiado exigente", blanda: "debió ser más exigente" })[x.veredicto.veredicto] || x.veredicto.veredicto}</div>}</td>
                  </tr>
                  {esta && <tr><td colSpan={6} style={{ padding: 0 }}><Historial x={x} sups={d.listaSups} quien={quien} onListo={cargar} /></td></tr>}
                </Fragment>);
            })}
            {!lista.length && <tr><td colSpan={6} style={{ ...td, color: C.suave }}>No hay casos con estos filtros.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Asignar (o reasignar) un caso: la ejecutiva elige el CECO ───────────────
function SelectorCeco({ sups, valor, onCambio }) {
  return (
    <select style={inp} value={valor} onChange={(e) => onCambio(e.target.value)}>
      <option value="">— Elegir CECO —</option>
      <option value={CECO_EQUIPO}>{CECO_EQUIPO} · Equipo Cuidado al Cliente (se responde desde el Brain)</option>
      {sups.map((s) => <option key={s.ceco} value={s.ceco} disabled={!s.correos}>{s.ceco} · {s.supervisor || "sin supervisor"}</option>)}
    </select>
  );
}
async function pedirAsignacion(x, ceco, cliente, quien) {
  await api(`cc_casos_cl?id=eq.${x.caso.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ceco_manual: ceco, cliente_manual: cliente || null, estado: "asignar", asignado_por: quien }) });
}
function AsignarFila({ x, sups, quien, onListo }) {
  const [ceco, setCeco] = useState("");
  const [cliente, setCliente] = useState(x.cliente || "");
  const [msg, setMsg] = useState("");
  const asignar = async () => {
    if (!ceco) { setMsg("Elige el CECO."); return; }
    try { await pedirAsignacion(x, ceco, cliente.trim(), quien);
      setMsg(esEquipo(ceco) ? `✓ Asignado a ${ceco}: en unos 5 minutos queda listo para responder desde el Brain.` : `✓ Asignado a ${ceco}: en unos 5 minutos baja la tarea a la bitácora.`); onListo(); }
    catch (e) { setMsg("No se pudo asignar: " + e.message); }
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 2fr) minmax(200px, 1.5fr) auto", gap: 10, alignItems: "center", padding: "10px 0", borderTop: `1px solid ${C.borde}` }}>
      <div><div style={{ fontWeight: 700, color: C.navy, fontSize: 13 }}>{x.asunto}</div>
        <div style={{ fontSize: 11.5, color: C.suave }}>{fecha(x.fechaIso)} · {x.de}{x.ordenes ? ` · orden ${x.ordenes}` : ""}</div>
        <div style={{ fontSize: 12, color: C.rojo }}>{x.caso.motivo}</div></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <SelectorCeco sups={sups} valor={ceco} onCambio={setCeco} />
        <input style={{ ...inp, width: 120 }} placeholder="Cliente" value={cliente} onChange={(e) => setCliente(e.target.value)} />
      </div>
      <div><button style={boton(true)} onClick={asignar}>Asignar</button>{msg && <div style={{ fontSize: 11.5, marginTop: 4, color: msg.startsWith("✓") ? C.verde : C.rojo }}>{msg}</div>}</div>
    </div>
  );
}

// ── Historial del caso + seguimiento ───────────────────────────────────────
function Historial({ x, sups, quien, onListo }) {
  const [eventos, setEventos] = useState(null);
  const [fotos, setFotos] = useState([]);
  const [verCorreo, setVerCorreo] = useState(false);
  const [charla, setCharla] = useState([]);
  const rb = x.respuestasBrain || [];
  useEffect(() => { let vivo = true; suave(`postventa_mensajes_cl?card_id=eq.${encodeURIComponent(x.clave)}&select=*&order=creado_en`, []).then((l) => vivo && setCharla(l || [])); return () => { vivo = false; }; }, [x.clave]);
  useEffect(() => {
    let vivo = true;
    suave(`postventa_eventos_cl?card_id=eq.${encodeURIComponent(x.clave)}&select=tipo,detalle,creado_en&order=creado_en`, []).then((e) => vivo && setEventos(e));
    Promise.all(x.tareas.flatMap((t) => (t.fotos || []).map((p) => urlFirmada(p).then((u) => ({ p, u }))))).then((l) => vivo && setFotos(l));
    return () => { vivo = false; };
  }, [x.clave]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ev = eventos || [];
  const primero = (tipo) => ev.find((e) => e.tipo === tipo);
  const c = x.caso, ts = x.tareas;
  const resp = ts.filter((t) => t.respondida_en);
  const aud = ts.find((t) => t.revision_calificacion);
  let pasos;
  if (x.tipo === "nuevo") {
    pasos = [
      ["Caso creado", c.origen === "portal"
        ? `${fecha(c.recibido_en)} · solicitud #${c.ticket_id || "?"} del portal (${c.ticket_tipo || "—"}) · OT ${c.ot || "—"} · de ${c.contacto_nombre || "—"} <${c.contacto_correo || "sin correo"}>${c.contacto_telefono ? ` · ${c.contacto_telefono}` : ""}${c.resumen ? `. Pide: ${c.resumen}` : ""}${c.estado_portal ? ` · estado en el portal: ${c.estado_portal}` : ""}`
        : `${fecha(c.recibido_en)} · llegó por correo de ${c.de_nombre || c.de_correo}${c.resumen ? `. Pide: ${c.resumen}` : ""}`, "hecho"],
      ["El Biggy lo asignó", c.estado === "por_asignar" ? `Por asignar: ${c.motivo || "—"}` : c.regla_txt ? `${c.regla_txt} · CECO ${x.cecos.join(", ") || "—"}` : (primero("asignacion") || {}).detalle || "—", c.estado === "por_asignar" ? "observado" : x.cecos.length ? "hecho" : "pendiente"],
      x.equipo ? ["Lo responde el equipo", "Equipo Cuidado al Cliente, desde el Brain (sin tarea en la bitácora)", "hecho"] : ["Enviado al supervisor", ts.length ? ts.map((t) => `Tarea a ${(sups.find((s) => claveCeco(s.ceco) === claveCeco(t.ceco)) || {}).supervisor || t.ceco} · ${fecha(t.creada_en)}`).join(" · ") : "Todavía no", ts.length ? "hecho" : "pendiente"],
      x.equipo ? ["El equipo respondió", rb.length ? rb.map((r) => `${fecha(r.creado_en)} · ${r.por || "Equipo"} · «${String(r.texto).slice(0, 300)}»${r.estado === "error" ? ` · no se pudo enviar: ${r.error || ""}` : r.estado === "por_enviar" ? " · enviando…" : ""}`).join(" · ") : "Sin respuesta todavía", rb.some((r) => r.estado === "enviada") ? "hecho" : rb.some((r) => r.estado === "error") ? "observado" : "pendiente"]
      : ["El supervisor respondió", resp.length ? resp.map((t) => `${fecha(t.respondida_en)} · «${String(t.respuesta || "").slice(0, 300)}»`).join(" · ") : "Sin respuesta todavía", resp.length ? "hecho" : "pendiente"],
      x.equipo ? ["Comentario del Biggy", rb.filter((r) => r.comentario_biggy).map((r) => r.comentario_biggy).join(" · ") || "Lo deja cuando sale la respuesta (no la bloquea)", rb.some((r) => r.comentario_biggy) ? "hecho" : "pendiente"]
      : ["Auditoría del Biggy", aud ? `${CALIF[aud.revision_calificacion][0]}${aud.revision_esta ? `. Está: ${aud.revision_esta}` : ""}${aud.revision_falta ? `. Falta: ${aud.revision_falta}` : ""}` : "Sin auditoría todavía",
        aud ? (aud.revision_calificacion === "correcta" ? "hecho" : "observado") : "pendiente"],
      ["Respuesta al mandante", c.respuesta_texto ? `${fecha(c.cerrado_en)} · en el mismo hilo · «${c.respuesta_texto.slice(0, 400)}»` : x.equipo ? "Sale desde postventa@ cuando el equipo la envía" : "Sale cuando el Biggy aprueba la respuesta", c.respuesta_texto ? "hecho" : "pendiente"],
      ["Cierre", c.estado === "cerrado" ? `${fecha(c.cerrado_en)}${c.nuevo_mensaje_en ? ` · llegó un correo nuevo el ${fecha(c.nuevo_mensaje_en)}` : ""}` : "Abierto", c.estado === "cerrado" ? "hecho" : "pendiente"],
    ];
  } else {
    pasos = [
      ["Caso creado", `${fecha(c.creado_en)} · llegó por ${c.canal === "formulario" ? "el formulario del cliente" : "correo"}${c.biggy_resumen ? `. Pide: ${c.biggy_resumen}` : ""}`, "hecho"],
      ["El Biggy lo asignó", `${x.ordenes ? `Orden ${x.ordenes}` : "Sin orden"}${x.zona ? ` · ${x.zona}` : ""} · CECO ${c.ceco || "—"}`, c.ceco ? "hecho" : "pendiente"],
      ["Enviado al supervisor", "Por Pipefy · sin registro de hora", "sin_registro"],
      ["El supervisor respondió", c.respuesta ? `Registrada en Pipefy · «${String(c.respuesta).slice(0, 300)}»` : "Sin respuesta en Pipefy", c.respuesta ? "hecho" : "pendiente"],
      ["Auditoría del Biggy", c.revision_calificacion ? `${CALIF[c.revision_calificacion][0]}${c.revision_falta ? `. Falta: ${c.revision_falta}` : ""}` : "Sin auditoría", c.revision_calificacion ? (c.revision_calificacion === "correcta" ? "hecho" : "observado") : "pendiente"],
      ["Respuesta al mandante", "Por Pipefy · sin registro", "sin_registro"],
      ["Cierre", c.cerrado_en ? `Cerrado en Pipefy · ${fecha(c.cerrado_en)}` : `Abierto en Pipefy${c.fase ? ` (${c.fase})` : ""}`, c.cerrado_en ? "hecho" : "pendiente"],
    ];
  }
  const ETQ = { hecho: ["Hecho", C.verde], pendiente: ["Pendiente", C.ambar], observado: ["Observado", C.rojo], sin_registro: ["Sin registro", C.gris] };
  return (
    <div style={{ background: C.grisTenue, padding: "14px 18px", borderBottom: `1px solid ${C.borde}` }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 10 }}>Historial del caso · {x.asunto}</div>
      <div style={{ display: "grid", gap: 8 }}>
        {pasos.map(([t, det, est], i) => {
          const clic = i === 0 && x.tipo === "nuevo";
          return (
          <div key={t} onClick={clic ? () => setVerCorreo(!verCorreo) : undefined} title={clic ? "Ver el correo completo y sus adjuntos" : undefined}
            style={{ display: "grid", gridTemplateColumns: "26px 1fr auto", gap: 10, alignItems: "center", background: "#fff", border: `1px solid ${clic ? C.navy : C.borde}`, borderRadius: 10, padding: "8px 12px", cursor: clic ? "pointer" : "default" }}>
            <span style={{ width: 24, height: 24, borderRadius: 12, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800,
              background: est === "hecho" ? C.verde : est === "observado" ? C.rojo : C.grisTenue, color: ["hecho", "observado"].includes(est) ? "#fff" : C.suave }}>{i + 1}</span>
            <div><div style={{ fontSize: 13, fontWeight: 700 }}>{t}</div><div style={{ fontSize: 12, color: C.suave, whiteSpace: "pre-wrap" }}>{det}</div></div>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: ETQ[est][1] }}>{clic ? (verCorreo ? "Ocultar el correo ▲" : `Ver el correo${(c.adjuntos_archivos || []).length ? ` y ${(c.adjuntos_archivos || []).length} adjunto(s)` : ""} ▼`) : ETQ[est][0]}</span>
          </div>); })}
      </div>
      {verCorreo && x.tipo === "nuevo" && <CorreoCompleto c={c} />}
      {fotos.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {fotos.map((p) => p.u ? <a key={p.p} href={p.u} target="_blank" rel="noreferrer"><img src={p.u} alt="evidencia" style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.borde}` }} /></a>
            : <span key={p.p} style={{ fontSize: 11.5, color: C.rojo }}>No se pudo abrir {p.p.split("/").pop()}</span>)}
        </div>)}
      {ev.length > 0 && (
        <details style={{ marginTop: 10, fontSize: 12, color: C.suave }}>
          <summary style={{ cursor: "pointer", fontWeight: 700, color: C.navy }}>Todo lo que hizo el Biggy ({ev.length})</summary>
          {ev.map((e, i) => <div key={i} style={{ marginTop: 4 }}><b>{fecha(e.creado_en)}</b> · {e.detalle}</div>)}
        </details>)}
      {charla.length > 0 && <Conversacion mensajes={charla} sups={sups} />}
      {x.equipo && <ResponderBrain x={x} quien={quien} onListo={onListo} />}
      <Seguimiento x={x} sups={sups} quien={quien} onListo={onListo} />
    </div>
  );
}

// ── Revisión manual: el Biggy no estaba seguro o la respuesta volvió a fallar ──
// La ejecutiva decide: aprobar (sale al cliente) o devolver al supervisor con su comentario.
function RevisionManual({ tareas, sups, quien, onListo }) {
  if (!tareas.length) return null;
  return (
    <div style={{ ...tarjeta, marginBottom: 14, borderColor: "#f1b5ae" }}>
      <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>Revisión manual · decide la ejecutiva</div>
      <div style={{ fontSize: 12.5, color: C.suave, marginBottom: 6 }}>
        Respuestas que el Biggy no aprobó solo: no estaba seguro, o el supervisor ya la corrigió una vez y sigue incompleta. Si la apruebas, sale al cliente; si la devuelves, vuelve a la bitácora con tu comentario.
      </div>
      {tareas.map((t) => <FilaManual key={t.id} t={t} sup={(sups[claveCeco(t.ceco)] || {}).supervisor} quien={quien} onListo={onListo} />)}
    </div>
  );
}
function FilaManual({ t, sup, quien, onListo }) {
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState("");
  const registrar = async (tipo, detalle) => {
    await api("postventa_eventos_cl", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ card_id: t.card_id, tarea_id: t.id, tipo, detalle }) }).catch(() => {});
  };
  const aprobar = async () => {
    if (!window.confirm("¿Aprobar esta respuesta? Sale al cliente desde postventa@ en unos minutos.")) return;
    try {
      await api(`postventa_tareas_cl?id=eq.${t.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ estado: "aprobada", aprobada_en: new Date().toISOString() }) });
      await registrar("revision", `${quien} aprobó a mano la respuesta de ${t.ceco}${nota.trim() ? `: ${nota.trim()}` : ""}`);
      onListo();
    } catch (e) { setMsg("No se pudo aprobar: " + e.message); }
  };
  const devolver = async () => {
    if (nota.trim().length < 10) { setMsg("Escribe qué le falta (al menos 10 letras): el supervisor lo ve en su bitácora."); return; }
    try {
      await api(`postventa_tareas_cl?id=eq.${t.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ estado: "devuelta", revision_falta: nota.trim().slice(0, 300), veces_devuelta: Number(t.veces_devuelta || 0) + 1 }) });
      await api("postventa_mensajes_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ tarea_id: t.id, card_id: t.card_id, de: "ejecutiva", autor: quien, texto: nota.trim(), visible: true }) });
      await registrar("revision", `${quien} devolvió la respuesta a ${t.ceco}: ${nota.trim()}`);
      onListo();
    } catch (e) { setMsg("No se pudo devolver: " + e.message); }
  };
  return (
    <div style={{ borderTop: `1px solid ${C.borde}`, padding: "10px 0", display: "grid", gap: 6 }}>
      <div><span style={{ fontWeight: 700, color: C.navy }}>{t.titulo || "(sin asunto)"}</span>
        <span style={{ fontSize: 11.5, color: C.suave }}> · {t.ceco}{sup ? ` · ${sup}` : ""}{t.cliente ? ` · ${t.cliente}` : ""} · respondió {fecha(t.respondida_en)}</span></div>
      <div style={{ fontSize: 12.5, background: C.grisTenue, borderRadius: 8, padding: "6px 10px", whiteSpace: "pre-wrap" }}>{t.respuesta || "—"}</div>
      <div style={{ fontSize: 12, color: C.rojo }}>{[t.revision_calificacion && (CALIF[t.revision_calificacion] ? CALIF[t.revision_calificacion][0] : t.revision_calificacion), t.revision_razon, t.revision_falta && `Falta: ${t.revision_falta}`].filter(Boolean).join(" · ")}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input style={{ ...inp, flex: "1 1 320px" }} placeholder="Tu comentario (obligatorio para devolver; el supervisor lo ve)" value={nota} onChange={(e) => setNota(e.target.value)} />
        <button style={boton(true, C.verde)} onClick={aprobar}>Aprobar: sale al cliente</button>
        <button style={boton(false, C.rojo)} onClick={devolver}>Devolver al supervisor</button>
      </div>
      {msg && <div style={{ fontSize: 12, color: C.rojo, fontWeight: 600 }}>{msg}</div>}
    </div>
  );
}

// ── Conversación con el supervisor (4c): cada ida y vuelta con fecha y hora ──
function Conversacion({ mensajes, sups }) {
  const QUIEN = { supervisor: ["Supervisor", C.navy, "#fff"], biggy: ["Biggy", C.naranja, C.naranjaTenue], ejecutiva: ["Cuidado al Cliente", C.verde, C.verdeTenue] };
  return (
    <div style={{ marginTop: 10, background: "#fff", border: `1px solid ${C.borde}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 8 }}>Conversación con el supervisor</div>
      <div style={{ display: "grid", gap: 8 }}>
        {mensajes.map((m) => { const [et, col, bg] = QUIEN[m.de] || [m.de, C.gris, "#fff"]; return (
          <div key={m.id} style={{ justifySelf: m.de === "supervisor" ? "start" : "end", maxWidth: "80%", background: m.visible ? bg : "#fff", border: `1px ${m.visible ? "solid" : "dashed"} ${col}`, borderRadius: 10, padding: "8px 10px" }}>
            <div style={{ fontSize: 11, color: col, fontWeight: 700 }}>{et}{m.autor && m.de !== "biggy" ? ` · ${m.autor}` : ""} · {fecha(m.creado_en)}{!m.visible ? " · borrador en sombra (el supervisor no lo vio)" : ""}</div>
            <div style={{ fontSize: 12.5, whiteSpace: "pre-wrap" }}>{m.texto}</div>
          </div>); })}
      </div>
    </div>
  );
}

// ── Entrenamiento del Biggy: cuántas calificaciones coinciden con Control y Gestión ──
// Se cuenta el último veredicto de cada caso; «justa» = coincide. Por semana (lunes a domingo).
function Entrenamiento({ evals, modo, quien, onListo }) {
  const [msgModo, setMsgModo] = useState("");
  const cambiarModo = async () => {
    const nuevo = modo === "activo" ? "sombra" : "activo";
    if (!window.confirm(nuevo === "activo"
      ? "¿Activar la conversación? Desde ahora, cuando el Biggy devuelva una respuesta, el supervisor verá su mensaje en la tarea de la bitácora."
      : "¿Volver a modo sombra? El Biggy seguirá redactando sus mensajes, pero el supervisor no los verá.")) return;
    try {
      await api("postventa_config_cl?on_conflict=clave", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ clave: "biggy_conversa", valor: nuevo }]) });
      await api("cc_cambios_cl", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ mantenedor: "entrenamiento", detalle: `Conversación del Biggy con el supervisor: ${modo} → ${nuevo}`, por: quien }) });
      setMsgModo(nuevo === "activo" ? "✓ Conversación activa (en un minuto la ven los supervisores)." : "✓ Volvió a modo sombra."); onListo();
    } catch (e) { setMsgModo("No se pudo cambiar: " + e.message); }
  };
  const ult = {};
  for (const e of evals || []) ult[e.card_id] = e;           // vienen por fecha: queda el último
  const lista = Object.values(ult);
  const lunes = (iso) => { const d = new Date(new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ }) + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const sem = {};
  for (const e of lista) { const k = lunes(e.creado_en); (sem[k] = sem[k] || { justa: 0, exagerada: 0, blanda: 0 })[e.veredicto] = (sem[k][e.veredicto] || 0) + 1; }
  const semanas = Object.keys(sem).sort().slice(-8);
  const tot = lista.reduce((a, e) => { a[e.veredicto] = (a[e.veredicto] || 0) + 1; return a; }, {});
  const n = (tot.justa || 0) + (tot.exagerada || 0) + (tot.blanda || 0);
  const pct = (o) => { const t = (o.justa || 0) + (o.exagerada || 0) + (o.blanda || 0); return t ? Math.round(100 * (o.justa || 0) / t) : null; };
  const color = (p) => (p == null ? C.gris : p >= 85 ? C.verde : p >= 70 ? C.ambar : C.rojo);
  const p = pct(tot);
  return (
    <div style={{ ...tarjeta, marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>Entrenamiento del Biggy</div>
          <div style={{ fontSize: 12.5, color: C.suave }}>Cuántas calificaciones del Biggy coinciden con las de Control y Gestión («auditoría justa»). Cada veredicto con comentario se le entrega al Biggy como corrección.</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 34, fontWeight: 800, color: color(p), lineHeight: 1.1 }}>{p == null ? "—" : `${p}%`}</div>
          <div style={{ fontSize: 11.5, color: C.suave }}>coincide · {n} casos evaluados · {tot.exagerada || 0} demasiado exigente · {tot.blanda || 0} debió ser más exigente</div>
        </div>
      </div>
      {semanas.length > 0 ? (
        <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "flex-end", overflowX: "auto" }}>
          {semanas.map((k) => { const q = pct(sem[k]), t = (sem[k].justa || 0) + (sem[k].exagerada || 0) + (sem[k].blanda || 0); return (
            <div key={k} style={{ flex: "1 0 70px", textAlign: "center" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: color(q) }}>{q}%</div>
              <div style={{ height: 70, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ width: 26, height: `${Math.max(4, q * 0.7)}px`, background: color(q), borderRadius: "4px 4px 0 0" }} /></div>
              <div style={{ fontSize: 11, color: C.suave }}>sem. {k.slice(8, 10)}-{MESES[Number(k.slice(5, 7)) - 1]}</div>
              <div style={{ fontSize: 10.5, color: C.tenue }}>{t} caso{t === 1 ? "" : "s"}</div>
            </div>); })}
        </div>)
        : <div style={{ fontSize: 12.5, color: C.suave, marginTop: 8 }}>Todavía no hay veredictos. Se dan en el historial de cada caso, en «Tu seguimiento».</div>}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.borde}` }}>
        <div style={{ flex: "1 1 380px", fontSize: 12.5, color: C.suave }}>
          <b style={{ color: C.navy }}>Conversación con el supervisor: {modo === "activo" ? "activa" : "en modo sombra"}.</b>{" "}
          {modo === "activo" ? "Cuando el Biggy devuelve una respuesta, el supervisor ve su mensaje en la tarea." : "El Biggy redacta su mensaje al supervisor, pero no se le muestra: compáralo en el historial de cada caso antes de activarlo."}
        </div>
        <button style={boton(modo !== "activo")} onClick={cambiarModo}>{modo === "activo" ? "Volver a modo sombra" : "Activar la conversación"}</button>
      </div>
      {msgModo && <div style={{ fontSize: 12, marginTop: 6, color: msgModo.startsWith("✓") ? C.verde : C.rojo, fontWeight: 600 }}>{msgModo}</div>}
    </div>
  );
}

// ── Correo completo: todos los mensajes del hilo y sus adjuntos ─────────────
function CorreoCompleto({ c }) {
  const [msjs, setMsjs] = useState(null);
  const [links, setLinks] = useState({});
  const adj = Array.isArray(c.adjuntos_archivos) ? c.adjuntos_archivos : [];
  useEffect(() => {
    let vivo = true;
    suave(`postventa_correos_cl?hilo_id=eq.${encodeURIComponent(c.hilo_id)}&select=mensaje_id,recibido_en,de_correo,de_nombre,asunto,cuerpo,adjuntos&order=recibido_en`, [])
      .then((l) => vivo && setMsjs(l && l.length ? l : [{ recibido_en: c.recibido_en, de_correo: c.de_correo, de_nombre: c.de_nombre, asunto: c.asunto, cuerpo: c.cuerpo }]));
    Promise.all(adj.filter((a) => a.ruta).map((a) => urlFirmada(a.ruta).then((u) => [a.ruta, u]).catch(() => [a.ruta, null])))
      .then((l) => vivo && setLinks(Object.fromEntries(l)));
    return () => { vivo = false; };
  }, [c.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const esImagen = (a) => /^image\//.test(a.tipo || "") || /\.(jpe?g|png|gif|webp)$/i.test(a.nombre || "");
  return (
    <div style={{ marginTop: 10, background: "#fff", border: `1px solid ${C.navy}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 8 }}>Correo completo{msjs && msjs.length > 1 ? ` · ${msjs.length} mensajes en el hilo` : ""}</div>
      {!msjs ? <div style={{ fontSize: 12, color: C.suave }}>Cargando…</div> : msjs.map((m, i) => (
        <div key={m.mensaje_id || i} style={{ borderTop: i ? `1px solid ${C.borde}` : "none", paddingTop: i ? 10 : 0, marginTop: i ? 10 : 0 }}>
          <div style={{ fontSize: 12, color: C.suave }}><b style={{ color: C.texto }}>{m.de_nombre || m.de_correo}</b>{m.de_nombre ? ` <${m.de_correo}>` : ""} · {fecha(m.recibido_en)}{m.adjuntos ? " · 📎 con adjuntos" : ""}</div>
          <div style={{ fontSize: 13, fontWeight: 700, margin: "2px 0 6px" }}>{m.asunto || "(sin asunto)"}</div>
          <div style={{ fontSize: 12.5, whiteSpace: "pre-wrap", maxHeight: 420, overflow: "auto", background: C.grisTenue, borderRadius: 8, padding: "8px 10px" }}>{m.cuerpo || "(sin texto)"}</div>
        </div>))}
      <div style={{ fontSize: 12.5, fontWeight: 800, color: C.navy, margin: "12px 0 6px" }}>Adjuntos</div>
      {c.adjuntos && c.adjuntos_archivos == null ? <div style={{ fontSize: 12, color: C.ambar }}>El correo trae adjuntos: se están guardando (unos 5 minutos).</div>
        : !adj.length ? <div style={{ fontSize: 12, color: C.suave }}>Sin adjuntos.</div>
        : <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {adj.map((a, i) => a.omitido ? <span key={i} style={{ fontSize: 12, color: C.rojo }}>{a.nombre}: {a.omitido}</span> : (
              <a key={a.ruta} href={links[a.ruta] || undefined} target="_blank" rel="noreferrer" download={a.nombre}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 130, textDecoration: "none", color: C.texto, border: `1px solid ${C.borde}`, borderRadius: 10, padding: 8, fontSize: 11.5 }}>
                {esImagen(a) && links[a.ruta] ? <img src={links[a.ruta]} alt={a.nombre} style={{ width: 110, height: 80, objectFit: "cover", borderRadius: 6 }} />
                  : <span style={{ fontSize: 28 }}>{/pdf/i.test(a.tipo || a.nombre) ? "📄" : /sheet|excel|xls/i.test(a.tipo || a.nombre) ? "📊" : "📎"}</span>}
                <span style={{ textAlign: "center", wordBreak: "break-word", fontWeight: 600 }}>{a.nombre}</span>
                <span style={{ color: C.suave }}>{pesoTxt(a.tamano)} · {links[a.ruta] ? "Ver / descargar" : "…"}</span>
              </a>))}
          </div>}
    </div>
  );
}

// ── Responder desde el Brain (CECO del equipo): sale desde postventa@ en el mismo hilo ──
const MAX_ADJ = 3 * 1024 * 1024;
function ResponderBrain({ x, quien, onListo }) {
  const c = x.caso;
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState([]);
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const pendiente = (x.respuestasBrain || []).some((r) => r.estado === "por_enviar");
  const total = archivos.reduce((a, f) => a + f.size, 0);
  const enviar = async () => {
    if (texto.trim().length < 10) { setMsg("Escribe la respuesta al cliente (al menos 10 letras)."); return; }
    if (total > MAX_ADJ) { setMsg("Los adjuntos superan 3 MB en total: el correo no saldría. Quita alguno o achica las fotos."); return; }
    if (!window.confirm(c.origen === "portal" ? `¿Enviar esta respuesta por correo a ${c.contacto_correo || "el cliente"} desde postventa@bigticket.cl?` : `¿Enviar esta respuesta a ${c.de_nombre || c.de_correo} desde postventa@bigticket.cl, en el mismo hilo?`)) return;
    setEnviando(true); setMsg("");
    try {
      const adj = [];
      for (const f of archivos) {
        const ruta = `cc/${c.id}/respuesta/${Date.now()}_${f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "_")}`;
        const r = await fetch(`${CL_URL}/storage/v1/object/${BUCKET}/${ruta.split("/").map(encodeURIComponent).join("/")}`, {
          method: "POST", headers: { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}`, "Content-Type": f.type || "application/octet-stream", "x-upsert": "true" }, body: f });
        if (!r.ok) throw new Error(`no se pudo subir ${f.name} (${r.status})`);
        adj.push({ nombre: f.name, ruta, tipo: f.type || null, tamano: f.size });
      }
      await api("cc_respuestas_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ caso_id: c.id, texto: texto.trim(), adjuntos: adj, por: quien, estado: "por_enviar" }) });
      setTexto(""); setArchivos([]); setMsg("✓ Respuesta guardada: sale desde postventa@ en unos 5 minutos y queda en el historial."); onListo();
    } catch (e) { setMsg("No se pudo guardar la respuesta: " + e.message); }
    setEnviando(false);
  };
  return (
    <div style={{ marginTop: 12, background: "#fff", border: `1px solid ${C.navy}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy }}>Responder al cliente desde postventa@</div>
      <div style={{ fontSize: 12, color: C.suave, marginBottom: 8 }}>
        {c.origen === "portal" ? `Sale tal cual la escribes, como correo nuevo a ${c.contacto_correo || "(la solicitud no trae correo)"}, con el N° de solicitud y la OT en el asunto.` : `Sale tal cual la escribes, en el mismo hilo del correo${c.de_correo ? ` de ${c.de_correo}` : ""}.`} El Biggy deja un comentario en el historial, pero no la frena.
        {x.cerrado ? " Este caso ya tiene una respuesta: si escribes otra, sale como un nuevo correo en el hilo." : ""}
      </div>
      {c.debe_decir && <div style={{ fontSize: 12, background: C.grisTenue, borderRadius: 8, padding: "6px 10px", marginBottom: 8 }}><b>La respuesta debe decir:</b> {String(c.debe_decir).split("\n").join(" · ")}</div>}
      <textarea rows={6} style={{ ...inp, width: "100%", boxSizing: "border-box", resize: "vertical" }} placeholder="Estimado(a)…" value={texto} onChange={(e) => setTexto(e.target.value)} disabled={pendiente || enviando} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <label style={{ ...boton(false), display: "inline-block" }}>📎 Adjuntar
          <input type="file" multiple style={{ display: "none" }} onChange={(e) => setArchivos([...archivos, ...Array.from(e.target.files || [])])} disabled={pendiente || enviando} /></label>
        {archivos.map((f, i) => <span key={i} style={{ fontSize: 12, background: C.grisTenue, borderRadius: 8, padding: "3px 8px" }}>{f.name} · {pesoTxt(f.size)}
          <button onClick={() => setArchivos(archivos.filter((_, j) => j !== i))} style={{ border: "none", background: "none", cursor: "pointer", color: C.rojo, fontWeight: 700 }}>×</button></span>)}
        {archivos.length > 0 && <span style={{ fontSize: 11.5, color: total > MAX_ADJ ? C.rojo : C.suave }}>{pesoTxt(total)} de 3 MB</span>}
        <span style={{ flex: 1 }} />
        <button style={boton(true)} onClick={enviar} disabled={pendiente || enviando}>{pendiente ? "Enviando…" : enviando ? "Guardando…" : "Enviar respuesta"}</button>
      </div>
      {msg && <div style={{ fontSize: 12, marginTop: 8, color: msg.startsWith("✓") ? C.verde : C.rojo, fontWeight: 600 }}>{msg}</div>}
    </div>
  );
}

function Seguimiento({ x, sups, quien, onListo }) {
  const previo = x.veredicto;
  const [ver, setVer] = useState(previo ? previo.veredicto : "");
  const [porQue, setPorQue] = useState(previo && previo.comentario ? previo.comentario : "");
  const [practica, setPractica] = useState("");
  const [ceco, setCeco] = useState("");
  const [msg, setMsg] = useState("");
  const guardarVeredicto = async (v) => {
    setMsg("");
    if (v !== "justa" && porQue.trim().length < 10) { setMsg("Escribe por qué (al menos 10 letras): con eso el Biggy ajusta su criterio."); return; }
    try {
      await api("postventa_evaluacion_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ card_id: x.clave, tema: "revision", veredicto: v, comentario: porQue.trim() || null, autor: quien }) });
      setMsg(v === "justa" ? "✓ Veredicto guardado" : "✓ Veredicto guardado: el Biggy lo usa como corrección en sus próximas revisiones (unos 10 minutos)."); onListo();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const guardarPractica = async () => {
    if (practica.trim().length < 10) { setMsg("Escribe la buena práctica como una regla corta (al menos 10 letras)."); return; }
    try {
      await api("cc_buenas_practicas_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ cliente: x.cliente || null, tipo_caso: "postventa", texto: practica.trim(), activa: true, actualizado_por: quien }) });
      await api("cc_cambios_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ mantenedor: "buenas_practicas", detalle: `Nueva desde el caso «${x.asunto}»: ${practica.trim().slice(0, 300)}`, por: quien }) });
      if (ver) await api("postventa_evaluacion_cl", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ card_id: x.clave, tema: "revision", veredicto: ver, comentario: practica.trim(), autor: quien }) });
      setPractica(""); setMsg("✓ Buena práctica guardada: el Biggy la usa desde su próxima auditoría."); onListo();
    } catch (e) { setMsg("No se pudo guardar: " + e.message); }
  };
  const reasignar = async () => {
    if (!ceco) { setMsg("Elige el CECO nuevo."); return; }
    if (!window.confirm(`¿Reasignar «${x.asunto}» a ${ceco}? Las tareas sin responder del CECO anterior se cierran como reasignadas.`)) return;
    try { await pedirAsignacion(x, ceco, x.cliente, quien); setMsg(`✓ Reasignado a ${ceco}: en unos 5 minutos baja la tarea nueva.`); onListo(); }
    catch (e) { setMsg("No se pudo reasignar: " + e.message); }
  };
  return (
    <div style={{ marginTop: 12, background: "#fff", border: `1px solid ${C.naranja}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 8 }}>Tu seguimiento: enséñale al Biggy</div>
      {x.calificacion ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {[["justa", "Auditoría justa", C.verde], ["exagerada", "Demasiado exigente", C.ambar], ["blanda", "Debió ser más exigente", C.rojo]].map(([k, et, col]) => (
            <button key={k} onClick={() => { setVer(k); setMsg(""); if (k === "justa") guardarVeredicto(k); }} style={{ ...boton(ver === k, col) }}>{et}</button>))}
          {ver && ver !== "justa" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", width: "100%" }}>
              <input style={{ ...inp, flex: "1 1 320px" }} placeholder={ver === "exagerada" ? "¿Qué no debió exigir? (ej.: si trae la fecha de entrega, no exigir el motivo)" : "¿Qué debió exigir? (ej.: la respuesta debe decir la comuna)"}
                value={porQue} onChange={(e) => setPorQue(e.target.value)} />
              <button style={boton(true)} onClick={() => guardarVeredicto(ver)}>Guardar veredicto</button>
            </div>)}
        </div>) : <div style={{ fontSize: 12, color: C.suave, marginBottom: 8 }}>El Biggy todavía no audita una respuesta de este caso.</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input style={{ ...inp, flex: "1 1 320px" }} placeholder="Buena práctica para el Biggy (ej.: si la orden figura entregada, pedir la foto o la firma)" value={practica} onChange={(e) => setPractica(e.target.value)} />
        <button style={boton(true)} onClick={guardarPractica}>Guardar buena práctica</button>
      </div>
      {x.tipo === "nuevo" && x.abierto && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
          <SelectorCeco sups={sups} valor={ceco} onCambio={setCeco} />
          <button style={boton(false)} onClick={reasignar}>Reasignar caso</button>
        </div>)}
      {msg && <div style={{ fontSize: 12, marginTop: 8, color: msg.startsWith("✓") ? C.verde : C.rojo, fontWeight: 600 }}>{msg}</div>}
    </div>
  );
}
