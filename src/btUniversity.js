// Acceso a datos de BT University: un cliente Supabase por país, con sesión propia.
// No hay delete ni subida de archivos: quitar = desactivar. La base decide quién escribe (políticas).
// HIPÓTESIS de columnas: bt_university_contenidos(id, titulo, descripcion, tipo, url, categoria, orden, activo).
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "./shared";

const CL_URL = "https://hmowsazntdjtsvdfgutn.supabase.co";
const CL_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhtb3dzYXpudGRqdHN2ZGZndXRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MTc4NzgsImV4cCI6MjEwMDQ5Mzg3OH0.xAJokU0eFhof--d8R4uCRBr2-CJLzC5re0w1IPRqQR8";

const opts = (storageKey) => ({ auth: { storageKey, persistSession: true, autoRefreshToken: true } });
const mx = createClient(SUPABASE_URL, SUPABASE_KEY, opts("btf-btu-mx-auth"));
const cl = createClient(CL_URL, CL_KEY, opts("btf-btu-cl-auth"));

export const clienteDe = (pais) => (pais === "Chile" ? cl : mx);

const TABLA = "bt_university_contenidos";
const CAMPOS = ["titulo", "descripcion", "tipo", "url", "categoria"];

const mensaje = (e) => {
  const m = String(e?.message || e || "");
  if (/row-level security|violates|permission denied/i.test(m)) return "La base no permite este cambio. Revisa que tu cuenta sea administradora y que el enlace sea https.";
  if (/Invalid login/i.test(m)) return "Correo o clave incorrectos.";
  return m || "Ocurrió un error.";
};

export async function sesion(pais) {
  const { data } = await clienteDe(pais).auth.getSession();
  return data?.session || null;
}

export async function salir(pais) {
  await clienteDe(pais).auth.signOut();
}

// Verifica que la cuenta con sesión esté en bt_university_admins (por user_id o correo, según la columna real).
export async function esAdmin(pais) {
  const c = clienteDe(pais);
  const { data: u } = await c.auth.getUser();
  const user = u?.user;
  if (!user) return false;
  const { data, error } = await c.from("bt_university_admins").select("*");
  if (error) throw new Error(mensaje(error));
  const correo = String(user.email || "").toLowerCase();
  return (data || []).some((f) =>
    (f.user_id && f.user_id === user.id) || (f.id && f.id === user.id) ||
    (f.email && String(f.email).toLowerCase() === correo) || (f.correo && String(f.correo).toLowerCase() === correo));
}

export async function entrar(pais, correo, clave) {
  const c = clienteDe(pais);
  const { error } = await c.auth.signInWithPassword({ email: String(correo || "").trim(), password: clave });
  if (error) throw new Error(mensaje(error));
  let ok = false;
  try { ok = await esAdmin(pais); } catch (e) { await salir(pais); throw e; }
  if (!ok) {
    await salir(pais);
    throw new Error("Esta cuenta no es administradora de BT University");
  }
  return true;
}

export async function listar(pais) {
  const { data, error } = await clienteDe(pais).from(TABLA).select("*").order("orden", { ascending: true });
  if (error) throw new Error(mensaje(error));
  return data || [];
}

const limpiar = (d) => {
  const o = {};
  CAMPOS.forEach((k) => { if (d[k] !== undefined) o[k] = typeof d[k] === "string" ? d[k].trim() : d[k]; });
  return o;
};

export async function crear(pais, datos) {
  const c = clienteDe(pais);
  const { data: ult, error: e1 } = await c.from(TABLA).select("orden").order("orden", { ascending: false }).limit(1);
  if (e1) throw new Error(mensaje(e1));
  const orden = (ult?.[0]?.orden || 0) + 1;
  const { error } = await c.from(TABLA).insert({ ...limpiar(datos), orden, activo: true });
  if (error) throw new Error(mensaje(error));
}

export async function editar(pais, id, cambios) {
  const { error } = await clienteDe(pais).from(TABLA).update(limpiar(cambios)).eq("id", id);
  if (error) throw new Error(mensaje(error));
}

export async function activar(pais, id, activo) {
  const { error } = await clienteDe(pais).from(TABLA).update({ activo: !!activo }).eq("id", id);
  if (error) throw new Error(mensaje(error));
}

export async function guardarOrden(pais, pares) {
  const c = clienteDe(pais);
  for (const p of pares) {
    const { error } = await c.from(TABLA).update({ orden: p.orden }).eq("id", p.id);
    if (error) throw new Error(mensaje(error));
  }
}
