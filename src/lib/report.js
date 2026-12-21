const db = require('../db');

// Orders count as sales once payment is confirmed; "checking" (slip not verified) and cancelled do not.
const REVENUE_STATUSES = ['confirmed', 'printing', 'ready', 'shipped', 'completed'];

const LEDGER_CATEGORIES = {
  income: {
    offline_sale: 'Shop / B2B sales (off website)',
    other_income: 'Other income',
    deposit_kept: 'Pre-order deposit kept (customer cancelled)',
  },
  expense: {
    rent: 'Shop rent',
    salary: 'Salary',
    electricity: 'Electricity',
    parts: 'Shop supplies / Repairs',
    shipping: 'Shipping',
    marketing: 'Advertising',
    internet: 'Internet / Phone',
    equipment: 'Equipment',
    other: 'Other expense',
  },
};

const TZ = "'Asia/Yangon'";
const ODATE = `(o.created_at AT TIME ZONE ${TZ})::date`;

function n(v) { return Number(v || 0); }

async function summary(from, to) {
  const p = [from, to, REVENUE_STATUSES];
  const o = await db.one(
    `SELECT count(*)::int AS orders, COALESCE(sum(o.subtotal - o.discount),0) AS sales, COALESCE(sum(o.shipping),0) AS shipping,
            COALESCE(sum(o.subtotal - o.discount) FILTER (WHERE o.source = 'internal'),0) AS internal_sales
     FROM orders o WHERE o.status = ANY($3) AND ${ODATE} BETWEEN $1 AND $2`, p);
  const c = await db.one(
    `SELECT COALESCE(sum(i.unit_cost * i.qty),0) AS cogs,
            count(*) FILTER (WHERE i.unit_cost IS NULL)::int AS missing
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status = ANY($3) AND ${ODATE} BETWEEN $1 AND $2`, p);
  const ledger = await db.many(
    `SELECT kind, category, COALESCE(sum(amount),0) AS amount, COALESCE(sum(cost),0) AS cost, count(*)::int AS n
     FROM ledger WHERE entry_date BETWEEN $1 AND $2 GROUP BY kind, category ORDER BY kind, sum(amount) DESC`, [from, to]);

  const income = ledger.filter((l) => l.kind === 'income');
  const expenses = ledger.filter((l) => l.kind === 'expense');
  const otherIncome = income.reduce((s, l) => s + n(l.amount), 0);
  const offlineCost = income.reduce((s, l) => s + n(l.cost), 0);
  const expenseTotal = expenses.reduce((s, l) => s + n(l.amount), 0);
  const revenue = n(o.sales) + n(o.shipping) + otherIncome;
  const cogs = n(c.cogs) + offlineCost;
  const gross = revenue - cogs;
  const net = gross - expenseTotal;
  return {
    orders: o.orders, sales: n(o.sales), internalSales: n(o.internal_sales), shipping: n(o.shipping), otherIncome, revenue,
    cogs, onlineCogs: n(c.cogs), offlineCost, missingCost: c.missing, gross,
    grossMargin: revenue ? (gross / revenue) * 100 : 0,
    expenses, income, expenseTotal, net, netMargin: revenue ? (net / revenue) * 100 : 0,
  };
}

async function byCategory(from, to) {
  return db.many(
    `SELECT COALESCE(p.category, 'other') AS category, sum(i.qty)::int AS qty,
            sum(i.unit_price * i.qty) AS revenue, sum(COALESCE(i.unit_cost, 0) * i.qty) AS cost
     FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id
     WHERE o.status = ANY($3) AND ${ODATE} BETWEEN $1 AND $2
     GROUP BY 1 ORDER BY revenue DESC`, [from, to, REVENUE_STATUSES]);
}

async function topProducts(from, to) {
  return db.many(
    `SELECT i.product_name AS name, sum(i.qty)::int AS qty, sum(i.unit_price * i.qty) AS revenue,
            sum(COALESCE(i.unit_cost, 0) * i.qty) AS cost, bool_or(i.unit_cost IS NULL) AS missing
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status = ANY($3) AND ${ODATE} BETWEEN $1 AND $2
     GROUP BY i.product_name ORDER BY revenue DESC LIMIT 10`, [from, to, REVENUE_STATUSES]);
}

// Last 12 months (including the current one), oldest first.
async function monthly() {
  const months = await db.many(
    `SELECT to_char(m, 'YYYY-MM') AS ym FROM generate_series(
       date_trunc('month', (now() AT TIME ZONE ${TZ})) - interval '11 months',
       date_trunc('month', (now() AT TIME ZONE ${TZ})), interval '1 month') AS m`);
  const sales = await db.many(
    `SELECT to_char(${ODATE}, 'YYYY-MM') AS ym, sum(o.subtotal + o.shipping - o.discount) AS revenue
     FROM orders o WHERE o.status = ANY($1) GROUP BY 1`, [REVENUE_STATUSES]);
  const cogs = await db.many(
    `SELECT to_char(${ODATE}, 'YYYY-MM') AS ym, sum(COALESCE(i.unit_cost, 0) * i.qty) AS cogs
     FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status = ANY($1) GROUP BY 1`, [REVENUE_STATUSES]);
  const led = await db.many(
    `SELECT to_char(entry_date, 'YYYY-MM') AS ym,
            sum(amount) FILTER (WHERE kind = 'income') AS income,
            sum(COALESCE(cost, 0)) FILTER (WHERE kind = 'income') AS income_cost,
            sum(amount) FILTER (WHERE kind = 'expense') AS expense
     FROM ledger GROUP BY 1`);
  const idx = (rows) => Object.fromEntries(rows.map((r) => [r.ym, r]));
  const S = idx(sales), C = idx(cogs), L = idx(led);
  return months.map(({ ym }) => {
    const revenue = n(S[ym] && S[ym].revenue) + n(L[ym] && L[ym].income);
    const cost = n(C[ym] && C[ym].cogs) + n(L[ym] && L[ym].income_cost);
    const expense = n(L[ym] && L[ym].expense);
    return { ym, revenue, cost, expense, net: revenue - cost - expense };
  });
}

// Every line in the period, for the accountant (CSV).
async function lines(from, to) {
  const items = await db.many(
    `SELECT ${ODATE} AS d, COALESCE(o.voucher_no, o.code) AS code, i.product_name, i.qty, i.unit_price, i.unit_cost
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status = ANY($3) AND ${ODATE} BETWEEN $1 AND $2 ORDER BY o.created_at, i.id`, [from, to, REVENUE_STATUSES]);
  const ship = await db.many(
    `SELECT ${ODATE} AS d, COALESCE(o.voucher_no, o.code) AS code, o.shipping FROM orders o
     WHERE o.status = ANY($3) AND o.shipping > 0 AND ${ODATE} BETWEEN $1 AND $2 ORDER BY o.created_at`, [from, to, REVENUE_STATUSES]);
  const disc = await db.many(
    `SELECT ${ODATE} AS d, COALESCE(o.voucher_no, o.code) AS code, o.discount FROM orders o
     WHERE o.status = ANY($3) AND o.discount > 0 AND ${ODATE} BETWEEN $1 AND $2 ORDER BY o.created_at`, [from, to, REVENUE_STATUSES]);
  const led = await db.many('SELECT * FROM ledger WHERE entry_date BETWEEN $1 AND $2 ORDER BY entry_date, id', [from, to]);
  return { items, ship, disc, led };
}

module.exports = { REVENUE_STATUSES, LEDGER_CATEGORIES, summary, byCategory, topProducts, monthly, lines };
