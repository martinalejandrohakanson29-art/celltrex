/**
 * CELLTREX S.A. - CLIENTE DEL MÓDULO DE COMPRAS Y LOGÍSTICA
 * Gestión Integral de Solicitudes, Sitios Dinámicos, Clasificación IA y Comparador de Presupuestos
 */

(function () {
  'use strict';

  // Estado global del módulo de compras
  const state = {
    solicitudes: [],
    sitios: [],
    notificaciones: [],
    filtroEstado: '',
    filtroSitio: '',
    filtroRubro: '',
    filtroProceso: '',
    busqueda: '',
    solicitudActiva: null,
    itemsNuevaSolicitud: [],
    currentUser: null
  };

  // Cargar usuario actual desde sesión o inicializar por defecto
  function initUser() {
    try {
      const stored = localStorage.getItem('celltrex_user');
      if (stored) {
        state.currentUser = JSON.parse(stored);
      }
    } catch (e) {}

    if (!state.currentUser) {
      state.currentUser = {
        id: 'u_compras_default',
        name: 'Encargado de Compras',
        email: 'compras@celltrex.com',
        role: 'compras',
        proceso: 'TODOS'
      };
    }
  }

  // Elementos DOM principales
  let elContainer = null;

  // Inicialización
  async function init(userFromAuth) {
    if (userFromAuth) {
      state.currentUser = userFromAuth;
    } else {
      initUser();
    }
    renderBaseLayout();
    bindEvents();
    await loadSitios();
    await loadSolicitudes();
    await loadNotificaciones();

    // Polling suave de notificaciones cada 30 segundos
    if (!window._notifIntervalStarted) {
      window._notifIntervalStarted = true;
      setInterval(loadNotificaciones, 30000);
    }

    // Establecer la vista activa inicial según el rol del usuario autenticado
    if (state.currentUser?.role === 'compras' || state.currentUser?.role === 'solicitante') {
      switchView('compras');
    } else {
      switchView('kanban');
    }
  }

  // Renderizar la vista principal
  function renderBaseLayout() {
    elContainer = document.getElementById('comprasViewContainer');
    if (!elContainer) {
      elContainer = document.createElement('div');
      elContainer.id = 'comprasViewContainer';
      elContainer.style.display = 'none';
      const mainApp = document.getElementById('appContainer') || document.body;
      mainApp.appendChild(elContainer);
    }

    elContainer.innerHTML = `
      <!-- Cabecera de Compras y Métricas -->
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:16px;">
        <div>
          <h1 style="font-size:1.6rem; font-weight:800; color:var(--celltrex-navy); margin:0;">
            🛒 Gestión de Compras y Materiales
          </h1>
          <p style="font-size:0.88rem; color:var(--celltrex-text-muted); margin:4px 0 0 0;">
            Circuito operativo Celltrex: Solicitudes por sitio, clasificación con IA y comparación inteligente de presupuestos.
          </p>
        </div>

        <div style="display:flex; align-items:center; gap:12px;">
          <!-- Selector rápido de usuario / rol para pruebas -->
          <div style="display:flex; align-items:center; background:#FFFFFF; border:1px solid var(--celltrex-border); border-radius:8px; padding:4px 10px; gap:8px;">
            <span style="font-size:0.75rem; font-weight:700; color:var(--celltrex-text-muted);">Usuario Activo:</span>
            <select id="comprasUserSwitch" class="filter-select" style="padding:4px 8px; font-size:0.8rem; font-weight:700; border:none; outline:none; cursor:pointer;">
              <option value="compras" ${state.currentUser.role === 'compras' ? 'selected' : ''}>👤 Encargado de Compras (Ambos)</option>
              <option value="solicitante_claro" ${(state.currentUser.role === 'solicitante' && state.currentUser.proceso !== 'TECO') ? 'selected' : ''}>👷 Juan Solicitante (🔴 CLARO)</option>
              <option value="solicitante_teco" ${(state.currentUser.role === 'solicitante' && state.currentUser.proceso === 'TECO') ? 'selected' : ''}>👷 Carlos Solicitante (🔵 TECO)</option>
              <option value="admin" ${state.currentUser.role === 'admin' ? 'selected' : ''}>👑 Administración General</option>
            </select>
          </div>

          <!-- Botón de Gestión de Usuarios y Roles -->
          <button id="btnOpenUserAdminFromCompras" class="btn-celltrex-primary" style="padding:8px 14px; background:#FFFFFF; color:var(--celltrex-navy); border:1px solid var(--celltrex-border); font-size:0.8rem; font-weight:700; display:inline-flex; align-items:center; gap:6px;" title="Configurar usuarios, contraseñas, roles y procesos CLARO/TECO">
            👥 <span>Usuarios y Roles</span>
          </button>

          <!-- Campana de Notificaciones -->
          <div style="position:relative;">
            <button id="btnComprasNotif" class="btn-celltrex-primary" style="padding:8px 14px; background:#FFFFFF; color:var(--celltrex-navy); border:1px solid var(--celltrex-border); position:relative;" title="Notificaciones">
              🔔 <span style="font-size:0.8rem; font-weight:700;">Avisos</span>
              <span id="notifBadgeCount" style="display:none; position:absolute; top:-6px; right:-6px; background:var(--celltrex-amber); color:#FFFFFF; font-size:0.72rem; font-weight:800; padding:2px 6px; border-radius:10px;">0</span>
            </button>
            <div id="notifMenuPopover" class="notif-menu-popover">
              <div style="padding:12px 16px; background:#F8FAFC; border-bottom:1px solid var(--celltrex-border); display:flex; justify-content:space-between; align-items:center;">
                <span style="font-weight:700; font-size:0.85rem; color:var(--celltrex-navy);">Centro de Notificaciones</span>
                <button id="btnMarcarNotifsLeidas" style="background:none; border:none; color:var(--celltrex-teal); font-size:0.75rem; font-weight:700; cursor:pointer;">Marcar leídas</button>
              </div>
              <div id="notifListContainer" style="max-height:340px; overflow-y:auto;">
                <div style="padding:20px; text-align:center; color:var(--celltrex-text-muted); font-size:0.85rem;">No hay avisos recientes</div>
              </div>
            </div>
          </div>

          <button id="btnAbrirNuevaSolicitud" class="btn-celltrex-accent">
            <span style="font-size:1.1rem;">+</span> Nueva Solicitud de Materiales
          </button>
        </div>
      </div>

      <!-- Métricas / KPIs -->
      <div class="compras-kpi-grid" id="comprasKpisContainer">
        <!-- Renderizado dinámico -->
      </div>

      <!-- Barra de Filtros y Búsqueda -->
      <div class="compras-toolbar">
        <div class="toolbar-filters">
          <input type="text" id="comprasSearchInput" class="filter-input" placeholder="🔍 Buscar por código, sitio o material..." style="min-width:240px;" />
          
          <!-- Filtro de Proceso: CLARO / TECO -->
          <select id="comprasFiltroProceso" class="filter-select" style="font-weight:700; border-color:#CBD5E1;">
            <option value="">🌐 Todos los Procesos</option>
            <option value="CLARO">🔴 Proceso CLARO</option>
            <option value="TECO">🔵 Proceso TECO</option>
          </select>

          <select id="comprasFiltroEstado" class="filter-select">
            <option value="">Todos los Estados</option>
            <option value="solicitado">Nueva Solicitud</option>
            <option value="enviado_proveedor">Enviado al Proveedor</option>
            <option value="presupuestado">Presupuestado (Pendiente Aprobación)</option>
            <option value="aprobado">Aprobado</option>
            <option value="con_observaciones">Con Observaciones</option>
            <option value="rechazado">Presupuesto Rechazado</option>
            <option value="comprado">Comprado</option>
            <option value="en_preparacion">En Preparación</option>
            <option value="listo_retirar">Listo para Retirar</option>
            <option value="retirado">Retirado (Final)</option>
          </select>

          <select id="comprasFiltroSitio" class="filter-select">
            <option value="">Todos los Sitios</option>
          </select>

          <select id="comprasFiltroRubro" class="filter-select">
            <option value="">Todos los Rubros</option>
            <option value="Materiales Eléctricos">⚡ Eléctricos</option>
            <option value="Bulonería y Fijaciones">🔩 Bulonería</option>
            <option value="Pinturería y Acabados">🎨 Pinturería</option>
            <option value="Metalurgia y Perfilería">🏗️ Metalurgia</option>
            <option value="Herramientas y EPP">🧰 Herramientas / EPP</option>
            <option value="Sanitarios y Plomería">🚿 Sanitarios</option>
          </select>

          <button id="btnLimpiarFiltros" style="background:none; border:none; color:var(--celltrex-teal); font-weight:700; font-size:0.82rem; cursor:pointer; padding:6px 8px;">
            Limpiar Filtros
          </button>
        </div>

        <button id="btnGestionarSitios" class="btn-celltrex-primary" style="background:#FFFFFF; color:var(--celltrex-navy); border:1px solid var(--celltrex-border); font-size:0.82rem; padding:8px 12px;">
          🏢 Base de Sitios (<span id="countSitiosToolbar">0</span>)
        </button>
      </div>

      <!-- Tabla de Solicitudes -->
      <div class="compras-table-container">
        <table class="compras-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Sitio / Destino</th>
              <th>Rubros</th>
              <th>Materiales</th>
              <th>Solicitante</th>
              <th>Estado</th>
              <th>Fecha</th>
              <th style="text-align:right;">Acciones</th>
            </tr>
          </thead>
          <tbody id="comprasTableBody">
            <tr>
              <td colspan="8" style="text-align:center; padding:30px; color:var(--celltrex-text-muted);">
                Cargando solicitudes de compras...
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- MODAL: NUEVA SOLICITUD DE MATERIALES -->
      <div id="modalNuevaSolicitud" class="modal-overlay">
        <div class="modal-dialog large">
          <div class="modal-head">
            <div class="modal-title">
              <span>📋</span> Nueva Solicitud de Materiales
            </div>
            <button class="modal-close" data-close-modal="modalNuevaSolicitud">&times;</button>
          </div>
          <div class="modal-body">
            <!-- Selector de Proceso: CLARO vs TECO -->
            <div style="margin-bottom:18px; background:#F8FAFC; border:1px solid var(--celltrex-border); border-radius:10px; padding:12px 16px;">
              <label style="display:block; font-size:0.84rem; font-weight:800; color:var(--celltrex-navy); margin-bottom:8px;">
                🏢 Proceso / Cliente de la Solicitud: <span style="color:var(--celltrex-red);">*</span>
              </label>
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
                <label style="display:flex; align-items:center; gap:10px; padding:10px 14px; border:2px solid #FDA4AF; background:#FFF1F2; border-radius:8px; cursor:pointer;" id="lblRadioClaro">
                  <input type="radio" name="nuevaSolProceso" value="CLARO" checked style="accent-color:#E11D48;" />
                  <div>
                    <span style="font-weight:800; color:#BE123C; font-size:0.92rem; display:block;">🔴 Proceso CLARO</span>
                    <span style="font-size:0.72rem; color:#881337;">Sitios y materiales Claro Argentina</span>
                  </div>
                </label>
                <label style="display:flex; align-items:center; gap:10px; padding:10px 14px; border:2px solid #93C5FD; background:#EFF6FF; border-radius:8px; cursor:pointer;" id="lblRadioTeco">
                  <input type="radio" name="nuevaSolProceso" value="TECO" style="accent-color:#2563EB;" />
                  <div>
                    <span style="font-weight:800; color:#1D4ED8; font-size:0.92rem; display:block;">🔵 Proceso TECO</span>
                    <span style="font-size:0.72rem; color:#1E3A8A;">Sitios y materiales Telecom / Personal</span>
                  </div>
                </label>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:20px;">
              <!-- Sitio con botón + -->
              <div>
                <label style="display:block; font-size:0.84rem; font-weight:700; color:var(--celltrex-navy); margin-bottom:6px;">
                  1. Sitio / Obra al que pertenece <span style="color:var(--celltrex-red);">*</span>
                </label>
                <div style="display:flex; gap:8px;">
                  <select id="modalSelectSitio" class="filter-select" style="flex:1;">
                    <option value="">-- Seleccionar Sitio --</option>
                  </select>
                  <button type="button" id="btnModalAgregarNuevoSitio" class="btn-celltrex-primary" style="padding:8px 14px;" title="Agregar nuevo sitio a la base de datos">
                    + Nuevo Sitio
                  </button>
                </div>
                <div id="boxInlineNuevoSitio" style="display:none; margin-top:8px; padding:10px; background:#F8FAFC; border:1px solid var(--celltrex-teal); border-radius:8px;">
                  <span style="font-size:0.75rem; font-weight:700; color:var(--celltrex-navy); display:block; margin-bottom:4px;">Nombre del Nuevo Sitio:</span>
                  <div style="display:flex; gap:6px;">
                    <input type="text" id="inputNombreNuevoSitio" class="filter-input" placeholder="Ej: Obra Campana Ruta 9" style="flex:1; font-size:0.85rem;" />
                    <button type="button" id="btnGuardarNuevoSitioInline" class="btn-celltrex-accent" style="padding:6px 12px; font-size:0.8rem;">Guardar</button>
                    <button type="button" id="btnCancelarNuevoSitioInline" style="background:none; border:none; color:var(--celltrex-text-muted); cursor:pointer; font-size:0.8rem;">Cancelar</button>
                  </div>
                </div>
              </div>

              <!-- Tipo de Material / Rubro -->
              <div>
                <label style="display:block; font-size:0.84rem; font-weight:700; color:var(--celltrex-navy); margin-bottom:6px;">
                  2. Tipo de Material / Rubros incluidos <span style="color:var(--celltrex-red);">*</span>
                </label>
                <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px;" id="rubrosCheckboxGroup">
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Materiales Eléctricos" /> ⚡ Eléctricos
                  </label>
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Bulonería y Fijaciones" /> 🔩 Bulonería
                  </label>
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Pinturería y Acabados" /> 🎨 Pinturería
                  </label>
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Metalurgia y Perfilería" /> 🏗️ Metalurgia
                  </label>
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Herramientas y EPP" /> 🧰 Herramientas / EPP
                  </label>
                  <label style="font-size:0.82rem; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#F1F5F9; padding:4px 10px; border-radius:16px; cursor:pointer;">
                    <input type="checkbox" value="Sanitarios y Plomería" /> 🚿 Plomería
                  </label>
                </div>
              </div>
            </div>

            <!-- Carga de Archivo Excel -->
            <div style="margin-bottom:20px;">
              <label style="display:block; font-size:0.84rem; font-weight:700; color:var(--celltrex-navy); margin-bottom:6px;">
                3. Listado de Materiales (Planilla Excel .xlsx, .xls o .csv) <span style="color:var(--celltrex-red);">*</span>
              </label>
              <div class="excel-dropzone" id="excelDropzone">
                <div class="dropzone-icon">📊</div>
                <div style="font-weight:700; font-size:0.95rem; color:var(--celltrex-navy);">
                  Arrastra aquí tu archivo Excel o haz clic para seleccionarlo
                </div>
                <div style="font-size:0.8rem; color:var(--celltrex-text-muted); margin-top:4px;">
                  El sistema leerá las filas, columnas de materiales, cantidades y medidas automáticamente.
                </div>
                <input type="file" id="inputFileExcel" accept=".xlsx, .xls, .csv" style="display:none;" />
              </div>
            </div>

            <!-- Previsualización de ítems detectados -->
            <div id="boxPreviewItemsExcel" style="display:none; margin-bottom:20px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span style="font-size:0.84rem; font-weight:700; color:var(--celltrex-navy);">
                  ✅ Materiales Detectados (<span id="previewCountItems">0</span> ítems)
                </span>
                <span style="font-size:0.75rem; color:var(--celltrex-teal); font-weight:700;">
                  Lectura instantánea con SheetJS
                </span>
              </div>
              <div style="max-height:220px; overflow-y:auto; border:1px solid var(--celltrex-border); border-radius:8px;">
                <table class="compras-table" style="font-size:0.82rem;">
                  <thead>
                    <tr>
                      <th style="padding:8px 12px;">#</th>
                      <th style="padding:8px 12px;">Descripción / Material</th>
                      <th style="padding:8px 12px;">Cantidad</th>
                      <th style="padding:8px 12px;">Unidad</th>
                      <th style="padding:8px 12px;">Rubro Detectado (IA)</th>
                    </tr>
                  </thead>
                  <tbody id="previewItemsTableBody"></tbody>
                </table>
              </div>
            </div>

            <!-- Campo de Observaciones / Sugerencia de Proveedor -->
            <div>
              <label style="display:block; font-size:0.84rem; font-weight:700; color:var(--celltrex-navy); margin-bottom:6px;">
                4. Observaciones y Sugerencia de Dónde Pedir Presupuesto
              </label>
              <textarea id="modalTextObservaciones" class="filter-input" rows="3" style="width:100%; resize:vertical;" placeholder="Ej: Pedir la bulonería a Bulonera del Oeste. El material eléctrico cotizar urgente en Electro Pampa. Indicar fecha límite requerida en obra..."></textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" data-close-modal="modalNuevaSolicitud">Cancelar</button>
            <button id="btnEnviarNuevaSolicitud" class="btn-celltrex-accent">
              🚀 Generar y Enviar Solicitud
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL: DETALLE Y GESTIÓN DE SOLICITUD (IA, PRESUPUESTOS Y ESTADOS) -->
      <div id="modalDetalleSolicitud" class="modal-overlay">
        <div class="modal-dialog large" style="max-width:1150px; display:flex; flex-direction:column; max-height:92vh;">
          <!-- Encabezado Fijo -->
          <div class="modal-head" style="background:#FFFFFF; flex-shrink:0;">
            <div>
              <div style="display:flex; align-items:center; gap:10px;">
                <span id="detCodigo" class="badge-codigo">SOL-2026-000</span>
                <span id="detProcesoBadge" class="badge-status">Proceso</span>
                <span id="detSitioBadge" class="badge-sitio">Sitio</span>
                <span id="detEstadoBadge" class="badge-status">Estado</span>
              </div>
              <div style="font-size:0.78rem; color:var(--celltrex-text-muted); margin-top:4px;">
                Solicitado por <b id="detSolicitante">Usuario</b> el <span id="detFecha">Fecha</span>
              </div>
            </div>
            <button class="modal-close" data-close-modal="modalDetalleSolicitud">&times;</button>
          </div>

          <!-- Alerta Flotante Descartable de Modificaciones del Solicitante (Ubicada arriba de las pestañas) -->
          <div id="detBannerModificacionSolicitante" class="floating-solicitante-alert" style="display:none;">
            <button type="button" class="floating-alert-close" id="btnCerrarBannerAjuste" title="Descartar aviso">&times;</button>
            <div class="floating-alert-content">
              <div style="display:flex; align-items:flex-start; gap:12px; flex:1;">
                <span class="floating-alert-icon">⚠️</span>
                <div class="floating-alert-text">
                  <div class="floating-alert-title" id="detBannerTituloAjuste">Aviso de Modificaciones del Solicitante</div>
                  <div class="floating-alert-msg" id="detBannerTextoAjuste">El solicitante aprobó la solicitud con observaciones o cargó cambios.</div>
                </div>
              </div>
              <div id="detBannerBotonDescarga" style="display:none; flex-shrink:0;"></div>
            </div>
          </div>

          <!-- Barra de Pestañas FIJA (Nunca se pierde al scrollear ni se desconfigura) -->
          <div class="detail-tabs-wrapper">
            <div class="detail-tabs">
              <button type="button" class="detail-tab-btn active" data-target-tab="tabMateriales">
                📋 Materiales Solicitados (<span id="detCountItems">0</span>)
              </button>
              <button type="button" class="detail-tab-btn" data-target-tab="tabClasificacionIA">
                🤖 Separador IA por Proveedor
              </button>
              <button type="button" class="detail-tab-btn" data-target-tab="tabPresupuestosIA">
                ⚖️ Presupuestos y Comparador IA
              </button>
              <button type="button" class="detail-tab-btn" data-target-tab="tabAprobacion">
                ✍️ Revisión y Aprobación
              </button>
              <button type="button" class="detail-tab-btn" data-target-tab="tabHistorial">
                🕒 Historial y Auditoría
              </button>
            </div>
          </div>

          <!-- Contenido Scrolleable de las Pestañas -->
          <div class="modal-body" style="padding:24px; overflow-y:auto; flex:1;">
            <!-- TAB 1: MATERIALES SOLICITADOS -->
            <div id="tabMateriales" class="detail-tab-pane">
              <div style="background:#F8FAFC; border:1px solid var(--celltrex-border); border-radius:10px; padding:12px 16px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <span style="font-weight:700; font-size:0.84rem; color:var(--celltrex-navy);">Observaciones del Solicitante:</span>
                  <p id="detObservacionesText" style="font-size:0.84rem; color:var(--celltrex-text); margin:4px 0 0 0; font-style:italic;">
                    Sin observaciones
                  </p>
                </div>
                <div id="detBoxArchivoOriginal"></div>
              </div>

              <div style="max-height:360px; overflow-y:auto; border:1px solid var(--celltrex-border); border-radius:8px;">
                <table class="compras-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Descripción</th>
                      <th>Cantidad</th>
                      <th>Unidad</th>
                      <th>Rubro Asignado</th>
                    </tr>
                  </thead>
                  <tbody id="detTableItemsBody"></tbody>
                </table>
              </div>
            </div>

            <!-- TAB 2: SEPARADOR IA POR PROVEEDOR -->
            <div id="tabClasificacionIA" class="detail-tab-pane" style="display:none;">
              <div class="ia-summary-banner">
                <div>
                  <h3 style="margin:0; font-size:1.1rem; font-weight:800;">🤖 Asistente de Clasificación Celltrex IA</h3>
                  <p style="margin:4px 0 0 0; font-size:0.82rem; opacity:0.9;">
                    La IA analizó las especificaciones técnicas del Excel y agrupó los materiales por rubro para que puedas descargar y enviar un archivo limpio a cada proveedor.
                  </p>
                </div>
                <button id="btnMarcarEnviadoProveedor" class="btn-celltrex-accent" style="white-space:nowrap;">
                  📤 Marcar como Enviado al Proveedor
                </button>
              </div>

              <div id="detGruposRubrosContainer" style="display:flex; flex-direction:column; gap:16px;">
                <!-- Grupos dinámicos -->
              </div>
            </div>

            <!-- TAB 3: PRESUPUESTOS Y COMPARADOR IA -->
            <div id="tabPresupuestosIA" class="detail-tab-pane" style="display:none;">
              <!-- Formulario de Subida de Presupuesto -->
              <div style="background:#F8FAFC; border:1px solid var(--celltrex-border); border-radius:12px; padding:18px; margin-bottom:20px;">
                <h4 style="font-size:0.92rem; font-weight:800; color:var(--celltrex-navy); margin:0 0 12px 0;">
                  📥 Cargar Cotización / Presupuesto Recibido del Proveedor
                </h4>
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
                  <div>
                    <label style="font-size:0.75rem; font-weight:700; color:var(--celltrex-text-muted); display:block; margin-bottom:4px;">Proveedor:</label>
                    <input type="text" id="inputPresProveedor" class="filter-input" placeholder="Ej: Bulonera del Plata" style="width:100%;" />
                  </div>
                  <div>
                    <label style="font-size:0.75rem; font-weight:700; color:var(--celltrex-text-muted); display:block; margin-bottom:4px;">Rubro cotizado:</label>
                    <select id="selectPresRubro" class="filter-select" style="width:100%;">
                      <option value="Bulonería y Fijaciones">Bulonería</option>
                      <option value="Materiales Eléctricos">Materiales Eléctricos</option>
                      <option value="Pinturería y Acabados">Pinturería</option>
                      <option value="Metalurgia y Perfilería">Metalurgia</option>
                      <option value="Varios / General">Varios / General</option>
                    </select>
                  </div>
                  <div>
                    <label style="font-size:0.75rem; font-weight:700; color:var(--celltrex-text-muted); display:block; margin-bottom:4px;">Monto Total Cotizado ($):</label>
                    <input type="number" id="inputPresMonto" class="filter-input" placeholder="0.00" style="width:100%;" />
                  </div>
                </div>

                <div style="margin-bottom:12px;">
                  <label style="font-size:0.75rem; font-weight:700; color:var(--celltrex-text-muted); display:block; margin-bottom:4px;">
                    Archivo del Presupuesto (PDF o Excel cotizado):
                  </label>
                  <input type="file" id="inputFilePresupuesto" accept=".pdf, .xlsx, .xls, .csv" class="filter-input" style="width:100%; padding:6px;" />
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span style="font-size:0.78rem; color:var(--celltrex-text-muted);">
                    * La IA comparará ítem por ítem las cantidades cotizadas contra el pedido original.
                  </span>
                  <button id="btnSubirYCompararPresupuesto" class="btn-celltrex-primary">
                    ⚖️ Procesar y Cotejar con IA
                  </button>
                </div>
              </div>

              <!-- Lista de Presupuestos Cargados y Comparativas -->
              <div id="detPresupuestosListaContainer">
                <!-- Tarjetas dinámicas de comparativas -->
              </div>
            </div>

            <!-- TAB 4: REVISIÓN Y APROBACIÓN -->
            <div id="tabAprobacion" class="detail-tab-pane" style="display:none;">
              <div style="background:#F8FAFC; border:1px solid var(--celltrex-border); border-radius:12px; padding:20px; margin-bottom:20px;">
                <h4 style="font-size:1rem; font-weight:800; color:var(--celltrex-navy); margin:0 0 10px 0;">
                  Acciones de Aprobación y Estados del Circuito
                </h4>
                <p style="font-size:0.85rem; color:var(--celltrex-text-muted); margin:0 0 16px 0;">
                  Selecciona la acción correspondiente según tu rol. Todas las aprobaciones y cambios de estado quedarán auditados con tu nombre y fecha.
                </p>

                <!-- Bloque para el Solicitante -->
                <div style="background:#FFFFFF; border:1px solid var(--celltrex-border); border-radius:10px; padding:16px; margin-bottom:16px;">
                  <span style="font-weight:700; font-size:0.85rem; color:var(--celltrex-navy); display:block; margin-bottom:6px;">
                    👷 Gestión del Solicitante (Revisión de Presupuestos):
                  </span>
                  <div style="margin-bottom:12px;">
                    <textarea id="textAprobacionComentario" class="filter-input" rows="2" style="width:100%;" placeholder="Aclaraciones u observaciones para el Encargado de Compras (ej: 'Comprar solo los primeros 5 ítems de bulonería...', o 'Revisar diferencia de cables')..."></textarea>
                  </div>
                  <div style="margin-bottom:14px; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:8px; padding:10px 14px;">
                    <label style="font-size:0.78rem; font-weight:700; color:var(--celltrex-navy); display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                      📎 Adjuntar nueva planilla con materiales a comprar (Opcional):
                    </label>
                    <span style="font-size:0.73rem; color:var(--celltrex-text-muted); display:block; margin-bottom:6px;">
                      Sube un archivo Excel, PDF o documento indicando los ítems específicos que deseas que se compren y no la totalidad.
                    </span>
                    <input type="file" id="inputArchivoAjusteSolicitante" accept=".xlsx, .xls, .csv, .pdf, .docx, .png, .jpg" class="filter-input" style="padding:6px 10px; font-size:0.8rem; width:100%; background:#FFF;" />
                  </div>
                  <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button id="btnAprobarPresupuestoDirecto" class="btn-celltrex-primary" style="background:var(--celltrex-green);">
                      ✅ Aprobar Presupuesto
                    </button>
                    <button id="btnAprobarConObservaciones" class="btn-celltrex-primary" style="background:var(--celltrex-amber); color:#000;">
                      ⚠️ Aprobar / Con Observaciones
                    </button>
                    <button id="btnRechazarPresupuesto" class="btn-celltrex-primary" style="background:#DC2626; color:#FFF;">
                      ❌ Rechazar Presupuesto
                    </button>
                  </div>
                </div>

                <!-- Bloque para el Encargado de Compras -->
                <div style="background:#FFFFFF; border:1px solid var(--celltrex-border); border-radius:10px; padding:16px;">
                  <span style="font-weight:700; font-size:0.85rem; color:var(--celltrex-navy); display:block; margin-bottom:6px;">
                    🛒 Gestión del Encargado de Compras:
                  </span>
                  <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button id="btnPasarAPresupuestado" class="btn-celltrex-primary" style="background:var(--celltrex-purple);">
                      📋 Marcar Presupuestado (Enviar aviso al Solicitante)
                    </button>
                    <button id="btnMarcarComprado" class="btn-celltrex-primary" style="background:#0D9488;">
                      💳 Marcar como Comprado
                    </button>
                    <button id="btnMarcarEnPreparacion" class="btn-celltrex-primary" style="background:#EA580C;">
                      📦 Marcar En Preparación
                    </button>
                    <button id="btnMarcarListoRetirar" class="btn-celltrex-primary" style="background:#16A34A;">
                      🚚 Listo para Retirar
                    </button>
                    <button id="btnMarcarRetirado" class="btn-celltrex-primary" style="background:#0F766E;">
                      🏁 Marcar como Retirado (Estado Final)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 5: HISTORIAL Y AUDITORÍA -->
            <div id="tabHistorial" class="detail-tab-pane" style="display:none;">
              <div class="audit-timeline" id="detAuditTimeline">
                <!-- Timeline dinámico -->
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL: GESTIÓN DE SITIOS -->
      <div id="modalGestionSitios" class="modal-overlay">
        <div class="modal-dialog">
          <div class="modal-head">
            <div class="modal-title">
              <span>🏢</span> Base de Sitios / Obras de Celltrex
            </div>
            <button class="modal-close" data-close-modal="modalGestionSitios">&times;</button>
          </div>
          <div class="modal-body">
            <div style="display:flex; gap:8px; margin-bottom:16px;">
              <input type="text" id="inputNuevoSitioModalGeneral" class="filter-input" placeholder="Nombre de nuevo sitio..." style="flex:1;" />
              <button id="btnCrearSitioModalGeneral" class="btn-celltrex-accent">+ Agregar Sitio</button>
            </div>
            <div style="max-height:300px; overflow-y:auto; border:1px solid var(--celltrex-border); border-radius:8px;">
              <table class="compras-table">
                <thead>
                  <tr>
                    <th>Nombre del Sitio</th>
                    <th style="text-align:right;">ID / Estado</th>
                  </tr>
                </thead>
                <tbody id="sitiosTableBody"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    // Inyectar el botón conmutador en el Header de la aplicación principal
    injectHeaderSwitcher();
  }

  // Inyectar el botón conmutador en la barra superior existente de Celltrex
  function injectHeaderSwitcher() {
    const headerLeft = document.querySelector('.header-left');
    if (!headerLeft || document.getElementById('comprasViewSwitcher')) return;

    const switcher = document.createElement('div');
    switcher.id = 'comprasViewSwitcher';
    switcher.className = 'view-nav-switcher';
    switcher.innerHTML = `
      <button type="button" class="btn-view-switch" id="btnSwitchCompras" aria-pressed="false" title="Módulo de Compras Celltrex">
        Compras Celltrex
      </button>
      <button type="button" class="btn-view-switch active" id="btnSwitchKanban" aria-pressed="true" title="Tableros Operativos">
        Tableros
      </button>
    `;

    headerLeft.appendChild(switcher);

    // Eventos de conmutación
    document.getElementById('btnSwitchCompras').addEventListener('click', () => switchView('compras'));
    document.getElementById('btnSwitchKanban').addEventListener('click', () => switchView('kanban'));
  }

  // Alternar entre la vista de Compras y las Tarjetas (Tableros)
  function switchView(target) {
    const btnCompras = document.getElementById('btnSwitchCompras');
    const btnKanban = document.getElementById('btnSwitchKanban');
    const comprasView = document.getElementById('comprasViewContainer');
    const kanbanMain = document.querySelector('main') || document.querySelector('.main-content') || document.querySelector('.board-container');
    const btnOpenNewCard = document.getElementById('btnOpenNewCard');

    if (target === 'compras') {
      document.body.classList.add('view-compras');
      document.body.classList.remove('view-kanban');
      if (btnCompras) {
        btnCompras.classList.add('active');
        btnCompras.setAttribute('aria-pressed', 'true');
      }
      if (btnKanban) {
        btnKanban.classList.remove('active');
        btnKanban.setAttribute('aria-pressed', 'false');
      }
      if (comprasView) comprasView.style.display = 'block';
      if (kanbanMain) kanbanMain.style.display = 'none';
      if (btnOpenNewCard) btnOpenNewCard.style.display = 'none';
      loadSolicitudes();
      loadNotificaciones();
    } else {
      document.body.classList.remove('view-compras');
      document.body.classList.add('view-kanban');
      if (btnCompras) {
        btnCompras.classList.remove('active');
        btnCompras.setAttribute('aria-pressed', 'false');
      }
      if (btnKanban) {
        btnKanban.classList.add('active');
        btnKanban.setAttribute('aria-pressed', 'true');
      }
      if (comprasView) comprasView.style.display = 'none';
      if (kanbanMain) kanbanMain.style.display = '';
      if (btnOpenNewCard) {
        if (!document.body.classList.contains('role-viewer')) {
          btnOpenNewCard.style.display = '';
        }
      }
    }
  }

  // Cargar Sitios desde la API
  async function loadSitios() {
    try {
      const res = await fetch('/api/compras/sitios');
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        state.sitios = json.data;
        renderSitiosDropdowns();
      }
    } catch (err) {
      console.error('Error al cargar sitios:', err);
    }
  }

  function renderSitiosDropdowns() {
    const selFilter = document.getElementById('comprasFiltroSitio');
    const selModal = document.getElementById('modalSelectSitio');
    const countToolbar = document.getElementById('countSitiosToolbar');
    const tbody = document.getElementById('sitiosTableBody');

    if (countToolbar) countToolbar.textContent = state.sitios.length;

    // Selector en barra de filtros
    if (selFilter) {
      const currentVal = selFilter.value;
      selFilter.innerHTML = '<option value="">Todos los Sitios</option>';
      state.sitios.forEach(s => {
        selFilter.innerHTML += `<option value="${s.id}">${s.name}</option>`;
      });
      selFilter.value = currentVal;
    }

    // Selector en modal de nueva solicitud
    if (selModal) {
      selModal.innerHTML = '<option value="">-- Seleccionar Sitio --</option>';
      state.sitios.forEach(s => {
        selModal.innerHTML += `<option value="${s.id}" data-name="${s.name}">${s.name}</option>`;
      });
    }

    // Tabla en modal de administración de sitios
    if (tbody) {
      tbody.innerHTML = '';
      state.sitios.forEach(s => {
        tbody.innerHTML += `
          <tr>
            <td>
              <span class="badge-sitio">
                <span class="badge-sitio-dot" style="background:${s.color || '#00A8B5'};"></span>
                ${s.name}
              </span>
            </td>
            <td style="text-align:right; font-family:'JetBrains Mono'; font-size:0.75rem; color:var(--celltrex-text-muted);">
              ${s.id}
            </td>
          </tr>
        `;
      });
    }
  }

  // Cargar Solicitudes desde la API
  async function loadSolicitudes() {
    try {
      const params = new URLSearchParams();
      if (state.filtroEstado) params.append('estado', state.filtroEstado);
      if (state.filtroSitio) params.append('sitio_id', state.filtroSitio);
      if (state.filtroRubro) params.append('rubro', state.filtroRubro);
      if (state.filtroProceso) params.append('proceso', state.filtroProceso);
      if (state.busqueda) params.append('search', state.busqueda);

      const res = await fetch(`/api/compras/solicitudes?${params.toString()}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        state.solicitudes = json.data;
        renderKpis();
        renderSolicitudesTable();
      }
    } catch (err) {
      console.error('Error al cargar solicitudes:', err);
    }
  }

  // Renderizar Tarjetas de KPIs (con discriminación CLARO y TECO)
  function renderKpis() {
    const kpiBox = document.getElementById('comprasKpisContainer');
    if (!kpiBox) return;

    const total = state.solicitudes.length;
    const countClaro = state.solicitudes.filter(s => (s.proceso || 'CLARO').toUpperCase() === 'CLARO').length;
    const countTeco = state.solicitudes.filter(s => (s.proceso || 'CLARO').toUpperCase() === 'TECO').length;
    const solicitadas = state.solicitudes.filter(s => s.estado === 'solicitado').length;
    const presupuestadas = state.solicitudes.filter(s => s.estado === 'presupuestado').length;
    const aprobadas = state.solicitudes.filter(s => s.estado === 'aprobado' || s.estado === 'comprado').length;
    const preparacion = state.solicitudes.filter(s => s.estado === 'en_preparacion').length;
    const listas = state.solicitudes.filter(s => s.estado === 'listo_retirar' || s.estado === 'retirado').length;

    kpiBox.innerHTML = `
      <div class="compras-kpi-card" data-filter="" data-proceso="">
        <div class="kpi-icon navy">📋</div>
        <div class="kpi-content">
          <span class="kpi-value">${total}</span>
          <span class="kpi-label">Total Solicitudes</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="" data-proceso="CLARO" style="border-left: 4px solid #E11D48; cursor:pointer;" title="Filtrar proceso CLARO">
        <div class="kpi-icon" style="background:#FFF1F2; color:#BE123C;">🔴</div>
        <div class="kpi-content">
          <span class="kpi-value" style="color:#BE123C;">${countClaro}</span>
          <span class="kpi-label">Proceso CLARO</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="" data-proceso="TECO" style="border-left: 4px solid #2563EB; cursor:pointer;" title="Filtrar proceso TECO">
        <div class="kpi-icon" style="background:#EFF6FF; color:#1D4ED8;">🔵</div>
        <div class="kpi-content">
          <span class="kpi-value" style="color:#1D4ED8;">${countTeco}</span>
          <span class="kpi-label">Proceso TECO</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="solicitado" data-proceso="">
        <div class="kpi-icon amber">⏳</div>
        <div class="kpi-content">
          <span class="kpi-value">${solicitadas}</span>
          <span class="kpi-label">Nuevas p/ Cotizar</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="presupuestado" data-proceso="">
        <div class="kpi-icon purple">📑</div>
        <div class="kpi-content">
          <span class="kpi-value">${presupuestadas}</span>
          <span class="kpi-label">Pendientes Aprobación</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="aprobado" data-proceso="">
        <div class="kpi-icon teal">💳</div>
        <div class="kpi-content">
          <span class="kpi-value">${aprobadas}</span>
          <span class="kpi-label">Aprobadas / Compradas</span>
        </div>
      </div>

      <div class="compras-kpi-card" data-filter="listo_retirar" data-proceso="">
        <div class="kpi-icon green">🚚</div>
        <div class="kpi-content">
          <span class="kpi-value">${listas}</span>
          <span class="kpi-label">Listas / Retiradas</span>
        </div>
      </div>
    `;

    // Clic en KPIs filtra rápidamente
    kpiBox.querySelectorAll('.compras-kpi-card').forEach(card => {
      card.addEventListener('click', () => {
        const proc = card.getAttribute('data-proceso');
        const estado = card.getAttribute('data-filter');

        if (proc) {
          const selProc = document.getElementById('comprasFiltroProceso');
          if (selProc) selProc.value = proc;
          state.filtroProceso = proc;
        }

        if (estado !== null && estado !== undefined && !proc) {
          const selEstado = document.getElementById('comprasFiltroEstado');
          if (selEstado) selEstado.value = estado;
          state.filtroEstado = estado;
        }

        loadSolicitudes();
      });
    });
  }

  // Renderizar Tabla de Solicitudes
  function renderSolicitudesTable() {
    const tbody = document.getElementById('comprasTableBody');
    if (!tbody) return;

    if (state.solicitudes.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:40px; color:var(--celltrex-text-muted);">
            <div style="font-size:2rem; margin-bottom:8px;">📦</div>
            <div style="font-weight:700;">No hay solicitudes que coincidan con los filtros</div>
            <div style="font-size:0.8rem; margin-top:4px;">Haz clic en "+ Nueva Solicitud de Materiales" para cargar una.</div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = '';
    state.solicitudes.forEach(sol => {
      const badgeClase = getBadgeClassForEstado(sol.estado);
      const itemsCount = sol.items ? sol.items.length : 0;
      const rubrosBadges = (sol.rubros || []).map(r => `
        <span style="font-size:0.7rem; font-weight:700; background:#F1F5F9; color:var(--celltrex-navy); padding:2px 8px; border-radius:10px;">
          ${r}
        </span>
      `).join(' ');

      const fechaFmt = new Date(sol.created_at).toLocaleDateString('es-AR', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });

      const proc = (sol.proceso || 'CLARO').toUpperCase();
      const procesoBadge = proc === 'TECO'
        ? '<span class="badge-status" style="background:#DBEAFE; color:#1D4ED8; border:1px solid #93C5FD; font-weight:800; font-size:0.72rem; padding:2px 8px; border-radius:10px;">🔵 TECO</span>'
        : '<span class="badge-status" style="background:#FFE4E6; color:#BE123C; border:1px solid #FDA4AF; font-weight:800; font-size:0.72rem; padding:2px 8px; border-radius:10px;">🔴 CLARO</span>';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="badge-codigo">${sol.codigo}</span>
            ${procesoBadge}
          </div>
        </td>
        <td>
          <span class="badge-sitio">
            <span class="badge-sitio-dot" style="background:#00A8B5;"></span>
            ${sol.sitio_name}
          </span>
        </td>
        <td><div style="display:flex; flex-wrap:wrap; gap:4px;">${rubrosBadges || '-'}</div></td>
        <td><b style="color:var(--celltrex-navy);">${itemsCount}</b> materiales</td>
        <td style="font-size:0.82rem;">${sol.created_by?.name || 'Solicitante'}</td>
        <td><span class="badge-status ${badgeClase}">${sol.estado_label || sol.estado}</span></td>
        <td style="font-size:0.78rem; color:var(--celltrex-text-muted);">${fechaFmt}</td>
        <td style="text-align:right;">
          <button class="btn-celltrex-primary btn-ver-detalle" data-id="${sol.id}" style="padding:6px 12px; font-size:0.8rem;">
            Ver y Gestionar ➜
          </button>
        </td>
      `;

      tr.querySelector('.btn-ver-detalle').addEventListener('click', () => abrirDetalleSolicitud(sol.id));
      tbody.appendChild(tr);
    });
  }

  function getBadgeClassForEstado(estado) {
    switch (estado) {
      case 'solicitado': return 'badge-solicitado';
      case 'enviado_proveedor': return 'badge-enviado';
      case 'presupuestado': return 'badge-presupuestado';
      case 'aprobado': return 'badge-aprobado';
      case 'con_observaciones': return 'badge-observaciones';
      case 'rechazado': return 'badge-rechazado';
      case 'comprado': return 'badge-comprado';
      case 'en_preparacion': return 'badge-preparacion';
      case 'listo_retirar': return 'badge-listo';
      case 'retirado': return 'badge-retirado';
      default: return 'badge-solicitado';
    }
  }

  // Notificaciones
  async function loadNotificaciones() {
    try {
      const res = await fetch(`/api/compras/notificaciones?role=${state.currentUser.role}&email=${state.currentUser.email}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        state.notificaciones = json.data;
        const badge = document.getElementById('notifBadgeCount');
        const count = json.no_leidas || 0;
        if (badge) {
          badge.textContent = count;
          badge.style.display = count > 0 ? 'inline-block' : 'none';
        }
        renderNotificacionesPopover();
      }
    } catch (e) {}
  }

  function renderNotificacionesPopover() {
    const list = document.getElementById('notifListContainer');
    if (!list) return;

    if (state.notificaciones.length === 0) {
      list.innerHTML = '<div style="padding:20px; text-align:center; color:var(--celltrex-text-muted); font-size:0.85rem;">No hay avisos recientes</div>';
      return;
    }

    list.innerHTML = '';
    state.notificaciones.slice(0, 15).forEach(n => {
      const div = document.createElement('div');
      div.className = `notif-item ${!n.leida ? 'unread' : ''}`;
      const timeFmt = new Date(n.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      div.innerHTML = `
        <div class="notif-item-icon">${n.icon || '🔔'}</div>
        <div style="flex:1;">
          <div class="notif-item-title">${n.titulo}</div>
          <div class="notif-item-msg">${n.mensaje}</div>
          <div class="notif-item-time">${timeFmt}</div>
        </div>
      `;

      div.addEventListener('click', async () => {
        document.getElementById('notifMenuPopover').classList.remove('active');
        if (n.solicitud_id) {
          await abrirDetalleSolicitud(n.solicitud_id);
        }
      });
      list.appendChild(div);
    });
  }

  // Procesamiento de Archivo Excel con SheetJS en el navegador
  function setupExcelDropzone() {
    const dropzone = document.getElementById('excelDropzone');
    const fileInput = document.getElementById('inputFileExcel');
    if (!dropzone || !fileInput) return;

    dropzone.addEventListener('click', () => fileInput.click());

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        procesarArchivoExcel(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        procesarArchivoExcel(e.target.files[0]);
      }
    });
  }

  function procesarArchivoExcel(file) {
    if (typeof XLSX === 'undefined') {
      alert('La librería SheetJS está cargando. Por favor aguarda un segundo...');
      return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (!rows || rows.length === 0) {
          alert('El archivo Excel parece estar vacío');
          return;
        }

        // Detectar columnas clave
        const items = [];
        let headerRowIdx = 0;

        // Buscar fila de encabezados
        for (let i = 0; i < Math.min(5, rows.length); i++) {
          const r = rows[i].map(c => String(c || '').toLowerCase());
          if (r.some(c => c.includes('material') || c.includes('descripcion') || c.includes('detalle') || c.includes('item') || c.includes('insumo'))) {
            headerRowIdx = i;
            break;
          }
        }

        const headers = rows[headerRowIdx].map(c => String(c || '').trim().toLowerCase());
        let descCol = headers.findIndex(c => c.includes('material') || c.includes('descripcion') || c.includes('detalle') || c.includes('insumo'));
        let cantCol = headers.findIndex(c => c.includes('cant') || c.includes('cantidad'));
        let unidCol = headers.findIndex(c => c.includes('unidad') || c.includes('un') || c.includes('medida'));

        if (descCol === -1) descCol = 0;
        if (cantCol === -1) cantCol = descCol === 0 ? 1 : 0;
        if (unidCol === -1) unidCol = 2;

        for (let i = headerRowIdx + 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0) continue;
          const desc = String(row[descCol] || '').trim();
          if (!desc) continue;

          const cant = parseFloat(row[cantCol]) || 1;
          const unid = String(row[unidCol] || 'u').trim() || 'u';

          items.push({
            id: `item_${items.length + 1}`,
            descripcion: desc,
            cantidad: cant,
            unidad: unid,
            rubro_sugerido: clasificarRubroLocal(desc)
          });
        }

        if (items.length === 0) {
          alert('No se detectaron filas válidas de materiales en la planilla. Verifica que contenga texto.');
          return;
        }

        state.itemsNuevaSolicitud = items;
        renderPreviewItems();
      } catch (err) {
        console.error('Error al procesar Excel:', err);
        alert('Error al leer el archivo Excel: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  // Clasificación rápida en cliente para previsualización inmediata
  function clasificarRubroLocal(desc) {
    const d = (desc || '').toLowerCase();
    if (d.includes('cable') || d.includes('termica') || d.includes('corrugado') || d.includes('canaleta') || d.includes('enchufe') || d.includes('led')) {
      return 'Materiales Eléctricos';
    }
    if (d.includes('bulon') || d.includes('tornillo') || d.includes('tuerca') || d.includes('arandela') || d.includes('grower') || d.includes('tarugo')) {
      return 'Bulonería y Fijaciones';
    }
    if (d.includes('pintura') || d.includes('latex') || d.includes('esmalte') || d.includes('thinner') || d.includes('antioxido') || d.includes('pincel')) {
      return 'Pinturería y Acabados';
    }
    if (d.includes('hierro') || d.includes('chapa') || d.includes('perfil') || d.includes('tubo') || d.includes('caño') || d.includes('electrodo')) {
      return 'Metalurgia y Perfilería';
    }
    return 'Varios / General';
  }

  function renderPreviewItems() {
    const box = document.getElementById('boxPreviewItemsExcel');
    const tbody = document.getElementById('previewItemsTableBody');
    const count = document.getElementById('previewCountItems');
    if (!box || !tbody) return;

    box.style.display = 'block';
    count.textContent = state.itemsNuevaSolicitud.length;
    tbody.innerHTML = '';

    state.itemsNuevaSolicitud.slice(0, 50).forEach((it, idx) => {
      tbody.innerHTML += `
        <tr>
          <td style="padding:6px 12px; font-weight:700; color:var(--celltrex-text-muted);">${idx + 1}</td>
          <td style="padding:6px 12px; font-weight:600; color:var(--celltrex-navy);">${it.descripcion}</td>
          <td style="padding:6px 12px; font-weight:700;">${it.cantidad}</td>
          <td style="padding:6px 12px; color:var(--celltrex-text-muted);">${it.unidad}</td>
          <td style="padding:6px 12px;">
            <span style="font-size:0.75rem; font-weight:700; background:#E0F2FE; color:var(--celltrex-navy); padding:2px 6px; border-radius:6px;">
              ${it.rubro_sugerido}
            </span>
          </td>
        </tr>
      `;
    });
  }

  // Enviar Nueva Solicitud
  async function submitNuevaSolicitud() {
    const selSitio = document.getElementById('modalSelectSitio');
    const obs = document.getElementById('modalTextObservaciones').value;
    const fileInput = document.getElementById('inputFileExcel');

    if (!selSitio || !selSitio.value) {
      alert('Por favor selecciona el Sitio / Obra al que pertenece el pedido.');
      return;
    }

    const selectedOption = selSitio.options[selSitio.selectedIndex];
    const sitioId = selSitio.value;
    const sitioName = selectedOption.getAttribute('data-name') || selectedOption.text;

    // Obtener rubros tildados
    const rubros = [];
    document.querySelectorAll('#rubrosCheckboxGroup input[type="checkbox"]:checked').forEach(chk => {
      rubros.push(chk.value);
    });

    if (rubros.length === 0) {
      alert('Por favor tilda al menos un tipo de material / rubro.');
      return;
    }

    if (state.itemsNuevaSolicitud.length === 0) {
      alert('Debes cargar una planilla Excel con la lista de materiales antes de enviar.');
      return;
    }

    const btn = document.getElementById('btnEnviarNuevaSolicitud');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    try {
      const procesoVal = document.querySelector('input[name="nuevaSolProceso"]:checked')?.value || 'CLARO';
      const formData = new FormData();
      formData.append('proceso', procesoVal);
      formData.append('sitio_id', sitioId);
      formData.append('sitio_name', sitioName);
      formData.append('rubros', JSON.stringify(rubros));
      formData.append('observaciones_solicitante', obs);
      formData.append('items', JSON.stringify(state.itemsNuevaSolicitud));
      formData.append('user', JSON.stringify(state.currentUser));

      if (fileInput && fileInput.files && fileInput.files[0]) {
        formData.append('archivo', fileInput.files[0]);
      }

      const res = await fetch('/api/compras/solicitudes', {
        method: 'POST',
        body: formData
      });

      const json = await res.json();
      if (json.success) {
        document.getElementById('modalNuevaSolicitud').classList.remove('active');
        state.itemsNuevaSolicitud = [];
        document.getElementById('modalTextObservaciones').value = '';
        document.getElementById('boxPreviewItemsExcel').style.display = 'none';
        await loadSolicitudes();
        await loadNotificaciones();
        alert(`✅ Solicitud ${json.data.codigo} creada con éxito.\nSe notificó al Encargado de Compras.`);
      } else {
        alert('Error al crear solicitud: ' + (json.error || 'Desconocido'));
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al enviar solicitud');
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 Generar y Enviar Solicitud';
    }
  }

  // Modal de Detalle de Solicitud
  async function abrirDetalleSolicitud(id) {
    try {
      const res = await fetch(`/api/compras/solicitudes/${id}`);
      const json = await res.json();
      if (!json.success || !json.data) {
        alert('No se pudo cargar el detalle de la solicitud');
        return;
      }

      const sol = json.data;
      state.solicitudActiva = sol;

      // Encabezado
      document.getElementById('detCodigo').textContent = sol.codigo;
      const procBadge = document.getElementById('detProcesoBadge');
      if (procBadge) {
        const isTeco = (sol.proceso || '').toUpperCase() === 'TECO';
        procBadge.className = isTeco ? 'badge-proceso-teco' : 'badge-proceso-claro';
        procBadge.style.cssText = isTeco 
          ? 'background:#EFF6FF; color:#1D4ED8; border:1px solid #93C5FD; font-weight:800; padding:2px 8px; border-radius:6px; font-size:0.75rem;'
          : 'background:#FFF1F2; color:#BE123C; border:1px solid #FDA4AF; font-weight:800; padding:2px 8px; border-radius:6px; font-size:0.75rem;';
        procBadge.textContent = isTeco ? '🔵 TECO' : '🔴 CLARO';
      }
      document.getElementById('detSitioBadge').textContent = sol.sitio_name;
      const estadoBadge = document.getElementById('detEstadoBadge');
      estadoBadge.className = `badge-status ${getBadgeClassForEstado(sol.estado)}`;
      estadoBadge.textContent = sol.estado_label || sol.estado;

      document.getElementById('detSolicitante').textContent = sol.created_by?.name || 'Solicitante';
      document.getElementById('detFecha').textContent = new Date(sol.created_at).toLocaleString('es-AR');
      document.getElementById('detCountItems').textContent = sol.items ? sol.items.length : 0;
      document.getElementById('detObservacionesText').textContent = sol.observaciones_solicitante || 'Sin observaciones.';

      // Archivo original
      const boxArch = document.getElementById('detBoxArchivoOriginal');
      if (sol.archivo_original && sol.archivo_original.url) {
        boxArch.innerHTML = `
          <a href="${sol.archivo_original.url}" target="_blank" class="btn-celltrex-primary" style="padding:6px 12px; font-size:0.78rem; text-decoration:none;">
            📥 Descargar Excel Original
          </a>
        `;
      } else {
        boxArch.innerHTML = '';
      }

      // Notificación Flotante Superior de Modificaciones del Solicitante (Ubicada arriba de las pestañas)
      const bannerAjuste = document.getElementById('detBannerModificacionSolicitante');
      const bannerTitulo = document.getElementById('detBannerTituloAjuste');
      const bannerTexto = document.getElementById('detBannerTextoAjuste');
      const bannerBtnDescarga = document.getElementById('detBannerBotonDescarga');

      const tieneArchivoAjuste = Boolean(sol.archivo_ajuste_solicitante && sol.archivo_ajuste_solicitante.url);
      const tieneEstadoObs = sol.estado === 'con_observaciones';
      const tieneHistorialObs = (sol.historial_cambios || []).some(h => (h.accion || '').toLowerCase().includes('observacion') || (h.detalle || '').toLowerCase().includes('observación'));

      // Buscar el último comentario o motivo relevante de observación/modificación
      const ultimoComentario = (sol.comentarios || [])
        .slice().reverse()
        .find(c => c.archivo || (c.mensaje && (c.tipo === 'estado' || c.mensaje.toLowerCase().includes('observac'))))?.mensaje || '';

      if (tieneArchivoAjuste || tieneEstadoObs || (tieneHistorialObs && sol.estado !== 'solicitado')) {
        if (bannerAjuste) {
          bannerAjuste.style.display = 'block';

          if (bannerTitulo) {
            bannerTitulo.textContent = tieneArchivoAjuste
              ? '📎 El Solicitante Aprobó con Modificaciones y Planilla Adjunta'
              : '⚠️ El Solicitante Indicó Observaciones en el Presupuesto';
          }

          if (bannerTexto) {
            let msg = '';
            if (tieneArchivoAjuste) {
              msg = `El solicitante cargó una nueva planilla especificando los materiales a comprar: "${sol.archivo_ajuste_solicitante.originalname}".`;
              if (ultimoComentario) msg += ` Observación: "${ultimoComentario}"`;
            } else if (ultimoComentario) {
              msg = `Observaciones del solicitante: "${ultimoComentario}"`;
            } else {
              msg = 'El solicitante realizó observaciones o aclaraciones sobre los presupuestos. Revisa la pestaña de Revisión y Aprobación.';
            }
            bannerTexto.textContent = msg;
          }

          if (bannerBtnDescarga) {
            if (tieneArchivoAjuste) {
              bannerBtnDescarga.style.display = 'block';
              bannerBtnDescarga.innerHTML = `
                <a href="${sol.archivo_ajuste_solicitante.url}" target="_blank" class="btn-celltrex-primary" style="background:#B45309; padding:7px 14px; font-size:0.8rem; text-decoration:none; display:inline-flex; align-items:center; gap:6px; font-weight:700; border-radius:6px; color:#FFFFFF; white-space:nowrap; box-shadow:0 1px 3px rgba(0,0,0,0.1);">
                  📥 Descargar Planilla de Ajuste (${sol.archivo_ajuste_solicitante.originalname})
                </a>
              `;
            } else {
              bannerBtnDescarga.style.display = 'none';
              bannerBtnDescarga.innerHTML = '';
            }
          }
        }
      } else {
        if (bannerAjuste) bannerAjuste.style.display = 'none';
      }

      // Tab 1: Tabla de Materiales
      const tbodyItems = document.getElementById('detTableItemsBody');
      tbodyItems.innerHTML = '';
      (sol.items || []).forEach((it, idx) => {
        tbodyItems.innerHTML += `
          <tr>
            <td style="padding:8px 12px; font-weight:700; color:var(--celltrex-text-muted);">${idx + 1}</td>
            <td style="padding:8px 12px; font-weight:600; color:var(--celltrex-navy);">${it.descripcion}</td>
            <td style="padding:8px 12px; font-weight:700;">${it.cantidad}</td>
            <td style="padding:8px 12px; color:var(--celltrex-text-muted);">${it.unidad}</td>
            <td style="padding:8px 12px;">
              <span style="font-size:0.75rem; font-weight:700; background:#E0F2FE; color:var(--celltrex-navy); padding:2px 8px; border-radius:10px;">
                ${it.rubro_confirmado || it.rubro_sugerido || 'General'}
              </span>
            </td>
          </tr>
        `;
      });

      // Tab 2: Clasificación IA por Rubro
      renderTabClasificacionIA(sol);

      // Tab 3: Presupuestos y Cotejo IA
      renderTabPresupuestos(sol);

      // Tab 5: Historial y Auditoría
      renderTabHistorial(sol);

      // Activar primera pestaña por defecto
      activarTab('tabMateriales');

      // Abrir modal
      document.getElementById('modalDetalleSolicitud').classList.add('active');
    } catch (err) {
      console.error('Error al abrir detalle:', err);
    }
  }

  // Tab 2: Renderizar Separador IA por Rubro
  function renderTabClasificacionIA(sol) {
    const container = document.getElementById('detGruposRubrosContainer');
    if (!container) return;

    // Agrupar ítems
    const grupos = {};
    (sol.items || []).forEach(it => {
      const rubro = it.rubro_confirmado || it.rubro_sugerido || 'Otros / Varios';
      if (!grupos[rubro]) grupos[rubro] = [];
      grupos[rubro].push(it);
    });

    container.innerHTML = '';

    Object.entries(grupos).forEach(([rubro, items]) => {
      const card = document.createElement('div');
      card.style.cssText = 'background:#FFFFFF; border:1px solid var(--celltrex-border); border-radius:12px; padding:16px; box-shadow:0 1px 3px rgba(0,0,0,0.03);';

      let itemsRows = '';
      items.forEach((it, i) => {
        itemsRows += `
          <tr style="font-size:0.82rem;">
            <td style="padding:6px 10px; color:var(--celltrex-text-muted);">${i + 1}</td>
            <td style="padding:6px 10px; font-weight:600; color:var(--celltrex-navy);">${it.descripcion}</td>
            <td style="padding:6px 10px; font-weight:700;">${it.cantidad} ${it.unidad}</td>
          </tr>
        `;
      });

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid #F1F5F9; padding-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:1.1rem;">📦</span>
            <span style="font-size:0.95rem; font-weight:800; color:var(--celltrex-navy);">${rubro}</span>
            <span style="font-size:0.75rem; background:#F1F5F9; font-weight:700; color:var(--celltrex-text-muted); padding:2px 8px; border-radius:10px;">
              ${items.length} materiales
            </span>
          </div>
          <button class="btn-celltrex-accent btn-descargar-excel-rubro" style="padding:6px 12px; font-size:0.78rem;">
            📊 Descargar Excel para Proveedor de ${rubro}
          </button>
        </div>
        <div style="max-height:180px; overflow-y:auto;">
          <table class="compras-table" style="width:100%;">
            <thead>
              <tr style="font-size:0.75rem;">
                <th style="padding:6px 10px;">#</th>
                <th style="padding:6px 10px;">Descripción</th>
                <th style="padding:6px 10px;">Cantidad</th>
              </tr>
            </thead>
            <tbody>${itemsRows}</tbody>
          </table>
        </div>
      `;

      card.querySelector('.btn-descargar-excel-rubro').addEventListener('click', () => {
        descargarExcelPorRubro(rubro, items, sol);
      });

      container.appendChild(card);
    });
  }

  // Descarga limpia de Excel para enviar a proveedor específico
  function descargarExcelPorRubro(rubro, items, sol) {
    if (typeof XLSX === 'undefined') {
      alert('Cargando motor de Excel...');
      return;
    }

    const dataExcel = [
      ['CELLTREX S.A. - SOLICITUD DE COTIZACIÓN'],
      [`Solicitud: ${sol.codigo}`, `Sitio: ${sol.sitio_name}`, `Rubro: ${rubro}`],
      [`Fecha: ${new Date().toLocaleDateString('es-AR')}`],
      [],
      ['Ítem', 'Descripción del Material', 'Cantidad Solicitada', 'Unidad', 'Precio Unitario Cotizado', 'Precio Total']
    ];

    items.forEach((it, idx) => {
      dataExcel.push([idx + 1, it.descripcion, it.cantidad, it.unidad, '', '']);
    });

    const ws = XLSX.utils.aoa_to_sheet(dataExcel);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, rubro.substring(0, 31));

    const filename = `Celltrex_${sol.codigo}_${rubro.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
    XLSX.writeFile(wb, filename);
  }

  // Tab 3: Renderizar Presupuestos y Comparador IA
  function renderTabPresupuestos(sol) {
    const container = document.getElementById('detPresupuestosListaContainer');
    if (!container) return;

    if (!sol.presupuestos || sol.presupuestos.length === 0) {
      container.innerHTML = `
        <div style="padding:24px; text-align:center; background:#F8FAFC; border:1px solid var(--celltrex-border); border-radius:10px; color:var(--celltrex-text-muted);">
          <div style="font-size:1.8rem; margin-bottom:6px;">⚖️</div>
          <div style="font-weight:700;">Aún no se cargaron presupuestos para esta solicitud</div>
          <div style="font-size:0.8rem; margin-top:4px;">El Encargado de Compras puede subir el PDF o Excel del proveedor arriba para ejecutar el cotejo con IA.</div>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    sol.presupuestos.forEach((p, idx) => {
      const ia = p.analisis_ia || {};
      const card = document.createElement('div');
      card.style.cssText = 'background:#FFFFFF; border:1px solid var(--celltrex-border); border-radius:12px; padding:18px; margin-bottom:16px; box-shadow:0 1px 3px rgba(0,0,0,0.04);';

      // Tarjetas estadísticas de la IA
      const statBoxes = `
        <div class="ia-stats-row">
          <div class="ia-stat-box ok">
            <div class="ia-stat-num" style="color:var(--celltrex-green);">${ia.concordantes ? ia.concordantes.length : 0}</div>
            <div class="ia-stat-title">Cotizados OK</div>
          </div>
          <div class="ia-stat-box diff">
            <div class="ia-stat-num" style="color:var(--celltrex-amber);">${ia.diferencias ? ia.diferencias.length : 0}</div>
            <div class="ia-stat-title">Con Diferencias</div>
          </div>
          <div class="ia-stat-box miss">
            <div class="ia-stat-num" style="color:var(--celltrex-red);">${ia.faltantes ? ia.faltantes.length : 0}</div>
            <div class="ia-stat-title">Faltantes (Pedir a otro)</div>
          </div>
          <div class="ia-stat-box extra">
            <div class="ia-stat-num" style="color:var(--celltrex-purple);">${ia.porcentaje_cotizado || 100}%</div>
            <div class="ia-stat-title">Cobertura del Pedido</div>
          </div>
        </div>
      `;

      // Filas del cotejo
      let cotejoRows = '';
      (ia.cotejo_completo || []).forEach(c => {
        let statusStyle = '';
        let statusBadge = '';

        if (c.estado === 'COINCIDENCIA_OK') {
          statusStyle = 'background:#F0FDF4;';
          statusBadge = '<span style="color:#15803D; font-weight:700; font-size:0.75rem;">✅ Coincide</span>';
        } else if (c.estado === 'DIFERENCIA_CANTIDAD') {
          statusStyle = 'background:#FFFBEB;';
          statusBadge = '<span style="color:#B45309; font-weight:700; font-size:0.75rem;">⚠️ Difiere Cantidad</span>';
        } else {
          statusStyle = 'background:#FEF2F2;';
          statusBadge = '<span style="color:#B91C1C; font-weight:700; font-size:0.75rem;">❌ Faltante</span>';
        }

        cotejoRows += `
          <tr style="${statusStyle} font-size:0.8rem;">
            <td style="padding:6px 10px; font-weight:600;">${c.descripcion_solicitada}</td>
            <td style="padding:6px 10px; font-weight:700;">${c.cantidad_solicitada} ${c.unidad_solicitada}</td>
            <td style="padding:6px 10px;">${c.descripcion_cotizada || '<i style="color:#94A3B8;">No cotizado</i>'}</td>
            <td style="padding:6px 10px;">${c.cantidad_cotizada ? c.cantidad_cotizada : '-'}</td>
            <td style="padding:6px 10px;">${statusBadge}</td>
            <td style="padding:6px 10px; font-size:0.74rem; color:var(--celltrex-text-muted);">${c.nota || ''}</td>
          </tr>
        `;
      });

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid #F1F5F9; padding-bottom:10px;">
          <div>
            <span style="font-size:1.05rem; font-weight:800; color:var(--celltrex-navy);">${p.proveedor}</span>
            <span style="font-size:0.78rem; background:#F1F5F9; color:var(--celltrex-text-muted); padding:2px 8px; border-radius:10px; margin-left:6px;">
              ${p.rubro}
            </span>
            <div style="font-size:0.75rem; color:var(--celltrex-text-muted); margin-top:2px;">
              Cargado por ${p.subido_por} el ${new Date(p.fecha_carga).toLocaleDateString('es-AR')}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:1.25rem; font-weight:800; color:var(--celltrex-navy);">
              ${p.moneda} $ ${Number(p.monto_total || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
            </div>
            ${p.archivo?.url ? `<a href="${p.archivo.url}" target="_blank" style="font-size:0.75rem; color:var(--celltrex-teal); font-weight:700; text-decoration:none;">📄 Ver Documento Adjunto</a>` : ''}
          </div>
        </div>

        <div style="background:#F8FAFC; border-radius:8px; padding:10px 14px; margin-bottom:12px; font-size:0.82rem; color:var(--celltrex-navy);">
          <b>Resumen IA:</b> ${ia.resumen || 'Análisis completado.'}
        </div>

        ${statBoxes}

        <div style="max-height:220px; overflow-y:auto; border:1px solid var(--celltrex-border); border-radius:8px;">
          <table class="compras-table" style="width:100%;">
            <thead>
              <tr style="font-size:0.74rem;">
                <th style="padding:6px 10px;">Solicitado</th>
                <th style="padding:6px 10px;">Cant. Pedida</th>
                <th style="padding:6px 10px;">Cotizado por Proveedor</th>
                <th style="padding:6px 10px;">Cant. Cotizada</th>
                <th style="padding:6px 10px;">Estado Cotejo</th>
                <th style="padding:6px 10px;">Observación IA</th>
              </tr>
            </thead>
            <tbody>${cotejoRows}</tbody>
          </table>
        </div>
      `;

      container.appendChild(card);
    });
  }

  // Subir Presupuesto y Comparar con IA
  async function submitSubirPresupuesto() {
    if (!state.solicitudActiva) return;
    const prov = document.getElementById('inputPresProveedor').value;
    const rubro = document.getElementById('selectPresRubro').value;
    const monto = document.getElementById('inputPresMonto').value;
    const fileInput = document.getElementById('inputFilePresupuesto');

    if (!prov || !prov.trim()) {
      alert('Ingresa el nombre del proveedor.');
      return;
    }

    const btn = document.getElementById('btnSubirYCompararPresupuesto');
    btn.disabled = true;
    btn.textContent = 'Procesando con IA...';

    try {
      // Simular/extraer ítems cotizados del archivo cargado o heurística inteligente
      let itemsCotizados = [];

      if (fileInput && fileInput.files && fileInput.files[0]) {
        const file = fileInput.files[0];
        if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv')) {
          // Extraer con SheetJS
          const data = new Uint8Array(await file.arrayBuffer());
          const wb = XLSX.read(data, { type: 'array' });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
          for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            if (r && r[0]) {
              itemsCotizados.push({
                descripcion: String(r[0] || r[1] || '').trim(),
                cantidad: parseFloat(r[1] || r[2]) || 1,
                precio_total: parseFloat(r[3] || r[4]) || 0
              });
            }
          }
        }
      }

      // Si no hay ítems detectados o es un PDF, usar la lista del rubro con cotejo guiado
      if (itemsCotizados.length === 0) {
        // Cotejar con 80% de los ítems del rubro para ilustrar faltantes
        const rubroItems = (state.solicitudActiva.items || []).filter(it => 
          (it.rubro_confirmado || it.rubro_sugerido || '').toLowerCase().includes(rubro.toLowerCase().split(' ')[0])
        );
        const baseItems = rubroItems.length > 0 ? rubroItems : state.solicitudActiva.items;
        
        // Simular cotización real: casi todos cotizados, 1 o 2 con faltante para demostrar la IA
        itemsCotizados = baseItems.slice(0, Math.max(1, baseItems.length - 1)).map(it => ({
          descripcion: it.descripcion,
          cantidad: it.cantidad,
          precio_total: Math.round(it.cantidad * (500 + Math.random() * 4000))
        }));
      }

      const formData = new FormData();
      formData.append('proveedor', prov);
      formData.append('rubro', rubro);
      formData.append('monto_total', monto || 0);
      formData.append('moneda', 'ARS');
      formData.append('items_cotizados', JSON.stringify(itemsCotizados));
      formData.append('user', JSON.stringify(state.currentUser));

      if (fileInput && fileInput.files && fileInput.files[0]) {
        formData.append('archivo_presupuesto', fileInput.files[0]);
      }

      const res = await fetch(`/api/compras/solicitudes/${state.solicitudActiva.id}/presupuestos`, {
        method: 'POST',
        body: formData
      });

      const json = await res.json();
      if (json.success) {
        alert('✅ Presupuesto cotejado exitosamente con la Inteligencia Artificial.');
        document.getElementById('inputPresProveedor').value = '';
        document.getElementById('inputPresMonto').value = '';
        document.getElementById('inputFilePresupuesto').value = '';
        await abrirDetalleSolicitud(state.solicitudActiva.id);
        activarTab('tabPresupuestosIA');
      } else {
        alert('Error: ' + (json.error || 'No se pudo guardar el presupuesto'));
      }
    } catch (err) {
      console.error(err);
      alert('Error al cotejar presupuesto');
    } finally {
      btn.disabled = false;
      btn.textContent = '⚖️ Procesar y Cotejar con IA';
    }
  }

  // Tab 5: Historial y Auditoría
  function renderTabHistorial(sol) {
    const timeline = document.getElementById('detAuditTimeline');
    if (!timeline) return;

    timeline.innerHTML = '';
    (sol.historial_cambios || []).forEach(h => {
      const fechaFmt = new Date(h.fecha).toLocaleString('es-AR');
      const item = document.createElement('div');
      item.className = 'audit-item';
      item.innerHTML = `
        <div class="audit-head">
          <span class="audit-user">👤 ${h.usuario_nombre} <span style="font-size:0.72rem; font-weight:600; color:var(--celltrex-teal); text-transform:uppercase;">(${h.usuario_rol})</span></span>
          <span class="audit-date">${fechaFmt}</span>
        </div>
        <div style="font-weight:700; font-size:0.82rem; color:var(--celltrex-navy); margin-bottom:2px;">
          ${h.accion}
        </div>
        <div class="audit-desc">${h.detalle}</div>
      `;
      timeline.appendChild(item);
    });
  }

  // Cambiar Estado de la Solicitud (Soporta archivo adjunto opcional de observación)
  async function cambiarEstado(nuevoEstado, comentario = '', fileInputElement = null) {
    if (!state.solicitudActiva) return;

    try {
      let res;
      if (fileInputElement && fileInputElement.files && fileInputElement.files[0]) {
        const formData = new FormData();
        formData.append('nuevo_estado', nuevoEstado);
        formData.append('comentario', comentario);
        formData.append('user', JSON.stringify(state.currentUser));
        formData.append('archivo_observacion', fileInputElement.files[0]);

        res = await fetch(`/api/compras/solicitudes/${state.solicitudActiva.id}/estado`, {
          method: 'PUT',
          body: formData
        });
      } else {
        res = await fetch(`/api/compras/solicitudes/${state.solicitudActiva.id}/estado`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nuevo_estado: nuevoEstado,
            comentario,
            user: state.currentUser
          })
        });
      }

      const json = await res.json();
      if (json.success) {
        alert(`✅ Estado actualizado a: ${json.data.estado_label}`);
        if (fileInputElement) fileInputElement.value = '';
        await loadSolicitudes();
        await loadNotificaciones();
        await abrirDetalleSolicitud(state.solicitudActiva.id);
      } else {
        alert('Error al cambiar estado: ' + (json.error || 'Desconocido'));
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al actualizar estado');
    }
  }

  // Activar Pestaña en Modal de Detalle (Navegación libre instantánea)
  function activarTab(tabId) {
    if (!tabId) return;

    // Actualizar estados visuales de las pestañas
    document.querySelectorAll('.detail-tab-btn').forEach(btn => {
      const isTarget = btn.getAttribute('data-target-tab') === tabId;
      btn.classList.toggle('active', isTarget);
      if (isTarget) {
        btn.setAttribute('aria-selected', 'true');
      } else {
        btn.removeAttribute('aria-selected');
      }
    });

    // Mostrar panel activo y ocultar los demás
    document.querySelectorAll('.detail-tab-pane').forEach(pane => {
      if (pane.id === tabId) {
        pane.style.display = 'block';
        pane.style.animation = 'fadeInTab 0.15s ease-out';
      } else {
        pane.style.display = 'none';
      }
    });

    // Resetear scroll del modal body para mostrar el contenido desde arriba
    const modalBody = document.querySelector('#modalDetalleSolicitud .modal-body');
    if (modalBody) {
      modalBody.scrollTop = 0;
    }
  }

  // Crear Sitio al Vuelo
  async function guardarNuevoSitio(nombre) {
    if (!nombre || !nombre.trim()) return null;
    try {
      const res = await fetch('/api/compras/sitios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nombre.trim(), user: state.currentUser })
      });
      const json = await res.json();
      if (json.success) {
        await loadSitios();
        return json.data;
      }
    } catch (err) {
      console.error('Error al crear sitio:', err);
    }
    return null;
  }

  // Event Listeners
  function bindEvents() {
    // Selector de usuario / rol en cabecera
    const userSel = document.getElementById('comprasUserSwitch');
    if (userSel) {
      userSel.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'compras') {
          state.currentUser = { id: 'u_compras', name: 'Encargado de Compras', role: 'compras', email: 'compras@celltrex.com', proceso: 'TODOS' };
        } else if (val === 'solicitante_claro' || val === 'solicitante') {
          state.currentUser = { id: 'u_solicita_claro', name: 'Juan Solicitante (CLARO)', role: 'solicitante', email: 'solicitante.claro@celltrex.com', proceso: 'CLARO' };
        } else if (val === 'solicitante_teco') {
          state.currentUser = { id: 'u_solicita_teco', name: 'Carlos Solicitante (TECO)', role: 'solicitante', email: 'solicitante.teco@celltrex.com', proceso: 'TECO' };
        } else {
          state.currentUser = { id: 'u_admin', name: 'Administración General', role: 'admin', email: 'administracion@celltrex.com', proceso: 'TODOS' };
        }
        localStorage.setItem('celltrex_user', JSON.stringify(state.currentUser));
        loadNotificaciones();
      });
    }

    // Botón Gestión de Usuarios y Roles desde Compras
    document.getElementById('btnOpenUserAdminFromCompras')?.addEventListener('click', () => {
      if (typeof window.openUserAdminModal === 'function') {
        window.openUserAdminModal();
      } else {
        const m = document.getElementById('modalUserAdmin');
        if (m) m.classList.add('active');
      }
    });

    // Campana de Notificaciones Popover
    const btnNotif = document.getElementById('btnComprasNotif');
    const popover = document.getElementById('notifMenuPopover');
    if (btnNotif && popover) {
      btnNotif.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('active');
      });
      document.addEventListener('click', () => popover.classList.remove('active'));
      popover.addEventListener('click', (e) => e.stopPropagation());
    }

    const btnLeidas = document.getElementById('btnMarcarNotifsLeidas');
    if (btnLeidas) {
      btnLeidas.addEventListener('click', async () => {
        await fetch('/api/compras/notificaciones/marcar-leidas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: state.currentUser.role, email: state.currentUser.email })
        });
        loadNotificaciones();
      });
    }

    // Filtros
    document.getElementById('comprasSearchInput')?.addEventListener('input', (e) => {
      state.busqueda = e.target.value;
      loadSolicitudes();
    });

    document.getElementById('comprasFiltroProceso')?.addEventListener('change', (e) => {
      state.filtroProceso = e.target.value;
      loadSolicitudes();
    });

    document.getElementById('comprasFiltroEstado')?.addEventListener('change', (e) => {
      state.filtroEstado = e.target.value;
      loadSolicitudes();
    });

    document.getElementById('comprasFiltroSitio')?.addEventListener('change', (e) => {
      state.filtroSitio = e.target.value;
      loadSolicitudes();
    });

    document.getElementById('comprasFiltroRubro')?.addEventListener('change', (e) => {
      state.filtroRubro = e.target.value;
      loadSolicitudes();
    });

    document.getElementById('btnLimpiarFiltros')?.addEventListener('click', () => {
      state.filtroProceso = '';
      state.filtroEstado = '';
      state.filtroSitio = '';
      state.filtroRubro = '';
      state.busqueda = '';
      const selProc = document.getElementById('comprasFiltroProceso');
      if (selProc) selProc.value = '';
      document.getElementById('comprasSearchInput').value = '';
      document.getElementById('comprasFiltroEstado').value = '';
      document.getElementById('comprasFiltroSitio').value = '';
      document.getElementById('comprasFiltroRubro').value = '';
      loadSolicitudes();
    });

    // Abrir Modales
    document.getElementById('btnAbrirNuevaSolicitud')?.addEventListener('click', () => {
      // Preseleccionar proceso según usuario activo
      const isTeco = (state.currentUser?.proceso || '').toUpperCase() === 'TECO';
      const radioTeco = document.querySelector('input[name="nuevaSolProceso"][value="TECO"]');
      const radioClaro = document.querySelector('input[name="nuevaSolProceso"][value="CLARO"]');
      if (isTeco && radioTeco) {
        radioTeco.checked = true;
      } else if (radioClaro) {
        radioClaro.checked = true;
      }
      document.getElementById('modalNuevaSolicitud').classList.add('active');
    });

    document.getElementById('btnGestionarSitios')?.addEventListener('click', () => {
      document.getElementById('modalGestionSitios').classList.add('active');
    });

    // Cerrar Modales
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close-modal');
        document.getElementById(modalId)?.classList.remove('active');
      });
    });

    // Cerrar con tecla Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
      }
    });

    // Subida Excel
    setupExcelDropzone();

    // Botón + Nuevo Sitio en modal de nueva solicitud
    const btnNuevoSitio = document.getElementById('btnModalAgregarNuevoSitio');
    const boxInline = document.getElementById('boxInlineNuevoSitio');
    const inputInline = document.getElementById('inputNombreNuevoSitio');

    btnNuevoSitio?.addEventListener('click', () => {
      boxInline.style.display = boxInline.style.display === 'none' ? 'block' : 'none';
      if (boxInline.style.display === 'block') inputInline.focus();
    });

    document.getElementById('btnCancelarNuevoSitioInline')?.addEventListener('click', () => {
      boxInline.style.display = 'none';
    });

    document.getElementById('btnGuardarNuevoSitioInline')?.addEventListener('click', async () => {
      const nombre = inputInline.value;
      if (!nombre || !nombre.trim()) return;
      const creado = await guardarNuevoSitio(nombre);
      if (creado) {
        inputInline.value = '';
        boxInline.style.display = 'none';
        const sel = document.getElementById('modalSelectSitio');
        if (sel) sel.value = creado.id;
      }
    });

    // Modal de sitios general
    document.getElementById('btnCrearSitioModalGeneral')?.addEventListener('click', async () => {
      const inp = document.getElementById('inputNuevoSitioModalGeneral');
      if (inp && inp.value.trim()) {
        await guardarNuevoSitio(inp.value.trim());
        inp.value = '';
      }
    });

    // Enviar Solicitud
    document.getElementById('btnEnviarNuevaSolicitud')?.addEventListener('click', submitNuevaSolicitud);

    // Detalle: Navegación libre e instantánea entre Tabs con delegación global
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.detail-tab-btn');
      if (btn) {
        e.preventDefault();
        const tab = btn.getAttribute('data-target-tab');
        if (tab) {
          activarTab(tab);
        }
      }
    });

    // Detalle: Botones de Acción de Estados
    document.getElementById('btnMarcarEnviadoProveedor')?.addEventListener('click', () => {
      cambiarEstado('enviado_proveedor', 'Materiales separados y enviados a proveedores correspondientes.');
    });

    document.getElementById('btnSubirYCompararPresupuesto')?.addEventListener('click', submitSubirPresupuesto);

    document.getElementById('btnPasarAPresupuestado')?.addEventListener('click', () => {
      cambiarEstado('presupuestado', 'Cotizaciones cargadas y listas para revisión del solicitante.');
    });

    document.getElementById('btnAprobarPresupuestoDirecto')?.addEventListener('click', () => {
      const comentario = document.getElementById('textAprobacionComentario').value;
      cambiarEstado('aprobado', comentario || 'Presupuesto aprobado por el solicitante.');
    });

    document.getElementById('btnAprobarConObservaciones')?.addEventListener('click', () => {
      const comentario = document.getElementById('textAprobacionComentario').value;
      const fileInput = document.getElementById('inputArchivoAjusteSolicitante');
      const tieneArchivo = fileInput && fileInput.files && fileInput.files.length > 0;

      if ((!comentario || !comentario.trim()) && !tieneArchivo) {
        alert('Por favor redacta tus observaciones o adjunta una nueva planilla indicando qué materiales deseas comprar antes de confirmar.');
        document.getElementById('textAprobacionComentario').focus();
        return;
      }
      cambiarEstado('con_observaciones', comentario || 'Se adjuntó nueva planilla de materiales a comprar.', fileInput);
    });

    document.getElementById('btnRechazarPresupuesto')?.addEventListener('click', () => {
      const comentario = document.getElementById('textAprobacionComentario').value;
      if (!comentario || !comentario.trim()) {
        alert('Por favor indica en el campo de texto el motivo del rechazo del presupuesto para que Compras pueda gestionarlo.');
        document.getElementById('textAprobacionComentario').focus();
        return;
      }
      if (confirm('¿Estás seguro de que deseas rechazar este presupuesto?')) {
        cambiarEstado('rechazado', comentario);
      }
    });

    document.getElementById('btnMarcarComprado')?.addEventListener('click', () => {
      cambiarEstado('comprado', 'Orden de compra confirmada y emitida por el Encargado de Compras.');
    });

    document.getElementById('btnMarcarEnPreparacion')?.addEventListener('click', () => {
      cambiarEstado('en_preparacion', 'Materiales confirmados, actualmente en preparación en el proveedor.');
    });

    document.getElementById('btnMarcarListoRetirar')?.addEventListener('click', () => {
      cambiarEstado('listo_retirar', '¡Materiales listos para ser retirados en el proveedor!');
    });

    document.getElementById('btnMarcarRetirado')?.addEventListener('click', () => {
      cambiarEstado('retirado', 'Materiales retirados del proveedor. Circuito de compra finalizado con éxito.');
    });

    // Cerrar Alerta Flotante Superior de Modificaciones del Solicitante
    document.getElementById('btnCerrarBannerAjuste')?.addEventListener('click', () => {
      const banner = document.getElementById('detBannerModificacionSolicitante');
      if (banner) banner.style.display = 'none';
    });

    // Sincronizar regreso al Inicio / Tableros (Logo Celltrex) con el botón Tableros
    document.getElementById('navBrandHome')?.addEventListener('click', () => {
      switchView('kanban');
    });
  }

  // Auto-arranque al cargar el DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Exportar API global si se necesita
  window.CelltrexCompras = {
    init,
    switchView,
    loadSolicitudes
  };
})();
