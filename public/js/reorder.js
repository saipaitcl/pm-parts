document.querySelectorAll('[data-pick]').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('input[name=pick]').forEach(function (c) {
      c.checked = b.dataset.pick === 'all' || (b.dataset.pick === 'some' && Number(c.dataset.stock) > 0);
    });
  });
});
document.querySelectorAll('[data-copy]').forEach(function (b) {
  b.addEventListener('click', function () {
    var t = document.getElementById(b.dataset.copy);
    t.select();
    navigator.clipboard.writeText(t.value).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Press Copy on your keyboard'; });
  });
});
