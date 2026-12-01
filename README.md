# StreamHub för TizenBrew

Öppnar https://mystreamhub.lovable.app/?tv=1 i TV-läge. Inget installeras på TV:n utöver TizenBrew; uppdateringar av StreamHub syns direkt.

`service.js` (version 1.3.0) låter StreamHub öppna de streamingappar som redan är installerade på TV:n (t.ex. Netflix) i stället för webbplatsen. Den startar appen via Samsungs egen appstartare med kända app-ID:n, sedan via Tizens app-ID och sist via appens namn. Den tar bara emot förfrågningar från StreamHub. Saknas appen öppnas webbplatsen som förut.

När du avslutar appen (t.ex. Tillbaka på Netflix startsida → Avsluta) öppnar tjänsten StreamHub igen och visar startsidan. Trycker du bara på Home eller byter till en annan app händer ingenting. Ställ gärna in StreamHub som modul som startas automatiskt i TizenBrew, så öppnas StreamHub även om TV:n hunnit stänga TizenBrew.

1. Skapa ett **publikt** GitHub-repo, t.ex. `streamhub-tizenbrew`.
2. Ladda upp `package.json`, `mod.js` och `service.js` i repots rot.
3. På TV:n: öppna TizenBrew → modulhanteraren → lägg till GitHub-modul → skriv `ditt-namn/streamhub-tizenbrew` (äldre versioner: `gh/ditt-namn/streamhub-tizenbrew`).
4. Starta StreamHub från TizenBrews lista.

Uppdaterar du ett befintligt repo: ersätt alla tre filerna, ta bort och lägg till modulen igen i TizenBrew och starta om TV:n (håll strömknappen tills Samsung-loggan visas). TizenBrew hämtar filerna via jsDelivr, som kan visa den gamla versionen i upp till ett dygn.

Töm jsDelivr-cachen direkt efter uppladdningen genom att öppna dessa adresser i en webbläsare (byt namn och repo):

- `https://purge.jsdelivr.net/gh/ditt-namn/streamhub-tizenbrew/package.json`
- `https://purge.jsdelivr.net/gh/ditt-namn/streamhub-tizenbrew/service.js`
- `https://purge.jsdelivr.net/gh/ditt-namn/streamhub-tizenbrew/mod.js`

Kontrollera sedan på TV:n: TizenBrews lista ska visa **StreamHub (1.3.0)**, och i StreamHub under **Inställningar → Enheter → Testa öppning av Netflix-appen** ska det stå att appen hittades.
