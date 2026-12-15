// Creates tables and the first owner account. Safe to run on every start.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db');

async function migrate() {
  const dir = path.join(__dirname, '..', 'sql');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await db.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  }

  const users = await db.one('SELECT count(*)::int AS n FROM users');
  if (users.n === 0) {
    const username = process.env.ADMIN_USER || 'admin';
    const password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < 8) {
      throw new Error('Set ADMIN_PASSWORD (8+ characters) in .env to create the first admin account.');
    }
    await db.query(
      "INSERT INTO users (username, password_hash, display_name, role) VALUES ($1, $2, 'MD', 'owner')",
      [username, await bcrypt.hash(password, 12)]
    );
    console.log(`Created owner account "${username}".`);
  }
}

module.exports = { migrate };

if (require.main === module) {
  migrate().then(() => db.pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
