import { isLang, otherLang, t, type Lang } from '../core/i18n';
import { config } from '../core/config';

const params = new URLSearchParams(location.search);
const input = params.get('input') ?? config.input.default;
let lang: Lang = isLang(config.language.default) ? config.language.default : 'en';

function render(): void {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(lang, el.dataset.i18n ?? '');
  });
  const langBtn = document.getElementById('lang');
  if (langBtn) langBtn.textContent = t(lang, 'lang.switch');
  const mode = document.getElementById('mode');
  if (mode) {
    mode.hidden = input === 'live';
    mode.textContent = input === 'live' ? '' : t(lang, `mode.${input}`);
  }
}

document.getElementById('lang')?.addEventListener('click', () => {
  lang = otherLang(lang);
  render();
});

render();
document.getElementById('start')?.focus();
