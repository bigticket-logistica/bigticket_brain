// Control de AyF: vista de SOLO LECTURA de la Bitácora de Administración y Finanzas.
// Datos de ayf (México) únicamente por funciones (rpc). Validar se hace en la Bitácora.
import { useState, useEffect, useCallback } from "react";
import {
  sesionControl, entrarControl, salirControl,
  resumenMes, resumenIndicadores, resumenVolumen, resumenExcepciones,
  listarPersonas, listarAusencias, pendientesActividades,
} from "./ayfControl";
import { porcentaje, claseSemaforo, textoEstado, diaCorto, lineaQuedoEn } from "./controlAyfVista";

const NAVY = "#002E5D";
const NARANJA = "#FF6600";
const CSS = `
.cay{font-family:'Open Sans',sans-serif;color:#1a1a1a}
.cay h2,.cay h3{font-family:'Poppins',sans-serif;color:${NAVY}}
.cay-card{background:#fff;border:1px solid #e3e6ea;border-radius:10px;padding:16px;margin-bottom:16px}
.cay-top{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
.cay input{font:inherit;padding:8px 10px;border:1px solid #ccd2d9;border-radius:8px}
.cay-btn{background:${NAVY};color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}
.cay-btn.sec{background:#fff;color:${NAVY};border:1px solid ${NAVY}}
.cay-btn:disabled{opacity:.5;cursor:default}
.cay-err{color:#b3261e;margin:8px 0}
.cay-vacio{color:#666;font-size:13px}
.cay-scroll{overflow-x:auto}
.cay table{border-collapse:collapse;width:100%;font-size:13px}
.cay th{text-align:left;background:#f3f5f8;color:${NAVY};padding:6px 8px;border-bottom:2px solid ${NARANJA};white-space:nowrap}
.cay td{padding:6px 8px;border-bottom:1px solid #eef0f3}
.cay-pill{display:inline-block;padding:2px 8px;border-radius:10px;font-weight:700;font-size:12px}
.cay-pill.ok{background:#e3f4e7;color:#1b6b34}.cay-pill.med{background:#fff1d6;color:#8a5a00}
.cay-pill.bajo{background:#fde3e1;color:#b3261e}.cay-pill.sin{background:#eceff3;color:#555}
.cay-info{margin:2px 0 0;font-size:13px;color:#666}
`;

const mesActual = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
};
const lista = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? [x] : []);
const etiqueta = (k) => String(k).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function celda(k, v) {
  if (v === null || v === undefined || v === "") return "—";
  // Semáforo textual que entrega la base (verde / amarillo / rojo): se pinta tal cual.
  if (/semaforo/i.test(k) && typeof v === "string") {
    const c = /verde|ok/i.test(v) ? "ok" : /amarill|ambar|ámbar/i.test(v) ? "med" : /roj|bajo/i.test(v) ? "bajo" : "sin";
    return <span className={"cay-pill " + c}>{v}</span>;
  }
  if (/indice|semaforo/i.test(k) && typeof v === "number") {
    return <span className={"cay-pill " + claseSemaforo(v)}>{porcentaje(v)}</span>;
  }
  if (/^estado$/i.test(k) && typeof v === "string" && textoEstado(v) !== "—") return textoEstado(v);
  if (/validad/i.test(k) && typeof v === "boolean") return v ? "🔒 Validado" : "Pendiente de validar en la Bitácora";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function Tabla({ filas, vacio }) {
  const f = lista(filas);
  if (!f.length) return <p className="cay-vacio">{vacio}</p>;
  const cols = Object.keys(f[0]);
  return (
    <div className="cay-scroll">
      <table>
        <thead><tr>{cols.map((c) => <th key={c}>{etiqueta(c)}</th>)}</tr></thead>
        <tbody>
          {f.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{celda(c, r[c])}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Seccion({ titulo, sub, children }) {
  return (
    <div className="cay-card">
      <div className="sec-title">{titulo}</div>
      {sub && <div className="sec-sub">{sub}</div>}
      {children}
    </div>
  );
}

function Ingreso({ correoInicial, onListo }) {
  const [correo, setCorreo] = useState(correoInicial || "");
  const [clave, setClave] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const entrar = async (e) => {
    e.preventDefault();
    setCargando(true); setError("");
    try { await entrarControl(correo, clave); setClave(""); onListo(); }
    catch (err) { setError(err.message || String(err)); }
    setCargando(false);
  };
  return (
    <form className="cay-card" style={{ maxWidth: 420 }} onSubmit={entrar}>
      <div className="sec-title">Ingreso a Control de AyF</div>
      <div className="sec-sub">Se pide una sola vez; la sesión queda guardada en este navegador.</div>
      <div style={{ display: "grid", gap: 10 }}>
        <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Correo" autoComplete="username" />
        <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Clave" autoComplete="current-password" />
        <button className="cay-btn" disabled={cargando || !correo || !clave}>{cargando ? "Ingresando…" : "Ingresar"}</button>
      </div>
      {error && <div className="cay-err">{error}</div>}
    </form>
  );
}

export default function ControlAyF({ usuario }) {
  const [sesion, setSesion] = useState(undefined); // undefined = comprobando
  const [mes, setMes] = useState(mesActual());
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { sesionControl().then((s) => setSesion(s ? true : false)).catch(() => setSesion(false)); }, []);

  const cargar = useCallback(async () => {
    setCargando(true); setError(""); setDatos(null);
    try {
      const [mesD, ind, vol, exc, per, aus] = await Promise.all([
        resumenMes(mes), resumenIndicadores(mes), resumenVolumen(mes),
        resumenExcepciones(mes), listarPersonas(), listarAusencias(mes),
      ]);
      const personas = lista(per);
      const pend = [];
      for (const p of personas) {
        const id = p.id ?? p.persona_id ?? p.persona;
        if (id === undefined || id === null) continue;
        const r = lista(await pendientesActividades(id));
        r.forEach((x) => pend.push({ ...x, _persona: p.nombre || p.email || String(id) }));
      }
      setDatos({ mesD, ind, vol, exc, per: personas, aus, pend });
    } catch (e) {
      setError(e.message || String(e));
    }
    setCargando(false);
  }, [mes]);

  useEffect(() => { if (sesion) cargar(); }, [sesion, cargar]);

  const salir = async () => { await salirControl(); setSesion(false); setDatos(null); };

  return (
    <div className="pg cay">
      <style>{CSS}</style>
      <div className="sec-title">Control de AyF</div>
      <div className="sec-sub">Vista de solo lectura de la Bitácora de Administración y Finanzas. Para validar registros, usa la Bitácora.</div>
      {sesion === undefined && <p className="cay-vacio">Comprobando sesión…</p>}
      {sesion === false && <Ingreso correoInicial={usuario?.email} onListo={() => setSesion(true)} />}
      {sesion === true && (
        <>
          <div className="cay-top">
            <label>Mes <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></label>
            <button className="cay-btn sec" onClick={cargar} disabled={cargando}>Actualizar</button>
            <button className="cay-btn sec" onClick={salir}>Cerrar sesión de Control</button>
          </div>
          {cargando && <p className="cay-vacio">Cargando…</p>}
          {error && <div className="cay-err">{error}</div>}
          {datos && !error && (
            <>
              <Seccion titulo="Indicadores por persona" sub="El semáforo lo entrega la base.">
                <Tabla filas={datos.ind} vacio="Sin indicadores en este mes." />
              </Seccion>
              <Seccion titulo="Registros del mes por persona y día" sub="Solo se mira: 🔒 Validado o «Pendiente de validar en la Bitácora».">
                <Tabla filas={datos.mesD} vacio="Sin registros en este mes." />
              </Seccion>
              <Seccion titulo="Volumen"><Tabla filas={datos.vol} vacio="Sin cantidades registradas." /></Seccion>
              <Seccion titulo="Excepciones y observaciones">
                <Tabla filas={datos.exc} vacio="Sin excepciones ni observaciones." />
              </Seccion>
              <Seccion titulo="Personas"><Tabla filas={datos.per} vacio="Sin personas." /></Seccion>
              <Seccion titulo="Ausencias"><Tabla filas={datos.aus} vacio="Sin ausencias en este mes." /></Seccion>
              <Seccion titulo="Pendientes de días anteriores">
                {!datos.pend.length ? <p className="cay-vacio">Sin actividades pendientes de días anteriores.</p> : (
                  datos.pend.map((x, i) => (
                    <div key={i} style={{ marginBottom: 10 }}>
                      <strong>{x._persona}</strong> · {x.actividad}
                      {x.dia && <span className="cay-info"> · pendiente desde {diaCorto(x.dia)}</span>}
                      {lineaQuedoEn(x) && <p className="cay-info">{lineaQuedoEn(x)}</p>}
                    </div>
                  ))
                )}
              </Seccion>
            </>
          )}
        </>
      )}
    </div>
  );
}
