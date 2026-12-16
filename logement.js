// ===========================================================================
// APPARTEMENTS (15/12/2026, Anne : « un espace dédié aux appartements et recherche, idem comme mon espace, avec des annotations
// possibles, une vraie plateforme lisible, fluide, communiquante, un peu comme l'application Jinka »).
//
// Ce fichier est public : rien de personnel ici. Trois sources :
//   data/logement.bin               annonces et répertoire des sites, chiffrés avec le code du cockpit (VIE\logement.py publier)
//   feuille, bloc « logement »      échéances, bureau, messages aux bailleurs, santé des sources
//   feuille, lignes qui = Logement  les statuts et les notes, par la même file d'envoi que les offres (window.CK, posé par app.js)
// ===========================================================================
(function () {
'use strict';
const CK = window.CK, esc = CK.esc, $ = CK.$;

// Le chemin d'une annonce. « suite » : ce que l'étape déclenche (branche logement de moteur.py, section logement de PROMPT_MOTEUR.md).
const ETAPES = [
  { st: 'Favori', nom: 'Favoris', aide: 'à contacter', suite: 'Claude relit l’annonce au prochain passage (chaque heure, 8h-19h) : prix total, Anmeldung, signaux d’arnaque. Il répond dans les notes.' },
  { st: 'Contacté', nom: 'Contactées', aide: 'réponse attendue', suite: 'Sans nouvelles au bout de 2 jours, la relance s’affiche ici, prête à copier.' },
  { st: 'Visite', nom: 'Visites', aide: 'prévues', suite: 'Enregistre la date : Claude prépare le trajet et les questions à poser.' },
  { st: 'Dossier envoyé', nom: 'Dossier envoyé', aide: 'décision attendue', suite: 'Sans nouvelles au bout de 3 jours, la relance s’affiche ici.' },
  { st: 'Réservé', nom: 'Réservé', aide: 'c’est le bon', suite: 'Claude pose les démarches d’arrivée dans l’onglet Dossier.' },
];
const FINIES = ['Refusé', 'Écarté'];
const SUITE = { 'À voir': 'Rien ne part tant que tu n’as pas choisi. Une note ici est lue par Claude au prochain passage.',
  'Refusé': 'Logement pris ou refus. Rien de plus.', 'Écarté': 'Elle quitte la liste. Le motif reste dans les notes.' };
ETAPES.forEach((e) => { SUITE[e.st] = e.suite; });
const MOTIFS = ['trop loin', 'trop cher', 'trop petit', 'dates', 'louche'];
const TRIS = { note: 'Les mieux notées', recent: 'Les plus récentes', prix: 'Les moins chères', trajet: 'Les plus proches', surface: 'Les plus grandes' };
const COEUR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.4 4.5 6.9 4.5c2.1 0 3.9 1.1 5.1 3 1.2-1.9 3-3 5.1-3 3.5 0 5.5 3.4 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
const MAISON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5.5h4V20"/></svg>';

const VU = 'ck-lg-visite', AVANT = CK.lsGet(VU, '');   // dernière visite de l'espace sur cet appareil : ce qui est arrivé depuis est « nouveau »
const LUES = CK.lsGet('ck-lg-lues', {});
const E = Object.assign({ sous: 'annonces', type: 'A', max: 0, trajet: 0, anm: false, neuf: false, tri: 'note', sites: 'main' }, CK.lsGet('ck-lg-ui', {}), { neuf: false, site: '' });
let D = null, version = '', etat = 'attente', A = [], par = {}, ouverte = null, ordre = [], langue = 'de', q = '', ville = null, reperes = {};

// ------------------------------------------------------------------ données
async function dechiffrer(tampon, code) {
  const o = new Uint8Array(tampon);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  const cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: o.slice(0, 16), iterations: 200000 }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: o.slice(16, 28) }, cle, o.slice(28));
  return JSON.parse(await new Response(new Blob([clair]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
async function charger() {
  const code = CK.etat().cle;
  if (!code) { etat = 'cle'; return rendre(); }
  try {
    const r = await fetch('data/logement.bin', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const v = r.headers.get('etag') || r.headers.get('last-modified') || String(Date.now());
    if (v === version) return;
    const avant = D && new Set(D.annonces.map((a) => a.id));
    D = await dechiffrer(await r.arrayBuffer(), code);
    version = v; etat = 'ok';
    const n = avant ? D.annonces.filter((a) => !avant.has(a.id)).length : 0;
    if (n) CK.flash(n > 1 ? n + ' nouvelles annonces' : 'Une nouvelle annonce');
  } catch (e) { if (!D) etat = e.name === 'OperationError' ? 'cle' : 'panne'; }
  rendre();
}
const prive = () => CK.etat().donnees.logement || {};
const sur = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');   // les annonces viennent de sites tiers : aucun autre type de lien
function lignes() {
  const e = CK.etat(), l = {};
  [e.feuille.statuts, e.attente.statuts].forEach((s) => Object.keys(s).forEach((i) => { if (s[i].qui === 'Logement') l[i] = s[i]; }));
  return l;
}
function recenser() {
  const l = lignes(), dec = (s) => ({ st: (s && s.statut) || 'À voir', nt: (s && s.note) || '', ts: (s && s.ts) || '' });
  A = ((D && D.annonces) || []).map((a) => Object.assign({}, a, dec(l[a.id])));
  const ici = new Set(A.map((a) => a.id));
  // Ajoutée à la main et pas encore lue par Claude, ou suivie et absente du fichier : la carte se fait avec la ligne de la feuille.
  Object.keys(l).forEach((i) => {
    const s = l[i];
    if (ici.has(i) || i.startsWith('site:') || (s.statut === 'À voir' && !s.note)) return;
    A.push(Object.assign({ id: i, k: i, s: s.entreprise, t: s.poste, q: s.ville, r: s.contratType || 'A', man: s.source === 'ajout manuel' ? 1 : 0, fin: s.source === 'ajout manuel' ? 0 : 1 }, dec(s)));
  });
  par = {};
  A.forEach((a) => { par[a.id] = a; });
}

// ------------------------------------------------------------------ petites règles
const jour = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + (d.slice(0, 4) === String(new Date().getFullYear()) ? '' : '/' + d.slice(0, 4)) : '');
const auj = () => CK.horodatage().slice(0, 10);
const eur = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
const montant = (a) => (a.ch != null ? a.ch : a.est != null ? a.est : a.fr);
const m2 = (a) => (a.m2 ? String(a.m2).replace('.', ',') + ' m²' : '');
const jours = (ts) => (ts ? Math.floor((Date.now() - Date.parse(ts)) / 864e5) : 0);
const suivie = (a) => ETAPES.some((e) => e.st === a.st);
const neuve = (a) => a.st === 'À voir' && !!AVANT && (a.pv || '') > AVANT;
const aRelancer = (a) => (a.st === 'Contacté' && jours(a.ts) >= 2) || (a.st === 'Dossier envoyé' && jours(a.ts) >= 3);
const baisse = (a) => { const h = a.hp || [], n = h.length; return n > 1 && h[n - 1][1] < h[n - 2][1] ? h[n - 2][1] - h[n - 1][1] : 0; };
function dernierMot(a) { const b = CK.decouperNotes(a.nt).blocs; return b.length ? b[b.length - 1] : null; }
function reponseDeClaude(a) { const b = dernierMot(a); return !!b && b.qui === 'Claude' && (LUES[a.k] || '') < b.date; }
function prix(a) {
  if (a.ch != null) return [eur(a.ch), a.cf ? 'plus le chauffage' : a.cc === 'partie' ? 'une partie des charges' : 'charges comprises'];
  if (a.est != null) return ['≈ ' + eur(a.est), 'charges estimées'];
  return a.fr != null ? [eur(a.fr), { partie: 'une partie des charges', non: 'plus les charges' }[a.cc] || (a.r === 'B' ? 'sans les charges' : 'charges à demander')] : ['Prix à demander', ''];
}
const dates = (a) => [a.du ? (a.du <= auj() ? 'libre maintenant' : 'libre le ' + jour(a.du)) : '', a.au ? 'jusqu’au ' + jour(a.au) : '', a.min ? a.min + ' mois minimum' : ''].filter(Boolean).join(', ');
const reference = (a) => a.rue || a.t || 'Berlin';
const trajet = (a) => { const b = prive().bureau; return b ? 'https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=' + encodeURIComponent(b.adresse) + '&origin='
  + encodeURIComponent(a.rue ? a.rue + ', ' + (a.cp || '') + ' Berlin' : a.la ? a.la + ',' + a.lo : (a.q || '') + ' Berlin') : ''; };
function puces(a) {
  let c = '';
  if (a.st !== 'À voir') c += '<span class="chip cat">' + esc(a.st) + '</span>';
  if (aRelancer(a)) c += '<span class="chip relance">à relancer, ' + jours(a.ts) + ' jours</span>';
  if (reponseDeClaude(a)) c += '<span class="chip ok">Claude t’a répondu</span>';
  if (a.fin) c += '<span class="chip urgent">plus en ligne</span>';
  if (a.al) c += '<span class="chip urgent" title="' + esc(a.al) + '">prudence : ' + esc(a.al.split(' ; ')[0]) + '</span>';
  if (a.an === 'oui') c += '<span class="chip ok" title="Enregistrement à la mairie possible à cette adresse">Anmeldung possible</span>';
  else if (a.an === 'non') c += '<span class="chip urgent">pas d’Anmeldung</span>';
  else if (a.r === 'A' && !a.man) c += '<span class="chip relance" title="À demander par écrit avant de payer">Anmeldung à demander</span>';
  if (!a.m2 && !a.man) c += '<span class="chip relance" title="L’annonce ne donne pas la surface">surface à demander</span>';
  if (a.p && a.p < 2) c += '<span class="chip relance" title="' + String(a.p).replace('.', ',') + ' pièce : vérifier que la chambre est séparée">' + (a.p < 1.5 ? 'une seule pièce' : 'chambre séparée à vérifier') + '</span>';
  if (a.hb) c += '<span class="chip relance">hors de Berlin</span>';
  if (a.sc === 'oui') c += '<span class="chip relance">SCHUFA demandée</span>';
  if (a.aussi) c += '<span class="chip">aussi sur ' + esc(a.aussi.map((x) => x.s).join(', ')) + '</span>';
  if (a.man) c += '<span class="chip">' + (a.man === 1 ? 'ajoutée à la main' : esc(a.man)) + '</span>';
  return c;
}

// ------------------------------------------------------------------ décisions
function decider(a, patch) {
  const avant = lignes()[a.id] || {}, p = prix(a);
  CK.poser({ id: a.id, base: CK.baseDe('statuts', a.id), qui: 'Logement', statut: patch.st || avant.statut || 'À voir', note: patch.nt !== undefined ? patch.nt : avant.note || '',
    par: CK.etat().moi || '', maj: CK.aujourdhui(), ts: CK.maintenant(),
    entreprise: avant.entreprise || a.s || '', poste: avant.poste || [a.t, montant(a) != null ? p[0] : '', m2(a)].filter(Boolean).join(', '), url: avant.url || a.id, ville: avant.ville || a.q || '',
    hub: 'Berlin', contratType: avant.contratType || a.r || 'A', source: avant.source || (a.man ? 'ajout manuel' : 'logement') });
}
function dire(texte, boutons) {
  CK.flash(texte);
  clearTimeout(CK.flash._t);
  CK.flash._t = setTimeout(() => $('flash').classList.remove('on'), 7000);
  $('flash').append(...boutons.map((x) => { const b = document.createElement('button'); b.textContent = x[0]; b.onclick = () => { $('flash').classList.remove('on'); x[1](); rendre(); }; return b; }));
}
function etape(a, st) {
  const avant = { st: a.st, nt: a.nt };
  decider(a, { st: a.st === st ? 'À voir' : st });
  if (st === 'Écarté' && a.st !== st) dire('Écartée. Pourquoi ?', MOTIFS.map((m) => [m, () => { recenser(); ajouterNote(par[a.id] || a, 'écartée : ' + m); }]).concat([['Annuler', () => decider(a, avant)]]));
  else CK.flash(a.st === st ? 'Remise dans la liste' : st + ' : ' + (a.t || ''));
}
function note(a, texte) { const n = CK.blocAnne(a.nt, texte); if (n !== null) { decider(a, { nt: n }); a.nt = n; } }
function ajouterNote(a, texte) { const d = dernierMot(a); note(a, d && d.qui === 'Anne' ? d.texte + '\n' + texte : texte); }

// ------------------------------------------------------------------ cartes
function photos(a) {
  const p = (a.ph || []).filter((u) => /^https:\/\//.test(u));
  if (!p.length) return '<div class="lg-photos vide">' + MAISON + '<span>' + esc(a.q || a.s || '') + '</span></div>';
  return '<div class="lg-photos">' + p.map((u, i) => '<img src="' + esc(u) + '" alt="' + (i ? '' : 'Photo : ' + esc(a.t || '')) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">').join('') + '</div>'
    + (p.length > 1 ? '<button class="lg-fl g" data-lg="photo" data-pas="-1" aria-label="Photo précédente">‹</button><button class="lg-fl d" data-lg="photo" data-pas="1" aria-label="Photo suivante">›</button><span class="lg-nb">' + p.length + ' photos</span>' : '');
}
function carte(a) {
  const p = prix(a), b = baisse(a), aime = suivie(a), mot = dernierMot(a);
  return '<article class="lg-c' + (LUES[a.k] ? ' lue' : '') + (a.fin ? ' fin' : '') + '" data-id="' + esc(a.id) + '">'
    + '<div class="lg-ph">' + photos(a) + '<span class="lg-src">' + esc(a.s || '') + '</span>' + (neuve(a) ? '<span class="lg-neuf">nouveau</span>' : '')
    + '<button class="lg-coeur" data-lg="favori" aria-pressed="' + aime + '" aria-label="' + (aime ? 'Retirer des favoris' : 'Mettre en favori') + '">' + COEUR + '</button></div>'
    + '<button class="lg-corps" data-lg="ouvrir">'
    + '<span class="lg-l1"><b class="lg-prix">' + p[0] + '</b>' + (b ? '<span class="lg-baisse">−' + eur(b) + '</span>' : '') + (a.tr ? '<span class="lg-tr" title="' + esc((a.li || 'à pied') + (a.de ? ' depuis ' + a.de : '')) + '">' + a.tr + ' min</span>' : '') + '</span>'
    + '<span class="lg-l2">' + [p[1], a.tr ? 'du bureau' : 'trajet à vérifier'].map((x, i) => '<span' + (i ? ' class="dr"' : '') + '>' + esc(x) + '</span>').join('') + '</span>'
    + '<span class="lg-titre">' + esc(a.t || 'Annonce') + '</span>'
    + '<span class="lg-faits">' + esc([m2(a), a.p ? CK.pluriel(a.p, 'pièce').replace('.', ',') : '', a.q].filter(Boolean).join(' · ')) + '</span>'
    + '<span class="lg-faits">' + esc(dates(a)) + '</span>'
    + '<span class="chips">' + puces(a) + '</span>' + (mot ? '<span class="lg-mot"><b>' + mot.qui + ' :</b> ' + esc(mot.texte.slice(0, 120)) + (mot.texte.length > 120 ? '…' : '') + '</span>' : '') + '</button>'
    + '<div class="lg-pied"><button class="btn mini" data-lg="ecarter">Écarter</button><button class="btn mini plein" data-lg="ouvrir" data-vers="lg-message">Contacter</button></div></article>';
}
// Une carte ne se redessine que si elle a changé : les photos ne clignotent pas, le défilement reste en place.
function poser(zone, lot) {
  const la = new Map([].map.call(zone.children, (e) => [e.dataset.id, e]));
  let suivant = zone.firstElementChild;
  lot.forEach((a) => {
    const html = carte(a);
    let e = la.get(a.id);
    if (!e || e.dessin !== html) {
      const t = document.createElement('template');
      t.innerHTML = html;
      const n = t.content.firstElementChild;
      n.dessin = html;
      if (e) { if (e === suivant) suivant = n; e.replaceWith(n); }
      e = n;
    }
    la.delete(a.id);
    if (e === suivant) suivant = e.nextElementSibling;
    else zone.insertBefore(e, suivant);
  });
  la.forEach((e) => e.remove());
}

// ------------------------------------------------------------------ liste
function passe(a) {
  if (FINIES.includes(a.st) || a.fin) return false;
  if (E.type !== 'tous' && a.r !== E.type) return false;
  if (E.max && !(montant(a) <= E.max)) return false;
  if (E.trajet && !(a.tr <= E.trajet)) return false;
  if (E.anm && a.an !== 'oui') return false;
  if (E.site && a.s !== E.site) return false;
  if (E.neuf && !neuve(a)) return false;
  return !q || [a.t, a.q, a.rue, a.s, a.cp, a.nt, a.b].join(' ').toLowerCase().includes(q.toLowerCase());
}
const ORDRE = {
  note: (a, b) => (b.n || 0) - (a.n || 0),
  recent: (a, b) => (b.pv || '').localeCompare(a.pv || '') || (b.n || 0) - (a.n || 0),
  prix: (a, b) => (montant(a) == null ? 1e9 : montant(a)) - (montant(b) == null ? 1e9 : montant(b)),
  trajet: (a, b) => (a.tr || 999) - (b.tr || 999) || (b.n || 0) - (a.n || 0),
  surface: (a, b) => (b.m2 || 0) - (a.m2 || 0),
};
// « Les mieux notées » mélange les plateformes : chaque annonce de plus d'un même site recule de deux points. Sans cela un seul site remplit
// l'écran (Anne, 16/12 : « je vois beaucoup d'offres d'un seul site »). Les autres ordres et le filtre par site restent exacts.
function melanger(l) { const n = {}; return l.map((a) => [(a.n || 0) - 2 * (n[a.s] = (n[a.s] || 0) + 1), a]).sort((x, y) => y[0] - x[0]).map((x) => x[1]); }
function visibles() { const l = A.filter(passe).sort(ORDRE[E.tri] || ORDRE.note); return E.tri === 'note' && !E.site ? melanger(l) : l; }

function squelette() {
  if (ville) { ville.remove(); ville = null; reperes = {}; }
  const opt = (l, v) => l.map((x) => '<option value="' + x[0] + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + x[1] + '</option>').join('');
  $('vue-logement').innerHTML = '<div class="lg-tete"><div><h2>Appartements</h2><p id="lg-sous"></p></div><div class="lg-ech" id="lg-ech"></div></div>'
    + '<div class="lg-onglets" role="tablist" id="lg-onglets"></div>'
    + '<div id="lg-annonces"><div class="lg-faire" id="lg-faire"></div>'
    + '<div class="lg-filtres"><div class="seg" id="lg-type"></div>'
    + '<select data-lgf="site" id="lg-site" aria-label="Plateforme"></select>'
    + '<select data-lgf="max" aria-label="Loyer maximum">' + opt([[0, 'Tous les prix'], [900, '900 € max'], [1100, '1 100 € max'], [1300, '1 300 € max'], [1500, '1 500 € max']], E.max) + '</select>'
    + '<select data-lgf="trajet" aria-label="Trajet maximum">' + opt([[0, 'Tous les trajets'], [15, '15 min max'], [20, '20 min max'], [30, '30 min max'], [40, '40 min max']], E.trajet) + '</select>'
    + '<label class="lg-coche"><input type="checkbox" data-lgf="anm"' + (E.anm ? ' checked' : '') + '>Anmeldung possible</label>'
    + '<label class="lg-coche"><input type="checkbox" data-lgf="neuf"' + (E.neuf ? ' checked' : '') + '>Nouvelles</label>'
    + '<select data-lgf="tri" aria-label="Ordre">' + opt(Object.entries(TRIS), E.tri) + '</select>'
    + '<input type="search" id="lg-q" placeholder="Quartier, rue, site, note…" autocomplete="off"></div>'
    + '<form class="ajout-form" id="lg-ajout" hidden><input name="url" type="url" placeholder="Lien de l’annonce *" required autocomplete="off"><input name="titre" placeholder="Titre ou rue (facultatif)" autocomplete="off">'
    + '<select name="type"><option value="A">Meublé</option><option value="B">Bail classique</option></select>'
    + '<p class="ajout-aide">Pour les sites que le scan ne lit pas (ImmoScout24, WG-Gesucht, Facebook…). Claude lit l’annonce au prochain passage, remplit la carte et te répond dans les notes. S’il ne peut pas l’ouvrir, il te demande d’y coller le texte.</p>'
    + '<div class="ajout-actions"><button class="btn plein" type="submit">Ajouter aux favoris</button><button class="btn" type="button" data-lg="ajout">Annuler</button></div></form>'
    + '<div class="lg-compte"><p id="lg-compte"></p><button class="btn mini" data-lg="ajout">+ Ajouter une annonce</button></div><div class="lg-grille" id="lg-grille"></div><div class="vide grand" id="lg-rien" hidden><button class="btn" data-lg="vider">Retirer les filtres</button></div></div>'
    + '<div id="lg-carte" hidden><div class="lg-ville" id="lg-ville"></div><p class="lg-legende" id="lg-legende"></p></div>'
    + '<div id="lg-suivi" hidden></div><div id="lg-sites" hidden></div><div id="lg-dossier" hidden></div>';
}

// ------------------------------------------------------------------ rendu
const tachesLogement = () => CK.etat().taches.filter((t) => t.cat === 'logement' && t.statut !== 'fait' && t.statut !== 'annule');
function echeances() {
  return (prive().echeances || []).map((e) => ({ t: e.t, d: e.d, j: Math.round((Date.parse(e.d) - Date.parse(auj())) / 864e5) })).filter((e) => e.j >= 0);
}
function aFaire() {
  const l = [], p = (filtre, un, des, cible) => { const n = A.filter(filtre).length; if (n) l.push('<button data-lg="raccourci" data-vers="' + cible + '"><b>' + n + '</b> ' + (n > 1 ? des : un) + '</button>'); };
  p(reponseDeClaude, 'réponse de Claude à lire', 'réponses de Claude à lire', 'reponses');
  p(aRelancer, 'annonce à relancer', 'annonces à relancer', 'suivi');
  p((a) => a.st === 'Favori', 'favorite à contacter', 'favorites à contacter', 'suivi');
  p((a) => neuve(a) && !a.al, 'nouvelle depuis ta dernière visite', 'nouvelles depuis ta dernière visite', 'neuf');
  p((a) => baisse(a) && !FINIES.includes(a.st), 'prix en baisse', 'prix en baisse', 'prix');
  return l.join('');
}
function rendre(visible) {
  if (visible === undefined) visible = CK.etat().vue === 'logement';
  recenser();
  const nNeuves = A.filter((a) => neuve(a) && !a.al).length, pa = $('n-logement');
  pa.textContent = nNeuves; pa.hidden = !nNeuves;
  if (!visible) return;
  CK.lsSet(VU, CK.horodatage());
  if (!$('lg-grille')) squelette();
  const s = prive().sante || {}, lus = (s.sources || []).filter((x) => !x.e), main = D ? D.sites.filter((x) => x.le === 'à la main' && !/ferm/.test(x.ty || '')).length : 0;
  $('lg-sous').innerHTML = etat === 'cle' ? '<b>Code d’accès manquant ou refusé.</b> Recharge la page pour le saisir.' : etat === 'panne' ? '<b>Annonces injoignables.</b> Nouvel essai dans 5 minutes.' : !D ? 'Chargement des annonces…'
    : A.filter((a) => !FINIES.includes(a.st)).length + ' annonces à jour' + (s.maj ? ', ' + lus.length + ' plateformes lues pour toi, dernier passage le ' + jour(s.maj) + ' à ' + s.maj.slice(11, 16) : '') + '. ' + main + ' autres sites à ouvrir à la main.';
  $('lg-ech').innerHTML = echeances().slice(0, 3).map((e) => '<span class="' + (e.j <= 10 ? 'proche' : '') + '"><b>J-' + e.j + '</b>' + esc(e.t) + '</span>').join('');
  const nSuivi = A.filter(suivie).length;
  $('lg-onglets').innerHTML = [['annonces', 'Annonces', ''], ['carte', 'Carte', ''], ['suivi', 'Suivi', nSuivi || ''], ['sites', 'Sites', D ? D.sites.length : ''], ['dossier', 'Dossier', tachesLogement().length || '']]
    .map((o) => '<button role="tab" data-lg="onglet" data-vers="' + o[0] + '" aria-selected="' + (E.sous === o[0]) + '">' + o[1] + (o[2] !== '' ? '<span>' + o[2] + '</span>' : '') + '</button>').join('');
  ['annonces', 'carte', 'suivi', 'sites', 'dossier'].forEach((o) => { $('lg-' + o).hidden = o !== E.sous; });
  ({ annonces: vueAnnonces, carte: vueCarte, suivi: vueSuivi, sites: vueSites, dossier: vueDossier })[E.sous]();
  rendreFiche();
}
function vueAnnonces() {
  const n = (t) => A.filter((a) => !FINIES.includes(a.st) && !a.fin && (t === 'tous' || a.r === t)).length;
  $('lg-type').innerHTML = [['A', 'Meublé'], ['B', 'Bail classique'], ['tous', 'Tout']].map((t) => '<button data-lg="type" data-vers="' + t[0] + '" aria-pressed="' + (E.type === t[0]) + '">' + t[1] + ' <span class="mono">' + n(t[0]) + '</span></button>').join('');
  $('lg-faire').innerHTML = aFaire();
  const par = {};
  A.forEach((a) => { if (!FINIES.includes(a.st) && !a.fin && (E.type === 'tous' || a.r === E.type)) par[a.s] = (par[a.s] || 0) + 1; });
  if (E.site && !par[E.site]) E.site = '';
  const noms = Object.keys(par).sort((x, y) => par[y] - par[x]), z = $('lg-site'), h = '<option value="">Tous les sites (' + noms.length + ')</option>' + noms.map((s) => '<option value="' + esc(s) + '"' + (E.site === s ? ' selected' : '') + '>' + esc(s) + ' (' + par[s] + ')</option>').join('');
  if (z.plan !== h && document.activeElement !== z) { z.innerHTML = h; z.plan = h; }
  const l = visibles(), c = (prive().criteres || {})[E.type];
  $('lg-compte').textContent = !D ? '' : (l.length ? CK.pluriel(l.length, 'annonce') + ', de ' + CK.pluriel(new Set(l.map((a) => a.s)).size, 'plateforme') : 'Aucune annonce avec ces filtres.') + (c && l.length ? '. Critères : ' + c : '');
  poser($('lg-grille'), l);
  $('lg-rien').hidden = !D || !!l.length;
}
function vueSuivi() {
  let html = ETAPES.map((e) => {
    const l = A.filter((a) => a.st === e.st).sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    return '<section class="lg-col"><h3>' + e.nom + '<span>' + l.length + '</span></h3><p>' + e.aide + '</p><div class="lg-pile" data-etape="' + e.st + '"></div>' + (l.length ? '' : '<div class="vide">Rien ici.</div>') + '</section>';
  }).join('');
  const finies = A.filter((a) => FINIES.includes(a.st));
  html = '<div class="lg-board">' + html + '</div>' + (finies.length ? '<details class="lg-finies"' + ($('lg-fin') && $('lg-fin').closest('details').open ? ' open' : '') + '><summary>' + CK.pluriel(finies.length, 'annonce') + ' écartée(s) ou refusée(s)</summary><div class="lg-grille" id="lg-fin"></div></details>' : '');
  const z = $('lg-suivi');
  if (z.plan !== html) { z.innerHTML = html; z.plan = html; }
  z.querySelectorAll('.lg-pile').forEach((p) => poser(p, A.filter((a) => a.st === p.dataset.etape).sort((a, b) => (b.ts || '').localeCompare(a.ts || ''))));
  if ($('lg-fin')) poser($('lg-fin'), finies);
}

// ------------------------------------------------------------------ carte de la ville (Leaflet, servi par le site, chargé à la demande)
let charge = null;
function leaflet() {
  charge = charge || new Promise((ok, non) => {
    const c = document.createElement('link'), j = document.createElement('script');
    c.rel = 'stylesheet'; c.href = 'vendor/leaflet/leaflet.css'; j.src = 'vendor/leaflet/leaflet.js'; j.onload = ok; j.onerror = non;
    document.head.append(c, j);
  });
  return charge;
}
async function vueCarte() {
  const l = visibles(), situees = l.filter((a) => a.la);
  $('lg-legende').textContent = situees.length + ' annonces placées sur ' + l.length + ', avec les filtres et l’ordre de l’onglet Annonces. De loin, le prix des 25 premières ; les autres sont des points, zoome pour lire leur prix. Contour en pointillés : position approchée.';
  try { await leaflet(); } catch (e) { $('lg-ville').textContent = 'La carte ne se charge pas. Recharge la page.'; charge = null; return; }
  if ($('lg-carte').hidden) return;
  const L = window.L, b = prive().bureau;
  if (!ville) {
    ville = L.map('lg-ville', { zoomControl: true }).setView(b ? [b.lat, b.lon] : [52.517, 13.389], 12);
    const loin = () => $('lg-ville').classList.toggle('loin', ville.getZoom() < 13);
    ville.on('zoomend', loin); loin();
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(ville);
  }
  ville.invalidateSize();
  if (b && !reperes.bureau) reperes.bureau = L.marker([b.lat, b.lon], { icon: L.divIcon({ className: 'lg-rep-bureau', html: '<span>' + esc(b.nom) + '</span>', iconSize: null }), zIndexOffset: 900 }).addTo(ville);
  const garde = { bureau: 1 };
  situees.forEach((a, rang) => {
    const cle = [a.id, a.st, montant(a), LUES[a.k] ? 1 : 0, rang < 25].join('|');
    garde[cle] = 1;
    if (reperes[cle]) return;
    reperes[cle] = L.marker([a.la, a.lo], { title: a.t, icon: L.divIcon({ className: 'lg-rep' + (a.r === 'B' ? ' bail' : '') + (suivie(a) ? ' aime' : '') + (a.pa ? ' approx' : '') + (LUES[a.k] ? ' lue' : '') + (rang < 25 ? ' tete' : ''),
      html: '<span>' + (montant(a) != null ? eur(montant(a)) : '?') + '</span>', iconSize: null }) }).on('click', () => ouvrir(a.id, l)).addTo(ville);
  });
  Object.keys(reperes).forEach((k) => { if (!garde[k]) { reperes[k].remove(); delete reperes[k]; } });
}

// ------------------------------------------------------------------ répertoire des sites
function vueSites() {
  const z = $('lg-sites');
  if (!D) { z.innerHTML = ''; return; }
  if (z.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
  const l = lignes(), sante = {}, ferme = (s) => /ferm/.test(s.ty || ''), main = (s) => !ferme(s) && s.le === 'à la main';
  ((prive().sante || {}).sources || []).forEach((s) => { sante[s.s] = s; });
  const choix = { main: ['À ouvrir à la main', main], lus: ['Lus pour toi', (s) => !ferme(s) && !main(s)], fermes: ['Fermés ou sans offre', ferme], tous: ['Tous', () => true] };
  const gardes = D.sites.filter((choix[E.sites] || choix.main)[1]), types = [...new Set(gardes.map((s) => s.pr ? 'à faire en premier' : s.ty))].sort((a, b) => (b === 'à faire en premier') - (a === 'à faire en premier'));
  const ligne = (s) => {
    const id = 'site:' + s.c, r = l[id] || {}, h = sante[s.n], st = r.statut || 'À voir';
    const lu = h ? (h.e ? '<span class="chip urgent" title="' + esc(h.e) + '">non lu au dernier passage</span>' : '<span class="chip ok">lu le ' + jour(h.h) + ' à ' + h.h.slice(11, 16) + ', ' + (h.ok || 0) + ' gardée(s) sur ' + (h.lu || 0) + '</span>')
      : main(s) ? '<span class="chip relance">à ouvrir à la main</span>' : ferme(s) ? '' : '<span class="chip ok">lu par le scan</span>';
    const alerte = main(s) && st === 'Alerte créée' ? '<p>Claude lit les mails de cette alerte trois fois par jour et met les annonces dans l’espace.</p>' : '';
    const f = CK.filNotes(r.note, 'lg-site-note', id, 'Ta note sur ce site : compte créé, alerte posée, réponse reçue… Claude la lit au prochain passage.');
    return '<article class="lg-site" data-id="' + esc(id) + '"><div class="lg-s1"><a href="' + sur(s.u) + '" target="_blank" rel="noopener">' + esc(s.n) + '</a>' + lu + f.chip
      + '<span class="lg-s-act">' + (s.A ? '<a class="btn mini" href="' + sur(s.A) + '" target="_blank" rel="noopener">Meublés</a>' : '') + (s.B ? '<a class="btn mini" href="' + sur(s.B) + '" target="_blank" rel="noopener">Baux classiques</a>' : '')
      + '<select class="lg-site-st" aria-label="Où tu en es sur ce site">' + ['À voir', 'Alerte créée', 'Contacté', 'Pas utile'].map((x) => '<option' + (x === st ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></span></div>'
      + (s.re ? '<p>' + esc(s.re.replace(/\*\*/g, '').replace(/^./, (x) => x.toUpperCase())) + '</p>' : '') + alerte
      + '<p class="lg-s3">' + [['Compte', s.co], ['SCHUFA', s.sc], ['Frais', s.fr]].filter((x) => x[1]).map((x) => '<b>' + x[0] + ' :</b> ' + esc(x[1])).join(' · ') + '</p>'
      + '<details' + (r.note ? ' open' : '') + '><summary>Note</summary><div class="fil">' + f.html + '</div></details></article>';
  };
  const html = '<div class="seg lg-choix">' + Object.keys(choix).map((k) => '<button data-lg="sites" data-vers="' + k + '" aria-pressed="' + (E.sites === k) + '">' + choix[k][0] + ' <span class="mono">' + D.sites.filter(choix[k][1]).length + '</span></button>').join('') + '</div>'
    + types.map((t) => '<section class="grp"><div class="grp-head"><span class="grp-nom">' + esc(t) + '</span></div>' + gardes.filter((s) => (s.pr ? 'à faire en premier' : s.ty) === t).map(ligne).join('') + '</section>').join('');
  if (z.plan !== html) { z.innerHTML = html; z.plan = html; }
}

// ------------------------------------------------------------------ dossier : échéances, tâches, textes prêts
function vueDossier() {
  const z = $('lg-dossier'), ouvertes = [].map.call(z.querySelectorAll('details[open]'), (d) => d.dataset.t);
  const taches = CK.etat().taches.filter((t) => t.cat === 'logement').sort((a, b) => (a.statut === 'fait') - (b.statut === 'fait') || (a.date || '9').localeCompare(b.date || '9'));
  const html = '<section class="grp"><div class="grp-head"><span class="grp-nom">Les dates</span></div><div class="lg-frise">' + echeances().map((e) => '<div><b>' + jour(e.d) + '</b><span>' + esc(e.t) + '</span><i>J-' + e.j + '</i></div>').join('') + '</div></section>'
    + '<section class="grp"><div class="grp-head"><span class="grp-nom">Les pièces et les démarches</span><span class="grp-n">' + tachesLogement().length + ' à faire</span><button class="btn mini t-ajout" data-cat="logement">+ tâche</button></div>'
    + '<form class="t-form" data-cat="logement" hidden><input type="text" name="texte" placeholder="Nouvelle tâche" required><input type="date" name="date"><button class="btn plein" type="submit">Ajouter</button></form>'
    + (taches.length ? taches.map(CK.carteTache).join('') : '<div class="vide">Aucune tâche.</div>') + '</section>'
    + '<section class="grp"><div class="grp-head"><span class="grp-nom">Les textes prêts à copier</span></div>' + (prive().textes || []).map((t, i) => '<details class="lg-texte" data-t="t' + i + '"' + (ouvertes.includes('t' + i) ? ' open' : '') + '><summary>' + esc(t.t) + '</summary><pre>' + esc(t.de) + '</pre><p>' + esc(t.fr)
      + '</p><button class="btn mini plein" data-lg="texte" data-vers="' + i + '">Copier le texte allemand</button></details>').join('') + '</section>';
  if (z.plan !== html) { z.innerHTML = html; z.plan = html; }
}

// ------------------------------------------------------------------ une annonce ouverte
function ouvrir(id, lot, vers) {
  const a = par[id];
  if (!a) return;
  const f = $('lg-fiche'), premiere = !f.open;
  if (lot) ordre = lot.map((x) => x.id);
  ouverte = id;
  rendreFiche(true);
  LUES[a.k] = CK.horodatage(); CK.lsSet('ck-lg-lues', LUES);
  if (premiere) { f.showModal(); f.append($('flash')); document.documentElement.classList.add('lg-fige'); history.pushState({ lg: a.k }, '', '#lg=' + a.k); }
  else history.replaceState({ lg: a.k }, '', '#lg=' + a.k);
  f.scrollTop = 0;
  if (vers && $(vers)) $(vers).scrollIntoView({ block: 'start' });
}
function fermer() { if ($('lg-fiche').open) $('lg-fiche').close(); }
$('lg-fiche').addEventListener('close', () => {
  ouverte = null;
  document.body.append($('flash')); document.documentElement.classList.remove('lg-fige');
  if (history.state && history.state.lg) history.back();
  rendre();
});
function voisine(pas) { const i = ordre.indexOf(ouverte); return i === -1 ? null : ordre[i + pas] || null; }
function rendreFiche(force) {
  const z = $('lg-f'), a = par[ouverte];
  if (!a || !z) return;
  if (!force && z.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName)) return;
  const p = prix(a), r = prive().revenu, m = montant(a), relance = aRelancer(a), msg = relance ? prive().relance : (prive().messages || {})[a.r || 'A'];
  const i = ordre.indexOf(ouverte), fil = CK.filNotes(a.nt, 'lg-note', a.id, 'Ta note ou ta question : Claude la lit au prochain passage et répond ici.');
  const fait = (n, v) => (v ? '<div><dt>' + n + '</dt><dd>' + v + '</dd></div>' : '');
  const html = '<div class="lg-barre"><button class="btn mini" data-lg="fermer">Retour</button><span class="mono">' + (i === -1 ? '' : (i + 1) + ' sur ' + ordre.length) + '</span>'
    + '<button class="btn mini" data-lg="voisine" data-pas="-1" aria-label="Annonce précédente"' + (voisine(-1) ? '' : ' disabled') + '>‹</button><button class="btn mini" data-lg="voisine" data-pas="1" aria-label="Annonce suivante"' + (voisine(1) ? '' : ' disabled') + '>›</button></div>'
    + '<div class="lg-ph grand">' + photos(a) + '<span class="lg-src">' + esc(a.s || '') + '</span></div>'
    + '<div class="lg-f2"><div class="lg-fg"><h2>' + esc(a.t || 'Annonce') + '</h2>'
    + '<p class="lg-gros"><b>' + p[0] + '</b> ' + p[1] + (a.hp ? ' <span class="lg-histo">' + a.hp.map((h) => jour(h[0]) + ' : ' + eur(h[1])).join(', ') + '</span>' : '') + '</p>'
    + '<div class="chips">' + puces(a) + '</div>'
    + (a.al ? '<div class="lg-alerte"><b>Prudence :</b> ' + esc(a.al) + '. Rien ne se paie avant une visite ou un contrat, jamais de pièce d’identité au premier message.</div>' : '')
    + '<dl class="lg-dl">' + fait('Surface', [m2(a), a.p ? CK.pluriel(a.p, 'pièce').replace('.', ',') : ''].filter(Boolean).join(', ')) + fait('Où', esc([a.rue, a.q].filter(Boolean).join(', ')))
    + fait('Trajet', (a.tr ? a.tr + ' min, ' + esc(a.li || 'à pied') + (a.de ? ' depuis ' + esc(a.de.replace(/\.$/, '')) : '') + '. ' : '') + (trajet(a) ? '<a href="' + esc(trajet(a)) + '" target="_blank" rel="noopener">Voir le trajet</a>' : ''))
    + fait('Dates', esc(dates(a))) + fait('Loyer', a.fr != null && a.ch != null && a.fr !== a.ch ? eur(a.fr) + ' sans les charges' : '') + fait('Prévu pour', a.pe ? CK.pluriel(a.pe, 'personne') : '')
    + fait('Part de vos revenus', r && m ? Math.round(100 * m / r) + ' %' : '') + fait('Prix au m²', m && a.m2 ? eur(m / a.m2) : '') + fait('Bailleur', esc(a.b || '')) + fait('SCHUFA', esc(a.sc || ''))
    + fait('Publiée', a.pu ? 'le ' + jour(a.pu) : '') + fait('Vue pour la première fois', a.pv ? jour(a.pv) + ' à ' + a.pv.slice(11, 16) : '') + (a.aussi ? fait('Aussi sur', a.aussi.map((x) => '<a href="' + sur(x.u) + '" target="_blank" rel="noopener">' + esc(x.s) + '</a>').join(', ')) : '') + '</dl>'
    + (a.dem ? '<div class="lg-dem"><b>À demander avant de payer :</b> ' + esc(a.dem.join(', ')) + '.</div>' : '') + (a.inf ? '<p class="lg-inf">' + esc(a.inf) + '</p>' : '') + (a.dsc ? '<p class="lg-dsc">' + esc(a.dsc) + '</p>' : '') + '</div>'
    + '<div class="lg-fd"><a class="btn plein lg-ouvrir" href="' + sur(a.id) + '" target="_blank" rel="noopener">Ouvrir l’annonce sur ' + esc(a.s || 'le site') + '</a>'
    + '<h3>Où tu en es</h3><div class="actions">' + ETAPES.map((e) => e.st).concat(FINIES).map((s) => '<button class="act lg-st" data-lg="etape" data-vers="' + s + '" aria-pressed="' + (a.st === s) + '">' + s + '</button>').join('') + '</div>'
    + '<p class="ensuite"><b>Et ensuite :</b> ' + (SUITE[a.st] || SUITE['À voir']) + '</p>'
    + (a.st === 'Visite' ? '<form class="lg-visite" id="lg-visite"><input type="datetime-local" name="quand" required aria-label="Date et heure de la visite"><button class="btn mini plein" type="submit">Enregistrer la visite</button></form>' : '')
    + (msg ? '<h3 id="lg-message">' + (relance ? 'Relance prête' : 'Premier message prêt') + '</h3><div class="seg lg-langue">' + [['de', 'Allemand'], ['en', 'Anglais'], ['fr', 'En français']].map((x) => '<button data-lg="langue" data-vers="' + x[0] + '" aria-pressed="' + (langue === x[0]) + '">' + x[1] + '</button>').join('') + '</div>'
      + '<pre class="lg-msg">' + esc(String(msg[langue] || '').replace('{ref}', reference(a))) + '</pre>'
      + (langue === 'fr' ? '<p class="ensuite">Traduction, pour toi. Copie l’allemand ou l’anglais.</p>' : '<button class="btn" data-lg="copier">Copier le message</button>') : '')
    + '<h3>Notes ' + fil.chip + '</h3><div class="detail lg-notes"><div class="fil">' + fil.html + '</div></div></div></div>';
  if (z.plan === html && !force) return;
  const haut = $('lg-fiche').scrollTop, defile = z.querySelector('.lg-photos'), x = defile ? defile.scrollLeft : 0, meme = z.dataset.id === ouverte;
  z.innerHTML = html; z.plan = html; z.dataset.id = ouverte;
  if (meme) { $('lg-fiche').scrollTop = haut; const d = z.querySelector('.lg-photos'); if (d) d.scrollLeft = x; }
}
async function copier(texte, dit) {
  try { await navigator.clipboard.writeText(texte); CK.flash(dit); } catch (e) { CK.flash('Copie refusée par le navigateur : sélectionne le texte'); }
}

// ------------------------------------------------------------------ gestes
const GESTES = {
  onglet: (e) => { E.sous = e.dataset.vers; },
  type: (e) => { E.type = e.dataset.vers; },
  sites: (e) => { E.sites = e.dataset.vers; },
  vider: () => { Object.assign(E, { max: 0, trajet: 0, anm: false, neuf: false, site: '' }); q = ''; squelette(); },
  ajout: () => { const f = $('lg-ajout'); f.hidden = !f.hidden; if (!f.hidden) f.url.focus(); return true; },
  raccourci: (e) => {
    const v = e.dataset.vers;
    if (v === 'suivi') E.sous = 'suivi';
    if (v === 'neuf') { E.type = 'tous'; E.neuf = true; E.tri = 'recent'; squelette(); }
    const l = v === 'prix' ? A.filter((a) => baisse(a) && !FINIES.includes(a.st)) : v === 'reponses' ? A.filter(reponseDeClaude) : [];
    if (l.length) ouvrir(l[0].id, l);
  },
  favori: (e, a) => (a.st === 'Favori' || !suivie(a) ? etape(a, 'Favori') : ouvrir(a.id, visibles())),   // déjà contactée : le cœur l'ouvre, il n'efface pas l'étape
  ecarter: (e, a) => etape(a, 'Écarté'),
  ouvrir: (e, a) => { ouvrir(a.id, E.sous === 'suivi' ? A.filter(suivie) : visibles(), e.dataset.vers); },
  photo: (e) => { const p = e.parentNode.querySelector('.lg-photos'); p.scrollBy({ left: e.dataset.pas * p.clientWidth, behavior: 'smooth' }); return true; },
  fermer: () => { fermer(); return true; },
  voisine: (e) => { const v = voisine(+e.dataset.pas); if (v) ouvrir(v); return true; },
  etape: (e, a) => {
    const suite = e.dataset.vers === 'Écarté' && a.st !== 'Écarté' ? voisine(1) : null;
    etape(a, e.dataset.vers);
    if (suite) { recenser(); ouvrir(suite); }   // écarter fait avancer : on trie comme on feuillette
  },
  langue: (e) => { langue = e.dataset.vers; },
  copier: (e, a) => { const m = aRelancer(a) ? prive().relance : prive().messages[a.r || 'A']; copier(m[langue].replace('{ref}', reference(a)), 'Message copié. Colle-le sur le site, puis touche « Contacté »'); return true; },
  texte: (e) => { copier(prive().textes[+e.dataset.vers].de, 'Texte copié'); return true; },
  aller: () => { CK.aller('logement'); return true; },
};
document.addEventListener('click', (ev) => {
  const e = ev.target.closest && ev.target.closest('[data-lg]');
  if (ev.target === $('lg-fiche')) { fermer(); return; }   // clic à côté de la fiche
  if (!e || !GESTES[e.dataset.lg]) return;
  const c = e.closest('[data-id]');
  if (GESTES[e.dataset.lg](e, c && par[c.dataset.id]) === true) return;
  CK.lsSet('ck-lg-ui', E);
  rendre();
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.lgf) { E[t.dataset.lgf] = t.type === 'checkbox' ? t.checked : /tri|site/.test(t.dataset.lgf) ? t.value : +t.value; CK.lsSet('ck-lg-ui', E); rendre(); }
  if (t.classList.contains('lg-site-st')) siteDecider(t.closest('[data-id]').dataset.id, { st: t.value });
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'lg-q') { q = t.value.trim(); vueAnnonces(); }
  else if (t.classList.contains('lg-note') && par[t.dataset.id]) note(par[t.dataset.id], t.value);
  else if (t.classList.contains('lg-site-note')) { const n = CK.blocAnne((lignes()[t.dataset.id] || {}).note || '', t.value); if (n !== null) siteDecider(t.dataset.id, { nt: n }); }
});
function siteDecider(id, patch) {
  const s = D.sites.find((x) => 'site:' + x.c === id);
  if (s) decider({ id: id, s: s.n, t: s.n, r: 'site' }, patch);
}
document.addEventListener('submit', (ev) => {
  const f = ev.target;
  if (f.id === 'lg-ajout') {
    ev.preventDefault();
    const u = f.url.value.trim(), site = (u.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [, 'lien'])[1];
    if (par[u]) { ouvrir(u, visibles()); } else {
      decider({ id: u, s: site, t: f.titre.value.trim() || 'Annonce ' + site, r: f.type.value, man: 1 }, { st: 'Favori' });
      CK.flash('Ajoutée aux favoris. Claude la lit au prochain passage');
    }
    f.reset(); f.hidden = true; rendre();
  }
  if (f.id === 'lg-visite') {
    ev.preventDefault();
    const a = par[ouverte], v = f.quand.value, quand = v.slice(8, 10) + '/' + v.slice(5, 7) + ' à ' + v.slice(11, 16);
    document.activeElement.blur();
    ajouterNote(a, 'visite le ' + quand);
    CK.creerTache('logement', 'Visite : ' + reference(a) + ', le ' + quand, v.slice(0, 10));
    rendre();
  }
});
document.addEventListener('error', (ev) => {   // photo retirée du site
  const i = ev.target, z = i.tagName === 'IMG' && i.closest('.lg-photos');
  if (!z) return;
  i.remove();
  if (!z.querySelector('img')) { z.classList.add('vide'); z.innerHTML = MAISON; }
}, true);
document.addEventListener('focusout', (ev) => { if (ev.target.closest && ev.target.closest('#lg-f, #lg-sites')) setTimeout(() => rendre(), 250); });
document.addEventListener('keydown', (ev) => {
  if (!ouverte || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const pas = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
  if (pas && voisine(pas)) { ev.preventDefault(); ouvrir(voisine(pas)); }
});
// Retour du téléphone = fermer la fiche. Lien #lg=<court> d'un Telegram = ouvrir l'annonce ; #appartements = ouvrir l'espace.
window.addEventListener('popstate', () => { if (!(history.state && history.state.lg)) fermer(); });
function suivreLien() {
  const m = /^#lg=([0-9a-f]{8})/.exec(location.hash);
  if (!m && location.hash !== '#appartements') return;
  history.replaceState(null, '', location.pathname + location.search);
  CK.aller('logement');
  const a = m && A.find((x) => x.k === m[1]);
  if (a) ouvrir(a.id, visibles());
  else if (m) CK.flash('Cette annonce n’est plus en ligne');
}
window.addEventListener('hashchange', () => { if (!ouverte) suivreLien(); });

// Le résumé de l'onglet Aujourd'hui.
function resume() {
  const e = echeances()[0], t = tachesLogement().filter((x) => x.date && x.date <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)).length;
  if (!D) return '';
  const l = [CK.pluriel(A.filter((a) => neuve(a) && !a.al).length, 'nouvelle'), A.filter((a) => a.st === 'Favori').length + ' en favori', A.filter(aRelancer).length + ' à relancer', t + (t > 1 ? ' démarches' : ' démarche') + ' cette semaine'].filter((x) => !/^0 /.test(x));
  return '<section class="bloc ambre"><h3>Appartements <span class="sous">' + (e ? 'J-' + e.j + ', ' + esc(e.t.toLowerCase()) : '') + '</span></h3><p class="lg-resume">' + (l.length ? l.join(', ') + '.' : A.length + ' annonces à regarder.')
    + '</p><button class="btn plein" data-lg="aller">Ouvrir l’espace Appartements</button></section>';
}
window.LOGEMENT = { rendre: rendre, charger: () => charger().then(() => { if (D) suivreLien(); }), resume: resume };
if (CK.etat().pret) window.LOGEMENT.charger();   // app.js a fini avant que ce fichier arrive
})();
