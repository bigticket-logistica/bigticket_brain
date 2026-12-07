import test from "node:test";
import assert from "node:assert/strict";
import { porcentaje, claseSemaforo, textoEstado, diaCorto, lineaQuedoEn } from "./controlAyfVista.js";

import { textoTipoInforme, textoEstadoEnvio, extraerVistaPrevia } from "./controlAyfVista.js";

test("etiquetas de informes", () => {
  assert.equal(textoTipoInforme("prueba_diario"), "Prueba diaria");
  assert.equal(textoTipoInforme("x"), "—");
  assert.equal(textoEstadoEnvio("fallido"), "Fallido");
  assert.equal(textoEstadoEnvio(null), "—");
});

test("extraer vista previa", () => {
  assert.deepEqual(extraerVistaPrevia("<p>a</p>"), { asunto: "", html: "<p>a</p>" });
  assert.deepEqual(extraerVistaPrevia([{ asunto: "A", html: "<b/>" }]), { asunto: "A", html: "<b/>" });
  assert.deepEqual(extraerVistaPrevia(null), { asunto: "", html: "" });
});

test("porcentaje", () => {
  assert.equal(porcentaje(0.856), "86%");
  assert.equal(porcentaje(null), "—");
});
test("semáforo", () => {
  assert.equal(claseSemaforo(0.95), "ok");
  assert.equal(claseSemaforo(0.75), "med");
  assert.equal(claseSemaforo(0.2), "bajo");
  assert.equal(claseSemaforo(null), "sin");
});
test("estado y fecha", () => {
  assert.equal(textoEstado("P"), "Parcial");
  assert.equal(textoEstado("Parcial"), "Parcial");
  assert.equal(textoEstado("No"), "No se hizo");
  assert.equal(textoEstado("Bloqueado"), "Bloqueado");
  assert.equal(diaCorto("2026-12-07"), "lun 7");
});
test("línea Quedó en", () => {
  assert.equal(lineaQuedoEn({ estado: "P", obs: "falta banco", expira: "2026-12-14" }), "Quedó en Parcial: falta banco. Nueva instancia el lun 14.");
  assert.equal(lineaQuedoEn({ estado: "N" }), "Quedó en No se hizo.");
  assert.equal(lineaQuedoEn({ estado: "Parcial", obs: "falta banco", expira: "2026-12-14" }), "Quedó en Parcial: falta banco. Nueva instancia el lun 14.");
  assert.equal(lineaQuedoEn({ estado: "No", obs: "sin datos" }), "Quedó en No se hizo: sin datos.");
  assert.equal(lineaQuedoEn({ estado: "Bloqueado", expira: "2026-12-14" }), "Quedó en Bloqueado. Nueva instancia el lun 14.");
  assert.equal(lineaQuedoEn({}), "");
});
