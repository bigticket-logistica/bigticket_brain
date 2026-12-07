// Cliente propio del Brain hacia México (esquema ayf) para la vista de Control de AyF.
// Sesión aparte (storageKey propia), sin cabecera x-usuario. SOLO lectura por rpc:
// no se usa .from() ni se expone validar, desbloquear, cerrar ni guardar.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "./shared";

export const clienteControl = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: "btf-ayf-control-auth", persistSession: true, autoRefreshToken: true },
  db: { schema: "ayf" },
});

async function rpc(nombre, params) {
  const { data, error } = await clienteControl.rpc(nombre, params || {});
  if (error) throw new Error(error.message || String(error));
  return data;
}

// Puerta de acceso: ayf.acceso_control() responde sí o no.
export async function accesoControl() {
  const r = await rpc("acceso_control");
  return r === true || (Array.isArray(r) && r[0] === true);
}

export async function sesionControl() {
  const { data } = await clienteControl.auth.getSession();
  return data?.session || null;
}

export async function salirControl() {
  await clienteControl.auth.signOut();
}

export async function entrarControl(correo, clave) {
  const { error } = await clienteControl.auth.signInWithPassword({ email: String(correo || "").trim(), password: clave });
  if (error) throw new Error(error.message || "No se pudo iniciar sesión.");
  let ok = false;
  try { ok = await accesoControl(); } catch (e) { await salirControl(); throw e; }
  if (!ok) {
    await salirControl();
    throw new Error("Esta cuenta no tiene acceso a Control de AyF.");
  }
  return true;
}

// Los resumen_* reciben { p_anio, p_mes } (números), como en el cliente de la Bitácora.
// "mes" llega como "AAAA-MM".
const partes = (mes) => {
  const [a, m] = String(mes).split("-").map(Number);
  return { p_anio: a, p_mes: m };
};
export const quienSoy = () => rpc("quien_soy");
export const resumenMes = (mes) => rpc("resumen_mes", partes(mes));
export const resumenIndicadores = (mes) => rpc("resumen_indicadores", partes(mes));
export const resumenVolumen = (mes) => rpc("resumen_volumen", partes(mes));
export const resumenExcepciones = (mes) => rpc("resumen_excepciones", partes(mes));
export const listarPersonas = () => rpc("listar_personas");
// HIPÓTESIS: listar_ausencias se llama igual que los resumen_*; si la base no lo acepta,
// se reintenta sin parámetros y se filtra por mes en pantalla.
export const listarAusencias = async (mes) => {
  try { return await rpc("listar_ausencias", partes(mes)); }
  catch (e) { return await rpc("listar_ausencias"); }
};
export const pendientesActividades = (persona) => rpc("pendientes_actividades", { p_persona: persona });
