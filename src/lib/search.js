// Search parts by any words: name, part number, brand or laptop model ("dell e5440 keyboard").
// Every word must match somewhere, so typing more words narrows the list.
function partSearch(q, cat, onlyActive, brand) {
  const params = [];
  const where = [];
  if (onlyActive) where.push('active AND (stock_qty > 0 OR NOT track_stock OR allow_preorder)');
  if (cat) { params.push(cat); where.push(`category = $${params.length}`); }
  if (brand) { params.push(brand); where.push(`brand = $${params.length}`); }
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  for (const w of words) {
    params.push('%' + w.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
    where.push(`(name || ' ' || part_no || ' ' || brand || ' ' || compatible || ' ' || short_note) ILIKE $${params.length}`);
  }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

module.exports = { partSearch };
