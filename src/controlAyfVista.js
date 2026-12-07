// Funciones puras de formato para la vista de Control de AyF (copiadas en chico de la Bitácora).
// La base entrega el estado como palabra (Parcial, No, Bloqueado); se aceptan también las letras de la maqueta.
export const PST = {
  C: "Hecho", P: "Parcial", N: "No se hizo", B: "Bloqueado",
  Hecho: "Hecho", Parcial: "Parcial", No: "No se hizo", Bloqueado: "Bloqueado",
};
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

// Porcentaje entero a partir de un índice 0..1; "—" si no hay dato.
export function porcentaje(x) {
  if (x === null || x === undefined || x === "" || Number.isNaN(Number(x))) return "—";
  return Math.round(Number(x) * 100) + "%";
}

// Clase de semáforo según el índice (verde ≥ 90 %, ámbar ≥ 75 %, rojo menos; gris sin dato), igual que la base.
export function claseSemaforo(x) {
  if (x === null || x === undefined || x === "" || Number.isNaN(Number(x))) return "sin";
  const v = Number(x);
  return v >= 0.9 ? "ok" : v >= 0.75 ? "med" : "bajo";
}

export function textoEstado(e) {
  return PST[e] || "—";
}

// "2026-12-07" -> "lun 7"
export function diaCorto(s) {
  if (!s) return "—";
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "—";
  return DIAS[new Date(y, m - 1, d).getDay()] + " " + d;
}

// Línea «Quedó en…» igual que la maqueta.
export function lineaQuedoEn(x) {
  if (!x || !x.estado) return "";
  return "Quedó en " + textoEstado(x.estado) + (x.obs ? ": " + x.obs : "") +
    (x.expira ? ". Nueva instancia el " + diaCorto(x.expira) + "." : ".");
}
