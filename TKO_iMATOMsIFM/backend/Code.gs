/**
 * ═══════════════════════════════════════════════════════════════════════
 *  iMATOMs 3D-IFM · IFM MANAGEMENT V2.0 — Google Apps Script backend
 *  ใหม่ใน V2.3 (Security · นโยบาย IT iMATOMs-SEC-2026)
 *   • เข้าสู่ระบบด้วยอีเมล @imatomstech.com + OTP เท่านั้น (ปิด Login รหัสผ่าน / สมัครเอง / ลืมรหัส / API Key Admin ถาวร)
 *   • Session: Desktop ไม่ใช้งาน 60 นาที = หลุด · สูงสุด 8 ชม. | มือถือ (ช่าง/หัวหน้างาน/ผู้แจ้งงาน/ลูกค้า) 1 กะ 12 ชม. · ออกจากระบบ = ใช้ token นั้นไม่ได้ทันที
 *   • ตรวจจับภัยคุกคาม (IDS): เดา OTP · ไล่เดาอีเมล · ยกระดับสิทธิ์ · ฝังโค้ด/สูตร · IoT key ปลอม → บันทึกชีต SecEvents + อีเมลแจ้ง Admin + ตอบโต้อัตโนมัติ
 *   • Lockdown (lockdownOn) · Backup รายวัน 14 ชุด (securitySetup) · รหัส OTP สุ่มแบบปลอดภัย
 *  ใหม่ใน V2.1 (Security)
 *   • ใช้ได้เฉพาะอีเมลที่ Admin เพิ่มไว้ (Allow-list) — ปิดการสมัคร / ขอสิทธิ์เอง (เปิดได้ด้วย Script property ALLOW_SIGNUP=true)
 *   • ขอ OTP ตอบข้อความเดียวกันทุกกรณี (ไม่บอกว่าอีเมลไหนมี / ไม่มีบัญชี) · ส่งรหัสเฉพาะบัญชี active
 *   • API Key ไม่ใช่สิทธิ์ Admin อีกต่อไป (เปิดได้ด้วย ALLOW_API_KEY=true) · ปิด Login รหัสผ่าน Admin ได้ด้วย lockPasswordLogin()
 *   • เพิ่มผู้ใช้ด้วยอีเมลอย่างเดียว (ไม่ต้องตั้ง Username / Password) → ระบบส่งอีเมลเชิญอัตโนมัติ
 *  ใหม่ใน V2.0
 *   • กลุ่มธุรกิจ Workplace (IDC · DT1 · DT2 + เพิ่มอาคารได้) — ชีต Buildings ใน Registry
 *   • เข้าสู่ระบบด้วยอีเมล @imatomstech.com + รหัส OTP 6 หลัก → จำเครื่อง 365 วัน (ไม่ต้อง Login ใหม่)
 *   • ขอสิทธิ์ใช้งาน (ช่าง / แม่บ้าน / รปภ. / คนสวน / งานผ้า / …) → Admin อนุมัติ → แจ้งเตือนทางอีเมล
 *   • IoT ingest (ระดับน้ำ / IAQ / มิเตอร์ MDB / มิเตอร์ AC / น้ำมัน Generator) ด้วย IoT Key แยกต่ออาคาร
 *   • Hardening: จำกัดขนาดคำขอ · Rate-limit OTP / IoT · กัน Formula injection · Password login เฉพาะ Admin
 * ═══════════════════════════════════════════════════════════════════════
 *  1 Spreadsheet ต่อ 1 อาคาร ต่อ 1 ธุรกิจ (ไม่ปนกันในไฟล์เดียว)
 *  + ระบบผู้ใช้ User / Password · สิทธิ์ตามบทบาท · แยกสิทธิ์ตามธุรกิจ / อาคาร / Module
 *
 *  Google Drive
 *  └─ iMATOMs IFM/                      (root folder — ย้ายไปไว้โฟลเดอร์ไหนก็ได้)
 *     ├─ iMATOMs_IFM_Registry                   (Sites · Users · AuditLog)
 *     ├─ Hospital/
 *     │   └─ HOSP-01/
 *     │       ├─ IFM_Hospital_HOSP-01 — <ชื่ออาคาร>   (Spreadsheet ของอาคารนี้)
 *     │       └─ Photos/                    (รูปถ่าย + ลายเซ็นจาก OM Log Sheet)
 *     ├─ Hotel/ …   ├─ Factory/ …   ├─ Exhibition/ …   ├─ Office/ …   └─ Restaurant/ …
 *
 *  ── บทบาท (role) ─────────────────────────────────────────────────────
 *   admin     ผู้ดูแลระบบ       ทุกธุรกิจ ทุกอาคาร · จัดการผู้ใช้ · สร้างอาคาร · ตั้งค่า
 *   fm        ผู้จัดการอาคาร     อาคารที่ได้รับสิทธิ์ · แก้ไข/ลบ · ตั้งค่า · อนุมัติผู้ใช้ในอาคารของตน
 *   sup       หัวหน้างาน        Module ที่ได้รับสิทธิ์ · เพิ่ม/แก้ไข/ลบ
 *   tech      ช่าง / พนักงาน     Module ที่ได้รับสิทธิ์ · เพิ่ม/แก้ไข (ลบไม่ได้)
 *   client    เจ้าของอาคาร/ลูกค้า ดูได้ทุกหน้า + แจ้งงาน (แก้ไขไม่ได้)
 *   requester ผู้แจ้งงาน         แจ้งงาน + ติดตามงาน
 *  สิทธิ์อาคาร (access): * = ทุกอาคาร · hospital:* = ทุกอาคารในธุรกิจ · hospital:HOSP-01 = เฉพาะอาคาร
 *  สิทธิ์ Module (services): * หรือ eng,fac,hk,sec,pest,gdn,lin
 *
 *  ── ติดตั้ง / อัปเดต (บัญชีบริษัท @imatomstech.com) ─────────────────
 *  1. วางไฟล์นี้ทั้งหมดแทน Code.gs เดิม → บันทึก · Project Settings › Time zone = Bangkok
 *  2. แก้ ADMIN_EMAIL ด้านล่าง → เลือกฟังก์ชัน setup → Run (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
 *     → สร้าง Registry · อาคาร IDC · Admin · ชีต SecEvents · Trigger งานรายวัน (backup / สรุปเหตุการณ์)
 *  3. Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone
 *     (อัปเดตครั้งต่อไป: Manage deployments → ✎ Edit → Version: New version)
 *  4. ใส่ Web App URL ในบรรทัด const IFM_GAS_URL ของ index.html + Mobile.html → push GitHub
 *  5. เข้าแอปด้วยอีเมล ADMIN_EMAIL → รับรหัส OTP → เมนู "ผู้ใช้งาน & สิทธิ์" เพิ่มอีเมลทีม
 *  ฉุกเฉิน: lockdownOn() / lockdownOff() · revokeAllSessions() · ตรวจสถานะ: securityStatus()
 * ═══════════════════════════════════════════════════════════════════════
 */
var APP = { NAME: 'iMATOMs 3D-iFM', VERSION: '2.4', ROOT: 'iMATOMs IFM', REGISTRY: 'iMATOMs_IFM_Registry' };
var BUSINESS = { workplace: 'Workplace', hospital: 'Hospital', factory: 'Factory', hotel: 'Hotel', expo: 'Exhibition', office: 'Office', restaurant: 'Restaurant' };
var SITE_HEAD = ['siteCode', 'business', 'siteName', 'spreadsheetId', 'url', 'photoFolderId', 'created', 'lastSync', 'rows'];
// building profile summary (from the app's “ข้อมูลอาคาร & สัญญา”) — columns J onwards of Registry › Sites
var SUM_HEAD = ['client', 'address', 'floors', 'gfa', 'contractNo', 'contractStart', 'contractEnd', 'contractValue', 'contractStatus', 'services'];
var USER_HEAD = ['username', 'name', 'email', 'phone', 'role', 'access', 'services', 'status', 'salt', 'hash', 'created', 'approvedBy', 'lastLogin', 'note', 'tv', 'position'];
var ROLES = { admin: 'ผู้ดูแลระบบ', fm: 'ผู้จัดการอาคาร (FM)', sup: 'หัวหน้างาน', tech: 'ช่าง / พนักงานบริการ', client: 'เจ้าของอาคาร / ลูกค้า', requester: 'ผู้แจ้งงาน' };
var SVC_KEYS = ['eng', 'fac', 'hk', 'sec', 'pest', 'gdn', 'lin'];
// table → module (tables not listed, e.g. tickets / pm, carry a per-row "service" field)
var ENT_SVC = { iotDev: 'eng', assets: 'eng', omEquip: 'eng', omTest: 'eng', omLog: 'eng', meters: 'eng', compliance: '', maContract: 'eng', defects: 'fac', areas: 'fac',
  hkTasks: 'hk', hkInsp: 'hk', patrols: 'sec', secInc: 'sec', visitors: 'sec', pestSt: 'pest', pestVisit: 'pest', gdnZones: 'gdn', gdnTasks: 'gdn', linenItems: 'lin', linenTx: 'lin' };
var ADMIN_EMAIL = 'imatomsapps1976@gmail.com';   // Super Admin   // Admin คนแรก (ใช้ตอน setup เมื่อยังไม่มี Admin)
var SESS = { deskIdleMin: 60, deskMaxH: 8, mobileMaxH: 12, mobileRoles: ['tech', 'sup', 'requester', 'client'] };   // iMATOMs-SEC C07 · มือถือ 1 กะ = ข้อยกเว้นที่ลงทะเบียนกับ IT
var OTP_LOCK = { failN: 10, lockMin: 30 };   // กรอก OTP ผิดรวม 10 ครั้ง/30 นาที → ล็อกอีเมล 30 นาที
var ALLOWED_DOMAIN = 'gmail.com';   // ใช้ร่วมกับ Invite-only: เข้าได้เฉพาะอีเมลที่ Admin เพิ่มและอนุมัติแล้ว   // อีเมลที่ใช้ OTP / ขอสิทธิ์ได้
var MAX_BODY = 8 * 1024 * 1024;            // ปฏิเสธคำขอที่ใหญ่เกิน 8 MB
var OTP_DAILY_CAP = 400;                   // ส่ง OTP สูงสุดต่อวัน (กันโควตา MailApp หมด)
var MAX_CELL = 49000;
var ME = null;   // user of the current request (for the audit log)

/* ═════════════ one-time setup (safe to run again) ═════════════ */
function setup() {
  var p = PropertiesService.getScriptProperties();
  var root = p.getProperty('ROOT_ID') ? DriveApp.getFolderById(p.getProperty('ROOT_ID')) : null;
  if (!root) { var it = DriveApp.getFoldersByName(APP.ROOT); root = it.hasNext() ? it.next() : DriveApp.createFolder(APP.ROOT); p.setProperty('ROOT_ID', root.getId()); }
  var reg = p.getProperty('REG_ID') ? SpreadsheetApp.openById(p.getProperty('REG_ID')) : null;
  if (!reg) {
    reg = SpreadsheetApp.create(APP.REGISTRY);
    DriveApp.getFileById(reg.getId()).moveTo(root);
    p.setProperty('REG_ID', reg.getId());
  }
  var sites = reg.getSheetByName('Sites') || reg.getSheets()[0];
  sites.setName('Sites');
  if (sites.getLastRow() === 0) { sites.getRange(1, 1, 1, SITE_HEAD.length).setValues([SITE_HEAD]).setFontWeight('bold'); sites.setFrozenRows(1); }
  var log = reg.getSheetByName('AuditLog') || reg.insertSheet('AuditLog');
  if (log.getLastRow() === 0) log.getRange(1, 1, 1, 7).setValues([['time', 'action', 'business', 'siteCode', 'tables', 'note', 'user']]).setFontWeight('bold');
  else log.getRange(1, 7).setValue('user');
  log.setFrozenRows(1);
  ensureUsers_(reg);
  ensureBuildings_(reg);
  secret_();
  try { MailApp.getRemainingDailyQuota(); } catch (e) { }   // asks for the “send email” permission once
  var pw = null;
  if (!readUsers_().some(function (u) { return u.role === 'admin' && u.status === 'active'; })) {
    writeUser_({ username: 'admin', name: 'ผู้ดูแลระบบ', email: domainOk_(ADMIN_EMAIL), phone: '', role: 'admin', access: '*', services: '*', status: 'active', salt: '', hash: '', created: now_(), approvedBy: 'setup', lastLogin: '', note: '', tv: '1' });
  }
  securitySetup_(reg);
  Logger.log('✅ Setup complete · v' + APP.VERSION);
  Logger.log('Admin    : เข้าสู่ระบบด้วยอีเมล ' + ADMIN_EMAIL + ' + รหัส OTP (ไม่มีรหัสผ่าน)');
  try { Logger.log('อีเมลส่งได้วันนี้ : ' + MailApp.getRemainingDailyQuota() + ' ฉบับ (OTP + แจ้งเตือน)'); } catch (e) { }
  try { var idc = register_({ site: 'IDC', business: 'workplace', siteName: 'iMATOMs Demo Campus' }); Logger.log('IDC      : ' + idc.url); } catch (e) { Logger.log('IDC register: ' + e); }
  Logger.log('IoT Key IDC : ' + iotKeyGet_('workplace', 'IDC', false) + '   (ใส่ในอุปกรณ์ IoT ของอาคาร IDC)');
  Logger.log('Registry : ' + reg.getUrl());
  Logger.log('Root     : ' + root.getUrl());
  Logger.log('ต่อไป: Deploy → Manage deployments → Edit → New version (หรือ New deployment ครั้งแรก: Web app · Execute as Me · Anyone)');
  return { registry: reg.getUrl(), root: root.getUrl() };
}
/* ═════════════ web endpoints ═════════════ */
function doGet() { return out_({ ok: true, app: APP.NAME, version: APP.VERSION, auth: true, message: 'IFM Apps Script is running. Use POST.' }); }

function doPost(e) {
  var q, raw = (e && e.postData && e.postData.contents) || '{}';
  if (raw.length > MAX_BODY) { idsProbe_('คำขอใหญ่เกิน ' + raw.length + ' bytes'); return out_({ ok: false, error: 'คำขอมีขนาดใหญ่เกินไป' }); }
  try { q = JSON.parse(raw); } catch (err) { idsProbe_('JSON เสีย'); return out_({ ok: false, error: 'Invalid JSON' }); }
  if (!q || typeof q !== 'object' || typeof q.action !== 'string') { idsProbe_('ไม่มี action'); return out_({ ok: false, error: 'คำขอไม่ถูกต้อง' }); }
  ME = null; var me = null;
  try {
    if (!PropertiesService.getScriptProperties().getProperty('REG_ID')) return out_({ ok: false, error: 'ยังไม่ได้รัน setup() ใน Apps Script' });
    switch (q.action) {   // public actions (ไม่ต้องล็อกอิน) — มีแค่ ping / ขอ OTP / ยืนยัน OTP / อุปกรณ์ IoT
      case 'ping': return out_({ ok: true, version: APP.VERSION, auth: true, time: new Date().toISOString() });
      case 'otpReq': return out_(otpReq_(q));
      case 'otpVerify': return out_(withLock_(function () { return otpVerify_(q); }));
      case 'iot': return out_(withLock_(function () { return iotIngest_(q); }));
    }
    me = authUser_(q); ME = me;
    switch (q.action) {
      case 'me': return out_(me_(me, q));
      case 'logout': return out_(logout_(me));
      case 'logoutAll': return out_(withLock_(function () { return logoutAll_(me); }));
      case 'vrfTicket': return out_(vrfTicket_(me));
      case 'bldgPublic':
      case 'bldgList': return out_({ ok: true, buildings: readBuildings_().filter(function (b) { return hasAccess_(me, b.business, b.code); }), domain: ALLOWED_DOMAIN, signup: false, adminPw: false });
      case 'bldgSave': need_(me.role === 'admin', 'เฉพาะ Admin เท่านั้นที่เพิ่ม / แก้ไขอาคารได้'); idsScan_(q.building, me, 'bldgSave'); return out_(withLock_(function () { return bldgSave_(q); }));
      case 'bldgDelete': need_(me.role === 'admin', 'เฉพาะ Admin'); return out_(withLock_(function () { return bldgDelete_(q); }));
      case 'iotLatest': return out_(iotLatest_(q, me));
      case 'iotHistory': return out_(iotHistory_(q, me));
      case 'iotKey': return out_(withLock_(function () { return iotKeyAction_(q, me); }));
      case 'users': return out_(usersList_(me));
      case 'userSave': idsScan_(q.user, me, 'userSave'); return out_(withLock_(function () { return userSave_(me, q); }));
      case 'userDelete': return out_(withLock_(function () { return userDelete_(me, q); }));
      case 'register': need_(me.role === 'admin', 'เฉพาะ Admin เท่านั้นที่สร้างอาคารใหม่ได้'); idsScan_({ n: q.siteName }, me, 'register'); return out_(withLock_(function () { return register_(q); }));
      case 'siteDelete': need_(me.role === 'admin', 'เฉพาะ Admin เท่านั้นที่ลบอาคารได้'); return out_(withLock_(function () { return siteDelete_(q); }));
      case 'sites': return out_({ ok: true, sites: mySites_(me).filter(function (s) { return !q.business || s.business === q.business; }) });
      case 'pull': return out_(pull_(q, me));
      case 'push': idsScan_({ t: q.tables, c: q.config, s: q.summary, n: q.siteName }, me, 'push'); return out_(withLock_(function () { return push_(q, me); }));
      case 'secEvents': case 'secStatus': case 'secAck': case 'secLockdown': case 'secUnlockEmail': case 'audit': case 'secPosture': case 'secAttest':
        need_(me.role === 'admin', 'เฉพาะ Admin');
        switch (q.action) {
          case 'secEvents': return out_(secList_(q));
          case 'secStatus': return out_(secStatus_());
          case 'secAck': return out_(withLock_(function () { return secAck_(q, me); }));
          case 'secLockdown': return out_(secLockdown_(q, me));
          case 'secUnlockEmail': return out_(secUnlockEmail_(q, me));
          case 'audit': return out_(auditList_(q));
          case 'secPosture': return out_({ ok: true, posture: secPosture_(), attest: JSON.parse(prop_('CHECKLIST') || '{}'), ver: APP.VERSION });
          case 'secAttest': idsScan_({ n: q.note }, me, 'secAttest'); return out_(withLock_(function () { return secAttest_(q, me); }));
        }
      default: idsProbe_('action ไม่รู้จัก: ' + String(q.action).slice(0, 30)); return out_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    var msg = String(err && err.message || err);
    try {
      if (err && err.auth && q.action !== 'otpVerify') idsNoAuth_();
      else if (me && /ไม่มีสิทธิ์|^เฉพาะ Admin|FM กำหนดได้เฉพาะ/.test(msg)) idsForbidden_(me, q.action + ': ' + msg);
    } catch (e2) { }
    return out_({ ok: false, error: msg, auth: !!(err && err.auth) });
  }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('ระบบกำลังบันทึกข้อมูลจากผู้ใช้อื่น ลองใหม่อีกครั้ง');
  try { return fn(); } finally { lock.releaseLock(); }
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function signupOn_() { return prop_('ALLOW_SIGNUP') === 'true'; }
var INVITE_ONLY_MSG = 'ระบบนี้ใช้ได้เฉพาะอีเมลที่ Admin เพิ่มสิทธิ์ไว้แล้ว — กรุณาติดต่อ Admin';
function need_(cond, msg) { if (!cond) throw new Error(msg || 'ไม่มีสิทธิ์ทำรายการนี้'); }
function now_() { return new Date().toISOString(); }

/* ═════════════ users · passwords · tokens ═════════════ */
function ensureUsers_(reg) {
  reg = reg || registry_();
  var sh = reg.getSheetByName('Users');
  if (!sh) sh = reg.insertSheet('Users');
  if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, USER_HEAD.length).setValues([USER_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
  else if (sh.getLastColumn() < USER_HEAD.length) sh.getRange(1, 1, 1, USER_HEAD.length).setValues([USER_HEAD]).setFontWeight('bold');
  return sh;
}
function readUsers_() {
  var v = ensureUsers_().getDataRange().getDisplayValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) if (h[j]) o[h[j]] = v[i][j];
    out.push(o);
  }
  return out;
}
function normU_(u) { return String(u || '').trim().toLowerCase(); }
function findUser_(u) { u = normU_(u); return readUsers_().filter(function (x) { return x.username === u; })[0] || null; }
function writeUser_(o) {
  var sh = ensureUsers_(), row = USER_HEAD.map(function (k) { return o[k] == null ? '' : String(o[k]); });
  if (!o._row) o._row = sh.getLastRow() + 1;
  sh.getRange(o._row, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}
function hex_(bytes) { return bytes.map(function (b) { var h = ((b + 256) % 256).toString(16); return h.length < 2 ? '0' + h : h; }).join(''); }
function secret_() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())); }
/* token = base64(username|tv|exp|kind|jti) . HMAC  · kind d = desktop (idle 60 นาที / 8 ชม.) · m = มือถือ 1 กะ 12 ชม. */
function makeToken_(u, kind) {
  kind = kind === 'm' && SESS.mobileRoles.indexOf(u.role) >= 0 ? 'm' : 'd';
  var jti = Utilities.getUuid().replace(/-/g, ''), exp = Date.now() + (kind === 'm' ? SESS.mobileMaxH : SESS.deskMaxH) * 36e5;
  var payload = u.username + '|' + (u.tv || '0') + '|' + exp + '|' + kind + '|' + jti;
  if (kind === 'd') CacheService.getScriptCache().put('act_' + jti, '1', SESS.deskIdleMin * 60);
  return { token: Utilities.base64EncodeWebSafe(payload) + '.' + sign_(payload), exp: exp, kind: kind };
}
function authErr_(msg) { var e = new Error(msg); e.auth = true; return e; }
function authUser_(q) {
  if (!q.token || typeof q.token !== 'string' || q.token.length > 600) throw authErr_('กรุณาเข้าสู่ระบบ');
  var parts = String(q.token).split('.'), payload = '';
  try { payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString(); } catch (e) { }
  if (parts.length !== 2 || !payload || !safeEq_(sign_(payload), parts[1])) throw authErr_('เซสชันไม่ถูกต้อง — กรุณาเข้าสู่ระบบใหม่');
  var a = payload.split('|'), kind = a[3], jti = a[4];
  if (a.length !== 5 || !(+a[2] > Date.now()) || !/^[dm]$/.test(kind)) throw authErr_('เซสชันหมดอายุ — กรุณาเข้าสู่ระบบใหม่');
  if (prop_('RV_' + jti)) throw authErr_('ออกจากระบบแล้ว — กรุณาเข้าสู่ระบบใหม่');
  var c = CacheService.getScriptCache();
  if (kind === 'd') { if (!c.get('act_' + jti)) throw authErr_('ไม่มีการใช้งานเกิน ' + SESS.deskIdleMin + ' นาที — กรุณาเข้าสู่ระบบใหม่'); c.put('act_' + jti, '1', SESS.deskIdleMin * 60); }
  var u = findUser_(a[0]);
  if (!u || u.status !== 'active') throw authErr_('บัญชีถูกระงับ — ติดต่อ Admin');
  if (String(u.tv || '0') !== a[1]) throw authErr_(c.get('rvu_' + u.username) || 'เซสชันถูกยกเลิก — กรุณาเข้าสู่ระบบใหม่');
  if (kind === 'm' && SESS.mobileRoles.indexOf(u.role) < 0) throw authErr_('บทบาทของคุณเปลี่ยน — กรุณาเข้าสู่ระบบใหม่');
  if (u.role !== 'admin' && lockdown_()) throw authErr_('ระบบปิดใช้งานชั่วคราวเพื่อความปลอดภัย (Lockdown) — ติดต่อ Admin');
  u._exp = +a[2]; u._jti = jti; u._kind = kind;
  return u;
}
function safeEq_(x, y) { x = String(x); y = String(y); if (x.length !== y.length) return false; var r = 0; for (var i = 0; i < x.length; i++) r |= x.charCodeAt(i) ^ y.charCodeAt(i); return r === 0; }
function pub_(u) {
  return { username: u.username, name: u.name, email: u.email, phone: u.phone, role: u.role, access: u.access, services: u.services || '*', position: u.position || '',
    status: u.status, created: u.created, approvedBy: u.approvedBy, lastLogin: u.lastLogin, note: u.note };
}
/* access: "*" | "hospital:*" | "hospital:HOSP-01" (comma separated) */
function accList_(u) { return String(u.access || '').split(/[,\s]+/).filter(String); }
function hasAccess_(u, biz, site) {
  if (u.role === 'admin') return true;
  var a = accList_(u);
  return a.indexOf('*') >= 0 || a.indexOf(biz + ':*') >= 0 || (!!site && a.indexOf(biz + ':' + site) >= 0);
}
function svcList_(u) { var s = String(u.services || '*').trim(); return (!s || s === '*') ? null : s.split(/[,\s]+/).filter(String); }
function mySites_(u) { return listSites_().filter(function (s) { return hasAccess_(u, s.business, String(s.site)); }); }
function normAccess_(v) {
  var out = [];
  String(v || '').split(/[,\s]+/).filter(String).forEach(function (x) {
    if (x === '*') { out.push('*'); return; }
    var m = x.split(':'); var b = m[0]; business_(b);
    out.push(b + ':' + (!m[1] || m[1] === '*' ? '*' : siteCode_(m[1])));
  });
  return out.filter(function (x, i) { return out.indexOf(x) === i; }).join(',');
}
function normSvc_(v) {
  var s = String(v || '*').trim(); if (!s || s === '*') return '*';
  var a = s.split(/[,\s]+/).filter(function (x) { return SVC_KEYS.indexOf(x) >= 0; });
  return a.length ? a.join(',') : '*';
}
/** can an FM (or admin) manage this user? FM: only lower roles, only inside FM's own buildings / modules */
function covers_(me, access) {
  return accList_({ access: access }).every(function (x) {
    if (x === '*') return accList_(me).indexOf('*') >= 0 || me.role === 'admin';
    var m = x.split(':');
    return m[1] === '*' ? (me.role === 'admin' || accList_(me).indexOf('*') >= 0 || accList_(me).indexOf(m[0] + ':*') >= 0) : hasAccess_(me, m[0], m[1]);
  });
}
function canManage_(me, t) {
  if (me.role === 'admin') return true;
  if (me.role !== 'fm') return false;
  if (['sup', 'tech', 'client', 'requester'].indexOf(t.role) < 0) return false;
  if (!accList_(t).length || !covers_(me, t.access)) return false;
  var ms = svcList_(me), ts = svcList_(t);
  return !ms || (!!ts && ts.every(function (x) { return ms.indexOf(x) >= 0; }));
}
function activeAdmins_() { return readUsers_().filter(function (u) { return u.role === 'admin' && u.status === 'active'; }).length; }

var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function emailOk_(e, self) {
  e = String(e || '').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw new Error('กรุณาระบุอีเมลที่ถูกต้อง (ใช้รับรหัสเมื่อลืมรหัสผ่าน)');
  if (readUsers_().some(function (u) { return u.username !== self && String(u.email || '').trim().toLowerCase() === e; })) throw new Error('อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว');
  return e;
}
function findWho_(who) {
  who = String(who || '').trim().toLowerCase(); if (!who) return null;
  return readUsers_().filter(function (u) { return u.username === who || String(u.email || '').trim().toLowerCase() === who; })[0] || null;
}
function maskMail_(e) { var p = String(e).split('@'); return p[0].slice(0, 2) + '•••@' + p[1]; }
function usersList_(me) {
  need_(me.role === 'admin' || me.role === 'fm', 'เฉพาะ Admin / FM');
  var list = readUsers_().filter(function (u) { return u.username === me.username || canManage_(me, u); });
  return { ok: true, users: list.map(pub_), sites: me.role === 'admin' ? listSites_() : mySites_(me) };
}
function userSave_(me, q) {
  need_(me.role === 'admin' || me.role === 'fm', 'เฉพาะ Admin / FM');
  var d = q.user || {};
  if (!d.username && d.email) {   // V2.1: เพิ่มผู้ใช้ด้วยอีเมลอย่างเดียว → สร้าง username จากอีเมล
    var em0 = domainOk_(d.email), w0 = findWho_(em0);
    if (w0) throw new Error('อีเมลนี้มีบัญชีอยู่แล้ว (' + w0.username + ')');
    var b0 = em0.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 28) || 'user', u0 = b0.length < 3 ? b0 + 'usr' : b0;
    while (findUser_(u0)) u0 = b0.slice(0, 26) + (10 + +secDigits_(2) % 90);
    d.username = u0;
  }
  var un = normU_(d.username), ex = findUser_(un), isNew = !ex;
  if (isNew) need_(me.role === 'admin', 'เฉพาะ Admin เท่านั้นที่เพิ่มผู้ใช้ใหม่ได้');
  if (isNew && !/^[a-z0-9._-]{3,32}$/.test(un)) throw new Error('Username ใช้ a-z 0-9 . _ - ได้ 3–32 ตัว');
  if (ex && me.role !== 'admin' && !canManage_(me, ex)) throw new Error('ไม่มีสิทธิ์จัดการผู้ใช้นี้');
  var self = !!ex && ex.username === me.username, before = ex ? { role: ex.role, status: ex.status } : null;
  var o = ex || { username: un, created: now_(), salt: '', hash: '', tv: '1', lastLogin: '', approvedBy: '' };
  ['name', 'phone', 'note'].forEach(function (k) { if (d[k] != null) o[k] = String(d[k]).slice(0, 300); });
  if (d.email != null && (String(d.email).trim() || isNew)) o.email = emailOk_(d.email, un); else if (d.email != null) o.email = '';
  if (isNew && !o.email) throw new Error('กรุณาระบุอีเมล @' + ALLOWED_DOMAIN);
  if (isNew) domainOk_(o.email);
  var accBefore = ex ? String(ex.access || '') : '', svcBefore = ex ? String(ex.services || '*') : '*';
  if (d.role != null) { if (!ROLES[d.role]) throw new Error('บทบาทไม่ถูกต้อง'); o.role = d.role; }
  if (d.access != null) o.access = normAccess_(d.access);
  if (d.services != null) o.services = normSvc_(d.services);
  if (d.status != null) {
    if (['active', 'pending', 'disabled', 'rejected'].indexOf(d.status) < 0) throw new Error('สถานะไม่ถูกต้อง');
    if (o.status !== 'active' && d.status === 'active') o.approvedBy = me.username + ' · ' + now_().slice(0, 10);
    o.status = d.status;
  } else if (isNew) { o.status = 'active'; o.approvedBy = me.username + ' · ' + now_().slice(0, 10); }
  if (!o.role) o.role = 'requester';
  if (!o.services) o.services = '*';
  if (q.password) throw new Error('ระบบนี้ไม่ใช้รหัสผ่าน — ผู้ใช้เข้าสู่ระบบด้วยอีเมล + OTP');
  if (ex && before && (o.role !== before.role || String(o.access || '') !== accBefore || String(o.services || '*') !== svcBefore)) o.tv = String((+o.tv || 0) + 1);   // เปลี่ยนบทบาท/อาคาร/Module → session เดิมหลุดทันที
  if (isNew && !o.hash) o.salt = Utilities.getUuid();   // บัญชีอีเมล (OTP) ไม่มีรหัสผ่าน
  if (!o.name) o.name = un;
  if (self && (o.role !== before.role || o.status !== 'active')) throw new Error('ไม่สามารถเปลี่ยนบทบาท / ระงับบัญชีของตัวเอง');
  if (me.role !== 'admin' && !canManage_(me, o)) throw new Error('FM กำหนดได้เฉพาะ หัวหน้างาน / ช่าง / ลูกค้า / ผู้แจ้งงาน ภายในอาคารและ Module ของตนเอง');
  if (before && before.role === 'admin' && before.status === 'active' && (o.role !== 'admin' || o.status !== 'active') && activeAdmins_() <= 1) throw new Error('ต้องมี Admin ที่ใช้งานได้อย่างน้อย 1 คน');
  if (d.position != null) o.position = String(d.position).slice(0, 40);
  writeUser_(o);
  if ((isNew || before.status !== 'active') && o.status === 'active') notifyApproved_(o);
  if (before && before.status === 'active' && o.status !== 'active') o.tv = String((+o.tv || 0) + 1), writeUser_(o);   // ระงับ → ตัดทุกเซสชันทันที
  audit_(isNew ? 'userAdd' : 'userEdit', '', '', '', un + ' · ' + o.role + ' · ' + o.status);
  if (o.role === 'admin' && o.status === 'active' && (!before || before.role !== 'admin')) secEvent_('priv.grant', 'medium', o.email || un, 'ได้รับสิทธิ์ Admin โดย ' + me.username, 'แจ้ง Admin ทุกคน');
  return { ok: true, user: pub_(o) };
}
function userDelete_(me, q) {
  var u = findUser_(q.username);
  if (!u) throw new Error('ไม่พบผู้ใช้');
  need_(canManage_(me, u), 'ไม่มีสิทธิ์ลบผู้ใช้นี้');
  need_(u.username !== me.username, 'ไม่สามารถลบบัญชีของตัวเอง');
  if (u.role === 'admin' && u.status === 'active' && activeAdmins_() <= 1) throw new Error('ต้องมี Admin อย่างน้อย 1 คน');
  ensureUsers_().deleteRow(u._row);
  audit_('userDelete', '', '', '', u.username);
  return { ok: true };
}

/* ═════════════ registry: 1 spreadsheet per business + site ═════════════ */
function siteCode_(s) {
  s = String(s || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!s) throw new Error('ต้องระบุรหัสอาคาร (Site Code)');
  if (s.length > 40) throw new Error('รหัสอาคารยาวเกินไป');
  return s;
}
function business_(b) { if (!BUSINESS[b]) throw new Error('ประเภทธุรกิจไม่ถูกต้อง: ' + b); return b; }
function registry_() {
  var id = PropertiesService.getScriptProperties().getProperty('REG_ID');
  if (!id) throw new Error('ยังไม่ได้รัน setup() ใน Apps Script');
  return SpreadsheetApp.openById(id);
}
function rootFolder_() { return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('ROOT_ID')); }
function folder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function findSite_(site, biz) {
  var sh = registry_().getSheetByName('Sites'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]) === site && String(v[i][1]) === biz)
      return { row: i + 1, site: site, biz: biz, name: v[i][2], ssId: String(v[i][3]), url: String(v[i][4]), photoId: String(v[i][5]) };
  }
  return null;
}
function register_(q) {
  var site = siteCode_(q.site), biz = business_(q.business), name = String(q.siteName || '').slice(0, 120);
  var found = findSite_(site, biz);
  if (found) {
    if (name && name !== found.name) registry_().getSheetByName('Sites').getRange(found.row, 3).setValue(name);
    return { ok: true, created: false, site: site, business: biz, url: found.url, spreadsheetId: found.ssId };
  }
  var bizFolder = folder_(rootFolder_(), BUSINESS[biz]);
  var siteFolder = folder_(bizFolder, site);
  var photos = folder_(siteFolder, 'Photos');
  var ss = SpreadsheetApp.create('IFM_' + BUSINESS[biz] + '_' + site + (name ? ' — ' + name : ''));
  DriveApp.getFileById(ss.getId()).moveTo(siteFolder);
  var info = ss.getSheets()[0]; info.setName('_info');
  info.getRange(1, 1, 6, 2).setValues([
    ['Application', APP.NAME + ' V' + APP.VERSION], ['Business', BUSINESS[biz] + ' (' + biz + ')'], ['Site Code', site],
    ['Site Name', name], ['Created', new Date().toISOString()], ['Note', 'ข้อมูลของอาคารนี้เท่านั้น — 1 ชีตต่อ 1 ตาราง · แก้ไขผ่านแอป IFM']]);
  info.getRange(1, 1, 6, 1).setFontWeight('bold');
  var now = new Date().toISOString();
  registry_().getSheetByName('Sites').appendRow([site, biz, name, ss.getId(), ss.getUrl(), photos.getId(), now, '', 0]);
  audit_('register', biz, site, '', name);
  return { ok: true, created: true, site: site, business: biz, url: ss.getUrl(), spreadsheetId: ss.getId() };
}
/** ลบอาคารออกจากระบบ: โฟลเดอร์อาคาร (Spreadsheet + Photos) → ถังขยะ Drive (กู้คืนได้ 30 วัน) · ลบแถวใน Sites · ถอดสิทธิ์อาคารนี้จากผู้ใช้ */
function siteDelete_(q) {
  var site = siteCode_(q.site), biz = business_(q.business), s = findSite_(site, biz);
  if (!s) throw new Error('ไม่พบอาคาร ' + site);
  var trashed = '';
  try {
    var ps = DriveApp.getFileById(s.ssId).getParents();
    if (ps.hasNext()) { var fo = ps.next(); if (fo.getName() === site) { fo.setTrashed(true); trashed = 'folder'; } }
    if (!trashed) { DriveApp.getFileById(s.ssId).setTrashed(true); trashed = 'file'; }
  } catch (e) { trashed = 'not found'; }
  registry_().getSheetByName('Sites').deleteRow(s.row);
  var key = biz + ':' + site, n = 0;
  readUsers_().forEach(function (u) {
    var a = accList_(u); if (a.indexOf(key) < 0) return;
    u.access = a.filter(function (x) { return x !== key; }).join(','); writeUser_(u); n++;
  });
  audit_('siteDelete', biz, site, '', 'Drive → ถังขยะ (' + trashed + ') · ถอดสิทธิ์ ' + n + ' ผู้ใช้');
  return { ok: true, trashed: trashed, users: n };
}
function writeSummary_(sh, row, m) {
  var c0 = SITE_HEAD.length + 1;
  if (String(sh.getRange(1, c0).getValue()) !== SUM_HEAD[0]) sh.getRange(1, c0, 1, SUM_HEAD.length).setValues([SUM_HEAD]).setFontWeight('bold');
  var keys = { contractStatus: 'status' };
  sh.getRange(row, c0, 1, SUM_HEAD.length).setNumberFormat('@').setValues([SUM_HEAD.map(function (k) { var v = m[keys[k] || k]; return v == null ? '' : String(v).slice(0, 500); })]);
}
function listSites_(biz) {
  var v = registry_().getSheetByName('Sites').getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) if (v[i][0] && (!biz || v[i][1] === biz)) out.push({ site: String(v[i][0]), business: String(v[i][1]), name: String(v[i][2] || ''), url: String(v[i][4] || ''), lastSync: String(v[i][7] || '') });
  return out;
}
function audit_(action, biz, site, tables, note) {
  try { registry_().getSheetByName('AuditLog').appendRow([new Date().toISOString(), action, biz, site, tables, note || '', ME ? ME.username : '']); } catch (e) { }
}

/* ═════════════ push / pull (with role / building / module checks) ═════════════ */
function siteFor_(q, me) {
  var site = siteCode_(q.site), biz = business_(q.business);
  if (!hasAccess_(me, biz, site)) throw new Error('ไม่มีสิทธิ์เข้าถึงอาคาร ' + site + ' (' + BUSINESS[biz] + ')');
  return { site: site, biz: biz, s: findSite_(site, biz) };
}
function hasData_(ss) { return ss.getSheets().some(function (sh) { return sh.getName().charAt(0) !== '_' && sh.getLastRow() > 1; }); }
function push_(q, me) {
  var f = siteFor_(q, me), site = f.site, biz = f.biz, s = f.s;
  if (!s) {
    need_(me.role === 'admin', 'อาคารนี้ยังไม่มี Spreadsheet — ให้ Admin กด “สร้าง / เชื่อม Spreadsheet อาคารนี้” ก่อน');
    register_(q); s = findSite_(site, biz);
  }
  var ss = SpreadsheetApp.openById(s.ssId), photos = DriveApp.getFolderById(s.photoId);
  var role = me.role, mgr = role === 'admin' || role === 'fm', canDel = mgr || role === 'sup', newOnly = role === 'client' || role === 'requester';
  var svcs = svcList_(me), inSvc = function (v) { return !svcs || svcs.indexOf(String(v)) >= 0; };
  if (!mgr && !hasData_(ss)) throw new Error('Sheet ของอาคารนี้ยังว่าง — ให้ Admin / FM ส่งข้อมูลตั้งต้นก่อน');
  // Row-level sync: each table arrives as { rows, deleted, full }.
  //  full=true  → replace the whole sheet with rows (first upload / "send all") — Admin / FM only
  //  full=false → rows are only the rows this device changed or added (upsert by id),
  //               deleted = ids this device removed; rows saved by other devices are kept.
  // Rows the user has no right to change are ignored; the merged table is always returned,
  // so the device adopts the server copy.
  var tables = q.tables || {}, result = {}, names = [], total = 0, skipped = 0;
  Object.keys(tables).forEach(function (name) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(name)) throw new Error('ชื่อตารางไม่ถูกต้อง: ' + name);
    if (newOnly && name !== 'tickets') return;
    if (ENT_SVC[name] && !inSvc(ENT_SVC[name])) return;
    if (!mgr && (name === 'staff' || name === 'vendors' || name === 'kpiCustom')) return;
    var t = tables[name];
    var rows = Array.isArray(t) ? t : (t && Array.isArray(t.rows) ? t.rows : []);
    var full = mgr && (Array.isArray(t) || !!(t && t.full));
    var finalRows;
    if (full) { media_(rows, photos); finalRows = rows; }
    else {
      var sh = ss.getSheetByName(name), cur = sh ? readTable_(sh) : [];
      var del = {};
      if (canDel) ((t && t.deleted) || []).forEach(function (x) { del[String(x)] = 1; });
      cur = cur.filter(function (r) {
        if (!del[String(r.id || '')]) return true;
        if (r.service != null && r.service !== '' && !inSvc(r.service)) { skipped++; return true; }   // other module's row: keep
        return false;
      });
      var at = {}; cur.forEach(function (r, i) { at[String(r.id)] = i; });
      var fresh = [], ok = [];
      rows.forEach(function (r) {
        var id = String(r && r.id || ''); if (!id) return;
        if (at[id] != null) {
          var old = cur[at[id]];
          if (newOnly || (old.service != null && old.service !== '' && !inSvc(old.service))) { skipped++; return; }
          cur[at[id]] = r; ok.push(r);
        } else { fresh.push(r); ok.push(r); }
      });
      media_(ok, photos);
      finalRows = fresh.concat(cur);
    }
    writeTable_(ss, name, finalRows);
    result[name] = finalRows;
    names.push(name); total += finalRows.length;
  });
  var cfgSaved = !!(q.config && mgr);
  if (cfgSaved) writeConfig_(ss, q.config);
  var reg = registry_().getSheetByName('Sites');
  reg.getRange(s.row, 8).setValue(new Date().toISOString());
  if (q.siteName && mgr) reg.getRange(s.row, 3).setValue(String(q.siteName).slice(0, 120));
  if (mgr && q.summary && typeof q.summary === 'object') writeSummary_(reg, s.row, q.summary);
  if (names.length || cfgSaved) audit_('push', biz, site, names.join(','), total + ' rows' + (cfgSaved ? ' + config' : '') + (skipped ? ' · ข้าม ' + skipped + ' แถว (ไม่มีสิทธิ์)' : ''));
  return { ok: true, url: s.url, pushed: names, skipped: skipped, tables: result };
}
function pull_(q, me) {
  var f = siteFor_(q, me), s = f.s;
  if (!s) {
    if (me.role === 'admin') return { ok: true, empty: true };
    throw new Error('อาคารนี้ยังไม่มี Spreadsheet — ติดต่อ Admin');
  }
  var ss = SpreadsheetApp.openById(s.ssId), tables = {}, config = null, n = 0;
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName();
    if (name === '_config') { config = readConfig_(sh); return; }
    if (name.charAt(0) === '_') return;   // _info · _iot · _iotlog are server-side only
    tables[name] = readTable_(sh); n += tables[name].length;
  });
  return { ok: true, empty: !n && !config, url: me.role === 'admin' || me.role === 'fm' ? s.url : '', tables: tables, config: config };
}

/* ═════════════ sheet helpers ═════════════ */
function cellOut_(v) {
  if (v === null || v === undefined) return '';
  var s = (typeof v === 'object') ? JSON.stringify(v) : String(v);
  if (s.length > MAX_CELL) s = s.slice(0, MAX_CELL);
  if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;   // กัน Formula injection (=, +, -, @)
  return s;
}
function cellIn_(s) {
  if (s === '' || s === null || s === undefined) return '';
  s = String(s);
  var c = s.charAt(0);
  if ((c === '[' || c === '{') && s.length > 1) { try { return JSON.parse(s); } catch (e) {} }
  return s;
}
function writeTable_(ss, name, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var keys = ['id'];
  rows.forEach(function (r) { Object.keys(r || {}).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
  var values = [keys].concat(rows.map(function (r) { return keys.map(function (k) { return cellOut_(r[k]); }); }));
  sh.clearContents();
  var rng = sh.getRange(1, 1, values.length, keys.length);
  rng.setNumberFormat('@');          // keep dates / codes as text exactly as the app sent them
  rng.setValues(values);
  sh.getRange(1, 1, 1, keys.length).setFontWeight('bold');
  sh.setFrozenRows(1);
}
function readTable_(sh) {
  var v = sh.getDataRange().getDisplayValues();
  if (v.length < 2) return [];
  var head = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var row = v[i]; if (!row.join('')) continue;
    var o = {};
    for (var j = 0; j < head.length; j++) if (head[j]) o[head[j]] = cellIn_(row[j]);
    out.push(o);
  }
  return out;
}
function writeConfig_(ss, cfg) {
  var sh = ss.getSheetByName('_config') || ss.insertSheet('_config');
  var rows = [['key', 'value']];
  Object.keys(cfg).forEach(function (k) { rows.push([k, cellOut_(JSON.stringify(cfg[k] === undefined ? null : cfg[k]))]); });
  sh.clearContents();
  var rng = sh.getRange(1, 1, rows.length, 2); rng.setNumberFormat('@'); rng.setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
}
function readConfig_(sh) {
  var v = sh.getDataRange().getDisplayValues(), o = {}, n = 0;
  for (var i = 1; i < v.length; i++) { if (!v[i][0]) continue; try { o[v[i][0]] = JSON.parse(v[i][1]); n++; } catch (e) {} }
  return n ? o : null;
}

/* ═════════════ photos & signatures → Drive (Sheets cells are limited to 50k chars) ═════════════ */
function media_(rows, folder) {
  var changed = [];
  rows.forEach(function (r) {
    if (!r) return;
    var hit = false;
    Object.keys(r).forEach(function (k) {
      var v = r[k];
      if (typeof v === 'string' && v.indexOf('data:image/') === 0) { r[k] = saveImage_(v, folder, r.id + '_' + k); hit = true; }
      else if (Array.isArray(v)) {
        r[k] = v.map(function (x, i) {
          if (typeof x === 'string' && x.indexOf('data:image/') === 0) { hit = true; return saveImage_(x, folder, r.id + '_' + k + (i + 1)); }
          return x;
        });
      }
    });
    if (hit) changed.push(r);
  });
  return changed;
}
function saveImage_(dataUrl, folder, name) {
  var m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+\/=]+)$/.exec(dataUrl);   // ไม่รับ SVG (ฝังสคริปต์ได้)
  if (!m) return '';
  var ext = m[1].indexOf('png') > 0 ? '.png' : '.jpg';
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], String(name).replace(/[^A-Za-z0-9_-]/g, '_') + ext));
  try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* เฉพาะคนในองค์กร (@imatomstech.com) — ถ้านโยบายโดเมนไม่อนุญาต ไฟล์จะเป็นส่วนตัว */ }
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
}


/* ═══════════════════════════════════════════════════════════════════════
 *  V2.0 · 3D-iFM Workplace — OTP e-mail login · Buildings registry · IoT
 * ═══════════════════════════════════════════════════════════════════════ */

/* ───────────── session refresh / revoke ───────────── */
function me_(me, q) {
  return { ok: true, user: pub_(me), sites: mySites_(me), exp: me._exp, kind: me._kind, idleMin: me._kind === 'd' ? SESS.deskIdleMin : 0 };
}
/** ออกจากระบบ: token นี้ใช้ไม่ได้ทันที (เก็บรายการยกเลิกจนกว่า token จะหมดอายุ) */
function logout_(me) {
  PropertiesService.getScriptProperties().setProperty('RV_' + me._jti, String(me._exp));
  CacheService.getScriptCache().remove('act_' + me._jti);
  audit_('logout', '', '', '', me._kind === 'm' ? 'mobile' : 'desktop');
  return { ok: true };
}
function logoutAll_(me) {
  me.tv = String((+me.tv || 0) + 1); writeUser_(me); audit_('logoutAll', '', '', '', '');
  return { ok: true };
}

/* ───────────── OTP e-mail login (@imatomstech.com) ───────────── */
function domainOk_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('กรุณาระบุอีเมลให้ถูกต้อง');
  var dom = (PropertiesService.getScriptProperties().getProperty('ALLOWED_DOMAIN') || ALLOWED_DOMAIN).toLowerCase();
  if (email.split('@')[1] !== dom) throw new Error('ใช้ได้เฉพาะอีเมล @' + dom + ' เท่านั้น');
  return email;
}
function otpHash_(email, code) { return sign_('otp|' + email + '|' + code); }
function otpQuota_() {
  var p = PropertiesService.getScriptProperties(), k = 'OTPN_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd'), n = +(p.getProperty(k) || 0);
  if (n >= OTP_DAILY_CAP) throw new Error('วันนี้ส่งรหัส OTP ครบโควตาแล้ว — ติดต่อ Admin');
  p.setProperty(k, String(n + 1));
}
function otpMail_(to, name, code, title, line) {
  MailApp.sendEmail({
    to: to, name: 'iMATOMs 3D-iFM', subject: title + ' — ' + code,
    htmlBody: '<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">' +
      '<div style="background:#0d1b30;color:#fff;padding:18px 22px"><div style="color:#e69a3c;font-size:12px;letter-spacing:3px">iMATOMs</div><div style="font-size:20px;font-weight:bold">3D-IFM · iMATOMs</div></div>' +
      '<div style="padding:22px"><p>สวัสดีคุณ ' + String(name || '').replace(/[<>&]/g, '') + ',</p><p>' + line + '</p>' +
      '<div style="font-size:34px;font-weight:bold;letter-spacing:8px;text-align:center;background:#fff7ed;color:#ea580c;border-radius:10px;padding:14px;margin:16px 0">' + code + '</div>' +
      '<p style="color:#64748b;font-size:13px">รหัสใช้ได้ 10 นาที ใช้ได้ครั้งเดียว · ห้ามบอกรหัสนี้กับผู้อื่น · ถ้าคุณไม่ได้เป็นผู้ขอ ไม่ต้องทำอะไร</p></div></div>'
  });
}
/** purpose: 'login' (บัญชีที่อนุมัติแล้ว) | 'signup' (ยืนยันอีเมลก่อนส่งคำขอสิทธิ์) */
function otpReq_(q) {
  var email; try { email = domainOk_(q.email); } catch (e) { if (cnt_('c:nondom', 3600) === 10) secEvent_('auth.enum', 'medium', 'หลายอีเมล', 'ขอ OTP ด้วยอีเมลนอกโดเมน ≥10 ครั้ง/ชม.', 'ปฏิเสธ'); throw e; }
  var purpose = 'login', c = CacheService.getScriptCache();
  if (c.get('olock_' + email)) { audit_('otpLocked', '', '', '', maskMail_(email)); return { ok: true, sent: true, message: 'ถ้าอีเมล ' + maskMail_(email) + ' ได้รับสิทธิ์ใช้งาน ระบบได้ส่งรหัส 6 หลักไปแล้ว' }; }
  var rk = 'oq_' + email, n = +(c.get(rk) || 0);
  if (n >= 3) { if (cnt_('c:flood:' + email, 3600) === 1) { secEvent_('otp.flood', 'medium', email, 'ขอ OTP เกิน 3 ครั้ง/15 นาที', 'บล็อก 15 นาที · แจ้งเจ้าของอีเมล'); notifyUser_(email, 'มีการขอรหัสเข้าสู่ระบบบัญชีของคุณถี่ผิดปกติ — ถ้าไม่ใช่คุณ ให้แจ้ง Admin / IT Service Desk'); } throw new Error('ขอรหัสบ่อยเกินไป — กรุณารอ 15 นาทีแล้วลองใหม่'); }
  if (cnt_('c:otpglobal', 3600) > 150) { if (cnt_('c:gflood', 3600) === 1) secEvent_('otp.globalflood', 'critical', 'ทั้งระบบ', 'ขอ OTP ทั้งระบบเกิน 150 ครั้ง/ชม.', 'หยุดส่งอีเมลชั่วคราว 1 ชม.'); throw new Error('ระบบได้รับคำขอมากผิดปกติ — ลองใหม่ภายหลัง'); }
  var u = findWho_(email);
  var generic = { ok: true, sent: true, message: 'ถ้าอีเมล ' + maskMail_(email) + ' ได้รับสิทธิ์ใช้งาน ระบบได้ส่งรหัส 6 หลักไปแล้ว (ใช้ได้ 10 นาที) · ไม่ได้รับภายใน 3 นาที ให้ดูใน Junk/Spam หรือติดต่อ Admin' };
  c.put(rk, String(n + 1), 900);
  if (purpose === 'login') {
    if (!u || u.status !== 'active') { ME = null; audit_('otpDenied', '', '', '', maskMail_(email) + ' · ' + (u ? u.status : 'ไม่มีในรายชื่อ')); if (cnt_('c:uninv', 3600) === 10) secEvent_('auth.enum', 'high', 'หลายอีเมล', 'ขอ OTP ด้วยอีเมลที่ไม่ได้รับเชิญ ≥10 ครั้ง/ชม. (ล่าสุด ' + maskMail_(email) + ') — สงสัยไล่เดาอีเมลพนักงาน', 'ตอบข้อความกลาง ไม่ส่งอีเมล'); return generic; }
    if (u.role !== 'admin' && lockdown_()) throw new Error('ระบบปิดรับการเข้าสู่ระบบชั่วคราวเพื่อความปลอดภัย — ติดต่อ Admin');
  } else {
    need_(signupOn_(), INVITE_ONLY_MSG);
    if (u) throw new Error(u.status === 'pending' ? 'อีเมลนี้ส่งคำขอแล้ว — รอ Admin อนุมัติ' : 'อีเมลนี้มีบัญชีแล้ว — เข้าสู่ระบบด้วยอีเมลได้เลย');
  }
  otpQuota_();
  var code = secDigits_(6);
  c.put('ot_' + purpose + '_' + email, JSON.stringify({ h: otpHash_(email, code), n: 0 }), 600);
  otpMail_(email, u ? (u.name || u.username) : email, code, purpose === 'login' ? 'รหัสเข้าสู่ระบบ 3D-iFM' : 'รหัสยืนยันอีเมล (ขอสิทธิ์ใช้งาน)',
    purpose === 'login' ? 'ใช้รหัสนี้เพื่อเข้าสู่ระบบ 3D-iFM:' : 'ใช้รหัสนี้เพื่อยืนยันอีเมลและส่งคำขอสิทธิ์ใช้งาน:');
  ME = u; audit_('otpReq', '', '', '', purpose + ' → ' + maskMail_(email));
  return purpose === 'login' ? generic : { ok: true, sent: true, message: 'ส่งรหัส 6 หลักไปที่ ' + maskMail_(email) + ' แล้ว (ใช้ได้ 10 นาที)' };
}
function otpCheck_(purpose, email, code) {
  var c = CacheService.getScriptCache(), key = 'ot_' + purpose + '_' + email, raw = c.get(key), bad = 'รหัสไม่ถูกต้องหรือหมดอายุ — ขอรหัสใหม่ได้';
  if (!raw) throw new Error(bad);
  var st = JSON.parse(raw);
  if (st.n >= 5) { c.remove(key); throw new Error('กรอกรหัสผิดเกิน 5 ครั้ง — กรุณาขอรหัสใหม่'); }
  if (otpHash_(email, String(code || '').trim()) !== st.h) { st.n++; c.put(key, JSON.stringify(st), 600); throw new Error('รหัสไม่ถูกต้อง (เหลือ ' + (5 - st.n) + ' ครั้ง)'); }
  c.remove(key);
}
function otpVerify_(q) {
  var email = domainOk_(q.email), c = CacheService.getScriptCache();
  if (c.get('olock_' + email)) throw new Error('อีเมลนี้ถูกล็อกชั่วคราว ' + OTP_LOCK.lockMin + ' นาที เพราะกรอกรหัสผิดหลายครั้ง');
  try { otpCheck_('login', email, q.code); }
  catch (e) {
    var f = cnt_('ofail_' + email, 1800);
    if (f >= OTP_LOCK.failN && !c.get('olock_' + email)) {
      c.put('olock_' + email, '1', OTP_LOCK.lockMin * 60);
      secEvent_('auth.bruteforce', 'high', email, 'กรอก OTP ผิด ' + f + ' ครั้งใน 30 นาที — สงสัยเดารหัส', 'ล็อกอีเมล ' + OTP_LOCK.lockMin + ' นาที · แจ้งเจ้าของบัญชี');
      notifyUser_(email, 'มีการพยายามเข้าสู่ระบบบัญชีของคุณโดยกรอกรหัสผิดหลายครั้ง ระบบล็อกบัญชีชั่วคราวแล้ว — ถ้าไม่ใช่คุณ ให้แจ้ง Admin / IT Service Desk และห้ามส่งรหัส OTP ให้ผู้ใด');
    }
    throw e;
  }
  c.remove('ofail_' + email);
  var u = findWho_(email);
  if (!u || u.status !== 'active') throw new Error('รหัสไม่ถูกต้องหรือหมดอายุ — ขอรหัสใหม่ได้');
  if (u.role !== 'admin' && lockdown_()) throw new Error('ระบบปิดรับการเข้าสู่ระบบชั่วคราวเพื่อความปลอดภัย — ติดต่อ Admin');
  var client = String(q.client || '').slice(0, 80);
  var lastC = c.get('lc_' + u.username);
  if (lastC && client && lastC !== client) secEvent_('login.newdevice', 'low', email, 'เข้าสู่ระบบจากอุปกรณ์/เบราว์เซอร์ใหม่: ' + client, 'บันทึกไว้');
  var t = makeToken_(u, q.device === 'mobile' ? 'm' : 'd');
  u.lastLogin = now_(); writeUser_(u); c.put('lc_' + u.username, client, 21600);
  ME = u; audit_('loginOtp', '', '', '', client + ' · ' + (t.kind === 'm' ? 'มือถือ ' + SESS.mobileMaxH + ' ชม.' : 'desktop idle ' + SESS.deskIdleMin + ' นาที / ' + SESS.deskMaxH + ' ชม.'));
  return { ok: true, token: t.token, exp: t.exp, kind: t.kind, idleMin: t.kind === 'd' ? SESS.deskIdleMin : 0, days: (t.exp - Date.now()) / 864e5, user: pub_(u), sites: mySites_(u) };
}
/* position → role + default module (ผู้ใช้ติ๊กบริการเพิ่ม/ลดได้ · Admin ปรับตอนอนุมัติ) */
var POSITIONS = {
  tech_eng: ['ช่างซ่อมบำรุง (M&E)', 'tech', 'eng'], tech_fac: ['ช่างอาคาร / Facility', 'tech', 'fac'], hk: ['แม่บ้าน / ทำความสะอาด', 'tech', 'hk'],
  sec: ['รปภ. / รักษาความปลอดภัย', 'tech', 'sec'], gdn: ['คนสวน / ภูมิทัศน์', 'tech', 'gdn'], lin: ['งานผ้า / ซักรีด', 'tech', 'lin'],
  pest: ['กำจัดแมลง / Pest Control', 'tech', 'pest'], sup: ['หัวหน้างาน', 'sup', ''], fm: ['ผู้จัดการอาคาร (FM)', 'fm', '*'],
  tenant: ['ผู้เช่า / ผู้แจ้งงาน', 'requester', '*'], client: ['เจ้าของอาคาร / ผู้บริหาร', 'client', '*']
};
function otpSignup_(q) {   // ปิดถาวร (Invite-only) — ไม่มี route เรียกถึงแล้ว
  throw new Error(INVITE_ONLY_MSG);
  var d = q.user || {}, email = domainOk_(d.email || q.email);
  if (findWho_(email)) throw new Error('อีเมลนี้มีบัญชีหรือส่งคำขอแล้ว');
  otpCheck_('signup', email, q.code);
  if (!String(d.name || '').trim()) throw new Error('กรุณาระบุชื่อ-นามสกุล');
  if (readUsers_().filter(function (u) { return u.status === 'pending'; }).length >= 100) throw new Error('มีผู้รออนุมัติจำนวนมาก — ติดต่อ Admin โดยตรง');
  var pos = POSITIONS[d.position] ? d.position : 'tenant', P = POSITIONS[pos];
  var un = email.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 28) || 'user';
  while (findUser_(un)) un = un.slice(0, 26) + (10 + +secDigits_(2) % 90);
  var acc = [];
  String(d.sites || '').split(/[,\s]+/).filter(String).forEach(function (x) {
    var m = x.split(':'), b = BUSINESS[m[1] ? m[0] : 'workplace'] ? (m[1] ? m[0] : 'workplace') : 'workplace', sc = siteCode_(m[1] || m[0]);
    if (acc.indexOf(b + ':' + sc) < 0) acc.push(b + ':' + sc);
  });
  var svc = normSvc_(d.services || P[2] || '*');
  var u = { username: un, name: String(d.name).trim().slice(0, 100), email: email, phone: String(d.phone || '').slice(0, 40), role: P[1], access: acc.join(','),
    services: svc, status: 'pending', salt: Utilities.getUuid(), hash: '', created: now_(), approvedBy: '', lastLogin: '',
    note: ('[' + P[0] + '] ' + String(d.note || '')).slice(0, 300), tv: '1', position: pos };
  writeUser_(u);
  ME = u; audit_('signupOtp', 'workplace', acc.join(' '), '', P[0]);
  notifyAdmins_(u, P[0]);
  return { ok: true, pending: true, username: un };
}
function notifyAdmins_(u, posName) {
  try {
    var to = readUsers_().filter(function (a) {
      if (a.status !== 'active' || !EMAIL_RE.test(String(a.email || ''))) return false;
      if (a.role === 'admin') return true;
      return a.role === 'fm' && accList_(u).some(function (x) { var m = x.split(':'); return hasAccess_(a, m[0], m[1]); });
    }).map(function (a) { return a.email; });
    if (!to.length) return;
    MailApp.sendEmail({ to: to.slice(0, 20).join(','), name: 'iMATOMs 3D-iFM', subject: '📝 คำขอสิทธิ์ใช้งานใหม่ — ' + u.name + ' (' + posName + ')',
      htmlBody: '<div style="font-family:Arial,sans-serif"><p><b>' + String(u.name).replace(/[<>&]/g, '') + '</b> (' + u.email + ') ขอสิทธิ์ใช้งาน 3D-iFM</p><ul><li>ตำแหน่ง: ' + posName +
        '</li><li>อาคาร: ' + (u.access || '—') + '</li><li>บริการ: ' + u.services + '</li><li>โทร: ' + (u.phone || '—') + '</li></ul><p>เปิดแอป → เมนู “ผู้ใช้งาน &amp; สิทธิ์” เพื่ออนุมัติ / ปฏิเสธ</p></div>' });
  } catch (e) { }
}
function notifyApproved_(u) {
  try {
    if (!EMAIL_RE.test(String(u.email || ''))) return;
    MailApp.sendEmail({ to: u.email, name: 'iMATOMs 3D-iFM', subject: '✅ คุณได้รับสิทธิ์ใช้งาน iMATOMs 3D-iFM',
      htmlBody: '<div style="font-family:Arial,sans-serif"><p>สวัสดีคุณ ' + String(u.name || '').replace(/[<>&]/g, '') + ',</p><p>คุณได้รับสิทธิ์ใช้งานแอป iMATOMs 3D-iFM แล้ว — เปิดแอปแล้วเข้าสู่ระบบด้วยอีเมล <b>' + u.email + '</b> ระบบจะส่งรหัส 6 หลักมาที่อีเมลนี้</p>' + (prop_('APP_URL') ? '<p><a href="' + prop_('APP_URL') + '" style="background:#ea580c;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">เปิดแอป 3D-iFM</a></p>' : '') + '<p style="color:#64748b;font-size:12px">ห้ามส่งต่อรหัส OTP ให้ผู้อื่น · ถ้าคุณไม่ได้เกี่ยวข้อง ให้แจ้ง Admin</p><p>สิทธิ์อาคาร: ' + (u.access || '—') + '<br>บริการ: ' + (u.services || '*') + '</p></div>' });
  } catch (e) { }
}

/* ───────────── Buildings registry (Workplace group) ───────────── */
var BLDG_HEAD = ['code', 'business', 'name', 'type', 'floors', 'basements', 'status', 'color', 'x', 'z', 'services', 'address', 'campus', 'updated'];
var BLDG_DEF = [
  ['IDC', 'workplace', 'iMATOMs Demo Campus', 'campus', 5, 0, 'active', '#E69A3C', 0, 0, '*', 'Bangkok, Thailand', 'Innovation Tower · Tech Hub · Learning Center · Car Park'],
  ['DT1', 'workplace', 'Demo Tower 1', 'tower', 24, 0, 'planned', '#3B82F6', 34, -6, '*', '', ''],
  ['DT2', 'workplace', 'Demo Tower 2', 'tower', 18, 0, 'planned', '#A855F7', 40, 10, '*', '', '']
];
function ensureBuildings_(reg) {
  reg = reg || registry_();
  var sh = reg.getSheetByName('Buildings');
  if (!sh) {
    sh = reg.insertSheet('Buildings');
    sh.getRange(1, 1, 1, BLDG_HEAD.length).setValues([BLDG_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1);
    var t = now_();
    sh.getRange(2, 1, BLDG_DEF.length, BLDG_HEAD.length).setNumberFormat('@').setValues(BLDG_DEF.map(function (r) { return r.concat([t]).map(String); }));
  }
  return sh;
}
function readBuildings_() {
  var v = ensureBuildings_().getDataRange().getDisplayValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var o = { _row: i + 1 }; for (var j = 0; j < h.length; j++) if (h[j]) o[h[j]] = v[i][j];
    ['floors', 'basements', 'x', 'z'].forEach(function (k) { o[k] = +o[k] || 0; });
    out.push(o);
  }
  return out;
}
function bldgSave_(q) {
  var b = q.building || {}, code = siteCode_(b.code), biz = business_(b.business || 'workplace');
  var sh = ensureBuildings_(), list = readBuildings_(), ex = list.filter(function (x) { return x.code === code && x.business === biz; })[0];
  var o = ex || { code: code, business: biz };
  ['name', 'type', 'status', 'color', 'services', 'address', 'campus'].forEach(function (k) { if (b[k] != null) o[k] = String(b[k]).slice(0, 200); });
  ['floors', 'basements', 'x', 'z'].forEach(function (k) { if (b[k] != null && !isNaN(+b[k])) o[k] = Math.max(-500, Math.min(500, +b[k])); });
  if (['active', 'planned', 'hidden'].indexOf(o.status) < 0) o.status = 'planned';
  o.updated = now_();
  var row = BLDG_HEAD.map(function (k) { return o[k] == null ? '' : String(o[k]); }), r = ex ? ex._row : sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  var reg = null;
  if (b.createSheet) reg = register_({ site: code, business: biz, siteName: o.name });
  audit_(ex ? 'bldgEdit' : 'bldgAdd', biz, code, '', o.name + ' · ' + o.status);
  return { ok: true, building: o, spreadsheet: reg ? reg.url : '' };
}
function bldgDelete_(q) {
  var code = siteCode_(q.code), biz = business_(q.business || 'workplace');
  var ex = readBuildings_().filter(function (x) { return x.code === code && x.business === biz; })[0];
  if (!ex) throw new Error('ไม่พบอาคาร');
  ensureBuildings_().deleteRow(ex._row);
  audit_('bldgDelete', biz, code, '', 'ลบจากรายการอาคาร (Spreadsheet ยังอยู่ — ลบได้ที่ Settings)');
  return { ok: true };
}

/* ───────────── IoT: ingest from devices · latest · history ───────────── */
/* อุปกรณ์ส่ง POST JSON: { action:'iot', business:'workplace', site:'IDC', key:'<IoT Key>', dev:'IOT-001', v:{ level:72.5 } }
   หรือแบบ Gateway: { action:'iot', business, site, key, readings:[ {dev:'IOT-001', v:{…}}, … ] } (สูงสุด 20 รายการ/ครั้ง)        */
var IOT_DEF = {   // default alarm limits (override per device in sheet iotDev › column th as JSON)
  water: { level: { lo: 30, lolo: 15 } },
  iaq: { temp: { hi: 27, hihi: 30 }, humi: { hi: 65, hihi: 75 }, pm25: { hi: 37.5, hihi: 75 }, co2: { hi: 1000, hihi: 1500 } },
  mdb: { v: { lo: 370, hi: 420 }, pf: { lo: 0.85 } },
  ac: {},
  gen: { fuel: { lo: 40, lolo: 25 }, batt: { lo: 24 } }
};
function iotKeyGet_(biz, site, rotate) {
  var p = PropertiesService.getScriptProperties(), k = 'IOT_' + biz + '_' + site, v = p.getProperty(k);
  if (!v || rotate) { v = 'IOT-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20); p.setProperty(k, v); }
  return v;
}
function iotKeyAction_(q, me) {
  need_(me.role === 'admin' || me.role === 'fm', 'เฉพาะ Admin / FM');
  var f = siteFor_(q, me);
  var k = iotKeyGet_(f.biz, f.site, !!q.rotate);
  if (q.rotate) audit_('iotKeyRotate', f.biz, f.site, '', '');
  return { ok: true, key: k };
}
function iotSheets_(ss) {
  var a = ss.getSheetByName('_iot'), b = ss.getSheetByName('_iotlog');
  if (!a) { a = ss.insertSheet('_iot'); a.getRange(1, 1, 1, 4).setValues([['dev', 'time', 'values', 'alarm']]).setFontWeight('bold'); a.setFrozenRows(1); }
  if (!b) { b = ss.insertSheet('_iotlog'); b.getRange(1, 1, 1, 3).setValues([['time', 'dev', 'values']]).setFontWeight('bold'); b.setFrozenRows(1); }
  return { cur: a, log: b };
}
function iotDevices_(ss, biz, site) {
  var c = CacheService.getScriptCache(), k = 'iotd_' + biz + '_' + site, raw = c.get(k);
  if (raw) return JSON.parse(raw);
  var sh = ss.getSheetByName('iotDev'), out = {};
  if (sh) readTable_(sh).forEach(function (r) { if (r.id) out[r.id] = { name: r.name, type: r.type, area: r.area, th: r.th && typeof r.th === 'object' ? r.th : null }; });
  c.put(k, JSON.stringify(out), 600);
  return out;
}
function iotAlarm_(dev, v) {
  var lim = (dev && dev.th) || IOT_DEF[(dev && dev.type) || ''] || {}, out = [];
  Object.keys(lim).forEach(function (m) {
    var x = +v[m], L = lim[m]; if (v[m] == null || isNaN(x)) return;
    if (L.lolo != null && x <= L.lolo) out.push(m + ' ' + x + ' ≤ ' + L.lolo + ' (วิกฤต)');
    else if (L.hihi != null && x >= L.hihi) out.push(m + ' ' + x + ' ≥ ' + L.hihi + ' (วิกฤต)');
    else if (L.lo != null && x < L.lo) out.push(m + ' ' + x + ' < ' + L.lo);
    else if (L.hi != null && x > L.hi) out.push(m + ' ' + x + ' > ' + L.hi);
  });
  return out.join(' · ');
}
function iotIngest_(q) {
  var biz = business_(q.business || 'workplace'), site = siteCode_(q.site), c = CacheService.getScriptCache();
  var p = PropertiesService.getScriptProperties(), key = p.getProperty('IOT_' + biz + '_' + site);
  if (!key || !safeEq_(String(q.key || ''), key)) { idsBadIot_(biz + ':' + site); Utilities.sleep(800); throw new Error('IoT Key ไม่ถูกต้อง'); }
  var s = findSite_(site, biz); if (!s) throw new Error('ไม่พบอาคาร ' + site);
  var list = Array.isArray(q.readings) ? q.readings.slice(0, 20) : [{ dev: q.dev, v: q.v || q.values, t: q.t }];
  var ss = SpreadsheetApp.openById(s.ssId), sh = iotSheets_(ss), devs = iotDevices_(ss, biz, site);
  var cur = sh.cur.getDataRange().getDisplayValues(), at = {}; for (var i = 1; i < cur.length; i++) at[cur[i][0]] = i + 1;
  var t = now_(), logRows = [], acc = 0, skipped = 0, alarms = [];
  var lk = 'iotl_' + biz + '_' + site, latest = JSON.parse(c.get(lk) || '{}');
  list.forEach(function (r) {
    var dev = String(r && r.dev || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); if (!dev) return;
    if (c.get('iotr_' + site + '_' + dev)) { skipped++; return; }   // ≥ 8 s between readings per device
    c.put('iotr_' + site + '_' + dev, '1', 8);
    var v = {}, n = 0;
    Object.keys(r.v || {}).forEach(function (k) {
      if (n >= 16 || !/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(k)) return;
      var x = +r.v[k]; if (isFinite(x)) { v[k] = Math.round(x * 1000) / 1000; n++; }
    });
    if (!n) return;
    var json = JSON.stringify(v), al = iotAlarm_(devs[dev], v);
    if (at[dev]) {
      var was = String(sh.cur.getRange(at[dev], 4).getDisplayValue() || '');
      sh.cur.getRange(at[dev], 2, 1, 3).setNumberFormat('@').setValues([[t, json, al]]);
      if (al && !was) alarms.push({ dev: dev, msg: al });
    } else { sh.cur.appendRow([dev, t, json, al]); at[dev] = sh.cur.getLastRow(); if (al) alarms.push({ dev: dev, msg: al }); }
    latest[dev] = { t: t, v: v, a: al };
    logRows.push([t, dev, json]); acc++;
  });
  if (logRows.length) {
    sh.log.getRange(sh.log.getLastRow() + 1, 1, logRows.length, 3).setNumberFormat('@').setValues(logRows);
    if (sh.log.getLastRow() > 40000) sh.log.deleteRows(2, 8000);   // keep ~1 month at 1 reading / min / 5 devices
    c.put(lk, JSON.stringify(latest), 21600);
  }
  if (alarms.length) iotRaise_(ss, biz, site, devs, alarms);
  return { ok: true, accepted: acc, throttled: skipped };
}
/** new alarm → Work Request P1/P2 in the building sheet + e-mail to ALERT_EMAILS (Script property, comma separated) */
function iotRaise_(ss, biz, site, devs, alarms) {
  try {
    var sh = ss.getSheetByName('tickets'), rows = sh ? readTable_(sh) : [], d = new Date();
    var dt = Utilities.formatDate(d, 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm");
    alarms.forEach(function (a, i) {
      var dv = devs[a.dev] || {}, crit = /วิกฤต/.test(a.msg);
      rows.unshift({ id: 'WR-IOT-' + Utilities.formatDate(d, 'Asia/Bangkok', 'yyMMddHHmmss') + i, date: dt, service: 'eng', area: dv.area || '', category: 'IoT Alarm',
        desc: '📡 ' + (dv.name || a.dev) + ' — ' + a.msg, priority: crit ? 'P1' : 'P2', requester: 'IoT ' + a.dev, assignee: '', status: 'New', respondedAt: '', completedAt: '' });
    });
    if (sh) writeTable_(ss, 'tickets', rows);
    var to = PropertiesService.getScriptProperties().getProperty('ALERT_EMAILS');
    if (to) MailApp.sendEmail({ to: to, name: 'iMATOMs 3D-iFM IoT', subject: '🚨 IoT Alarm ' + site + ' — ' + alarms.length + ' รายการ',
      body: alarms.map(function (a) { return ((devs[a.dev] || {}).name || a.dev) + ' : ' + a.msg; }).join('\n') + '\n\nสร้าง Work Request อัตโนมัติแล้ว' });
    ME = null; audit_('iotAlarm', biz, site, 'tickets', alarms.map(function (a) { return a.dev; }).join(','));
  } catch (e) { }
}
function iotLatest_(q, me) {
  var f = siteFor_(q, me), c = CacheService.getScriptCache(), lk = 'iotl_' + f.biz + '_' + f.site, raw = c.get(lk);
  if (raw) return { ok: true, latest: JSON.parse(raw) };
  if (!f.s) return { ok: true, latest: {} };
  var sh = SpreadsheetApp.openById(f.s.ssId).getSheetByName('_iot'), out = {};
  if (sh) sh.getDataRange().getDisplayValues().slice(1).forEach(function (r) { if (r[0]) try { out[r[0]] = { t: r[1], v: JSON.parse(r[2] || '{}'), a: r[3] }; } catch (e) { } });
  c.put(lk, JSON.stringify(out), 21600);
  return { ok: true, latest: out };
}
function iotHistory_(q, me) {
  var f = siteFor_(q, me); if (!f.s) return { ok: true, rows: [] };
  var sh = SpreadsheetApp.openById(f.s.ssId).getSheetByName('_iotlog'); if (!sh || sh.getLastRow() < 2) return { ok: true, rows: [] };
  var hours = Math.max(1, Math.min(24 * 31, +q.hours || 24)), since = new Date(Date.now() - hours * 36e5).toISOString(), dev = String(q.dev || '');
  var n = Math.min(sh.getLastRow() - 1, 20000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 3).getDisplayValues(), out = [];
  for (var i = 0; i < v.length; i++) if (v[i][0] >= since && (!dev || v[i][1] === dev)) { try { out.push([v[i][0], v[i][1], JSON.parse(v[i][2])]); } catch (e) { } }
  if (out.length > 1500) { var st = Math.ceil(out.length / 1500); out = out.filter(function (x, i) { return i % st === 0; }); }
  return { ok: true, rows: out };
}

/** ติดตั้งกลุ่ม Workplace เพิ่มภายหลัง (ถ้าเคยรัน setup V1 มาก่อน) — รันซ้ำได้ */
function setupWorkplace() {
  ensureBuildings_();
  var r = register_({ site: 'IDC', business: 'workplace', siteName: 'iMATOMs Demo Campus' });
  Logger.log('IDC Spreadsheet : ' + r.url);
  Logger.log('IoT Key (IDC)   : ' + iotKeyGet_('workplace', 'IDC', false));
  Logger.log('อีเมลที่อนุญาต  : @' + ALLOWED_DOMAIN + '   (เปลี่ยนได้ที่ Script property ALLOWED_DOMAIN)');
  Logger.log('แจ้งเตือน IoT  : ตั้ง Script property ALERT_EMAILS = a@imatomstech.com,b@imatomstech.com');
}
/** ตั้ง / เปลี่ยนอีเมลของ admin เพื่อใช้ OTP — แก้ค่าแล้วรัน */
function setAdminEmail() {
  var EMAIL = 'your.name@imatomstech.com';   // ← แก้เป็นอีเมลจริงแล้วรัน
  var u = findUser_('admin'); if (!u) throw new Error('ไม่พบ admin — รัน setup ก่อน');
  u.email = domainOk_(EMAIL); writeUser_(u); Logger.log('admin email = ' + u.email);
}

/* ═════════════ V2.1 security utilities (รันจาก Apps Script editor) ═════════════ */
/** ตั้งลิงก์แอปที่ใส่ในอีเมลเชิญ — แก้ค่าแล้วรัน */
function setAppUrl() {
  var URL = 'https://imatomstech.com/TKO_iMATOMsIFM/';   // ลิงก์ GitHub Pages ของแอป 
  PropertiesService.getScriptProperties().setProperty('APP_URL', URL); Logger.log('APP_URL = ' + URL);
}
/** ตรวจสถานะความปลอดภัย */
function securityStatus() {
  var u = readUsers_();
  Logger.log('Version           : ' + APP.VERSION);
  Logger.log('โดเมนอีเมล        : @' + (prop_('ALLOWED_DOMAIN') || ALLOWED_DOMAIN));
  Logger.log('เข้าสู่ระบบ        : อีเมล + OTP เท่านั้น (ไม่มีรหัสผ่าน / สมัครเอง / API Key)');
  Logger.log('Session           : desktop idle ' + SESS.deskIdleMin + ' นาที / ' + SESS.deskMaxH + ' ชม. · มือถือ ' + SESS.mobileMaxH + ' ชม. (' + SESS.mobileRoles.join(',') + ')');
  Logger.log('Lockdown          : ' + (lockdown_() ? 'เปิด ⚠' : 'ปิด'));
  Logger.log('Backup ล่าสุด      : ' + (prop_('LAST_BACKUP') ? new Date(+prop_('LAST_BACKUP')).toISOString() : 'ยังไม่เคย — รัน backupNow()'));
  Logger.log('Trigger รายวัน     : ' + (ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'securityDaily'; }) ? 'มี' : 'ไม่มี ⚠ — รัน securitySetup()'));
  try { Logger.log('การแชร์ Registry   : ' + DriveApp.getFileById(prop_('REG_ID')).getSharingAccess()); } catch (e) { }
  Logger.log('ผู้ใช้ active     : ' + u.filter(function (x) { return x.status === 'active'; }).length + ' / ทั้งหมด ' + u.length);
}

/** ตรวจปัญหา "ไม่ได้รับรหัส OTP" — แก้อีเมลแล้วรัน → ดู Execution log + กล่องอีเมล */
function checkOtpEmail() {
  var EMAIL = 'your.name@imatomstech.com';   // ← แก้เป็นอีเมลที่ไม่ได้รับรหัส
  var e = String(EMAIL).trim().toLowerCase(), u = findWho_(e);
  Logger.log('Version            : ' + APP.VERSION);
  Logger.log('โควตาส่งอีเมลเหลือ : ' + MailApp.getRemainingDailyQuota() + ' ฉบับวันนี้');
  Logger.log('อีเมลในรายชื่อ      : ' + (u ? 'มี → username ' + u.username + ' · role ' + u.role + ' · status ' + u.status : 'ไม่มี ✗ (ต้องเพิ่มที่ Users & Roles หรือรัน setAdminEmail)'));
  if (u && u.status !== 'active') Logger.log('⚠ สถานะไม่ใช่ active → ระบบไม่ส่งรหัส');
  MailApp.sendEmail({ to: e, name: 'iMATOMs 3D-iFM', subject: 'ทดสอบส่งอีเมล 3D-iFM', htmlBody: '<p>ถ้าได้รับอีเมลนี้ แปลว่า Apps Script ส่งอีเมลถึงคุณได้ปกติ</p>' });
  Logger.log('ส่งอีเมลทดสอบไปที่ ' + e + ' แล้ว (ถ้าไม่เข้า ให้ดู Junk / Quarantine ของ Outlook หรือให้ IT อนุญาตผู้ส่ง)');
}


/* ═════════════ SSO → 3D-VRF (ล็อกอินครั้งเดียว) ═════════════
 *  ปุ่ม 🧊 3D VRF ขอ "บัตรผ่าน" จากที่นี่ → VRF ตรวจลายเซ็นด้วยรหัสลับเดียวกัน (SC_SSO_SECRET)
 *  บัตร: อายุ 60 วินาที · ใช้ได้ครั้งเดียว · ระบุแอปปลายทาง (aud) · ผูกอีเมลผู้ใช้
 *  สิทธิ์เข้า VRF: VRF ตรวจว่าอีเมลอยู่ใน "ผู้ใช้ & สิทธิ์" ของ VRF เอง — ไม่อยู่ = เข้าไม่ได้
 *  ติดตั้ง: รัน setupVrfSso() 1 ครั้ง → คัดลอกค่าจาก log ไปใส่ Script Properties ของโปรเจกต์ VRF ชื่อ SC_SSO_SECRET */
function vrfTicket_(me) {
  var secret = prop_('SSO_SECRET');
  need_(secret && secret.length >= 32, 'ยังไม่ได้ตั้งค่าการเข้า VRF แบบไม่ต้องล็อกอินซ้ำ — Admin รัน setupVrfSso()');
  var email = domainOk_(me.email);
  var payload = JSON.stringify({ e: email, aud: 'VRF', exp: Date.now() + 60000, n: Utilities.getUuid() });
  var ticket = Utilities.base64EncodeWebSafe(payload) + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret));
  ME = me; audit_('vrfTicket', '', '', '', email);
  return { ok: true, ticket: ticket };
}
/** รัน 1 ครั้ง: สร้างรหัสลับ SSO (ถ้ายังไม่มี) แล้วแสดงใน log เพื่อนำไปใส่ในโปรเจกต์ VRF */
function setupVrfSso() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('SSO_SECRET');
  if (!s) { s = (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); p.setProperty('SSO_SECRET', s); }
  Logger.log('1) เปิดโปรเจกต์ Apps Script ของ 3D-VRF › Project Settings › Script Properties');
  Logger.log('2) เพิ่ม Property: SC_SSO_SECRET   Value: ' + s);
  Logger.log('3) ห้ามส่งค่านี้ทางแชต/อีเมล · ถ้าหลุด รัน rotateVrfSso() แล้วอัปเดตใน VRF');
}
function rotateVrfSso() { PropertiesService.getScriptProperties().deleteProperty('SSO_SECRET'); setupVrfSso(); }


/* ═══════════════════════════════════════════════════════════════════════
 *  V2.3 · SECURITY MODULE — ตรวจจับภัยคุกคาม (IDS) · ป้องกันตัวเอง · Lockdown · Backup
 *  ชีต SecEvents (ใน Registry) = ประวัติการโจมตี เก็บ ≥ 12 เดือน · เหตุการณ์ระดับสูง/วิกฤต → อีเมลแจ้ง Admin ทันที
 *  Script property (ไม่บังคับ): ALERT_WEBHOOK = Incoming webhook ของ Google Chat / Teams
 * ═══════════════════════════════════════════════════════════════════════ */
var SEC_HEAD = ['id', 'ts', 'type', 'sev', 'subject', 'detail', 'response', 'status', 'ackBy'];
var INJ_RE = /<\s*\/?\s*(script|iframe|img|svg|object|embed|link|meta|style)\b|\bon[a-z]{3,}\s*=|javascript\s*:|data\s*:\s*text\/html|^\s*[=+\-@]\s*[A-Za-z_.]+\(|^\s*[+\-@]?\s*=|\b(cmd|powershell|mshta|rundll32)\s*\||\b(IMPORTXML|IMPORTDATA|IMPORTHTML|IMPORTRANGE|IMPORTFEED|WEBSERVICE|HYPERLINK|IMAGE)\s*\(/i;
var IMG_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/;

function secDigits_(n) {   // รหัสตัวเลขจากตัวสุ่มเข้ารหัส (UUID v4 · CSPRNG)
  var o = '';
  while (o.length < n) { var hx = Utilities.getUuid().replace(/-/g, ''); for (var i = 0; i < hx.length && o.length < n; i++) { var v = parseInt(hx.charAt(i), 16); if (v < 10) o += v; } }
  return o;
}
function cnt_(k, ttl) { var c = CacheService.getScriptCache(), n = +(c.get(k) || 0) + 1; c.put(k, String(n), ttl); return n; }
function secSheet_() {
  var reg = registry_(), sh = reg.getSheetByName('SecEvents');
  if (!sh) { sh = reg.insertSheet('SecEvents'); sh.getRange(1, 1, 1, SEC_HEAD.length).setValues([SEC_HEAD]).setFontWeight('bold').setBackground('#0F172A').setFontColor('#FFFFFF'); sh.setFrozenRows(1); }
  return sh;
}
function secEvent_(type, sev, subject, detail, response) {
  try {
    var id = 'SE-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMddHHmmss') + '-' + Utilities.getUuid().slice(0, 4);
    secSheet_().appendRow([id, new Date().toISOString(), type, sev, subject, detail, response, sev === 'high' || sev === 'critical' ? 'open' : 'info', ''].map(cellOut_));
    if (sev === 'high' || sev === 'critical') alertAdmins_(type, sev, subject, detail, response);
  } catch (e) { console.error('secEvent ' + e); }
}
function escH_(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
function alertAdmins_(type, sev, subject, detail, response) {
  var c = CacheService.getScriptCache(); if (c.get('al_' + type)) return; c.put('al_' + type, '1', 900);   // 1 ฉบับ/ประเภท/15 นาที
  var to = readUsers_().filter(function (u) { return u.role === 'admin' && u.status === 'active' && EMAIL_RE.test(String(u.email || '')); }).map(function (u) { return u.email; });
  try {
    if (to.length) MailApp.sendEmail({ to: to.join(','), name: 'iMATOMs 3D-iFM Security', subject: '[IFM] ' + (sev === 'critical' ? '🚨 วิกฤต' : '⚠ สูง') + ' · ' + type,
      htmlBody: '<div style="font-family:sans-serif"><h3 style="color:#DC2626">' + escH_(type) + ' (' + escH_(sev) + ')</h3><p><b>เป้าหมาย/ผู้กระทำ:</b> ' + escH_(subject) + '<br><b>รายละเอียด:</b> ' + escH_(detail) + '<br><b>ระบบตอบโต้:</b> ' + escH_(response) + '</p><p>ดูประวัติทั้งหมดที่ชีต <b>SecEvents</b> ใน Registry · ฉุกเฉิน: รัน lockdownOn() ใน Apps Script</p></div>' });
  } catch (e) { console.error('alert mail ' + e); }
  var hook = prop_('ALERT_WEBHOOK');
  if (hook && /^https:\/\/(chat\.googleapis\.com|[a-z0-9.-]+\.webhook\.office\.com|[a-z0-9.-]+\.logic\.azure\.com)\//.test(hook))
    try { UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ text: '[3D-iFM] ' + sev.toUpperCase() + ' ' + type + ' · ' + subject + ' · ' + String(detail).slice(0, 200) }) }); } catch (e) { }
}
function notifyUser_(email, text) {
  try { MailApp.sendEmail({ to: email, name: 'iMATOMs 3D-iFM Security', subject: '[แจ้งเตือนความปลอดภัย] บัญชี 3D-iFM ของคุณ', htmlBody: '<p>' + escH_(text) + '</p><p style="color:#64748B;font-size:12px">อีเมลอัตโนมัติจากระบบ — ทีม IT / Admin จะไม่ขอรหัส OTP จากคุณ</p>' }); } catch (e) { }
}
function revokeUser_(u, reason) {
  u.tv = String((+u.tv || 0) + 1); writeUser_(u);
  CacheService.getScriptCache().put('rvu_' + u.username, reason, 21600);
}
/* ── กฎตรวจจับ ── */
function idsScan_(obj, me, where) {
  var hit = null;
  (function walk(x, d) {
    if (hit || d > 10 || x == null) return;
    if (typeof x === 'string') { if (!IMG_RE.test(x) && INJ_RE.test(x)) hit = x; return; }
    if (typeof x === 'object') Object.keys(x).slice(0, 50000).forEach(function (k) { walk(x[k], d + 1); });
  })(obj, 0);
  if (!hit) return;
  var c = CacheService.getScriptCache(), hk = 'c:injh:' + me.username + ':' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(hit).slice(0, 2000), Utilities.Charset.UTF_8)).slice(0, 24);
  if (c.get(hk)) throw new Error('ระบบไม่บันทึก: พบข้อความที่อาจเป็นโค้ดหรือสูตรอันตราย — แก้หรือลบรายการนั้นแล้วลองใหม่');   // ข้อมูลเดิมที่ซิงก์ซ้ำอัตโนมัติ → ไม่นับเป็นการโจมตีครั้งใหม่
  c.put(hk, '1', 3600);
  var formula = !/<|javascript|on[a-z]+\s*=|data\s*:/i.test(hit), who = me.email || me.username, n = cnt_('c:inj:' + me.username, 3600);
  secEvent_(formula ? 'inject.formula' : 'inject.xss', 'high', who, (formula ? 'พยายามเขียนสูตร Sheets' : 'พยายามฝังโค้ด HTML/Script') + ' ผ่าน ' + where + ': ' + String(hit).slice(0, 120), 'ปฏิเสธ ไม่บันทึกข้อมูล');
  if (n === 3) { revokeUser_(me, '⛔ Session ถูกยกเลิกอัตโนมัติ เพราะพบการส่งข้อมูลที่เป็นโค้ดอันตรายหลายครั้ง — ติดต่อ Admin'); secEvent_('inject.repeat', 'critical', who, 'ส่งข้อมูลอันตราย ' + n + ' ครั้ง/ชม.', 'ตัดทุก session ของผู้ใช้นี้'); }
  throw new Error('ระบบไม่บันทึก: พบข้อความที่อาจเป็นโค้ดหรือสูตรอันตราย (เช่น <script>, =IMPORTXML()) — แก้ข้อความแล้วลองใหม่');
}
function idsForbidden_(me, what) {
  var who = me.email || me.username, n = cnt_('c:deny:' + me.username, 600);
  secEvent_('priv.denied', 'medium', who, 'พยายามทำรายการที่ไม่มีสิทธิ์ (' + me.role + '): ' + String(what).slice(0, 150), 'ปฏิเสธ');
  if (n === 3) { revokeUser_(me, '⛔ Session ถูกยกเลิกอัตโนมัติ เพราะพยายามใช้สิทธิ์ที่ไม่มีหลายครั้ง — ติดต่อ Admin'); secEvent_('priv.escalation', 'critical', who, 'พยายามใช้สิทธิ์เกินบทบาท ' + n + ' ครั้งใน 10 นาที', 'ตัดทุก session ของผู้ใช้นี้ · แจ้ง Admin'); }
}
function idsNoAuth_() { var n = cnt_('c:noauth', 600); if (n === 20) secEvent_('api.noauth', 'medium', 'ไม่ระบุตัวตน', 'เรียก API โดยไม่มี/ใช้ token ผิด ≥20 ครั้งใน 10 นาที', 'ปฏิเสธทุกคำขอ'); if (n === 100) secEvent_('api.scan', 'high', 'ไม่ระบุตัวตน', 'เรียก API โดยไม่มีสิทธิ์ ≥100 ครั้งใน 10 นาที — สงสัยสแกนระบบ', 'ปฏิเสธทุกคำขอ'); }
function idsProbe_(what) { if (cnt_('c:probe', 600) === 10) secEvent_('api.probe', 'high', 'ไม่ระบุตัวตน', 'คำขอผิดรูปแบบ ≥10 ครั้งใน 10 นาที (ล่าสุด: ' + what + ')', 'ปฏิเสธ'); }
function idsBadIot_(site) { if (cnt_('c:iotbad', 600) === 5) secEvent_('iot.badkey', 'high', site, 'IoT Key ผิด ≥5 ครั้งใน 10 นาที — อุปกรณ์ปลอม หรือ key หลุด', 'ปฏิเสธ · ถ้าไม่ใช่อุปกรณ์ของเรา ให้หมุน IoT Key'); }
/* ── Lockdown (ปิดรับผู้ใช้ทั่วไปทันที · Admin ยังเข้าได้) ── */
function lockdown_() { var v = prop_('LOCKDOWN'); return !!v && (v === 'on' || +v > Date.now()); }
/** ฉุกเฉิน: รันเพื่อปิดรับผู้ใช้ทั่วไป 60 นาที (แก้ MIN ได้ · 0 = จนกว่าจะรัน lockdownOff) */
function lockdownOn() { var MIN = 60; PropertiesService.getScriptProperties().setProperty('LOCKDOWN', MIN ? String(Date.now() + MIN * 6e4) : 'on'); secEvent_('admin.lockdown', 'critical', Session.getEffectiveUser().getEmail(), 'เปิด Lockdown ' + (MIN || '∞') + ' นาที', 'เฉพาะ Admin เข้าได้'); Logger.log('🔒 Lockdown เปิดแล้ว'); }
function lockdownOff() { PropertiesService.getScriptProperties().deleteProperty('LOCKDOWN'); secEvent_('admin.unlock', 'medium', Session.getEffectiveUser().getEmail(), 'ปิด Lockdown', 'ผู้ใช้ทั่วไปเข้าได้ตามปกติ'); Logger.log('🔓 Lockdown ปิดแล้ว'); }
/** ยกเลิก session ของทุกคน (สงสัยข้อมูลรั่ว) — ทุกคนต้องขอ OTP ใหม่ */
function revokeAllSessions() { var p = PropertiesService.getScriptProperties(); p.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid()); secEvent_('admin.revokeAll', 'high', Session.getEffectiveUser().getEmail(), 'หมุน TOKEN_SECRET — ทุก session หลุด', 'ทุกคนต้องเข้าสู่ระบบใหม่'); Logger.log('ทุก session ถูกยกเลิกแล้ว'); }
function secList_(q) {
  var v = secSheet_().getDataRange().getDisplayValues(), n = Math.min(Math.max(1, +q.limit || 500), 3000);
  return { ok: true, rows: v.slice(1).slice(-n).reverse().map(function (r) { var o = {}; SEC_HEAD.forEach(function (k, i) { o[k] = r[i]; }); return o; }) };
}
/* ── ติดตั้ง / งานรายวัน ── */
function securitySetup_(reg) {
  secSheet_();
  try { var pr = secSheet_().protect().setDescription('3D-iFM SecEvents — แก้ผ่านระบบเท่านั้น'); pr.removeEditors(pr.getEditors()); if (pr.canDomainEdit()) pr.setDomainEdit(false); } catch (e) { }
  try { var pu = (reg || registry_()).getSheetByName('Users').protect().setDescription('3D-iFM Users — แก้ผ่านแอปเท่านั้น'); pu.removeEditors(pu.getEditors()); if (pu.canDomainEdit()) pu.setDomainEdit(false); } catch (e) { }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'securityDaily') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('securityDaily').timeBased().everyDays(1).atHour(2).create();
  ['API_KEY', 'ALLOW_API_KEY', 'ALLOW_SIGNUP', 'ALLOW_PW_LOGIN', 'ADMIN_PW_LOGIN'].forEach(function (k) { PropertiesService.getScriptProperties().deleteProperty(k); });   // ปิดช่องทางเดิมถาวร
}
/** รันครั้งเดียวหลังวางโค้ด V2.3 (หรือรัน setup ซ้ำก็ได้) */
function securitySetup() { securitySetup_(); Logger.log('✅ Security V2.3 พร้อม · ชีต SecEvents · Trigger securityDaily 02:00 · ปิด API Key/รหัสผ่าน/สมัครเอง ถาวร'); securityStatus(); }
function securityDaily() {
  var p = PropertiesService.getScriptProperties(), all = p.getProperties(), now = Date.now();
  Object.keys(all).forEach(function (k) { if (/^RV_/.test(k) && +all[k] < now) p.deleteProperty(k); if (/^OTPN_/.test(k) && k < 'OTPN_' + Utilities.formatDate(new Date(now - 3 * 864e5), 'Asia/Bangkok', 'yyyyMMdd')) p.deleteProperty(k); });
  try { backup_(); } catch (e) { secEvent_('backup.fail', 'high', 'ระบบ', 'Backup รายวันล้มเหลว: ' + String(e).slice(0, 150), 'ตรวจพื้นที่ Drive / สิทธิ์โฟลเดอร์'); }
  try {   // เก็บประวัติ ≥ 12 เดือน (ลบที่เก่ากว่า 400 วัน)
    var sh = secSheet_(), v = sh.getDataRange().getValues(), cut = new Date(now - 400 * 864e5).toISOString(), k = 0;
    for (var i = 1; i < v.length; i++) if (String(v[i][1]) < cut) k = i; else break;
    if (k) sh.deleteRows(2, k);
  } catch (e) { }
  try {   // สรุปรายวันถึง Admin ถ้ามีเหตุการณ์ระดับปานกลางขึ้นไปใน 24 ชม.
    var since = new Date(now - 864e5).toISOString(), rows = secSheet_().getDataRange().getDisplayValues().slice(1).filter(function (r) { return r[1] >= since && r[3] !== 'low' && r[3] !== 'info'; });
    var to = readUsers_().filter(function (u) { return u.role === 'admin' && u.status === 'active' && EMAIL_RE.test(String(u.email || '')); }).map(function (u) { return u.email; });
    if (rows.length && to.length) MailApp.sendEmail({ to: to.join(','), name: 'iMATOMs 3D-iFM Security', subject: '[IFM] สรุปเหตุการณ์ความปลอดภัย 24 ชม. · ' + rows.length + ' รายการ',
      htmlBody: '<table border="1" cellpadding="4" style="border-collapse:collapse;font-family:sans-serif;font-size:12px"><tr><th>เวลา</th><th>ประเภท</th><th>ระดับ</th><th>ผู้กระทำ</th><th>รายละเอียด</th></tr>' + rows.slice(-100).map(function (r) { return '<tr><td>' + escH_(r[1]) + '</td><td>' + escH_(r[2]) + '</td><td>' + escH_(r[3]) + '</td><td>' + escH_(r[4]) + '</td><td>' + escH_(r[5]) + '</td></tr>'; }).join('') + '</table>' });
  } catch (e) { }
}
/** สำรองข้อมูล: Registry + Spreadsheet ทุกอาคาร → โฟลเดอร์ Backup/<วันที่> · เก็บ 14 ชุดล่าสุด */
function backupNow() { backup_(); Logger.log('✅ Backup เสร็จ'); }
function backup_() {
  var root = rootFolder_(), bk = folder_(root, 'Backup'), stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd_HHmm'), dst = bk.createFolder(stamp);
  DriveApp.getFileById(prop_('REG_ID')).makeCopy(APP.REGISTRY + '_' + stamp, dst);
  listSites_().forEach(function (s) { try { var f = findSite_(s.site, s.business); if (f) DriveApp.getFileById(f.ssId).makeCopy('IFM_' + s.business + '_' + s.site + '_' + stamp, dst); } catch (e) { } });
  var fs = [], it = bk.getFolders(); while (it.hasNext()) fs.push(it.next());
  fs.sort(function (a, b) { return b.getName() < a.getName() ? -1 : 1; }).slice(14).forEach(function (f) { f.setTrashed(true); });
  PropertiesService.getScriptProperties().setProperty('LAST_BACKUP', String(Date.now()));
  audit_('backup', '', '', '', stamp);
}


/* ═════════════ V2.4 · หน้า Security & Audit (Admin) ═════════════ */
var SEV_W = { critical: 10, high: 5, medium: 2, low: 0.5 };
function secRows_() { return secSheet_().getDataRange().getDisplayValues().slice(1).map(function (r) { var o = {}; SEC_HEAD.forEach(function (k, i) { o[k] = r[i]; }); return o; }); }
function secStatus_() {
  var rows = secRows_(), now = Date.now(), d24 = new Date(now - 864e5).toISOString(), d72 = new Date(now - 3 * 864e5).toISOString(), c24 = { critical: 0, high: 0, medium: 0, low: 0 }, score = 0, open = 0;
  rows.forEach(function (r) {
    if (r.ts >= d24 && c24[r.sev] != null) c24[r.sev]++;
    if (r.status === 'open') { open++; if (r.ts >= d72) score += SEV_W[r.sev] || 0; }
  });
  var level = score >= 30 ? 'critical' : score >= 15 ? 'high' : score >= 5 ? 'elevated' : 'normal', L = prop_('LOCKDOWN');
  return { ok: true, level: level, score: score, open: open, c24: c24, lockdown: { on: lockdown_(), until: L && L !== 'on' ? +L : 0, reason: prop_('LOCKDOWN_REASON') || '' } };
}
function secAck_(q, me) {
  var ids = Array.isArray(q.ids) ? q.ids.slice(0, 2000).map(String) : [String(q.id || '')], set = {}, n = 0;
  ids.forEach(function (i) { set[i] = 1; });
  var sh = secSheet_(), v = sh.getDataRange().getValues(), who = (me.email || me.username) + ' · ' + now_().slice(0, 16) + (q.note ? ' · ' + String(q.note).slice(0, 100) : '');
  for (var i = 1; i < v.length; i++) if (set[String(v[i][0])] && v[i][7] === 'open') { sh.getRange(i + 1, 8, 1, 2).setValues([['ack', cellOut_(who)]]); n++; }
  audit_('secAck', '', '', '', n + ' รายการ');
  return { ok: true, acked: n };
}
function secLockdown_(q, me) {
  var p = PropertiesService.getScriptProperties(), who = me.email || me.username;
  if (q.on) {
    var min = Math.max(0, Math.min(1440, Math.round(+q.minutes || 0)));
    p.setProperty('LOCKDOWN', min ? String(Date.now() + min * 6e4) : 'on'); p.setProperty('LOCKDOWN_REASON', String(q.reason || '').slice(0, 120));
    secEvent_('admin.lockdown', 'critical', who, 'เปิด Lockdown ' + (min || '∞') + ' นาที · ' + String(q.reason || '').slice(0, 120), 'เฉพาะ Admin เข้าได้');
  } else { p.deleteProperty('LOCKDOWN'); p.deleteProperty('LOCKDOWN_REASON'); secEvent_('admin.unlock', 'medium', who, 'ปิด Lockdown', 'ผู้ใช้ทั่วไปเข้าได้ตามปกติ'); }
  return secStatus_();
}
function secUnlockEmail_(q, me) {
  var email = domainOk_(q.email), c = CacheService.getScriptCache();
  ['olock_', 'ofail_', 'oq_'].forEach(function (k) { c.remove(k + email); });
  audit_('secUnlockEmail', '', '', '', maskMail_(email)); secEvent_('admin.unlockEmail', 'low', me.email || me.username, 'ปลดล็อกอีเมล ' + maskMail_(email), 'ขอ OTP ได้อีกครั้ง');
  return { ok: true };
}
function auditList_(q) {
  var v = registry_().getSheetByName('AuditLog').getDataRange().getDisplayValues(), n = Math.min(Math.max(1, +q.limit || 1000), 5000);
  return { ok: true, rows: v.slice(1).slice(-n).reverse().map(function (r) { return { ts: r[0], action: r[1], business: r[2], site: r[3], tables: r[4], note: r[5], user: r[6] }; }) };
}
function secAttest_(q, me) {
  var id = String(q.id || ''); if (!/^C\d{2}$/.test(id)) throw new Error('รหัสข้อไม่ถูกต้อง');
  var all = JSON.parse(prop_('CHECKLIST') || '{}');
  if (q.clear) { delete all[id]; audit_('checklist.clear', '', '', '', id); }
  else { all[id] = { by: me.email || me.username, at: now_(), note: String(q.note || '').replace(/[\u0000-\u001F]/g, ' ').slice(0, 200), ver: String(q.ver || '').slice(0, 20) }; audit_('checklist.attest', '', '', '', id + (all[id].note ? ' · ' + all[id].note : '')); }
  PropertiesService.getScriptProperties().setProperty('CHECKLIST', JSON.stringify(all));
  return { ok: true, attest: all };
}
/* ตรวจตัวเอง (posture) — ข้อที่ระบบตรวจได้เอง */
function secPosture_() {
  var ck = [], add = function (id, ok, note) { ck.push({ id: id, ok: ok, note: note }); }, p = PropertiesService.getScriptProperties();
  add('C01', p.getProperty('TOKEN_SECRET') && !p.getProperty('API_KEY') ? 'pass' : 'fail', 'รหัสลับอยู่ใน Script Properties · ' + (p.getProperty('API_KEY') ? 'ยังมี API_KEY เก่า ⚠ รัน securitySetup' : 'ไม่มี API Key แบบเก่า'));
  var owner = ''; try { owner = Session.getEffectiveUser().getEmail(); } catch (e) { }
  add('C03', new RegExp('@'+ALLOWED_DOMAIN.replace(/\./g,'\\.')+'$','i').test(owner) ? 'pass' : 'fail', 'เจ้าของสคริปต์: ' + (owner || 'ไม่ทราบ'));
  add('C04', 'pass', 'ทุก action ต้องมี token ยกเว้น ping / otpReq / otpVerify / iot (IoT key แยกต่ออาคาร)');
  add('C04b', 'pass', 'ไม่มี route สาธารณะที่คืนข้อมูล (ปิด bldgPublic / signup / login รหัสผ่าน)');
  add('C05', 'pass', 'RBAC ' + Object.keys(ROLES).length + ' บทบาท + สิทธิ์อาคาร + Module ตรวจที่ server');
  add('C06', 'pass', 'OTP 10 นาที · ผิดได้ 5 ครั้ง · ผิดรวม ' + OTP_LOCK.failN + ' ครั้ง/30 นาที = ล็อก ' + OTP_LOCK.lockMin + ' นาที');
  add('C07', 'pass', 'desktop idle ' + SESS.deskIdleMin + ' นาที / ' + SESS.deskMaxH + ' ชม. · มือถือ ' + SESS.mobileMaxH + ' ชม. (ข้อยกเว้น)');
  var us = readUsers_(), act = us.filter(function (u) { return u.status === 'active'; }), never = act.filter(function (u) { return !u.lastLogin; }).length;
  add('C08', act.every(function (u) { return EMAIL_RE.test(String(u.email || '')); }) ? 'pass' : 'warn', act.length + ' ผู้ใช้ active · ' + never + ' ไม่เคยเข้า');
  var shr = []; try { shr.push(DriveApp.getFileById(p.getProperty('REG_ID')).getSharingAccess()); listSites_().forEach(function (s) { var f = findSite_(s.site, s.business); if (f) shr.push(DriveApp.getFileById(f.ssId).getSharingAccess()); }); } catch (e) { }
  var bad = shr.filter(function (a) { return /ANYONE/.test(String(a)); }).length;
  add('C09', !shr.length ? 'warn' : bad ? 'fail' : 'pass', shr.length ? 'Spreadsheet ' + shr.length + ' ไฟล์ · ' + (bad ? bad + ' ไฟล์แชร์แบบทุกคนที่มีลิงก์ ⚠' : 'ไม่มีไฟล์แชร์สาธารณะ') : 'ตรวจการแชร์ไม่ได้');
  add('C11', 'pass', 'cellOut_ กันสูตร + IDS สแกนทุก push / userSave / bldgSave');
  var trig = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'securityDaily'; });
  add('C13', trig ? 'pass' : 'fail', 'SecEvents + AuditLog · Trigger securityDaily ' + (trig ? 'มี' : 'ไม่มี — รัน securitySetup'));
  var lb = +(p.getProperty('LAST_BACKUP') || 0), h = lb ? Math.round((Date.now() - lb) / 36e5) : -1;
  add('C14', h < 0 ? 'warn' : h <= 36 ? 'pass' : 'fail', h < 0 ? 'ยังไม่เคย backup — รัน backupNow' : 'backup ล่าสุด ' + h + ' ชม.ที่แล้ว (เก็บ 14 ชุด)');
  var adm = us.filter(function (u) { return u.role === 'admin' && u.status === 'active' && EMAIL_RE.test(String(u.email || '')); }).length;
  add('ALERT', adm ? 'pass' : 'fail', adm + ' Admin รับอีเมลแจ้งเตือน' + (prop_('ALERT_WEBHOOK') ? ' + Webhook' : ''));
  add('SSO', prop_('SSO_SECRET') ? 'pass' : 'warn', prop_('SSO_SECRET') ? 'เชื่อม 3D-VRF แบบล็อกอินครั้งเดียว' : 'ยังไม่ตั้ง SSO กับ 3D-VRF (ไม่บังคับ)');
  return { pass: ck.filter(function (c) { return c.ok === 'pass'; }).length, total: ck.length, checks: ck };
}
