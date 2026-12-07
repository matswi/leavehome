# Resa hemifrån

Visar när det är dags att gå hemifrån för att hinna till skolan med SL i tid.

## Använda appen

Öppna **Dags att gå** i Home Assistants sidomeny, på datorn eller i Home Assistant-appen på telefonen. Alla med ett konto i Home Assistant ser panelen, inte bara administratörer.

Hållplatser, tid till och från hållplatserna, marginal, max antal byten, minsta tid för varje byte och skolstart per veckodag ställs in i appen under kugghjulet. Inställningarna sparas i Home Assistant och delas av alla som använder appen. De följer med i Home Assistants backuper.

Med en minsta tid för varje byte söker appen först fram rutten och sedan varje delsträcka för sig, bakifrån. Sista delsträckan ska vara framme i tid till skolan och varje tidigare delsträcka minst så många minuter före nästa avgång. Det blir några fler anrop till SL.

## Sensorer

Tillägget räknar ut samma sak som appen och skickar det till Home Assistant, så att det går att använda i automationer och på instrumentpanelen:

| Entitet | Värde |
| --- | --- |
| `sensor.time_to_leave` | Tidpunkten då man ska gå hemifrån inför nästa skolstart. Attribut: `leave_time` (t.ex. "07:40"), `leave_day` ("måndag"), `departure_time`, `arrival_time`, `summary`, `minutes_left`, `lines`, `changes`, `change_minutes` (minuter för varje byte), samt `departure`, `arrival_at_school` och `school_start` som fullständiga tidpunkter. |
| `binary_sensor.time_to_leave_now` | På de sista minuterna innan det är dags att gå (5 minuter som standard, ändras med **Minuter före**). |

Sensorerna uppdateras varje minut de tre sista timmarna före skolstart och var 15:e minut annars, med SL:s realtidsdata. Om något går fel (till exempel att SL inte svarar eller att hållplatser saknas) blir `sensor.time_to_leave` `unknown` och attributet `reason` säger varför.

Sensorerna skapas via Home Assistants API och har därför inget unikt id: de går inte att byta namn på i gränssnittet, och efter en omstart av Home Assistant tar det upp till några minuter innan de är tillbaka.

### Kort som visar klockslaget

En sensor med tidpunkt visas som "om 13 timmar" i de flesta kort. Använd attributen för att visa klockslaget i stället.

Ett tile-kort som visar till exempel "07:40":

```yaml
type: tile
entity: sensor.time_to_leave
state_content: leave_time
```

Med `state_content: summary` visas "måndag 07:40, Buss 4 07:45".

Ett markdown-kort med hela resan:

```yaml
type: markdown
content: >-
  {% set s = 'sensor.time_to_leave' %}
  {% if state_attr(s, 'leave_time') %}
  ## Gå {{ state_attr(s, 'leave_day') }} {{ state_attr(s, 'leave_time') }}
  {{ state_attr(s, 'lines') | join(', ') }} går {{ state_attr(s, 'departure_time') }},
  framme vid skolan {{ state_attr(s, 'arrival_time') }}.
  {% else %}
  {{ state_attr(s, 'reason') }}
  {% endif %}
```

### Exempel: notis när det är dags att gå

```yaml
alias: Dags att gå till skolan
triggers:
  - trigger: state
    entity_id: binary_sensor.time_to_leave_now
    to: "on"
actions:
  - action: notify.notify
    data:
      title: Dags att gå!
      message: >-
        Gå om {{ state_attr('sensor.time_to_leave', 'minutes_left') }} min,
        {{ state_attr('sensor.time_to_leave', 'lines') | join(', ') }}
        går {{ state_attr('sensor.time_to_leave', 'departure_time') }}.
```

Byt `notify.notify` mot er egen notistjänst, till exempel `notify.mobile_app_<telefon>`.

## Inställningar för tillägget

**Skicka sensorer till Home Assistant** (`publish_sensors`): på som standard. Stäng av om du inte vill ha sensorerna.

**Minuter före** (`lead_minutes`): hur många minuter innan det är dags att gå som `binary_sensor.time_to_leave_now` slås på. Standard 5.


**Tillåt direktåtkomst** (`allow_direct_access`): av som standard. Då når man bara appen via sidomenyn, inloggad i Home Assistant.

Vill du kunna öppna appen direkt i Safari, till exempel för en egen ikon på hemskärmen:

1. Slå på **Tillåt direktåtkomst** under Konfiguration.
2. Fyll i en port (till exempel 8080) under Nätverk.
3. Starta om tillägget och öppna `http://<home-assistant-adress>:8080`.

Observera att vem som helst i hemnätverket då kan öppna appen och ändra inställningarna, utan inloggning.
