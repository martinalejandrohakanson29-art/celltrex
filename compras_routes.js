const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const comprasService = require('./compras_service');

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

// 3. Listar solicitudes con filtros
router.get('/solicitudes', (req, res) => {
  try {
    const { estado, sitio_id, rubro, proceso, search } = req.query;
    const solicitudes = comprasService.getSolicitudes({ estado, sitio_id, rubro, proceso, search });
    res.json({ success: true, data: solicitudes });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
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

module.exports = router;
