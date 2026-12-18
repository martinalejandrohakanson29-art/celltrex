const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('./db');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5050;

// Configuración de Multer para archivos adjuntos
const uploadDir = path.join(__dirname, 'uploads');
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
  limits: { fileSize: 50 * 1024 * 1024 } // 50 MB límite por archivo
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Servir archivos estáticos (sin caché agresiva para JS/CSS/HTML para reflejar deploys al instante)
app.use('/uploads', express.static(uploadDir));
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use(express.static(__dirname, {
  setHeaders: (res, filePath) => {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// Módulo de Compras Celltrex S.A.
const comprasRoutes = require('./compras_routes');
app.use('/api/compras', comprasRoutes);

// Healthcheck para Coolify
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: db.isConnected ? 'postgresql' : 'standalone_json',
    app: 'Celltrex Kanban'
  });
});

// Función auxiliar para persistir tarjetas en celltrex_dataset.json en modo standalone
function updateStandaloneDataset(cardId, data, isNew = false, listId = null) {
  try {
    const datasetPath = path.join(__dirname, 'celltrex_dataset.json');
    if (!fs.existsSync(datasetPath)) return;
    const boards = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
    let modified = false;

    if (isNew && listId) {
      for (const b of boards) {
        if (b.lists && b.lists.some(l => l.id === listId)) {
          if (!b.cards) b.cards = [];
          b.cards.unshift(data);
          modified = true;
          break;
        }
      }
    } else {
      for (const b of boards) {
        if (!b.cards) continue;
        const idx = b.cards.findIndex(c => c.id === cardId);
        if (idx !== -1) {
          const prev = b.cards[idx];
          b.cards[idx] = {
            ...prev,
            ...(data.title !== undefined ? { name: data.title } : {}),
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.desc !== undefined ? { desc: data.desc } : {}),
            ...(data.isPaid !== undefined ? { isPaid: !!data.isPaid } : {}),
            ...(data.listId !== undefined ? { idList: data.listId } : {}),
            ...(data.labels !== undefined ? { labels: data.labels } : {}),
            ...(data.sitios !== undefined ? { sitios: data.sitios } : {}),
            ...(data.transferData !== undefined ? { transferData: data.transferData } : {}),
            customFields: {
              ...(prev.customFields || {}),
              ...(data.customFields || {})
            }
          };
          modified = true;
          break;
        }
      }
    }

    if (modified) {
      fs.writeFileSync(datasetPath, JSON.stringify(boards, null, 2), 'utf8');
      console.log(`[Dataset] Actualizada tarjeta ${cardId} en celltrex_dataset.json`);
    }
  } catch (err) {
    console.error('Error guardando en celltrex_dataset.json:', err);
  }
}

// ==========================================
// API REST: TABLEROS
// ==========================================

// Obtener todos los tableros con sus listas, tarjetas y etiquetas
app.get('/api/boards', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (!db.isConnected) {
    const datasetPath = path.join(__dirname, 'celltrex_dataset.json');
    if (fs.existsSync(datasetPath)) {
      const data = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
      return res.json({ success: true, source: 'standalone', data });
    }
    return res.json({ success: true, source: 'empty', data: [] });
  }

  try {
    // 1. Obtener tableros
    const boardsRes = await db.query('SELECT * FROM boards ORDER BY created_at ASC');
    const boards = [];

    for (const b of boardsRes.rows) {
      // Listas
      const listsRes = await db.query('SELECT * FROM lists WHERE board_id = $1 AND NOT is_closed ORDER BY position ASC', [b.id]);
      
      // Labels
      const labelsRes = await db.query('SELECT * FROM labels WHERE board_id = $1 ORDER BY name ASC', [b.id]);

      // Sitios
      const sitesRes = await db.query('SELECT * FROM sites WHERE board_id = $1 ORDER BY name ASC', [b.id]);

      // Tarjetas del tablero
      const cardsRes = await db.query(`
        SELECT c.*, 
          COALESCE(json_agg(DISTINCT jsonb_build_object('id', lbl.id, 'name', lbl.name, 'color', lbl.color)) FILTER (WHERE lbl.id IS NOT NULL), '[]') as labels,
          COALESCE(json_agg(DISTINCT jsonb_build_object('id', st.id, 'name', st.name, 'color', st.color)) FILTER (WHERE st.id IS NOT NULL), '[]') as sitios,
          COALESCE(json_agg(DISTINCT jsonb_build_object('id', att.id, 'name', att.filename, 'size', att.file_size, 'type', att.mime_type, 'isImage', att.is_image, 'dataUrl', att.storage_path)) FILTER (WHERE att.id IS NOT NULL), '[]') as attachments
        FROM cards c
        JOIN lists l ON c.list_id = l.id
        LEFT JOIN card_labels cl ON c.id = cl.card_id
        LEFT JOIN labels lbl ON cl.label_id = lbl.id
        LEFT JOIN card_sites cs ON c.id = cs.card_id
        LEFT JOIN sites st ON cs.site_id = st.id
        LEFT JOIN card_attachments att ON c.id = att.card_id
        WHERE l.board_id = $1 AND NOT c.is_closed
        GROUP BY c.id
        ORDER BY c.position ASC
      `, [b.id]);

      const formattedCards = cardsRes.rows.map(c => ({
        id: c.id,
        idList: c.list_id,
        name: c.title,
        desc: c.description,
        isPaid: c.is_paid,
        createdAt: c.created_at ? (c.created_at.toISOString ? c.created_at.toISOString() : c.created_at) : null,
        updatedAt: c.updated_at ? (c.updated_at.toISOString ? c.updated_at.toISOString() : c.updated_at) : null,
        labels: c.labels || [],
        sitios: c.sitios || [],
        attachments: (c.attachments || []).map(a => ({
          ...a,
          dataUrl: a.dataUrl ? (a.dataUrl.startsWith('http') || a.dataUrl.startsWith('data:') ? a.dataUrl : `/uploads/${path.basename(a.dataUrl)}`) : null
        })),
        transferData: {
          titular: c.transfer_titular,
          cuit: c.transfer_cuit,
          cbu: c.transfer_cbu,
          monto_noche: (c.custom_data && c.custom_data.monto_noche) ? c.custom_data.monto_noche : (c.transfer_dias_reservados ? Math.round((c.transfer_monto_ars || 0) / c.transfer_dias_reservados) : (c.transfer_monto_ars || 0)),
          monto_ars: c.transfer_monto_ars,
          fecha_desde: c.transfer_fecha_desde ? c.transfer_fecha_desde.toISOString().split('T')[0] : '',
          fecha_hasta: c.transfer_fecha_hasta ? c.transfer_fecha_hasta.toISOString().split('T')[0] : '',
          dias_reservados: c.transfer_dias_reservados,
          is_indefinite: !!(c.transfer_is_indefinite || (c.custom_data && c.custom_data.is_indefinite)),
          vencimiento: c.due_date ? c.due_date.toISOString().split('T')[0] : '',
          paymentTranches: (c.custom_data && c.custom_data.paymentTranches) ? c.custom_data.paymentTranches : null
        },
        customFields: c.custom_data || {}
      }));

      boards.push({
        id: b.id,
        key: b.board_key,
        name: b.name,
        emoji: b.emoji || '📋',
        isCustom: b.is_custom,
        formConfig: b.form_config || [],
        lists: listsRes.rows.map(l => ({ id: l.id, name: l.name, pos: l.position })),
        labels: labelsRes.rows.map(lbl => ({ id: lbl.id, name: lbl.name, color: lbl.color })),
        sitios: sitesRes.rows.map(st => ({ id: st.id, name: st.name, color: st.color })),
        cards: formattedCards
      });
    }

    res.json({ success: true, source: 'postgresql', data: boards });
  } catch (err) {
    console.error('Error fetching boards:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Crear nuevo tablero
app.post('/api/boards', async (req, res) => {
  const { name, emoji, lists, formConfig, isCustom } = req.body;
  if (!name) return res.status(400).json({ error: 'El nombre del tablero es requerido' });

  if (!db.isConnected) {
    return res.json({ success: true, message: 'Operando en modo local' });
  }

  try {
    const boardKey = 'custom_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now();
    const resB = await db.query(
      'INSERT INTO boards (name, board_key, emoji, is_custom, form_config) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [name, boardKey, emoji || '📋', isCustom !== false, JSON.stringify(formConfig || [])]
    );
    const newBoard = resB.rows[0];

    const createdLists = [];
    const listNames = Array.isArray(lists) ? lists : ['Pendiente', 'En Proceso', 'Finalizado'];
    for (const [idx, lName] of listNames.entries()) {
      const resL = await db.query(
        'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING *',
        [newBoard.id, typeof lName === 'object' ? lName.name : lName, (idx + 1) * 1000]
      );
      createdLists.push(resL.rows[0]);
    }

    res.json({ success: true, board: { ...newBoard, lists: createdLists } });
  } catch (err) {
    console.error('Error creating board:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar tablero
app.delete('/api/boards/:id', async (req, res) => {
  if (!db.isConnected) return res.json({ success: true });
  try {
    await db.query('DELETE FROM boards WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Guardar configuración de campos del tablero
app.put('/api/boards/:id/config', async (req, res) => {
  if (!db.isConnected) return res.json({ success: true });
  try {
    const { formConfig } = req.body;
    await db.query('UPDATE boards SET form_config = $1 WHERE id = $2', [JSON.stringify(formConfig), req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API REST: TARJETAS
// ==========================================

// Crear tarjeta
app.post('/api/cards', async (req, res) => {
  if (!db.isConnected) {
    const cardId = 'c_' + Date.now();
    const { listId, title, desc, isPaid, transferData, customFields, labels, sitios } = req.body;
    updateStandaloneDataset(cardId, {
      id: cardId,
      name: title,
      desc: desc || '',
      idList: listId,
      isPaid: !!isPaid,
      labels: labels || [],
      sitios: sitios || [],
      transferData: transferData || null,
      customFields: customFields || {},
      attachments: []
    }, true, listId);
    return res.json({ success: true, cardId });
  }

  const { listId, title, desc, isPaid, transferData, customFields, labels, sitios } = req.body;
  if (!listId || !title) return res.status(400).json({ error: 'listId y title son obligatorios' });

  try {
    const t = transferData || {};
    const resCard = await db.query(`
      INSERT INTO cards (
        list_id, title, description, is_paid,
        transfer_titular, transfer_cuit, transfer_cbu, transfer_monto_ars,
        transfer_fecha_desde, transfer_fecha_hasta, transfer_dias_reservados, transfer_is_indefinite,
        due_date, custom_data
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *
    `, [
      listId,
      title,
      desc || '',
      !!isPaid,
      t.titular || null,
      t.cuit || null,
      t.cbu || null,
      t.monto_ars ? Number(t.monto_ars) : null,
      t.fecha_desde || null,
      t.fecha_hasta || null,
      t.dias_reservados ? parseInt(t.dias_reservados, 10) : null,
      !!t.is_indefinite,
      t.vencimiento || null,
      JSON.stringify({
        ...(customFields || {}),
        is_indefinite: !!t.is_indefinite,
        monto_noche: t.monto_noche || 0,
        paymentTranches: t.paymentTranches || []
      })
    ]);

    const cardId = resCard.rows[0].id;

    // Asociar labels
    if (Array.isArray(labels)) {
      for (const l of labels) {
        let labelId = l.id;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(labelId);
        if (!isUuid && l.name) {
          const lRes = await db.query(
            `SELECT id FROM labels WHERE name = $1 AND board_id = (SELECT board_id FROM lists WHERE id = $2 LIMIT 1) LIMIT 1`,
            [l.name, listId]
          );
          if (lRes.rowCount > 0) labelId = lRes.rows[0].id;
          else labelId = null;
        }
        if (labelId) {
          await db.query('INSERT INTO card_labels (card_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [cardId, labelId]);
        }
      }
    }

    // Asociar sitios
    if (Array.isArray(sitios)) {
      for (const s of sitios) {
        let siteId = s.id;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId);
        if (!isUuid && s.name) {
          const sRes = await db.query(
            `SELECT id FROM sites WHERE name = $1 AND board_id = (SELECT board_id FROM lists WHERE id = $2 LIMIT 1) LIMIT 1`,
            [s.name, listId]
          );
          if (sRes.rowCount > 0) siteId = sRes.rows[0].id;
          else siteId = null;
        }
        if (siteId) {
          await db.query('INSERT INTO card_sites (card_id, site_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [cardId, siteId]);
        }
      }
    }

    res.json({ success: true, card: resCard.rows[0] });
  } catch (err) {
    console.error('Error creating card:', err);
    res.status(500).json({ error: err.message });
  }
});

// Actualizar tarjeta (mover columna, estado pago, notas, campos)
app.put('/api/cards/:id', async (req, res) => {
  if (!db.isConnected) {
    const { id } = req.params;
    const { listId, position, isPaid, title, desc, paymentTranches, transferData, customFields, labels, sitios } = req.body;
    updateStandaloneDataset(id, {
      listId, position, isPaid, title, desc, paymentTranches, transferData, customFields, labels, sitios
    }, false);
    return res.json({ success: true });
  }

  const { id } = req.params;
  const { listId, position, isPaid, title, desc, paymentTranches, transferData, customFields, labels, sitios } = req.body;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  if (!isUuid) {
    return res.status(400).json({ error: 'ID de tarjeta inválido para actualización (debe ser UUID)', needCreate: true });
  }

  const safeDate = (val) => {
    if (!val || typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    return null;
  };

  try {
    const updates = ['updated_at = NOW()'];
    const values = [id];
    let idx = 2;

    if (listId !== undefined) {
      updates.push(`list_id = $${idx++}`);
      values.push(listId);
    }
    if (position !== undefined) {
      updates.push(`position = $${idx++}`);
      values.push(position);
    }
    if (isPaid !== undefined) {
      updates.push(`is_paid = $${idx++}`);
      values.push(!!isPaid);
    }
    if (title !== undefined) {
      updates.push(`title = $${idx++}`);
      values.push(title);
    }
    if (desc !== undefined) {
      updates.push(`description = $${idx++}`);
      values.push(desc || '');
    }

    // Consolidar todas las modificaciones JSON en un único patch para custom_data
    const customDataPatch = {};

    if (customFields && typeof customFields === 'object') {
      Object.assign(customDataPatch, customFields);
    }

    if (paymentTranches !== undefined) {
      customDataPatch.paymentTranches = paymentTranches;
    }

    if (transferData && typeof transferData === 'object') {
      if (transferData.titular !== undefined) {
        updates.push(`transfer_titular = $${idx++}`);
        values.push(transferData.titular || null);
      }
      if (transferData.cuit !== undefined) {
        updates.push(`transfer_cuit = $${idx++}`);
        values.push(transferData.cuit || null);
      }
      if (transferData.cbu !== undefined) {
        updates.push(`transfer_cbu = $${idx++}`);
        values.push(transferData.cbu || null);
      }
      if (transferData.fecha_desde !== undefined) {
        updates.push(`transfer_fecha_desde = $${idx++}`);
        values.push(safeDate(transferData.fecha_desde));
      }
      if (transferData.fecha_hasta !== undefined) {
        updates.push(`transfer_fecha_hasta = $${idx++}`);
        values.push(safeDate(transferData.fecha_hasta));
      }
      if (transferData.monto_ars !== undefined) {
        updates.push(`transfer_monto_ars = $${idx++}`);
        const mArs = parseFloat(transferData.monto_ars);
        values.push(isNaN(mArs) ? null : mArs);
      }
      if (transferData.dias_reservados !== undefined) {
        updates.push(`transfer_dias_reservados = $${idx++}`);
        const dRes = parseInt(transferData.dias_reservados, 10);
        values.push(isNaN(dRes) ? null : dRes);
      }
      if (transferData.is_indefinite !== undefined) {
        updates.push(`transfer_is_indefinite = $${idx++}`);
        values.push(!!transferData.is_indefinite);
        customDataPatch.is_indefinite = !!transferData.is_indefinite;
      }
      if (transferData.vencimiento !== undefined) {
        updates.push(`due_date = $${idx++}`);
        values.push(safeDate(transferData.vencimiento));
      }
      if (transferData.monto_noche !== undefined) {
        customDataPatch.monto_noche = Number(transferData.monto_noche) || 0;
      }
      if (transferData.paymentTranches !== undefined) {
        customDataPatch.paymentTranches = transferData.paymentTranches;
      }
    }

    if (Object.keys(customDataPatch).length > 0) {
      updates.push(`custom_data = COALESCE(custom_data, '{}'::jsonb) || $${idx++}::jsonb`);
      values.push(JSON.stringify(customDataPatch));
    }

    if (updates.length > 0) {
      await db.query(`UPDATE cards SET ${updates.join(', ')} WHERE id = $1`, values);
    }

    // Actualizar labels si se envían
    if (Array.isArray(labels)) {
      await db.query('DELETE FROM card_labels WHERE card_id = $1', [id]);
      for (const l of labels) {
        let labelId = l.id;
        const isUuidLbl = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(labelId);
        if (!isUuidLbl && l.name) {
          const lRes = await db.query(
            `SELECT id FROM labels WHERE name = $1 AND board_id = (SELECT l.board_id FROM lists l JOIN cards c ON c.list_id = l.id WHERE c.id = $2 LIMIT 1) LIMIT 1`,
            [l.name, id]
          );
          if (lRes.rowCount > 0) labelId = lRes.rows[0].id;
          else labelId = null;
        }
        if (labelId) {
          await db.query('INSERT INTO card_labels (card_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, labelId]);
        }
      }
    }

    // Actualizar sitios si se envían
    if (Array.isArray(sitios)) {
      await db.query('DELETE FROM card_sites WHERE card_id = $1', [id]);
      for (const s of sitios) {
        let siteId = s.id;
        const isUuidSt = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId);
        if (!isUuidSt && s.name) {
          const sRes = await db.query(
            `SELECT id FROM sites WHERE name = $1 AND board_id = (SELECT l.board_id FROM lists l JOIN cards c ON c.list_id = l.id WHERE c.id = $2 LIMIT 1) LIMIT 1`,
            [s.name, id]
          );
          if (sRes.rowCount > 0) siteId = sRes.rows[0].id;
          else siteId = null;
        }
        if (siteId) {
          await db.query('INSERT INTO card_sites (card_id, site_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, siteId]);
        }
      }
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Error updating card:', err);
    res.status(500).json({ error: err.message });
  }
});

// Eliminar tarjeta
app.delete('/api/cards/:id', async (req, res) => {
  if (!db.isConnected) return res.json({ success: true });
  try {
    await db.query('DELETE FROM cards WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Subir adjunto a una tarjeta
app.post('/api/cards/:id/attachments', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No se subió ningún archivo' });

  const isImage = /^image\//.test(req.file.mimetype);
  const relativePath = `/uploads/${req.file.filename}`;

  if (!db.isConnected) {
    return res.json({
      success: true,
      attachment: {
        id: 'att_' + Date.now(),
        name: req.file.originalname,
        size: req.file.size,
        type: req.file.mimetype,
        isImage,
        dataUrl: relativePath
      }
    });
  }

  try {
    const resAtt = await db.query(`
      INSERT INTO card_attachments (card_id, filename, file_size, mime_type, is_image, storage_path)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
    `, [req.params.id, req.file.originalname, req.file.size, req.file.mimetype, isImage, relativePath]);

    const att = resAtt.rows[0];
    res.json({
      success: true,
      attachment: {
        id: att.id,
        name: att.filename,
        size: att.file_size,
        type: att.mime_type,
        isImage: att.is_image,
        dataUrl: relativePath
      }
    });
  } catch (err) {
    console.error('Error saving attachment:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API REST: SUGERENCIAS Y MEJORAS CONTINUAS
// ==========================================
app.get('/api/improvements', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (!db.isConnected) {
    const fallbackPath = path.join(__dirname, 'improvements.json');
    if (fs.existsSync(fallbackPath)) {
      try {
        const data = JSON.parse(fs.readFileSync(fallbackPath, 'utf8'));
        return res.json({ success: true, source: 'standalone', data });
      } catch (e) {}
    }
    return res.json({ success: true, source: 'empty', data: [] });
  }

  try {
    const r = await db.query('SELECT * FROM improvements ORDER BY created_at DESC');
    res.json({ success: true, source: 'postgresql', data: r.rows });
  } catch (err) {
    console.error('Error fetching improvements:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/improvements', async (req, res) => {
  const { title, description, author_name, author_email } = req.body;
  if (!title || !description) {
    return res.status(400).json({ success: false, error: 'Título y detalle requeridos' });
  }

  if (!db.isConnected) {
    const fallbackPath = path.join(__dirname, 'improvements.json');
    let data = [];
    if (fs.existsSync(fallbackPath)) {
      try { data = JSON.parse(fs.readFileSync(fallbackPath, 'utf8')); } catch(e) {}
    }
    const item = {
      id: 'imp_' + Date.now(),
      title: title.trim(),
      description: description.trim(),
      author_name: (author_name || 'Operador').trim(),
      author_email: (author_email || '').trim(),
      status: 'propuesta',
      created_at: new Date().toISOString()
    };
    data.unshift(item);
    fs.writeFileSync(fallbackPath, JSON.stringify(data, null, 2), 'utf8');
    return res.json({ success: true, source: 'standalone', data: item });
  }

  try {
    const r = await db.query(
      `INSERT INTO improvements (title, description, author_name, author_email, status)
       VALUES ($1, $2, $3, $4, 'propuesta') RETURNING *`,
      [title.trim(), description.trim(), (author_name || 'Operador').trim(), (author_email || '').trim()]
    );
    res.json({ success: true, source: 'postgresql', data: r.rows[0] });
  } catch (err) {
    console.error('Error creating improvement:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/improvements/:id', async (req, res) => {
  const id = req.params.id;
  if (!db.isConnected) {
    const fallbackPath = path.join(__dirname, 'improvements.json');
    if (fs.existsSync(fallbackPath)) {
      try {
        let data = JSON.parse(fs.readFileSync(fallbackPath, 'utf8'));
        data = data.filter(i => i.id !== id);
        fs.writeFileSync(fallbackPath, JSON.stringify(data, null, 2), 'utf8');
      } catch(e) {}
    }
    return res.json({ success: true });
  }

  try {
    await db.query('DELETE FROM improvements WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting improvement:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// CONTROL DE ACCESO Y USUARIOS (AUTH & RBAC)
// ==========================================
const USERS_FALLBACK_FILE = path.join(__dirname, 'users.json');

function getFallbackUsers() {
  if (fs.existsSync(USERS_FALLBACK_FILE)) {
    try {
      const existing = JSON.parse(fs.readFileSync(USERS_FALLBACK_FILE, 'utf8'));
      if (Array.isArray(existing) && existing.length > 0) return existing;
    } catch(e) {}
  }
  const defaultUsers = [
    {
      id: 'u_compras_default',
      name: 'Encargado de Compras',
      email: 'compras@celltrex.com',
      password: 'compras2026',
      role: 'compras',
      proceso: 'TODOS',
      allowed_boards: ['*'],
      is_active: true,
      created_at: new Date().toISOString()
    },
    {
      id: 'u_deposito_default',
      name: 'Encargado de Depósito',
      email: 'deposito@celltrex.com',
      password: 'deposito2026',
      role: 'deposito',
      proceso: 'TODOS',
      allowed_boards: ['*'],
      is_active: true,
      created_at: new Date().toISOString()
    },
    {
      id: 'u_solicita_claro_default',
      name: 'Juan Solicitante (Claro)',
      email: 'solicitante@celltrex.com',
      password: 'solicita2026',
      role: 'solicitante',
      proceso: 'CLARO',
      allowed_boards: ['*'],
      is_active: true,
      created_at: new Date().toISOString()
    },
    {
      id: 'u_solicita_teco_default',
      name: 'Carlos Solicitante (Teco)',
      email: 'solicitante.teco@celltrex.com',
      password: 'solicita2026',
      role: 'solicitante',
      proceso: 'TECO',
      allowed_boards: ['*'],
      is_active: true,
      created_at: new Date().toISOString()
    },
    {
      id: 'u_admin_default',
      name: 'Administración Celltrex',
      email: 'administracion@celltrex.com',
      password: 'celltrex2026',
      role: 'admin',
      proceso: 'TODOS',
      allowed_boards: ['*'],
      is_active: true,
      created_at: new Date().toISOString()
    }
  ];
  fs.writeFileSync(USERS_FALLBACK_FILE, JSON.stringify(defaultUsers, null, 2), 'utf8');
  return defaultUsers;
}

function saveFallbackUsers(users) {
  fs.writeFileSync(USERS_FALLBACK_FILE, JSON.stringify(users, null, 2), 'utf8');
}

// 1. Iniciar sesión / Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ success: false, error: 'Email y contraseña requeridos' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanPass = String(password).trim();

  if (!db.isConnected) {
    const users = getFallbackUsers();
    const user = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user || user.password !== cleanPass) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
    }
    if (user.is_active === false) {
      return res.status(403).json({ success: false, error: 'Usuario deshabilitado. Contacte a la administración.' });
    }
    const safeUser = { ...user };
    delete safeUser.password;
    return res.json({ success: true, source: 'standalone', user: safeUser });
  }

  try {
    const r = await db.query(
      `SELECT id, name, email, password_hash, role, proceso, whatsapp, allowed_boards, is_active, created_at
       FROM users WHERE LOWER(email) = LOWER($1)`,
      [cleanEmail]
    );

    if (r.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
    }

    const u = r.rows[0];
    if (u.password_hash !== cleanPass) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
    }

    if (!u.is_active) {
      return res.status(403).json({ success: false, error: 'Usuario deshabilitado. Contacte a la administración.' });
    }

    const safeUser = {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      proceso: u.proceso || 'TODOS',
      whatsapp: u.whatsapp || '',
      allowed_boards: typeof u.allowed_boards === 'string' ? JSON.parse(u.allowed_boards) : (u.allowed_boards || ['*']),
      is_active: u.is_active,
      created_at: u.created_at
    };

    res.json({ success: true, source: 'postgresql', user: safeUser });
  } catch (err) {
    console.error('Error en /api/auth/login:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Obtener lista de usuarios
app.get('/api/users', async (req, res) => {
  if (!db.isConnected) {
    const users = getFallbackUsers();
    const safeUsers = users.map(u => {
      const copy = { ...u, whatsapp: u.whatsapp || '' };
      delete copy.password;
      return copy;
    });
    return res.json({ success: true, source: 'standalone', data: safeUsers });
  }

  try {
    const r = await db.query(
      `SELECT id, name, email, role, proceso, whatsapp, allowed_boards, is_active, created_at, updated_at
       FROM users ORDER BY created_at ASC`
    );
    const users = r.rows.map(u => ({
      ...u,
      whatsapp: u.whatsapp || '',
      allowed_boards: typeof u.allowed_boards === 'string' ? JSON.parse(u.allowed_boards) : (u.allowed_boards || ['*'])
    }));
    res.json({ success: true, source: 'postgresql', data: users });
  } catch (err) {
    console.error('Error en GET /api/users:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Crear usuario
app.post('/api/users', async (req, res) => {
  const { name, email, password, role, proceso, whatsapp, allowed_boards, is_active } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ success: false, error: 'Nombre, email y contraseña son obligatorios' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanPass = String(password).trim();
  const userRole = role || 'operator';
  const userProceso = (proceso || 'TODOS').toUpperCase();
  const userWhatsapp = whatsapp ? String(whatsapp).trim() : '';
  const boardsList = Array.isArray(allowed_boards) && allowed_boards.length > 0 ? allowed_boards : ['*'];
  const activeState = is_active !== false;

  if (!db.isConnected) {
    const users = getFallbackUsers();
    if (users.some(u => u.email.toLowerCase() === cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Ya existe un usuario registrado con este correo' });
    }
    const newUser = {
      id: 'u_' + Date.now(),
      name: name.trim(),
      email: cleanEmail,
      password: cleanPass,
      role: userRole,
      proceso: userProceso,
      whatsapp: userWhatsapp,
      allowed_boards: boardsList,
      is_active: activeState,
      created_at: new Date().toISOString()
    };
    users.push(newUser);
    saveFallbackUsers(users);
    const safe = { ...newUser };
    delete safe.password;
    return res.json({ success: true, source: 'standalone', data: safe });
  }

  try {
    const exists = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    if (exists.rows.length > 0) {
      return res.status(400).json({ success: false, error: 'Ya existe un usuario registrado con este correo' });
    }

    const r = await db.query(
      `INSERT INTO users (name, email, password_hash, role, allowed_boards, is_active, proceso, whatsapp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, name, email, role, proceso, whatsapp, allowed_boards, is_active, created_at`,
      [name.trim(), cleanEmail, cleanPass, userRole, JSON.stringify(boardsList), activeState, userProceso, userWhatsapp]
    );

    const created = r.rows[0];
    created.allowed_boards = typeof created.allowed_boards === 'string' ? JSON.parse(created.allowed_boards) : created.allowed_boards;
    res.json({ success: true, source: 'postgresql', data: created });
  } catch (err) {
    console.error('Error en POST /api/users:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Actualizar usuario
app.put('/api/users/:id', async (req, res) => {
  const { id } = req.params;
  const { name, email, password, role, proceso, whatsapp, allowed_boards, is_active } = req.body;

  const cleanEmail = email ? email.trim().toLowerCase() : null;
  const cleanWhatsapp = whatsapp !== undefined ? String(whatsapp).trim() : null;
  const boardsList = Array.isArray(allowed_boards) && allowed_boards.length > 0 ? allowed_boards : ['*'];

  if (!db.isConnected) {
    let users = getFallbackUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Usuario no encontrado' });

    if (name) users[idx].name = name.trim();
    if (cleanEmail) users[idx].email = cleanEmail;
    if (password && String(password).trim()) users[idx].password = String(password).trim();
    if (role) users[idx].role = role;
    if (proceso) users[idx].proceso = proceso.toUpperCase();
    if (whatsapp !== undefined) users[idx].whatsapp = cleanWhatsapp;
    if (allowed_boards !== undefined) users[idx].allowed_boards = boardsList;
    if (is_active !== undefined) users[idx].is_active = !!is_active;

    saveFallbackUsers(users);
    const safe = { ...users[idx] };
    delete safe.password;
    return res.json({ success: true, source: 'standalone', data: safe });
  }

  try {
    if (password && String(password).trim()) {
      const r = await db.query(
        `UPDATE users
         SET name = COALESCE($1, name),
             email = COALESCE($2, email),
             password_hash = $3,
             role = COALESCE($4, role),
             allowed_boards = COALESCE($5, allowed_boards),
             is_active = COALESCE($6, is_active),
             proceso = COALESCE($8, proceso),
             whatsapp = COALESCE($9, whatsapp),
             updated_at = NOW()
         WHERE id = $7
         RETURNING id, name, email, role, proceso, whatsapp, allowed_boards, is_active, created_at, updated_at`,
        [name ? name.trim() : null, cleanEmail, String(password).trim(), role || null, JSON.stringify(boardsList), is_active !== undefined ? is_active : null, id, proceso ? proceso.toUpperCase() : null, cleanWhatsapp]
      );
      if (r.rows.length === 0) return res.status(404).json({ success: false, error: 'Usuario no encontrado' });
      const updated = r.rows[0];
      updated.allowed_boards = typeof updated.allowed_boards === 'string' ? JSON.parse(updated.allowed_boards) : updated.allowed_boards;
      return res.json({ success: true, source: 'postgresql', data: updated });
    } else {
      const r = await db.query(
        `UPDATE users
         SET name = COALESCE($1, name),
             email = COALESCE($2, email),
             role = COALESCE($3, role),
             allowed_boards = COALESCE($4, allowed_boards),
             is_active = COALESCE($5, is_active),
             proceso = COALESCE($7, proceso),
             whatsapp = COALESCE($8, whatsapp),
             updated_at = NOW()
         WHERE id = $6
         RETURNING id, name, email, role, proceso, whatsapp, allowed_boards, is_active, created_at, updated_at`,
        [name ? name.trim() : null, cleanEmail, role || null, JSON.stringify(boardsList), is_active !== undefined ? is_active : null, id, proceso ? proceso.toUpperCase() : null, cleanWhatsapp]
      );
      if (r.rows.length === 0) return res.status(404).json({ success: false, error: 'Usuario no encontrado' });
      const updated = r.rows[0];
      updated.allowed_boards = typeof updated.allowed_boards === 'string' ? JSON.parse(updated.allowed_boards) : updated.allowed_boards;
      return res.json({ success: true, source: 'postgresql', data: updated });
    }
  } catch (err) {
    console.error('Error en PUT /api/users/:id:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Eliminar usuario
app.delete('/api/users/:id', async (req, res) => {
  const { id } = req.params;

  if (!db.isConnected) {
    let users = getFallbackUsers();
    const u = users.find(x => x.id === id);
    if (u && u.email === 'administracion@celltrex.com') {
      return res.status(400).json({ success: false, error: 'No se puede eliminar el usuario administrador principal' });
    }
    users = users.filter(x => x.id !== id);
    saveFallbackUsers(users);
    return res.json({ success: true, source: 'standalone' });
  }

  try {
    const check = await db.query('SELECT email FROM users WHERE id = $1', [id]);
    if (check.rows.length > 0 && check.rows[0].email === 'administracion@celltrex.com') {
      return res.status(400).json({ success: false, error: 'No se puede eliminar el usuario administrador principal' });
    }

    await db.query('DELETE FROM users WHERE id = $1', [id]);
    res.json({ success: true, source: 'postgresql' });
  } catch (err) {
    console.error('Error en DELETE /api/users/:id:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Iniciar servidor
app.listen(PORT, async () => {
  console.log(`\n🚀 Servidor Celltrex S.A. en ejecución en: http://localhost:${PORT}`);
  await db.initDatabase();
});
