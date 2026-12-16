(function () {
  var form = document.getElementById('buy');
  if (!form) return;
  var priceEl = document.getElementById('price');
  var totalEl = document.getElementById('total');
  var qty = document.getElementById('qty');
  var base = Number(priceEl.dataset.base || 0);
  function fmt(n) { return Math.round(n).toLocaleString('en-US') + ' Ks'; }
  function update() {
    var unit = base;
    form.querySelectorAll('input[type=radio]:checked').forEach(function (r) { unit += Number(r.dataset.add || 0); });
    var q = Math.min(50, Math.max(1, parseInt(qty.value, 10) || 1));
    priceEl.textContent = fmt(unit);
    totalEl.textContent = fmt(unit * q);
  }
  form.addEventListener('change', update);
  qty.addEventListener('input', update);
  form.querySelectorAll('[data-step]').forEach(function (b) {
    b.addEventListener('click', function () {
      qty.value = Math.min(50, Math.max(1, (parseInt(qty.value, 10) || 1) + Number(b.dataset.step)));
      update();
    });
  });
  update();
})();
