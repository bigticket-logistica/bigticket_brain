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

// Estado con el texto de la maqueta (tabla de excepciones).
const PST_MAQUETA = {
  C: "Hecho", P: "Parcial / tarde", N: "No se hizo", B: "Bloqueado",
  Hecho: "Hecho", Parcial: "Parcial / tarde", No: "No se hizo", Bloqueado: "Bloqueado",
};
export function textoEstadoMaqueta(e) {
  return PST_MAQUETA[e] || "—";
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// "2026-12" -> "Diciembre 2026"
export function nombreMes(mes) {
  const [a, m] = String(mes || "").split("-").map(Number);
  if (!a || !m || m < 1 || m > 12) return "";
  return MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1) + " " + a;
}

// Primer y último día del mes en AAAA-MM-DD.
export function rangoMes(mes) {
  const [a, m] = String(mes).split("-").map(Number);
  const ult = new Date(a, m, 0).getDate();
  const mm = String(m).padStart(2, "0");
  return { desde: a + "-" + mm + "-01", hasta: a + "-" + mm + "-" + String(ult).padStart(2, "0") };
}

const nfecha = (f) => String(f || "").slice(0, 10);

// Matriz: personas por cargo y nombre; días del más reciente al más antiguo; mapa persona_fecha -> fila.
export function armarMatriz(filas) {
  const lista = Array.isArray(filas) ? filas : [];
  const pers = new Map();
  const dias = new Set();
  const celdas = new Map();
  for (const r of lista) {
    if (r.persona_id === undefined || r.persona_id === null) continue;
    if (!pers.has(r.persona_id)) pers.set(r.persona_id, { id: r.persona_id, nombre: r.nombre || "", cargo: r.cargo || "", area: r.area || "" });
    const f = nfecha(r.fecha);
    if (f) { dias.add(f); celdas.set(r.persona_id + "_" + f, r); }
  }
  const personas = [...pers.values()].sort((a, b) =>
    String(a.cargo).localeCompare(String(b.cargo), "es") || String(a.nombre).localeCompare(String(b.nombre), "es"));
  const diasOrd = [...dias].sort().reverse();
  return { personas, dias: diasOrd, celdas };
}

// Texto y clase de una celda de la matriz. hoy = "AAAA-MM-DD".
export function textoCelda(fila, fecha, hoy) {
  if (fila && fila.indice !== null && fila.indice !== undefined && fila.indice !== "") {
    return { clase: claseSemaforo(fila.indice), texto: porcentaje(fila.indice) };
  }
  if (fila) {
    if (nfecha(fecha) === hoy) return { clase: "sin", texto: "En curso " + (fila.registradas ?? 0) + "/" + (fila.esperadas ?? "?") };
    return { clase: "bajo", texto: "Borrador sin enviar" };
  }
  return { clase: "sin", texto: "sin envío" };
}

// El semáforo de la base es texto (verde, ambar, rojo); si no viene, se usa el índice.
export function claseDeSemaforo(semaforo, indice) {
  if (typeof semaforo === "string" && semaforo) {
    return /verde/i.test(semaforo) ? "ok" : /amarill|ambar|ámbar/i.test(semaforo) ? "med" : /roj/i.test(semaforo) ? "bajo" : "sin";
  }
  return claseSemaforo(indice);
}

// Motivo de ausencia con el texto de la maqueta.
const MOTIVOS = { vacaciones: "Vacaciones", licencia: "Licencia médica", permiso: "Permiso", otro: "Otro" };
export function textoMotivo(m) {
  if (!m) return "Ausente";
  return MOTIVOS[String(m).toLowerCase()] || String(m);
}

// Días del mes (AAAA-MM) de lunes a viernes hasta hoy (AAAA-MM-DD), del más reciente al más antiguo,
// más cualquier día que traiga la base. Los feriados no se conocen aquí: salen como días con datos o "sin envío".
export function diasDelMes(mes, hoy, diasConDatos) {
  const [a, m] = String(mes || "").split("-").map(Number);
  const set = new Set((diasConDatos || []).filter((d) => d <= hoy));
  if (a && m) {
    const ult = new Date(a, m, 0).getDate();
    for (let d = 1; d <= ult; d++) {
      const dt = new Date(a, m - 1, d);
      const iso = a + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      if (dt.getDay() !== 0 && dt.getDay() !== 6 && iso <= hoy) set.add(iso);
    }
  }
  return [...set].sort().reverse();
}

// Etiquetas de la pestaña Informes.
const TIPOS_INFORME = {
  diario: "Cierre diario", mensual: "Cierre mensual",
  prueba_diario: "Prueba diaria", prueba_mensual: "Prueba mensual",
};
export function textoTipoInforme(t) {
  return TIPOS_INFORME[t] || "—";
}
const ESTADOS_ENVIO = { pendiente: "Pendiente", enviado: "Enviado", fallido: "Fallido" };
export function textoEstadoEnvio(e) {
  return ESTADOS_ENVIO[e] || "—";
}

// La base puede devolver el HTML como texto, como objeto {asunto, html} o como lista de un objeto.
export function extraerVistaPrevia(r) {
  const x = Array.isArray(r) ? r[0] : r;
  if (typeof x === "string") return { asunto: "", html: x };
  if (x && typeof x === "object") return { asunto: String(x.asunto || ""), html: String(x.html || x.cuerpo_html || "") };
  return { asunto: "", html: "" };
}

// Línea «Quedó en…» igual que la maqueta.
export function lineaQuedoEn(x) {
  if (!x || !x.estado) return "";
  return "Quedó en " + textoEstado(x.estado) + (x.obs ? ": " + x.obs : "") +
    (x.expira ? ". Nueva instancia el " + diaCorto(x.expira) + "." : ".");
}
