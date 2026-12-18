const fs = require('fs');
const path = require('path');
const db = require('./db');

const CONFIG_FILE = path.join(__dirname, 'whatsapp_config.json');
const LOG_FILE = path.join(__dirname, 'compras_whatsapp_log.json');
const USERS_FALLBACK_FILE = path.join(__dirname, 'users.json');

function readJSON(file, fallback) {
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (err) {
    console.error(`[WhatsApp] Error leyendo ${file}:`, err.message);
  }
  return fallback;
}

function writeJSON(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`[WhatsApp] Error escribiendo ${file}:`, err.message);
  }
}

// Normalizar teléfono a formato internacional solo dígitos (ej: +54 9 11 5555-6666 -> 5491155556666)
function normalizePhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';

  // Quitar prefijo 00 internacional
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Quitar 0 inicial local argentino (ej: 011 15 5555 6666)
  if (digits.startsWith('0')) digits = digits.slice(1);
  // Si es 10 dígitos local argentino (ej: 1155556666), anteponer 549
  if (digits.length === 10) {
    digits = '549' + digits;
  } else if (digits.length === 12 && digits.startsWith('54') && !digits.startsWith('549')) {
    // 54 + 10 dígitos sin el 9 de celular -> 549...
    digits = '549' + digits.slice(2);
  }
  return digits;
}

function getWhatsAppConfig() {
  const saved = readJSON(CONFIG_FILE, {});
  return {
    enabled: saved.enabled !== undefined ? Boolean(saved.enabled) : true,
    provider: saved.provider || process.env.WHATSAPP_PROVIDER || 'manual',
    api_url: saved.api_url || process.env.WHATSAPP_API_URL || '',
    api_key: saved.api_key || process.env.WHATSAPP_API_KEY || process.env.WHATSAPP_TOKEN || '',
    instance_name: saved.instance_name || process.env.WHATSAPP_INSTANCE || 'celltrex',
    phone_number_id: saved.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    webhook_url: saved.webhook_url || process.env.WHATSAPP_WEBHOOK_URL || '',
    twilio_sid: saved.twilio_sid || process.env.TWILIO_ACCOUNT_SID || '',
    twilio_from: saved.twilio_from || process.env.TWILIO_WHATSAPP_FROM || '',
    notify_admin_copy: Boolean(saved.notify_admin_copy),
    app_url: saved.app_url || process.env.APP_URL || ''
  };
}

function saveWhatsAppConfig(newConfig = {}) {
  const current = getWhatsAppConfig();
  const merged = {
    ...current,
    enabled: newConfig.enabled !== undefined ? Boolean(newConfig.enabled) : current.enabled,
    provider: newConfig.provider || current.provider || 'manual',
    api_url: newConfig.api_url !== undefined ? String(newConfig.api_url).trim() : current.api_url,
    api_key: newConfig.api_key !== undefined && newConfig.api_key !== '••••••••' ? String(newConfig.api_key).trim() : current.api_key,
    instance_name: newConfig.instance_name !== undefined ? String(newConfig.instance_name).trim() : current.instance_name,
    phone_number_id: newConfig.phone_number_id !== undefined ? String(newConfig.phone_number_id).trim() : current.phone_number_id,
    webhook_url: newConfig.webhook_url !== undefined ? String(newConfig.webhook_url).trim() : current.webhook_url,
    twilio_sid: newConfig.twilio_sid !== undefined ? String(newConfig.twilio_sid).trim() : current.twilio_sid,
    twilio_from: newConfig.twilio_from !== undefined ? String(newConfig.twilio_from).trim() : current.twilio_from,
    notify_admin_copy: newConfig.notify_admin_copy !== undefined ? Boolean(newConfig.notify_admin_copy) : current.notify_admin_copy,
    app_url: newConfig.app_url !== undefined ? String(newConfig.app_url).trim() : current.app_url,
    updated_at: new Date().toISOString()
  };
  writeJSON(CONFIG_FILE, merged);
  return getPublicWhatsAppConfig();
}

function getPublicWhatsAppConfig() {
  const cfg = getWhatsAppConfig();
  return {
    ...cfg,
    has_api_key: Boolean(cfg.api_key),
    api_key: cfg.api_key ? '••••••••' : ''
  };
}

function getWhatsAppLogs(limit = 100) {
  const logs = readJSON(LOG_FILE, []);
  return logs.slice(0, limit);
}

function appendWhatsAppLog(entry) {
  const logs = readJSON(LOG_FILE, []);
  logs.unshift(entry);
  if (logs.length > 250) logs.length = 250;
  writeJSON(LOG_FILE, logs);
  return entry;
}

// Obtener usuarios activos con WhatsApp cargado (desde PostgreSQL o fallback JSON)
async function getAllActiveUsersWithWhatsApp() {
  if (db.isConnected) {
    try {
      const r = await db.query(
        `SELECT id, name, email, role, proceso, whatsapp, is_active
         FROM users WHERE is_active = TRUE`
      );
      return r.rows || [];
    } catch (err) {
      console.warn('[WhatsApp] Error consultando usuarios en Postgres:', err.message);
    }
  }
  const fallback = readJSON(USERS_FALLBACK_FILE, []);
  return fallback.filter(u => u.is_active !== false);
}

// Resolver destinatarios según target_role y/o target_email
async function resolveRecipients({ target_role, target_email, proceso, notify_admin_copy }) {
  const allUsers = await getAllActiveUsersWithWhatsApp();
  const matched = [];
  const seenPhones = new Set();

  for (const u of allUsers) {
    const phone = normalizePhone(u.whatsapp);
    if (!phone) continue;

    let isMatch = false;
    if (target_email && u.email && u.email.toLowerCase() === target_email.toLowerCase()) {
      isMatch = true;
    }
    if (target_role && u.role && u.role.toLowerCase() === target_role.toLowerCase()) {
      // Si el usuario tiene un proceso específico asignado (CLARO/TECO) y el evento trae proceso, respetar filtro
      const uProc = (u.proceso || 'TODOS').toUpperCase();
      if (!proceso || uProc === 'TODOS' || uProc === String(proceso).toUpperCase()) {
        isMatch = true;
      }
    }
    if (notify_admin_copy && u.role && u.role.toLowerCase() === 'admin') {
      isMatch = true;
    }

    if (isMatch && !seenPhones.has(phone)) {
      seenPhones.add(phone);
      matched.push({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        phone
      });
    }
  }

  return matched;
}

// Despacho HTTP según proveedor configurado
async function sendViaProvider(phone, text, meta = {}, cfgOverride = null) {
  const cfg = cfgOverride || getWhatsAppConfig();
  const provider = (cfg.provider || 'manual').toLowerCase();
  const waLink = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

  if (!cfg.enabled) {
    return { estado: 'deshabilitado', detalle: 'Notificaciones WhatsApp deshabilitadas', wa_link: waLink, provider };
  }

  if (provider === 'manual') {
    return {
      estado: 'pendiente_manual',
      detalle: 'Modo enlace directo (configura Evolution API, Meta Cloud o Webhook para envío 100% automático)',
      wa_link: waLink,
      provider
    };
  }

  try {
    if (provider === 'evolution') {
      if (!cfg.api_url || !cfg.api_key || !cfg.instance_name) {
        throw new Error('Faltan datos de Evolution API (URL, API Key o Instancia)');
      }
      const url = `${cfg.api_url.replace(/\/$/, '')}/message/sendText/${encodeURIComponent(cfg.instance_name)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.api_key },
        body: JSON.stringify({ number: phone, text })
      });
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`Evolution HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía Evolution API', wa_link: waLink, provider };
    }

    if (provider === 'waha') {
      if (!cfg.api_url) throw new Error('Falta URL de WAHA');
      const url = `${cfg.api_url.replace(/\/$/, '')}/api/sendText`;
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.api_key) headers['X-Api-Key'] = cfg.api_key;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          chatId: `${phone}@c.us`,
          text,
          session: cfg.instance_name || 'default'
        })
      });
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`WAHA HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía WAHA', wa_link: waLink, provider };
    }

    if (provider === 'meta_cloud') {
      if (!cfg.phone_number_id || !cfg.api_key) {
        throw new Error('Faltan Phone Number ID o Access Token de Meta WhatsApp Cloud API');
      }
      const url = `https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.phone_number_id)}/messages`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.api_key}`
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'text',
          text: { body: text }
        })
      });
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`Meta Cloud HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía Meta WhatsApp Cloud API', wa_link: waLink, provider };
    }

    if (provider === 'twilio') {
      if (!cfg.twilio_sid || !cfg.api_key || !cfg.twilio_from) {
        throw new Error('Faltan Account SID, Auth Token o número From de Twilio');
      }
      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.twilio_sid)}/Messages.json`;
      const auth = Buffer.from(`${cfg.twilio_sid}:${cfg.api_key}`).toString('base64');
      const form = new URLSearchParams();
      form.append('From', cfg.twilio_from.startsWith('whatsapp:') ? cfg.twilio_from : `whatsapp:+${normalizePhone(cfg.twilio_from)}`);
      form.append('To', `whatsapp:+${phone}`);
      form.append('Body', text);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString()
      });
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`Twilio HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía Twilio WhatsApp', wa_link: waLink, provider };
    }

    if (provider === 'callmebot') {
      if (!cfg.api_key) throw new Error('Falta API Key de CallMeBot');
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent('+' + phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(cfg.api_key)}`;
      const res = await fetch(url);
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`CallMeBot HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía CallMeBot', wa_link: waLink, provider };
    }

    if (provider === 'webhook') {
      if (!cfg.webhook_url) throw new Error('Falta URL del Webhook (n8n / Make / Zapier)');
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.api_key) headers['Authorization'] = `Bearer ${cfg.api_key}`;
      const res = await fetch(cfg.webhook_url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          phone,
          to: `+${phone}`,
          message: text,
          ...meta,
          timestamp: new Date().toISOString()
        })
      });
      const bodyTxt = await res.text();
      if (!res.ok) throw new Error(`Webhook HTTP ${res.status}: ${bodyTxt.slice(0, 180)}`);
      return { estado: 'enviado', detalle: 'Enviado automáticamente vía Webhook', wa_link: waLink, provider };
    }

    return { estado: 'pendiente_manual', detalle: `Proveedor no reconocido (${provider})`, wa_link: waLink, provider };
  } catch (err) {
    console.error(`[WhatsApp] Fallo enviando a ${phone}:`, err.message);
    return { estado: 'error', detalle: err.message, wa_link: waLink, provider };
  }
}

// Disparar notificación por WhatsApp ante cualquier movimiento en el módulo de Compras
async function notifyComprasEvent({
  titulo,
  mensaje,
  solicitud_id = '',
  solicitud_codigo = '',
  sitio_name = '',
  proceso = '',
  target_role = '',
  target_email = '',
  icon = '🔔',
  created_by = 'Sistema'
}) {
  try {
    const cfg = getWhatsAppConfig();
    if (!cfg.enabled) return [];

    const recipients = await resolveRecipients({
      target_role,
      target_email,
      proceso,
      notify_admin_copy: cfg.notify_admin_copy
    });

    if (recipients.length === 0) return [];

    const lines = [
      `*CELLTREX COMPRAS* ${icon}`,
      `*${titulo}*`,
      mensaje
    ];
    if (sitio_name) lines.push(`🏢 Sitio: ${sitio_name}${proceso ? ` (${proceso})` : ''}`);
    if (created_by) lines.push(`👤 Acción por: ${created_by}`);
    if (cfg.app_url) lines.push(`🔗 ${cfg.app_url}`);

    const text = lines.join('\n');
    const results = [];

    for (const r of recipients) {
      const dispatch = await sendViaProvider(r.phone, text, {
        event_title: titulo,
        solicitud_id,
        solicitud_codigo,
        sitio_name,
        proceso,
        recipient_name: r.name,
        recipient_email: r.email,
        recipient_role: r.role
      }, cfg);

      const logEntry = appendWhatsAppLog({
        id: 'wa_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
        fecha: new Date().toISOString(),
        destinatario_nombre: r.name,
        destinatario_email: r.email,
        destinatario_rol: r.role,
        telefono: r.phone,
        titulo,
        mensaje: text,
        solicitud_id,
        solicitud_codigo,
        provider: dispatch.provider,
        estado: dispatch.estado,
        detalle_respuesta: dispatch.detalle,
        wa_link: dispatch.wa_link
      });
      results.push(logEntry);
    }

    return results;
  } catch (err) {
    console.error('[WhatsApp] Error en notifyComprasEvent:', err.message);
    return [];
  }
}

// Enviar mensaje de prueba a un número puntual
async function enviarMensajePrueba(telefono, mensajeCustom = '') {
  const phone = normalizePhone(telefono);
  if (!phone) throw new Error('Ingresa un número de WhatsApp válido (ej: +54 9 11 1234-5678)');

  const text = (mensajeCustom || '').trim() ||
    `✅ *CELLTREX COMPRAS*\nMensaje de prueba de notificaciones automáticas por WhatsApp.\nFecha: ${new Date().toLocaleString('es-AR')}`;

  const dispatch = await sendViaProvider(phone, text, { event_title: 'Mensaje de Prueba' });
  const logEntry = appendWhatsAppLog({
    id: 'wa_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
    fecha: new Date().toISOString(),
    destinatario_nombre: 'Prueba de Envío',
    destinatario_email: '',
    destinatario_rol: 'test',
    telefono: phone,
    titulo: 'Prueba de WhatsApp Celltrex',
    mensaje: text,
    solicitud_id: '',
    solicitud_codigo: '',
    provider: dispatch.provider,
    estado: dispatch.estado,
    detalle_respuesta: dispatch.detalle,
    wa_link: dispatch.wa_link
  });
  return logEntry;
}

module.exports = {
  normalizePhone,
  getWhatsAppConfig,
  getPublicWhatsAppConfig,
  saveWhatsAppConfig,
  getWhatsAppLogs,
  notifyComprasEvent,
  enviarMensajePrueba
};
