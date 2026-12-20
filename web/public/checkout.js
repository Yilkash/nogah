(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var script = document.currentScript;
  if (!script) return;

  var origin = (script.getAttribute('data-origin') || new URL(script.src).origin).replace(/\/+$/, '');
  var merchant = (script.getAttribute('data-merchant') || '').trim().replace(/^@/, '');
  if (!merchant) {
    console.error('[StelPay] Missing required data-merchant attribute on checkout.js script tag.');
    return;
  }
  var amount = script.getAttribute('data-amount') || '15.00';
  var currency = (script.getAttribute('data-currency') || 'USDC').toUpperCase();
  var item = script.getAttribute('data-item') || 'Checkout Order';
  var label = script.getAttribute('data-label') || 'Pay ' + amount + ' ' + currency + ' with StelPay';
  var escrow = script.getAttribute('data-escrow') || '60';

  function openCheckout() {
    var qs = new URLSearchParams({
      merchant: merchant,
      amount: amount,
      currency: currency,
      item: item,
      escrow: escrow,
    });
    var url = origin + '/pay/checkout?' + qs.toString();
    var overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(17,19,21,0.56);display:flex;align-items:center;justify-content:center;padding:16px;';
    var frameWrap = document.createElement('div');
    frameWrap.style.cssText =
      'position:relative;width:100%;max-width:460px;height:min(680px,90vh);background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.28);';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Close StelPay checkout');
    closeBtn.style.cssText =
      'position:absolute;top:10px;right:10px;z-index:2;width:32px;height:32px;border-radius:8px;border:1px solid #e6e4de;background:#fff;color:#111315;font-size:20px;line-height:1;cursor:pointer;';
    closeBtn.onclick = function () {
      document.body.removeChild(overlay);
    };
    overlay.onclick = function (e) {
      if (e.target === overlay) document.body.removeChild(overlay);
    };
    var iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.title = 'StelPay Checkout';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    iframe.style.cssText = 'width:100%;height:100%;border:0;';
    frameWrap.appendChild(closeBtn);
    frameWrap.appendChild(iframe);
    overlay.appendChild(frameWrap);
    document.body.appendChild(overlay);
  }

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.style.cssText =
    'display:inline-flex;align-items:center;gap:8px;background:#0a5c4a;color:#ffffff;border:0;border-radius:10px;padding:11px 18px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;font-weight:600;cursor:pointer;';
  btn.onmouseenter = function () {
    btn.style.background = '#0d7a62';
  };
  btn.onmouseleave = function () {
    btn.style.background = '#0a5c4a';
  };
  btn.onclick = openCheckout;
  script.parentNode && script.parentNode.insertBefore(btn, script.nextSibling);
})();
