// Control de AyF: vista de SOLO LECTURA de la Bitácora de Administración y Finanzas.
// Datos de ayf (México) únicamente por funciones (rpc). Validar se hace en la Bitácora.
import { useState, useEffect, useCallback } from "react";
import {
  sesionControl, entrarControl, salirControl,
  resumenMes, resumenIndicadores, resumenVolumen, resumenExcepciones,
  listarPersonas, listarAusencias, pendientesActividades,
  informeVistaPrevia, informeEnviarPrueba, informesEnviados,
} from "./ayfControl";
import {
  textoTipoInforme, textoEstadoEnvio, extraerVistaPrevia,
  porcentaje, claseDeSemaforo, textoEstadoMaqueta, diaCorto, lineaQuedoEn,
  nombreMes, armarMatriz, textoCelda, textoMotivo, diasDelMes,
} from "./controlAyfVista";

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
.cay-kpis{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.cay-kpi{background:#fff;border:1px solid #e3e6ea;border-radius:10px;padding:10px 14px}
.cay-info{margin:2px 0 0;font-size:13px;color:#666}
.cay-mhead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:8px 0 12px}
.cay-mhead h1{margin:0;font-size:28px;font-weight:700;color:${NAVY};font-family:'Poppins',sans-serif}
.cay-areas{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.cay-areas button{border:1px solid ${NAVY};background:#fff;color:${NAVY};border-radius:999px;padding:6px 14px;font-weight:600;cursor:pointer}
.cay-areas button[aria-pressed="true"]{background:${NAVY};color:#fff}
.cay-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
.cay-kpi .v{font-size:32px;font-weight:700;line-height:1}
.cay h2.cay-h2{font-size:18px;margin:22px 0 8px}
.cay-exc{list-style:none;margin:0;padding:0}
.cay-exc li{padding:10px 0;border-bottom:1px solid #e3e6ea;font-size:14px}
.cay-por{font-size:11px;color:#666;white-space:nowrap}
`;

const mesActual = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
};
const hoyISO = () => {
  const d = new Date();
  return mesActual() + "-" + String(d.getDate()).padStart(2, "0");
};
const lista = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? [x] : []);
const f10 = (f) => String(f || "").slice(0, 10);
const num = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("es-CL") : "—");

// Ausencia de una persona en un día (columnas de control_ausencias: persona_id, desde, hasta, motivo).
function ausenciaDe(aus, personaId, fecha) {
  return lista(aus).find((a) => a.persona_id === personaId && f10(a.desde) <= fecha && fecha <= f10(a.hasta || a.desde));
}

function Matriz({ personas, dias, celdas, aus }) {
  const hoy = hoyISO();
  if (!personas.length) return <p className="cay-vacio">Aún no hay registros en este mes.</p>;
  if (!dias.length) return <p className="cay-vacio">Aún no hay días hábiles transcurridos en este mes.</p>;
  return (
    <div className="cay-scroll">
      <table>
        <thead>
          <tr><th>Día</th>{personas.map((p) => <th key={p.id}>{p.nombre}</th>)}</tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d}>
              <td>{diaCorto(d)}</td>
              {personas.map((p) => {
                const fila = celdas.get(p.id + "_" + d);
                const a = !fila && ausenciaDe(aus, p.id, d);
                if (a) return <td key={p.id}><span className="cay-pill sin">{textoMotivo(a.motivo)}</span></td>;
                const c = textoCelda(fila, d, hoy);
                return (
                  <td key={p.id}>
                    <span className={"cay-pill " + c.clase}>{c.texto}</span>
                    {fila && fila.validado === true && <div className="cay-info" title={fila.validado_en ? "Validado el " + diaCorto(fila.validado_en) : ""}>🔒 Validado</div>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablaVolumen({ filas }) {
  const f = lista(filas);
  if (!f.length) return <p className="cay-vacio">Aún no hay cantidades registradas este mes.</p>;
  return (
    <div className="cay-scroll">
      <table>
        <thead><tr><th>Persona</th><th>Actividad</th><th>Concepto</th><th>Total mes</th></tr></thead>
        <tbody>
          {f.map((r, i) => <tr key={i}><td>{r.persona}</td><td>{r.actividad}</td><td>{r.concepto}</td><td>{num(r.total_mes)}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Seccion({ titulo, sub, children }) {
  // Tarjeta con título (pendientes, ingreso).
  return (
    <div className="cay-card">
      <div className="sec-title">{titulo}</div>
      {sub && <div className="sec-sub">{sub}</div>}
      {children}
    </div>
  );
}

function Informes() {
  const [tipo, setTipo] = useState("diario");
  const [vista, setVista] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [envio, setEnvio] = useState({ estado: "", msg: "" });
  const [envios, setEnvios] = useState([]);
  const [errEnvios, setErrEnvios] = useState("");

  const cargarEnvios = useCallback(async () => {
    setErrEnvios("");
    try { setEnvios(lista(await informesEnviados())); } catch (e) { setErrEnvios(e.message || String(e)); }
  }, []);

  useEffect(() => { cargarEnvios(); }, [cargarEnvios]);

  useEffect(() => {
    let vivo = true;
    setCargando(true); setError(""); setVista(null); setConfirmar(false);
    informeVistaPrevia(tipo)
      .then((r) => { if (vivo) setVista(extraerVistaPrevia(r)); })
      .catch((e) => { if (vivo) setError(e.message || String(e)); })
      .then(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [tipo]);

  const enviarPrueba = async () => {
    setConfirmar(false);
    setEnvio({ estado: "cargando", msg: "" });
    try {
      await informeEnviarPrueba(tipo);
      setEnvio({ estado: "ok", msg: "Prueba enviada (o puesta en cola) a camilo.naranjo@btfactorylabs.com." });
    } catch (e) {
      setEnvio({ estado: "error", msg: e.message || String(e) });
    }
    cargarEnvios();
  };

  return (
    <>
      <div className="cay-areas" role="group" aria-label="Tipo de correo">
        <button type="button" aria-pressed={String(tipo === "diario")} onClick={() => setTipo("diario")}>Correo diario</button>
        <button type="button" aria-pressed={String(tipo === "mensual")} onClick={() => setTipo("mensual")}>Correo mensual</button>
      </div>
      <div className="cay-card">
        <div className="sec-title">Vista previa con datos de prueba</div>
        <div className="sec-sub">Vista previa con datos de prueba. Es el mismo correo que arma la base.</div>
        {cargando && <p className="cay-vacio">Cargando…</p>}
        {error && <div className="cay-err">{error}</div>}
        {vista && vista.asunto && <p className="cay-info"><strong>Asunto:</strong> {vista.asunto}</p>}
        {vista && (vista.html
          ? <iframe title="Vista previa del correo" sandbox="" srcDoc={vista.html} style={{ width: "100%", height: 560, border: "1px solid #e3e6ea", borderRadius: 8, background: "#fff" }} />
          : <p className="cay-vacio">La base no devolvió contenido para esta vista previa.</p>)}
      </div>
      <div className="cay-card">
        <div className="sec-title">Prueba de envío</div>
        <div className="sec-sub">Se envía solo a camilo.naranjo@btfactorylabs.com</div>
        {!confirmar ? (
          <button className="cay-btn" disabled={envio.estado === "cargando"} onClick={() => setConfirmar(true)}>
            {envio.estado === "cargando" ? "Enviando…" : "Enviarme una prueba"}
          </button>
        ) : (
          <div className="cay-top">
            <span>¿Enviar la prueba del {tipo === "diario" ? "correo diario" : "correo mensual"}?</span>
            <button className="cay-btn" onClick={enviarPrueba}>Sí, enviar</button>
            <button className="cay-btn sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        )}
        {envio.estado === "ok" && <p className="cay-info">{envio.msg}</p>}
        {envio.estado === "error" && <div className="cay-err">{envio.msg}</div>}
      </div>
      <div className="cay-card">
        <div className="sec-title">Envíos recientes</div>
        <p className="cay-info">Los envíos reales a Jefaturas están apagados hasta el OK de Camilo.</p>
        <div className="cay-top"><button className="cay-btn sec" onClick={cargarEnvios}>Actualizar envíos</button></div>
        {errEnvios && <div className="cay-err">{errEnvios}</div>}
        {!errEnvios && !envios.length ? <p className="cay-vacio">Aún no hay envíos registrados.</p> : (
          <div className="cay-scroll">
            <table>
              <thead><tr><th>Tipo</th><th>Periodo</th><th>Destinatario</th><th>Estado</th><th>Intentos</th></tr></thead>
              <tbody>
                {envios.map((r, i) => (
                  <tr key={r.id || i}>
                    <td>{textoTipoInforme(r.tipo)}</td><td>{f10(r.periodo)}</td><td>{r.destinatario}</td>
                    <td><span className={"cay-pill " + (r.estado === "enviado" ? "ok" : r.estado === "fallido" ? "bajo" : "sin")}>{textoEstadoEnvio(r.estado)}</span></td>
                    <td>{r.intentos ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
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
  const [areaSel, setAreaSel] = useState(null);
  const [seccion, setSeccion] = useState("control");

  useEffect(() => { sesionControl().then((s) => setSesion(s ? true : false)).catch(() => setSesion(false)); }, []);

  const cargar = useCallback(async () => {
    setCargando(true); setError(""); setDatos(null);
    try {
      const [mesD, ind, vol, exc, aus, pend] = await Promise.all([
        resumenMes(mes), resumenIndicadores(mes), resumenVolumen(mes),
        resumenExcepciones(mes), listarAusencias(mes), pendientesActividades(),
      ]);
      setDatos({ mesD, ind, vol, exc, aus, pend: lista(pend) });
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
          <div className="cay-areas" role="group" aria-label="Sección">
            <button type="button" aria-pressed={String(seccion === "control")} onClick={() => setSeccion("control")}>Control</button>
            <button type="button" aria-pressed={String(seccion === "informes")} onClick={() => setSeccion("informes")}>Informes</button>
          </div>
          {seccion === "informes" && <Informes />}
          {seccion === "control" && cargando && <p className="cay-vacio">Cargando…</p>}
          {seccion === "control" && error && <div className="cay-err">{error}</div>}
          {seccion === "control" && datos && !error && (
            <>
              {(() => {
                const { personas: todas, dias: diasDatos, celdas } = armarMatriz(datos.mesD);
                const areas = [...new Set(todas.map((p) => p.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
                const area = areas.includes(areaSel) ? areaSel : areas[0] || null;
                const personas = area ? todas.filter((p) => p.area === area) : todas;
                const ids = new Set(personas.map((p) => p.id));
                const dias = diasDelMes(mes, hoyISO(), diasDatos);
                const vol = lista(datos.vol).filter((r) => ids.has(r.persona_id));
                const exc = lista(datos.exc).filter((r) => ids.has(r.persona_id));
                return (
                  <>
                    <div className="cay-mhead"><h1>{nombreMes(mes)}</h1></div>
                    {areas.length > 1 && (
                      <div className="cay-areas" role="group" aria-label="Área">
                        {areas.map((a) => <button key={a} type="button" aria-pressed={String(a === area)} onClick={() => setAreaSel(a)}>{a}</button>)}
                      </div>
                    )}
                    <div className="cay-kpis">
                      {personas.map((p) => {
                        const i = lista(datos.ind).find((x) => x.persona_id === p.id) || {};
                        const sin = i.dias_sin_envio;
                        return (
                          <div key={p.id} className="cay-kpi">
                            <div className="v"><span className={"cay-pill " + claseDeSemaforo(i.semaforo, i.indice)}>{porcentaje(i.indice)}</span></div>
                            <div className="cay-info">{p.nombre}{sin ? " · " + sin + " día(s) sin envío" : ""}</div>
                          </div>
                        );
                      })}
                    </div>
                    <Matriz personas={personas} dias={dias} celdas={celdas} aus={datos.aus} />
                    <h2 className="cay-h2">Volumen del mes</h2>
                    <TablaVolumen filas={vol} />
                    <h2 className="cay-h2">Excepciones y observaciones</h2>
                    {!exc.length ? <p className="cay-vacio">Sin excepciones ni observaciones registradas.</p> : (
                      <ul className="cay-exc">
                        {exc.map((e, i) => (
                          <li key={i}>
                            <div><strong>{e.actividad}</strong> — {textoEstadoMaqueta(e.estado)}</div>
                            <div className="cay-info">{f10(e.fecha)} · {e.persona}{e.nota ? " · " + e.nota : ""}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                );
              })()}
              <Seccion titulo="Pendientes de días anteriores">
                {!datos.pend.length ? <p className="cay-vacio">Sin actividades pendientes de días anteriores.</p> : (
                  datos.pend.map((x, i) => (
                    <div key={i} style={{ marginBottom: 10 }}>
                      <strong>{x.persona}</strong> · {x.actividad}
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
