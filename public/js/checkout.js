(function () {
  var form = document.getElementById('checkout');
  if (!form) return;
  var grand = document.getElementById('grand');
  var sub = Number(grand.dataset.sub), rate = Number(grand.dataset.rate);
  function val(name) { var r = form.querySelector('input[name=' + name + ']:checked'); return r ? r.value : ''; }
  function fmt(n) { return '฿' + n.toLocaleString('en-US'); }
  function update() {
    var del = form.querySelector('input[name=delivery]:checked');
    var ship = Number(del ? del.dataset.ship : 0);
    var pay = val('payment');
    document.getElementById('addr-box').hidden = val('delivery') === 'pickup';
    document.getElementById('address').required = val('delivery') !== 'pickup';
    document.getElementById('slip-box').hidden = pay === 'cash';
    form.querySelector('input[name=slip]').required = pay !== 'cash';
    form.querySelectorAll('[data-pay]').forEach(function (el) { el.hidden = el.dataset.pay.split(' ').indexOf(pay) < 0; });
    document.getElementById('ship').textContent = fmt(ship);
    grand.textContent = fmt(sub + ship);
    var mmk = document.getElementById('mmk');
    if (mmk && rate) mmk.textContent = Math.round((sub + ship) * rate).toLocaleString('en-US') + ' ကျပ်';
  }
  form.addEventListener('change', update);
  update();
})();
