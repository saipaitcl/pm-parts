
// ---------- 🧩 PM Parts card (MD / GM home): PM Parts keeps its own books; this only shows its summary ----------
async function pmpCard() {
  const box = $("#pmpCard");
  if (!box || !ME.admin) return;
  let d; try { d = await api("/pmparts/summary"); } catch (e) { return; }
  if (!d.ok) { box.innerHTML = `<details class="hgrp"><summary>🧩 PM Parts</summary><div class="li"><span class="ic">⚠️</span><div class="s">${esc(d.error || "")}</div></div></details>`; return; }
  const m = d.month, t = d.today || {}, s = m.sales || {}, st = m.stock || {};
  const pend = Object.values(m.pending_orders || {}).reduce((a, n) => a + n, 0);
  const cb = m.last_cashbook, diff = cb ? cb.counted - cb.expected : 0;
  box.innerHTML = `<details class="hgrp" open><summary>🧩 PM Parts · ဒီလ <span class="sp"></span><a class="btn lite sm" href="${esc(d.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Admin ↗</a></summary>
    <div class="stats">
      <div class="stat ok"><div class="ic">💰</div><div><div class="v">${money(s.total)}</div><div class="l">ရောင်းအား (${s.orders || 0} ကြိမ်) · Internal ${money(s.internal)}</div></div></div>
      <div class="stat ${m.net >= 0 ? "ok" : "warn"}"><div class="ic">📈</div><div><div class="v">${money(m.net)}</div><div class="l">အသားတင် အမြတ် · Gross ${money(m.gross)}</div></div></div>
      <div class="stat"><div class="ic">📦</div><div><div class="v">${money(st.value)}</div><div class="l">Stock တန်ဖိုး · ${st.units || 0} ခု${st.items_without_cost ? ` · ဝယ်ဈေးမရှိ ${st.items_without_cost}` : ""}</div></div></div>
      <div class="stat ${m.purchases_owed > 0 ? "warn" : ""}"><div class="ic">🧾</div><div><div class="v">${money(m.purchases_owed)}</div><div class="l">Supplier ပေးရန် ကျန်</div></div></div>
    </div>
    <div class="list">
      <div class="li"><span class="ic">🗓️</span><div class="sp"><div class="t">ဒီနေ့ ရောင်းအား ${money((t.sales || {}).total)}</div><div class="s">ကုန်ကျ ${money(m.cogs)} · အသုံးစရိတ် ${money(m.expenses)} (ဒီလ)</div></div></div>
      ${pend ? `<div class="li"><span class="ic">🛒</span><div class="sp"><div class="t">Website Order ${pend} ခု စောင့်နေ</div></div><span class="badge pri">${pend}</span></div>` : ""}
      ${cb ? `<div class="li"><span class="ic">💵</span><div class="sp"><div class="t">Cash Book ${esc(cb.day)}</div><div class="s">ရေတွက် ${money(cb.counted)} · ရှိသင့် ${money(cb.expected)}</div></div><span class="badge ${diff === 0 ? "ok" : "bad"}">${diff === 0 ? "ကိုက်" : (diff > 0 ? "+" : "") + money(diff)}</span></div>`
        : `<div class="li"><span class="ic">💵</span><div class="s">Cash Book မပိတ်ရသေးပါ</div></div>`}
      ${(st.low || []).length ? `<div class="li"><span class="ic">⚠️</span><div class="sp"><div class="t">Stock နည်း (${st.low.length})</div><div class="s">${st.low.map(x => `${esc(x.name)} · ${x.stock_qty}`).join(" · ")}</div></div></div>` : ""}
      ${m.missing_cost_lines ? `<div class="li"><span class="ic">❗</span><div class="s">ဝယ်ဈေးမပါတဲ့ အရောင်း ${m.missing_cost_lines} ကြောင်း — အမြတ် အမှန်မဟုတ်သေး</div></div>` : ""}
    </div></details>`;
}
