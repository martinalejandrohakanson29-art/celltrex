const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const net = require('net');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;

let pool = null;
let isConnected = false;
let embeddedPostgresInstance = null;

async function ensureLocalPostgres(port = 5432) {
  const isPortInUse = await new Promise(resolve => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      resolve(false);
    });
    socket.connect(port, '127.0.0.1');
  });

  if (isPortInUse) {
    console.log(`ℹ️  [DB] Detectado servicio PostgreSQL activo en 127.0.0.1:${port}.`);
    return;
  }

  console.log(`🚀 [DB] Iniciando motor PostgreSQL local en puerto ${port}...`);
  try {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const dbDir = path.join(__dirname, '.pgdata');
    embeddedPostgresInstance = new EmbeddedPostgres({
      databaseDir: dbDir,
      port,
      user: 'postgres',
      password: 'password',
      persistent: true
    });

    if (!fs.existsSync(dbDir)) {
      console.log('📦 [DB] Inicializando cluster de base de datos local...');
      await embeddedPostgresInstance.initialise();
    }

    await embeddedPostgresInstance.start();
    console.log('✅ [DB] Motor PostgreSQL local iniciado correctamente.');

    // Asegurar que la base de datos celltrex exista
    try {
      const rootClient = await embeddedPostgresInstance.getPgClient();
      await rootClient.connect();
      try {
        await rootClient.query('CREATE DATABASE celltrex;');
      } catch (e) {
        // Ya existe
      }
      await rootClient.end();
    } catch (e) {}

    const cleanup = async () => {
      if (embeddedPostgresInstance) {
        try {
          await embeddedPostgresInstance.stop();
        } catch (e) {}
        embeddedPostgresInstance = null;
      }
    };

    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
  } catch (err) {
    console.warn('⚠️  [DB] No se pudo iniciar PostgreSQL embebido:', err ? (err.message || String(err)) : 'Fallo de dependencias nativas');
  }
}

if (connectionString) {
  pool = new Pool({
    connectionString,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
  });
} else if (process.env.PGHOST) {
  pool = new Pool({
    host: process.env.PGHOST,
    port: process.env.PGPORT || 5432,
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'celltrex'
  });
}

async function query(text, params) {
  if (!pool) return null;
  return pool.query(text, params);
}

async function initDatabase() {
  const isLocal = connectionString && (connectionString.includes('localhost') || connectionString.includes('127.0.0.1'));
  if (isLocal) {
    await ensureLocalPostgres(5432);
    pool = new Pool({
      connectionString,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
    });
  }

  if (!pool) {
    console.log('ℹ️  [DB] No se detectó DATABASE_URL. Operando en modo standalone (fallback JSON).');
    return false;
  }

  let client;
  try {
    client = await pool.connect();
    console.log('✅ [DB] Conexión establecida con PostgreSQL.');
    isConnected = true;

    // 1. Ejecutar schema.sql si es necesario
    const schemaPath = path.join(__dirname, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await client.query(schemaSql);
      console.log('✅ [DB] Esquema DDL sincronizado en PostgreSQL.');
    }

    // 2. Verificar si hay tableros cargados, si está vacío cargar seed
    const resBoards = await client.query('SELECT COUNT(*) FROM boards');
    const boardCount = parseInt(resBoards.rows[0].count, 10);

    if (boardCount === 0) {
      console.log('🌱 [DB] Base de datos vacía. Iniciando carga automática de datos desde celltrex_dataset.json...');
      const datasetPath = path.join(__dirname, 'celltrex_dataset.json');
      if (fs.existsSync(datasetPath)) {
        const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));

        // Crear Workspace principal
        const resWs = await client.query(
          "INSERT INTO workspaces (name, description) VALUES ('Celltrex Operaciones', 'Workspace principal de Celltrex S.A.') RETURNING id"
        );
        const wsId = resWs.rows[0].id;

        for (const b of dataset) {
          const resB = await client.query(
            "INSERT INTO boards (workspace_id, name, board_key, emoji, is_custom, form_config) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            [wsId, b.name, b.key || ('b_' + b.id), b.emoji || '📋', false, JSON.stringify(b.formConfig || [])]
          );
          const boardDbId = resB.rows[0].id;

          // Mapear listas
          const listMap = new Map();
          for (const [idx, l] of b.lists.entries()) {
            const resL = await client.query(
              "INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id",
              [boardDbId, l.name, l.pos || ((idx + 1) * 1000)]
            );
            listMap.set(l.id, resL.rows[0].id);
          }

          // Mapear labels
          const labelMap = new Map();
          for (const lbl of (b.labels || [])) {
            const resLbl = await client.query(
              "INSERT INTO labels (board_id, name, color) VALUES ($1, $2, $3) RETURNING id",
              [boardDbId, lbl.name, lbl.color || 'blue_dark']
            );
            labelMap.set(lbl.name, resLbl.rows[0].id);
          }

          // Mapear sitios
          const siteMap = new Map();
          for (const st of (b.sitios || [])) {
            const resSt = await client.query(
              "INSERT INTO sites (board_id, name, color) VALUES ($1, $2, $3) RETURNING id",
              [boardDbId, st.name, st.color || 'orange']
            );
            siteMap.set(st.name, resSt.rows[0].id);
          }

          // Insertar tarjetas
          for (const [cIdx, c] of (b.cards || []).entries()) {
            const targetListDbId = listMap.get(c.idList) || Array.from(listMap.values())[0];
            if (!targetListDbId) continue;

            const t = c.transferData || {};
            const resCard = await client.query(
              `INSERT INTO cards (
                list_id, title, description, position, is_paid,
                transfer_titular, transfer_cuit, transfer_cbu, transfer_monto_ars,
                transfer_fecha_desde, transfer_fecha_hasta, transfer_dias_reservados,
                due_date, custom_data
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
              [
                targetListDbId,
                c.name,
                c.desc || '',
                (cIdx + 1) * 1000,
                !!c.isPaid,
                t.titular || null,
                t.cuit || null,
                t.cbu || null,
                t.monto_ars ? Number(t.monto_ars) : null,
                t.fecha_desde || null,
                t.fecha_hasta || null,
                t.dias_reservados ? parseInt(t.dias_reservados, 10) : null,
                t.vencimiento || c.due || null,
                JSON.stringify(c.customFields || {})
              ]
            );
            const cardDbId = resCard.rows[0].id;

            // Relacionar labels
            for (const lbl of (c.labels || [])) {
              const lblDbId = labelMap.get(lbl.name);
              if (lblDbId) {
                await client.query("INSERT INTO card_labels (card_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [cardDbId, lblDbId]);
              }
            }

            // Relacionar sitios
            for (const st of (c.sitios || [])) {
              const siteDbId = siteMap.get(st.name);
              if (siteDbId) {
                await client.query("INSERT INTO card_sites (card_id, site_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [cardDbId, siteDbId]);
              }
            }
          }
        }
        console.log('✅ [DB] Carga inicial de tableros y tarjetas completada con éxito.');
      }
    }

    // 3. Reclasificación automática de etiquetas a sitios en Postgres si quedaron de versiones previas
    try {
      const siteKeywords = [
        'mendoza', 'córdoba', 'cordoba', 'hotel', 'apart', 'deposito', 'depósito',
        'saliquelo', 'salta', 'tucuman', 'catamarca', 'san juan', 'plottier',
        'bahía blanca', 'bahia blanca', 'pichanal', 'cruz alta', 'rio cuarto',
        'rioja', 'jujuy', 'neuquen', 'neuquén', 'santa victoria',
        'ypf', 'garage', 'village', 'central office', 'peatonal', 'godoy cruz',
        'estudios medicos', 'estudios médicos', 'estudio medico', 'piso 2', 'piso 1',
        'bañado', 'aeropuerto', 'shopping', 'terminal', 'mar del plata', 'mdp'
      ];
      const resLabels = await client.query('SELECT * FROM labels');
      for (const lbl of resLabels.rows) {
        const n = (lbl.name || '').toLowerCase();
        const isS = /^[a-z]\d{2}-[a-z]\d+/i.test(n) || /^(sf|jc|ks|bb|ba|nq|me|bm)\d+/i.test(n) || /\b(cac|clc)\b/i.test(n) || siteKeywords.some(kw => n.includes(kw));
        if (isS) {
          const resSite = await client.query('SELECT id FROM sites WHERE board_id = $1 AND LOWER(name) = LOWER($2)', [lbl.board_id, lbl.name]);
          let siteId = resSite.rows[0] ? resSite.rows[0].id : null;
          if (!siteId) {
            const insSite = await client.query('INSERT INTO sites (board_id, name, color) VALUES ($1, $2, $3) RETURNING id', [lbl.board_id, lbl.name, lbl.color || 'orange']);
            siteId = insSite.rows[0].id;
          }
          const resCards = await client.query('SELECT card_id FROM card_labels WHERE label_id = $1', [lbl.id]);
          for (const c of resCards.rows) {
            await client.query('INSERT INTO card_sites (card_id, site_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [c.card_id, siteId]);
          }
          await client.query('DELETE FROM card_labels WHERE label_id = $1', [lbl.id]);
          await client.query('DELETE FROM labels WHERE id = $1', [lbl.id]);
        }
      }
    } catch(errMigr) {
      console.log('ℹ️ [DB] Nota migracion labels a sitios:', errMigr.message);
    }

    // 3. Asegurar usuarios por defecto (Admin y Encargado de Depósito)
    try {
      const resAdmin = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', ['administracion@celltrex.com']);
      if (resAdmin.rows.length === 0) {
        await client.query(
          `INSERT INTO users (name, email, password_hash, role, proceso, allowed_boards, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          ['Administración Celltrex', 'administracion@celltrex.com', 'celltrex2026', 'admin', 'TODOS', JSON.stringify(['*']), true]
        );
        console.log('👤 [DB] Usuario administrador por defecto creado: administracion@celltrex.com');
      }

      const resDep = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', ['deposito@celltrex.com']);
      if (resDep.rows.length === 0) {
        await client.query(
          `INSERT INTO users (name, email, password_hash, role, proceso, allowed_boards, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          ['Encargado de Depósito', 'deposito@celltrex.com', 'deposito2026', 'deposito', 'TODOS', JSON.stringify(['*']), true]
        );
        console.log('🏭 [DB] Usuario Encargado de Depósito creado: deposito@celltrex.com');
      }
    } catch(errUser) {
      console.log('ℹ️ [DB] Nota verificación usuarios por defecto:', errUser.message);
    }

    return true;
  } catch (err) {
    console.error('❌ [DB] Error al inicializar PostgreSQL:', err ? (err.message || String(err)) : err);
    isConnected = false;
    pool = null;
    console.log('ℹ️  [DB] Cambiando automáticamente a modo Standalone / JSON.');
    return false;
  } finally {
    if (client) client.release();
  }
}

module.exports = {
  query,
  initDatabase,
  get isConnected() {
    return isConnected;
  }
};
