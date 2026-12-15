const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

// --- CSRF: one token per session, checked on every POST ---
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  next();
}

function checkCsrf(req, res, next) {
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!sent || sent !== req.session.csrf) {
    return res.status(403).render('error', { title: 'ပြန်စမ်းပါ', message: 'စာမျက်နှာ သက်တမ်းကုန်သွားပါပြီ။ ပြန်ဖွင့်ပြီး ထပ်စမ်းပါ။' });
  }
  next();
}

// --- Uploads: images only, random names, size limit ---
// Product images and the PromptPay QR are public; customer photos and payment slips are
// private and only served to logged-in staff.
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
const PUBLIC_DIR = path.join(UPLOAD_DIR, 'public');
const PRIVATE_DIR = path.join(UPLOAD_DIR, 'private');
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_DIR, { recursive: true });
const PRIVATE_FIELDS = new Set(['slip', 'photo']);

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, PRIVATE_FIELDS.has(file.fieldname) ? PRIVATE_DIR : PUBLIC_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype]),
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) return cb(null, true);
    const err = new Error('ပုံဖိုင် (JPG / PNG / WEBP) သာ တင်လို့ရပါတယ်');
    err.code = 'BAD_TYPE';
    cb(err);
  },
});

// Multer runs before checkCsrf for multipart forms (the token is in the body).
function uploadSingle(field) {
  const mw = upload.single(field);
  return (req, res, next) =>
    mw(req, res, (err) => {
      if (!err) return next();
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'ပုံက 10 MB ထက် ကြီးနေပါတယ်' : err.message;
      res.status(400).render('error', { title: 'ပုံတင်လို့ မရပါ', message });
    });
}

function fileUrl(file) {
  if (!file) return null;
  return (PRIVATE_FIELDS.has(file.fieldname) ? '/admin/files/' : '/uploads/') + file.filename;
}

// --- Admin auth ---
function requireLogin(req, res, next) {
  if (req.session.user) return next();
  res.redirect('/admin/login');
}

function requireOwner(req, res, next) {
  if (req.session.user && req.session.user.role === 'owner') return next();
  res.status(403).render('admin/denied', { title: 'ခွင့်မရှိပါ' });
}

module.exports = { csrf, checkCsrf, uploadSingle, fileUrl, requireLogin, requireOwner, PUBLIC_DIR, PRIVATE_DIR };
