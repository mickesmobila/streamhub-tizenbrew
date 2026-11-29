/* StreamHub TizenBrew-modul: appen sköter själv TV-läge och fjärrkontroll.
 * Flaggan talar om för StreamHub att TV:ns app-starttjänst (service.js) finns. */
(function () {
  try {
    window.__STREAMHUB_TIZENBREW__ = true;
  } catch (e) {}
})();
