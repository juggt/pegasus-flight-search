# Pegasus Flight Search

Automatisierte Flugsuche auf [flypgs.com](https://www.flypgs.com) via Playwright.

## Was macht das Script?

Durchsucht alle Kombinations von deutschen Abflughäfen nach Moskau (SVO, DME, VKO) für einen definierten Zeitraum und speichert die Ergebnisse als CSV und JSON.

## Konfiguration

Am Anfang von `pegasus-search.mjs` anpassen:

```js
const GERMAN_AIRPORTS = ['BER', 'MUC', 'FRA', 'DUS', 'HAM', 'STR', 'CGN', 'NUE', 'HAJ', 'BRE', 'DTM', 'LEJ'];
const MOSCOW_AIRPORTS = ['SVO', 'DME', 'VKO'];
const ADULTS = 3;
const CHILDREN = 1;
const MIN_STAY = 13;  // Mindestaufenthalt in Tagen
const MAX_STAY = 18;  // Maximalaufenthalt in Tagen
```

## Installation

```bash
npm install
npx playwright install chromium
```

## Ausführen

```bash
npm run search
```

## Hinweise

- Pegasus nutzt Akamai WAF + reCAPTCHA — der headless Browser kann geblockt werden
- Cookie-Banner sitzt im Shadow DOM von `efilli-layout-dynamic` und wird automatisch geklickt
- Ergebnisse werden zwischengespeichert nach jedem Airport in `pegasus-results.json`
- Finale Ausgabe als `pegasus-results.csv`
- Bei Bot-Detection: Playwright mit `headless: false` und manuellem Cookie-Klick verwenden

## Ausgabe

`pegasus-results.csv`:
```
Abflughafen,Moskau Airport,Abflugdatum,Rückflugdatum,Aufenthalt (Tage),Preis,URL
BER,SVO,2026-06-29,2026-07-12,13,"€ 1.234,00","https://..."
```
