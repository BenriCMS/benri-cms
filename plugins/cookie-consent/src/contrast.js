(function () {
  var root = document.getElementById('cms-cookie-consent');
  if (!root || root.dataset.inheritTheme !== 'true') return;
  var canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  var context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  function rgba(value) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data, function (channel) { return channel / 255; });
  }
  function composite(color, background) {
    return color.slice(0, 3).map(function (channel, index) { return channel * color[3] + background[index] * (1 - color[3]); });
  }
  function surface(element) {
    if (!element) return [1, 1, 1];
    var color = rgba(getComputedStyle(element).backgroundColor);
    return color[3] === 1 ? color.slice(0, 3) : composite(color, surface(element.parentElement));
  }
  function luminance(color) {
    var channels = color.map(function (channel) { return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4); });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }
  function contrast(first, second) {
    var a = luminance(first), b = luminance(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  function text(background) {
    return contrast([0, 0, 0], background) > contrast([1, 1, 1], background) ? '#000' : '#fff';
  }
  function update() {
    var button = root.querySelector('.cms-consent__primary');
    var banner = root.querySelector('.cms-consent__banner');
    if (!button || !banner) return;
    var background = surface(banner);
    var primaryCss = getComputedStyle(button).backgroundColor;
    var primary = composite(rgba(primaryCss), background);
    root.style.setProperty('--consent-primary-text', text(primary));
    root.style.setProperty('--consent-link', contrast(primary, background) >= 4.5 ? primaryCss : text(background));
  }
  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; update(); });
  }
  // Appearance, system mode and preview stylesheet changes affect inherited colors.
  var observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-cms-appearance'] });
  if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
  if (document.head) observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  var media = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (media && media.addEventListener) media.addEventListener('change', schedule);
  document.addEventListener('load', schedule, true);
  window.addEventListener('load', update, { once: true });
  update();
})();
