# Resa hemifrån

Visar när det är dags att gå hemifrån för att hinna till skolan med SL i tid.

## Använda appen

Öppna **Dags att gå** i Home Assistants sidomeny, på datorn eller i Home Assistant-appen på telefonen. Alla med ett konto i Home Assistant ser panelen, inte bara administratörer.

Hållplatser, tid till och från hållplatserna, marginal, max antal byten och skolstart per veckodag ställs in i appen under kugghjulet. Inställningarna sparas i Home Assistant och delas av alla som använder appen. De följer med i Home Assistants backuper.

## Inställningar för tillägget

**Tillåt direktåtkomst** (`allow_direct_access`): av som standard. Då når man bara appen via sidomenyn, inloggad i Home Assistant.

Vill du kunna öppna appen direkt i Safari, till exempel för en egen ikon på hemskärmen:

1. Slå på **Tillåt direktåtkomst** under Konfiguration.
2. Fyll i en port (till exempel 8080) under Nätverk.
3. Starta om tillägget och öppna `http://<home-assistant-adress>:8080`.

Observera att vem som helst i hemnätverket då kan öppna appen och ändra inställningarna, utan inloggning.
