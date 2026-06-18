require('dotenv').config();
const express  = require('express');
const mysql    = require('mysql2/promise');
const cors     = require('cors');
const path     = require('path');
const jwt      = require('jsonwebtoken');
const bcrypt   = require('bcryptjs');
const { Pool } = require('pg');

const app = express();
app.use(express.json());
app.use(cors());
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 50010;
const DEFAULT_ITEM_PRICE = parsePositiveNumber(process.env.ENERGY_DRINK_PRICE, 5);
const DEFAULT_MONTHLY_GOAL_AMOUNT = Number.parseFloat(process.env.DEFAULT_MONTHLY_GOAL || '150');
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? 'test-secret' : undefined);

const AUTH_DB = {
  host:     process.env.AUTH_DB_HOST || process.env.PGHOST || '127.0.0.1',
  port:     parseInt(process.env.AUTH_DB_PORT || process.env.PGPORT || '5432'),
  user:     process.env.AUTH_DB_USER || process.env.PGUSER,
  password: process.env.AUTH_DB_PASS || process.env.PGPASSWORD,
  database: process.env.AUTH_DB_NAME || process.env.PGDATABASE,
};

function assertRuntimeConfig() {
  const missing = [];
  if (!JWT_SECRET) missing.push('JWT_SECRET');
  const requiredAuthEnv = {
    user: 'AUTH_DB_USER',
    password: 'AUTH_DB_PASS',
    database: 'AUTH_DB_NAME',
  };
  for (const [key, envName] of Object.entries(requiredAuthEnv)) {
    if (!AUTH_DB[key]) missing.push(envName);
  }
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

// MySQL challenge data
const mysql_pool = mysql.createPool({
  host:            process.env.DB_HOST || '127.0.0.1',
  port:            parseInt(process.env.DB_PORT || '3306'),
  user:            process.env.DB_USER || 'root',
  password:        process.env.DB_PASS,
  database:        process.env.DB_NAME || 'energy_challenge',
  waitForConnections: true,
  connectionLimit: 5,
  timezone:        '-03:00',
  charset:         'utf8mb4',
});

// Ensure utf8mb4 for every new pooled connection.
mysql_pool.on('connection', conn => {
  conn.query("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
});

// PostgreSQL auth database
const pg_pool = new Pool(AUTH_DB);

function todayBR() {
  const br = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  return `${br.getFullYear()}-${p2(br.getMonth()+1)}-${p2(br.getDate())}`;
}
function mesBR() {
  const br = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  return `${br.getFullYear()}-${p2(br.getMonth()+1)}`;
}
const p2 = n => String(n).padStart(2, '0');

const USED_ITEM_COLUMN = 'used_item';
const DEFAULT_LANGUAGE = 'en';
const SUPPORTED_LANGS = ['en', 'pt'];
let recordColumnPromise;
let settingsTablePromise;

function parsePositiveNumber(value, fallback) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function quoteMysqlIdentifier(value) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) {
    throw new Error(`Invalid MySQL identifier: ${value}`);
  }
  return `\`${value}\``;
}

function normalizeLanguage(value, fallback = DEFAULT_LANGUAGE) {
  return SUPPORTED_LANGS.includes(value) ? value : fallback;
}

async function resolveUsedItemColumn() {
  if (!recordColumnPromise) {
    recordColumnPromise = (async () => {
      const [rows] = await mysql_pool.query(`
        SELECT COLUMN_NAME, COLUMN_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registros'
      `);
      const columns = new Set(rows.map(row => row.COLUMN_NAME));
      if (columns.has(USED_ITEM_COLUMN)) return USED_ITEM_COLUMN;
      const genericLegacyColumn = rows.find(row =>
        /^tomou_/i.test(row.COLUMN_NAME) && /^tinyint/i.test(row.COLUMN_TYPE || '')
      );
      if (genericLegacyColumn) return genericLegacyColumn.COLUMN_NAME;
      return USED_ITEM_COLUMN;
    })();
  }
  return recordColumnPromise;
}

async function ensureSettingsTable() {
  if (!settingsTablePromise) {
    settingsTablePromise = (async () => {
      await mysql_pool.query(`
        CREATE TABLE IF NOT EXISTS user_settings (
          user_id VARCHAR(64) NOT NULL PRIMARY KEY,
          item_price DECIMAL(10,2) NOT NULL,
          language VARCHAR(8) NOT NULL DEFAULT 'en',
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
      `);
      const [columns] = await mysql_pool.query(`
        SELECT COLUMN_NAME
        , DATA_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_settings'
      `);
      const userIdColumn = columns.find(row => row.COLUMN_NAME === 'user_id');
      if (userIdColumn && !['char', 'varchar'].includes(String(userIdColumn.DATA_TYPE).toLowerCase())) {
        try {
          await mysql_pool.query('ALTER TABLE user_settings MODIFY COLUMN user_id VARCHAR(64) NOT NULL');
        } catch (err) {
          console.warn('User settings cannot store UUID user IDs:', err.message);
        }
      }
      let hasLanguage = columns.some(row => row.COLUMN_NAME === 'language');
      if (!hasLanguage) {
        try {
          await mysql_pool.query("ALTER TABLE user_settings ADD COLUMN language VARCHAR(8) NOT NULL DEFAULT 'en'");
          hasLanguage = true;
        } catch (err) {
          console.warn('Language settings are unavailable:', err.message);
        }
      }
      return { hasLanguage };
    })().catch(err => {
      settingsTablePromise = null;
      throw err;
    });
  }
  return settingsTablePromise;
}

async function getUserSettings(userId) {
  try {
    const schema = await ensureSettingsTable();
    const fields = schema.hasLanguage ? 'item_price, language' : 'item_price';
    const [rows] = await mysql_pool.query(
      `SELECT ${fields} FROM user_settings WHERE user_id=? LIMIT 1`,
      [userId]
    );
    if (rows.length) {
      return {
        itemPrice: parsePositiveNumber(rows[0].item_price, DEFAULT_ITEM_PRICE),
        language: schema.hasLanguage ? normalizeLanguage(rows[0].language) : DEFAULT_LANGUAGE,
      };
    }
    if (schema.hasLanguage) {
      await mysql_pool.query(
        'INSERT INTO user_settings (user_id, item_price, language) VALUES (?, ?, ?)',
        [userId, DEFAULT_ITEM_PRICE, DEFAULT_LANGUAGE]
      );
    } else {
      await mysql_pool.query(
        'INSERT INTO user_settings (user_id, item_price) VALUES (?, ?)',
        [userId, DEFAULT_ITEM_PRICE]
      );
    }
  } catch (err) {
    console.warn('Using default item price because user settings are unavailable:', err.message);
  }
  return { itemPrice: DEFAULT_ITEM_PRICE, language: DEFAULT_LANGUAGE };
}

async function saveUserSettings(userId, settings) {
  const hasItemPrice = Object.prototype.hasOwnProperty.call(settings, 'item_price') ||
    Object.prototype.hasOwnProperty.call(settings, 'itemPrice');
  const hasLanguage = Object.prototype.hasOwnProperty.call(settings, 'language');
  if (!hasItemPrice && !hasLanguage) return getUserSettings(userId);

  const current = await getUserSettings(userId);
  const itemPrice = hasItemPrice
    ? parsePositiveNumber(settings.item_price ?? settings.itemPrice, 0)
    : current.itemPrice;
  if (hasItemPrice && !itemPrice) {
    const err = new Error('Item price must be a positive number');
    err.statusCode = 400;
    throw err;
  }

  const language = hasLanguage ? normalizeLanguage(settings.language, null) : current.language;
  if (hasLanguage && !language) {
    const err = new Error('Language must be one of: en, pt');
    err.statusCode = 400;
    throw err;
  }

  const schema = await ensureSettingsTable();
  if (schema.hasLanguage) {
    await mysql_pool.query(`
      INSERT INTO user_settings (user_id, item_price, language)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        item_price = VALUES(item_price),
        language = VALUES(language)
    `, [userId, itemPrice, language]);
  } else {
    await mysql_pool.query(`
      INSERT INTO user_settings (user_id, item_price)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE item_price = VALUES(item_price)
    `, [userId, itemPrice]);
  }
  return { itemPrice, language };
}

function registrosSelectList(usedItemColumn) {
  return `id, user_id, data, ${quoteMysqlIdentifier(usedItemColumn)} AS used_item, quantidade, economizado, created_at, updated_at`;
}

function isValidISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// ─── Auth middleware ────────────────────────────────────────────
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ─── POST /api/login ────────────────────────────────────────────
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  try {
    const { rows } = await pg_pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1 LIMIT 1',
      [email.trim().toLowerCase()]
    );
    if (!rows.length) return res.status(401).json({ error: 'Invalid email or password' });
    const user  = rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid email or password' });
    const token = jwt.sign({ id: user.id, name: user.name, email: user.email }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, name: user.name });
  } catch (e) {
    console.error('Login error:', e.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/today ─────────────────────────────────────────────
app.get('/api/today', auth, async (req, res) => {
  try {
    const usedItemColumn = await resolveUsedItemColumn();
    const [rows] = await mysql_pool.query(
      `SELECT ${registrosSelectList(usedItemColumn)} FROM registros WHERE user_id=? AND data=?`,
      [req.user.id, todayBR()]
    );
    res.json(rows[0] || null);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── GET /api/settings ──────────────────────────────────────────
app.get('/api/settings', auth, async (req, res) => {
  try {
    res.json(await getUserSettings(req.user.id));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── PUT /api/settings ──────────────────────────────────────────
app.put('/api/settings', auth, async (req, res) => {
  try {
    res.json(await saveUserSettings(req.user.id, req.body || {}));
  } catch (e) { res.status(e.statusCode || 500).json({ error: e.message }); }
});

// ─── POST /api/registros ────────────────────────────────────────
app.post('/api/registros', auth, async (req, res) => {
  try {
    const uid = req.user.id;
    const usedItemColumn = await resolveUsedItemColumn();
    const usedItemSql = quoteMysqlIdentifier(usedItemColumn);
    const settings = await getUserSettings(uid);
    const { used_item, quantidade } = req.body;
    const data        = req.body.data || todayBR();
    if (!isValidISODate(data)) return res.status(400).json({ error: 'Invalid date' });
    if (data > todayBR()) return res.status(400).json({ error: 'Future dates cannot be registered' });
    const economizado = used_item ? 0.00 : settings.itemPrice;
    const qty         = used_item ? (parseInt(quantidade) || 1) : 0;
    await mysql_pool.query(`
      INSERT INTO registros (user_id, data, ${usedItemSql}, quantidade, economizado)
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        ${usedItemSql} = VALUES(${usedItemSql}),
        quantidade    = VALUES(quantidade),
        economizado   = VALUES(economizado),
        updated_at    = NOW()
    `, [uid, data, used_item ? 1 : 0, qty, economizado]);
    const [rows] = await mysql_pool.query(
      `SELECT ${registrosSelectList(usedItemColumn)} FROM registros WHERE user_id=? AND data=?`,
      [uid, data]
    );
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── GET /api/registros ─────────────────────────────────────────
app.get('/api/registros', auth, async (req, res) => {
  try {
    const uid = req.user.id;
    const { mes } = req.query;
    const usedItemColumn = await resolveUsedItemColumn();
    const selectList = registrosSelectList(usedItemColumn);
    let rows;
    if (mes) {
      [rows] = await mysql_pool.query(
        `SELECT ${selectList} FROM registros WHERE user_id=? AND DATE_FORMAT(data,'%Y-%m')=? ORDER BY data DESC`,
        [uid, mes]
      );
    } else {
      [rows] = await mysql_pool.query(
        `SELECT ${selectList} FROM registros WHERE user_id=? ORDER BY data DESC`,
        [uid]
      );
    }
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── GET /api/stats ─────────────────────────────────────────────
app.get('/api/stats', auth, async (req, res) => {
  try {
    const uid = req.user.id;
    const usedItemColumn = await resolveUsedItemColumn();
    const settings = await getUserSettings(uid);
    const [registros] = await mysql_pool.query(
      `SELECT ${registrosSelectList(usedItemColumn)} FROM registros WHERE user_id=? ORDER BY data DESC`,
      [uid]
    );
    const totalEconomizado = registros.reduce((s, r) => s + parseFloat(r.economizado), 0);
    const daysWithoutItem  = registros.filter(r => !r.used_item).length;
    const totalItems       = registros.reduce((s, r) => s + (parseInt(r.quantidade) || 0), 0);

    let sequenciaAtual = 0;
    for (const r of registros) {
      if (!r.used_item) sequenciaAtual++;
      else break;
    }
    let melhorSequencia = 0, seq = 0;
    for (const r of [...registros].reverse()) {
      if (!r.used_item) { seq++; melhorSequencia = Math.max(melhorSequencia, seq); }
      else seq = 0;
    }
    const mes = mesBR();
    const [mesRows] = await mysql_pool.query(
      "SELECT COALESCE(SUM(economizado),0) AS total FROM registros WHERE user_id=? AND DATE_FORMAT(data,'%Y-%m')=?",
      [uid, mes]
    );
    const [goalRows] = await mysql_pool.query(
      'SELECT valor_alvo FROM metas WHERE user_id=? AND concluida=0 ORDER BY created_at LIMIT 1',
      [uid]
    );
    const economizadoMes = parseFloat(mesRows[0].total);
    const metaMensal = goalRows.length
      ? parsePositiveNumber(goalRows[0].valor_alvo, DEFAULT_MONTHLY_GOAL_AMOUNT)
      : DEFAULT_MONTHLY_GOAL_AMOUNT;
    res.json({ totalEconomizado, daysWithoutItem, totalItems, sequenciaAtual, melhorSequencia, economizadoMes, metaMensal, itemPrice: settings.itemPrice });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── GET /api/metas ─────────────────────────────────────────────
app.get('/api/metas', auth, async (req, res) => {
  try {
    const [rows] = await mysql_pool.query(
      'SELECT * FROM metas WHERE user_id=? ORDER BY concluida, created_at', [req.user.id]
    );
    // Create a default monthly goal for first-time users.
    if (!rows.length) {
      await mysql_pool.query(
        "INSERT INTO metas (user_id, nome, descricao, valor_alvo, icone, mensal) VALUES (?,?,?,?,?,1)",
        [req.user.id, 'Monthly goal', 'Default Energy Challenge monthly goal', DEFAULT_MONTHLY_GOAL_AMOUNT, '🎯']
      );
      const [newRows] = await mysql_pool.query(
        'SELECT * FROM metas WHERE user_id=? ORDER BY created_at', [req.user.id]
      );
      return res.json(newRows);
    }
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── POST /api/metas ────────────────────────────────────────────
app.post('/api/metas', auth, async (req, res) => {
  try {
    const { nome, descricao, valor_alvo, icone } = req.body;
    const [result] = await mysql_pool.query(
      'INSERT INTO metas (user_id, nome, descricao, valor_alvo, icone, mensal) VALUES (?,?,?,?,?,1)',
      [req.user.id, nome, descricao || null, valor_alvo, icone || '🎯']
    );
    const [rows] = await mysql_pool.query('SELECT * FROM metas WHERE id=?', [result.insertId]);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── PUT /api/metas/:id ─────────────────────────────────────────
app.put('/api/metas/:id', auth, async (req, res) => {
  try {
    const { nome, descricao, valor_alvo, icone, concluida } = req.body;
    await mysql_pool.query(
      'UPDATE metas SET nome=?, descricao=?, valor_alvo=?, icone=?, concluida=? WHERE id=? AND user_id=?',
      [nome, descricao || null, valor_alvo, icone || '🎯', concluida ? 1 : 0, req.params.id, req.user.id]
    );
    const [rows] = await mysql_pool.query('SELECT * FROM metas WHERE id=?', [req.params.id]);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── DELETE /api/metas/:id ──────────────────────────────────────
app.delete('/api/metas/:id', auth, async (req, res) => {
  try {
    await mysql_pool.query('DELETE FROM metas WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── SPA fallback ───────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function startServer() {
  assertRuntimeConfig();
  return app.listen(PORT, '0.0.0.0', () => console.log(`Energy Challenge listening on port ${PORT}`));
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
  todayBR,
  mesBR,
  isValidISODate,
  assertRuntimeConfig,
};
