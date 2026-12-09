// Cliente propio del Brain hacia México (esquema ayf) para la vista de Control de AyF.
// Sesión aparte (storageKey propia), sin cabecera x-usuario. Solo rpc: no se usa .from() ni se expone
// validar, desbloquear, cerrar ni guardar. La única escritura son los interruptores de correos (EN-2026-0011).
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "./shared";
import { rangoMes } from "./controlAyfVista";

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

// Lecturas: solo las funciones control_*, que verifican acceso_control() dentro de la base.
// "mes" llega como "AAAA-MM".
const partes = (mes) => {
  const [a, m] = String(mes).split("-").map(Number);
  return { p_anio: a, p_mes: m };
};
export const resumenMes = (mes) => rpc("control_resumen_mes", partes(mes));
export const resumenIndicadores = (mes) => rpc("control_indicadores", partes(mes));
export const resumenVolumen = (mes) => rpc("control_volumen", partes(mes));
export const resumenExcepciones = (mes) => rpc("control_excepciones", partes(mes));
export const listarPersonas = () => rpc("control_personas");
export const listarAusencias = (mes) => {
  const { desde, hasta } = rangoMes(mes);
  return rpc("control_ausencias", { p_desde: desde, p_hasta: hasta });
};
export const pendientesActividades = () => rpc("control_pendientes");

// Informes de cierre (parte 6). tipo: "diario" | "mensual".
// La vista previa no guarda ni envía; la prueba va siempre al destinatario de prueba que fija la base.
export const informeVistaPrevia = (tipo) => rpc("control_informe_vista_previa", { p_tipo: tipo });
export const informeEnviarPrueba = (tipo) => rpc("control_informe_enviar_prueba", { p_tipo: tipo });
export const informesEnviados = () => rpc("control_informes_enviados");

// Interruptores de los correos de cierre (EN-2026-0011). La base revisa el acceso y registra quién cambió qué.
// accion: "diario_on" | "diario_off" | "mensual_on" | "mensual_off" | "envio_real" | "actualizar_lista" | "modo_prueba".
// Para "envio_real" y "actualizar_lista", confirmar = huella de la lista que se mostró; si la lista cambió, la base lo rechaza.
export const correosEstado = () => rpc("control_correos_estado");
export const correosCambiar = (accion, confirmar = null) =>
  rpc("control_correos_cambiar", { p_accion: accion, p_huella: confirmar });

// Accesos (EN-2026-0011 entrega 2). La lista y la marca de acceso vienen de la base; dar acceso y restablecer clave
// pasan por /api/ayf-accesos, que primero pide autorización a la base con esta misma sesión. Nadie ve ni escribe claves.
export const accesosEstado = () => rpc("control_accesos");
export async function accesoPedir(accion, correo) {
  const { data } = await clienteControl.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Tu sesión de Control AyF expiró; vuelve a entrar.");
  const r = await fetch("/api/ayf-accesos", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ accion, correo }),
  });
  let j = {};
  try { j = await r.json(); } catch { j = {}; }
  if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo completar (" + r.status + ")");
  return j.mensaje || "Listo";
}
