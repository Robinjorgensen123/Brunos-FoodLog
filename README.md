# Brunos matlogg

En hunddagbok för att registrera måltider, godis och ben, avföring, sådant
hunden hittar ute samt beteenden. Hundprofilen innehåller namn, födelsedatum,
ras, vikt och valfri bild. Uppgifterna och bilden kan ändras efter
registrering. HEIC- och HEIF-bilder från iPhone konverteras automatiskt till
JPEG vid uppladdning. Loggar sparas per hund i Supabase. Statistiken kan visa
de senaste 30, 90 eller 365 dagarna samt alla loggar. I läget alla loggar visas
även avvikande bajs och loggade magbesvär grupperade efter svenska årstider.

Navigeringen skiljer på dagboken och den enklare statistiksidan. Den visar
fördelning av avföringens konsistens och automatiskt jämför hur ofta en viss
mat, ett godis, intag ute eller beteende följs av lös/vattnig avföring inom 48
timmar eller ett loggat magbesvär. Dagboken flaggar automatiskt möjliga
samband när datan räcker; utan jämförelsegrupp visas en preliminär signal vid
upprepade besvär efter samma händelse. Resultaten är ledtrådar, inte diagnos
eller bevis på orsakssamband.

På statistiksidan går det att slå på en förhandsvisning med exempeldata. Den
visas bara lokalt och sparas inte i databasen.

Måltider och godis kan sparas med märke och förpackningsbild. Tidigare
registrerade produkter finns som snabbknappar som fyller i formuläret med
produktens senast använda mängd. Granska uppgifterna och spara loggen när de
stämmer. Enskilda loggar kan tas bort från dagboken efter bekräftelse.

## Kom igång

1. Skapa `.env` med `VITE_SUPABASE_URL` och `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Kör SQL-migreringarna i `supabase/migrations/` i datumordning i Supabase.
3. Installera beroenden med `npm install` och starta lokalt med `npm run dev`.

## Lägg till på iPhone

Publicera appen på en HTTPS-adress. Öppna adressen i Safari på iPhone, tryck på
**Dela** och välj **Lägg till på hemskärmen**. Om alternativet **Öppna som
webbapp** visas kan det aktiveras innan du trycker på **Lägg till**.

Ikonen och appnamnet visas på hemskärmen. Appen är fortfarande en webbsida och
behöver internetanslutning för att hämta och spara loggar.
