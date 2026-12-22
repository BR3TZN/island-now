# Änderungen

## 1.6.0

- Fensterzustand und normale Fenstergröße werden beim Wiederöffnen aus dem Tray über Windows Forms wiederhergestellt. Eine nachlaufende Tray-Aktivierung setzt ein bereits sichtbares maximiertes Fenster nicht zurück. Der Fenstertest protokolliert die tatsächlich verwendeten Positionen.
- Neuer **Widget-Editor** mit frei platzierbaren Elementen: Albumcover, dynamischer Text, Fortschrittslinie, Fortschrittsring, Rechteck, Kreis, HTTPS-Bild und Symbol. Elemente ziehen, skalieren, drehen, ausrichten, duplizieren, sperren, ein-/ausblenden und in der Ebenenreihenfolge verschieben. Arbeitsflächengröße, Raster, Einrasten und Zoom sind einstellbar. Rückgängig/Wiederholen und Tastenkürzel erleichtern das Bearbeiten.
- Texte können Songtitel, Künstler, Album, verstrichene Zeit, Dauer, Restzeit, Musikquelle, Wiedergabestatus und den Namen eines durch Island Now zugeordneten Songwunsches anzeigen. Schrift, Größe, Stärke, Zeilenumbruch, Ausrichtung, Farben, Farbverläufe, Rahmen, Eckenradius, Deckkraft und Schatten lassen sich bearbeiten. Änderungen werden pro Profil automatisch gespeichert und über die bestehende OBS-URL angezeigt.
- Eigene Widgets als `.island-widget.json` exportieren und importieren. Die Datei enthält ausschließlich den Entwurf und seine Bildadressen. Anmeldung und persönliche Zugangsschlüssel werden nicht exportiert.
- Fünf neue fertige Designs und entsprechende Editor-Vorlagen: **Horizontale Bar**, **Dynamic Island**, **Notizzettel**, **Adaptive Karten** und **Fenster**. Das Notizblatt zeigt zusätzlich die letzten in der laufenden Browserquelle beobachteten Titel durchgestrichen. Es verwendet die lokal mitgelieferte, offen lizenzierte Schrift Caveat.
- Fortschrittslinien wahlweise **Gerade**, **Welle**, **Zickzack**, **Punkte** oder **Stufen**. Gilt auch für den Retro-Player; im Editor ist die Form pro Fortschrittselement einstellbar. Die Linien zeigen den Songfortschritt.
- Die Oberfläche zeigt die benötigte OBS-Größe passend zum Design beziehungsweise zur eigenen Arbeitsfläche. Für das größere Notizblatt und eigene Widgets die angezeigte Breite und Höhe in OBS übernehmen.
- Neue Browserprüfung für sämtliche Designs in drei Breiten, Ziehen und Größenänderung, Ebenensperren, dynamische Felder, Rückgängig/Wiederholen, Dateiexport, mobile Darstellung und Wiederherstellung im OBS-Widget nach App-Neustart.

## 1.5.0

- Quellenwahl unter **Widget → Musikquelle**: Spotify, YouTube / YouTube Music oder Automatisch. Automatisch bevorzugt Spotify während der Wiedergabe und übernimmt sonst einen laufenden YouTube-Titel. Gestaltung, Bewegungen, Cover-Akzente und OBS-URL bleiben gemeinsam nutzbar.
- Neue lokale Browsererweiterung für Chrome und Edge. Unter **Verbindungen → YouTube** herunterladen, entpackt hinzufügen und mit einem fünf Minuten gültigen Einmalcode verknüpfen. Sie überträgt Titel, Künstler beziehungsweise Kanal, Cover und Wiedergabestatus aus YouTube-Tabs auf demselben PC. Kein Google-API-Key erforderlich; es wird kein Audio übertragen. Twitch Song Requests verwenden weiterhin Spotify.
- Verknüpfungen bleiben nach einem App-Neustart erhalten. Herzschläge erneuern die Anzeige automatisch; geschlossene Tabs, Werbepausen und ausbleibende Meldungen lassen keine veralteten Titel stehen. Bei mehreren laufenden YouTube-Tabs wird der zuletzt gestartete Titel angezeigt.
- Der Windows-Start prüft bei jedem Start Node.js, die mitgelieferten WebView2-Dateien und die WebView2 Runtime. Das gilt auch beim ersten Start nach einem Update bestehender Installationen. Fehlt die Runtime, wird der offizielle Microsoft-Installer heruntergeladen, seine Signatur geprüft und die Runtime eingerichtet; anschließend öffnet sich das Programmfenster. Internet ist für fehlende Abhängigkeiten erforderlich.

## 1.4.5

- OBS-Kaltstartschutz: Die Widget-Seite und ihre Gestaltung werden beim ersten Laden lokal im OBS-Browser gespeichert. Startet OBS nach einem PC-Neustart vor Island Now, kann die bestehende Quelle dadurch trotzdem laden und wartet transparent, bis die Anwendung erreichbar ist. Danach erscheint der aktuelle Song automatisch.
- Nach diesem Update die Browserquelle einmal bei laufendem Island Now neu laden, damit der Startschutz eingerichtet wird. Die OBS-URL bleibt gleich. Island Now muss weiterhin gestartet werden; dieses Update aktiviert keinen Windows-Autostart.
- Neuer Browser-Integrationstest: Browser vollständig beenden, Backend ausschalten, Browser mit gespeichertem Profil erneut starten und erst danach das Backend mit einem anderen Song starten.

## 1.4.4

- Das OBS-Widget nimmt seine Abfragen nach dem Wiederherstellen der Browserquelle und nach Sichtbarkeitswechseln automatisch wieder auf. Der aktuelle Song wird auch im Modus „Bei Songwechsel“ erneut eingeblendet, ohne Spotify neu zu starten.
- Verbindungsfehler, vorübergehende HTTP-Fehler und hängende Anfragen werden automatisch erneut versucht. Veraltete Antworten können die wiederhergestellte Anzeige nicht überschreiben; Spotify-Wartezeiten bleiben berücksichtigt.

## 1.4.3

- Unter **Song Requests → Chat** lässt sich die Erfolgsnachricht im Twitch-Chat pro Spotify-Profil ausschalten. Warteschlange, Verlauf und Abwicklung des Twitch-Rewards funktionieren weiter. Die Nachrichtenvorlage bleibt gespeichert.

## 1.4.2

- Song Requests suchen auch nach dem Titel allein, beispielsweise `Levels`. Titel und Interpret werden nach Übereinstimmung ausgewertet. Gleich passende Titel werden nach Spotify-Beliebtheit ausgewählt, sofern der Wert verfügbar ist. Sonst gilt die Reihenfolge der Spotify-Treffer.
- Erfolgreiche Spotify-Antworten mit HTTP 200 werden wie HTTP 204 als eingereiht bestätigt. Bei einem tatsächlichen Verbindungsfehler wird der Wunsch weiterhin nicht automatisch ein zweites Mal eingereiht.

## 1.4.1

- Beim Öffnen aus dem Tray erscheint das Windows-Fenster wieder an seiner vorherigen Position und in seiner bisherigen Größe. Ein maximiertes Fenster bleibt maximiert. Falls der ursprüngliche Bildschirm nicht mehr verfügbar ist, erscheint das Fenster auf einem angeschlossenen Bildschirm.
- Neuer Widget-Stil **WoW-Questlog**: Pergament, Bronzerahmen, rotes Questzeichen und der Songfortschritt als EP-Leiste. Unter **Widget → Dein Look** auswählbar.

## 1.4.0

- Eigene Ansichten für Widget, Song Requests, Verbindungen und Einstellungen. Song Requests hat Tabs für Einrichtung, Chat und Verlauf, mit sichtbarem Annahmestatus, Chatvorschau und getrenntem Speichern von Reward und Nachricht.
- Island Now öffnet unter Windows ein eigenes Fenster. Minimieren blendet es ins Tray aus. „X“ beendet die App standardmäßig; unter Einstellungen → Windows-Fenster lässt sich dafür auch der Tray wählen. Spotify-Anmeldungen öffnen weiter den Standardbrowser.
- Cover-Akzente leuchten kräftiger. Aktive Tabs, Hauptaktionen, Schalter und Statusanzeigen sind deutlicher erkennbar.

## 1.3.0

- Optionale Twitch Song Requests pro Spotify-Profil. Der Schalter ist nach dem Update aus. Bestehende Rewards können weiterhin von Streamer.bot verarbeitet werden.
- Aktiven Channel Reward mit Texteingabe auswählen oder direkt mit Name und Punktekosten erstellen. Twitch-Anmeldung per Gerätecode ohne Client-Secret.
- Suchtexte wie `Avicii Levels` und `Levels Avicii`, `Songtitel - Interpret` sowie direkte Spotify-Track-Links werden in die Warteschlange des aktiven Spotify-Geräts eingereiht. Die Wiedergabefreigabe wird separat erteilt.
- Die Chatbestätigung lässt sich mit `{titel}`, `{interpret}` und `{user}` anpassen. Der lokale Verlauf zeigt Ergebnis und Fehler jeder verarbeiteten Einlösung.
- Bei von der verbundenen Twitch-App verwalteten Rewards werden erfolgreiche Einlösungen bestätigt und eindeutig fehlgeschlagene Einlösungen erstattet. Doppelt zugestellte Ereignisse werden übersprungen.

## 1.2.3

- Der bisherige LINAMP-Look heißt jetzt „Winamp Classic“ und übernimmt die festen Proportionen des klassischen Players: 275 × 116 Pixel, dunkler Rahmen, goldene Titelzeilen, silberne Tasten und grünes Display.
- Echte Pixel-Schrift und Segment-Ziffern statt moderner Systemschriften. Titel, Interpret, Laufzeit und Fortschrittsregler zeigen die aktuellen Spotify-Daten; lange Titel laufen durch das Display.
- Kein Albumcover im klassischen Player-Fenster. Die vorhandene Cover-Farboption sowie Ein-/Ausblendungen und Titelübergänge bleiben nutzbar.
- Pegelbalken und Bedientasten bleiben dekorativ. Nicht verfügbare Audio-Bitrate und Abtastrate werden als „--“ dargestellt.
- Bestehende LINAMP-Profile und OBS-Links verwenden den neuen Look automatisch.

## 1.2.2

- Neuer LINAMP-Look nach der Retro-Player-Vorlage: blaues Gehäuse, silberne Leisten, grünes Display, laufende Zeit und dekorative Pegelbalken. Direkt neben den bisherigen Designs auswählbar, mit Cover-Farben und den vorhandenen weichen Übergängen.
- Windows prüft beim Start auf eine vorhandene, kompatible Node.js-Version ab 22.
- Fehlt Node oder ist es zu alt, wird die offizielle Node.js-LTS-Laufzeit automatisch im Island-Now-Ordner eingerichtet: ohne Administratorrechte und ohne Änderung der Windows-PATH-Einstellung.
- Ein kleines Fenster zeigt den Download-Fortschritt und erlaubt den Abbruch. SHA-256-Prüfsummen sichern ZIP und EXE vor der Verwendung ab.
- Die private Laufzeit wird bei weiteren Starts wiederverwendet und bleibt bei App-Updates erhalten. Spotify-Anmeldung, Einstellungen und OBS-Links bleiben bestehen.

## 1.2.1

- Neutrale dunkle Bedienoberfläche als Standard statt durchgehendem Grünstich.
- Auswahl „Oberfläche → Cover-Farben“: Akzente und dezente Flächentönung folgen dem Albumcover des aktiven Spotify-Profils.
- Weicher Farbwechsel, neutraler Fallback ohne Cover und lokal gespeicherte Auswahl unabhängig von den Widget-Farben.

## 1.2.0

- Neue GitHub-Update-Oberfläche mit Versionsprüfung, Release-Informationen und bestätigter Installation unter Windows.
- ZIP-Prüfsumme, Dateimanifest, Schutz vor unsicheren Dateipfaden und Sicherung der ersetzten Programmdateien.
- Neustart über die Tray-Anwendung; bestehende Anmeldung, Profile und OBS-Links bleiben im Datenordner.
- Automatische Windows-Pakete einschließlich fertiger Tray-EXE und SHA-256-Datei über GitHub Actions.
- Quellcode enthält keine persönlichen Spotify-Zugangsdaten.

## 1.1.0

- Fünf Designs: Island, Studio, Compact, Cyberpunk und Forza.
- Akzentfarben aus Albumcovern, maskierte Client-ID und konfigurierbare Animationen.
- Windows-Tray mit Menü und lokalem Start.
