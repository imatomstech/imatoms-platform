/**
 * iMATOMs Platform — Backend API Server v3.0
 * TKO · TECHNOLOGY — Towards Sustainable Organization
 * Node.js + Express + PostgreSQL + JWT
 */

require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const rateLimit   = require('express-rate-limit');
const { Pool }    = require('pg');
const bcrypt      = require('bcrypt');
const jwt         = require('jsonwebtoken');
const { v4: uuid } = require('uuid');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── DATABASE ──────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => console.error('DB Pool Error:', err));

// ── MIDDLEWARE ────────────────────────────────────────────────
app.use(helmet({ crossOriginEmbedderPolicy: false }));
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

// Rate limit — 200 requests per 15 min per IP
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { error: 'Too many requests, please try again later.' },
}));

// ── HELPERS ───────────────────────────────────────────────────
const JWT_SECRET         = process.env.JWT_SECRET || 'CHANGE_ME_IN_PRODUCTION';
const JWT_EXPIRES        = process.env.JWT_EXPIRES || '8h';
const REFRESH_EXPIRES_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role, building_id: user.building_id, modules: user.modules },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(auth.slice(7), JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

// Audit log helper
async function audit(userId, action, table, recordId, oldData, newData, ip) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_data, new_data, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [userId, action, table, recordId, oldData ? JSON.stringify(oldData) : null,
       newData ? JSON.stringify(newData) : null, ip]
    );
  } catch (e) { console.error('Audit error:', e.message); }
}

// ── HEALTH CHECK ──────────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', version: '3.0', time: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'db_error' });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH ROUTES
// ══════════════════════════════════════════════════════════════

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

  try {
    const { rows } = await pool.query(
      `SELECT * FROM users WHERE (username=$1 OR email=$1) AND status='approved'`,
      [username]
    );
    if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    // Update last login
    await pool.query('UPDATE users SET last_login=NOW() WHERE id=$1', [user.id]);

    const token = signToken(user);

    // Refresh token
    const refreshToken = uuid();
    await pool.query(
      `INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1,$2,$3)`,
      [user.id, refreshToken, new Date(Date.now() + REFRESH_EXPIRES_MS)]
    );

    await audit(user.id, 'LOGIN', 'users', user.id, null, { username: user.username }, req.ip);

    const { password_hash, ...safeUser } = user;
    res.json({ token, refresh_token: refreshToken, user: safeUser });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/refresh
app.post('/api/auth/refresh', async (req, res) => {
  const { refresh_token } = req.body;
  if (!refresh_token) return res.status(400).json({ error: 'Refresh token required' });

  try {
    const { rows } = await pool.query(
      `SELECT rt.*, u.* FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token=$1 AND rt.expires_at > NOW() AND u.status='approved'`,
      [refresh_token]
    );
    if (!rows.length) return res.status(401).json({ error: 'Invalid or expired refresh token' });

    const user = rows[0];
    const token = signToken(user);
    res.json({ token });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/logout
app.post('/api/auth/logout', authMiddleware, async (req, res) => {
  const { refresh_token } = req.body;
  if (refresh_token) await pool.query('DELETE FROM refresh_tokens WHERE token=$1', [refresh_token]);
  await audit(req.user.id, 'LOGOUT', 'users', req.user.id, null, null, req.ip);
  res.json({ message: 'Logged out' });
});

// POST /api/auth/register
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password, full_name, position, building_id, business_group, department } = req.body;
  if (!username || !email || !password || !full_name) {
    return res.status(400).json({ error: 'Required fields missing' });
  }
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

  try {
    const exists = await pool.query('SELECT id FROM users WHERE username=$1 OR email=$2', [username, email]);
    if (exists.rows.length) return res.status(409).json({ error: 'Username or email already exists' });

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO users (username, email, password_hash, full_name, position, building_id, business_group, department, role, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'viewer','pending') RETURNING id, username, email, full_name, role, status`,
      [username, email, hash, full_name, position, building_id || null, business_group, department]
    );
    res.status(201).json({ message: 'Registration submitted, pending approval', user: rows[0] });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/auth/me
app.get('/api/auth/me', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, email, full_name, position, role, building_id, business_group, department, modules, avatar_url, status, last_login
       FROM users WHERE id=$1`, [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ══════════════════════════════════════════════════════════════
// BUILDINGS
// ══════════════════════════════════════════════════════════════

app.get('/api/buildings', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT * FROM buildings WHERE status='active' ORDER BY name`);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/buildings/:id', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM buildings WHERE id=$1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// USERS (Admin Management)
// ══════════════════════════════════════════════════════════════

app.get('/api/users', authMiddleware, requireRole('superadmin','admin','manager'), async (req, res) => {
  try {
    const bid = req.user.role === 'superadmin' ? null : req.user.building_id;
    const query = bid
      ? `SELECT id,username,email,full_name,position,role,building_id,status,modules,last_login,created_at FROM users WHERE building_id=$1 ORDER BY full_name`
      : `SELECT id,username,email,full_name,position,role,building_id,status,modules,last_login,created_at FROM users ORDER BY full_name`;
    const { rows } = await pool.query(query, bid ? [bid] : []);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// Lightweight technician picker for the Work Request "Accept" flow — any
// authenticated user in the building can see who's free (no active WO) vs
// busy, without needing the full user-management permissions /api/users
// requires. `busy` = has a work order currently in_progress/inprogress/arrived.
app.get('/api/technicians', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.full_name, u.role,
              COUNT(wo.id) FILTER (WHERE wo.status IN ('in_progress','inprogress','arrived')) AS active_wo
       FROM users u
       LEFT JOIN work_orders wo ON wo.building_id = u.building_id
         AND wo.status IN ('in_progress','inprogress','arrived')
         AND (wo.assigned_to = u.id OR wo.assigned_name_text = u.full_name)
       WHERE u.building_id = $1 AND u.status = 'approved'
       GROUP BY u.id, u.full_name, u.role
       ORDER BY u.full_name`,
      [req.user.building_id]
    );
    res.json(rows.map(r => ({ id: r.id, full_name: r.full_name, role: r.role, busy: parseInt(r.active_wo, 10) > 0 })));
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.patch('/api/users/:id/approve', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  const { role, modules } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE users SET status='approved', role=COALESCE($1,role), modules=COALESCE($2,modules), updated_at=NOW()
       WHERE id=$3 RETURNING id, username, role, status`,
      [role, modules, req.params.id]
    );
    await audit(req.user.id, 'APPROVE_USER', 'users', req.params.id, null, rows[0], req.ip);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.patch('/api/users/:id/password', authMiddleware, async (req, res) => {
  const { old_password, new_password } = req.body;
  if (req.user.id !== req.params.id && !['superadmin','admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  if (new_password?.length < 8) return res.status(400).json({ error: 'Min 8 characters' });
  try {
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    if (req.user.id === req.params.id) {
      const valid = await bcrypt.compare(old_password, rows[0].password_hash);
      if (!valid) return res.status(401).json({ error: 'Old password incorrect' });
    }
    const hash = await bcrypt.hash(new_password, 12);
    await pool.query('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2', [hash, req.params.id]);
    res.json({ message: 'Password updated' });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// ASSETS
// ══════════════════════════════════════════════════════════════

app.get('/api/assets', authMiddleware, async (req, res) => {
  const { module, status, criticality, search } = req.query;
  const bid = req.user.building_id;
  try {
    let q = `SELECT a.*, c.name as category_name
             FROM assets a LEFT JOIN asset_categories c ON c.id = a.category_id
             WHERE a.building_id=$1`;
    const params = [bid];
    let i = 2;
    if (module)      { q += ` AND a.module=$${i++}`;      params.push(module); }
    if (status)      { q += ` AND a.status=$${i++}`;      params.push(status); }
    if (criticality) { q += ` AND a.criticality=$${i++}`; params.push(criticality); }
    if (search)      { q += ` AND (a.name ILIKE $${i} OR a.asset_no ILIKE $${i})`; params.push(`%${search}%`); i++; }
    q += ' ORDER BY a.asset_no';
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/assets', authMiddleware, requireRole('superadmin','admin','manager','engineer'), async (req, res) => {
  const f = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO assets (building_id, category_id, asset_no, name, brand, model, serial_no, location, floor, zone,
         module, status, criticality, install_date, warranty_expire, purchase_cost, pm_interval_days, next_pm_date, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
      [req.user.building_id, f.category_id||null, f.asset_no, f.name, f.brand, f.model, f.serial_no,
       f.location, f.floor, f.zone, f.module, f.status||'operational', f.criticality||'medium',
       f.install_date||null, f.warranty_expire||null, f.purchase_cost||null, f.pm_interval_days||90,
       f.next_pm_date||null, f.notes, req.user.id]
    );
    await audit(req.user.id, 'CREATE_ASSET', 'assets', rows[0].id, null, rows[0], req.ip);
    res.status(201).json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.put('/api/assets/:id', authMiddleware, requireRole('superadmin','admin','manager','engineer'), async (req, res) => {
  const f = req.body;
  try {
    const old = await pool.query('SELECT * FROM assets WHERE id=$1', [req.params.id]);
    const { rows } = await pool.query(
      `UPDATE assets SET name=$1, brand=$2, model=$3, serial_no=$4, location=$5, floor=$6, status=$7,
         criticality=$8, pm_interval_days=$9, next_pm_date=$10, notes=$11, updated_at=NOW()
       WHERE id=$12 AND building_id=$13 RETURNING *`,
      [f.name, f.brand, f.model, f.serial_no, f.location, f.floor, f.status,
       f.criticality, f.pm_interval_days, f.next_pm_date, f.notes, req.params.id, req.user.building_id]
    );
    await audit(req.user.id, 'UPDATE_ASSET', 'assets', req.params.id, old.rows[0], rows[0], req.ip);
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// PM Due Alert — assets due within N days
app.get('/api/assets/pm-due', authMiddleware, async (req, res) => {
  const days = parseInt(req.query.days) || 30;
  try {
    const { rows } = await pool.query(
      `SELECT * FROM assets
       WHERE building_id=$1 AND next_pm_date <= CURRENT_DATE + $2 AND status NOT IN ('decommissioned')
       ORDER BY next_pm_date ASC`,
      [req.user.building_id, days]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// WORK ORDERS
// ══════════════════════════════════════════════════════════════

app.get('/api/work-orders', authMiddleware, async (req, res) => {
  const { status, wo_type, module, search } = req.query;
  try {
    let q = `SELECT wo.*, a.name as asset_name, a.asset_no,
               COALESCE(u1.full_name, wo.assigned_name_text) as assigned_name,
               u2.full_name as requested_name,
               u3.full_name as approved_name,
               EXTRACT(EPOCH FROM (wo.accepted_at - wo.created_at))/60 AS response_time_min
             FROM work_orders wo
             LEFT JOIN assets a ON a.id = wo.asset_id
             LEFT JOIN users u1 ON u1.id = wo.assigned_to
             LEFT JOIN users u2 ON u2.id = wo.requested_by
             LEFT JOIN users u3 ON u3.id = wo.approved_by
             WHERE wo.building_id=$1`;
    const params = [req.user.building_id];
    let i = 2;
    if (status)  { q += ` AND wo.status=$${i++}`;  params.push(status); }
    if (wo_type) { q += ` AND wo.wo_type=$${i++}`; params.push(wo_type); }
    if (module)  { q += ` AND wo.module=$${i++}`;  params.push(module); }
    if (search)  { q += ` AND (wo.title ILIKE $${i} OR wo.wo_no ILIKE $${i})`; params.push(`%${search}%`); i++; }
    q += ' ORDER BY wo.created_at DESC LIMIT 200';
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/work-orders', authMiddleware, async (req, res) => {
  const f = req.body;
  // Auto-generate WO number
  const { rows: cnt } = await pool.query(
    `SELECT COUNT(*) FROM work_orders WHERE building_id=$1 AND EXTRACT(YEAR FROM created_at)=$2`,
    [req.user.building_id, new Date().getFullYear()]
  );
  const woNo = `WO-${new Date().getFullYear()}-${String(parseInt(cnt[0].count)+1).padStart(4,'0')}`;
  try {
    const { rows } = await pool.query(
      `INSERT INTO work_orders (building_id, wo_no, asset_id, wo_type, title, description, priority,
         planned_start, planned_end, assigned_to, module, created_by, reporter_name, reporter_phone)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [req.user.building_id, woNo, f.asset_id||null, f.wo_type||'corrective', f.title, f.description,
       f.priority||'medium', f.planned_start||null, f.planned_end||null, f.assigned_to||null,
       f.module||'office', req.user.id, f.reporter_name||null, f.reporter_phone||null]
    );
    await audit(req.user.id, 'CREATE_WO', 'work_orders', rows[0].id, null, rows[0], req.ip);
    res.status(201).json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.patch('/api/work-orders/:id/status', authMiddleware, async (req, res) => {
  const { status, action_taken, root_cause, labor_hours, parts_cost, mttr_hours, assigned_to, clear_approval } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE work_orders SET status=$1::varchar, action_taken=COALESCE($2,action_taken),
         root_cause=COALESCE($3,root_cause), labor_hours=COALESCE($4,labor_hours),
         parts_cost=COALESCE($5,parts_cost),
         total_cost=COALESCE($4,labor_cost,0)+COALESCE($5,parts_cost,0),
         mttr_hours=COALESCE($8,mttr_hours),
         assigned_to=COALESCE($9,assigned_to),
         -- clear_approval: set when Close Detail is being re-edited after a
         -- manager already approved it, so the correction goes back into the
         -- pending-approval queue instead of silently staying "approved".
         approved_by=CASE WHEN $10 THEN NULL ELSE approved_by END,
         approved_at=CASE WHEN $10 THEN NULL ELSE approved_at END,
         reviewed=CASE WHEN $10 THEN false ELSE reviewed END,
         accepted_at=CASE WHEN $1::varchar IN ('in_progress','inprogress') AND accepted_at IS NULL THEN NOW() ELSE accepted_at END,
         actual_start=CASE WHEN $1::varchar IN ('in_progress','arrived') AND actual_start IS NULL THEN NOW() ELSE actual_start END,
         actual_end=CASE WHEN $1::varchar IN ('completed','closed','verified') AND actual_end IS NULL THEN NOW() ELSE actual_end END,
         updated_at=NOW()
       WHERE id=$6 AND building_id=$7 RETURNING *`,
      [status, action_taken, root_cause, labor_hours, parts_cost, req.params.id, req.user.building_id, mttr_hours, assigned_to, !!clear_approval]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    await audit(req.user.id, 'UPDATE_WO_STATUS', 'work_orders', rows[0].id, null, rows[0], req.ip);
    res.json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// Bulk sync — used by the Reliability Module (client-side WR prototype) to
// upsert its whole in-memory WR list into the real database by wo_no, so it
// stays connected to the same backend as the simpler WR view and Mobile App.
app.post('/api/work-orders/sync', authMiddleware, async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const out = [];
  try {
    for (const it of items) {
      let assetDbId = null;
      if (it.assetId) {
        const { rows: ar } = await pool.query(
          `SELECT id FROM assets WHERE building_id=$1 AND (asset_no=$2 OR id::text=$2) LIMIT 1`,
          [req.user.building_id, String(it.assetId)]
        );
        assetDbId = ar[0] ? ar[0].id : null;
      }
      const title = (it.desc || it.title || it.id || 'Work Request').slice(0, 200);
      // Everything not already mapped to a typed column is preserved
      // losslessly in `meta`, so client-only fields (signatures, eval notes,
      // location snapshot, etc.) survive a round trip through the backend.
      const KNOWN = ['id','assetId','desc','type','priority','reporter','phone','status',
        'assign','laborCost','partsCost','totalCost','mttr','acceptTime','closeDate',
        'reviewed','evalRejectReason','date','title'];
      const meta = {};
      for (const key in it) { if (!KNOWN.includes(key)) meta[key] = it[key]; }
      // assetId is normally "resolved away" into the typed asset_id FK above, but
      // when it doesn't match a row in the legacy demo `assets` table (e.g. an
      // asset code from the Reliability Module's own register), that lookup comes
      // back null and the human-readable code would otherwise be lost entirely.
      // Keep it in meta too, unconditionally, so the client can always recover it.
      if (it.assetId) meta.assetId = it.assetId;
      const { rows } = await pool.query(
        `INSERT INTO work_orders (
           building_id, wo_no, asset_id, wo_type, title, description, priority, status,
           reporter_name, reporter_phone, assigned_name_text, labor_cost, parts_cost, total_cost,
           mttr_hours, accepted_at, actual_end, reviewed, reject_reason, module, created_by, created_at, meta
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'reliability',$20,COALESCE($21,NOW()),$22)
         ON CONFLICT (wo_no) DO UPDATE SET
           asset_id=EXCLUDED.asset_id, wo_type=EXCLUDED.wo_type, title=EXCLUDED.title,
           description=EXCLUDED.description, priority=EXCLUDED.priority, status=EXCLUDED.status,
           reporter_name=EXCLUDED.reporter_name, reporter_phone=EXCLUDED.reporter_phone,
           assigned_name_text=COALESCE(EXCLUDED.assigned_name_text, work_orders.assigned_name_text),
           labor_cost=COALESCE(EXCLUDED.labor_cost, work_orders.labor_cost),
           parts_cost=COALESCE(EXCLUDED.parts_cost, work_orders.parts_cost),
           total_cost=COALESCE(EXCLUDED.total_cost, work_orders.total_cost),
           mttr_hours=COALESCE(EXCLUDED.mttr_hours, work_orders.mttr_hours),
           accepted_at=COALESCE(work_orders.accepted_at, EXCLUDED.accepted_at),
           actual_end=EXCLUDED.actual_end, reviewed=EXCLUDED.reviewed, reject_reason=EXCLUDED.reject_reason,
           meta=COALESCE(work_orders.meta,'{}'::jsonb) || EXCLUDED.meta, updated_at=NOW()
         RETURNING *`,
        // NOTE: these pass through as NULL (not 0/false-y defaults) when the
        // client omits them, so a partial sync call (e.g. Close Detail only
        // sending the fields its form has) merges onto the existing row via
        // the COALESCE()s above instead of blanking out values a previous
        // call (Accept, or the /status PATCH) already set.
        [req.user.building_id, it.id, assetDbId, it.type||'CM', title, it.desc||null,
         it.priority||'normal', it.status||'open', it.reporter||null, it.phone||null,
         (it.assign!=null?it.assign:null),
         (it.laborCost!=null?it.laborCost:null), (it.partsCost!=null?it.partsCost:null),
         (it.totalCost!=null?it.totalCost:null), (it.mttr!=null?it.mttr:null),
         it.acceptTime||null, it.closeDate||null, !!it.reviewed, it.evalRejectReason||null,
         req.user.id, it.date||null, JSON.stringify(meta)]
      );
      out.push(rows[0]);
    }
    res.json(out);
  } catch (e) { console.error('WR sync error:', e); res.status(500).json({ error: 'Sync failed' }); }
});

// Evaluate & Approve — reviews a closed WR; approve or send back for rework
app.patch('/api/work-orders/:id/evaluate', authMiddleware, async (req, res) => {
  const { approved, reject_reason } = req.body;
  try {
    const { rows } = await pool.query(
      approved
        ? `UPDATE work_orders SET status='approved', reviewed=true, approved_by=$1, approved_at=NOW(),
             reject_reason=NULL, updated_at=NOW()
           WHERE id=$2 AND building_id=$3 RETURNING *`
        : `UPDATE work_orders SET status='in_progress', reviewed=false, approved_by=NULL, approved_at=NULL,
             reject_reason=$4, updated_at=NOW()
           WHERE id=$2 AND building_id=$3 RETURNING *`,
      approved ? [req.user.id, req.params.id, req.user.building_id] : [null, req.params.id, req.user.building_id, reject_reason||null]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    await audit(req.user.id, approved?'APPROVE_WO':'REJECT_WO', 'work_orders', rows[0].id, null, rows[0], req.ip);
    res.json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// PLATFORM SETTINGS — which of the 7 hub modules are visible to
// non-admin users on the root "Choose Your Platform" page.
// ══════════════════════════════════════════════════════════════

const PLATFORM_MODULE_KEYS = ['fm','iot','mv','adv','bot','market','coffee'];

app.get('/api/platform-settings', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT visible_modules FROM platform_settings WHERE building_id IS NULL LIMIT 1`);
    res.json({ visibleModules: rows[0] ? rows[0].visible_modules : PLATFORM_MODULE_KEYS });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.put('/api/platform-settings', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  const modules = Array.isArray(req.body.visibleModules)
    ? req.body.visibleModules.filter(m => PLATFORM_MODULE_KEYS.includes(m))
    : [];
  try {
    const { rows } = await pool.query(
      `INSERT INTO platform_settings (building_id, visible_modules, updated_by, updated_at)
       VALUES (NULL, $1, $2, NOW())
       ON CONFLICT (COALESCE(building_id, 0)) DO UPDATE SET visible_modules=EXCLUDED.visible_modules, updated_by=EXCLUDED.updated_by, updated_at=NOW()
       RETURNING visible_modules`,
      [JSON.stringify(modules), req.user.id]
    );
    res.json({ visibleModules: rows[0].visible_modules });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// FM RECORDS — generic backend store for the Reliability Module's
// remaining client-side-only FM data (OM / PPM / MA contracts /
// Inventory + their sub-lists). Each "kind" (ppm, ma, maVisits, inv,
// invtx, contract, omRecords, omTemplates, omSchedule, omShiftTimes,
// ppmTemplates) is stored as one row per item, item shape preserved
// losslessly as JSONB so the existing localStorage-based UI code in
// TKO_iMATOMs_Reliability_Module_v1_3.html, TKO_iMATOMsFM/index.html
// and the Mobile App can all read/write the exact same records.
// ══════════════════════════════════════════════════════════════

const FM_RECORD_KINDS = ['ppm','ma','maVisits','inv','invtx','contract',
  'omRecords','omTemplates','omSchedule','ppmTemplates','assets','techNames','assetGroups','inspections',
  'bldgFloors','bldgRooms','bldgPlans','bldgPins','statutory'];

app.get('/api/fm-records/:kind', authMiddleware, async (req, res) => {
  const { kind } = req.params;
  if (!FM_RECORD_KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown kind' });
  try {
    const { rows } = await pool.query(
      `SELECT item_id, data, updated_at FROM fm_records WHERE building_id=$1 AND kind=$2 ORDER BY updated_at DESC LIMIT 2000`,
      [req.user.building_id, kind]
    );
    res.json(rows.map(r => Object.assign({}, r.data, { id: r.data.id || r.item_id })));
  } catch (e) { console.error('fm-records get error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/fm-records/:kind/sync', authMiddleware, async (req, res) => {
  const { kind } = req.params;
  if (!FM_RECORD_KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown kind' });
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const out = [];
  try {
    for (const it of items) {
      const itemId = String(it.id ?? it.code ?? it.item_id ?? '').trim();
      if (!itemId) continue;
      const { rows } = await pool.query(
        `INSERT INTO fm_records (building_id, kind, item_id, data, created_by, updated_at)
         VALUES ($1,$2,$3,$4,$5,NOW())
         ON CONFLICT (building_id, kind, item_id) DO UPDATE SET data=EXCLUDED.data, updated_at=NOW()
         RETURNING item_id, data, updated_at`,
        [req.user.building_id, kind, itemId, JSON.stringify(it), req.user.id]
      );
      out.push(rows[0]);
    }
    res.json(out.map(r => Object.assign({}, r.data, { id: r.data.id || r.item_id })));
  } catch (e) { console.error('fm-records sync error:', e); res.status(500).json({ error: 'Sync failed' }); }
});

app.delete('/api/fm-records/:kind/:itemId', authMiddleware, async (req, res) => {
  const { kind, itemId } = req.params;
  if (!FM_RECORD_KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown kind' });
  try {
    await pool.query(`DELETE FROM fm_records WHERE building_id=$1 AND kind=$2 AND item_id=$3`,
      [req.user.building_id, kind, itemId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// INCIDENTS
// ══════════════════════════════════════════════════════════════

app.get('/api/incidents', authMiddleware, async (req, res) => {
  const { status, severity, module } = req.query;
  try {
    let q = `SELECT i.*, u.full_name as reporter_name FROM incidents i
             LEFT JOIN users u ON u.id = i.reported_by
             WHERE i.building_id=$1`;
    const params = [req.user.building_id];
    let n = 2;
    if (status)   { q += ` AND i.status=$${n++}`;   params.push(status); }
    if (severity) { q += ` AND i.severity=$${n++}`; params.push(severity); }
    if (module)   { q += ` AND i.module=$${n++}`;   params.push(module); }
    q += ' ORDER BY i.occurred_at DESC LIMIT 200';
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/incidents', authMiddleware, async (req, res) => {
  const f = req.body;
  const { rows: cnt } = await pool.query(
    `SELECT COUNT(*) FROM incidents WHERE building_id=$1 AND EXTRACT(YEAR FROM created_at)=$2`,
    [req.user.building_id, new Date().getFullYear()]
  );
  const incNo = `INC-${new Date().getFullYear()}-${String(parseInt(cnt[0].count)+1).padStart(4,'0')}`;
  try {
    const { rows } = await pool.query(
      `INSERT INTO incidents (building_id, incident_no, title, description, incident_type, severity,
         asset_id, location, occurred_at, reported_by, module)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.building_id, incNo, f.title, f.description, f.incident_type, f.severity,
       f.asset_id||null, f.location, f.occurred_at||new Date(), req.user.id, f.module||'office']
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// ESG — ENERGY / WATER / CARBON
// ══════════════════════════════════════════════════════════════

app.get('/api/esg/energy', authMiddleware, async (req, res) => {
  const { year, month } = req.query;
  try {
    let q = `SELECT * FROM energy_readings WHERE building_id=$1`;
    const p = [req.user.building_id];
    let n = 2;
    if (year)  { q += ` AND EXTRACT(YEAR FROM reading_date)=$${n++}`;  p.push(year); }
    if (month) { q += ` AND EXTRACT(MONTH FROM reading_date)=$${n++}`; p.push(month); }
    q += ' ORDER BY reading_date DESC';
    const { rows } = await pool.query(q, p);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/esg/energy', authMiddleware, async (req, res) => {
  const { energy_type, reading_date, reading_kwh, cost_thb, floor, zone } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO energy_readings (building_id, energy_type, reading_date, reading_kwh, cost_thb, floor, zone)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.building_id, energy_type||'electricity', reading_date, reading_kwh, cost_thb, floor, zone]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/esg/summary', authMiddleware, async (req, res) => {
  const year = req.query.year || new Date().getFullYear();
  try {
    const energy = await pool.query(
      `SELECT EXTRACT(MONTH FROM reading_date) as month, SUM(reading_kwh) as kwh, SUM(cost_thb) as cost
       FROM energy_readings WHERE building_id=$1 AND EXTRACT(YEAR FROM reading_date)=$2
       GROUP BY month ORDER BY month`,
      [req.user.building_id, year]
    );
    const water = await pool.query(
      `SELECT EXTRACT(MONTH FROM reading_date) as month, SUM(reading_m3) as m3, SUM(cost_thb) as cost
       FROM water_readings WHERE building_id=$1 AND EXTRACT(YEAR FROM reading_date)=$2
       GROUP BY month ORDER BY month`,
      [req.user.building_id, year]
    );
    res.json({ energy: energy.rows, water: water.rows });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// KPI
// ══════════════════════════════════════════════════════════════

app.get('/api/kpi', authMiddleware, async (req, res) => {
  const { pillar, module, year, month } = req.query;
  try {
    let q = `SELECT * FROM kpi_records WHERE building_id=$1`;
    const p = [req.user.building_id];
    let n = 2;
    if (pillar) { q += ` AND pillar=$${n++}`; p.push(pillar); }
    if (module) { q += ` AND module=$${n++}`; p.push(module); }
    if (year)   { q += ` AND period_year=$${n++}`; p.push(year); }
    if (month)  { q += ` AND period_month=$${n++}`; p.push(month); }
    q += ' ORDER BY kpi_code';
    const { rows } = await pool.query(q, p);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/kpi', authMiddleware, requireRole('superadmin','admin','manager','engineer'), async (req, res) => {
  const f = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO kpi_records (building_id, kpi_code, kpi_name, pillar, module, period_year, period_month, target, actual, unit)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT DO NOTHING RETURNING *`,
      [req.user.building_id, f.kpi_code, f.kpi_name, f.pillar, f.module, f.period_year, f.period_month, f.target, f.actual, f.unit]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// DASHBOARD SUMMARY
// ══════════════════════════════════════════════════════════════

app.get('/api/dashboard', authMiddleware, async (req, res) => {
  const bid = req.user.building_id;
  try {
    const [assets, wo, inc, pmDue, notif] = await Promise.all([
      pool.query(`SELECT status, COUNT(*) as cnt FROM assets WHERE building_id=$1 GROUP BY status`, [bid]),
      pool.query(`SELECT status, COUNT(*) as cnt FROM work_orders WHERE building_id=$1 GROUP BY status`, [bid]),
      pool.query(`SELECT severity, COUNT(*) as cnt FROM incidents WHERE building_id=$1 AND status!='closed' GROUP BY severity`, [bid]),
      pool.query(`SELECT COUNT(*) as cnt FROM assets WHERE building_id=$1 AND next_pm_date <= CURRENT_DATE + 30 AND status!='decommissioned'`, [bid]),
      pool.query(`SELECT COUNT(*) as cnt FROM notifications WHERE building_id=$1 AND is_read=FALSE`, [bid]),
    ]);
    res.json({
      assets:         assets.rows,
      work_orders:    wo.rows,
      incidents:      inc.rows,
      pm_due_30days:  parseInt(pmDue.rows[0].cnt),
      unread_notif:   parseInt(notif.rows[0].cnt),
    });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// NOTIFICATIONS
// ══════════════════════════════════════════════════════════════

app.get('/api/notifications', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM notifications WHERE (user_id=$1 OR building_id=$2) ORDER BY created_at DESC LIMIT 50`,
      [req.user.id, req.user.building_id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.patch('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  await pool.query('UPDATE notifications SET is_read=TRUE WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════
// TENANT REQUESTS (Office Module)
// ══════════════════════════════════════════════════════════════

app.get('/api/tenant-requests', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT tr.*, u.full_name as assigned_name FROM tenant_requests tr
       LEFT JOIN users u ON u.id = tr.assigned_to
       WHERE tr.building_id=$1 ORDER BY tr.created_at DESC`,
      [req.user.building_id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/tenant-requests', authMiddleware, async (req, res) => {
  const f = req.body;
  const { rows: cnt } = await pool.query(
    `SELECT COUNT(*) FROM tenant_requests WHERE building_id=$1`, [req.user.building_id]
  );
  const reqNo = `TR-${String(parseInt(cnt[0].count)+1).padStart(5,'0')}`;
  try {
    const { rows } = await pool.query(
      `INSERT INTO tenant_requests (building_id, request_no, tenant_name, floor, unit, category, description, priority)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.user.building_id, reqNo, f.tenant_name, f.floor, f.unit, f.category, f.description, f.priority||'normal']
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// BIOMEDICAL (Healthcare Module)
// ══════════════════════════════════════════════════════════════

app.get('/api/biomedical', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM biomedical_devices WHERE building_id=$1 ORDER BY bme_no`,
      [req.user.building_id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/biomedical', authMiddleware, async (req, res) => {
  const f = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO biomedical_devices (building_id, bme_no, name, brand, model, serial_no, risk_class,
         department, location, install_date, warranty_expire, calibration_due, pm_interval, next_pm)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [req.user.building_id, f.bme_no, f.name, f.brand, f.model, f.serial_no, f.risk_class,
       f.department, f.location, f.install_date||null, f.warranty_expire||null,
       f.calibration_due||null, f.pm_interval||90, f.next_pm||null]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// TRAINING (Skill Academy)
// ══════════════════════════════════════════════════════════════

app.get('/api/training/courses', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM training_courses ORDER BY code');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/training/records', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT tr.*, tc.name as course_name, tc.category, u.full_name
       FROM training_records tr
       JOIN training_courses tc ON tc.id = tr.course_id
       JOIN users u ON u.id = tr.user_id
       WHERE tr.building_id=$1 ORDER BY tr.trained_date DESC`,
      [req.user.building_id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/training/records', authMiddleware, async (req, res) => {
  const f = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO training_records (building_id, user_id, course_id, trained_date, expire_date, score, result, trainer, cert_no)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.user.building_id, f.user_id, f.course_id, f.trained_date, f.expire_date||null,
       f.score||null, f.result||'pending', f.trainer, f.cert_no]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════════════════════════════
// CD KEY MANAGEMENT
// ══════════════════════════════════════════════════════════════

// GET /api/cdkey/list — admin เห็นทุก key
app.get('/api/cdkey/list', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT k.*, u.username as used_by_username
       FROM cd_keys k
       LEFT JOIN users u ON u.id = k.used_by
       ORDER BY k.created_at DESC`
    );
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// POST /api/cdkey/validate — ตรวจสอบ key ก่อน register
app.post('/api/cdkey/validate', async (req, res) => {
  const { key_code } = req.body;
  if (!key_code) return res.status(400).json({ error: 'key_code required' });
  try {
    const { rows } = await pool.query(
      `SELECT * FROM cd_keys WHERE key_code=$1 AND is_active=TRUE AND expires_at >= CURRENT_DATE`,
      [key_code.toUpperCase()]
    );
    if (!rows.length) return res.status(404).json({ valid: false, error: 'Key ไม่ถูกต้องหรือหมดอายุ' });
    const k = rows[0];
    if (k.used_by) return res.json({ valid: false, error: 'Key นี้ถูกใช้แล้ว' });
    res.json({ valid: true, key: k });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// POST /api/cdkey/generate — ออก CD Key ใหม่
app.post('/api/cdkey/generate', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  const { key_type, business_group, issued_to, company, days, notes } = req.body;
  if (!key_type || !days) return res.status(400).json({ error: 'key_type and days required' });
  const prefix = key_type === 'DEMO' ? 'IMATOMS-DEMO' : key_type === 'TRIAL' ? 'IMATOMS-TRIAL' : 'IMATOMS-FULL';
  const bg = (business_group || 'ALL').toUpperCase().replace(/\s/g,'-').substring(0,4);
  const yr = new Date().getFullYear();
  const { rows: cnt } = await pool.query(`SELECT COUNT(*) FROM cd_keys WHERE key_type=$1`, [key_type]);
  const seq = String(parseInt(cnt[0].count) + 1).padStart(3, '0');
  const key_code = `${prefix}-${bg}-${yr}-${seq}`;
  const expires_at = new Date();
  expires_at.setDate(expires_at.getDate() + parseInt(days));
  try {
    const { rows } = await pool.query(
      `INSERT INTO cd_keys (key_code, key_type, business_group, issued_to, company, expires_at, days_valid, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [key_code, key_type, business_group||'All', issued_to||null, company||null,
       expires_at.toISOString().split('T')[0], parseInt(days), notes||null, req.user.id]
    );
    await audit(req.user.id, 'GENERATE_CDKEY', 'cd_keys', rows[0].id, null, rows[0], req.ip);
    res.status(201).json({ success: true, key: rows[0] });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// PUT /api/cdkey/:id/extend — ขยายวันหมดอายุ
app.put('/api/cdkey/:id/extend', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  const { expires_at } = req.body;
  if (!expires_at) return res.status(400).json({ error: 'expires_at required (YYYY-MM-DD)' });
  try {
    const { rows } = await pool.query(
      `UPDATE cd_keys SET expires_at=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
      [expires_at, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'CD Key not found' });
    await audit(req.user.id, 'EXTEND_CDKEY', 'cd_keys', req.params.id, null, rows[0], req.ip);
    res.json({ success: true, key: rows[0] });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

// PATCH /api/cdkey/:id/revoke — ยกเลิก key
app.patch('/api/cdkey/:id/revoke', authMiddleware, requireRole('superadmin','admin'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE cd_keys SET is_active=FALSE, updated_at=NOW() WHERE id=$1 RETURNING *`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'CD Key not found' });
    await audit(req.user.id, 'REVOKE_CDKEY', 'cd_keys', req.params.id, null, rows[0], req.ip);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ── 404 ───────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ── START ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ iMATOMs API v3.0 running on port ${PORT}`);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
