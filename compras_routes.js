const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const comprasService = require('./compras_service');
const whatsappService = require('./whatsapp_service');

// Configuración de Multer para archivos de compras
const uploadDir = path.join(__dirname, 'uploads', 'compras');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, uniqueSuffix + '-' + safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 } // 30MB
});

// 1. Obtener sitios
router.get('/sitios', (req, res) => {
  try {
    const sitios = comprasService.getSitios();
    res.json({ success: true, data: sitios });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Crear nuevo sitio al vuelo con el signo "+"
router.post('/sitios', (req, res) => {
  try {
    const { name, color } = req.body;
    const user = req.body.user || { name: 'Operador' };
    const nuevoSitio = comprasService.addSitio(name, color, user.name);
    res.json({ success: true, data: nuevoSitio });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 3. Listar solicitudes con filtros y orden
router.get('/solicitudes', (req, res) => {
  try {
    const { estado, sitio_id, rubro, proceso, search, sort } = req.query;
    const solicitudes = comprasService.getSolicitudes({ estado, sitio_id, rubro, proceso, search, sort });
    res.json({ success: true, data: solicitudes });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3B. Guardar orden manual de solicitudes (Drag & Drop / flechas)
router.put('/solicitudes/reordenar', (req, res) => {
  try {
    const { ordered_ids } = req.body;
    const updated = comprasService.reordenarSolicitudes(ordered_ids || []);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Detalle de una solicitud
router.get('/solicitudes/:id', (req, res) => {
  try {
    const sol = comprasService.getSolicitudById(req.params.id);
    if (!sol) return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });
    res.json({ success: true, data: sol });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4B. Eliminar una solicitud mal cargada
router.delete('/solicitudes/:id', (req, res) => {
  try {
    const deleted = comprasService.deleteSolicitud(req.params.id);
    res.json({ success: true, data: { id: deleted.id, codigo: deleted.codigo } });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

// 4C. Descargar archivo original (Excel o PDF) subido por el solicitante con su nombre original
router.get('/solicitudes/:id/archivo-original', (req, res) => {
  try {
    const sol = comprasService.getSolicitudById(req.params.id);
    if (!sol || !sol.archivo_original || !sol.archivo_original.filename) {
      return res.status(404).json({ success: false, error: 'Esta solicitud no posee archivo original adjunto' });
    }
    const filePath = path.join(uploadDir, path.basename(sol.archivo_original.filename));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'El archivo original no se encuentra en el servidor' });
    }
    const downloadName = sol.archivo_original.originalname || sol.archivo_original.filename;
    return res.download(filePath, downloadName);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4D. Mover manualmente materiales entre categorías/rubros en el Separador IA
router.put('/solicitudes/:id/items-rubros', (req, res) => {
  try {
    const { cambios, user } = req.body;
    const result = comprasService.actualizarRubrosItems(req.params.id, cambios || [], user);
    res.json({ success: true, data: result.solicitud, movidos: result.movidos });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Crear nueva solicitud (acepta adjunto opcional de archivo Excel y lista de ítems)
router.post('/solicitudes', upload.single('archivo'), (req, res) => {
  try {
    const body = req.body;
    let items = [];
    if (body.items) {
      items = typeof body.items === 'string' ? JSON.parse(body.items) : body.items;
    }

    let rubros = [];
    if (body.rubros) {
      rubros = typeof body.rubros === 'string' ? JSON.parse(body.rubros) : body.rubros;
    }

    let user = { name: 'Solicitante', role: 'solicitante' };
    if (body.user) {
      user = typeof body.user === 'string' ? JSON.parse(body.user) : body.user;
    }

    let archivoOriginal = null;
    if (req.file) {
      archivoOriginal = {
        filename: req.file.filename,
        originalname: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: `/uploads/compras/${req.file.filename}`
      };
    }

    const nuevaSol = comprasService.createSolicitud({
      proceso: body.proceso || 'CLARO',
      sitio_id: body.sitio_id,
      sitio_name: body.sitio_name,
      rubros,
      observaciones_solicitante: body.observaciones_solicitante || '',
      archivo_original: archivoOriginal,
      items,
      user
    });

    res.json({ success: true, data: nuevaSol });
  } catch (err) {
    console.error('Error al crear solicitud:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// 6. Cambiar estado de solicitud (auditoría + notificaciones + archivo adjunto de observación)
router.put('/solicitudes/:id/estado', upload.single('archivo_observacion'), (req, res) => {
  try {
    let { nuevo_estado, comentario, user } = req.body;
    if (!nuevo_estado) {
      return res.status(400).json({ success: false, error: 'Nuevo estado requerido' });
    }

    if (user && typeof user === 'string') {
      try { user = JSON.parse(user); } catch (e) {}
    }

    let archivoAdjunto = null;
    if (req.file) {
      archivoAdjunto = {
        filename: req.file.filename,
        originalname: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: `/uploads/compras/${req.file.filename}`,
        subido_el: new Date().toISOString()
      };
    }

    const solActualizada = comprasService.cambiarEstadoSolicitud(req.params.id, nuevo_estado, user, comentario, archivoAdjunto);
    res.json({ success: true, data: solActualizada });
  } catch (err) {
    console.error('Error en PUT /solicitudes/:id/estado:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// 7. Agregar mensaje u observación
router.post('/solicitudes/:id/comentarios', (req, res) => {
  try {
    const { mensaje, user } = req.body;
    if (!mensaje || !mensaje.trim()) {
      return res.status(400).json({ success: false, error: 'El mensaje no puede estar vacío' });
    }
    const comentario = comprasService.addComentario(req.params.id, { mensaje, user });
    res.json({ success: true, data: comentario });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 8. Subir presupuesto de proveedor con análisis IA
router.post('/solicitudes/:id/presupuestos', upload.single('archivo_presupuesto'), (req, res) => {
  try {
    const { proveedor, rubro, monto_total, moneda } = req.body;
    let items_cotizados = [];
    if (req.body.items_cotizados) {
      items_cotizados = typeof req.body.items_cotizados === 'string' 
        ? JSON.parse(req.body.items_cotizados) 
        : req.body.items_cotizados;
    }

    let user = { name: 'Encargado de Compras', role: 'compras' };
    if (req.body.user) {
      user = typeof req.body.user === 'string' ? JSON.parse(req.body.user) : req.body.user;
    }

    let archivo = null;
    if (req.file) {
      archivo = {
        filename: req.file.filename,
        originalname: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: `/uploads/compras/${req.file.filename}`
      };
    }

    const nuevoPres = comprasService.addPresupuestoProveedor(req.params.id, {
      proveedor,
      rubro,
      monto_total,
      moneda,
      archivo,
      items_cotizados,
      user
    });

    res.json({ success: true, data: nuevoPres });
  } catch (err) {
    console.error('Error al agregar presupuesto:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// 9. IA: Clasificar ítems de la solicitud por rubro y agrupar para proveedores
router.post('/solicitudes/:id/ia-clasificar', (req, res) => {
  try {
    const sol = comprasService.getSolicitudById(req.params.id);
    if (!sol) return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });

    const grupos = {};
    for (const item of (sol.items || [])) {
      const rubro = item.rubro_confirmado || item.rubro_sugerido || 'Otros / Varios';
      if (!grupos[rubro]) grupos[rubro] = [];
      grupos[rubro].push(item);
    }

    res.json({
      success: true,
      solicitud_id: sol.id,
      codigo: sol.codigo,
      sitio_name: sol.sitio_name,
      grupos_por_rubro: grupos
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. IA: Comparar directamente dos listas de ítems (útil para previsualización inmediata en el frontend)
router.post('/ia/comparar-directo', (req, res) => {
  try {
    const { items_originales, items_presupuesto } = req.body;
    const resultado = comprasService.compararPresupuestoIA(items_originales || [], items_presupuesto || []);
    res.json({ success: true, data: resultado });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 11. Obtener notificaciones del usuario
router.get('/notificaciones', (req, res) => {
  try {
    const { role, email } = req.query;
    const notifs = comprasService.getNotificaciones(role, email);
    const noLeidas = notifs.filter(n => !n.leida).length;
    res.json({ success: true, data: notifs, no_leidas: noLeidas });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 12. Marcar notificaciones como leídas
router.post('/notificaciones/marcar-leidas', (req, res) => {
  try {
    const { role, email, notif_id } = req.body;
    comprasService.marcarNotificacionesLeidas(role, email, notif_id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 13. Revisión y Depuración del Encargado de Depósito (tildado de stock y envío depurado a Compras)
router.post('/solicitudes/:id/revision-deposito', (req, res) => {
  try {
    const { items_revision, observaciones_deposito, user } = req.body;
    const sol = comprasService.procesarRevisionDeposito(req.params.id, {
      items_revision: Array.isArray(items_revision) ? items_revision : [],
      observaciones_deposito: observaciones_deposito || '',
      user
    });
    res.json({ success: true, data: sol });
  } catch (err) {
    console.error('Error en revision-deposito:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// 14. Cruce de Datos: Ingresar materiales de compra para "Stock Depósito" al inventario
router.post('/solicitudes/:id/ingresar-stock', (req, res) => {
  try {
    const { user } = req.body || {};
    const result = comprasService.ingresarSolicitudAStock(req.params.id, user);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('Error en ingresar-stock:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// 15. Stock Depósito: Listar inventario
router.get('/stock', (req, res) => {
  try {
    const { search, rubro, bajo_stock } = req.query;
    const stock = comprasService.getStock({ search, rubro, bajo_stock });
    res.json({ success: true, data: stock });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 16. Stock Depósito: Historial de movimientos
router.get('/stock/movimientos', (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 100;
    const movs = comprasService.getStockMovimientos(limit);
    res.json({ success: true, data: movs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 17. Stock Depósito: Alta manual de material
router.post('/stock', (req, res) => {
  try {
    const { descripcion, rubro, unidad, cantidad, stock_minimo, ubicacion, user } = req.body;
    const item = comprasService.addStockItem({ descripcion, rubro, unidad, cantidad, stock_minimo, ubicacion, user });
    res.json({ success: true, data: item });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 18. Stock Depósito: Importación masiva desde Excel
router.post('/stock/importar', (req, res) => {
  try {
    const { items, user } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Lista de materiales vacía' });
    }
    const result = comprasService.importStockBulk(items, user);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 19. Stock Depósito: Editar material
router.put('/stock/:id', (req, res) => {
  try {
    const { user, ...updates } = req.body;
    const item = comprasService.updateStockItem(req.params.id, updates, user);
    res.json({ success: true, data: item });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 20. Stock Depósito: Ajuste rápido (+/-) de cantidad
router.post('/stock/:id/ajustar', (req, res) => {
  try {
    const { delta, motivo, referencia, user } = req.body;
    const result = comprasService.adjustStockQuantity(req.params.id, delta, motivo, referencia, 'AJUSTE_MANUAL', user);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 21. Stock Depósito: Eliminar material
router.delete('/stock/:id', (req, res) => {
  try {
    comprasService.deleteStockItem(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 22. WhatsApp: Obtener configuración actual (sin exponer API Key en texto plano)
router.get('/whatsapp/config', (req, res) => {
  try {
    res.json({ success: true, data: whatsappService.getPublicWhatsAppConfig() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 23. WhatsApp: Guardar configuración de proveedor (Evolution API / WAHA / Meta Cloud / Webhook / Twilio / Manual)
router.put('/whatsapp/config', (req, res) => {
  try {
    const saved = whatsappService.saveWhatsAppConfig(req.body || {});
    res.json({ success: true, data: saved });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 24. WhatsApp: Enviar mensaje de prueba
router.post('/whatsapp/test', async (req, res) => {
  try {
    const { telefono, mensaje } = req.body || {};
    const result = await whatsappService.enviarMensajePrueba(telefono, mensaje);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 25. WhatsApp: Historial de envíos y enlaces directos wa.me
router.get('/whatsapp/logs', (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 100;
    const logs = whatsappService.getWhatsAppLogs(limit);
    res.json({ success: true, data: logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
