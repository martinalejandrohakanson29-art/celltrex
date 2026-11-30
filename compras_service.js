const fs = require('fs');
const path = require('path');

// Archivos de persistencia local
const SOLICITUDES_FILE = path.join(__dirname, 'compras_solicitudes.json');
const SITIOS_FILE = path.join(__dirname, 'compras_sitios.json');
const NOTIFICACIONES_FILE = path.join(__dirname, 'compras_notificaciones.json');

// Diccionario heurístico de rubros técnicos para el Asistente IA
const DICCIONARIO_RUBROS = {
  'Materiales Eléctricos': [
    'cable', 'cables', 'termomagnetica', 'termica', 'disyuntor', 'diferencial',
    'prensacable', 'canaleta', 'caño corrugado', 'caja de paso', 'bornera',
    'enchufe', 'toma', 'tecla', 'interruptor', 'lampara', 'led', 'reflector',
    'fusible', 'riel din', 'aislante', 'cinta aisladora', 'transformador',
    'contactor', 'rele', 'tablero electrico', 'jabalina', 'puesta a tierra'
  ],
  'Bulonería y Fijaciones': [
    'bulon', 'bulones', 'tornillo', 'tornillos', 'tuerca', 'tuercas', 'arandela',
    'arandelas', 'grower', 'varilla roscada', 'tarugo', 'tarugos', 'broca',
    'tirafondo', 'remache', 'remaches', 'autoperforante', 't1', 't2', 't3',
    'piton', 'grampa', 'abrazadera', 'esparrago', 'allen', 'hexagonal'
  ],
  'Pinturería y Acabados': [
    'pintura', 'esmalte', 'sintetico', 'latex', 'antióxido', 'antioxido',
    'diluyente', 'thinner', 'aguarras', 'pincel', 'rodillo', 'lija',
    'masilla', 'sellador', 'silicona', 'aerosol', 'epoxi', 'imprimacion',
    'fondo sintetico', 'cinta de papel', 'espatula'
  ],
  'Metalurgia y Perfilería': [
    'hierro', 'hierros', 'chapa', 'chapas', 'perfil', 'perfiles', 'ipn', 'upn',
    'tubo estructural', 'caño cuadrado', 'caño redondo', 'angulo', 'planchuela',
    'malla', 'metal desplegado', 'alambre', 'electrodo', 'electrodos', 'disco de corte',
    'disco de desbaste', 'soldadura', 'viga', 'chapa cincalum', 'chapa galvanizada'
  ],
  'Herramientas y EPP': [
    'guantes', 'casco', 'gafas', 'lentes de seguridad', 'arnes', 'cabo de vida',
    'calzado', 'botas', 'taladro', 'amoladora', 'destornillador', 'pinza',
    'alicate', 'llave francesa', 'llave combinada', 'nivel', 'cinta metrica',
    'escalera', 'disco', 'mecha', 'mechas'
  ],
  'Sanitarios y Plomería': [
    'caño pvc', 'codo', 'cupla', 'termofusion', 'llave de paso', 'valvula',
    'teflon', 'flexible', 'sifon', 'pileta', 'griferia', 'cano', 'pegamento pvc'
  ]
};

// Sitios iniciales de Celltrex
const SITIOS_INICIALES = [
  { id: 'sitio_pilar', name: 'Obra Pilar - Depósito Norte', color: '#00A8B5' },
  { id: 'sitio_zarate', name: 'Planta Industrial Zárate', color: '#0E4D5D' },
  { id: 'sitio_tigre', name: 'Sitio Telecomunicaciones Tigre', color: '#E65100' },
  { id: 'sitio_pto_madero', name: 'Obra Madero Celltrex', color: '#2E7D32' },
  { id: 'sitio_central', name: 'Depósito Central San Martín', color: '#5E35B1' },
  { id: 'sitio_rosario', name: 'Sitio Antenas Rosario', color: '#C2185B' }
];

// Helpers de lectura y guardado JSON
function readJSON(file, fallback) {
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (err) {
    console.error(`Error al leer ${file}:`, err.message);
  }
  return fallback;
}

function writeJSON(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`Error al escribir ${file}:`, err.message);
  }
}

// 1. Gestión de Sitios
function getSitios() {
  let sitios = readJSON(SITIOS_FILE, null);
  if (!sitios || !Array.isArray(sitios) || sitios.length === 0) {
    sitios = SITIOS_INICIALES;
    writeJSON(SITIOS_FILE, sitios);
  }
  return sitios;
}

function addSitio(name, color = '#00A8B5', createdBy = 'Sistema') {
  const cleanName = (name || '').trim();
  if (!cleanName) throw new Error('El nombre del sitio no puede estar vacío');
  
  const sitios = getSitios();
  const exists = sitios.some(s => s.name.toLowerCase() === cleanName.toLowerCase());
  if (exists) {
    return sitios.find(s => s.name.toLowerCase() === cleanName.toLowerCase());
  }

  const newId = 'sitio_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
  const newSitio = {
    id: newId,
    name: cleanName,
    color: color || '#00A8B5',
    created_at: new Date().toISOString(),
    created_by: createdBy
  };

  sitios.push(newSitio);
  writeJSON(SITIOS_FILE, sitios);
  return newSitio;
}

// 2. Gestión de Notificaciones
function getNotificaciones(userRole, userEmail) {
  const all = readJSON(NOTIFICACIONES_FILE, []);
  // Filtrar notificaciones dirigidas al rol o al usuario
  return all
    .filter(n => {
      if (n.target_role && userRole && n.target_role.toLowerCase() === userRole.toLowerCase()) return true;
      if (n.target_email && userEmail && n.target_email.toLowerCase() === userEmail.toLowerCase()) return true;
      if (!n.target_role && !n.target_email) return true;
      return false;
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function createNotificacion({ titulo, mensaje, solicitud_id, target_role, target_email, icon = '🔔', created_by = 'Sistema' }) {
  const all = readJSON(NOTIFICACIONES_FILE, []);
  const notif = {
    id: 'notif_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
    titulo,
    mensaje,
    solicitud_id,
    target_role,
    target_email,
    icon,
    created_by,
    created_at: new Date().toISOString(),
    leida: false
  };
  all.unshift(notif);
  // Mantener las últimas 200 notificaciones
  if (all.length > 200) all.length = 200;
  writeJSON(NOTIFICACIONES_FILE, all);
  return notif;
}

function marcarNotificacionesLeidas(userRole, userEmail, notifId = null) {
  let all = readJSON(NOTIFICACIONES_FILE, []);
  all = all.map(n => {
    if (notifId && n.id === notifId) return { ...n, leida: true };
    if (!notifId) {
      if (n.target_role && userRole && n.target_role.toLowerCase() === userRole.toLowerCase()) return { ...n, leida: true };
      if (n.target_email && userEmail && n.target_email.toLowerCase() === userEmail.toLowerCase()) return { ...n, leida: true };
    }
    return n;
  });
  writeJSON(NOTIFICACIONES_FILE, all);
  return true;
}

// 3. IA: Clasificación de Ítems por Rubro / Proveedor
function clasificarItemIA(descripcion) {
  const descLower = (descripcion || '').toLowerCase();
  let bestRubro = 'Otros / Varios';
  let bestScore = 0;

  for (const [rubro, keywords] of Object.entries(DICCIONARIO_RUBROS)) {
    let score = 0;
    for (const kw of keywords) {
      if (descLower.includes(kw)) {
        // Ponderar coincidencias más largas
        score += kw.length;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRubro = rubro;
    }
  }

  return {
    rubro: bestRubro,
    confianza: bestScore > 0 ? Math.min(95, 60 + bestScore * 5) : 40
  };
}

// 4. IA: Comparador Inteligente de Presupuesto vs Listado Original
function normalizarTexto(texto) {
  return (texto || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // Quitar tildes
    .replace(/[^a-z0-9\s]/g, ' ') // Quitar signos raros
    .replace(/\s+/g, ' ')
    .trim();
}

function compararPresupuestoIA(itemsOriginales = [], itemsPresupuesto = []) {
  const cotejo = [];
  const faltantes = [];
  const diferencias = [];
  const concordantes = [];

  const usadosPresupuesto = new Set();

  for (const orig of itemsOriginales) {
    const descOrigNorm = normalizarTexto(orig.descripcion);
    const cantOrig = parseFloat(orig.cantidad) || 1;

    let mejorMatch = null;
    let mejorScore = 0;
    let indexMatch = -1;

    for (let i = 0; i < itemsPresupuesto.length; i++) {
      if (usadosPresupuesto.has(i)) continue;
      const pres = itemsPresupuesto[i];
      const descPresNorm = normalizarTexto(pres.descripcion);

      // Calcular similitud de palabras
      const palabrasOrig = descOrigNorm.split(' ').filter(w => w.length > 2);
      let matchCount = 0;
      for (const p of palabrasOrig) {
        if (descPresNorm.includes(p)) matchCount++;
      }
      const score = palabrasOrig.length > 0 ? matchCount / palabrasOrig.length : 0;

      if (score > mejorScore && score >= 0.4) {
        mejorScore = score;
        mejorMatch = pres;
        indexMatch = i;
      }
    }

    if (mejorMatch) {
      usadosPresupuesto.add(indexMatch);
      const cantPres = parseFloat(mejorMatch.cantidad) || cantOrig;
      const cantDiff = Math.abs(cantOrig - cantPres) > 0.001;

      const resultadoItem = {
        item_id: orig.id,
        descripcion_solicitada: orig.descripcion,
        cantidad_solicitada: orig.cantidad,
        unidad_solicitada: orig.unidad || 'u',
        descripcion_cotizada: mejorMatch.descripcion,
        cantidad_cotizada: mejorMatch.cantidad || cantPres,
        precio_unitario: mejorMatch.precio_unitario || null,
        precio_total: mejorMatch.precio_total || null,
        similitud: Math.round(mejorScore * 100),
        estado: cantDiff ? 'DIFERENCIA_CANTIDAD' : 'COINCIDENCIA_OK',
        nota: cantDiff 
          ? `Difiere cantidad: solicitada ${orig.cantidad} vs cotizada ${cantPres}` 
          : 'Coincide con lo solicitado'
      };

      if (cantDiff) {
        diferencias.push(resultadoItem);
      } else {
        concordantes.push(resultadoItem);
      }
      cotejo.push(resultadoItem);
    } else {
      // Ítem no encontrado en el presupuesto -> FALTANTE
      const faltanteItem = {
        item_id: orig.id,
        descripcion_solicitada: orig.descripcion,
        cantidad_solicitada: orig.cantidad,
        unidad_solicitada: orig.unidad || 'u',
        estado: 'FALTANTE',
        nota: 'No figura en el presupuesto del proveedor. Cotizar en proveedor alternativo.'
      };
      faltantes.push(faltanteItem);
      cotejo.push(faltanteItem);
    }
  }

  // Ítems extras presentes en el presupuesto que no estaban en la solicitud original
  const extras = [];
  for (let i = 0; i < itemsPresupuesto.length; i++) {
    if (!usadosPresupuesto.has(i)) {
      extras.push({
        descripcion: itemsPresupuesto[i].descripcion,
        cantidad: itemsPresupuesto[i].cantidad,
        precio_total: itemsPresupuesto[i].precio_total,
        estado: 'ITEM_EXTRA',
        nota: 'Ítem agregado por el proveedor no contemplado en la lista original.'
      });
    }
  }

  const totalOriginal = itemsOriginales.length;
  const porcentajeCotizado = totalOriginal > 0 
    ? Math.round(((totalOriginal - faltantes.length) / totalOriginal) * 100) 
    : 100;

  return {
    resumen: `La IA analizó ${totalOriginal} ítems solicitados. Se cotizó el ${porcentajeCotizado}%. Coincidentes: ${concordantes.length}, Con diferencias: ${diferencias.length}, Faltantes no cotizados: ${faltantes.length}.`,
    porcentaje_cotizado: porcentajeCotizado,
    total_solicitado: totalOriginal,
    concordantes,
    diferencias,
    faltantes,
    extras,
    cotejo_completo: cotejo,
    timestamp: new Date().toISOString()
  };
}

// 5. Gestión de Solicitudes de Compras
function getSolicitudes(filtros = {}) {
  let list = readJSON(SOLICITUDES_FILE, []);
  
  if (filtros.estado) {
    list = list.filter(s => s.estado === filtros.estado);
  }
  if (filtros.sitio_id) {
    list = list.filter(s => s.sitio_id === filtros.sitio_id);
  }
  if (filtros.rubro) {
    list = list.filter(s => s.rubros && s.rubros.includes(filtros.rubro));
  }
  if (filtros.proceso && filtros.proceso !== 'TODOS') {
    list = list.filter(s => (s.proceso || 'CLARO').toUpperCase() === filtros.proceso.toUpperCase());
  }
  if (filtros.search) {
    const term = filtros.search.toLowerCase();
    list = list.filter(s => 
      s.codigo.toLowerCase().includes(term) ||
      (s.sitio_name && s.sitio_name.toLowerCase().includes(term)) ||
      (s.proceso && s.proceso.toLowerCase().includes(term)) ||
      (s.observaciones_solicitante && s.observaciones_solicitante.toLowerCase().includes(term)) ||
      (s.created_by && s.created_by.name && s.created_by.name.toLowerCase().includes(term))
    );
  }

  return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getSolicitudById(id) {
  const list = readJSON(SOLICITUDES_FILE, []);
  return list.find(s => s.id === id || s.codigo === id);
}

function saveSolicitud(solicitud) {
  const list = readJSON(SOLICITUDES_FILE, []);
  const idx = list.findIndex(s => s.id === solicitud.id);
  if (idx !== -1) {
    list[idx] = solicitud;
  } else {
    list.unshift(solicitud);
  }
  writeJSON(SOLICITUDES_FILE, list);
  return solicitud;
}

function generarCodigoSolicitud() {
  const list = readJSON(SOLICITUDES_FILE, []);
  const year = new Date().getFullYear();
  const nextNum = (list.length + 1).toString().padStart(3, '0');
  return `SOL-${year}-${nextNum}`;
}

// Crear nueva Solicitud
function createSolicitud({
  proceso = 'CLARO',
  sitio_id,
  sitio_name,
  rubros = [],
  observaciones_solicitante = '',
  archivo_original = null,
  items = [],
  user
}) {
  const id = 'sol_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
  const codigo = generarCodigoSolicitud();
  const procesoFinal = (proceso || 'CLARO').toUpperCase();

  // Procesar ítems con clasificación inicial por IA
  const itemsProcesados = items.map((it, idx) => {
    const clasificacion = clasificarItemIA(it.descripcion);
    return {
      id: it.id || `item_${idx + 1}`,
      posicion: idx + 1,
      descripcion: (it.descripcion || '').trim(),
      cantidad: parseFloat(it.cantidad) || 1,
      unidad: (it.unidad || 'u').trim(),
      rubro_sugerido: clasificacion.rubro,
      rubro_confirmado: clasificacion.rubro,
      confianza_ia: clasificacion.confianza,
      observaciones: it.observaciones || ''
    };
  });

  const nuevaSolicitud = {
    id,
    codigo,
    proceso: procesoFinal,
    sitio_id,
    sitio_name,
    rubros: Array.isArray(rubros) ? rubros : [rubros].filter(Boolean),
    observaciones_solicitante,
    archivo_original,
    items: itemsProcesados,
    estado: 'solicitado', // 1. Solicitado
    estado_label: 'Nueva Solicitud',
    presupuestos: [],
    archivos_proveedores: [],
    created_by: {
      id: user?.id || 'u_anon',
      name: user?.name || 'Solicitante de Obra',
      email: user?.email || 'solicitante@celltrex.com',
      role: user?.role || 'solicitante'
    },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    historial_cambios: [
      {
        id: 'hist_1',
        fecha: new Date().toISOString(),
        usuario_nombre: user?.name || 'Solicitante de Obra',
        usuario_rol: user?.role || 'solicitante',
        accion: 'Creación de Solicitud',
        detalle: `Solicitud creada con ${itemsProcesados.length} materiales para el sitio "${sitio_name}".`
      }
    ],
    comentarios: []
  };

  saveSolicitud(nuevaSolicitud);

  // Disparar notificación para el Encargado de Compras
  createNotificacion({
    titulo: `Nueva Solicitud de Materiales: ${codigo}`,
    mensaje: `${user?.name || 'Un solicitante'} cargó ${itemsProcesados.length} materiales para "${sitio_name}".`,
    solicitud_id: id,
    target_role: 'compras',
    icon: '🛒',
    created_by: user?.name || 'Solicitante'
  });

  return nuevaSolicitud;
}

// Cambiar estado con auditoría y notificaciones automáticas
const MAPA_ESTADOS = {
  'solicitado': { label: 'Nueva Solicitud', badge: 'badge-solicitado' },
  'enviado_proveedor': { label: 'Enviado al Proveedor', badge: 'badge-enviado' },
  'presupuestado': { label: 'Presupuestado (Pendiente Aprobación)', badge: 'badge-presupuestado' },
  'aprobado': { label: 'Aprobado', badge: 'badge-aprobado' },
  'con_observaciones': { label: 'Con Observaciones', badge: 'badge-observaciones' },
  'rechazado': { label: 'Presupuesto Rechazado', badge: 'badge-rechazado' },
  'comprado': { label: 'Comprado', badge: 'badge-comprado' },
  'en_preparacion': { label: 'En Preparación', badge: 'badge-preparacion' },
  'listo_retirar': { label: 'Listo para Retirar', badge: 'badge-listo' },
  'retirado': { label: 'Retirado (Finalizado)', badge: 'badge-retirado' }
};

function cambiarEstadoSolicitud(solicitudId, nuevoEstado, user, comentario = '', archivoAdjunto = null) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  const estadoInfo = MAPA_ESTADOS[nuevoEstado];
  if (!estadoInfo) throw new Error(`Estado desconocido: ${nuevoEstado}`);

  const estadoAnteriorLabel = sol.estado_label || sol.estado;
  sol.estado = nuevoEstado;
  sol.estado_label = estadoInfo.label;
  sol.updated_at = new Date().toISOString();

  // Guardar archivo adjunto de ajuste si fue provisto por el solicitante
  if (archivoAdjunto) {
    if (!sol.archivos_observaciones) sol.archivos_observaciones = [];
    sol.archivos_observaciones.push(archivoAdjunto);
    sol.archivo_ajuste_solicitante = archivoAdjunto;
  }

  const detalleArchivo = archivoAdjunto ? ` [Archivo adjunto de ajuste: "${archivoAdjunto.originalname}"]` : '';
  const auditEntry = {
    id: 'hist_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Usuario',
    usuario_rol: user?.role || 'operador',
    accion: `Cambio de Estado a: ${estadoInfo.label}`,
    detalle: comentario 
      ? `Estado cambiado de "${estadoAnteriorLabel}" a "${estadoInfo.label}". Motivo/Observación: "${comentario}"${detalleArchivo}`
      : `Estado cambiado de "${estadoAnteriorLabel}" a "${estadoInfo.label}".${detalleArchivo}`
  };
  sol.historial_cambios.unshift(auditEntry);

  if (comentario && comentario.trim()) {
    sol.comentarios.push({
      id: 'com_' + Date.now().toString(36),
      fecha: new Date().toISOString(),
      usuario_nombre: user?.name || 'Usuario',
      usuario_rol: user?.role || 'operador',
      mensaje: comentario.trim() + (archivoAdjunto ? ` (Adjuntó: ${archivoAdjunto.originalname})` : ''),
      archivo: archivoAdjunto,
      tipo: 'estado'
    });
  }

  // Notificaciones automáticas según el estado
  if (nuevoEstado === 'enviado_proveedor') {
    createNotificacion({
      titulo: `Cotización en curso: ${sol.codigo}`,
      mensaje: `El Encargado de Compras envió el listado de materiales a los proveedores.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '📤',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'presupuestado') {
    createNotificacion({
      titulo: `Presupuesto listo para revisar: ${sol.codigo}`,
      mensaje: `Se cargaron las cotizaciones de materiales para "${sol.sitio_name}". Por favor revísalas y apruébalas.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '📋',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'aprobado') {
    createNotificacion({
      titulo: `Solicitud Aprobada: ${sol.codigo}`,
      mensaje: `${user?.name || 'El solicitante'} aprobó el presupuesto para "${sol.sitio_name}". Listo para compra.`,
      solicitud_id: sol.id,
      target_role: 'compras',
      icon: '✅',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'con_observaciones') {
    const msgNotif = archivoAdjunto
      ? `${user?.name || 'El solicitante'} aprobó con observaciones y adjuntó planilla ajustada (${archivoAdjunto.originalname}): "${comentario}"`
      : `${user?.name || 'El solicitante'} dejó observaciones en "${sol.sitio_name}": "${comentario}"`;
    createNotificacion({
      titulo: archivoAdjunto ? `Aprobado con Observaciones y Planilla: ${sol.codigo}` : `Presupuesto con Observaciones: ${sol.codigo}`,
      mensaje: msgNotif,
      solicitud_id: sol.id,
      target_role: 'compras',
      icon: archivoAdjunto ? '📎' : '⚠️',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'rechazado') {
    createNotificacion({
      titulo: `Presupuesto Rechazado: ${sol.codigo}`,
      mensaje: `${user?.name || 'El solicitante'} rechazó el presupuesto para "${sol.sitio_name}". Motivo: "${comentario}"`,
      solicitud_id: sol.id,
      target_role: 'compras',
      icon: '❌',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'comprado') {
    createNotificacion({
      titulo: `Materiales Comprados: ${sol.codigo}`,
      mensaje: `La compra de materiales para "${sol.sitio_name}" fue realizada exitosamente por Compras.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '💳',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'en_preparacion') {
    createNotificacion({
      titulo: `Materiales en Preparación: ${sol.codigo}`,
      mensaje: `El proveedor ya se encuentra preparando los materiales para "${sol.sitio_name}". Te avisaremos cuando estén listos para retirar.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '📦',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'listo_retirar') {
    createNotificacion({
      titulo: `¡Materiales listos para retirar! ${sol.codigo}`,
      mensaje: `Los materiales para "${sol.sitio_name}" ya están listos para ser retirados en el proveedor.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '🚚',
      created_by: user?.name
    });
  } else if (nuevoEstado === 'retirado') {
    createNotificacion({
      titulo: `Materiales Retirados: ${sol.codigo}`,
      mensaje: `Los materiales para "${sol.sitio_name}" fueron retirados del proveedor. Circuito completado con éxito.`,
      solicitud_id: sol.id,
      target_email: sol.created_by.email,
      icon: '🏁',
      created_by: user?.name
    });
  }

  saveSolicitud(sol);
  return sol;
}

// Agregar comentario
function addComentario(solicitudId, { mensaje, user }) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  const nuevoComentario = {
    id: 'com_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Usuario',
    usuario_rol: user?.role || 'operador',
    mensaje: mensaje.trim(),
    tipo: 'general'
  };

  sol.comentarios.push(nuevoComentario);
  sol.updated_at = new Date().toISOString();

  // Registrar auditoría
  sol.historial_cambios.unshift({
    id: 'hist_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Usuario',
    usuario_rol: user?.role || 'operador',
    accion: 'Nuevo Mensaje / Observación',
    detalle: `Mensaje de ${user?.name}: "${mensaje.trim().substring(0, 80)}..."`
  });

  saveSolicitud(sol);
  return nuevoComentario;
}

// Subir presupuesto de proveedor y ejecutar cotejo IA
function addPresupuestoProveedor(solicitudId, { proveedor, rubro, monto_total, moneda = 'ARS', archivo, items_cotizados = [], user }) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  // Ejecutar comparador inteligente de IA
  const comparacion = compararPresupuestoIA(sol.items || [], items_cotizados || []);

  const presId = 'pres_' + Date.now().toString(36);
  const nuevoPresupuesto = {
    id: presId,
    proveedor: (proveedor || 'Proveedor General').trim(),
    rubro: rubro || 'Varios',
    monto_total: parseFloat(monto_total) || 0,
    moneda: moneda || 'ARS',
    archivo,
    fecha_carga: new Date().toISOString(),
    subido_por: user?.name || 'Compras',
    analisis_ia: comparacion
  };

  if (!sol.presupuestos) sol.presupuestos = [];
  sol.presupuestos.push(nuevoPresupuesto);
  sol.updated_at = new Date().toISOString();

  // Auditoría
  sol.historial_cambios.unshift({
    id: 'hist_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Compras',
    usuario_rol: user?.role || 'compras',
    accion: 'Carga de Presupuesto',
    detalle: `Se cargó presupuesto de "${proveedor}" (${moneda} ${monto_total}). Cotejo IA: ${comparacion.porcentaje_cotizado}% de materiales cotizados.`
  });

  saveSolicitud(sol);
  return nuevoPresupuesto;
}

module.exports = {
  getSitios,
  addSitio,
  getNotificaciones,
  createNotificacion,
  marcarNotificacionesLeidas,
  clasificarItemIA,
  compararPresupuestoIA,
  getSolicitudes,
  getSolicitudById,
  createSolicitud,
  cambiarEstadoSolicitud,
  addComentario,
  addPresupuestoProveedor,
  MAPA_ESTADOS,
  DICCIONARIO_RUBROS
};
