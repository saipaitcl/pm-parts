// Shrinks a phone photo before upload so part pages stay light for customers.
// If anything fails, the original file is sent as it is.
(function () {
  var MAX = 1600;
  var input = document.querySelector('input[data-shrink]');
  if (!input || !window.createImageBitmap || !window.DataTransfer) return;
  var button = input.form.querySelector('button[type="submit"]');
  input.addEventListener('change', async function () {
    var file = input.files[0];
    if (!file) return;
    button.disabled = true;
    try {
      var bmp = await createImageBitmap(file);
      var k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
      if (blob && blob.size < file.size && input.files[0] === file) {
        var dt = new DataTransfer();
        dt.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
        input.files = dt.files;
      }
    } catch (e) { /* keep the original */ }
    button.disabled = false;
  });
})();
