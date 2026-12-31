(function () {
  var form = document.getElementById('purchase');
  if (!form) return;
  var body = document.querySelector('#plines tbody');
  var template = body.querySelector('tr.pline').cloneNode(true);
  function fmt(n) { return Math.round(n).toLocaleString('en-US') + ' Ks'; }
  function update() {
    var sum = 0;
    body.querySelectorAll('tr.pline').forEach(function (row) {
      var t = (Number(row.querySelector('.qty').value) || 0) * (Number(row.querySelector('.cost').value) || 0);
      row.querySelector('.line-total').textContent = fmt(t);
      sum += t;
    });
    document.getElementById('ptotal').textContent = fmt(sum);
  }
  function setup(row) {
    var pick = row.querySelector('.pick'), cost = row.querySelector('.cost');
    pick.addEventListener('change', function () {
      var opt = pick.options[pick.selectedIndex];
      if (opt && opt.dataset.cost && !cost.value) cost.value = opt.dataset.cost; // last average as a hint
      update();
    });
    row.querySelector('.remove').addEventListener('click', function () {
      if (body.querySelectorAll('tr.pline').length > 1) row.remove(); else { row.querySelector('.qty').value = 0; }
      update();
    });
  }
  document.getElementById('add-pline').addEventListener('click', function () {
    var row = template.cloneNode(true); body.appendChild(row); setup(row); update();
  });
  body.querySelectorAll('tr.pline').forEach(setup);
  JSON.parse(document.getElementById('plines').dataset.prefill || '[]').forEach(function (l, i) {
    if (i) document.getElementById('add-pline').click();
    var row = body.lastElementChild;
    row.querySelector('.pick').value = l.id; row.querySelector('.qty').value = l.qty;
    row.querySelector('.pick').dispatchEvent(new Event('change'));
  });
  form.addEventListener('input', update);
  update();
})();
