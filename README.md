# Verbrauch

App zum Erfassen von Strom, Gas, Wasser und E-Auto-Ladung: Ablesungen, Verträge mit eigenem Abrechnungszeitraum, Vergleich mit dem Vorjahr, geschätzte Nach- oder Rückzahlung.

Alle Eingaben bleiben im Browser des Geräts. Die App hat keinen Server und sendet keine Daten. In diesem Repository liegt nur der Programmcode, **bitte keine Backups oder Startdaten hochladen**.

## Aufs iPhone

1. Adresse der App in Safari öffnen
2. Teilen, dann „Zum Home-Bildschirm“
3. App über das neue Symbol starten und unter „Mehr“ ein Backup einspielen

## Ändern

`rechnen.js` rechnet, `app.js` ist die Oberfläche, `sw.js` macht die App offline nutzbar. Nach jeder Änderung die Nummer in `sw.js` (`verbrauch-1`) erhöhen, sonst zeigt das Handy weiter die alte Version.
