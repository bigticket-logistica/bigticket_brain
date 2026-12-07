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

// HIPÓTESIS: los nombres de parámetros (p_mes con formato AAAA-MM, p_persona) siguen la convención
// de las funciones de la Bitácora; confirmar contra las firmas en la base.
export const quienSoy = () => rpc("quien_soy");
export const resumenMes = (mes) => rpc("resumen_mes", { p_mes: mes });
export const resumenIndicadores = (mes) => rpc("resumen_indicadores", { p_mes: mes });
export const resumenVolumen = (mes) => rpc("resumen_volumen", { p_mes: mes });
export const resumenExcepciones = (mes) => rpc("resumen_excepciones", { p_mes: mes });
export const listarPersonas = () => rpc("listar_personas");
export const listarAusencias = (mes) => rpc("listar_ausencias", { p_mes: mes });
export const pendientesActividades = (persona) => rpc("pendientes_actividades", { p_persona: persona });
