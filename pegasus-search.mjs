/**
 * Pegasus Airlines Flugsuche
 * DE → Moskau (alle Airports), 29.06–06.08.2026, Aufenthalt 13-18 Tage
 * 3 Erwachsene + 1 Kind, Economy
 */
import { chromium } from 'playwright';
import { writeFileSync } from 'fs';

const GERMAN_AIRPORTS = ['BER', 'MUC', 'FRA', 'DUS', 'HAM', 'STR', 'CGN', 'NUE', 'HAJ', 'BRE', 'DTM', 'LEJ'];
const MOSCOW_AIRPORTS = ['SVO', 'DME', 'VKO'];
const ADULTS = 3;
const CHILDREN = 1;
const MIN_STAY = 13;
const MAX_STAY = 18;

function getOutboundDates() {
  const dates = [];
  const start = new Date('2026-06-29');
  const end = new Date('2026-07-24');
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(d.toISOString().split('T')[0]);
  }
  return dates;
}

function getReturnDates(outbound) {
  const dates = [];
  const out = new Date(outbound);
  for (let stay = MIN_STAY; stay <= MAX_STAY; stay++) {
    const ret = new Date(out);
    ret.setDate(ret.getDate() + stay);
    const retStr = ret.toISOString().split('T')[0];
    if (retStr <= '2026-08-06') dates.push(retStr);
  }
  return dates;
}

async function acceptCookies(page) {
  // Versuche über alle Frames den Cookie-Button zu finden
  try {
    for (const frame of page.frames()) {
      const btn = frame.locator('button:has-text("Alle Cookies zulassen")');
      const count = await btn.count();
      if (count > 0) {
        await btn.first().click({ timeout: 3000 });
        console.log('Cookies akzeptiert via frame');
        await page.waitForTimeout(1000);
        return;
      }
    }
  } catch {}

  // Fallback: direkt über JS in allen Frames
  try {
    await page.evaluate(() => {
      for (const frame of document.querySelectorAll('iframe')) {
        try {
          const doc = frame.contentDocument;
          if (!doc) continue;
          const btns = doc.querySelectorAll('button');
          for (const btn of btns) {
            if (btn.textContent.includes('Alle Cookies') || btn.textContent.includes('zulassen')) {
              btn.click();
              return;
            }
          }
        } catch {}
      }
    });
  } catch {}
}

(async () => {
  const browser = await chromium.launch({
    channel: undefined, // use bundled chromium
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--js-flags=--harmony']
  });

  const context = await browser.newContext({
    locale: 'de-DE',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 }
  });

  const page = await context.newPage();

  // Cookies einmalig akzeptieren auf der Hauptseite
  console.log('Öffne Pegasus...');
  await page.goto('https://web.flypgs.com/flexible-search?language=DE&adultCount=3&childCount=1&arrivalPort=SVO&departurePort=BER&currency=EUR&departureDate=2026-06-29&returnDate=2026-07-12', {
    waitUntil: 'domcontentloaded', timeout: 30000
  });
  await page.waitForTimeout(4000);
  await acceptCookies(page);
  await page.waitForTimeout(2000);

  const results = [];
  const outboundDates = getOutboundDates();
  let totalChecked = 0;
  const totalCombinations = GERMAN_AIRPORTS.length * outboundDates.length * MAX_STAY;

  console.log(`Starte: ${GERMAN_AIRPORTS.length} Airports × ${outboundDates.length} Daten × bis zu 6 Rückflüge = ~${totalCombinations} Kombinationen\n`);

  for (const dep of GERMAN_AIRPORTS) {
    for (const arr of MOSCOW_AIRPORTS) {
      for (const outbound of outboundDates) {
        const retDates = getReturnDates(outbound);
        if (retDates.length === 0) continue;

        // Verwende flexible-search mit dem ersten Rückflugdatum, dann prüfe den Kalender
        const url = `https://web.flypgs.com/flexible-search?language=DE&adultCount=${ADULTS}&childCount=${CHILDREN}&infantCount=0&soldierCount=0&arrivalPort=${arr}&departurePort=${dep}&currency=EUR&dateOption=1&departureDate=${outbound}&returnDate=${retDates[0]}`;

        process.stdout.write(`${dep}→${arr} ${outbound}: `);
        totalChecked++;

        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
          await page.waitForTimeout(5000);

          // Cookie Banner weg falls nötig
          await acceptCookies(page);

          // Warte auf Preisanzeige
          try {
            await page.waitForSelector('[class*="price"], [class*="Price"], [class*="total"], .amount', { timeout: 8000 });
          } catch {}

          // Preise aus der Seite holen
          const pageData = await page.evaluate(() => {
            const body = document.body.innerText;

            // Prüfe auf "keine Flüge" Meldungen
            if (/keine flüge|no flights|uçuş bulunamadı|leider kein|nicht verfügbar/i.test(body)) {
              return { available: false, reason: 'no-flights-text' };
            }

            // Alle Euro-Beträge per exec-Loop (kein matchAll)
            var euroRegex = /(\d{3,4})[,.](\d{2})\s*€|€\s*(\d{3,4})[,.](\d{2})/g;
            var prices = [];
            var em;
            while ((em = euroRegex.exec(body)) !== null) {
              prices.push(em[0]);
            }

            return {
              available: prices.length > 0,
              prices: prices.slice(0, 5),
              rawSnippet: body.slice(0, 300)
            };
          });

          if (pageData.available && pageData.prices?.length > 0) {
            console.log(`✓ ${pageData.prices.join(' | ')}`);
            for (const ret of retDates) {
              const stay = Math.round((new Date(ret) - new Date(outbound)) / 86400000);
              results.push({
                dep, arr, outbound, ret,
                stay,
                price: pageData.prices[0],
                allPrices: pageData.prices.join(' | '),
                url
              });
            }
          } else {
            console.log('kein Flug');
          }

        } catch (e) {
          console.log(`Fehler: ${e.message.slice(0, 60)}`);
        }

        await page.waitForTimeout(1200);
      }
    }

    // Zwischenspeichern nach jedem Airport
    writeFileSync('/home/openclaw/ws/pegasus-results.json', JSON.stringify(results, null, 2));
    const csv = buildCsv(results);
    writeFileSync('/home/openclaw/ws/pegasus-results.csv', csv);
    console.log(`\n=== ${dep} fertig. Bisher ${results.length} Treffer (${totalChecked} geprüft) ===\n`);
  }

  const csv = buildCsv(results);
  writeFileSync('/home/openclaw/ws/pegasus-results.csv', csv);
  console.log(`\n✅ Fertig! ${results.length} Kombinationen in pegasus-results.csv`);

  await browser.close();
})();

function buildCsv(results) {
  const header = 'Abflughafen,Moskau Airport,Abflugdatum,Rückflugdatum,Aufenthalt (Tage),Preis,URL';
  const rows = results.map(r =>
    `${r.dep},${r.arr},${r.outbound},${r.ret},${r.stay},"${r.price}","${r.url}"`
  );
  return [header, ...rows].join('\n');
}
