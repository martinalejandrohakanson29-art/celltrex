const fs = require('fs');
const path = require('path');
const whatsappService = require('./whatsapp_service');

// Archivos de persistencia local
const SOLICITUDES_FILE = path.join(__dirname, 'compras_solicitudes.json');
const SITIOS_FILE = path.join(__dirname, 'compras_sitios.json');
const NOTIFICACIONES_FILE = path.join(__dirname, 'compras_notificaciones.json');
const STOCK_FILE = path.join(__dirname, 'compras_stock.json');
const STOCK_MOVS_FILE = path.join(__dirname, 'compras_stock_movimientos.json');

// Diccionario heurístico de rubros técnicos para el Asistente IA
const DICCIONARIO_RUBROS = {
  'Materiales Eléctricos': [
    'cable', 'cables', 'termomagnetica', 'termica', 'disyuntor', 'diferencial',
    'prensacable', 'canaleta', 'caño corrugado', 'caja de paso', 'bornera',
    'enchufe', 'toma', 'tecla', 'interruptor', 'lampara', 'led', 'reflector',
    'fusible', 'riel din', 'aislante', 'cinta aisladora', 'transformador',
    'contactor', 'rele', 'tablero electrico', 'jabalina', 'puesta a tierra',
    'tuflex', 'rj45', 'precinto', 'terminal', 'termocontraible', 'ctap',
    'capuchon', 'conector', 'conect.', 'grasa grafitada'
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
const SITIO_STOCK_DEPOSITO = {
  id: 'sitio_stock_deposito',
  name: 'Stock Depósito',
  color: '#0D9488',
  es_stock_deposito: true
};

const SITIOS_INICIALES = [
  SITIO_STOCK_DEPOSITO,
  { id: 'sitio_pilar', name: 'Obra Pilar - Depósito Norte', color: '#00A8B5' },
  { id: 'sitio_zarate', name: 'Planta Industrial Zárate', color: '#0E4D5D' },
  { id: 'sitio_tigre', name: 'Sitio Telecomunicaciones Tigre', color: '#E65100' },
  { id: 'sitio_pto_madero', name: 'Obra Madero Celltrex', color: '#2E7D32' },
  { id: 'sitio_central', name: 'Depósito Central San Martín', color: '#5E35B1' },
  { id: 'sitio_rosario', name: 'Sitio Antenas Rosario', color: '#C2185B' }
];

// Stock inicial de ejemplo para Depósito Central Celltrex
const STOCK_INICIAL = [
  {
    id: 'stk_cable_4mm',
    codigo: 'STK-001',
    descripcion: 'Cable unipolar 4mm Normalizado IRAM antillama',
    rubro: 'Materiales Eléctricos',
    unidad: 'm',
    cantidad: 120,
    stock_minimo: 30,
    ubicacion: 'Estantería A1',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  },
  {
    id: 'stk_bulon_hex',
    codigo: 'STK-002',
    descripcion: 'Bulones hexagonales 1/2 x 2 pulg con tuerca y arandela grower',
    rubro: 'Bulonería y Fijaciones',
    unidad: 'u',
    cantidad: 150,
    stock_minimo: 50,
    ubicacion: 'Cajonera B3',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  },
  {
    id: 'stk_tornillo_t1',
    codigo: 'STK-003',
    descripcion: 'Tornillos autoperforantes T1 10x3/4 hex con arandela',
    rubro: 'Bulonería y Fijaciones',
    unidad: 'u',
    cantidad: 600,
    stock_minimo: 200,
    ubicacion: 'Cajonera B1',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  },
  {
    id: 'stk_termica_25a',
    codigo: 'STK-004',
    descripcion: 'Termomagnetica bipolar Schneider Electric 25A',
    rubro: 'Materiales Eléctricos',
    unidad: 'u',
    cantidad: 5,
    stock_minimo: 4,
    ubicacion: 'Estantería A2',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  },
  {
    id: 'stk_electrodo_25',
    codigo: 'STK-005',
    descripcion: 'Electrodos punta azul 2.5mm Conarco caja 5kg',
    rubro: 'Metalurgia y Perfilería',
    unidad: 'kg',
    cantidad: 10,
    stock_minimo: 5,
    ubicacion: 'Sector Soldadura C1',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  },
  {
    id: 'stk_cinta_aisl',
    codigo: 'STK-006',
    descripcion: 'Cinta aisladora PVC 3M 20m negra',
    rubro: 'Materiales Eléctricos',
    unidad: 'u',
    cantidad: 25,
    stock_minimo: 10,
    ubicacion: 'Estantería A1',
    updated_at: new Date().toISOString(),
    updated_by: 'Sistema'
  }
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

// Helper: Verificar si un sitio es "Stock Depósito"
function esSitioStockDeposito(sitioId, sitioName) {
  if (sitioId === 'sitio_stock_deposito') return true;
  const norm = normalizarTexto(sitioName || '');
  return norm === 'stock deposito' || norm.includes('stock deposito');
}

// 1. Gestión de Sitios
function getSitios() {
  let sitios = readJSON(SITIOS_FILE, null);
  if (!sitios || !Array.isArray(sitios) || sitios.length === 0) {
    sitios = [...SITIOS_INICIALES];
    writeJSON(SITIOS_FILE, sitios);
  } else {
    // Asegurar que siempre exista el sitio "Stock Depósito"
    const hasStockSite = sitios.some(s => esSitioStockDeposito(s.id, s.name));
    if (!hasStockSite) {
      sitios.unshift({ ...SITIO_STOCK_DEPOSITO });
      writeJSON(SITIOS_FILE, sitios);
    }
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

  // Disparar notificación por WhatsApp en segundo plano (no bloquea la respuesta)
  try {
    const solMeta = solicitud_id ? getSolicitudById(solicitud_id) : null;
    whatsappService.notifyComprasEvent({
      titulo,
      mensaje,
      solicitud_id: solicitud_id || '',
      solicitud_codigo: solMeta?.codigo || '',
      sitio_name: solMeta?.sitio_name || '',
      proceso: solMeta?.proceso || '',
      target_role: target_role || '',
      target_email: target_email || '',
      icon,
      created_by
    }).catch(err => console.warn('[WhatsApp] Error asíncrono:', err.message));
  } catch (e) {}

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

  if (filtros.sort === 'manual') {
    return list.sort((a, b) => {
      const oa = typeof a.orden === 'number' ? a.orden : 999999;
      const ob = typeof b.orden === 'number' ? b.orden : 999999;
      if (oa !== ob) return oa - ob;
      return new Date(b.created_at) - new Date(a.created_at);
    });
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

function deleteSolicitud(id) {
  const list = readJSON(SOLICITUDES_FILE, []);
  const target = list.find(s => s.id === id || s.codigo === id);
  if (!target) throw new Error('Solicitud no encontrada');

  const updated = list.filter(s => s.id !== target.id);
  writeJSON(SOLICITUDES_FILE, updated);

  // Limpiar notificaciones asociadas a la solicitud eliminada
  try {
    const notifs = readJSON(NOTIFICACIONES_FILE, []);
    const filteredNotifs = notifs.filter(n => n.solicitud_id !== target.id);
    writeJSON(NOTIFICACIONES_FILE, filteredNotifs);
  } catch (e) {}

  return target;
}

function reordenarSolicitudes(orderedIds = []) {
  if (!Array.isArray(orderedIds)) throw new Error('Lista de orden inválida');
  const list = readJSON(SOLICITUDES_FILE, []);
  const orderMap = new Map();
  orderedIds.forEach((id, idx) => orderMap.set(String(id), idx));

  let nextIdx = orderedIds.length;
  for (const sol of list) {
    if (orderMap.has(String(sol.id))) {
      sol.orden = orderMap.get(String(sol.id));
    } else {
      sol.orden = nextIdx++;
    }
  }

  list.sort((a, b) => (a.orden ?? 999999) - (b.orden ?? 999999));
  writeJSON(SOLICITUDES_FILE, list);
  return list;
}

function actualizarRubrosItems(solicitudId, cambios = [], user = null) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  const cambiosMap = new Map();
  if (Array.isArray(cambios)) {
    for (const c of cambios) {
      if (c && c.item_id && c.rubro) {
        cambiosMap.set(String(c.item_id), String(c.rubro).trim());
      }
    }
  } else if (cambios && typeof cambios === 'object') {
    for (const [itemId, rubro] of Object.entries(cambios)) {
      if (rubro) cambiosMap.set(String(itemId), String(rubro).trim());
    }
  }

  let movidos = 0;
  const detallesMov = [];

  for (const it of (sol.items || [])) {
    const nuevoRubro = cambiosMap.get(String(it.id));
    const rubroActual = it.rubro_confirmado || it.rubro_sugerido || 'Otros / Varios';
    if (nuevoRubro && nuevoRubro !== rubroActual) {
      it.rubro_confirmado = nuevoRubro;
      movidos++;
      detallesMov.push(`"${it.descripcion.substring(0, 35)}" (${rubroActual} → ${nuevoRubro})`);
    }
  }

  for (const it of (sol.items_originales || [])) {
    const nuevoRubro = cambiosMap.get(String(it.id));
    if (nuevoRubro) {
      it.rubro_confirmado = nuevoRubro;
    }
  }

  // Actualizar lista resumen de rubros en la solicitud según los ítems vigentes
  if (sol.items && sol.items.length > 0) {
    const rubrosUnicos = Array.from(new Set(
      sol.items.map(it => it.rubro_confirmado || it.rubro_sugerido).filter(Boolean)
    ));
    if (rubrosUnicos.length > 0) {
      sol.rubros = rubrosUnicos;
    }
  }

  sol.updated_at = new Date().toISOString();

  if (movidos > 0) {
    sol.historial_cambios.unshift({
      id: 'hist_' + Date.now().toString(36),
      fecha: new Date().toISOString(),
      usuario_nombre: user?.name || 'Encargado de Compras',
      usuario_rol: user?.role || 'compras',
      accion: 'Recategorización Manual de Materiales',
      detalle: `Se movieron ${movidos} material(es) de categoría: ${detallesMov.slice(0, 5).join(', ')}${detallesMov.length > 5 ? '...' : ''}.`
    });
  }

  saveSolicitud(sol);
  return { solicitud: sol, movidos };
}

function generarCodigoSolicitud() {
  const list = readJSON(SOLICITUDES_FILE, []);
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of list) {
    const m = String(s.codigo || '').match(/SOL-\d{4}-(\d+)/i);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  const nextNum = (Math.max(maxNum, list.length) + 1).toString().padStart(3, '0');
  return `SOL-${year}-${nextNum}`;
}

// ====================================================================
// 4B. GESTIÓN DE BASE DE STOCK DEPÓSITO (INVENTARIO Y MOVIMIENTOS)
// ====================================================================
function getStockRaw() {
  let list = readJSON(STOCK_FILE, null);
  if (!list || !Array.isArray(list)) {
    list = [...STOCK_INICIAL];
    writeJSON(STOCK_FILE, list);
  }
  return list;
}

function saveStockRaw(list) {
  writeJSON(STOCK_FILE, list);
}

function registrarMovimientoStock({ stock_id, codigo, descripcion, unidad, tipo, delta, stock_anterior, stock_nuevo, motivo, referencia, user }) {
  const movs = readJSON(STOCK_MOVS_FILE, []);
  const entry = {
    id: 'mov_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
    fecha: new Date().toISOString(),
    stock_id,
    codigo: codigo || '',
    descripcion,
    unidad: unidad || 'u',
    tipo, // INGRESO_MANUAL | AJUSTE_MANUAL | INGRESO_COMPRA | EGRESO_SOLICITUD | IMPORTACION_EXCEL
    delta: Number(delta) || 0,
    stock_anterior: Number(stock_anterior) || 0,
    stock_nuevo: Number(stock_nuevo) || 0,
    motivo: motivo || '',
    referencia: referencia || '',
    usuario_nombre: user?.name || 'Encargado de Depósito',
    usuario_rol: user?.role || 'deposito'
  };
  movs.unshift(entry);
  if (movs.length > 500) movs.length = 500;
  writeJSON(STOCK_MOVS_FILE, movs);
  return entry;
}

function getStockMovimientos(limit = 100) {
  const movs = readJSON(STOCK_MOVS_FILE, []);
  return movs.slice(0, limit);
}

function generarCodigoStock(list) {
  let maxNum = list.length;
  for (const item of list) {
    const m = String(item.codigo || '').match(/STK-(\d+)/i);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  return `STK-${String(maxNum + 1).padStart(3, '0')}`;
}

function getStock(filtros = {}) {
  let list = getStockRaw();
  if (filtros.rubro) {
    list = list.filter(s => (s.rubro || '').toLowerCase() === filtros.rubro.toLowerCase());
  }
  if (filtros.bajo_stock === 'true' || filtros.bajo_stock === true) {
    list = list.filter(s => (Number(s.cantidad) || 0) <= (Number(s.stock_minimo) || 0));
  }
  if (filtros.search) {
    const term = normalizarTexto(filtros.search);
    list = list.filter(s =>
      normalizarTexto(s.descripcion).includes(term) ||
      normalizarTexto(s.codigo || '').includes(term) ||
      normalizarTexto(s.ubicacion || '').includes(term) ||
      normalizarTexto(s.rubro || '').includes(term)
    );
  }
  return list.sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || ''));
}

function buscarMatchStock(descripcion, stockList = null) {
  const list = stockList || getStockRaw();
  const descNorm = normalizarTexto(descripcion);
  if (!descNorm) return null;

  // Coincidencia exacta normalizada primero
  const exact = list.find(s => normalizarTexto(s.descripcion) === descNorm);
  if (exact) return { item: exact, score: 1 };

  const palabras = descNorm.split(' ').filter(w => w.length > 2);
  if (palabras.length === 0) return null;

  let best = null;
  let bestScore = 0;
  for (const s of list) {
    const sNorm = normalizarTexto(s.descripcion);
    const sPalabras = sNorm.split(' ').filter(w => w.length > 2);
    let hits = 0;
    for (const p of palabras) {
      if (sNorm.includes(p)) hits++;
    }
    let revHits = 0;
    for (const sp of sPalabras) {
      if (descNorm.includes(sp)) revHits++;
    }
    const scoreA = hits / palabras.length;
    const scoreB = sPalabras.length > 0 ? revHits / sPalabras.length : 0;
    const score = (scoreA * 0.65) + (scoreB * 0.35);

    if (score > bestScore && score >= 0.45) {
      bestScore = score;
      best = s;
    }
  }
  return best ? { item: best, score: Math.round(bestScore * 100) / 100 } : null;
}

function addStockItem({ descripcion, rubro, unidad = 'u', cantidad = 0, stock_minimo = 0, ubicacion = '', user }) {
  const cleanDesc = (descripcion || '').trim();
  if (!cleanDesc) throw new Error('La descripción del material es obligatoria');

  const list = getStockRaw();
  const qty = Math.max(0, parseFloat(cantidad) || 0);
  const minQty = Math.max(0, parseFloat(stock_minimo) || 0);
  const rubroFinal = (rubro || '').trim() || clasificarItemIA(cleanDesc).rubro;

  // Si ya existe exactamente el mismo material (normalizado), sumamos al stock
  const existing = list.find(s => normalizarTexto(s.descripcion) === normalizarTexto(cleanDesc));
  if (existing) {
    const prev = Number(existing.cantidad) || 0;
    existing.cantidad = +(prev + qty).toFixed(3);
    if (ubicacion) existing.ubicacion = ubicacion.trim();
    if (minQty > 0) existing.stock_minimo = minQty;
    existing.updated_at = new Date().toISOString();
    existing.updated_by = user?.name || 'Encargado de Depósito';
    saveStockRaw(list);

    registrarMovimientoStock({
      stock_id: existing.id,
      codigo: existing.codigo,
      descripcion: existing.descripcion,
      unidad: existing.unidad,
      tipo: 'INGRESO_MANUAL',
      delta: qty,
      stock_anterior: prev,
      stock_nuevo: existing.cantidad,
      motivo: 'Suma de stock manual (material ya existente)',
      user
    });
    return existing;
  }

  const newItem = {
    id: 'stk_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
    codigo: generarCodigoStock(list),
    descripcion: cleanDesc,
    rubro: rubroFinal,
    unidad: (unidad || 'u').trim(),
    cantidad: +qty.toFixed(3),
    stock_minimo: +minQty.toFixed(3),
    ubicacion: (ubicacion || '').trim() || 'Depósito Central',
    updated_at: new Date().toISOString(),
    updated_by: user?.name || 'Encargado de Depósito'
  };

  list.push(newItem);
  saveStockRaw(list);

  registrarMovimientoStock({
    stock_id: newItem.id,
    codigo: newItem.codigo,
    descripcion: newItem.descripcion,
    unidad: newItem.unidad,
    tipo: 'INGRESO_MANUAL',
    delta: qty,
    stock_anterior: 0,
    stock_nuevo: newItem.cantidad,
    motivo: 'Alta manual de material en Stock Depósito',
    user
  });

  return newItem;
}

function updateStockItem(id, updates = {}, user) {
  const list = getStockRaw();
  const idx = list.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Material de stock no encontrado');

  const item = list[idx];
  const prevQty = Number(item.cantidad) || 0;

  if (updates.descripcion !== undefined && String(updates.descripcion).trim()) {
    item.descripcion = String(updates.descripcion).trim();
  }
  if (updates.rubro !== undefined && String(updates.rubro).trim()) {
    item.rubro = String(updates.rubro).trim();
  }
  if (updates.unidad !== undefined && String(updates.unidad).trim()) {
    item.unidad = String(updates.unidad).trim();
  }
  if (updates.ubicacion !== undefined) {
    item.ubicacion = String(updates.ubicacion).trim();
  }
  if (updates.stock_minimo !== undefined) {
    item.stock_minimo = Math.max(0, parseFloat(updates.stock_minimo) || 0);
  }
  if (updates.cantidad !== undefined) {
    item.cantidad = Math.max(0, +(parseFloat(updates.cantidad) || 0).toFixed(3));
  }
  item.updated_at = new Date().toISOString();
  item.updated_by = user?.name || 'Encargado de Depósito';

  saveStockRaw(list);

  const delta = +(item.cantidad - prevQty).toFixed(3);
  if (Math.abs(delta) > 0.0001) {
    registrarMovimientoStock({
      stock_id: item.id,
      codigo: item.codigo,
      descripcion: item.descripcion,
      unidad: item.unidad,
      tipo: 'AJUSTE_MANUAL',
      delta,
      stock_anterior: prevQty,
      stock_nuevo: item.cantidad,
      motivo: updates.motivo || 'Edición manual de stock',
      user
    });
  }

  return item;
}

function adjustStockQuantity(id, delta, motivo = '', referencia = '', tipo = 'AJUSTE_MANUAL', user = null) {
  const list = getStockRaw();
  const item = list.find(s => s.id === id);
  if (!item) throw new Error('Material de stock no encontrado');

  const prev = Number(item.cantidad) || 0;
  const d = parseFloat(delta) || 0;
  const next = Math.max(0, +(prev + d).toFixed(3));
  const actualDelta = +(next - prev).toFixed(3);

  item.cantidad = next;
  item.updated_at = new Date().toISOString();
  item.updated_by = user?.name || 'Encargado de Depósito';
  saveStockRaw(list);

  registrarMovimientoStock({
    stock_id: item.id,
    codigo: item.codigo,
    descripcion: item.descripcion,
    unidad: item.unidad,
    tipo,
    delta: actualDelta,
    stock_anterior: prev,
    stock_nuevo: next,
    motivo: motivo || (d >= 0 ? 'Ingreso de stock' : 'Descuento de stock'),
    referencia,
    user
  });

  return { item, stock_anterior: prev, stock_nuevo: next, delta: actualDelta };
}

function deleteStockItem(id) {
  let list = getStockRaw();
  const exists = list.some(s => s.id === id);
  if (!exists) throw new Error('Material de stock no encontrado');
  list = list.filter(s => s.id !== id);
  saveStockRaw(list);
  return true;
}

function importStockBulk(items = [], user = null) {
  const results = { creados: 0, actualizados: 0, items: [] };
  for (const it of items) {
    if (!it.descripcion || !String(it.descripcion).trim()) continue;
    const listBefore = getStockRaw();
    const match = listBefore.find(s => normalizarTexto(s.descripcion) === normalizarTexto(it.descripcion));
    const saved = addStockItem({
      descripcion: it.descripcion,
      rubro: it.rubro,
      unidad: it.unidad || 'u',
      cantidad: parseFloat(it.cantidad) || 0,
      stock_minimo: parseFloat(it.stock_minimo) || 0,
      ubicacion: it.ubicacion || 'Depósito Central',
      user
    });
    if (match) results.actualizados++;
    else results.creados++;
    results.items.push(saved);
  }
  return results;
}

// Cruce automático de datos: Ingresar materiales de una compra del sitio "Stock Depósito" al inventario
function ingresarSolicitudAStock(solicitudId, user = null) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');
  if (!esSitioStockDeposito(sol.sitio_id, sol.sitio_name)) {
    throw new Error('Solo las solicitudes del sitio "Stock Depósito" se ingresan automáticamente al inventario.');
  }
  if (sol.ingresado_a_stock) {
    return { ya_ingresado: true, solicitud: sol, resumen: sol.ingreso_stock_resumen || null };
  }

  const itemsAIngresar = sol.items || [];
  const detalleIngreso = [];
  let sumados = 0;
  let creados = 0;

  for (const it of itemsAIngresar) {
    const qty = parseFloat(it.cantidad) || 0;
    if (qty <= 0) continue;

    const currentStock = getStockRaw();
    const matchObj = buscarMatchStock(it.descripcion, currentStock);

    if (matchObj && matchObj.item) {
      const adj = adjustStockQuantity(
        matchObj.item.id,
        qty,
        `Ingreso por compra ${sol.codigo} (Sitio: Stock Depósito)`,
        sol.codigo,
        'INGRESO_COMPRA',
        user
      );
      sumados++;
      detalleIngreso.push({
        accion: 'SUMADO',
        stock_id: adj.item.id,
        codigo: adj.item.codigo,
        descripcion: adj.item.descripcion,
        cantidad_ingresada: qty,
        unidad: adj.item.unidad,
        stock_nuevo: adj.stock_nuevo
      });
    } else {
      const list = getStockRaw();
      const newItem = {
        id: 'stk_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
        codigo: generarCodigoStock(list),
        descripcion: (it.descripcion || '').trim(),
        rubro: it.rubro_confirmado || it.rubro_sugerido || clasificarItemIA(it.descripcion).rubro,
        unidad: (it.unidad || 'u').trim(),
        cantidad: +qty.toFixed(3),
        stock_minimo: 0,
        ubicacion: 'Depósito Central',
        updated_at: new Date().toISOString(),
        updated_by: user?.name || 'Encargado de Depósito'
      };
      list.push(newItem);
      saveStockRaw(list);
      registrarMovimientoStock({
        stock_id: newItem.id,
        codigo: newItem.codigo,
        descripcion: newItem.descripcion,
        unidad: newItem.unidad,
        tipo: 'INGRESO_COMPRA',
        delta: qty,
        stock_anterior: 0,
        stock_nuevo: newItem.cantidad,
        motivo: `Alta e ingreso por compra ${sol.codigo} (Sitio: Stock Depósito)`,
        referencia: sol.codigo,
        user
      });
      creados++;
      detalleIngreso.push({
        accion: 'CREADO',
        stock_id: newItem.id,
        codigo: newItem.codigo,
        descripcion: newItem.descripcion,
        cantidad_ingresada: qty,
        unidad: newItem.unidad,
        stock_nuevo: newItem.cantidad
      });
    }
  }

  sol.ingresado_a_stock = true;
  sol.ingreso_stock_fecha = new Date().toISOString();
  sol.ingreso_stock_resumen = {
    sumados,
    creados,
    total_items: detalleIngreso.length,
    usuario: user?.name || 'Encargado de Depósito',
    detalle: detalleIngreso
  };
  sol.updated_at = new Date().toISOString();

  sol.historial_cambios.unshift({
    id: 'hist_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Encargado de Depósito',
    usuario_rol: user?.role || 'deposito',
    accion: 'Cruce e Ingreso a Stock Depósito',
    detalle: `Se cruzaron e ingresaron ${detalleIngreso.length} materiales al Stock Depósito (${sumados} actualizados, ${creados} nuevos ítems creados).`
  });

  saveSolicitud(sol);

  createNotificacion({
    titulo: `Stock Depósito Actualizado (${sol.codigo})`,
    mensaje: `Se ingresaron ${detalleIngreso.length} materiales comprados para Stock Depósito (${sumados} sumados al stock existente, ${creados} nuevos).`,
    solicitud_id: sol.id,
    target_role: 'deposito',
    icon: '📦',
    created_by: user?.name || 'Sistema'
  });

  return { ya_ingresado: false, solicitud: sol, resumen: sol.ingreso_stock_resumen };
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
  const esRepoStock = esSitioStockDeposito(sitio_id, sitio_name);

  // Procesar ítems con clasificación inicial por IA
  const itemsProcesados = items.map((it, idx) => {
    const clasificacion = clasificarItemIA(it.descripcion);
    const cant = parseFloat(it.cantidad) || 1;
    return {
      id: it.id || `item_${idx + 1}`,
      posicion: idx + 1,
      descripcion: (it.descripcion || '').trim(),
      cantidad: cant,
      cantidad_original: cant,
      cantidad_deposito: 0,
      cantidad_a_comprar: cant,
      en_deposito: false,
      unidad: (it.unidad || 'u').trim(),
      rubro_sugerido: clasificacion.rubro,
      rubro_confirmado: clasificacion.rubro,
      confianza_ia: clasificacion.confianza,
      observaciones: it.observaciones || ''
    };
  });

  // Si la compra es para reposición del sitio "Stock Depósito", va directo a Compras ('solicitado').
  // Para el resto de sitios, pasa PRIMERO por el Encargado de Depósito ('revision_deposito').
  const estadoInicial = esRepoStock ? 'solicitado' : 'revision_deposito';
  const labelInicial = esRepoStock ? 'Nueva Solicitud (Reposición Stock)' : 'En Revisión Depósito';

  const nuevaSolicitud = {
    id,
    codigo,
    proceso: procesoFinal,
    sitio_id,
    sitio_name,
    es_stock_deposito: esRepoStock,
    ingresado_a_stock: false,
    deposito_revisado: esRepoStock, // Reposición no requiere depuración previa
    revision_deposito: null,
    rubros: Array.isArray(rubros) ? rubros : [rubros].filter(Boolean),
    observaciones_solicitante,
    archivo_original,
    items_originales: itemsProcesados.map(x => ({ ...x })),
    items: itemsProcesados,
    estado: estadoInicial,
    estado_label: labelInicial,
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
        detalle: esRepoStock
          ? `Solicitud de reposición de Stock Depósito creada con ${itemsProcesados.length} materiales. Derivada directamente a Compras.`
          : `Solicitud creada con ${itemsProcesados.length} materiales para el sitio "${sitio_name}". Derivada a Revisión de Depósito para control de stock.`
      }
    ],
    comentarios: []
  };

  saveSolicitud(nuevaSolicitud);

  if (esRepoStock) {
    createNotificacion({
      titulo: `Reposición Stock Depósito: ${codigo}`,
      mensaje: `${user?.name || 'Depósito'} solicitó compra de ${itemsProcesados.length} materiales para "Stock Depósito".`,
      solicitud_id: id,
      target_role: 'compras',
      icon: '🛒',
      created_by: user?.name || 'Depósito'
    });
  } else {
    // Notificar primero al Encargado de Depósito
    createNotificacion({
      titulo: `Control de Stock Requerido: ${codigo}`,
      mensaje: `${user?.name || 'Un solicitante'} cargó ${itemsProcesados.length} materiales para "${sitio_name}". Verifica existencias en depósito antes de derivar a Compras.`,
      solicitud_id: id,
      target_role: 'deposito',
      icon: '🏭',
      created_by: user?.name || 'Solicitante'
    });
  }

  return nuevaSolicitud;
}

// Procesar Revisión y Depuración del Encargado de Depósito
function procesarRevisionDeposito(solicitudId, { items_revision = [], observaciones_deposito = '', user }) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  const originales = (sol.items_originales && sol.items_originales.length > 0)
    ? sol.items_originales
    : (sol.items || []);

  const revMap = new Map();
  for (const r of items_revision) {
    revMap.set(String(r.item_id), r);
  }

  const stockList = getStockRaw();
  const nuevosOriginales = [];
  const itemsDepurados = [];
  const descuentosStock = [];

  let cubiertosTotal = 0;
  let cubiertosParcial = 0;

  for (const orig of originales) {
    const cantOrig = parseFloat(orig.cantidad_original ?? orig.cantidad) || 1;
    const rev = revMap.get(String(orig.id)) || {};
    const enDeposito = Boolean(rev.en_deposito);
    let cantDep = enDeposito ? (parseFloat(rev.cantidad_deposito) || 0) : 0;
    cantDep = Math.max(0, Math.min(cantOrig, +cantDep.toFixed(3)));
    const cantComprar = Math.max(0, +(cantOrig - cantDep).toFixed(3));

    const stockItemId = rev.stock_item_id || '';
    let stockItemDesc = '';
    let stockDescontado = false;

    // Descontar automáticamente de la base de Stock Depósito si está vinculado y cantDep > 0
    if (cantDep > 0 && stockItemId) {
      const stk = stockList.find(s => s.id === stockItemId);
      if (stk) {
        const adj = adjustStockQuantity(
          stk.id,
          -cantDep,
          `Entrega desde depósito para ${sol.codigo} (Sitio: ${sol.sitio_name})`,
          sol.codigo,
          'EGRESO_SOLICITUD',
          user
        );
        stockItemDesc = stk.descripcion;
        stockDescontado = true;
        descuentosStock.push({
          stock_id: stk.id,
          codigo: stk.codigo,
          descripcion: stk.descripcion,
          unidad: stk.unidad,
          cantidad_descontada: Math.abs(adj.delta),
          stock_anterior: adj.stock_anterior,
          stock_restante: adj.stock_nuevo
        });
      }
    }

    if (cantDep >= cantOrig && cantOrig > 0) {
      cubiertosTotal++;
    } else if (cantDep > 0 && cantComprar > 0) {
      cubiertosParcial++;
    }

    const itemActualizado = {
      ...orig,
      cantidad_original: cantOrig,
      en_deposito: cantDep > 0,
      cantidad_deposito: cantDep,
      cantidad_a_comprar: cantComprar,
      stock_item_id: stockItemId || null,
      stock_item_desc: stockItemDesc || null,
      stock_descontado: stockDescontado
    };
    nuevosOriginales.push(itemActualizado);

    if (cantComprar > 0) {
      itemsDepurados.push({
        ...itemActualizado,
        posicion: itemsDepurados.length + 1,
        cantidad: cantComprar
      });
    }
  }

  sol.items_originales = nuevosOriginales;
  sol.items = itemsDepurados;
  sol.deposito_revisado = true;
  sol.revision_deposito = {
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Encargado de Depósito',
    usuario_email: user?.email || 'deposito@celltrex.com',
    observaciones: (observaciones_deposito || '').trim(),
    total_items_originales: nuevosOriginales.length,
    items_cubiertos_total: cubiertosTotal,
    items_cubiertos_parcial: cubiertosParcial,
    items_a_comprar: itemsDepurados.length,
    descuentos_stock: descuentosStock
  };

  if (itemsDepurados.length > 0) {
    sol.estado = 'solicitado';
    sol.estado_label = 'Nueva Solicitud (Depurada)';
  } else {
    sol.estado = 'cubierto_deposito';
    sol.estado_label = 'Cubierto por Depósito';
  }
  sol.updated_at = new Date().toISOString();

  const detalleObs = observaciones_deposito && observaciones_deposito.trim()
    ? ` Observaciones Depósito: "${observaciones_deposito.trim()}"`
    : '';
  const detalleStock = descuentosStock.length > 0
    ? ` Se descontaron ${descuentosStock.length} materiales de la base Stock Depósito.`
    : '';

  sol.historial_cambios.unshift({
    id: 'hist_' + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario_nombre: user?.name || 'Encargado de Depósito',
    usuario_rol: user?.role || 'deposito',
    accion: itemsDepurados.length > 0
      ? 'Depuración de Depósito → Enviado a Compras'
      : 'Cubierto 100% por Stock Depósito',
    detalle: `Revisión completada sobre ${nuevosOriginales.length} materiales: ${cubiertosTotal} cubiertos totalmente, ${cubiertosParcial} cubiertos parcialmente, ${itemsDepurados.length} ítems depurados enviados a Compras.${detalleStock}${detalleObs}`
  });

  if (observaciones_deposito && observaciones_deposito.trim()) {
    sol.comentarios.push({
      id: 'com_' + Date.now().toString(36),
      fecha: new Date().toISOString(),
      usuario_nombre: user?.name || 'Encargado de Depósito',
      usuario_rol: user?.role || 'deposito',
      mensaje: `[Depósito] ${observaciones_deposito.trim()}`,
      tipo: 'deposito'
    });
  }

  saveSolicitud(sol);

  if (itemsDepurados.length > 0) {
    // Notificar al Encargado de Compras que ya llegó la solicitud depurada
    createNotificacion({
      titulo: `Solicitud Depurada lista para Compras: ${sol.codigo}`,
      mensaje: `${user?.name || 'Depósito'} verificó el stock para "${sol.sitio_name}". Quedan ${itemsDepurados.length} ítems a comprar (${cubiertosTotal} cubiertos total, ${cubiertosParcial} parcial desde depósito).`,
      solicitud_id: sol.id,
      target_role: 'compras',
      icon: '🛒',
      created_by: user?.name || 'Encargado de Depósito'
    });
    // Avisar al solicitante del avance
    createNotificacion({
      titulo: `Control de Depósito completado: ${sol.codigo}`,
      mensaje: `Depósito revisó tu pedido para "${sol.sitio_name}". Se enviaron ${itemsDepurados.length} ítems faltantes a Compras.`,
      solicitud_id: sol.id,
      target_email: sol.created_by?.email,
      icon: '🏭',
      created_by: user?.name || 'Encargado de Depósito'
    });
  } else {
    // 100% cubierto por depósito
    createNotificacion({
      titulo: `¡Pedido Cubierto 100% por Depósito! ${sol.codigo}`,
      mensaje: `Todos los materiales de "${sol.sitio_name}" existen en Stock Depósito y ya fueron reservados/descontados. No requiere compra externa.`,
      solicitud_id: sol.id,
      target_email: sol.created_by?.email,
      icon: '✅',
      created_by: user?.name || 'Encargado de Depósito'
    });
  }

  return sol;
}

// Cambiar estado con auditoría y notificaciones automáticas
const MAPA_ESTADOS = {
  'revision_deposito': { label: 'En Revisión Depósito', badge: 'badge-deposito' },
  'cubierto_deposito': { label: 'Cubierto por Depósito', badge: 'badge-cubierto-dep' },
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

  // Cruce automático de datos: Si la compra era para el sitio "Stock Depósito" y pasó a "Retirado",
  // ingresar automáticamente los materiales al Stock Depósito
  if (nuevoEstado === 'retirado' && esSitioStockDeposito(sol.sitio_id, sol.sitio_name) && !sol.ingresado_a_stock) {
    try {
      const resIngreso = ingresarSolicitudAStock(sol.id, user);
      return resIngreso.solicitud;
    } catch (err) {
      console.error('Error en cruce automático a Stock Depósito:', err.message);
    }
  }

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

  // Notificar a la contraparte por sistema + WhatsApp
  const authorRole = (user?.role || '').toLowerCase();
  createNotificacion({
    titulo: `Nuevo Comentario en ${sol.codigo}`,
    mensaje: `${user?.name || 'Un usuario'} escribió: "${mensaje.trim().substring(0, 140)}"`,
    solicitud_id: sol.id,
    target_role: authorRole === 'solicitante' ? 'compras' : '',
    target_email: authorRole !== 'solicitante' ? sol.created_by?.email : '',
    icon: '💬',
    created_by: user?.name || 'Usuario'
  });

  return nuevoComentario;
}

// Subir presupuesto de proveedor y ejecutar cotejo IA
function addPresupuestoProveedor(solicitudId, { proveedor, rubro, monto_total, moneda = 'ARS', archivo, items_cotizados = [], user }) {
  const sol = getSolicitudById(solicitudId);
  if (!sol) throw new Error('Solicitud no encontrada');

  // Ejecutar comparador inteligente de IA (sobre los ítems depurados a comprar)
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

  // Notificar al solicitante por sistema + WhatsApp que se cargó un nuevo presupuesto
  createNotificacion({
    titulo: `Nuevo Presupuesto Cargado: ${sol.codigo}`,
    mensaje: `${user?.name || 'Compras'} cargó presupuesto de "${proveedor}" (${moneda} ${Number(monto_total || 0).toLocaleString('es-AR')}) para "${sol.sitio_name}". Cobertura IA: ${comparacion.porcentaje_cotizado}%.`,
    solicitud_id: sol.id,
    target_email: sol.created_by?.email,
    icon: '⚖️',
    created_by: user?.name || 'Compras'
  });

  return nuevoPresupuesto;
}

module.exports = {
  getSitios,
  addSitio,
  esSitioStockDeposito,
  getStock,
  addStockItem,
  updateStockItem,
  adjustStockQuantity,
  deleteStockItem,
  importStockBulk,
  getStockMovimientos,
  buscarMatchStock,
  ingresarSolicitudAStock,
  procesarRevisionDeposito,
  getNotificaciones,
  createNotificacion,
  marcarNotificacionesLeidas,
  clasificarItemIA,
  compararPresupuestoIA,
  getSolicitudes,
  getSolicitudById,
  createSolicitud,
  deleteSolicitud,
  reordenarSolicitudes,
  actualizarRubrosItems,
  cambiarEstadoSolicitud,
  addComentario,
  addPresupuestoProveedor,
  MAPA_ESTADOS,
  DICCIONARIO_RUBROS
};
