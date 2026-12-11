// Lógica pura de BT University (sin React ni red): validación y orden de contenidos.
// Los valores de TIPOS deben coincidir con la política de la base (HIPÓTESIS: video, instructivo, enlace).
export const TIPOS = ["video", "instructivo", "enlace"];

const ETIQUETAS = { video: "Video", instructivo: "Instructivo", enlace: "Enlace" };

export function textoTipo(tipo) {
  return ETIQUETAS[tipo] || String(tipo || "");
}

export function urlHttpsValida(url) {
  const s = String(url || "").trim();
  if (!s.toLowerCase().startsWith("https://")) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !!u.hostname;
  } catch {
    return false;
  }
}

export function validarContenido({ titulo, descripcion, tipo, url, categoria } = {}) {
  const errores = [];
  if (!String(titulo || "").trim()) errores.push("El título es obligatorio.");
  if (!TIPOS.includes(tipo)) errores.push("Elige un tipo válido.");
  if (!String(url || "").trim()) errores.push("El enlace es obligatorio.");
  else if (!urlHttpsValida(url)) errores.push("El enlace debe empezar con https:// y ser una dirección válida.");
  return { ok: errores.length === 0, errores };
}

// Devuelve los pares {id, orden} que cambian al intercambiar con el vecino. Renormaliza a 1..n.
export function moverOrden(lista, id, direccion) {
  const filas = [...(lista || [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const i = filas.findIndex((f) => f.id === id);
  if (i < 0) return [];
  const j = direccion === "arriba" ? i - 1 : direccion === "abajo" ? i + 1 : i;
  if (j < 0 || j >= filas.length || j === i) return [];
  [filas[i], filas[j]] = [filas[j], filas[i]];
  const cambios = [];
  filas.forEach((f, k) => {
    if (f.orden !== k + 1) cambios.push({ id: f.id, orden: k + 1 });
  });
  return cambios;
}
