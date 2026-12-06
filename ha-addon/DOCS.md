# Resa hemifrån

Visar när det är dags att gå hemifrån för att hinna till skolan med SL i tid.

## Använda appen

Öppna **Dags att gå** i Home Assistants sidomeny, på datorn eller i Home Assistant-appen på telefonen. Alla med ett konto i Home Assistant ser panelen, inte bara administratörer.

Hållplatser, tid till och från hållplatserna, marginal, max antal byten och skolstart per veckodag ställs in i appen under kugghjulet. Inställningarna sparas i Home Assistant och delas av alla som använder appen. De följer med i Home Assistants backuper.

## Sensorer

Tillägget räknar ut samma sak som appen och skickar det till Home Assistant, så att det går att använda i automationer och på instrumentpanelen:

| Entitet | Värde |
| --- | --- |
| `sensor.dags_att_ga` | Tidpunkten då man ska gå hemifrån inför nästa skolstart. Attribut: `minutes_left`, `departure` (avgång från hållplatsen), `arrival_at_school`, `school_start`, `lines`, `changes`. |
| `binary_sensor.dags_att_ga_nu` | På de sista minuterna innan det är dags att gå (5 minuter som standard, ändras med **Minuter före**). |

Sensorerna uppdateras varje minut de tre sista timmarna före skolstart och var 15:e minut annars, med SL:s realtidsdata. Om något går fel (till exempel att SL inte svarar eller att hållplatser saknas) blir `sensor.dags_att_ga` `unknown` och attributet `reason` säger varför.

Sensorerna skapas via Home Assistants API och har därför inget unikt id: de går inte att byta namn på i gränssnittet, och efter en omstart av Home Assistant tar det upp till några minuter innan de är tillbaka.

### Exempel: notis när det är dags att gå

```yaml
alias: Dags att gå till skolan
triggers:
  - trigger: state
    entity_id: binary_sensor.dags_att_ga_nu
    to: "on"
actions:
  - action: notify.notify
    data:
      title: Dags att gå!
      message: >-
        Gå om {{ state_attr('sensor.dags_att_ga', 'minutes_left') }} min,
        {{ state_attr('sensor.dags_att_ga', 'lines') | join(', ') }}
        går {{ as_timestamp(state_attr('sensor.dags_att_ga', 'departure')) | timestamp_custom('%H:%M') }}.
```

Byt `notify.notify` mot er egen notistjänst, till exempel `notify.mobile_app_<telefon>`.

## Inställningar för tillägget

**Skicka sensorer till Home Assistant** (`publish_sensors`): på som standard. Stäng av om du inte vill ha sensorerna.

**Minuter före** (`lead_minutes`): hur många minuter innan det är dags att gå som `binary_sensor.dags_att_ga_nu` slås på. Standard 5.


**Tillåt direktåtkomst** (`allow_direct_access`): av som standard. Då når man bara appen via sidomenyn, inloggad i Home Assistant.

Vill du kunna öppna appen direkt i Safari, till exempel för en egen ikon på hemskärmen:

1. Slå på **Tillåt direktåtkomst** under Konfiguration.
2. Fyll i en port (till exempel 8080) under Nätverk.
3. Starta om tillägget och öppna `http://<home-assistant-adress>:8080`.

Observera att vem som helst i hemnätverket då kan öppna appen och ändra inställningarna, utan inloggning.
