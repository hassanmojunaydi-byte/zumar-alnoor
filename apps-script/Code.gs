/**
 * منصة حلقات زمر النور — الخادم (Google Apps Script)
 * قاعدة البيانات: ملف Google Sheets «قاعدة بيانات منصة زمر النور».
 * الحضور يُقرأ مباشرة من ملفات التحضير الاثني عشر، والتسميع يُكتب فيها.
 */
var CFG = {
  MASTER_ID: '1vF_rbFEAbQCN-oTgUrOWjScOkAkTKAXJFD9hxS4j_5E',
  OWNERS: ['hassan.mo.junaydi@gmail.com'],
  APP: 'حلقات زمر النور',
  GRID_TTL: 900,          // ثوانٍ: مدة الاحتفاظ بقراءة ملف التحضير
  SESSION_DAYS: 60,
  REPORT_ID: '1d-0IT6tC2Tg3yoi258IgCs3y0qFm2eek6xp83cBBhiA',
  TEACHER_FILES_FOLDER: '1aXXMQs45LlfPPXtDO6gtSYkQorhPXNsw', // «صور وملفات المعلمين»
  EXAMS_FOLDER: '1C-MVkIDTd32gdyJGbXf0FK71tBbWvOpj', // «اختبارات الجمعية»
  EXAMS_BOOK: '1-9703iB9aw_fnOTk4J5M_MxIEDRetPJFtdW6xHGjkfk', // «رفع الطلاب للإختبارات 1448هـ — من منصة زمر النور»
  TATT_FOLDER: '1S_djz_jS8SpB7bA06oHTGaRiRlbzcnfl', // «تحضير المعلمين»
  TATT_SHEET: '1PiHMh3jVffcvvFeBe0N2H2EBxOHLuY6Y7TXSsIEkq38', // «جديد كشف متابعة جائزة المعلم المتميز» = ملف تحضير المعلمين (نوفمبر 2026)
  REG_IDS: ['1TOwBiMn4rONMmGbzkQjzbqVuLSIteR2TbNuIK-pe8P8', '1NK8QPaf9WQaUSXA5bDzcl7m5ZLb3SJ5ISb-sokQZlTc'] // نماذج التسجيل 1448 ثم 1447
};
var ROLE_AR = {system:'النظام', admin:'الإدارة', exams:'لجنة الاختبارات', teacher:'معلم'};
var ROLE_EN = {'النظام':'system','الإدارة':'admin','لجنة الاختبارات':'exams','معلم':'teacher'};
var ACC_HEAD = ['البريد','الاسم','الدور','اسم المعلم في الكشوف','الحالة','تاريخ الطلب','آخر دخول','ملاحظات','الجوال'];

/* ================= HTTP ================= */
function doGet(e) {
  var out = HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CFG.APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  var icon = PropertiesService.getScriptProperties().getProperty('ICON_URL');
  if (icon) { try { out.setFaviconUrl(icon); } catch (err) {} }
  return out;
}
function doPost(e) {
  var req = {};
  try { req = JSON.parse(e.postData.contents); } catch (err) {}
  return ContentService.createTextOutput(JSON.stringify(handle_(req))).setMimeType(ContentService.MimeType.JSON);
}
/** تُستدعى من الصفحة عبر google.script.run */
function api(req) { return JSON.stringify(handle_(req || {})); }

function handle_(req) {
  try {
    var a = req.action, p = req.payload || {};
    ensureTriggers_();
    if (a === 'public') return ok_({app: CFG.APP, clientId: prop_('GOOGLE_CLIENT_ID') || ''});
    if (a === 'code') return sendCode_(p.email, p.phone);
    if (a === 'resume') return resume_(p.device);
    if (a === 'verify') return verifyCode_(p.email, p.code, p.phone);
    if (a === 'google') return googleLogin_(p.credential);
    var me = auth_(req.token);
    if (!me) return {ok: false, error: 'auth'};
    if (a === 'logout') { PropertiesService.getScriptProperties().deleteProperty('s_' + req.token); return ok_({}); }
    if (a === 'boot') return boot_(me, p);
    if (a === 'claim') return claim_(me, p);
    if (a === 'device') return device_(me, p);
    if (!me.active) return {ok: false, error: 'pending'};
    if (a === 'write') return write_(me, p);
    if (a === 'tasmee') return tasmee_(me, p);
    if (a === 'accounts') return accounts_(me, p);
    if (a === 'notify') return notifyCommittee_(me, p.date);
    if (a === 'reportSync') return reportSync_(me, p);
    if (a === 'studentReports') return studentReports_(me, p);
    if (a === 'roster') return roster_(me, p);
    if (a === 'contact') return contact_(me, p);
    if (a === 'examsSync') { if (me.role !== 'system' && me.role !== 'admin') return {ok: false, error: 'للإدارة فقط'}; return ok_({url: syncExamsBook_(readDb_().db)}); }
    if (a === 'tattSync') return tattSync_(me);
    if (a === 'examsImport') return examsImportAction_(me);
    if (a === 'photos') return photos_(me);
    if (a === 'photo') return setPhoto_(me, p);
    if (a === 'importPhotos') return importPhotos_(me);
    return {ok: false, error: 'unknown_action'};
  } catch (err) {
    return {ok: false, error: String(err && err.message || err)};
  }
}
function ok_(o) { o.ok = true; return o; }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function norm_(s) { return String(s || '').replace(/^أ\.\s*/, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '').toLowerCase(); }
function tokens_(s) { return String(s || '').replace(/^أ\.\s*/, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim().split(/\s+/); }
var TALIAS = {'حسن زكريا': 'حسن جنيدي', 'حسن زكريا جنيدي': 'حسن جنيدي', 'هادي المداوسي': 'هادي العمشاني'};
function canon_(n) { n = String(n || '').replace(/^(أ\.|الشيخ|الأستاذ|د\.)\s*/, '').trim(); return TALIAS[n] || n; }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd'); }
function addDays_(d, n) { var x = new Date(d + 'T12:00:00+03:00'); x.setDate(x.getDate() + n); return Utilities.formatDate(x, 'Asia/Riyadh', 'yyyy-MM-dd'); }
function dow_(d) { return new Date(d + 'T12:00:00+03:00').getDay(); }
function appUrl_() { return prop_('APP_URL') || ScriptApp.getService().getUrl(); }
function master_() { return SpreadsheetApp.openById(CFG.MASTER_ID); }

/* ================= ACCOUNTS & AUTH ================= */
function accSheet_() {
  var ss = master_(), sh = ss.getSheetByName('الحسابات');
  if (!sh) {
    sh = ss.insertSheet('الحسابات'); sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, ACC_HEAD.length).setValues([ACC_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1);
  }
  if (sh.getLastColumn() < ACC_HEAD.length) sh.getRange(1, 1, 1, ACC_HEAD.length).setValues([ACC_HEAD]).setFontWeight('bold');
  return sh;
}
function phoneKey_(p) { var d = String(p || '').replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; }
/* البحث عن حساب برقم الجوال: من عمود «الجوال» في الحسابات، أو من رقم المعلم المحفوظ في بياناته */
function findAccountByPhone_(phone) {
  var k = phoneKey_(phone); if (!k) return null;
  var all = readAccounts_(), db = null;
  for (var i = 0; i < all.length; i++) if (all[i].email && phoneKey_(all[i].phone) === k) return all[i];
  db = readDb_().db;
  for (var j = 0; j < all.length; j++) { var a = all[j]; if (!a.email || !a.tname) continue; var tid = tidOf_(db, a.tname); if (tid && phoneKey_((db.teachers[tid] || {}).phone) === k) return a; }
  return null;
}
function maskEmail_(e) { var p = String(e).split('@'); return p[0].slice(0, 2) + '•••' + p[0].slice(-1) + '@' + p[1]; }
function readAccounts_() {
  var v = accSheet_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    var r = v[i]; if (!r[0] && !r[1]) continue;
    out.push({row: i + 1, email: String(r[0] || '').trim().toLowerCase(), name: String(r[1] || ''), role: ROLE_EN[String(r[2] || '').trim()] || '',
      tname: canon_(r[3]), status: String(r[4] || ''), requested: dt_(r[5]), last: dt_(r[6]), notes: String(r[7] || ''), phone: String(r[8] || '')});
  }
  return out;
}
/* التاريخ في الحسابات قد يحوّله Sheets إلى تاريخ، فنوحّد صيغته */
function dt_(v) { if (!v) return ''; if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'); return String(v); }
function nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'); }
/* آخر ظهور: يُحدَّث عند كل فتح للمنصة (مرة كل 10 دقائق على الأكثر) وليس عند الدخول فقط */
function touch_(me) {
  try {
    var c = CacheService.getScriptCache(), k = 'seen_' + me.email; if (c.get(k)) return;
    var acc = me.account || findAccount_(me.email); if (!acc) return;
    var cell = accSheet_().getRange(acc.row, 7); cell.setNumberFormat('@'); cell.setValue(nowStr_());
    c.put(k, '1', 600);
  } catch (e) {}
}
/* سجل الدخول: كل دخول جديد بالبريد والوقت والطريقة */
function logLogin_(email, how) {
  try {
    var ss = master_(), sh = ss.getSheetByName('سجل الدخول');
    if (!sh) { sh = ss.insertSheet('سجل الدخول'); sh.setRightToLeft(true); sh.getRange(1, 1, 1, 4).setValues([['الوقت', 'البريد', 'الاسم', 'طريقة الدخول']]).setFontWeight('bold'); sh.setFrozenRows(1); }
    var acc = findAccount_(email);
    sh.insertRowAfter(1); sh.getRange(2, 1, 1, 4).setNumberFormat('@').setValues([[nowStr_(), email, acc ? acc.name : '(لا حساب بعد)', how || '']]);
    if (sh.getLastRow() > 2000) sh.deleteRows(2001, sh.getLastRow() - 2000);
  } catch (e) {}
}
function findAccount_(email) { email = String(email || '').toLowerCase(); var all = readAccounts_(); for (var i = 0; i < all.length; i++) if (all[i].email === email) return all[i]; return null; }
function auth_(token) {
  if (!token) return null;
  var raw = prop_('s_' + token); if (!raw) return null;
  var s = JSON.parse(raw); if (s.exp < Date.now()) { PropertiesService.getScriptProperties().deleteProperty('s_' + token); return null; }
  var email = s.email, isOwner = CFG.OWNERS.indexOf(email) >= 0, acc = findAccount_(email);
  var role = isOwner ? 'system' : (acc && acc.status === 'مفعّل' ? acc.role : '');
  return {email: email, owner: isOwner, role: role, active: !!role, tname: acc ? acc.tname : '', name: acc ? acc.name : '', status: acc ? acc.status : (isOwner ? 'مفعّل' : ''), account: acc};
}
/* تنظيف الجلسات: حذف المنتهية، والإبقاء على آخر 5 أجهزة لكل بريد */
function purgeSessions_() {
  var ps = PropertiesService.getScriptProperties(), all = ps.getProperties(), now = Date.now(), byEmail = {};
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('s_') !== 0 && k.indexOf('d_') !== 0) return;
    var s; try { s = JSON.parse(all[k]); } catch (e) { ps.deleteProperty(k); return; }
    if (!s || s.exp < now) { ps.deleteProperty(k); return; }
    if (k.indexOf('s_') === 0) (byEmail[s.email] = byEmail[s.email] || []).push({k: k, exp: s.exp});
  });
  Object.keys(byEmail).forEach(function (e) { byEmail[e].sort(function (a, b) { return b.exp - a.exp; }).slice(5).forEach(function (x) { ps.deleteProperty(x.k); }); });
}
/* «الدخول بالبصمة»: رمز جهاز طويل الأمد يُفتح محلياً ببصمة الجوال ثم يُستبدل بجلسة جديدة */
function device_(me, p) {
  var ps = PropertiesService.getScriptProperties();
  if (p.revoke) { ps.deleteProperty('d_' + p.revoke); return ok_({}); }
  var t = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  ps.setProperty('d_' + t, JSON.stringify({email: me.email, exp: Date.now() + 180 * 864e5, label: String(p.label || '').slice(0, 60)}));
  return ok_({device: t});
}
function resume_(dev) {
  if (!dev) return {ok: false, error: 'auth'};
  var raw = prop_('d_' + dev); if (!raw) return {ok: false, error: 'انتهى تسجيل هذا الجهاز، ادخل بالرمز مرة واحدة'};
  var d = JSON.parse(raw); if (d.exp < Date.now()) { PropertiesService.getScriptProperties().deleteProperty('d_' + dev); return {ok: false, error: 'انتهى تسجيل هذا الجهاز، ادخل بالرمز مرة واحدة'}; }
  d.exp = Date.now() + 180 * 864e5; PropertiesService.getScriptProperties().setProperty('d_' + dev, JSON.stringify(d));
  return ok_({token: newSession_(d.email, 'البصمة / الجهاز المحفوظ')});
}
function newSession_(email, how) {
  try { purgeSessions_(); } catch (e) {}
  logLogin_(email, how);
  var token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  PropertiesService.getScriptProperties().setProperty('s_' + token, JSON.stringify({email: email, exp: Date.now() + CFG.SESSION_DAYS * 864e5}));
  var acc = findAccount_(email);
  if (acc) { var cl = accSheet_().getRange(acc.row, 7); cl.setNumberFormat('@'); cl.setValue(nowStr_()); }
  return token;
}
function sendCode_(email, phone) {
  var masked = '';
  if (phone && !email) { var pa = findAccountByPhone_(phone); if (!pa) return {ok: false, error: 'هذا الرقم غير مسجّل في المنصة. ادخل بالبريد، أو اطلب من الإدارة إضافة رقمك'}; email = pa.email; masked = maskEmail_(email); }
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {ok: false, error: 'اكتب بريداً صحيحاً'};
  var c = CacheService.getScriptCache(), k = 'otp_' + email, prev = c.get(k);
  if (prev && JSON.parse(prev).at > Date.now() - 45000) return {ok: false, error: 'انتظر دقيقة ثم اطلب رمزاً جديداً'};
  var code = String(Math.floor(100000 + Math.random() * 900000));
  c.put(k, JSON.stringify({code: code, tries: 0, at: Date.now()}), 600);
  MailApp.sendEmail({to: email, subject: 'رمز الدخول إلى ' + CFG.APP + ': ' + code, name: CFG.APP,
    htmlBody: mail_('رمز الدخول', '<p style="margin:0 0 12px">استخدم هذا الرمز للدخول إلى منصة ' + CFG.APP + '. صالح لمدة 10 دقائق.</p>' +
      '<div style="font-size:34px;font-weight:800;letter-spacing:8px;background:#f6eedb;color:#6a1820;border-radius:12px;padding:14px;text-align:center;direction:ltr">' + code + '</div>' +
      '<p style="margin:14px 0 0;color:#74645d;font-size:13px">إذا لم تطلب الرمز فتجاهل هذه الرسالة.</p>')});
  return ok_({sentTo: masked || maskEmail_(email)});
}
function verifyCode_(email, code, phone) {
  var byPhone = !!(phone && !email);
  if (phone && !email) { var pa = findAccountByPhone_(phone); if (!pa) return {ok: false, error: 'هذا الرقم غير مسجّل'}; email = pa.email; }
  email = String(email || '').trim().toLowerCase();
  var c = CacheService.getScriptCache(), k = 'otp_' + email, raw = c.get(k);
  if (!raw) return {ok: false, error: 'انتهت صلاحية الرمز، اطلب رمزاً جديداً'};
  var o = JSON.parse(raw);
  if (o.tries >= 5) { c.remove(k); return {ok: false, error: 'محاولات كثيرة، اطلب رمزاً جديداً'}; }
  if (String(code).trim() !== o.code) { o.tries++; c.put(k, JSON.stringify(o), 600); return {ok: false, error: 'الرمز غير صحيح'}; }
  c.remove(k);
  return ok_({token: newSession_(email, byPhone ? 'رمز (الدخول بالجوال)' : 'رمز البريد')});
}
function googleLogin_(cred) {
  var cid = prop_('GOOGLE_CLIENT_ID'); if (!cid || !cred) return {ok: false, error: 'الدخول بزر Google غير مفعّل'};
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred), {muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) return {ok: false, error: 'تعذّر التحقق من حساب Google'};
  var t = JSON.parse(r.getContentText());
  if (t.aud !== cid || String(t.email_verified) !== 'true') return {ok: false, error: 'تعذّر التحقق من حساب Google'};
  return ok_({token: newSession_(String(t.email).toLowerCase(), 'Google')});
}
function claim_(me, p) {
  if (me.active) return ok_({});
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = accSheet_(), acc = findAccount_(me.email);
    var role = p.want === 'admin' ? 'الإدارة' : p.want === 'exams' ? 'لجنة الاختبارات' : 'معلم';
    var auto = false;
    if (p.want !== 'admin' && p.want !== 'exams' && p.tname) {
      var dbA = readDb_().db, tA = (dbA.teachers || {})[tidOf_(dbA, p.tname)] || {};
      auto = (tA.email && String(tA.email).toLowerCase() === me.email) || (tA.phone && phoneKey_(tA.phone) && phoneKey_(tA.phone) === phoneKey_(p.phone));
    }
    var row = [me.email, p.name || canon_(p.tname) || '', role, canon_(p.tname) || '', auto ? 'مفعّل' : 'بانتظار الاعتماد', nowStr_(), nowStr_(), auto ? 'تفعيل تلقائي: الجوال مطابق' : ''];
    if (acc) sh.getRange(acc.row, 1, 1, 7).setNumberFormat('@').setValues([row.slice(0, 7)]); else { sh.appendRow(row); sh.getRange(sh.getLastRow(), 6, 1, 2).setNumberFormat('@').setValues([[row[5], row[6]]]); }
    if (p.phone) { var a2 = findAccount_(me.email); if (a2) sh.getRange(a2.row, 9).setValue(String(p.phone)); }
  } finally { lock.releaseLock(); }
  if (p.photo && p.tname) { try { var db0 = readDb_().db, tid0 = tidOf_(db0, p.tname); if (tid0) savePhoto_(tid0, p.photo, db0.teachers[tid0].name, me.email, 'self'); } catch (e) {} }
  var link = appUrl_();
  if (auto) return ok_({auto: true});
  CFG.OWNERS.forEach(function (o) {
    MailApp.sendEmail({to: o, subject: 'طلب انضمام جديد إلى ' + CFG.APP, name: CFG.APP,
      htmlBody: mail_('طلب انضمام جديد', '<p><b>' + esc_(p.name || canon_(p.tname) || me.email) + '</b> (' + esc_(me.email) + ') يطلب الدخول بصفة <b>' + esc_(p.want === 'admin' ? 'الإدارة' : p.want === 'exams' ? 'لجنة الاختبارات' : 'معلم') + '</b>.</p><p>اعتمده من: النظام ← بوابة الحسابات.</p>' + btn_(link, 'فتح المنصة'))});
  });
  return ok_({});
}
function accounts_(me, p) {
  if (me.role !== 'system') return {ok: false, error: 'forbidden'};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var mailTo = null, msg = '';
  try {
    var sh = accSheet_(), acc = p.email ? findAccount_(p.email) : null;
    if (p.op === 'invite' || p.op === 'save') {
      var email = String(p.email || '').trim().toLowerCase();
      var row = [email, p.name || '', ROLE_AR[p.role] || 'معلم', canon_(p.tname) || '', p.status || 'مفعّل', acc ? acc.requested : Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'), acc ? acc.last : '', p.notes || (acc ? acc.notes : ''), p.phone != null ? String(p.phone) : (acc ? acc.phone : '')];
      var target = acc || (p.row ? {row: +p.row} : null);
      if (target) sh.getRange(target.row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
      if (email && (p.op === 'invite' || (acc && acc.status !== 'مفعّل' && row[4] === 'مفعّل'))) mailTo = {email: email, name: p.name || p.tname || '', role: row[2]};
    } else if (p.op === 'quick') {
      var have = readAccounts_(), stamp = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm');
      (p.list || []).forEach(function (t) {
        var em = String(t.email || '').trim().toLowerCase(), tn = canon_(t.tname);
        if (have.some(function (a) { return (em && a.email === em) || (tn && a.tname === tn); })) return;
        sh.appendRow([em, t.name || tn, ROLE_AR[t.role] || 'معلم', tn, em ? 'مفعّل' : 'بانتظار البريد', stamp, '', 'دعوة سريعة', String(t.phone || '')]);
      });
    } else if (p.op === 'revoke' && acc) {
      sh.getRange(acc.row, 5).setValue('موقوف');
    } else if (p.op === 'delete' && (acc || p.row)) {
      sh.deleteRow(acc ? acc.row : +p.row);
    }
  } finally { lock.releaseLock(); }
  var link = appUrl_();
  if (mailTo) {
    msg = 'السلام عليكم ' + (mailTo.name ? 'أ. ' + mailTo.name : '') + '\nتمت إضافتك في منصة ' + CFG.APP + ' بصفة: ' + mailTo.role + '.\nادخل من الرابط واكتب بريدك ' + mailTo.email + ' ليصلك رمز الدخول:\n' + link;
    MailApp.sendEmail({to: mailTo.email, subject: 'دعوة إلى منصة ' + CFG.APP, name: CFG.APP,
      htmlBody: mail_('أهلاً بك في المنصة', '<p>' + esc_(mailTo.name ? 'أ. ' + mailTo.name + '،' : '') + ' تمت إضافتك في منصة ' + CFG.APP + ' بصفة <b>' + esc_(mailTo.role) + '</b>.</p><p>افتح الرابط، واكتب بريدك هذا، فيصلك رمز الدخول. ثم أضف المنصة إلى شاشة جوالك لتفتحها كتطبيق.</p>' + btn_(link, 'الدخول إلى المنصة'))});
  }
  return ok_({accounts: readAccounts_(), message: msg, link: link});
}
function esc_(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
function btn_(href, label) { return '<p style="margin:18px 0 0"><a href="' + href + '" style="display:inline-block;background:#6a1820;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:700">' + label + '</a></p>'; }
function mail_(title, body) {
  return '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#f7f4f1;padding:20px"><div style="max-width:520px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e5ddd5">' +
    '<div style="background:#6a1820;color:#fbf3ea;padding:16px 20px;border-bottom:3px solid #c29a2d"><div style="font-size:19px;font-weight:800">' + CFG.APP + '</div><div style="font-size:12.5px;color:#e3c9bd">مجمع اليحيى القرآني · جامع اليحيى بحي النسيم</div></div>' +
    '<div style="padding:20px;color:#2b1a17;font-size:15px;line-height:1.7"><h2 style="margin:0 0 10px;font-size:18px">' + title + '</h2>' + body + '</div></div></div>';
}

/* ================= DATA STORE (_db) ================= */
function dbSheet_() {
  var ss = master_(), sh = ss.getSheetByName('_db');
  if (!sh) { sh = ss.insertSheet('_db'); sh.getRange(1, 1, 1, 5).setValues([['collection', 'id', 'json', 'updated_at', 'by']]); sh.setFrozenRows(1); sh.hideSheet(); }
  return sh;
}
function readDb_() {
  var c = CacheService.getScriptCache(), hit = c.get('db_v');
  var sh = dbSheet_(), n = sh.getLastRow();
  var v = n > 1 ? sh.getRange(2, 1, n - 1, 3).getValues() : [];
  var db = {}, idx = {};
  for (var i = 0; i < v.length; i++) {
    var coll = v[i][0], id = String(v[i][1]); if (!coll) continue;
    var doc; try { doc = JSON.parse(v[i][2]); } catch (e) { continue; }
    (db[coll] = db[coll] || {})[id] = doc; idx[coll + '|' + id] = i + 2;
  }
  return {db: db, idx: idx, sh: sh};
}
function deepMerge_(a, b) {
  for (var k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = deepMerge_(a[k] && typeof a[k] === 'object' ? a[k] : {}, b[k]);
    else a[k] = b[k];
  }
  return a;
}
function bumpVersion_() { CacheService.getScriptCache().put('ver', String(Date.now()), 21600); }

/* ================= ATTENDANCE FILES ================= */
function pickSheet_(ss, fid) {
  var c = CacheService.getScriptCache(), k = 'sel_' + fid, hit = c.get(k);
  if (hit) { var o = JSON.parse(hit); var s = ss.getSheetByName(o.sheet); if (s && addDays_(o.fs, 34) >= today_()) return {sheet: s, fs: o.fs}; }
  var best = null;
  ss.getSheets().forEach(function (s) {
    if (s.getMaxColumns() < 60) return;
    // «تاريخ أول أحد في الشهر» في الصف الثالث (الخلية AY3 في الكشف الحالي)؛ نبحث في الصف كله احتياطاً
    var row3 = s.getRange(3, 1, 1, Math.min(s.getMaxColumns(), 75)).getDisplayValues()[0], m = null;
    for (var ci = row3.length - 1; ci >= 0 && !m; ci--) m = /(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/.exec(String(row3[ci]).replace(/[\u200e\u200f]/g, ''));
    if (!m) return;
    var ds = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    if (ds <= today_() && (!best || ds > best.fs)) best = {sheet: s, fs: ds};
  });
  if (best) c.put(k, JSON.stringify({sheet: best.sheet.getName(), fs: best.fs}), 21600);
  return best;
}
function readFile_(meta, force) {
  var c = CacheService.getScriptCache(), k = 'grid_' + meta.id;
  if (!force) { var hit = c.get(k); if (hit) return JSON.parse(hit); }
  var out = {id: meta.id, file_id: meta.file_id, halaqa: meta.halaqa, stage: meta.stage, order: meta.order, teachers: meta.teachers || [], students: meta.students || [], grid: null, sheet: meta.sheet, first_sunday: meta.first_sunday, synced_at: null, has_reports: !!meta.report_book};
  try {
    var ss = SpreadsheetApp.openById(meta.file_id), sel = pickSheet_(ss, meta.id);
    if (sel) {
      var g = sel.sheet.getRange(1, 1, Math.min(60, sel.sheet.getMaxRows()), Math.min(49, sel.sheet.getMaxColumns())).getDisplayValues(), last = 7;
      while (last < g.length && String(g[last][2] || '').trim()) last++;
      var grid = g.slice(0, last);
      out.grid = grid; out.sheet = sel.sheet.getName(); out.first_sunday = sel.fs;
      out.teachers = String(g[4][1] || '').split(/\n/).map(function (s) { return canon_(s); }).filter(String);
      out.students = grid.slice(7).map(function (r) { return String(r[2] || '').trim(); }).filter(String);
      if (String(g[2][12] || '').trim()) out.halaqa = String(g[2][12]).trim();
      out.synced_at = new Date().toISOString();
    }
  } catch (err) { out.error = String(err.message || err); }
  try { c.put(k, JSON.stringify(out), CFG.GRID_TTL); } catch (e) {}
  return out;
}
function allFiles_(db) {
  var metas = Object.keys(db.files || {}).map(function (id) { var f = db.files[id]; return {id: id, file_id: f.file_id, halaqa: f.halaqa, stage: f.stage, order: f.order, teachers: f.teachers, students: f.students, sheet: f.sheet, first_sunday: f.first_sunday, report_book: f.report_book}; });
  metas.sort(function (a, b) { return (a.order || 99) - (b.order || 99); });
  return metas.map(function (m) { return readFile_(m); });
}
function teacherFiles_(files, tname) { var n = norm_(canon_(tname)); return files.filter(function (f) { return (f.teachers || []).some(function (t) { return norm_(canon_(t)) === n; }); }); }
function tidOf_(db, name) {
  if (!name) return null; var n = norm_(canon_(name)), tk = tokens_(canon_(name)), ts = db.teachers || {};
  for (var id in ts) { var t = ts[id]; if (norm_(t.name) === n || (t.aliases || []).some(function (a) { return norm_(a) === n; })) return id; }
  for (var id2 in ts) { var k = tokens_(ts[id2].name); if (k[0] === tk[0] && k[k.length - 1] === tk[tk.length - 1]) return id2; }
  return null;
}

/* ================= BOOT ================= */
function boot_(me, p) {
  touch_(me);
  var store = readDb_(), db = store.db;
  var pub = {email: me.email, role: me.role, active: me.active, owner: me.owner, tname: me.tname, name: me.name, status: me.status};
  var files = allFiles_(db);
  if (!me.active) {
    var names = []; files.forEach(function (f) { (f.teachers || []).forEach(function (t) { if (names.indexOf(t) < 0) names.push(t); }); });
    return ok_({me: pub, teacherNames: names, link: appUrl_()});
  }
  var data = {};
  var full = me.role === 'system' || me.role === 'admin';
  var tid = tidOf_(db, me.tname);
  var athAdmin = ((db.config || {}).athar || {}).admin_teacher_id;
  if (full) {
    ['teachers', 'students', 'exams', 'athar', 'meetings', 'config', 'athar_log', 'tasmee', 'tatt', 'notices', 'nreads', 'comp'].forEach(function (c) { data[c] = db[c] || {}; });
    data.files = {}; files.forEach(function (f) { data.files[f.id] = f; });
  } else {
    var mine = teacherFiles_(files, me.tname), myIds = mine.map(function (f) { return f.id; });
    var committee = me.role === 'exams' || hasGrant_(db, me.email, 'committee');
    data.files = {}; (committee ? files : mine).forEach(function (f) { data.files[f.id] = f; });
    var cfs = compMember_(db, me) ? compFiles_(db, files) : [], cids = cfs.map(function (f) { return f.id; });
    cfs.forEach(function (f) { data.files[f.id] = f; });
    data.comp = {}; Object.keys(db.comp || {}).forEach(function (id) { if (cids.indexOf(id.split('_')[0]) >= 0) data.comp[id] = db.comp[id]; });
    data.teachers = {}; Object.keys(db.teachers || {}).forEach(function (id) { var t = db.teachers[id]; data.teachers[id] = {name: t.name, aliases: t.aliases || [], order: t.order}; });
    data.meetings = db.meetings || {}; data.config = {athar: (db.config || {}).athar || {}, targets: (db.config || {}).targets || {}};
    data.exams = {};
    Object.keys(db.exams || {}).forEach(function (id) { var e = db.exams[id];
      if (e.kind === 'داخلي' && (me.role === 'exams' || hasGrant_(db, me.email, 'committee') || myIds.indexOf(e.fid) >= 0 || e.requested_by === me.email)) data.exams[id] = e; });
    data.athar = {}; data.athar_log = {};
    if (tid && db.athar && db.athar[tid]) data.athar[tid] = db.athar[tid];
    Object.keys(db.athar_log || {}).forEach(function (id) { if (tid && (id.indexOf(tid + '_') === 0 || tid === athAdmin)) data.athar_log[id] = db.athar_log[id]; });
    if (tid && tid === athAdmin) { data.athar = db.athar || {}; data.athar_log = db.athar_log || {}; }
    data.tasmee = {}; Object.keys(db.tasmee || {}).forEach(function (id) { if (myIds.indexOf(id.split('_')[0]) >= 0) data.tasmee[id] = db.tasmee[id]; });
    data.tatt = {}; Object.keys(db.tatt || {}).forEach(function (id) { if (tid && id.indexOf(tid + '_') === 0) data.tatt[id] = db.tatt[id]; });
    data.config.perms = (db.config || {}).perms || {}; data.config.grants = (db.config || {}).grants || {}; data.config.exam = (db.config || {}).exam || {}; data.config.phrases = (db.config || {}).phrases || null; data.config.day = (db.config || {}).day || {}; data.config.comp = (db.config || {}).comp || null;
    data.students = {}; if (me.role === 'exams' || hasGrant_(db, me.email, 'committee')) data.students = db.students || {};
    data.notices = {}; Object.keys(db.notices || {}).forEach(function (id) { var n = db.notices[id]; if (n && (Date.now() - new Date(n.at).getTime()) < 21 * 864e5 && (!n.to || n.to === 'teachers' || n.to === 'all' || (tid && n.to === 't:' + tid))) data.notices[id] = n; });
    data.nreads = {}; Object.keys(db.nreads || {}).forEach(function (id) { if (tid && id.slice(-(tid.length + 2)) === '__' + tid) data.nreads[id] = db.nreads[id]; });
  }
  var out = {me: pub, data: data, link: appUrl_(), serverTime: new Date().toISOString(), photosVer: (prop_('PHOTOS_VER') || '0') + ':' + Object.keys(db.photos || {}).map(function (k) { return k + (db.photos[k].file || '').slice(-4); }).join('')};
  if (me.role === 'system') out.accounts = readAccounts_();
  if (full) out.examsBook = 'https://docs.google.com/spreadsheets/d/' + (prop_('EXAMS_SRC') || EXAMS_SRC) + '/edit';
  var etag = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(out.data) + JSON.stringify(out.me) + (out.accounts ? JSON.stringify(out.accounts) : '')));
  if (p.etag && p.etag === etag) return ok_({same: true, etag: etag});
  out.etag = etag;
  return ok_(out);
}

/* ================= WRITES ================= */
function nextExamDayOk_(date) {
  var w = dow_(date); if (w !== 1 && w !== 3) return false;
  return today_() < date; // الرفع قبل يوم الاختبار
}
function canWrite_(me, db, coll, id, op, data, cur) {
  var r = me.role;
  if (r === 'system') return true;
  if (coll === 'config') return false;
  if (r === 'admin') return true;
  var tid = tidOf_(db, me.tname), athAdmin = ((db.config || {}).athar || {}).admin_teacher_id;
  if (coll === 'tatt') return !!tid && id.indexOf(tid + '_') === 0 && op !== 'delete';
  if (coll === 'comp') return compMember_(db, me) && compFiles_(db).some(function (f) { return f.id === String(id).split('_')[0]; });
  if (coll === 'nreads') return !!tid && op === 'set' && id.slice(-(tid.length + 2)) === '__' + tid;
  if (coll === 'athar_log') return !!tid && (id.indexOf(tid + '_') === 0 || tid === athAdmin);
  if (coll === 'meetings') return !!tid && tid === athAdmin && op === 'update';
  if (coll === 'athar') return !!tid && tid === athAdmin;
  if (coll === 'exams') {
    if (r !== 'exams' && hasGrant_(db, me.email, 'committee')) r = 'exams';
    var files = allFiles_(db), mine = teacherFiles_(files, me.tname).map(function (f) { return f.id; });
    if (op === 'set' && !cur) {
      if (!data || data.kind !== 'داخلي') return false;
      if (r === 'exams' && data.adhoc) return true; // اختبار مباشر من اللجنة
      if (!nextExamDayOk_(data.date)) throw new Error('انتهى وقت الرفع لهذا اليوم. الرفع يكون قبل يوم الاختبار.');
      return r === 'exams' || mine.indexOf(data.fid) >= 0;
    }
    if (!cur || cur.kind !== 'داخلي') return false;
    if (r === 'exams') return true;
    if (op === 'delete') return cur.requested_by === me.email && today_() < cur.date && (cur.score == null || cur.score === '');
    // المعلم يرد على ملاحظات اللجنة على طالبه
    if (op === 'update' && data && Object.keys(data).every(function (k) { return k === 'thread'; })) return cur.requested_by === me.email || mine.indexOf(cur.fid) >= 0;
    return false;
  }
  return false;
}
function write_(me, p) {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var store = readDb_(), db = store.db, coll = p.coll, op = p.op, id = p.id || (coll.charAt(0) + Utilities.getUuid().slice(0, 8));
    var cur = (db[coll] || {})[id];
    if (!canWrite_(me, db, coll, id, op, p.data, cur)) return {ok: false, error: 'لا تملك صلاحية هذا الإجراء'};
    if (op === 'update' && !cur) return {ok: false, error: 'السجل غير موجود'};
    var doc = op === 'delete' ? null : op === 'set' ? p.data : deepMerge_(JSON.parse(JSON.stringify(cur)), p.data);
    if (coll === 'exams' && doc && op === 'set' && !cur) { doc.requested_by = doc.requested_by || me.email; doc.requested_at = doc.requested_at || new Date().toISOString(); }
    var row = store.idx[coll + '|' + id], sh = store.sh, stamp = new Date().toISOString();
    if (op === 'delete') { if (row) sh.deleteRow(row); }
    else if (row) sh.getRange(row, 3, 1, 3).setValues([[JSON.stringify(doc), stamp, me.email]]);
    else sh.appendRow([coll, id, JSON.stringify(doc), stamp, me.email]);
    SpreadsheetApp.flush();
    (db[coll] = db[coll] || {}); if (doc) db[coll][id] = doc; else delete db[coll][id];
    try { report_(coll, db); } catch (e) {}
    if (coll === 'exams') { try { syncExamsBook_(db); } catch (e) {} }
    var extra = {};
    if (coll === 'tatt') { try { var dd = (doc || cur || {}); extra.file = tattPush_(db, dd.teacher_id || id.split('_')[0], dd.date || id.split('_')[1], doc ? doc.status : ''); } catch (e) { extra.file = 'error: ' + (e && e.message || e); } }
    return ok_({id: id, doc: doc, file: extra.file});
  } finally { lock.releaseLock(); }
}
function tasmee_(me, p) {
  var store = readDb_(), db = store.db;
  var meta = (db.files || {})[p.fid]; if (!meta) return {ok: false, error: 'الحلقة غير موجودة'};
  var f = readFile_({id: p.fid, file_id: meta.file_id, halaqa: meta.halaqa, stage: meta.stage, order: meta.order});
  var allowed = me.role === 'system' || me.role === 'admin' || teacherFiles_([f], me.tname).length > 0;
  if (!allowed) return {ok: false, error: 'لا تملك صلاحية الرصد في هذه الحلقة'};
  var fs = f.first_sunday, diff = Math.round((new Date(p.date + 'T12:00:00+03:00') - new Date(fs + 'T12:00:00+03:00')) / 864e5);
  var w = Math.floor(diff / 7), d = diff % 7, isH = p.kind === 'h' || (Array.isArray(p.items) && p.items.length > 0 && p.items.every(function (x) { return x.kind === 'h'; }));
  if (w < 0 || w > 4 || d > (isH ? 4 : 3)) return {ok: false, error: isH ? 'لا يوجد عمود حضور لهذا اليوم' : 'لا يوجد عمود تسميع لهذا اليوم'};
  var items = Array.isArray(p.items) && p.items.length ? p.items : [{name: p.name, value: p.value, kind: p.kind}];
  var colOf = function (h) { return h ? (d === 4 ? 3 + 9 * w + 8 + 1 : 3 + 9 * w + 2 * d + 1) : 4 + 9 * w + 2 * d + 1; }; // رقم العمود في الورقة (1-based)
  for (var q = 0; q < items.length; q++) {
    var hq = items[q].kind === 'h';
    if (hq && ['', 'حاضر', 'متأخر', 'غائب', 'معتذر'].indexOf(items[q].value || '') < 0) return {ok: false, error: 'قيمة حضور غير صحيحة'};
    if (!hq && d > 3) return {ok: false, error: 'لا يوجد عمود تسميع لهذا اليوم'};
  }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.openById(meta.file_id), sh = ss.getSheetByName(f.sheet);
    var names = sh.getRange(8, 3, Math.max(1, sh.getMaxRows() - 7), 1).getDisplayValues().map(function (r) { return String(r[0]).trim(); });
    for (var q2 = 0; q2 < items.length; q2++) {
      var it = items[q2], i = names.indexOf(String(it.name).trim()); if (i < 0) continue;
      sh.getRange(8 + i, colOf(it.kind === 'h')).setValue(it.value || '');
      if (it.kind === 'h' && (it.value === 'غائب' || it.value === 'معتذر') && d <= 3) sh.getRange(8 + i, colOf(false)).setValue('');
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('grid_' + p.fid);
  var log = master_().getSheetByName('سجل التسميع') || master_().insertSheet('سجل التسميع');
  if (log.getLastRow() === 0) { log.setRightToLeft(true); log.appendRow(['الوقت', 'التاريخ', 'الحلقة', 'الطالب', 'التسميع', 'رصده']); }
  var stamp = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm');
  log.getRange(log.getLastRow() + 1, 1, items.length, 6).setValues(items.map(function (it) { return [stamp, p.date, meta.halaqa, it.name, (it.kind === 'h' ? 'حضور: ' : '') + (it.value || '(مسح)'), me.email]; }));
  return ok_({file: readFile_({id: p.fid, file_id: meta.file_id, halaqa: meta.halaqa, stage: meta.stage, order: meta.order}, true)});
}

function hasGrant_(db, email, key) { var g = ((db.config || {}).grants || {})[String(email || '').toLowerCase()] || []; return g.indexOf(key) >= 0; }
/* تقارير الطلاب: تُقرأ من ملف تقارير الحلقة إن وُجد (report_book في بيانات الحلقة) */
function studentReports_(me, p) {
  var db = readDb_().db, meta = (db.files || {})[p.fid]; if (!meta) return {ok: false, error: 'الحلقة غير موجودة'};
  var f = readFile_({id: p.fid, file_id: meta.file_id, halaqa: meta.halaqa, stage: meta.stage, order: meta.order});
  if (!(me.role === 'system' || me.role === 'admin' || teacherFiles_([f], me.tname).length)) return {ok: false, error: 'لا تملك صلاحية هذه الحلقة'};
  if (!meta.report_book) return ok_({rows: []});
  var sh = SpreadsheetApp.openById(meta.report_book).getSheetByName('تقارير الطلاب'); if (!sh) return ok_({rows: []});
  var v = sh.getRange(6, 1, Math.max(1, sh.getLastRow() - 5), 5).getDisplayValues();
  return ok_({rows: v.filter(function (r) { return String(r[1]).trim(); }).map(function (r) { return {name: String(r[1]).trim(), phone: String(r[2]).trim(), text: String(r[4])}; }), weeks: sh.getRange(2, 2, 2, 5).getDisplayValues()});
}

/* ================= TEACHER PHOTOS ================= */
/* الصور تُحفظ في مجلد «صور المعلمين» بجانب قاعدة البيانات، وتسجَّل في _db كرقم ملف فقط */
function photoFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PHOTO_FOLDER');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var master = DriveApp.getFileById(CFG.MASTER_ID), parents = master.getParents();
  var parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var ex = parent.getFoldersByName('صور المعلمين'), folder = ex.hasNext() ? ex.next() : parent.createFolder('صور المعلمين');
  props.setProperty('PHOTO_FOLDER', folder.getId());
  return folder;
}
function setDoc_(coll, id, doc, by) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var store = readDb_(), row = store.idx[coll + '|' + id], sh = store.sh, stamp = new Date().toISOString();
    if (!doc) { if (row) sh.deleteRow(row); }
    else if (row) sh.getRange(row, 3, 1, 3).setValues([[JSON.stringify(doc), stamp, by || '']]);
    else sh.appendRow([coll, id, JSON.stringify(doc), stamp, by || '']);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}
function bumpPhotos_() { PropertiesService.getScriptProperties().setProperty('PHOTOS_VER', String(Date.now())); }
function photoSrc_(fileId) {
  var c = CacheService.getScriptCache(), k = 'ph_' + fileId, hit = c.get(k); if (hit) return hit;
  var f = DriveApp.getFileById(fileId), isImg = String(f.getMimeType()).indexOf('image/') === 0, blob = isImg && f.getSize() <= 70000 ? f.getBlob() : f.getThumbnail();
  if (!blob) return null;
  var src = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
  try { c.put(k, src, 21600); } catch (e) {}
  return src;
}
function photos_(me) {
  var db = readDb_().db, all = db.photos || {}, out = {}, ids = Object.keys(all);
  if (me.role !== 'system' && me.role !== 'admin') { var tid = tidOf_(db, me.tname); ids = tid && all[tid] ? [tid] : []; }
  ids.forEach(function (k) { try { var s = photoSrc_(all[k].file); if (s) out[k] = s; } catch (e) {} });
  return ok_({photos: out, ver: (prop_('PHOTOS_VER') || '0') + ':' + Object.keys(all).map(function (k) { return k + (all[k].file || '').slice(-4); }).join('')});
}
function savePhoto_(tid, src, name, by, from) {
  if (String(src).indexOf('data:image/') !== 0 || src.length > 400000) throw new Error('الصورة كبيرة أو غير صالحة');
  var parts = src.split(','), type = parts[0].replace('data:', '').replace(';base64', '');
  var file = photoFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(parts[1]), type, name + '.jpg'));
  setDoc_('photos', tid, {file: file.getId(), from: from || 'upload', at: new Date().toISOString()}, by);
  bumpPhotos_();
}
function setPhoto_(me, p) {
  var db = readDb_().db, t = (db.teachers || {})[p.tid]; if (!t) return {ok: false, error: 'المعلم غير موجود'};
  var own = me.role === 'teacher' && tidOf_(db, me.tname) === p.tid;
  if (me.role !== 'system' && me.role !== 'admin' && !own) return {ok: false, error: 'forbidden'};
  if (!p.src) { setDoc_('photos', p.tid, null, me.email); bumpPhotos_(); return ok_({}); }
  try { savePhoto_(p.tid, p.src, t.name, me.email, own ? 'self' : 'upload'); } catch (e) { return {ok: false, error: e.message}; }
  return ok_({});
}
function importPhotos_(me) {
  if (me.role !== 'system' && me.role !== 'admin') return {ok: false, error: 'forbidden'};
  var db = readDb_().db, best = {}, unmatched = [];
  var isFace = function (f) { var n = f.getName(), m = String(f.getMimeType()); return m.indexOf('image/') === 0 && /صورة\s*شخصي|شخصية|personal|photo/i.test(n) && !/هوية|بطاقة|إقامة|اقامة/.test(n); };
  var consider = function (tid, f) { if (!tid) return; if (!best[tid] || f.getLastUpdated() > best[tid].getLastUpdated()) best[tid] = f; };
  // 1) مجلد «صور وملفات المعلمين»: مجلد لكل معلم، فيه ملف «صورة شخصية …»
  var walk = function (folder, depth) {
    var tidF = tidOf_(db, folder.getName().replace(/^\d+\s*/, ''));
    var files = folder.getFiles();
    while (files.hasNext()) { var f = files.next(); if (!isFace(f)) continue;
      var t = tidF || tidOf_(db, f.getName().replace(/\.[^.]+$/, '').replace(/صورة\s*شخصية\s*[-–]?\s*/, '').replace(/\(\d+\)/, '').trim());
      if (t) consider(t, f); else unmatched.push(f.getName()); }
    if (depth < 2) { var subs = folder.getFolders(); while (subs.hasNext()) walk(subs.next(), depth + 1); }
  };
  try { walk(DriveApp.getFolderById(CFG.TEACHER_FILES_FOLDER), 0); } catch (e) { unmatched.push('تعذّر فتح مجلد «صور وملفات المعلمين»'); }
  // 2) مجلد «صور المعلمين» الخاص بالمنصة: صور مسمّاة باسم المعلم
  var folder = photoFolder_(), fs = folder.getFiles();
  while (fs.hasNext()) { var g = fs.next(); if (String(g.getMimeType()).indexOf('image/') !== 0) continue;
    var tg = tidOf_(db, g.getName().replace(/\.[^.]+$/, '').replace(/^أ\.?\s*/, '')); if (tg) consider(tg, g); else unmatched.push(g.getName()); }
  var matched = [];
  Object.keys(best).forEach(function (tid) { var cur = (db.photos || {})[tid]; if (cur && cur.from === 'upload') return; // لا نستبدل صورة رُفعت يدوياً
    setDoc_('photos', tid, {file: best[tid].getId(), from: 'drive', at: new Date().toISOString()}, me.email); matched.push(db.teachers[tid].name); });
  bumpPhotos_();
  return ok_({matched: matched, unmatched: unmatched, folderUrl: folder.getUrl()});
}

/* ================= READABLE REPORT TABS ================= */
/* جدول التقارير في Google Sheets: نسخة من هذه الجداول تُكتب فيه تلقائياً */
var REPORT_TABS = {'الاختبارات': 'الاختبارات', 'الطلاب المسجلون': 'الطلاب', 'المعلمون': 'المعلمون', 'التحضير اليومي': 'الحضور اليومي', 'برنامج أثر': 'برنامج أثر'};
function putTab_(ss, name, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.setRightToLeft(true); sh.clearContents();
  if (!rows.length) return;
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold'); sh.setFrozenRows(1);
}
function writeTab_(name, rows) {
  putTab_(master_(), name, rows);
  if (REPORT_TABS[name] && CFG.REPORT_ID) { try { putTab_(SpreadsheetApp.openById(CFG.REPORT_ID), REPORT_TABS[name], rows); } catch (e) {} }
}
function hijriStr_(d) { if (!d) return ''; try { return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(d + 'T12:00:00+03:00')); } catch (e) { return ''; } }
/* يرسل المتصفح (الإدارة) جداول الحضور وأثر المحسوبة، فتُكتب في قاعدة البيانات وجدول التقارير */
function reportSync_(me, p) {
  if (['system', 'admin'].indexOf(me.role) < 0) return {ok: false, error: 'forbidden'};
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return ok_({busy: true});
  try {
    if (p.att && p.att.length > 1) writeTab_('التحضير اليومي', p.att);
    if (p.athar && p.athar.length > 1) writeTab_('برنامج أثر', p.athar);
  } finally { lock.releaseLock(); }
  return ok_({url: CFG.REPORT_ID ? 'https://docs.google.com/spreadsheets/d/' + CFG.REPORT_ID + '/edit' : ''});
}
function grade_(s) { return s === null || s === '' || s === undefined ? '' : s >= 90 ? 'ممتاز' : s >= 80 ? 'جيد جداً' : s >= 70 ? 'جيد' : s >= 60 ? 'مقبول' : 'لم يجتز'; }
function report_(coll, db) {
  if (coll === 'students') writeTab_('الطلاب المسجلون', [['الرقم', 'الاسم', 'الصف', 'المرحلة', 'الحلقة الرسمية', 'الجنسية', 'الحالة', 'رقم الجمعية']].concat(Object.keys(db.students || {}).sort().map(function (id) { var s = db.students[id]; return [id.replace(/^s/, ''), s.name || '', s.grade || '', s.stage || '', s.halaqa || '', s.nationality || '', s.status || '', s.assoc_no || '']; })));
  if (coll === 'teachers') writeTab_('المعلمون', [['الاسم', 'الحلقة الرسمية', 'المرحلة', 'الصفة', 'بطاقة معلم متطوع', 'انتهاؤها', 'بطاقة البركة', 'انتهاؤها']].concat(Object.keys(db.teachers || {}).map(function (id) { var t = db.teachers[id]; return ['أ. ' + (t.name || ''), t.halaqa || '', t.stage || '', t.role || '', t.card_ilm || '', t.card_ilm_exp || '', t.card_baraka || '', t.card_baraka_exp || '']; })));
  if (coll === 'exams') writeTab_('الاختبارات', [['التاريخ', 'الهجري', 'النوع', 'رقم الطالب', 'الطالب', 'الفرع', 'الحلقة', 'المرحلة', 'المختبر', 'الطريقة', 'الدرجة', 'التقدير', 'رفعه', 'ملاحظات']].concat(Object.keys(db.exams || {}).map(function (id) { return db.exams[id]; }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).map(function (e) { return [e.date || '', hijriStr_(e.date), e.kind === 'داخلي' ? 'داخلي' : 'الجمعية', String(e.student_id || '').replace(/^s/, ''), e.student || '', e.branch || '', e.halaqa || '', e.stage || '', e.examiner || '', e.mode || '', e.score == null ? '' : e.score, e.grade || grade_(e.score), e.requested_by || '', e.notes || '']; })));
}

/* ================= EXAM COMMITTEE ================= */
function committeeSummary_(db, date) {
  var list = Object.keys(db.exams || {}).map(function (id) { return db.exams[id]; }).filter(function (e) { return e.kind === 'داخلي' && e.date === date && (e.score == null || e.score === ''); });
  var byBranch = {}, byHalaqa = {};
  list.forEach(function (e) { byBranch[e.branch] = (byBranch[e.branch] || 0) + 1; (byHalaqa[e.halaqa] = byHalaqa[e.halaqa] || []).push(e); });
  return {list: list, byBranch: byBranch, byHalaqa: byHalaqa};
}
function notifyCommittee_(me, date) {
  if (['system', 'admin', 'exams'].indexOf(me.role) < 0) return {ok: false, error: 'forbidden'};
  return ok_({sent: sendCommittee_(date)});
}
function sendCommittee_(date) {
  var db = readDb_().db, s = committeeSummary_(db, date);
  var to = readAccounts_().filter(function (a) { return (a.role === 'exams' || a.role === 'admin') && a.status === 'مفعّل' && a.email; }).map(function (a) { return a.email; });
  if (!to.length || !s.list.length) return 0;
  var day = Utilities.formatDate(new Date(date + 'T12:00:00+03:00'), 'Asia/Riyadh', 'yyyy/MM/dd');
  var body = '<p>عدد المختبرين: <b>' + s.list.length + '</b></p><p><b>حسب الفرع:</b> ' + Object.keys(s.byBranch).sort(function (a, b) { return a - b; }).map(function (b) { return 'الفرع ' + b + ': ' + s.byBranch[b]; }).join(' · ') + '</p>' +
    Object.keys(s.byHalaqa).map(function (h) { return '<p style="margin:10px 0 4px"><b>' + esc_(h) + '</b></p><ul style="margin:0;padding-right:18px">' + s.byHalaqa[h].map(function (e) { return '<li>' + esc_(e.student) + ' · الفرع ' + esc_(e.branch) + '</li>'; }).join('') + '</ul>'; }).join('');
  MailApp.sendEmail({to: to.join(','), subject: 'كشف الاختبار الداخلي ' + day + ' · ' + s.list.length + ' طالب', name: CFG.APP, htmlBody: mail_('كشف الاختبار الداخلي · ' + day, body + btn_(appUrl_(), 'فتح المنصة'))});
  return to.length;
}
/** يعمل تلقائياً كل مساء: إن كان الغد اثنين أو أربعاء يُرسل الكشف للجنة */
function eveningDigest() {
  var tomorrow = addDays_(today_(), 1), w = dow_(tomorrow);
  if (w === 1 || w === 3) sendCommittee_(tomorrow);
  try { sendAdminExamSummary_(today_()); } catch (e) {}
}
/** ملخص نتائج الاختبار الداخلي لليوم إلى الإدارة بالبريد */
function sendAdminExamSummary_(date) {
  var db = readDb_().db, pass = Number(((db.config || {}).exam || {}).pass) || 90;
  var L = Object.keys(db.exams || {}).map(function (id) { return db.exams[id]; }).filter(function (e) { return e.kind === 'داخلي' && e.score != null && e.score !== '' && (e.date === date || String(e.done_at || '').slice(0, 10) === date); });
  if (!L.length) return 0;
  var ok = L.filter(function (e) { return e.passed != null ? e.passed : e.score >= pass; });
  var to = readAccounts_().filter(function (a) { return (a.role === 'admin' || a.role === 'system') && a.status === 'مفعّل' && a.email; }).map(function (a) { return a.email; });
  if (!to.length) return 0;
  var row = function (e) { return '<li>' + esc_(e.student) + ' · ' + esc_(e.halaqa || '') + ' · الفرع ' + esc_(e.branch) + ' · <b>' + esc_(e.score) + '</b></li>'; };
  var body = '<p>اختُبر اليوم <b>' + L.length + '</b> طالب: نجح <b>' + ok.length + '</b>، ويحتاج مراجعة <b>' + (L.length - ok.length) + '</b>.</p>' +
    (ok.length ? '<p><b>الناجحون (جاهزون للرفع لاختبار الجمعية):</b></p><ul style="padding-right:18px">' + ok.map(row).join('') + '</ul>' : '') +
    (L.length > ok.length ? '<p><b>يحتاجون مراجعة:</b></p><ul style="padding-right:18px">' + L.filter(function (e) { return ok.indexOf(e) < 0; }).map(row).join('') + '</ul>' : '');
  MailApp.sendEmail({to: to.join(','), subject: 'ملخص الاختبار الداخلي اليوم · نجح ' + ok.length + ' من ' + L.length, name: CFG.APP, htmlBody: mail_('ملخص الاختبار الداخلي', body + btn_(appUrl_() + '#exams', 'فتح الاختبارات'))});
  return to.length;
}

/* ================= SETUP (شغّلها مرة واحدة) ================= */
/** نقل البيانات الحالية (المعلمين، الطلاب، الاختبارات، أثر...) من ورقة _seed مرة واحدة */
function importSeed_() {
  var ss = master_(), seed = ss.getSheetByName('_seed'); if (!seed) return;
  var db = dbSheet_();
  if (db.getLastRow() <= 1) {
    var b64 = String(seed.getRange('A1').getValue() || '');
    var json = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString('UTF-8');
    var rows = JSON.parse(json);
    if (rows.length) db.getRange(2, 1, rows.length, 5).setValues(rows);
    SpreadsheetApp.flush();
    var d = readDb_().db; ['students', 'teachers', 'exams'].forEach(function (c) { try { report_(c, d); } catch (e) {} });
  }
  ss.deleteSheet(seed);
}
/* يُنشئ مشغّل التسخين تلقائياً مرة واحدة */
function ensureTriggers_() {
  try {
    var pr = PropertiesService.getScriptProperties(); if (pr.getProperty('TRIG_V3')) return;
    var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
    try { if (pr.getProperty('TRIG_V3')) return; installTriggersOnly_(); pr.setProperty('TRIG_V3', String(Date.now())); } finally { lock.releaseLock(); }
  } catch (e) {}
}
function installTriggersOnly_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['warmGrids', 'eveningDigest', 'weeklyArchive'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('warmGrids').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('eveningDigest').timeBased().atHour(21).everyDays(1).inTimezone('Asia/Riyadh').create();
  ScriptApp.newTrigger('weeklyArchive').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.THURSDAY).atHour(22).inTimezone('Asia/Riyadh').create();
}
/** تسخين ملفات التحضير كل 5 دقائق حتى يفتح التطبيق بسرعة */
function warmGrids() {
  try { tattImport_(false); } catch (e) {}
  try { examsImport_(false); } catch (e) {}
  try { var db = readDb_().db; Object.keys(db.files || {}).forEach(function (id) { var f = db.files[id]; readFile_({id: id, file_id: f.file_id, halaqa: f.halaqa, stage: f.stage, order: f.order, teachers: f.teachers, students: f.students, sheet: f.sheet, first_sunday: f.first_sunday}, true); }); } catch (e) {}
}
/** شغّلها مرة واحدة من المحرر: تُنشئ مشغّل التسخين ومشغّل كشف اللجنة */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['warmGrids', 'eveningDigest'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('warmGrids').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('eveningDigest').timeBased().atHour(21).everyDays(1).inTimezone('Asia/Riyadh').create();
  warmGrids();
}
function setup() {
  accSheet_(); dbSheet_();
  var acc = readAccounts_(), sh = accSheet_();
  CFG.OWNERS.forEach(function (o) { if (!acc.some(function (a) { return a.email === o; })) sh.appendRow([o, 'مسؤول المنصة', 'النظام', '', 'مفعّل', Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'), '', '']); });
  [['أسامة بن محفوظ'], ['حذيفة باحداد']].forEach(function (n) { if (!acc.some(function (a) { return a.name === n[0]; })) sh.appendRow(['', n[0], 'لجنة الاختبارات', '', 'بانتظار البريد', Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'), '', 'أضف بريده من بوابة الحسابات']); });
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'eveningDigest') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('eveningDigest').timeBased().atHour(21).everyDays(1).inTimezone('Asia/Riyadh').create();
  importSeed_();
  try { photoFolder_(); } catch (e) { Logger.log('مجلد الصور: ' + e); }
  var n = dbSheet_().getLastRow() - 1;
  Logger.log('تم الإعداد. عدد السجلات في قاعدة البيانات: ' + n);
  // سطر للتأكد من صلاحيات البريد والتطبيق
  if (false) { UrlFetchApp.fetch('https://www.google.com'); MailApp.getRemainingDailyQuota(); }
}

/** تشغيل مرة واحدة لمنح صلاحية الدرايف وإنشاء مجلد «صور المعلمين» */
function authorizeDrive() {
  Logger.log('صلاحية الدرايف مفعّلة: ' + DriveApp.getRootFolder().getName());
  Logger.log('مجلد الصور: ' + photoFolder_().getUrl());
}

/** تشغيل مرة واحدة: إسناد طلاب العليا إلى حلقتيهم الرسميتين حسب ملفات التحضير */
function fixUlya() {
  var map = {'كعب بن مالك': ["s001", "s008", "s009", "s014", "s022", "s023", "s043", "s048", "s051", "s052", "s053", "s058", "s063", "s065", "s067", "s069", "s077", "s079", "s094", "s164", "s167", "s168", "s169", "s171", "s184", "s188", "s192", "s193", "s203"], 'عثمان بن عفان': ["s002", "s004", "s033", "s035", "s041", "s042", "s044", "s056", "s076", "s081", "s085", "s086", "s087", "s092", "s095", "s096", "s097", "s099", "s102", "s138", "s161", "s165", "s166", "s172", "s199", "s208"]};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var store = readDb_(), sh = store.sh, n = 0;
    Object.keys(map).forEach(function (h) { map[h].forEach(function (id) {
      var row = store.idx['students|' + id], doc = (store.db.students || {})[id]; if (!row || !doc || doc.halaqa) return;
      doc.halaqa = h; sh.getRange(row, 3, 1, 3).setValues([[JSON.stringify(doc), new Date().toISOString(), 'fixUlya']]); n++; }); });
    SpreadsheetApp.flush(); try { report_('students', readDb_().db); } catch (e) {}
    Logger.log('تم إسناد ' + n + ' طالباً');
  } finally { lock.releaseLock(); }
}


/* ================= بيانات الطلاب من نماذج التسجيل ================= */
function nk_(s) {
  return String(s || '').replace(/[‎‏ً-ْ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[.\-_,]/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/(^| )عبد /g, '$1عبد').replace(/(^| )(ذو|ذا|ذي) /g, '$1ذو').replace(/ (بن|ابن) /g, ' ').replace(/ (بن|ابن) /g, ' ');
}
function regRows_(force) {
  var c = CacheService.getScriptCache(), k = 'reg_rows_v2';
  if (!force) { var hit = c.get(k); if (hit) return JSON.parse(hit); }
  var out = [], seen = {};
  CFG.REG_IDS.forEach(function (id, si) {
    try {
      var sh = SpreadsheetApp.openById(id).getSheets()[0], v = sh.getDataRange().getDisplayValues();
      for (var i = v.length - 1; i >= 1; i--) { var r = v[i]; var full = String(r[1] || '').trim(); if (!full) continue;
        var nid = String(r[4] || '').replace(/\D/g, ''), key = nid + '|' + nk_(full); if (seen[key]) continue; seen[key] = 1;
        out.push({full: full, grade: r[2], nat: r[3], nid: nid, birth: r[6], hood: r[7], gid: String(r[8] || '').replace(/\D/g, ''), gphone: r[9], sphone: r[10], school: r[11], health: r[12], parents: r[13], lives: r[14], transport: r[15], year: si === 0 ? '1448' : '1447', at: r[0]}); }
    } catch (e) {}
  });
  try { c.put(k, JSON.stringify(out), 1800); } catch (e) {}
  return out;
}
function extraSheet_() {
  var ss = master_(), sh = ss.getSheetByName('بيانات الطلاب الإضافية');
  if (!sh) { sh = ss.insertSheet('بيانات الطلاب الإضافية'); sh.setRightToLeft(true); sh.appendRow(['رمز الحلقة', 'الحلقة', 'اسم الطالب في الكشف', 'جوال الطالب', 'جوال ولي الأمر', 'هوية الطالب', 'ملاحظة', 'عدّله', 'التاريخ']); sh.setFrozenRows(1); }
  return sh;
}
function extras_() { var v = extraSheet_().getDataRange().getDisplayValues(), o = {}; for (var i = 1; i < v.length; i++) if (v[i][0]) o[v[i][0] + '|' + String(v[i][2]).trim()] = {sphone: v[i][3], gphone: v[i][4], nid: v[i][5], note: v[i][6], row: i + 1}; return o; }
function lev1_(a, b) { if (Math.abs(a.length - b.length) > 1) return false; var i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return d + (a.length - i) + (b.length - j) <= 1; }
function eqTok_(a, b) { return a === b || 'ال' + a === b || a === 'ال' + b || (a.length >= 4 && b.length >= 4 && lev1_(a, b)); }
function matchReg_(name, regs) {
  var a = nk_(name).split(' '); if (!a[0]) return null;
  var best = null, bs = 0;
  regs.forEach(function (r) {
    var b = r._t || (r._t = nk_(r.full).split(' '));
    if (!(b[0] === a[0] || (b[0] === 'ذو' + a[0]) || (a[0].length >= 4 && lev1_(a[0], b[0])))) return;
    var j = 1, ok = true; for (var i = 1; i < a.length; i++) { var f = false; while (j < b.length) { if (eqTok_(a[i], b[j])) { f = true; j++; break; } j++; } if (!f) { ok = false; break; } }
    var sc = 0;
    if (ok) sc = a.length * 10 - Math.abs(b.length - a.length) + (r.year === '1448' ? 1 : 0) + (b[0] === a[0] ? 2 : 0);
    else if (a.length >= 2 && b.slice(1).some(function (t) { return eqTok_(a[a.length - 1], t); })) sc = 5 + (r.year === '1448' ? 1 : 0); // الاسم الأول + اسم العائلة فقط
    if (sc > bs) { bs = sc; best = r; }
  });
  return best;
}
function canFile_(me, db, f) { return me.role === 'system' || me.role === 'admin' || teacherFiles_([f], me.tname).length > 0; }
function roster_(me, p) {
  var db = readDb_().db, files = allFiles_(db).filter(function (f) { return (!p.fid || f.id === p.fid) && canFile_(me, db, f); });
  var regs = regRows_(!!p.force), ex = extras_(), out = {}, stats = {students: 0, matched: 0, phone: 0};
  files.forEach(function (f) {
    var o = out[f.id] = {};
    (f.students || []).forEach(function (n) {
      var r = matchReg_(n, regs), e = ex[f.id + '|' + n] || {}, d = r ? JSON.parse(JSON.stringify(r)) : {};
      delete d._t; if (e.sphone) d.sphone = e.sphone; if (e.gphone) d.gphone = e.gphone; if (e.nid) d.nid = e.nid; if (e.note) d.note = e.note;
      d.matched = !!r; d.manual = !!(e.sphone || e.gphone || e.nid);
      stats.students++; if (r) stats.matched++; if (d.sphone || d.gphone) stats.phone++;
      o[n] = d;
    });
  });
  return ok_({roster: out, stats: stats, regCount: regs.length});
}
function contact_(me, p) {
  var db = readDb_().db, meta = (db.files || {})[p.fid]; if (!meta) return {ok: false, error: 'الحلقة غير موجودة'};
  var f = readFile_({id: p.fid, file_id: meta.file_id, halaqa: meta.halaqa, stage: meta.stage, order: meta.order});
  if (!canFile_(me, db, f)) return {ok: false, error: 'لا تملك صلاحية هذه الحلقة'};
  var sh = extraSheet_(), ex = extras_(), cur = ex[p.fid + '|' + p.name];
  var row = [p.fid, meta.halaqa, p.name, "'" + String(p.sphone || ''), "'" + String(p.gphone || ''), "'" + String(p.nid || ''), p.note || '', me.email, Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm')];
  if (cur) sh.getRange(cur.row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  return ok_({});
}


/* ================= ملف المختبرين في الدرايف (المنصة هي الأصل) ================= */
/* يُعاد بناؤه تلقائياً بعد كل حفظ في الاختبارات، بنفس أعمدة «رفع الطلاب للإختبارات» */
function examsBook_() {
  var id = prop_('EXAMS_BOOK') || CFG.EXAMS_BOOK, ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('رفع الطلاب للإختبارات 1448هـ — من منصة زمر النور');
    try { var f = DriveApp.getFileById(ss.getId()); DriveApp.getFolderById(CFG.EXAMS_FOLDER).addFile(f); DriveApp.getRootFolder().removeFile(f); } catch (e) {}
    PropertiesService.getScriptProperties().setProperty('EXAMS_BOOK', ss.getId());
  }
  return ss;
}
function gDate_(d) { return d ? d.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3-$2-$1') : ''; }
var DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function styleTab_(sh, head, cols) {
  sh.setRightToLeft(true);
  sh.getRange(head, 1, 1, cols).setFontWeight('bold').setBackground('#6a1820').setFontColor('#ffffff').setHorizontalAlignment('center');
  sh.setFrozenRows(head);
}
function syncExamsBook_(db) {
  var ss = examsBook_(), now = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm');
  var all = Object.keys(db.exams || {}).map(function (id) { var e = db.exams[id]; e._id = id; return e; });
  var assoc = all.filter(function (e) { return e.kind !== 'داخلي'; }), done = function (e) { return e.score !== null && e.score !== '' && e.score !== undefined; };
  var regs = []; try { regs = regRows_(); } catch (e) {}
  var info = function (e) { var st = (db.students || {})[e.student_id] || {}; var r = regs.length ? matchReg_(e.student || st.name, regs) : null; return {nid: (r && r.nid) || st.nid || '', phone: (r && (r.gphone || r.sphone)) || '', nat: e.nationality || st.nationality || (r && r.nat) || '', grade: st.grade || (r && r.grade) || ''}; };
  // 1) المختبرون (الجمعية) مجمّعين حسب يوم الاختبار
  var tested = assoc.filter(done).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.examiner || '').localeCompare(String(b.examiner || '')); });
  var head = ['الترقيم الكلي', 'الرقم', 'اسم المعلم', 'رقم الطالب', 'اسم الطالب', 'فرع الإختبار', 'الجنسية', 'الحلقة المضاف إليها', 'المرحلة', 'الصف', 'موعد الإختبار', 'الهجري', 'نتيجة', 'التقدير', 'الطريقة', 'الهوية', 'جوال ولي الأمر', 'ملاحظات'];
  var rows = [['ملف المختبرين — يُحدَّث تلقائياً من منصة حلقات زمر النور · آخر تحديث ' + now], head], day = null, n = 0, k = 0;
  tested.forEach(function (e) {
    if (e.date !== day) { day = e.date; k = 0; var x = new Date(day + 'T12:00:00+03:00'); var r = new Array(head.length).fill(''); r[2] = DAY_AR[x.getDay()]; r[3] = gDate_(day); r[4] = hijriStr_(day); rows.push(r); }
    var i = info(e); n++; k++;
    rows.push([n, k, e.examiner || '', String(e.student_id || '').replace(/^s/, ''), e.student || '', e.branch || '', i.nat, e.halaqa || '', e.stage || '', i.grade, gDate_(e.date), hijriStr_(e.date), Number(e.score), e.grade || grade_(e.score), e.mode || '', i.nid ? "'" + i.nid : '', i.phone ? "'" + i.phone : '', e.notes || '']);
  });
  var sh = ss.getSheetByName('المختبرون 1448') || ss.insertSheet('المختبرون 1448', 0); sh.clear();
  sh.getRange(1, 1, rows.length, head.length).setValues(rows.map(function (r) { while (r.length < head.length) r.push(''); return r; }));
  styleTab_(sh, 2, head.length); sh.getRange(1, 1).setFontWeight('bold').setFontColor('#6a1820');
  for (var ri = 3; ri <= rows.length; ri++) if (rows[ri - 1][0] === '') sh.getRange(ri, 1, 1, head.length).setBackground('#f3e7c9').setFontWeight('bold');
  // 2) المجدولون (لم تُرصد نتيجتهم بعد)
  var sched = assoc.filter(function (e) { return !done(e); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var h2 = ['موعد الإختبار', 'الهجري', 'اليوم', 'اسم الطالب', 'فرع الإختبار', 'الحلقة', 'المرحلة', 'اسم المعلم', 'الطريقة', 'الهوية', 'جوال ولي الأمر', 'ملاحظات'];
  var sh2 = ss.getSheetByName('المجدولون') || ss.insertSheet('المجدولون'); sh2.clear();
  var r2 = [h2].concat(sched.map(function (e) { var i = info(e); return [gDate_(e.date), hijriStr_(e.date), DAY_AR[new Date(e.date + 'T12:00:00+03:00').getDay()] || '', e.student || '', e.branch || '', e.halaqa || '', e.stage || '', e.examiner || '', e.mode || '', i.nid ? "'" + i.nid : '', i.phone ? "'" + i.phone : '', e.notes || '']; }));
  sh2.getRange(1, 1, r2.length, h2.length).setValues(r2); styleTab_(sh2, 1, h2.length);
  // 3) إنتاجية المعلمين والمراحل
  var target = Number(((db.config || {}).targets || {}).per_halaqa) || 14, by = {}, stg = {};
  tested.forEach(function (e) { var t = e.examiner || '—'; by[t] = by[t] || {n: 0, halaqa: e.halaqa || '', stage: e.stage || '', br: 0}; by[t].n++; by[t].br += Number(e.branch) || 0; stg[e.stage || '—'] = (stg[e.stage || '—'] || 0) + 1; });
  var h3 = ['اسم المعلم', 'الحلقة', 'المرحلة', 'عدد الطلاب المختبرين (المنجز)', 'المتبقي من ' + target, 'نسبة الإنجاز', 'مجموع الأجزاء', 'الإكتمال'];
  var r3 = [h3].concat(Object.keys(by).sort(function (a, b) { return by[b].n - by[a].n; }).map(function (t) { var x = by[t]; return [t, x.halaqa, x.stage, x.n, Math.max(0, target - x.n), Math.min(1, x.n / target), x.br, x.n >= target ? 'مكتمل' : '']; }));
  r3.push(['الإجمالي', '', '', tested.length, '', '', '', '']); r3.push(['', '', '', '', '', '', '', '']); r3.push(['المرحلة', 'تم اختبارهم', '', '', '', '', '', '']);
  Object.keys(stg).forEach(function (k2) { r3.push([k2, stg[k2], '', '', '', '', '', '']); });
  var sh3 = ss.getSheetByName('الإنتاجية') || ss.insertSheet('الإنتاجية'); sh3.clear();
  sh3.getRange(1, 1, r3.length, h3.length).setValues(r3); styleTab_(sh3, 1, h3.length); sh3.getRange(2, 6, Math.max(1, r3.length - 1), 1).setNumberFormat('0%');
  // 4) الاختبار الداخلي
  var ints = all.filter(function (e) { return e.kind === 'داخلي'; }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  var h4 = ['التاريخ', 'الهجري', 'الطالب', 'الحلقة', 'المرحلة', 'الفرع', 'الحالة', 'الدرجة', 'النتيجة', 'تلقيني', 'تنبيهي', 'تجويدي', 'النظري', 'الأداء', 'جوانب القصور', 'المختبِر', 'رُفع للجمعية'];
  var r4 = [h4].concat(ints.map(function (e) { var d = done(e); return [gDate_(e.date), hijriStr_(e.date), e.student || '', e.halaqa || '', e.stage || '', e.branch || '', d ? 'منجز' : (e.status || 'مرفوع'), d ? Number(e.score) : '', d ? (e.passed || Number(e.score) >= 90 ? 'ناجح' : 'يحتاج إلى مراجعة') : '', e.errors == null ? '' : e.errors, e.tanbih == null ? '' : e.tanbih, e.tajweed == null ? '' : e.tajweed, e.n1 == null ? '' : (Number(e.n1) + Number(e.n2 || 0)), e.adaa == null ? '' : e.adaa, e.weak_txt || '', e.examiner || '', e.promoted ? 'نعم' : '']; }));
  var sh4 = ss.getSheetByName('الاختبار الداخلي') || ss.insertSheet('الاختبار الداخلي'); sh4.clear();
  sh4.getRange(1, 1, r4.length, h4.length).setValues(r4); styleTab_(sh4, 1, h4.length);
  // 5) الطلاب: من اختُبر ومن لم يُختبر
  var lastOf = {}; tested.forEach(function (e) { var k3 = e.student_id || e.student; lastOf[k3] = lastOf[k3] || {n: 0, max: 0, last: ''}; lastOf[k3].n++; lastOf[k3].max = Math.max(lastOf[k3].max, Number(e.branch) || 0); lastOf[k3].last = e.date; });
  var h5 = ['رقم الطالب', 'اسم الطالب', 'الصف', 'المرحلة', 'الحلقة الرسمية', 'الجنسية', 'الحالة', 'عدد اختباراته 1448', 'أعلى فرع', 'آخر اختبار'];
  var r5 = [h5].concat(Object.keys(db.students || {}).sort().map(function (id) { var st = db.students[id], x = lastOf[id] || lastOf[st.name]; return [id.replace(/^s/, ''), st.name || '', st.grade || '', st.stage || '', st.halaqa || '', st.nationality || '', x ? 'مختبر' : 'لم يُختبر', x ? x.n : 0, x ? x.max : '', x ? gDate_(x.last) : '']; }));
  var sh5 = ss.getSheetByName('الطلاب') || ss.insertSheet('الطلاب'); sh5.clear();
  sh5.getRange(1, 1, r5.length, h5.length).setValues(r5); styleTab_(sh5, 1, h5.length);
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('الورقة1'); if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  return ss.getUrl();
}


/* ================= ملف تحضير المعلمين (المرجع) ================= */
/* الملف الرسمي «كشف متابعة جائزة المعلم المتميز»: صف لكل معلم، وعمود لكل يوم (الأحد–الأربعاء).
   المنصة تقرأ منه الأيام الماضية، وتكتب فيه كل تسجيل من المنصة في الخانة نفسها. */
var TATT_FILE_MAP = {'حاضر': 'حاضر', 'متأخر': 'متأخر', 'غائب': 'غائب', 'معتذر': 'مستأذن'};
var TATT_FROM_FILE = {'حاضر': 'حاضر', 'متأخر': 'متأخر', 'غائب': 'غائب', 'مستأذن': 'معتذر', 'معتذر': 'معتذر'};
function tattClean_(n) { return String(n || '').replace(/^\s*(?:[أا]\s*\.|الأستاذ|الشيخ)\s*/, '').replace(/\s+/g, ' ').trim(); }
function tattSheet_() {
  /* ورقة الشهر الحالي: من الأوراق التي فيها «حضور المعلم» نأخذ أحدث ورقة بدأت قبل اليوم أو فيه (وإلا أقرب ورقة قادمة) */
  var ss = SpreadsheetApp.openById(prop_('TATT_SHEET_V2') || CFG.TATT_SHEET), shs = ss.getSheets(), td = today_(), best = null, next = null, first = null;
  for (var i = 0; i < shs.length; i++) {
    var top = shs[i].getRange(1, 1, 2, 6).getDisplayValues().join(' '); if (!/حضور المعلم/.test(top)) continue; if (!first) first = shs[i];
    var hdr = shs[i].getRange(1, 1, Math.min(10, shs[i].getLastRow() || 1), Math.min(40, shs[i].getLastColumn() || 1)).getDisplayValues(), ds = [];
    hdr.forEach(function (r) { r.forEach(function (x) { var m = /(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/.exec(x); if (m) ds.push(m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2)); }); });
    if (!ds.length) continue; ds.sort(); var st = ds[0];
    if (st <= td) { if (!best || st > best.st) best = {sh: shs[i], st: st}; } else if (!next || st < next.st) next = {sh: shs[i], st: st};
  }
  return (best && best.sh) || (next && next.sh) || first || shs[0];
}
/** يقرأ هيكل الملف: صف التواريخ وأعمدتها، وصفوف المعلمين */
function tattParse_(sh, db) {
  var last = Math.min(sh.getLastRow(), 80), lc = sh.getLastColumn(), v = sh.getRange(1, 1, last, lc).getDisplayValues();
  var hr = -1, cols = {}, order = [];
  for (var r = 0; r < Math.min(v.length, 10) && hr < 0; r++) {
    var found = 0, tmp = {};
    for (var c = 0; c < v[r].length; c++) { var m = /(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/.exec(v[r][c]); if (m) { found++; tmp[m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2)] = c + 1; } }
    if (found >= 2) { hr = r; cols = tmp; }
  }
  if (hr < 0) throw new Error('لم أجد صف التواريخ في ملف تحضير المعلمين');
  order = Object.keys(cols).sort();
  var rows = {}, names = [], unmatched = [];
  for (var r2 = hr + 1; r2 < v.length; r2++) {
    var nm = tattClean_(v[r2][1]); if (!nm) break; if (/البند|اسم المعلم/.test(nm)) break;
    var tid = tidOf_(db, nm); names.push(nm);
    if (tid) rows[tid] = {row: r2 + 1, name: nm, vals: v[r2]}; else unmatched.push(nm);
  }
  return {sh: sh, hr: hr + 1, cols: cols, dates: order, rows: rows, unmatched: unmatched, lastCol: lc, v: v};
}
/** يضيف أسبوعاً جديداً (فاصل + 4 أيام) بعد آخر أسبوع، بنفس التنسيق والقوائم */
function tattAddWeek_(P) {
  var sh = P.sh, lastD = P.dates[P.dates.length - 1], lastC = P.cols[lastD];
  var sun = addDays_(lastD, (7 - dow_(lastD)) % 7 || 7);
  sh.insertColumnsAfter(lastC, 5);
  var src = sh.getRange(1, lastC - 4, sh.getMaxRows(), 5), dst = sh.getRange(1, lastC + 1, sh.getMaxRows(), 5);
  src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  for (var i = 0; i < 4; i++) {
    var d = addDays_(sun, i), p = d.split('-');
    sh.getRange(P.hr, lastC + 2 + i).setValue(DAY_AR[dow_(d)] + '\n' + p[2] + '/ ' + p[1] + '/ ' + p[0]);
  }
  var wk = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر'];
  try { sh.getRange(P.hr - 1, lastC + 2).setValue('الأسبوع ' + (wk[P.dates.length / 4] || String(P.dates.length / 4 + 1))); } catch (e) {}
  var data = sh.getRange(P.hr + 1, lastC + 1, Object.keys(P.rows).length + P.unmatched.length + 2, 5); data.clearContent();
}
/** يكتب حالة معلم ليوم في الملف. يرجع 'ok' أو سبب عدم الكتابة */
function tattPush_(db, tid, date, status) {
  if (dow_(date) > 3) return 'not_day';
  var sh = tattSheet_(), P = tattParse_(sh, db);
  var R = P.rows[tid]; if (!R) return 'no_teacher';
  var guard = 0;
  /* لا نضيف أسابيع تلقائياً: كل شهر له ورقة بمعادلاتها، والمنصة تنتقل لورقة الشهر الجديد بنفسها */
  var c = P.cols[date]; if (!c) return 'no_date';
  sh.getRange(R.row, c).setValue(status ? (TATT_FILE_MAP[status] || status) : '');
  CacheService.getScriptCache().remove('tatt_imp');
  return 'ok';
}
/** يقرأ الملف ويحدّث المنصة (الملف هو المرجع). ويكمل في الملف ما سُجّل في المنصة ولم يُكتب فيه */
function tattImport_(force) {
  var cache = CacheService.getScriptCache();
  if (!force && cache.get('tatt_imp')) return {skipped: true};
  var store = readDb_(), db = store.db, tt = db.tatt || {}, P = tattParse_(tattSheet_(), db);
  var up = [], pushed = 0, t = today_(), stamp = new Date().toISOString();
  Object.keys(P.rows).forEach(function (tid) {
    var R = P.rows[tid];
    P.dates.forEach(function (d) {
      if (d > t) return;
      var raw = String(R.vals[P.cols[d] - 1] || '').trim(), fv = TATT_FROM_FILE[raw] || '', id = tid + '_' + d, cur = tt[id] || {};
      if (fv && fv !== cur.status) up.push([id, {teacher_id: tid, date: d, status: fv, by: 'ملف تحضير المعلمين', at: stamp, src: 'file'}]);
      else if (!fv && cur.status && cur.src !== 'file') { try { P.sh.getRange(R.row, P.cols[d]).setValue(TATT_FILE_MAP[cur.status] || cur.status); pushed++; } catch (e) {} }
      else if (!fv && cur.status && cur.src === 'file') up.push([id, null]); // مُسح من الملف
    });
  });
  if (up.length) {
    var lock = LockService.getScriptLock(); lock.waitLock(25000);
    try {
      store = readDb_(); var sh = store.sh, add = [];
      up.forEach(function (u) { var row = store.idx['tatt|' + u[0]];
        if (!u[1]) { if (row) sh.getRange(row, 1, 1, 5).clearContent(); return; }
        if (row) sh.getRange(row, 3, 1, 3).setValues([[JSON.stringify(u[1]), stamp, 'ملف تحضير المعلمين']]);
        else add.push(['tatt', u[0], JSON.stringify(u[1]), stamp, 'ملف تحضير المعلمين']); });
      if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 5).setValues(add);
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
  }
  cache.put('tatt_imp', '1', 240);
  return {updated: up.length, pushed: pushed, teachers: Object.keys(P.rows).length, unmatched: P.unmatched, from: P.dates[0], to: P.dates[P.dates.length - 1], url: P.sh.getParent().getUrl()};
}
function tattSync_(me) {
  if (me.role !== 'system' && me.role !== 'admin') return {ok: false, error: 'للإدارة فقط'};
  return ok_(tattImport_(true));
}

/* ================= مجلد «ملفات المنصة» والأرشيف ================= */
var ORG = {
  ROOT: '1NM40lK5k0rTzNgnzgXOGopGF-Nh8D0SA', // General - جامع اليحيى
  ATHAR_XLSX: '1NzG9qZVtmal-Prmcx62qnHwI3f5oZLDD',
  STAFF_FILE: '1oU0g-wu1g0Zw-hlNjzWuAOD9jzJ04W5PD_fxquL7pNc',
  SUBS: ['01 قاعدة البيانات', '02 التقارير والاختبارات', '03 تحضير الحلقات', '04 المعلمين', '05 التسجيل', '06 الأرشيف']
};
function subFolder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function platformFolder_() {
  var id = prop_('PLATFORM_FOLDER');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var f2 = subFolder_(DriveApp.getFolderById(ORG.ROOT), 'ملفات المنصة');
  PropertiesService.getScriptProperties().setProperty('PLATFORM_FOLDER', f2.getId());
  return f2;
}
function shortcut_(folder, targetId, name) {
  var it = folder.getFilesByName(name); if (it.hasNext()) return 'موجود: ' + name;
  try { folder.createShortcut(targetId).setName(name); return 'اختصار: ' + name; } catch (e) { return 'تعذّر: ' + name + ' (' + e.message + ')'; }
}
function moveFile_(id, folder, name) {
  try { var f = DriveApp.getFileById(id); f.moveTo(folder); if (name) f.setName(name); return 'نُقل: ' + (name || f.getName()); } catch (e) { return 'تعذّر نقل ' + id + ' (' + e.message + ')'; }
}
/** ربط حلقة الكبار والموظفين بالمنصة (الحلقة 13) */
function linkStaffHalaqa_() {
  var db = readDb_().db, files = db.files || {};
  if (Object.keys(files).some(function (k) { return files[k].file_id === ORG.STAFF_FILE; })) return 'حلقة الموظفين مربوطة مسبقاً';
  var ref = files.f01 || files[Object.keys(files)[0]] || {};
  setDoc_('files', 'f13', {file_id: ORG.STAFF_FILE, halaqa: 'حلقة الكبار والموظفين', stage: 'الموظفين', order: 13, teachers: ['وهيب البيتي'], students: [], sheet: ref.sheet || 'جمادى الأولى-جمادى الآخرة 1448', first_sunday: ref.first_sunday || '2026-10-25'}, 'النظام');
  return 'رُبطت حلقة الكبار والموظفين';
}
/** شغّلها مرة واحدة من المحرر: تنشئ «ملفات المنصة» وتنقل ملفات المنصة وتضع اختصارات لبقية الملفات */
function organizePlatformFiles() {
  var log = [], top = platformFolder_(), sub = {};
  ORG.SUBS.forEach(function (n) { sub[n] = subFolder_(top, n); });
  log.push(moveFile_(CFG.MASTER_ID, sub['01 قاعدة البيانات'], '01 قاعدة بيانات المنصة (لا تُعدَّل يدوياً)'));
  log.push(moveFile_(CFG.REPORT_ID, sub['02 التقارير والاختبارات'], '02 تقارير الحلقات والإحصاءات 1448هـ'));
  log.push(moveFile_(prop_('EXAMS_BOOK') || CFG.EXAMS_BOOK, sub['02 التقارير والاختبارات'], '03 ملف الاختبارات 1448هـ'));
  try { photoFolder_().moveTo(sub['04 المعلمين']); log.push('نُقل: مجلد صور المعلمين'); } catch (e) { log.push('تعذّر نقل صور المعلمين: ' + e.message); }
  log.push(linkStaffHalaqa_());
  var db = readDb_().db, fs = db.files || {};
  Object.keys(fs).map(function (k) { return fs[k]; }).sort(function (a, b) { return (a.order || 99) - (b.order || 99); }).forEach(function (f) {
    log.push(shortcut_(sub['03 تحضير الحلقات'], f.file_id, ('0' + (f.order || 0)).slice(-2) + ' تحضير ' + f.halaqa));
  });
  log.push(shortcut_(sub['04 المعلمين'], CFG.TATT_SHEET, 'ملف تحضير المعلمين'));
  log.push(shortcut_(sub['04 المعلمين'], ORG.ATHAR_XLSX, 'برنامج أثر · كشف متابعة المربي'));
  log.push(shortcut_(sub['04 المعلمين'], CFG.TEACHER_FILES_FOLDER, 'صور وملفات المعلمين (الأصل)'));
  log.push(shortcut_(sub['05 التسجيل'], CFG.REG_IDS[0], 'نموذج التسجيل 1448هـ (الردود)'));
  log.push(shortcut_(sub['05 التسجيل'], CFG.REG_IDS[1], 'نموذج التسجيل 1447هـ (احتياطي)'));
  log.push(weeklyArchive());
  installTriggersOnly_(); PropertiesService.getScriptProperties().setProperty('TRIG_V3', String(Date.now()));
  Logger.log(log.join('\n'));
  return log;
}
/** نسخة أسبوعية من قاعدة البيانات في «06 الأرشيف» (يُحتفظ بآخر 12 نسخة) */
function weeklyArchive() {
  var folder = subFolder_(platformFolder_(), '06 الأرشيف'), day = today_();
  var name = 'نسخة قاعدة البيانات ' + day;
  if (folder.getFilesByName(name).hasNext()) return 'نسخة اليوم موجودة';
  DriveApp.getFileById(CFG.MASTER_ID).makeCopy(name, folder);
  var all = [], it = folder.getFiles(); while (it.hasNext()) { var f = it.next(); if (/^نسخة قاعدة البيانات/.test(f.getName())) all.push(f); }
  all.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }).slice(12).forEach(function (f) { f.setTrashed(true); });
  return 'أرشيف: ' + name;
}


/* ================= المسابقة القرآنية ================= */
var COMP_TEACHERS = ['أبوبكر بامجبور', 'حسن كمال', 'عبدالرحمن بخاري', 'خالد ديان'];
function compCfg_(db) { var c = (db.config || {}).comp || {}; return {stages: c.stages || ['العليا'], teachers: c.teachers || COMP_TEACHERS}; }
function compFiles_(db, files) { var st = compCfg_(db).stages; return (files || allFiles_(db)).filter(function (f) { return st.indexOf(f.stage) >= 0; }); }
function compMember_(db, me) {
  if (me.role === 'system' || me.role === 'admin') return true;
  if (!me.tname) return false;
  var n = norm_(canon_(me.tname)), tk = tokens_(canon_(me.tname));
  if (compCfg_(db).teachers.some(function (t) { var k = tokens_(canon_(t)); return norm_(canon_(t)) === n || (k[0] === tk[0] && k[k.length - 1] === tk[tk.length - 1]); })) return true;
  return teacherFiles_(compFiles_(db), me.tname).length > 0;
}

/** تعديلات 10 نوفمبر: جوال أ. زكريا، وإضافة أ. باسل اليغنم لحلقة أولى متوسط */
function fixV15() {
  var db = readDb_().db, out = [];
  var z = (db.teachers || {}).t05; if (z && z.name === 'زكريا حسين') { z.phone = '0568334707'; setDoc_('teachers', 't05', z, 'النظام'); out.push('جوال زكريا حسين ← 0568334707'); }
  var has = Object.keys(db.teachers || {}).some(function (k) { return norm_(db.teachers[k].name) === norm_('باسل اليغنم'); });
  if (!has) { setDoc_('teachers', 't30', {card_baraka: '', card_baraka_exp: '', card_ilm: '', card_ilm_exp: '', classification: '', group: 'أولى متوسط', halaqa: 'عبدالله بن عباس', name: 'باسل اليغنم', notes: '', order: 24.5, phone: '', role: 'معلم مساعد', stage: 'المتوسطة', email: '', assoc_no: ''}, 'النظام'); out.push('أُضيف باسل اليغنم'); }
  var f = (db.files || {}).f07; if (f && (f.teachers || []).indexOf('باسل اليغنم') < 0) { f.teachers = (f.teachers || []).concat(['باسل اليغنم']); setDoc_('files', 'f07', f, 'النظام'); out.push('باسل اليغنم في حلقة أولى متوسط'); }
  try { CacheService.getScriptCache().remove('tatt_imp'); out.push(JSON.stringify(tattImport_(true))); } catch (e) { out.push('tatt: ' + e.message); }
  Logger.log(out.join('\n')); return out;
}

/* ================= ملف الاختبارات «03رفع الطلاب للإختبارات-1448ه» — الملف هو المرجع ================= */
/* كل 5 دقائق (warmGrids) وبزر «تحديث من ملف الاختبارات»: تُقرأ أعمدة A:M فقط من كل ورقة اختبارات
   (الهويات والجوالات في N فما بعد لا تُقرأ)، وتُعتمد في المنصة: أي درجة تُكتب في الملف تظهر منجزة،
   ويُطابق الطالب بسجل الطلاب بالاسم، أو بربط تختاره الإدارة مرة واحدة (config/exam_links). */
var EXAMS_SRC = '1fuSEnwwUYxeAQsoZIu8bocXDSeaLXX3Un9t8I_w319k';
function exCell_(v) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim(); }
function exNum_(v) { var s = exCell_(v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }); return s !== '' && !isNaN(+s) ? +s : null; }
function exDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, 'Asia/Riyadh', 'yyyy-MM-dd');
  var s = exCell_(v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }), m;
  if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(s))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function exGrade_(g, score) {
  var n = norm_(g);
  if (!n) return score !== null ? grade_(score) : '';
  if (n.indexOf('ممت') === 0) return 'ممتاز'; if (n.indexOf('جيدجد') === 0) return 'جيد جداً'; if (n === 'جيد') return 'جيد';
  if (n.indexOf('مقبول') === 0) return 'مقبول'; if (/لميجتز|راسب/.test(n)) return 'لم يجتز'; return exCell_(g);
}
/** يقرأ ملف الاختبارات ويرجع الصفوف والمستهدف */
function exReadSrc_() {
  var ss = SpreadsheetApp.openById(prop_('EXAMS_SRC') || EXAMS_SRC), out = [], targets = null, perH = null;
  var shs = ss.getSheets();
  shs.forEach(function (sh, ti) {
    var last = Math.min(sh.getLastRow(), 1500); if (last < 2) return;
    var v = sh.getRange(1, 1, last, 13).getValues();
    var hr = -1, c = {};
    for (var i = 0; i < v.length && hr < 0; i++) {
      var r = v[i].map(function (x) { return norm_(exCell_(x)); }), si = r.indexOf(norm_('اسم الطالب'));
      if (si >= 0 && r.some(function (x) { return x.indexOf('فرعالا') === 0; })) {
        hr = i; var at = function (t) { return r.indexOf(norm_(t)); }, pre = function (t) { var k = norm_(t); for (var j = 0; j < r.length; j++) if (r[j].indexOf(k) === 0) return j; return -1; };
        c = {ex: at('اسم المعلم'), stage: at('المرحلة'), st: si, br: pre('فرع الا'), nat: at('الجنسية'), hq: pre('الحلقة المضاف'), date: pre('موعد الا'), score: at('نتيجة'), grade: at('التقدير'), notes: at('ملاحظات')};
      }
    }
    if (hr < 0) return; // ليست ورقة اختبارات (مثل «طلاب المسجد»)
    var g = function (R, k) { return c[k] >= 0 ? R[c[k]] : ''; };
    for (var r2 = hr + 1; r2 < v.length; r2++) {
      var R = v[r2], name = exCell_(g(R, 'st')); if (!name) continue;
      var date = exDate_(g(R, 'date')), sc = exNum_(g(R, 'score')), scTxt = exCell_(g(R, 'score'));
      var hq = exCell_(g(R, 'hq')).split('/').map(function (x) { return x.trim(); }).filter(String);
      var notes = [exCell_(g(R, 'notes')), sc === null && scTxt ? 'النتيجة في الملف: ' + scTxt : ''].filter(String).join(' · ');
      var br = exCell_(g(R, 'br')), brN = exNum_(br), w = date ? dow_(date) : -1;
      var mode = /المحضر/.test(notes) ? (/بعد/.test(notes) ? 'المحضرة / عن بعد' : 'المحضرة / حضوري') : /عن بعد/.test(notes) ? 'عن بعد' : (w === 1 || w === 3) ? 'عن بعد' : date ? 'حضوري' : '';
      var score = sc === null ? null : Math.max(0, Math.min(100, sc));
      out.push({tab: sh.getName(), row: r2 + 1, student: name, examiner: exCell_(g(R, 'ex')), stage: exCell_(g(R, 'stage')), branch: brN !== null ? brN : br,
        track: brN !== null ? 'فروع' : (br || 'فروع'), nationality: exCell_(g(R, 'nat')), halaqa: hq.length > 1 ? hq[hq.length - 1] : (hq[0] || ''), hteacher: hq.length > 1 ? hq[0] : '',
        date: date, mode: mode, score: score, grade: exGrade_(g(R, 'grade'), score), notes: notes});
    }
    // المستهدف وجدول الحلقات (أعلى الورقة) — من أحدث ورقة فيها الجدول
    for (var i2 = 0; i2 < Math.min(hr, 40); i2++) {
      var rr = v[i2].map(exCell_);
      if (rr.indexOf('اسم المعلم') >= 0 && rr.indexOf('الحلقة') >= 0) { for (var k = 0; k < rr.length; k++) { var m = /من\s*(\d+)/.exec(rr[k]); if (m) perH = +m[1]; } }
    }
    try {
      var t = {stages: {}}, a = sh.getRange(1, 12, 3, 4).getValues();
      a.forEach(function (r) { for (var j = 0; j + 1 < r.length; j += 2) { var kk = norm_(exCell_(r[j])), n = exNum_(r[j + 1]); if (n === null) continue; if (kk === norm_('الفروع')) t.total = n; else if (kk === norm_('الحفاظ')) t.hafaz = n; else if (kk === norm_('متقن')) t.mutqin = n; else if (kk.indexOf(norm_('مراجعة')) === 0) t.muraja = n; } });
      var mcol = sh.getRange(1, 13, Math.min(hr, 40) || 1, 1).getValues(), ri = -1;
      for (var q = 0; q < mcol.length; q++) if (exCell_(mcol[q][0]) === 'المرحلة') { ri = q; break; }
      if (ri >= 0) sh.getRange(ri + 2, 13, 9, 2).getValues().forEach(function (r) { var st = exCell_(r[0]), n = exNum_(r[1]); if (st && n !== null && !/الإجمالي|الاجمالي/.test(st)) t.stages[st] = n; });
      if (t.total !== undefined || Object.keys(t.stages).length) targets = t;
    } catch (e) {}
  });
  return {rows: out, targets: targets, perH: perH, url: ss.getUrl()};
}
function exKey_(name, branch) { return norm_(name) + '|' + String(branch); }
function examsImport_(force) {
  var cache = CacheService.getScriptCache();
  if (!force && cache.get('ex_imp')) return {skipped: true};
  var src = exReadSrc_();
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var store = readDb_(), db = store.db, sh = store.sh, stamp = new Date().toISOString();
    var links = ((db.config || {}).exam_links) || {}, byName = {};
    Object.keys(db.students || {}).forEach(function (id) { var k = norm_(db.students[id].name); if (k && !byName[k]) byName[k] = id; });
    var exams = db.exams || {}, idxK = {};
    Object.keys(exams).forEach(function (id) { var e = exams[id]; if (e.kind === 'داخلي') return;
      var k = exKey_(e.student, e.branch); if (!idxK[k]) idxK[k] = id; if (e.student_id) { var k2 = e.student_id + '|' + String(e.branch); if (!idxK[k2]) idxK[k2] = id; }
      var kn = norm_(e.student); if (e.student_id && kn && !byName[kn]) byName[kn] = e.student_id; });
    var seen = {}, used = {}, upd = [], add = [], del = [], unmatched = [], nDone = 0;
    src.rows.forEach(function (x) {
      var key = norm_(x.student), sid = links[key] || byName[key] || '';
      if (!sid) unmatched.push({key: key, name: x.student, tab: x.tab, row: x.row, branch: x.branch});
      var base = exKey_(x.student, x.branch), k = base, n = 1; while (seen[k]) k = base + '#' + (++n); seen[k] = 1;
      /* إن وُجد اختبار قديم في المنصة لنفس الطالب والفرع (لم يأتِ من الملف) نعتمده هو، ويُحذف أي نسخة مكررة أُنشئت من الملف باسم مختلف */
      var legacyId = sid ? idxK[sid + '|' + String(x.branch)] : null; if (legacyId && (!exams[legacyId] || exams[legacyId].src === 'file')) legacyId = null;
      var id = (n === 1 && (legacyId || idxK[k] || (sid && idxK[sid + '|' + String(x.branch)]))) || ('xf' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, k)).slice(0, 10));
      if (used[id]) id = 'xf' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, k + '#' + x.row)).slice(0, 10);
      used[id] = 1;
      var cur = exams[id] || {};
      var st = (db.students || {})[sid] || {};
      var doc = JSON.parse(JSON.stringify(cur));
      doc.kind = 'الجمعية'; doc.student = x.student; doc.student_id = sid || cur.student_id || ''; doc.branch = x.branch; doc.track = x.track;
      doc.examiner = x.examiner; doc.stage = x.stage || cur.stage || st.stage || ''; doc.halaqa = x.halaqa || cur.halaqa || ''; doc.nationality = x.nationality || cur.nationality || '';
      doc.date = x.date || cur.date || ''; doc.mode = x.mode || cur.mode || ''; doc.score = x.score; doc.grade = x.grade; doc.notes = x.notes;
      doc.status = x.score !== null ? 'منجز' : doc.date ? 'مجدول' : 'مرفوع'; doc.src = 'file'; doc.file_ref = x.tab + '!' + x.row;
      if (x.score !== null) nDone++;
      var a = JSON.stringify(doc), b = JSON.stringify(cur);
      if (a !== b) { if (store.idx['exams|' + id]) upd.push([id, a]); else add.push(['exams', id, a, stamp, 'ملف الاختبارات']); }
    });
    // ما أُضيف من الملف ثم حُذف منه يُحذف من المنصة (ما رُفع من المنصة نفسها لا يُمس)
    Object.keys(exams).forEach(function (id) { var e = exams[id]; if (e.kind !== 'داخلي' && e.src === 'file' && !used[id] && store.idx['exams|' + id]) del.push(store.idx['exams|' + id]); });
    upd.forEach(function (u) { sh.getRange(store.idx['exams|' + u[0]], 3, 1, 3).setValues([[u[1], stamp, 'ملف الاختبارات']]); });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 5).setValues(add);
    del.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    // المستهدف من الملف
    var cfgT = (db.config || {}).targets || {}, nt = JSON.parse(JSON.stringify(cfgT));
    if (src.targets) { if (src.targets.total !== undefined) nt.total = src.targets.total; if (Object.keys(src.targets.stages).length) nt.stages = src.targets.stages;
      ['hafaz', 'mutqin', 'muraja'].forEach(function (k) { if (src.targets[k] !== undefined) nt[k] = src.targets[k]; }); }
    if (src.perH) nt.per_halaqa = src.perH;
    var legacy = []; Object.keys(exams).forEach(function (id) { var e = exams[id]; if (e.kind !== 'داخلي' && e.src !== 'file' && !used[id]) legacy.push({id: id, student: e.student || '', branch: e.branch || '', date: e.date || '', score: e.score === undefined ? null : e.score}); });
    var info = {at: stamp, rows: src.rows.length, done: nDone, unmatched: unmatched, legacy: legacy, url: src.url};
    var cfgW = [['targets', nt], ['exam_import', info]];
    // نعيد قراءة الفهارس بعد الحذف قبل كتابة الإعدادات
    store = readDb_(); sh = store.sh;
    cfgW.forEach(function (c) { var j = JSON.stringify(c[1]), row = store.idx['config|' + c[0]];
      if (c[0] === 'exam_import') { var old = ((store.db.config || {}).exam_import) || {}; if (JSON.stringify({r: old.rows, d: old.done, u: old.unmatched, l: old.legacy}) === JSON.stringify({r: info.rows, d: info.done, u: info.unmatched, l: info.legacy}) && old.at && (Date.now() - new Date(old.at).getTime()) < 30 * 60000 && !upd.length && !add.length && !del.length) return; }
      if (c[0] === 'targets' && JSON.stringify(c[1]) === JSON.stringify(cfgT)) return;
      if (row) sh.getRange(row, 3, 1, 3).setValues([[j, stamp, 'ملف الاختبارات']]); else sh.appendRow(['config', c[0], j, stamp, 'ملف الاختبارات']); });
    SpreadsheetApp.flush();
    if (upd.length || add.length || del.length) { try { report_('exams', readDb_().db); } catch (e) {} }
    cache.put('ex_imp', '1', 240);
    return {rows: src.rows.length, done: nDone, added: add.length, updated: upd.length, deleted: del.length, unmatched: unmatched, url: src.url};
  } finally { lock.releaseLock(); }
}
function examsImportAction_(me) {
  if (me.role !== 'system' && me.role !== 'admin') return {ok: false, error: 'للإدارة فقط'};
  return ok_(examsImport_(true));
}
