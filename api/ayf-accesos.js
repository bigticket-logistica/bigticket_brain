// ══════════════════════════════════════════════════════════════
// BIGTICKET BRAIN — API: Accesos de la Bitácora AyF (EN-2026-0011)
// Ruta: POST /api/ayf-accesos  { accion: "dar_acceso" | "restablecer", correo }
// Cabecera: Authorization: Bearer <sesión de Control AyF (Supabase México)>
//
// 1) Con la sesión de quien aprieta el botón pide a la base ayf.control_accesos_autorizar: la base revisa que sea
//    administrador de Control AyF, que el correo sea de una persona activa de la Bitácora, el modo prueba, el límite
//    por hora, y lo registra. Si la base dice que no, no se envía nada.
// 2) Recién ahí pide el correo a Supabase Auth:
//    - dar_acceso: invitación (necesita la llave de servicio, que vive solo aquí, en las variables de Vercel).
//    - restablecer: enlace para elegir una clave nueva (no necesita la llave de servicio).
//    El enlace lleva a la Bitácora (BITACORA_URL), donde la persona elige su clave. Nadie ve ni escribe claves.
// ══════════════════════════════════════════════════════════════

import { createClient } from '@supabase/supabase-js';

// México (logiflow-crm). La llave pública es la misma del Brain (src/shared.jsx); es pública por diseño.
const MX_REF = 'psvdtgjvognbmxfvqbaa';
const MX_URL = `https://${MX_REF}.supabase.co`;
// Se usa la variable de Vercel si es de México; si no, la misma llave pública que trae src/shared.jsx.
const MX_PUBLICA = process.env.VITE_SUPABASE_ANON_KEY && (process.env.VITE_SUPABASE_URL || '').includes(MX_REF)
  ? process.env.VITE_SUPABASE_ANON_KEY
  : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzdmR0Z2p2b2duYm14ZnZxYmFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwMzAwMTQsImV4cCI6MjA4NzYwNjAxNH0.zEBcFOT8u9BViQ1YVMm-QYsPKy1TZCKU2nJXqJR1Em0';

const sinSesion = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

// La llave de servicio debe ser de México; si es de otro proyecto, no se usa.
function llaveServicioMX() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!k) return null;
  if (k.startsWith('eyJ')) {
    try {
      const p = JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString('utf8'));
      return p.ref === MX_REF && p.role === 'service_role' ? k : null;
    } catch { return null; }
  }
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  return url === MX_URL ? k : null;
}

function urlBitacora() {
  const u = (process.env.BITACORA_URL || '').trim().replace(/\/+$/, '');
  // Con barra final: Supabase compara contra su lista de direcciones permitidas ("…vercel.app/**" no acepta la dirección sin "/").
  return /^https:\/\/[^\s/]+$/.test(u) ? u + '/' : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Usa POST' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json({ ok: false, error: 'Falta la sesión de Control AyF' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const accion = String(body?.accion || '');
  const correo = String(body?.correo || '').trim().toLowerCase();
  if (!['dar_acceso', 'restablecer'].includes(accion)) return res.status(400).json({ ok: false, error: 'Acción no válida' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) || correo.length > 200) return res.status(400).json({ ok: false, error: 'Correo no válido' });

  const redirectTo = urlBitacora();
  if (!redirectTo) return res.status(500).json({ ok: false, error: 'Falta configurar BITACORA_URL en Vercel (dirección de la Bitácora).' });
  // Antes de registrar en la base: sin llave de servicio no se puede invitar, así no queda anotado un envío que no salió.
  const llave = accion === 'dar_acceso' ? llaveServicioMX() : null;
  if (accion === 'dar_acceso' && !llave) {
    return res.status(500).json({ ok: false, error: 'La llave de servicio de México no está configurada en Vercel; no se pudo dar acceso.' });
  }

  // 1) Autorización y registro en la base, con la sesión de quien llama.
  const comoUsuario = createClient(MX_URL, MX_PUBLICA, {
    ...sinSesion,
    global: { headers: { Authorization: `Bearer ${token}` } },
    db: { schema: 'ayf' },
  });
  const { error: eAut } = await comoUsuario.rpc('control_accesos_autorizar', { p_accion: accion, p_correo: correo });
  if (eAut) return res.status(403).json({ ok: false, error: eAut.message || 'No autorizado' });

  // 2) Correo de Supabase Auth.
  try {
    if (accion === 'dar_acceso') {
      const admin = createClient(MX_URL, llave, sinSesion);
      const { error } = await admin.auth.admin.inviteUserByEmail(correo, { redirectTo });
      if (error) throw error;
      return res.status(200).json({ ok: true, mensaje: `Invitación enviada a ${correo}. Al abrirla, elige su clave en la Bitácora.` });
    }
    const pub = createClient(MX_URL, MX_PUBLICA, sinSesion);
    const { error } = await pub.auth.resetPasswordForEmail(correo, { redirectTo });
    if (error) throw error;
    return res.status(200).json({ ok: true, mensaje: `Enlace para elegir clave nueva enviado a ${correo}.` });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Supabase no pudo enviar el correo: ' + (e?.message || String(e)) });
  }
}
