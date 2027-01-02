require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const helmet = require('helmet');
const db = require('./db');
const { migrate } = require('./migrate');
const { csrf, PUBLIC_DIR } = require('./lib/security');
const settingsLib = require('./lib/settings');
const util = require('./lib/util');
const bosync = require('./lib/bosync');
const preorder = require('./lib/preorder');
const photobot = require('./lib/photobot');
const alerts = require('./lib/alerts');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PROD = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('Set SESSION_SECRET (32+ random characters) in .env');
  process.exit(1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1); // behind nginx

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        styleSrcAttr: ["'unsafe-inline'"], // small inline style="" attributes in templates
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: PROD ? '7d' : 0 }));
app.use('/uploads', express.static(PUBLIC_DIR, { maxAge: PROD ? '30d' : 0, index: false }));

// Keep the back office, carts and customers' order pages out of Google
app.use(['/admin', '/cart', '/checkout', '/track', '/order', '/api'], (req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });

// Read-only summary for the Back Office (key, no session)
app.use('/api', require('./routes/api'));

// Back Office photos (mounted read-only). Only a file that an active synced product uses is served.
const BO_DIRS = { uploads: process.env.BO_UPLOADS || '/bo/uploads', items: process.env.BO_ITEMS || '/bo/items' };
app.get('/bo-img/:dir(uploads|items)/:file', async (req, res, next) => {
  try {
    const f = req.params.file;
    if (!/^[A-Za-z0-9._-]+\.(jpe?g|png|webp)$/i.test(f)) return next();
    if (!(await bosync.allowedImage(`/bo-img/${req.params.dir}/${f}`))) return next();
    res.sendFile(path.join(BO_DIRS[req.params.dir], f), { maxAge: PROD ? '1d' : 0, dotfiles: 'deny' }, (err) => { if (err) next(); });
  } catch (e) { next(e); }
});

app.use(
  session({
    store: new PgSession({ pool: db.pool, createTableIfMissing: true }),
    name: 'pmparts.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 1000 * 60 * 60 * 24 * 14 },
  })
);
app.use(csrf);

// Values every page can use.
app.use(async (req, res, next) => {
  try {
    res.locals.settings = await settingsLib.getAll();
    res.locals.u = util;
    res.locals.pre = preorder;
    res.locals.preRules = preorder.rules(res.locals.settings);
    res.locals.path = req.path;
    res.locals.cartCount = (req.session.cart || []).reduce((n, i) => n + i.qty, 0);
    res.locals.user = req.session.user || null;
    next();
  } catch (e) {
    next(e);
  }
});

app.use('/admin/purchases', require('./routes/purchases'));
app.use('/admin/reorder', require('./routes/reorder'));
app.use('/admin/cashbook', require('./routes/cashbook'));
app.use('/admin', require('./routes/admin'));
app.use('/', require('./routes/public'));

app.use((req, res) => res.status(404).render('error', { title: 'Not found', message: 'This page does not exist.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', { title: 'Something went wrong', message: 'Please try again shortly.' });
});

migrate()
  .then(() => { app.listen(PORT, () => console.log(`PM Parts shop on :${PORT}`)); if (process.env.BO_SYNC === '1') bosync.start(); photobot.start(); alerts.start(); })
  .catch((e) => {
    console.error('Startup failed:', e.message);
    process.exit(1);
  });
