/**
 * renditly Cookie-Banner (Vanilla JS, auf allen Seiten im <head> eingebunden)
 *
 * Google Analytics und Minilytics werden erst NACH „Akzeptieren“ geladen. Vorher gibt es
 * keine Verbindung zu Google oder Minilytics. Die Auswahl lässt sich über
 * window.renditlyCookieEinstellungen() (Link „Cookie-Einstellungen“ im Footer) ändern.
 */
(function () {
  // _v2: neue Einwilligung, seit Minilytics dazukam (alte Zustimmung galt nur für GA4).
  var STORAGE_KEY = 'renditly_cookie_consent_v2';
  var GA_ID = 'G-K3VNNVZPS7';

  // Puffer für window.minilytics?.(...)-Aufrufe aus der App, bis das Script geladen ist.
  // Ohne Einwilligung wird nie etwas gesendet.
  window.minilytics = window.minilytics || function () {
    (window.minilytics.q = window.minilytics.q || []).push(arguments);
  };

  function script(src, attribute) {
    var s = document.createElement('script');
    s.async = true;
    s.src = src;
    Object.keys(attribute || {}).forEach(function (k) { s.setAttribute(k, attribute[k]); });
    document.head.appendChild(s);
  }

  var geladen = false;
  function statistikLaden() {
    if (geladen) return;
    geladen = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
    window.gtag('js', new Date());
    window.gtag('config', GA_ID);
    script('https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
    script('https://minilytics.hs24.workers.dev/js/script.js', { 'data-website-id': '6i07223c6m6y331y' });
  }

  function cookiesLoeschen() {
    var teile = location.hostname.split('.');
    var domains = ['', location.hostname, '.' + location.hostname, '.' + teile.slice(-2).join('.')];
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^(_ga|_gid|_gat|ml_vid|ml_sid)/.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }

  function lesen() {
    try { return window.localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }
  function merken(wert) {
    try { window.localStorage.setItem(STORAGE_KEY, wert); } catch (e) { /* localStorage blockiert */ }
  }

  function bannerZeigen() {
    if (document.getElementById('rc-banner')) return;
    var wrap = document.createElement('div');
    wrap.id = 'rc-banner';
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Cookie-Einstellungen');
    wrap.innerHTML =
      '<div class="rc-banner-inner">' +
      '<p class="rc-text">Dürfen wir mit Google Analytics und Minilytics (Cookies) auswerten, wie renditly genutzt wird? Das ist freiwillig und jederzeit unten über „Cookie-Einstellungen“ änderbar. <a href="/privacy" class="rc-link">Datenschutz</a></p>' +
      '<div class="rc-actions">' +
      '<button type="button" id="rc-reject" class="rc-btn">Ablehnen</button>' +
      '<button type="button" id="rc-accept" class="rc-btn">Akzeptieren</button>' +
      '</div></div>';
    document.body.appendChild(wrap);
    document.getElementById('rc-accept').addEventListener('click', function () {
      merken('granted');
      wrap.remove();
      statistikLaden();
    });
    document.getElementById('rc-reject').addEventListener('click', function () {
      merken('denied');
      wrap.remove();
      if (geladen) {
        // Widerruf: laufende Skripte lassen sich nur durch Neuladen beenden
        cookiesLoeschen();
        location.reload();
      }
    });
  }

  window.renditlyCookieEinstellungen = bannerZeigen;

  var auswahl = lesen();
  if (auswahl === 'granted') { statistikLaden(); return; }
  cookiesLoeschen(); // Reste aus einer widerrufenen Einwilligung
  if (auswahl === 'denied') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bannerZeigen);
  else bannerZeigen();
})();
