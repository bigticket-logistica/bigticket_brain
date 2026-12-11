import { useCallback, useEffect, useState } from "react";
import { TIPOS, textoTipo, validarContenido, moverOrden } from "./btUniversityCore";
import { sesion, entrar, salir, esAdmin, listar, crear, editar, activar, guardarOrden } from "./btUniversity";

const NAVY = "#002E5D";
const NARANJA = "#FF6600";

const css = `
.btu-wrap{font-family:inherit;color:#1f2937;max-width:1100px;margin:0 auto;padding:16px}
.btu-h{color:${NAVY};margin:0 0 4px;font-size:22px}
.btu-sub{color:#6b7280;margin:0 0 16px;font-size:14px}
.btu-card{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:16px;margin-bottom:16px}
.btu-in{display:block;width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;margin:4px 0 10px;font-size:14px}
.btu-lb{font-size:13px;font-weight:600;color:${NAVY}}
.btu-btn{background:${NAVY};color:#fff;border:0;border-radius:6px;padding:7px 14px;cursor:pointer;font-size:13px}
.btu-btn.of{background:${NARANJA}}
.btu-btn.sec{background:#fff;color:${NAVY};border:1px solid ${NAVY}}
.btu-btn:disabled{opacity:.5;cursor:default}
.btu-sm{padding:4px 8px;font-size:12px;margin-right:4px}
.btu-tb{width:100%;border-collapse:collapse;font-size:14px}
.btu-tb th{background:${NAVY};color:#fff;text-align:left;padding:8px}
.btu-tb td{padding:8px;border-bottom:1px solid #e5e7eb;vertical-align:top}
.btu-off td{opacity:.55}
.btu-err{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;border-radius:6px;padding:8px 10px;margin-bottom:10px;font-size:13px}
.btu-ok{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:6px;padding:8px 10px;margin-bottom:10px;font-size:13px}
.btu-tag{display:inline-block;border-radius:10px;padding:2px 8px;font-size:12px;color:#fff;background:#16a34a}
.btu-tag.off{background:#9ca3af}
`;

const VACIO = { titulo: "", descripcion: "", tipo: "video", url: "", categoria: "" };

export default function BTUniversity({ usuario, pais }) {
  const [estado, setEstado] = useState("cargando"); // cargando | login | noadmin | gestion
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [filas, setFilas] = useState([]);
  const [form, setForm] = useState(null); // null o { id?, ...datos }
  const [errores, setErrores] = useState([]);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try { setFilas(await listar(pais)); } catch (e) { setErrores([e.message]); }
  }, [pais]);

  const revisar = useCallback(async () => {
    setEstado("cargando"); setErrores([]); setForm(null);
    try {
      const s = await sesion(pais);
      if (!s) { setEstado("login"); return; }
      if (!(await esAdmin(pais))) { setEstado("noadmin"); return; }
      setEstado("gestion");
      await cargar();
    } catch (e) { setErrores([e.message]); setEstado("login"); }
  }, [pais, cargar]);

  useEffect(() => { revisar(); }, [revisar]);

  if (usuario?.rol !== "superadmin") return null;

  const accion = async (fn, okMsg) => {
    setOcupado(true); setErrores([]); setAviso("");
    try { await fn(); if (okMsg) setAviso(okMsg); }
    catch (e) { setErrores([e.message]); }
    await cargar();
    setOcupado(false);
  };

  const ingresar = async (ev) => {
    ev.preventDefault();
    setOcupado(true); setErrores([]);
    try { await entrar(pais, correo, clave); setClave(""); await revisar(); }
    catch (e) { setErrores([e.message]); }
    setOcupado(false);
  };

  const cerrar = async () => { await salir(pais); setFilas([]); setEstado("login"); };

  const guardar = async (ev) => {
    ev.preventDefault();
    const v = validarContenido(form);
    if (!v.ok) { setErrores(v.errores); return; }
    const { id, ...datos } = form;
    await accion(async () => {
      if (id) await editar(pais, id, datos); else await crear(pais, datos);
      setForm(null);
    }, id ? "Contenido actualizado." : "Contenido creado.");
  };

  const mover = (id, dir) => {
    const pares = moverOrden(filas, id, dir);
    if (pares.length) accion(() => guardarOrden(pais, pares));
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="btu-wrap">
      <style>{css}</style>
      <h2 className="btu-h">BT University</h2>
      <p className="btu-sub">Contenidos de BT University — {pais}. Los contenidos de cada país son independientes.</p>

      {errores.length > 0 && <div className="btu-err">{errores.map((m, i) => <div key={i}>{m}</div>)}</div>}
      {aviso && <div className="btu-ok">{aviso}</div>}

      {estado === "cargando" && <div className="btu-card">Cargando…</div>}

      {estado === "login" && (
        <form className="btu-card" onSubmit={ingresar}>
          <p className="btu-sub">Inicia sesión con tu cuenta de Supabase de {pais} (no es la cuenta del Brain). Solo los administradores de BT University pueden gestionar contenidos.</p>
          <label className="btu-lb">Correo</label>
          <input className="btu-in" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" />
          <label className="btu-lb">Clave</label>
          <input className="btu-in" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" />
          <button className="btu-btn" disabled={ocupado || !correo || !clave}>Entrar</button>
        </form>
      )}

      {estado === "noadmin" && (
        <div className="btu-card">
          <p>Esta cuenta no es administradora de BT University en {pais}.</p>
          <button className="btu-btn sec" onClick={cerrar}>Salir</button>
        </div>
      )}

      {estado === "gestion" && (
        <>
          <div style={{ marginBottom: 12 }}>
            <button className="btu-btn of" disabled={ocupado} onClick={() => { setErrores([]); setAviso(""); setForm({ ...VACIO }); }}>Nuevo contenido</button>{" "}
            <button className="btu-btn sec" onClick={cerrar}>Salir</button>
          </div>

          {form && (
            <form className="btu-card" onSubmit={guardar}>
              <strong style={{ color: NAVY }}>{form.id ? "Editar contenido" : "Nuevo contenido"}</strong>
              <label className="btu-lb">Título</label>
              <input className="btu-in" value={form.titulo || ""} onChange={set("titulo")} />
              <label className="btu-lb">Descripción</label>
              <textarea className="btu-in" rows={3} value={form.descripcion || ""} onChange={set("descripcion")} />
              <label className="btu-lb">Tipo</label>
              <select className="btu-in" value={form.tipo} onChange={set("tipo")}>
                {TIPOS.map((t) => <option key={t} value={t}>{textoTipo(t)}</option>)}
              </select>
              <label className="btu-lb">Enlace (https)</label>
              <input className="btu-in" value={form.url || ""} onChange={set("url")} placeholder="https://" />
              <label className="btu-lb">Categoría</label>
              <input className="btu-in" value={form.categoria || ""} onChange={set("categoria")} />
              <button className="btu-btn" disabled={ocupado}>Guardar</button>{" "}
              <button type="button" className="btu-btn sec" onClick={() => { setForm(null); setErrores([]); }}>Cancelar</button>
            </form>
          )}

          <div className="btu-card" style={{ overflowX: "auto" }}>
            {filas.length === 0 ? <p>Aún no hay contenidos.</p> : (
              <table className="btu-tb">
                <thead><tr><th>Orden</th><th>Título</th><th>Tipo</th><th>Categoría</th><th>Enlace</th><th>Estado</th><th>Acciones</th></tr></thead>
                <tbody>
                  {filas.map((f, i) => (
                    <tr key={f.id} className={f.activo ? "" : "btu-off"}>
                      <td>{f.orden}</td>
                      <td><strong>{f.titulo}</strong>{f.descripcion ? <div style={{ color: "#6b7280", fontSize: 12 }}>{f.descripcion}</div> : null}</td>
                      <td>{textoTipo(f.tipo)}</td>
                      <td>{f.categoria}</td>
                      <td>{f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">Abrir</a> : "—"}</td>
                      <td><span className={`btu-tag ${f.activo ? "" : "off"}`}>{f.activo ? "Activo" : "Inactivo"}</span></td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button className="btu-btn sec btu-sm" disabled={ocupado || i === 0} onClick={() => mover(f.id, "arriba")}>↑</button>
                        <button className="btu-btn sec btu-sm" disabled={ocupado || i === filas.length - 1} onClick={() => mover(f.id, "abajo")}>↓</button>
                        <button className="btu-btn sec btu-sm" disabled={ocupado} onClick={() => { setErrores([]); setAviso(""); setForm({ id: f.id, titulo: f.titulo || "", descripcion: f.descripcion || "", tipo: f.tipo || "video", url: f.url || "", categoria: f.categoria || "" }); }}>Editar</button>
                        <button className="btu-btn btu-sm" disabled={ocupado} onClick={() => accion(() => activar(pais, f.id, !f.activo))}>{f.activo ? "Desactivar" : "Activar"}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
