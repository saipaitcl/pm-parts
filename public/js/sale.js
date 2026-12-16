(function () {
  var form = document.getElementById('sale');
  if (!form) return;
  var owner = form.dataset.owner === '1';
  var body = document.querySelector('#lines tbody');
  var template = body.querySelector('tr.sale-line').cloneNode(true);
  // New lines start empty even when the first line came pre-filled.
  template.querySelector('input[name="desc"]').value = '';
  template.querySelector('input[name="desc"]').removeAttribute('value');
  template.querySelector('.price').removeAttribute('value'); template.querySelector('.price').value = '';
  template.querySelector('.qty').setAttribute('value', '1'); template.querySelector('.qty').value = 1;
  function fmt(n) { return Math.round(n).toLocaleString('en-US') + ' Ks'; }
  var buyer = document.getElementById('buyer_shop');
  function internal() { return buyer && buyer.value !== ''; }
  function applyBuyer() {
    var on = internal();
    document.getElementById('internal-note').hidden = !on;
    form.querySelectorAll('[data-retail]').forEach(function (el) { el.hidden = on; });
    var d = document.getElementById('discount'); if (d) { d.closest('.field').hidden = on; if (on) d.value = 0; }
    body.querySelectorAll('tr.sale-line').forEach(function (row) {
      var pick = row.querySelector('.pick'), price = row.querySelector('.price');
      var opt = pick.options[pick.selectedIndex];
      if (on) { price.readOnly = true; price.value = opt && opt.dataset.internal ? opt.dataset.internal : ''; price.placeholder = owner ? '' : 'auto'; }
      else if (opt && opt.dataset.price) { price.value = opt.dataset.price; price.readOnly = !owner; price.placeholder = ''; }
      else { price.readOnly = false; price.placeholder = ''; }
    });
    update();
  }
  if (buyer) buyer.addEventListener('change', applyBuyer);
  function setup(row) {
    var pick = row.querySelector('.pick'), price = row.querySelector('.price');
    pick.addEventListener('change', function () {
      var opt = pick.options[pick.selectedIndex];
      if (internal()) { applyBuyer(); return; }
      var p = opt ? opt.dataset.price : '';
      if (p !== undefined && p !== '') { price.value = p; price.readOnly = !owner; }
      else { price.readOnly = false; if (!pick.value) price.value = price.value; }
      update();
    });
    row.querySelector('.remove').addEventListener('click', function () {
      if (body.querySelectorAll('tr.sale-line').length > 1) row.remove(); else { row.querySelector('.qty').value = 0; }
      update();
    });
  }
  var submit = form.querySelector('button[type="submit"]');
  var warn = document.getElementById('stock-warn');
  function update() {
    var sum = 0, need = {}, info = {};
    body.querySelectorAll('tr.sale-line').forEach(function (row) {
      var qty = Number(row.querySelector('.qty').value) || 0;
      var t = qty * (Number(row.querySelector('.price').value) || 0);
      row.querySelector('.line-total').textContent = fmt(t);
      sum += t;
      var pick = row.querySelector('.pick'), opt = pick.options[pick.selectedIndex];
      if (pick.value && opt && opt.dataset.stock !== undefined && opt.dataset.stock !== '') {
        need[pick.value] = (need[pick.value] || 0) + qty;
        info[pick.value] = { name: opt.textContent.split(' · ')[0], stock: Number(opt.dataset.stock) };
      }
    });
    // Same product on several lines counts together.
    var short = Object.keys(need).filter(function (id) { return need[id] > info[id].stock; });
    if (warn) {
      warn.hidden = !short.length;
      warn.textContent = short.map(function (id) { return info[id].name + ' — stock မလောက်ပါ (ကျန် ' + info[id].stock + ' · ရောင်းမယ့် ' + need[id] + ')'; }).join(' / ');
    }
    if (submit) submit.disabled = short.length > 0;
    var dEl = document.getElementById('discount');
    var d = dEl ? Math.min(sum, Number(dEl.value) || 0) : 0;
    document.getElementById('grand').textContent = fmt(sum - d);
  }
  document.getElementById('add-line').addEventListener('click', function () {
    var row = template.cloneNode(true);
    body.appendChild(row); setup(row); update();
  });
  body.querySelectorAll('tr.sale-line').forEach(setup);
  form.addEventListener('input', update);
  update();
})();
