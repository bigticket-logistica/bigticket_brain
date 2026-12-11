import test from "node:test";
import assert from "node:assert/strict";
import { validarContenido, moverOrden, textoTipo } from "./btUniversityCore.js";

const base = { titulo: "Inducción", descripcion: "", tipo: "video", url: "https://youtu.be/abc", categoria: "General" };

test("https válido", () => assert.equal(validarContenido(base).ok, true));
test("http rechazado", () => assert.equal(validarContenido({ ...base, url: "http://a.cl" }).ok, false));
test("javascript rechazado", () => assert.equal(validarContenido({ ...base, url: "javascript:alert(1)" }).ok, false));
test("vacío rechazado", () => assert.equal(validarContenido({}).ok, false));
test("tipo inválido", () => assert.equal(validarContenido({ ...base, tipo: "otro" }).ok, false));
test("etiqueta de tipo", () => assert.equal(textoTipo("video"), "Video"));

const lista = [{ id: "a", orden: 1 }, { id: "b", orden: 2 }, { id: "c", orden: 3 }];
test("primero arriba no cambia", () => assert.deepEqual(moverOrden(lista, "a", "arriba"), []));
test("último abajo no cambia", () => assert.deepEqual(moverOrden(lista, "c", "abajo"), []));
test("medio intercambia dos filas", () => {
  assert.deepEqual(moverOrden(lista, "b", "arriba"), [{ id: "b", orden: 1 }, { id: "a", orden: 2 }]);
});
