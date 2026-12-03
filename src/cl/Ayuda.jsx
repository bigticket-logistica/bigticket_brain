// Ayuda · Brain Chile: botón flotante «❓ Ayuda» con el asistente (proceso ayuda-cl del VPS).
// Se pregunta escribiendo, pegando capturas (Ctrl + V) o adjuntando imágenes y PDF. El asistente responde con el manual
// del Brain y consulta datos en solo lectura; lo que no sabe lo deriva a Camilo, que responde en «Derivadas».
import { useEffect, useRef, useState } from "react";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";
const H = { apikey: CL_KEY, Authorization: `Bearer ${CL_KEY}` };
async function api(path, o = {}) {
  const r = await fetch(`${CL_URL}/rest/v1/${path}`, { method: o.method || "GET", headers: { ...H, "Content-Type": "application/json", ...(o.headers || {}) }, body: o.body });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error((j && (j.message || j.hint)) || `Error ${r.status}`);
  return j;
}
const rpc = (fn, b) => api(`rpc/${fn}`, { method: "POST", body: JSON.stringify(b || {}) });
const NAVY = "#002E5D", NAR = "#FF6600", BORDE = "#e4e7ec", TENUE = "#94a3b8";
const hora = (t) => new Date(t).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const TIPOS = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/;

async function subir(file) {
  const ext = (file.name || "").split(".").pop() || (file.type.includes("pdf") ? "pdf" : "png");
  const path = `${new Date().toISOString().slice(0, 10)}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext.toLowerCase()}`;
  const r = await fetch(`${CL_URL}/storage/v1/object/ayuda-cl/${path}`, { method: "POST", headers: { ...H, "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!r.ok) throw new Error("No se pudo subir el adjunto");
  return { path, nombre: file.name || "captura.png", tipo: file.type };
}

// Texto con **negritas** y saltos de línea (respuestas del asistente)
function Texto({ t }) {
  return <>{String(t || "").split("\n").map((l, i) => <div key={i} style={{ minHeight: l ? undefined : 8 }}>{l.split(/(\*\*[^*]+\*\*)/).map((p, k) => p.startsWith("**") ? <b key={k}>{p.slice(2, -2)}</b> : p)}</div>)}</>;
}

export default function AyudaCL({ usuario, app = "brain" }) {
  const email = String(usuario?.email || "").toLowerCase();
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState("chat");           // chat · historial · derivadas
  const [conv, setConv] = useState(null), [msgs, setMsgs] = useState([]), [lista, setLista] = useState([]);
  const [texto, setTexto] = useState(""), [adj, setAdj] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [esCamilo, setEsCamilo] = useState(false), [deriv, setDeriv] = useState([]), [resp, setResp] = useState("");
  const fin = useRef(null), inFile = useRef(null);

  useEffect(() => { if (!email) return;
    api("ca_config_cl?clave=eq.ayuda_derivar_a&select=valor").then((r) => setEsCamilo(String(r?.[0]?.valor || "").toLowerCase().split(",").map((x) => x.trim()).includes(email))).catch(() => {});
  }, [email]);
  const cargarLista = () => api(`ayuda_conversaciones_cl?usuario_email=eq.${encodeURIComponent(email)}&select=*&order=actualizado_at.desc&limit=30`).then(setLista).catch(() => {});
  const cargarDeriv = () => api("ayuda_conversaciones_cl?estado=eq.derivada&select=*&order=actualizado_at.desc&limit=50").then(setDeriv).catch(() => {});
  const cargarMsgs = (c) => c && api(`ayuda_mensajes_cl?conversacion_id=eq.${c}&select=*&order=id`).then(setMsgs).catch(() => {});
  useEffect(() => { if (abierto) { cargarLista(); if (esCamilo) cargarDeriv(); } }, [abierto, esCamilo]);   // eslint-disable-line react-hooks/exhaustive-deps
  // mientras haya una pregunta sin responder, se revisa cada 3 s
  const pendiente = msgs.some((m) => m.estado === "pendiente");
  useEffect(() => { if (!conv) return undefined; cargarMsgs(conv); const t = setInterval(() => cargarMsgs(conv), pendiente ? 3000 : 15000); return () => clearInterval(t); }, [conv, pendiente]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [msgs.length, abierto]);

  const agregar = async (files) => {
    setErr("");
    for (const f of Array.from(files || [])) {
      if (!TIPOS.test(f.type)) { setErr("Solo se pueden adjuntar imágenes (PNG, JPG) o PDF. Si es un Word o Excel, guárdalo como PDF o pega una captura."); continue; }
      if (f.size > 10 * 1024 * 1024) { setErr("El archivo pesa más de 10 MB."); continue; }
      setAdj((a) => [...a, { file: f, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : null }]);
    }
  };
  const enviar = async () => {
    if (!texto.trim() && !adj.length) return;
    setBusy(true); setErr("");
    try {
      const subidos = []; for (const a of adj) subidos.push(await subir(a.file));
      const c = await rpc("fn_ayuda_preguntar", { p_conv: conv, p_email: email, p_nombre: usuario?.nombre || email, p_app: app, p_texto: texto.trim() || null, p_adjuntos: subidos });
      setConv(c); setTexto(""); setAdj([]); await cargarMsgs(c); cargarLista();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const responderCamilo = async (cerrar) => {
    if (!resp.trim() && !cerrar) return;
    try { if (resp.trim()) await rpc("fn_ayuda_responder_camilo", { p_conv: conv, p_texto: resp.trim(), p_cerrar: cerrar });
      else await rpc("fn_ayuda_responder_camilo", { p_conv: conv, p_texto: "Cerrada por Camilo.", p_cerrar: true });
      setResp(""); cargarMsgs(conv); cargarDeriv(); } catch (e) { setErr(e.message); }
  };
  if (!email) return null;
  const convActual = [...lista, ...deriv].find((c) => c.id === conv);
  const ajena = convActual && convActual.usuario_email !== email;
  const nDeriv = deriv.length;

  return (
    <>
      <button onClick={() => setAbierto(!abierto)} title="Ayuda: pregunta cómo se usa el Brain"
        style={{ position: "fixed", right: 20, bottom: 20, zIndex: 9998, background: NAR, color: "#fff", border: "none", borderRadius: 999, padding: "12px 18px", fontWeight: 800, fontSize: 14, boxShadow: "0 6px 18px rgba(0,0,0,.18)", cursor: "pointer", fontFamily: "inherit" }}>
        {abierto ? "✕ Cerrar ayuda" : "❓ Ayuda"}{esCamilo && nDeriv > 0 && !abierto ? ` · ${nDeriv}` : ""}
      </button>
      {abierto && (
        <div style={{ position: "fixed", right: 20, bottom: 76, zIndex: 9999, width: "min(440px, calc(100vw - 32px))", height: "min(640px, calc(100vh - 110px))", background: "#fff", border: `1px solid ${BORDE}`, borderRadius: 16, boxShadow: "0 12px 40px rgba(0,0,0,.22)", display: "flex", flexDirection: "column", overflow: "hidden", fontFamily: "inherit" }}>
          <div style={{ background: NAVY, color: "#fff", padding: "12px 14px" }}>
            <div style={{ fontWeight: 800 }}>Ayuda del Brain</div>
            <div style={{ fontSize: 12, opacity: 0.85 }}>Pregunta dónde está algo o cómo se usa. Puedes pegar capturas (Ctrl + V) o adjuntar imágenes y PDF.</div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              {[["chat", "Conversación"], ["historial", "Mis preguntas"], ...(esCamilo ? [["derivadas", `Derivadas${nDeriv ? ` (${nDeriv})` : ""}`]] : [])].map(([k, t]) => (
                <button key={k} onClick={() => { setVista(k); if (k === "derivadas") cargarDeriv(); if (k === "historial") cargarLista(); }}
                  style={{ background: vista === k ? "#fff" : "transparent", color: vista === k ? NAVY : "#fff", border: "1px solid rgba(255,255,255,.5)", borderRadius: 999, padding: "4px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t}</button>))}
              <span style={{ flex: 1 }} />
              <button onClick={() => { setConv(null); setMsgs([]); setVista("chat"); }} style={{ background: "transparent", color: "#fff", border: "none", fontSize: 12, cursor: "pointer", textDecoration: "underline", fontFamily: "inherit" }}>Nueva pregunta</button>
            </div>
          </div>

          {vista !== "chat" ? (
            <div style={{ flex: 1, overflowY: "auto", padding: 10 }}>
              {(vista === "historial" ? lista : deriv).map((c) => (
                <div key={c.id} onClick={() => { setConv(c.id); setVista("chat"); }} style={{ border: `1px solid ${BORDE}`, borderRadius: 10, padding: "8px 10px", marginBottom: 6, cursor: "pointer" }}>
                  <div style={{ fontWeight: 700, color: NAVY, fontSize: 13 }}>{c.tema || "Pregunta"}</div>
                  <div style={{ fontSize: 11.5, color: TENUE }}>{vista === "derivadas" ? `${c.usuario_nombre || c.usuario_email} · ` : ""}{hora(c.actualizado_at)} · {c.estado === "derivada" ? "derivada a Camilo" : c.estado}</div>
                </div>))}
              {(vista === "historial" ? lista : deriv).length === 0 && <div style={{ color: TENUE, fontSize: 13 }}>{vista === "historial" ? "Todavía no has hecho preguntas." : "No hay preguntas derivadas."}</div>}
            </div>
          ) : (
            <>
              <div style={{ flex: 1, overflowY: "auto", padding: 12, background: "#f8fafc" }}>
                {!conv && <div style={{ color: "#475569", fontSize: 13, lineHeight: 1.5 }}>
                  Ejemplos: «¿Dónde asigno el supervisor de un CECO?», «¿Por qué la PHZK92 sale sin empresa?», «¿Cómo enciendo los correos de km no operativos?». También puedes pegar una captura de lo que estás viendo.</div>}
                {msgs.map((m) => {
                  const mio = m.rol === "usuario";
                  return (
                    <div key={m.id} style={{ display: "flex", justifyContent: mio ? "flex-end" : "flex-start", marginBottom: 8 }}>
                      <div style={{ maxWidth: "85%", background: mio ? NAVY : m.rol === "camilo" ? "#fff7ed" : "#fff", color: mio ? "#fff" : "#1f2937", border: mio ? "none" : `1px solid ${m.rol === "camilo" ? "#fdba74" : BORDE}`, borderRadius: 12, padding: "8px 10px", fontSize: 13, lineHeight: 1.45 }}>
                        {m.rol === "camilo" && <div style={{ fontSize: 11, fontWeight: 800, color: "#c2410c", marginBottom: 2 }}>Camilo</div>}
                        {(m.adjuntos || []).length > 0 && <div style={{ fontSize: 11.5, opacity: 0.85, marginBottom: 4 }}>📎 {(m.adjuntos || []).map((a) => a.nombre).join(", ")}</div>}
                        <Texto t={m.texto} />
                        {m.estado === "pendiente" && <div style={{ fontSize: 11.5, opacity: 0.8, marginTop: 4 }}>Pensando la respuesta…</div>}
                        <div style={{ fontSize: 10.5, opacity: 0.6, marginTop: 3, textAlign: "right" }}>{hora(m.creado_at)}</div>
                      </div>
                    </div>);
                })}
                <div ref={fin} />
              </div>
              {err && <div style={{ color: "#b42318", fontSize: 12, padding: "4px 12px" }}>{err}</div>}
              {esCamilo && ajena ? (
                <div style={{ borderTop: `1px solid ${BORDE}`, padding: 10 }}>
                  <textarea value={resp} onChange={(e) => setResp(e.target.value)} rows={3} placeholder={`Respuesta a ${convActual?.usuario_nombre || "la persona"}…`} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${BORDE}`, borderRadius: 10, padding: 8, font: "inherit", fontSize: 13 }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                    <button onClick={() => responderCamilo(false)} style={{ background: NAVY, color: "#fff", border: "none", borderRadius: 10, padding: "8px 12px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Responder</button>
                    <button onClick={() => responderCamilo(true)} style={{ background: "#fff", color: NAVY, border: `1px solid ${BORDE}`, borderRadius: 10, padding: "8px 12px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Responder y cerrar</button>
                  </div>
                </div>
              ) : (
                <div style={{ borderTop: `1px solid ${BORDE}`, padding: 10 }}
                  onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); agregar(e.dataTransfer.files); }}>
                  {adj.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    {adj.map((a, i) => <span key={i} style={{ position: "relative", border: `1px solid ${BORDE}`, borderRadius: 8, padding: a.url ? 0 : "4px 8px", fontSize: 12 }}>
                      {a.url ? <img src={a.url} alt="" style={{ height: 48, borderRadius: 8, display: "block" }} /> : `📄 ${a.file.name}`}
                      <a onClick={() => setAdj(adj.filter((_, k) => k !== i))} style={{ position: "absolute", top: -6, right: -6, background: "#fff", border: `1px solid ${BORDE}`, borderRadius: 999, width: 18, height: 18, fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>×</a>
                    </span>)}
                  </div>}
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder="Escribe tu pregunta… (Enter envía, Mayús + Enter nueva línea)"
                    onPaste={(e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); agregar(fs); } }}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!busy) enviar(); } }}
                    style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${BORDE}`, borderRadius: 10, padding: 8, font: "inherit", fontSize: 13, resize: "none" }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
                    <button onClick={() => inFile.current?.click()} style={{ background: "#fff", color: NAVY, border: `1px solid ${BORDE}`, borderRadius: 10, padding: "7px 10px", fontWeight: 700, cursor: "pointer", fontSize: 12.5, fontFamily: "inherit" }}>📎 Adjuntar</button>
                    <input ref={inFile} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" multiple style={{ display: "none" }} onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
                    <span style={{ fontSize: 11, color: TENUE }}>Imágenes o PDF · también Ctrl + V</span>
                    <span style={{ flex: 1 }} />
                    <button disabled={busy || (!texto.trim() && !adj.length)} onClick={enviar} style={{ background: NAR, color: "#fff", border: "none", borderRadius: 10, padding: "8px 14px", fontWeight: 800, cursor: "pointer", opacity: busy || (!texto.trim() && !adj.length) ? 0.6 : 1, fontFamily: "inherit" }}>{busy ? "Enviando…" : "Enviar"}</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
