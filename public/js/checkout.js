(function () {
  var form = document.getElementById('checkout');
  if (!form) return;
  var grand = document.getElementById('grand');
  var sub = Number(grand.dataset.sub), rate = Number(grand.dataset.rate);
  function val(name) { var r = form.querySelector('input[name=' + name + ']:checked'); return r ? r.value : ''; }
  function fmt(n) { return Math.round(n).toLocaleString('en-US') + ' Ks'; }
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
    var now = document.getElementById('paynow');
    var due = now ? Number(now.dataset.now) : sub + ship; // pre-order: only the deposit is paid now
    if (now) document.getElementById('later').textContent = fmt(sub + ship - due);
  }
  form.addEventListener('change', update);
  update();
})();
