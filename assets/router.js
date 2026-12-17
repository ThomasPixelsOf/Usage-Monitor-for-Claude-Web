// PLUSIEURS PAGES DANS UN SEUL HTML : une seule page visible a la fois (Statistiques, Confidentialite, Mentions legales), choisie par l'adresse (#privacy, #terms...).
// Les boutons Precedent / Suivant du navigateur fonctionnent ; une ancre interne (#how, #verify) ouvre la page qui la contient puis y defile.
(function () {
  'use strict';
  var pages = Array.prototype.slice.call(document.querySelectorAll('[data-page]'));
  function show() {
    var id = decodeURIComponent(location.hash.slice(1)) || 'home';
    var target = document.querySelector('[data-page="' + id + '"]');
    var anchor = target ? null : document.getElementById(id);
    if (!target) target = (anchor && anchor.closest('[data-page]')) || document.querySelector('[data-page="home"]');
    pages.forEach(function (p) { p.hidden = p !== target; });
    document.querySelectorAll('header nav a').forEach(function (a) { var h = a.getAttribute('href').slice(1); a.classList.toggle('on', h === target.getAttribute('data-page')); });
    if (anchor && anchor !== target) anchor.scrollIntoView(); else window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', show);
  show();
})();
