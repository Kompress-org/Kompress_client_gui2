# ============================================================================
# Slovak (sk) locale. Keys must stay identical to locales/en/main.ftl.
history-row-number = Riadok č. { $id }
role-reason-outranks-you = má vyššie oprávnenia než vy
role-reason-built-in = vstavaná
role-reason-still-assigned = stále priradená
steel-document-not-open = Dokument nie je otvorený: { $uri }
steel-full-document-change-required = Vyžaduje sa zmena celého obsahu dokumentu.
steel-language-server-not-initialized = Jazykový server Steel nie je inicializovaný.
steel-language-server-shutting-down = Jazykový server Steel sa vypína.
steel-method-not-found = Metóda sa nenašla: { $method }
record-archived-read-only = Archivované verzie sú iba na čítanie.
permission-choose-subject = Vyberte rolu alebo používateľa s aktuálnou rolou, ktorého prístup chcete skontrolovať.
permission-choose-action = Vyberte akciu, ktorej prístup chcete skontrolovať.
permission-unsupported-action-explanation = Náhľad oprávnení túto akciu nepodporuje.
permission-unsupported-action = Nedostupné — nepodporovaná akcia
permission-incomplete-details = Server neposkytol úplné podrobnosti o oprávneniach.
permission-no-objects-explanation = Server pre tento subjekt neposkytol žiadne objekty, ktoré možno skontrolovať.
permission-no-objects = Nedostupné — žiadne kontrolovateľné objekty
permission-choose-object = Vyberte objekt, ktorého prístup chcete skontrolovať.
permission-object-unavailable = Tento objekt nemožno skontrolovať ani k nemu udeliť prístup.
command-palette-title = Paleta príkazov
command-palette-description = Vyhľadajte príkaz, ktorý chcete spustiť…
theme-preview = Náhľad motívu { $theme }
admin-shared-global = Zdieľané (globálne)
validation-minimum = Minimum
validation-maximum = Maximum
validation-warning-threshold = Hranica upozornenia
logic-dependencies-for = Závislosti pre { $column }
recent-record-retry-current = Znova načítať aktuálny záznam { $id } v { $profile } { $table }
recent-record-retry-archived = Znova načítať archivovanú verziu { $version } záznamu { $id } v { $profile } { $table }
recent-record-open-current = Otvoriť aktuálny záznam { $id } v { $profile } { $table }
recent-record-open-archived = Otvoriť archivovanú verziu { $version } záznamu { $id } v { $profile } { $table }
record-changed-after-load = Tento záznam sa po načítaní zmenil.
record-field-details = Typ: { $type }{ $link }{ $auto }{ $validated }
record-field-auto-suffix = { " [automatické]" }
record-field-validated-suffix = { " · overované" }
record-view-label = Zobrazenie záznamu
steel-diagnostic-summary = { $errors ->
    [one] Jedna chyba
    [few] { $errors } chyby
   *[other] { $errors } chýb
  }, { $warnings ->
    [one] jedno upozornenie
    [few] { $warnings } upozornenia
   *[other] { $warnings } upozornení
  }.
design-type-table-to-confirm = Potvrďte zadaním { $table }
table-editable = Upraviteľná
table-physical-structure = Fyzická štruktúra
table-profile-metadata = Metadáta profilu
table-actions-for = Akcie pre { $table }
table-loading-setup = Načítava sa platné nastavenie pre { $table }
table-navigation-metadata-state = Metadáta navigácie: { $state }
rates-never-ran = Ešte neprebehol
rates-behind = Neaktuálne
rates-current = Aktuálne
rates-current-explanation = Kurzy sú aktuálne.
rates-no-successful-import = Zatiaľ nebol zaznamenaný žiadny úspešný import.
rates-days-behind = { $days ->
    [one] Oneskorenie jeden deň.
    [few] Oneskorenie { $days } dni.
   *[other] Oneskorenie { $days } dní.
  }
rates-import-running-next = Import prebieha; ďalší je naplánovaný na { $time }{ $suffix }
rates-import-idle-next = Import je nečinný; ďalší je naplánovaný na { $time }{ $suffix }
rates-relative-suffix = { " (" }{ $relative }).
rates-import-running = Import prebieha.
rates-import-idle = Import je nečinný.
rates-postable-through = transakcie { $transactions }, výpisy { $statements }
rates-no-conversion = Pre túto hodnotu nie je zaznamenaný žiadny prepočet.
common-roles = roly
common-users = používatelia
common-list-and = { " a " }
permissions-catalog-refresh-failed = Katalóg { $catalogues } sa nepodarilo obnoviť. Naďalej sa zobrazujú predtým načítané údaje.
common-unknown = Neznáme
import-completed-summary = Importovaných riadkov: { $rows } do { $profile }{ $tables }.
steel-validation-notice = Diagnostika editora je iba informatívna. Pre syntax Steel, prepojenia schémy, typy stĺpcov, závislosti a uloženie je rozhodujúci server.
steel-table-via-anchor = tabuľka cez väzbu
steel-table-column-via-anchor = tabuľka.stĺpec cez väzbu
steel-aggregate-expects = { $aggregate } očakáva { $expected }.
steel-aggregate-requires-anchor = { $aggregate } vyžaduje klauzulu väzby via.
steel-form-needs-operator = Formulár Steel potrebuje za „(“ operátor alebo názov formulára.
steel-first-item-must-be-operator = Prvá položka formulára Steel musí byť operátor alebo názov formulára.
steel-form-expects = { $form } očakáva { $expected }.
steel-get-column-arguments = steel_get_column očakáva presne dva textové argumenty: tabuľku a stĺpec.
steel-arity-condition-branches = podmienku, výraz pre pravdivú vetvu a výraz pre nepravdivú vetvu
steel-arity-one-argument = jeden argument
steel-arity-two-arguments = dva argumenty
steel-arity-name-value = názov a hodnotu
steel-arity-bindings-expression = väzby alebo parametre nasledované výrazom
steel-enter-expression = Zadajte výraz Steel.
steel-script-must-start-with-list = Uložený skript Steel musí začínať znakom „(“.
steel-unterminated-comment = Blokový komentár nie je ukončený znakmi |#.
steel-unterminated-string = Textový reťazec nie je ukončený pred koncom riadka.
steel-unexpected-token = Neočakávaný token „{ $token }“.
steel-missing-close-token = Pre „{ $open }“ chýba ukončovací token „{ $close }“.
steel-one-top-level-expression = V každom skripte použite jeden výraz najvyššej úrovne.
steel-current-table-column = Aktuálny stĺpec tabuľky
steel-current-table-column-type = Aktuálny stĺpec tabuľky · { $type }
# Only the values (right of "=") are translated.
# ============================================================================

# --- Spoločné / zdieľané slová ---------------------------------------------
common-cancel = Zrušiť
common-no = Nie
common-remove = Odstrániť
common-yes = Áno

# --- Chrome stránky (ui/, navbar) ------------------------------------------
ui-back-to-admin = Späť do administračného panela
ui-back-to-admin-panel = ← Administračný panel
ui-back-to-form = Späť do formulára
ui-close-dialog = Zavrieť dialóg
ui-err-invalid-redirect = Stránku sa nepodarilo znovu načítať. Vráťte sa späť a skúste to znova.
ui-dismiss-alert = zatvoriť upozornenie
notice-log-in-first = Najprv sa prosím <a href="/login">prihláste</a>.
services-cross-site-rejected = Zamietnuté odoslanie formulára z inej stránky

nav-admin = Administrácia
nav-permissions = Oprávnenia
nav-analytics = Analytika
nav-rates = Kurzy
nav-import = Import
nav-export = Export
nav-password = Heslo
nav-log-out = Odhlásiť sa
nav-login = Prihlásenie
nav-register = Registrácia
nav-main-menu = hlavné menu
nav-toggle-theme = Prepnúť tmavý režim
nav-mobile-menu = mobilné menu

# --- Názvy polí používané v poskladaných správach ---------------------------
label-profile = profil
label-table = tabuľka
label-column = stĺpec
label-set-name = názov sady
label-rule-name = názov pravidla
label-validation-set-name = názov validačnej sady
label-minimum = Minimum
label-maximum = Maximum
label-warning-threshold = Hranica upozornenia
label-column-name = Názov stĺpca
label-table-name = Názov tabuľky
label-linked-table = Odkazovaná tabuľka
label-column-alias = Alias stĺpca
label-profile-name = Názov profilu

# --- Odznaky stĺpcov --------------------------------------------------------
column-flag-system = systémový
column-flag-primary-key = primárny kľúč
column-flag-nullable = môže byť prázdny
column-flag-required = povinný
column-flag-quantity-ledger = kvantitatívna evidencia
column-flag-half-up = zaokrúhlené nahor
column-flag-read-only = len na čítanie
column-flag-generated = generovaný
column-flag-generated-from = generovaný z { $source }

# --- Prihlásenie / registrácia / zmena hesla -------------------------------
login-title = Prihlásenie
login-username-or-email = Používateľské meno alebo e-mail
login-password = Heslo
login-optional = (voliteľné)
login-button-login = Prihlásiť sa
login-no-account = Ešte nemáte účet?
login-error-title = Prihlásenie sa nepodarilo
login-error-identifier-required = Používateľské meno alebo e-mail je povinné
login-error-invalid-token = Server vrátil neplatný prístupový token

register-title = Registrácia
register-button-register = Registrovať sa
register-confirm-password = Potvrdiť heslo
register-have-account = Už máte účet?
register-error-title = Registrácia sa nepodarila
register-success-title = Registrácia úspešná. Teraz sa môžete prihlásiť.
register-success-message =
    ID používateľa: { $id }
    Používateľské meno: { $username }
    E-mail: { $email }
    Rola: { $role }
    Časové pásmo: { $timezone }
    Krajina telefónu: { $phone_country }

field-username = Používateľské meno
field-email = E-mail
field-timezone = Časové pásmo
field-phone-country = Krajina telefónu
field-current-password = Aktuálne heslo
field-new-password = Nové heslo
field-confirm-new-password = Potvrdiť nové heslo

# --- React-specific static labels -----------------------------------------
gui-roles-users-and-grants-server-is-authoritative-for-ever = Roly, používatelia a oprávnenia. Každú operáciu rozhodujúcim spôsobom riadi server.
gui-grants = Oprávnenia
gui-no-access = Bez prístupu
gui-read-only = Iba na čítanie
gui-held-by = Držiteľ
gui-built-in = vstavaná
gui-no-roles = Žiadne roly.
gui-no-users = Žiadni používatelia.
gui-start-over = Začať odznova
gui-structural-role-read-is-the-only-thing-it-may-ever-hold = Štrukturálna rola: môže mať iba oprávnenie na čítanie.
gui-check-access = Skontrolovať prístup
gui-read-only-preview-from-server-authoritative-effective-g = Náhľad platných oprávnení zo servera iba na čítanie. Objekty, ktoré server neposkytuje, zostávajú nedostupné.
gui-subject = Subjekt
gui-object-or-table = Objekt alebo tabuľka
gui-action = Akcia
gui-no-role-is-available-for-grant-inspection = Na kontrolu oprávnení nie je dostupná žiadna rola.
gui-everything = všetko
gui-no-grantable-objects-for-this-role-create-tables-first- = Pre túto rolu nie sú dostupné žiadne objekty, ku ktorým možno udeliť prístup. Najprv vytvorte tabuľky alebo skontrolujte svoje oprávnenia.
gui-role-name = Názov roly
gui-permission-subject = Subjekt oprávnenia
gui-role-or-user = Rola alebo používateľ
gui-permission-object = Objekt oprávnenia
gui-permission-action = Akcia oprávnenia
gui-global-search-across-the-workspace-same-tantivy-index-a = Globálne vyhľadávanie v pracovnom priestore — používa rovnaký index Tantivy ako výber súvisiaceho záznamu. Podporuje voľný text a
gui-column = %column
gui-data = %data
gui-order-by = %order_by
gui-modifiers-with-a-table-selected = modifikátory. Pri vybranej tabuľke
gui-number = :number
gui-opens-that-id-or-visible-position-according-to-record-n = otvorí dané ID alebo viditeľnú pozíciu podľa nastavenia navigácie záznamov.
gui-query = Dopyt
gui-free-text-search-plus-column-constraints-on-the-server- = Voľné textové vyhľadávanie s podmienkami pre stĺpce v indexe servera. Výberom tabuľky zúžite rozsah.
gui-choose-a-workspace-on-home-first = Najprv vyberte pracovný priestor na domovskej stránke.
gui-results = Výsledky
gui-prev = Predchádzajúci
gui-more = Viac
gui-label = Označenie
gui-preview = Náhľad
gui-load-more = Načítať ďalšie
gui-search-e-g-acme-status-active-or-6 = Hľadať… napr. ACME, %status:active alebo :6
gui-search-results = Výsledky vyhľadávania
gui-admin-console-is-available-to-admin-and-superadmin-role = Konzola správcu je dostupná iba rolám admin a superadmin. Vaša rola je
gui-ask-an-admin-to-grant-you-access-or-switch-to-an-admin- = Požiadajte správcu o prístup alebo prepnite na pracovný priestor správcu.
gui-profile-tables-columns-shared-tables-live-in = Profil → tabuľky → stĺpce. Zdieľané tabuľky patria do
gui-and-are-visible-from-every-profile = a sú viditeľné z každého profilu.
gui-no-profiles = Žiadne profily.
gui-refresh = Obnoviť
gui-select-a-profile-to-browse-its-tables = Vyberte profil, ktorého tabuľky chcete prehliadať.
gui-global = globálne
gui-no-tables-in-this-profile = V tomto profile nie sú žiadne tabuľky.
gui-open-record = Otvoriť záznam
gui-logic = Logika
gui-no-columns = Žiadne stĺpce.
gui-user-columns = Používateľské stĺpce
gui-pk = primárny kľúč
gui-ledger = evidencia
gui-system-columns = Systémové stĺpce
gui-no-columns-to-display = Žiadne stĺpce na zobrazenie.
gui-actions-respect-the-same-grants-as-web-import-needs = Akcie rešpektujú rovnaké oprávnenia ako web — import vyžaduje
gui-insert = insert
gui-export-needs = , export vyžaduje
gui-read = read
gui-rates-needs = , kurzy vyžadujú
gui-exchange-rates-read = exchange-rates:read
gui-need-to-change-who-can-do-what = Potrebujete zmeniť, kto môže čo robiť?
gui-permissions-roles-grants = Oprávnenia → Roly / Oprávnenia
gui-is-the-same-matrix-as-web = používa rovnakú maticu ako web.
gui-open-permissions = Otvoriť oprávnenia
gui-field-validations-reusable-rules-and-sets-choose-a-tabl = Validácie polí, opakovane použiteľné pravidlá a sady. Vyberte tabuľku v tvare
gui-profile-table = profile.table
gui-field-validation = Validácia poľa
gui-reusable-rule = Opakovane použiteľné pravidlo
gui-validation-set = Validačná sada
gui-saving-applies-the-selected-set-to-this-column-the-indi = Uložením sa na tento stĺpec použije vybraná sada; jednotlivé polia nižšie sa ignorujú.
gui-chars = znakov
gui-bytes = bajtov
gui-display-width = šírka zobrazenia
gui-position-rules-0-3-alphabetic-4-5-one-of-6-regex-0-9 = Pravidlá pozícií: 0-3 | abecedné; 4,5 | jedno-z=-,+; 6+ | regulárny výraz=[0-9]
gui-lock = Zamknúť
gui-apply-set-optional = Použiť sadu (voliteľné)
gui-reusable-rule-names-comma-separated-and-ordered = Názvy opakovane použiteľných pravidiel oddelené čiarkami v požadovanom poradí
gui-warn-at = Upozorniť pri
gui-allowed-values-comma-separated = Povolené hodnoty oddelené čiarkami
gui-display-mask-e-g = Maska zobrazenia, napr. ####-##-##
gui-input-char = Vstupný znak
gui-template-char = Znak šablóny
gui-unsaved = • Neuložené
gui-working = Pracuje sa…
gui-next = Ďalší
gui-edit = Upraviť
gui-new = Nový
gui-save-next = Uložiť a prejsť ďalej
gui-restore-draft = Obnoviť koncept?
gui-restore = Obnoviť
gui-filter = Filter
gui-ledger-2 = Účtovná evidencia
gui-archive = Archivovať
gui-draft-rebased = Koncept bol aktualizovaný
gui-your-choices-are-ready-against-the-latest-server-versio = Vaše voľby sú pripravené voči najnovšej verzii na serveri. Keď budete pripravení, skúste uloženie znova.
gui-retry-save = Znova skúsiť uložiť
gui-this-cannot-be-undone = Túto akciu nemožno vrátiť späť.
gui-keep = Ponechať
gui-existing-refs-keep-this-version = Existujúce odkazy si ponechajú túto verziu.
gui-auto = [auto]
gui-searching = Vyhľadáva sa…
gui-computed-server-derives-on-save = Vypočítané — server odvodí hodnotu pri uložení.
gui-pick = Vybrať…
gui-ledger-preview = Náhľad účtovnej evidencie
gui-loading-journal = Načítava sa denník…
gui-not-posted = Nezaúčtované
gui-this-committed-row-has-no-journal = Tento uložený riadok nemá denník.
gui-save-or-discard-changes-before-viewing-the-committed-le = Pred zobrazením uloženej účtovnej evidencie zmeny uložte alebo zahoďte.
gui-accounting-date = Dátum účtovania
gui-source-row = Zdrojový riadok:
gui-no-active-lines = Žiadne aktívne riadky.
gui-debit = Má dať
gui-credit = Dal
gui-balance-cd = Zostatok (D−MD)
gui-record-diagnostics = Diagnostika záznamu
gui-discard-unsaved-changes = Zahodiť neuložené zmeny?
gui-keep-editing = Pokračovať v úpravách
gui-discard-and-open = Zahodiť a otvoriť
gui-review-concurrent-changes = Skontrolovať súbežné zmeny
gui-this-record-changed-on-the-server-after-you-opened-it-c = Tento záznam sa po otvorení zmenil na serveri. Pred uložením vyberte spôsob aktualizácie konceptu.
gui-no-field-level-differences-were-found-the-latest-server = Nenašli sa žiadne rozdiely na úrovni polí. Najnovšiu verziu zo servera možno použiť bez zmien.
gui-your-draft = Váš koncept
gui-current-server = Aktuálna verzia na serveri
gui-keep-2 = Ponechať:
gui-mine = Moje
gui-server = Server
gui-this-value-is-server-owned-and-will-be-refreshed-automa = Túto hodnotu spravuje server a automaticky sa obnoví.
gui-use-server-version = Použiť verziu zo servera
gui-apply-choices = Použiť voľby
gui-archived-version-read-only = Archivovaná verzia · iba na čítanie
gui-back-to-tables = Späť na tabuľky
gui-search-backed-filter = Filter pomocou vyhľadávania…
gui-modified = Upravené
gui-focused-field-information = Informácie o vybranom poli
gui-carry-device-local = prenášanie · lokálne v zariadení
gui-logical-type = Logický typ
gui-physical-sql = Fyzický typ SQL
gui-nullable = Môže byť prázdne
gui-generated = Generované
gui-generated-from = Generované z
gui-link-target = Cieľ prepojenia
gui-carry-rule = Pravidlo prenášania
gui-no-workspace-selected = Nie je vybraný pracovný priestor
gui-choose-a-profile-on-home-or-create-one-in-design = Vyberte profil na domovskej stránke alebo ho vytvorte v Návrhu.
gui-catalog = Katalóg
gui-no-tables-match = Žiadne tabuľky nevyhovujú
gui-clear-filter = Vymazať filter
gui-inspect = Preskúmať
gui-open = Otvoriť
gui-actions = Akcie
gui-open-form = Otvoriť formulár
gui-effective-table-setup = Platné nastavenie tabuľky
gui-read-only-summary-for-lookup-scope = Súhrn rozsahu vyhľadávania iba na čítanie
gui-device-carry-rules-are-local-to-this-client-and-are-not = . Pravidlá prenášania zariadenia sú lokálne pre tohto klienta a nepatria medzi metadáta servera.
gui-table-and-ownership = Tabuľka a vlastníctvo
gui-actual-owner = Skutočný vlastník
gui-lookup-scope = Rozsah vyhľadávania
gui-owner-unavailable-the-lookup-scope-is-not-assumed-to-ow = Vlastník nie je dostupný; nepredpokladá sa, že rozsah vyhľadávania vlastní túto globálnu tabuľku.
gui-row-display = Zobrazenie riadka
gui-unavailable-profile-metadata-did-not-supply-a-valid-lis = Nedostupné — metadáta profilu neposkytli platný zoznam.
gui-no-row-display-columns-configured = Nie sú nastavené žiadne stĺpce na zobrazenie riadka.
gui-record-navigation = Navigácia záznamov
gui-global-default = Globálne predvolené
gui-table-override = Nastavenie tabuľky
gui-effective = Platné
gui-physical-order-then-logical-only-fields = Fyzické poradie, potom iba logické polia
gui-no-valid-column-metadata-is-available-for-this-table = Pre túto tabuľku nie sú dostupné platné metadáta stĺpcov.
gui-compact-column-list = Kompaktný zoznam stĺpcov
gui-effective-setup-is-unavailable-for-the-selected-table = Platné nastavenie vybranej tabuľky nie je dostupné.
gui-carry = :carry
gui-no-configurable-fields-for-this-table = Táto tabuľka nemá žiadne nastaviteľné polia.
gui-how-carry-works = Ako funguje prenášanie:
gui-auto-not-carried = [automatické · neprenáša sa]
gui-choose-profile = Vybrať profil
gui-filter-tables = Filtrovať tabuľky…
gui-configure-how-this-table-behaves-in-record-carry-rules = Nastavte správanie tejto tabuľky v Záznamoch (pravidlá prenášania)
gui-read-only-catalog-and-select-runner-streaming-batches-s = Read-only catalog and SELECT runner. Streaming batches, same status line as the web page. Charts use the same ECharts option as
gui-web-src-pages-analytics-ui-rs = web/src/pages/analytics/ui.rs
gui-links = Links:
gui-optional = voliteľné
gui-copy-for-an-external-model = — kópia pre externý model
gui-same-text-as-the-web-catalog-s-llm-context-block-profil = Rovnaký text ako kontextový blok LLM vo webovom katalógu — profil, pravidlá a identifikátory v úvodzovkách.
gui-no-tables-in-this-profile-s-analytics-catalog-load-the- = Analytický katalóg tohto profilu neobsahuje žiadne tabuľky. Načítajte katalóg alebo vyberte iný profil.
gui-single-read-only-select-add-a-limit-unless-the-result-i = Jeden dopyt SELECT iba na čítanie. Ak výsledok nie je prirodzene malý, pridajte LIMIT. Pri grafoch umiestnite stĺpec kategórie ako prvý.
gui-chart-option-json-echarts = Nastavenie grafu JSON (ECharts)
gui-no-rows-run-a-query = Žiadne riadky. Spustite dopyt.
gui-select = SELECT …
gui-provider-health-profile-currency-configuration-and-conv = Stav poskytovateľa, nastavenie mien profilu a auditná stopa prepočtov.
gui-no-batches-loaded-click-refresh = Nie sú načítané žiadne dávky. Kliknite na Obnoviť.
gui-profile-currencies = Meny profilu
gui-accounting-currency = Účtovná mena:
gui-no-foreign-currencies-configured-for-this-profile = Pre tento profil nie sú nastavené žiadne cudzie meny.
gui-default-source = Predvolený zdroj
gui-sources = Zdroje
gui-enable-a-foreign-currency = Povoliť cudziu menu
gui-conversion-audit = Audit prepočtu
gui-look-up-why-a-stored-value-carries-the-rate-it-does = Zistite, prečo je pri uloženej hodnote použitý daný kurz.
gui-currency-iso-4217 = Mena (ISO 4217)
gui-record-id = ID záznamu
gui-komp-ac = komp_ac
gui-theme-shadcn = Theme · shadcn
gui-grpc-endpoint = gRPC endpoint
gui-you-example-com = you@example.com
gui-archived-row-search-and-exact-archived-version-opening- = Vyhľadávanie archivovaných riadkov a otvorenie presnej archivovanej verzie. Rozsah verzií: iba archivované.
gui-no-table-selected = Nie je vybraná tabuľka
gui-choose-a-workspace-on-home-then-open-a-table-on-tables- = Vyberte pracovný priestor na domovskej stránke a potom otvorte tabuľku v časti Tabuľky. História je verzovaná pre každú tabuľku osobitne.
gui-go-to-tables = Prejsť na tabuľky
gui-archived-row-search-and-exact-archived-version-opening--2 = Vyhľadávanie archivovaných riadkov a otvorenie presnej archivovanej verzie pre
gui-version-scope-archived-only = · rozsah verzií: iba archivované.
gui-search-archived-rows = Hľadať archivované riadky
gui-same-search-engine-as-search-scoped-to-archived-version = Rovnaký vyhľadávač ako vo Vyhľadávaní, obmedzený na archivované verzie. Voľný text + podmienky stĺpcov. Otvorením verzie sa načíta presná revízia row_revision.
gui-archived-rows-are-immutable-opening-a-version-shows-tha = Archivované riadky sú nemenné — otvorením verzie sa zobrazí daná revízia, nie najnovšia.
gui-no-archived-rows = Žiadne archivované riadky
gui-version = Verzia
gui-archived = Archivované
gui-unavailable-invalid-id-or-version = Nedostupné — neplatné ID alebo verzia
gui-open-version = Otvoriť verziu
gui-archived-version-preview = Náhľad archivovanej verzie
gui-this-is-the-immutable-archived-revision-not-the-current = Toto je nemenná archivovaná revízia, nie aktuálny záznam.
gui-row-id = ID riadka
gui-archived-at = Archivované dňa
gui-no-business-fields-are-present-in-this-archived-payload = Tento archivovaný obsah neobsahuje žiadne používateľské polia.
gui-system-fields = Systémové polia
gui-raw-json-diagnostics = Nespracovaná diagnostika JSON
gui-go-to-record = Prejsť na záznam
gui-search-archived-e-g-inv-001-or-status-archived = Hľadať v archíve… napr. INV-001 alebo %status:archived
gui-update-your-account-password = Zmeňte heslo svojho účtu.
gui-choose-a-table-on-tables-open-to-edit-its-design = Choose a table on Tables → Open to edit its design.
gui-in = in
gui-system-table-structural-writes-are-refused-by-the-serve = Systémová tabuľka — server odmietne štrukturálne zmeny.
gui-staged-columns-are-applied-together-removals-expand-to- = Pripravené stĺpce sa použijú spoločne; odstránenia zahŕňajú aj ich generované sprievodné stĺpce.
gui-half-up-rounding = Zaokrúhľovanie nahor od polovice
gui-existing-columns = Existujúce stĺpce
gui-this-table-contains-rows-additions-are-append-only = Táto tabuľka obsahuje riadky: nové stĺpce možno pridať iba na koniec.
gui-renaming-a-column-and-reordering-columns-are-separate-w = Premenovanie stĺpca a zmena poradia sú samostatné zápisy, takže sa navzájom nemôžu poškodiť.
gui-copies-definitions-into-a-new-profile-leave-the-table-l = Skopíruje definície do nového profilu. Ak chcete skopírovať celý profil, nechajte zoznam tabuliek prázdny.
gui-table-from-invoice-template = Tabuľka zo šablóny faktúry
gui-generates-a-table-family-from-a-typst-invoice-template- = Vytvorí skupinu tabuliek zo súboru fakturačnej šablóny Typst.
gui-danger-zone = Nebezpečná zóna
gui-reload = Znova načítať
gui-no-renames-recorded = Nie sú zaznamenané žiadne premenovania.
gui-column-name = column_name
gui-generated-aliases-one-generated-display-alias-per-line = Aliasy generovaných stĺpcov: jeden pár generovaný=Zobrazovaný alias na riadok
gui-new-table-name-optional = Nový názov tabuľky (voliteľné)
gui-alias = Alias
gui-target-profile-name = Názov cieľového profilu
gui-tables-comma-separated-optional = Tabuľky oddelené čiarkami (voliteľné)
gui-new-table-name = Nový názov tabuľky
gui-path-to-template-typ = /path/to/template.typ
gui-row-display-columns-comma-separated = Stĺpce zobrazenia riadka (oddelené čiarkami)
gui-preview-and-atomically-import-csv-into-the-selected-tab = Zobrazte náhľad a atomicky importujte CSV do vybranej tabuľky. Uložia sa buď všetky pripravené riadky, alebo žiadny — rovnaký postup ako pri webovom importe (hlavička profilu → hlavičky tabuliek/stĺpcov → typované riadky).
gui-import-completed-atomically-re-preview-or-choose-anothe = Import bol dokončený atomicky. Ak chcete importovať znova, obnovte náhľad alebo vyberte iný súbor.
gui-source-file = Zdrojový súbor
gui-atomic-import-either-all-rows-land-or-none-do-the-file- = Atomický import: uložia sa buď všetky riadky, alebo žiadny. Súbor môže začínať riadkom profilu, za ním môže byť pri viacerých tabuľkách riadok tabuliek a potom hlavička stĺpcov.
gui-csv-path = Cesta k CSV
gui-browse = Prehľadávať…
gui-profile-header = Hlavička profilu:
gui-table-header = Hlavička tabuľky:
gui-no-data-rows-in-preview = Náhľad neobsahuje žiadne dátové riadky.
gui-no-preview-yet-click-preview-to-validate-headers-and-se = Zatiaľ nie je náhľad — kliknutím na Náhľad overíte hlavičky a pred importom uvidíte prvé riadky.
gui-path-to-csv-e-g-tmp-export-csv = Cesta k CSV… napr. /tmp/export.csv
gui-row-document-listing-exact-snapshot-version-opening-and = Zoznam dokumentov riadkov, otvorenie presnej verzie snímky a export súboru.
gui-choose-a-workspace-on-home-then-open-a-table-on-tables--2 = Vyberte pracovný priestor na domovskej stránke a potom otvorte tabuľku v časti Tabuľky, aby ste mohli prehliadať jej dokumenty.
gui-row-document-listing-exact-snapshot-version-opening-and-2 = Zoznam dokumentov riadkov, otvorenie presnej verzie snímky a export súboru pre
gui-snapshot-versions-are-immutable-opening-a-version-fetch = Verzie snímok sú nemenné — otvorením verzie sa načíta presná revízia riadka.
gui-json = JSON
gui-exact-snapshot-version-json-non-overwriting-file-export = Presný JSON snímky/verzie. Export cez dialóg uloženia neprepíše existujúci súbor. Úpravy sa prejavia iba v miestnom náhľade.
gui-save-snapshot = Uložiť snímku…
gui-export = Exportovať…
gui-filter-by-label-or-id = Filtrovať podľa označenia alebo ID…
gui-open-a-document-to-view-its-exact-snapshot-versioned-ro = Otvorte dokument a zobrazte jeho presnú snímku — verzované riadky sa načítajú s danou row_revision, nie ako najnovšie.
gui-theme = Motív
gui-select-a-theme-to-preview-it-immediately-it-is-only-per = Vyberte motív a okamžite sa zobrazí jeho náhľad. Natrvalo sa uloží až po uložení stránky nastavení.
gui-previewing = Náhľad
gui-save-changes-to-keep-it-or-discard-to-return-to = . Ak ho chcete ponechať, uložte zmeny; zahodením sa vrátite k
gui-additional-themes-from-your-local-theme-directory = Ďalšie motívy z miestneho priečinka motívov.
gui-all-themes = Všetky motívy
gui-no-themes-match = Žiadne motívy nevyhovujú.
gui-live-preview = Živý náhľad
gui-typography = Typografia
gui-choose-how-text-is-displayed-throughout-the-application = Vyberte spôsob zobrazovania textu v celej aplikácii.
gui-font-family = Rodina písma
gui-default = Predvolené
gui-sans-serif = Bezpätkové
gui-serif = Pätkové
gui-monospace = Neproporcionálne
gui-rendering = Vykresľovanie
gui-configure-how-the-application-draws-its-interface = Nastavte spôsob vykresľovania rozhrania aplikácie.
gui-gpu-renderer = Vykresľovanie pomocou GPU
gui-takes-effect-after-restart = Prejaví sa po reštarte
gui-choose-how-the-record-page-numbers-rows-these-settings- = Vyberte spôsob číslovania riadkov na stránke Záznam. Tieto nastavenia sa zdieľajú s terminálovým klientom cez form_navigation.toml.
gui-default-for-all-tables = Predvolené pre všetky tabuľky
gui-id-stable-row-ids-gaps-remain = ID — stabilné ID riadkov, medzery zostávajú
gui-position-contiguous-visible-rows = Pozícia — súvislé viditeľné riadky
gui-selected-table = Vybraná tabuľka
gui-id-stable-row-ids = ID — stabilné ID riadkov
gui-effective-mode = Platný režim:
gui-reopen-the-record-page-to-use-the-updated-mode = . Ak chcete použiť aktualizovaný režim, znova otvorte stránku Záznam.
gui-select-a-table-first-then-return-here-to-set-its-overri = Najprv vyberte tabuľku a potom sa sem vráťte nastaviť jej vlastný režim.
gui-change-the-grpc-endpoint-test-the-draft-then-save-it-wi = Zmeňte koncový bod gRPC, otestujte rozpracované nastavenie a potom ho uložte spolu s ostatnými nastaveniami.
gui-connection-ready = Pripojenie je pripravené
gui-active-endpoint = Aktívny koncový bod:
gui-english = English
gui-slovencina = Slovenčina
gui-cestina = Čeština
gui-search-themes = Hľadať motívy…
gui-http-1-50051 = http://[::1]:50051
gui-choose-a-workspace-to-browse-its-tables-profiles-are-is = Vyberte pracovný priestor a prehliadajte jeho tabuľky. Profily sú oddelené — tabuľky patria do profilu.
gui-profiles-are-isolated-workspaces-tables-live-inside-a-p = Profily sú oddelené pracovné priestory. Tabuľky patria do profilu. Prepnutím profilu zobrazíte jeho katalóg.
gui-no-workspaces-available-yet = Zatiaľ nie sú dostupné žiadne pracovné priestory
gui-create-a-profile-and-its-first-table-in-design-or-creat = Vytvorte profil a jeho prvú tabuľku v Návrhu alebo cez Vytvoriť tabuľku. Zdieľané tabuľky sú viditeľné z každého profilu.
gui-selected = Vybrané:
gui-open-tables = Otvoriť tabuľky
gui-continue-working = Pokračovať v práci
gui-recently-opened-exact-records-on-this-device = Naposledy otvorené konkrétne záznamy v tomto zariadení.
gui-next-browse = Ďalej: prehliadajte
gui-on-tables-then-open-a-record = v časti Tabuľky a potom otvorte záznam.
gui-choose-a-workspace = Vybrať pracovný priestor
gui-port-of-the-slint-builder-shared-global-new-profile-and = Verzia tvorcu zo Slint — zdieľané/globálne tabuľky, nový profil a validované stĺpce.
gui-shared-globally = Zdieľané globálne
gui-create-a-new-profile = Vytvoriť nový profil
gui-stage-a-column = Pripraviť stĺpec
gui-add-to-draft = Pridať do konceptu
gui-add-at-least-one-column = Pridajte aspoň jeden stĺpec.
gui-generated-column-aliases = Aliasy generovaných stĺpcov
gui-optional-one-generated-name-display-alias-pair-per-line = Voliteľné: jeden pár generovaný_názov=Zobrazovaný alias na riadok.
gui-row-label-columns-comma-separated-optional = Stĺpce označenia riadka oddelené čiarkami (voliteľné)
gui-rate-source = Zdroj kurzu
gui-initial-foreign-currencies-comma-separated = Počiatočné cudzie meny oddelené čiarkami
gui-tax-point-date-tax-point-date = tax_point_date=Tax point date
gui-create-or-replace-computed-column-steel-scripts-with-ed = Vytvárajte alebo nahrádzajte skripty Steel pre vypočítané stĺpce s pomocou editora. Pre spracovanie, analýzu závislostí a validáciu je rozhodujúci server.
gui-select-table = Vybrať tabuľku
gui-refresh-table = Obnoviť tabuľku
gui-table-logic-is-per-table-pick-a-non-system-table = Logika sa nastavuje pre každú tabuľku osobitne. Vyberte nesystémovú tabuľku.
gui-loading = načítava sa…
gui-stored-scripts-and-the-dependency-allowlists-derived-by = Uložené skripty a zoznamy povolených závislostí odvodené serverom.
gui-loading-scripts = Načítavajú sa skripty…
gui-no-scripts-for-this-table = Pre túto tabuľku nie sú žiadne skripty
gui-add-one-below-a-script-targets-a-column-and-is-evaluate = Pridajte skript nižšie. Skript je určený pre stĺpec a vyhodnocuje sa s povolenými poľami riadka v rozsahu.
gui-editing = upravuje sa
gui-no-stored-dependencies = Žiadne uložené závislosti.
gui-editor-diagnostics-and-completions-provide-fast-feedbac = Diagnostika a dopĺňanie editora poskytujú rýchlu spätnú väzbu. Pri uložení sa nezmenený skript odošle serveru na rozhodujúcu validáciu.
gui-target-column = Cieľový stĺpec *
gui-loading-table-columns-and-types = Načítavajú sa stĺpce a typy tabuľky…
gui-saving-will-replace-the-existing-script-for = Uložením sa nahradí existujúci skript pre
gui-local-diagnostics-catch-editor-level-mistakes-and-can-b = Miestna diagnostika zachytí chyby editora a môže zablokovať zjavne neúplný zdroj. Konečné spracovanie, kontrolu schémy, analýzu závislostí a uloženie vykonáva server.
gui-optional-purpose-or-maintenance-note = Voliteľný účel alebo poznámka k údržbe
gui-text-template-preview-and-export-with-current-linked-an = Náhľad a export textovej šablóny s aktuálnym, prepojeným a súvisiacim kontextom. Rovnaký kontext Typst ako v TUI — aktuálny riadok, prepojené riadky a súvisiace agregácie.
gui-template = Šablóna
gui-typst-template-rendering-backend-hydrates-the-template- = Vykreslenie šablóny Typst — backend naplní deklarované zdroje šablóny z aktuálnej tabuľky, prepojených tabuliek a súvisiacich riadkov. Vyberte súbor šablóny, prípadne záznam, a vykreslite ho.
gui-template-file = Súbor šablóny
gui-record-optional = Záznam (voliteľné)
gui-output-path = Výstupná cesta
gui-choose = Vybrať…
gui-export-output = Exportovať výstup
gui-clear-preview = Vymazať náhľad
gui-preview-truncated-to-8-000-chars-export-to-see-the-full = Náhľad je skrátený na 8 000 znakov — celý vykreslený výstup zobrazíte exportovaním.
gui-the-backend-renders-the-template-with-the-same-steel-co = Backend vykreslí šablónu s rovnakým kontextom Steel ako TUI: hodnoty aktuálneho riadka, naplnené prepojené riadky a agregácie. Náhľad možno pred exportom upraviť.
gui-template-path-e-g-path-to-invoice-typ = Template path… e.g. /path/to/invoice.typ
gui-record-id-e-g-42 = Record id — e.g. 42
gui-output-path-e-g-tmp-output-pdf = Output path… e.g. /tmp/output.pdf
gui-preview-will-appear-here-after-rendering-edit-locally-b = Po vykreslení sa tu zobrazí náhľad — v prípade potreby ho pred exportom miestne upravte…
gui-europe-bratislava = Europe/Bratislava
gui-sk = SK
gui-preview-and-safely-export-the-table-to-a-csv-file-non-o = Zobrazte náhľad a bezpečne exportujte tabuľku do CSV. Bezpečný export bez prepísania (ochrana create_new, prenosný názov súboru). Zodpovedá webovému exportu — rovnaké stĺpce a úvodzovky write_csv_record.
gui-profile-and-table-comma-separated-for-multi-table-expor = Profil a tabuľka (pri exporte viacerých tabuliek oddelené čiarkami). Predvolená je vybraná tabuľka pracovného priestoru.
gui-table-s = Tabuľky
gui-comma-separated-for-multi-table-export-table-header-row = Pri exporte viacerých tabuliek ich oddeľte čiarkami — najprv sa zapíše riadok hlavičky tabuliek, ako očakáva import.
gui-no-rows-in-this-table = Táto tabuľka nemá žiadne riadky.
gui-destination = Cieľ
gui-non-overwriting-safe-export-create-new-guard-and-portab = Bezpečný export bez prepísania — ochrana create_new a kontrola prenosného názvu súboru. Existujúci súbor sa nikdy neprepíše.
gui-directory = Priečinok
gui-filename = Názov súboru
gui-portable-filename-only-no-path-separators-server-stream = Iba prenosný názov súboru — bez oddeľovačov cesty. Server odosiela riadky s úvodzovkami write_csv_record.
gui-e-g-default = e.g. default
gui-e-g-invoices-or-a-b = e.g. invoices or a,b
gui-export-directory-empty-downloads-komp-ac-exports = Export directory… (empty = Downloads/komp_ac_exports)
gui-export-csv = export.csv
gui-search-commands = Hľadať príkazy…
gui-k = ⌘K
gui-no-results-try-tables-or-settings = Žiadne výsledky. Skúste „tabuľky“ alebo „nastavenia“.
gui-needs-table = vyžaduje tabuľku
gui-open-command-palette = Otvoriť paletu príkazov
gui-go-to-tables-import-admin = Prejsť na… (tabuľky, import, administrácia)
gui-saved = Uložené
gui-foreground = foreground
gui-variantprops = & VariantProps
gui-related-record-picker-type-to-search-supports-column-da = Výber súvisiaceho záznamu — začnite písať. Podporuje %column, %data, %order_by.
gui-select-enter-choose-esc-close = ↑/↓ výber · Enter potvrdiť · Esc zavrieť
gui-workspace-search = Vyhľadávanie v pracovnom priestore
gui-search-across-all-tables-in-the-workspace = Hľadať vo všetkých tabuľkách pracovného priestoru.
gui-no-results = Žiadne výsledky.
gui-search-related-records = Hľadať súvisiace záznamy…
gui-search-workspace = Hľadať v pracovnom priestore…
gui-k-2 = k
gui-collapsed = : collapsed ?

password-title = Zmena hesla
password-button-change = Zmeniť heslo
password-empty-current-hint = Pri čerstvo vytvorenom účte správcu alebo super správcu nechajte aktuálne heslo prázdne.
password-error-title = Zmenu hesla sa nepodarilo vykonať
password-success-title = Heslo zmenené
password-changed-message = Vaše nové heslo je aktívne.

# --- Administračný panel (prehliadač pracovnej plochy) ----------------------
admin-title = Administračný panel
admin-eyebrow-workspace = Pracovná plocha
admin-description = Prechádzajte profily, tabuľky a ich fyzické stĺpce. Vyberte tabuľku a zobrazia sa možnosti jej úprav.
admin-add-table = Pridať tabuľku
admin-add-logic = Pridať logiku
admin-add-validation = Pridať validáciu
admin-add-rule = Pridať pravidlo
admin-import = Import
admin-export = Export
admin-exchange-rates = Devízové kurzy
admin-unavailable-title = Administračný panel nie je dostupný
admin-forbidden = Tento účet nemá povolenie otvoriť administračný panel.

admin-profiles = Profily
admin-global-label = Globálne
admin-err-unknown-profile = Neznámy profil '{ $name }'
admin-err-table-not-in-profile = Tabuľka '{ $name }' nie je súčasťou vybraného profilu
admin-err-backend-no-structure = Backend nevrátil štruktúru pre '{ $name }'
admin-no-profiles-available = Nie sú k dispozícii žiadne profily.
admin-table-count = { $count ->
    [one] { $count } tabuľka
    [few] { $count } tabuľky
   *[other] { $count } tabuliek
}
admin-shared-by-every-profile = zdieľaná všetkými profilmi
admin-tables-heading = Tabuľky
admin-select-profile-first = Vyberte profil, aby ste videli jeho tabuľky.
admin-no-global-tables = Neexistujú žiadne globálne tabuľky.
admin-no-profile-tables = Tento profil nemá vlastné tabuľky.
admin-no-dependencies = Bez závislostí
admin-depends-on-prefix = Závisí od
admin-row-display-prefix = zobrazenie:
admin-add-columns = Upraviť stĺpce
admin-column-presentation = Aliasy stĺpcov
admin-delete-table = Vymazať tabuľku
admin-who-may-use-it = Kto ju môže používať
admin-pick-table-hint = Vyberte tabuľku, aby ste do nej pridali stĺpce, vymazali ju alebo určili, kto ju môže používať.
admin-new-global-table = Nová globálna tabuľka
admin-new-table = Nová tabuľka
admin-from-template = Zo šablóny
admin-copy-profile = Kopírovať profil
admin-rename-history = História premenovaní
admin-columns = Stĺpce
admin-column-counts = { $user ->
    [one] { $user } používateľ
    [few] { $user } používatelia
   *[other] { $user } používateľov
} · { $system ->
    [one] { $system } systém
    [few] { $system } systémy
   *[other] { $system } systémov
}
admin-select-table-inspect = Vyberte tabuľku, aby ste zobrazili jej stĺpce.
admin-no-visible-columns = Táto tabuľka nemá žiadne viditeľné stĺpce.
admin-system-columns-label = Systémové stĺpce · skryté pred používateľmi

# --- Stránky definície tabuľky (pridať stĺpce / zobrazenie / vymazať / kopírovať / šablóna / história)
td-add-columns-title = Pridať stĺpce
td-adjust-table-title = Upraviť tabuľku
td-presentation-title = Zobrazenie stĺpcov
td-add-columns-to = Pridať stĺpce do
td-append-hint = Stĺpce sa pridávajú na koniec. Nič, čo už existuje, sa nemení a nové stĺpce možno indexovať hneď pri pridaní.
td-adjust-table-of = Upraviť tabuľku
td-adjust-table-hint = Táto tabuľka neobsahuje údaje, takže môžete pridať nové stĺpce alebo označiť existujúce na odstránenie. Zmena sa uloží atómovo.
td-remove-column = Odstrániť
td-remove-column-aria = Odstrániť { $column }
td-remove-column-confirm = Odstrániť stĺpec „{ $column }“? Túto zmenu nemožno po uložení vrátiť späť.
td-save-definition = Uložiť definíciu tabuľky
td-rename-column = Aliasy stĺpcov
td-rename-hint = Premenúva sa len zobrazený názov, nie fyzický stĺpec pod ním, takže uložené údaje a skripty zostávajú nedotknuté.
td-column-label = Stĺpec
td-choose-column = Vyberte stĺpec
td-current-alias = Súčasný alias
td-new-name = Nový názov
td-rename-button = Premenovať
td-alias-locked = nedá sa premenovať
td-order-heading = Poradie stĺpcov
td-order-hint = Presuňte stĺpce potiahnutím a uložte ich, keď vám poradie vyhovuje.
td-drag-column = Potiahnutím zmeniť poradie
td-order-clean = Žiadne neuložené zmeny poradia
td-order-unsaved = Neuložené zmeny poradia
td-order-reset = Vrátiť zmeny
td-order-save = Uložiť poradie
td-err-invalid-order = Poradie stĺpcov sa zmenilo alebo nie je úplné. Načítajte ho znova a skúste to opäť.
td-columns-now = Súčasné stĺpce
td-col-column = Stĺpec
td-col-type = Typ
td-col-notes = Poznámky
td-scripts = Skripty
td-col-target-column = Cieľový stĺpec
td-col-description = Popis
td-source = zdroj

td-could-not-add-column = Stĺpce sa nepodarilo upraviť
td-staged = Pripravené
td-link-alias = Alias odkazu
td-column-name = Názov stĺpca
td-link-alias-hint = Alias je názov stĺpca, ktorým sa tento vzťah rozlišuje.
td-column-type = Typ stĺpca
td-choose-type = Vyberte typ
td-fk-link = FKlink
td-temporal-type = Časový typ
td-choose-temporal-type = Vyberte časový typ
td-gtin-type = Typ GTIN
td-choose-gtin-length = Vyberte dĺžku GTIN
td-referenced-table = Odkazovaná tabuľka
td-choose-table = Vyberte tabuľku
td-group-global = Globálne
td-group-user = Vytvorené používateľom
td-group-system = Vytvorené systémom
td-no-eligible-tables = V tomto rozsahu neexistujú žiadne vhodné tabuľky.
td-currency = Mena
td-rounding = Zaokrúhľovanie
td-rounding-none = žiadne
td-rounding-half-up = zaokrúhliť nahor
td-indexing = Indexovanie
td-indexed-automatically = Indexované automaticky — odkaz je cudzí kľúč a server indexuje každý z nich.
td-required = Povinný
td-required-hint = Riadok musí preň obsahovať hodnotu.
td-quantity-ledger = Kvantitatívna evidencia
td-ql-only = Len { $types }.
td-shared-no-quantity-ledger = Zdieľaná tabuľka nevedie vlastné účtovníctvo, takže nemôže obsahovať stĺpec kvantitatívnej evidencie.
td-stage-column = Pripraviť stĺpec
td-no-staged-columns = Zatiaľ nie sú pripravené žiadne stĺpce. Popíšte jeden vyššie a stlačte
td-col-name = Názov
td-col-indexed = Indexovaný
td-col-options = Možnosti
td-indexed-automatically-tag = indexované automaticky
td-money-exact = presne
td-money-half-up = zaokrúhlené nahor
td-add-columns-button = { $count ->
    [one] Pridať { $count } stĺpec do tabuľky
    [few] Pridať { $count } stĺpce do tabuľky
   *[other] Pridať { $count } stĺpcov do tabuľky
}

td-eyebrow-table-definition = Definícia tabuľky
td-columns-count = { $count ->
    [one] { $count } stĺpec
    [few] { $count } stĺpce
   *[other] { $count } stĺpcov
}
td-identified-by = identifikovaná podľa
td-its-id = svojho id
td-depends-on-prefix = závisí od
td-acts-on-profile = Všetko na tejto stránke sa týka tohto profilu.
td-global-label = Globálne — všetky profily
td-tab-aria = akcie s tabuľkou
td-tab-add-columns = Pridať stĺpce
td-tab-add-columns-sub = Pripojiť nové stĺpce
td-tab-adjust-table = Upraviť tabuľku
td-tab-adjust-table-sub = Pridať, odstrániť alebo nahradiť stĺpce
td-tab-presentation = Zobrazenie
td-tab-presentation-sub = Zmeniť aliasy a poradie
td-tab-delete = Vymazať
td-tab-delete-sub = Odstrániť túto tabuľku
td-tab-access = Prístup
td-tab-access-sub = Ktoré roly ju môžu čítať a zapisovať
td-tab-copy = Kopírovať profil
td-tab-copy-sub = Duplikovať jeho štruktúru
td-tab-template = Zo šablóny
td-tab-template-sub = Vytvoriť tabuľky z Typst faktúry
td-tab-history = História premenovaní
td-tab-history-sub = Ako stĺpce získali svoje názvy
td-backend-managed-title = Spravované backendom
td-backend-managed-hint = Táto tabuľka patrí backendu. Jej definíciu si môžete pozrieť v <a href="/admin">administračnom paneli</a>, ale meniť sa dá len cez API backendu, takže žiadna z akcií na zápis sa na ňu nevzťahuje.

td-could-not-continue = Nedá sa pokračovať
td-done = Hotovo
td-sql-ran = SQL, ktorý backend vykonal
td-delete-title = Vymazať tabuľku
td-delete-table = Vymazať tabuľku
td-delete-hint = Odstráni tabuľku aj jej definíciu, a ak to bola posledná tabuľka profilu, aj profil. Backend odmietne vymazať tabuľku, ktorá má stále riadky.
td-links-to = Odkazuje na { $tables }.
td-type-to-confirm = Na potvrdenie napíšte <code>{ $table }</code>
td-no-table-chosen = Nebola vybratá žiadna tabuľka
td-pick-table-delete = Najprv vyberte tabuľku na vymazanie v <a href="/admin">administračnom paneli</a>.
td-copy-title = Kopírovať profil
td-copy-into = Kopírovať
td-copy-hint = Kopíruje štruktúru — tabuľky, odkazy a skripty — bez riadkov. Ak nezačiarknete žiadnu tabuľku, skopíruje sa celý profil.
td-new-profile-name = Názov nového profilu
td-copy-button = Kopírovať profil
td-template-title = Vytvoriť zo šablóny
td-template-created-tables = Tabuľky vytvorené zo šablóny
td-col-table = Tabuľka
td-col-collection = Kolekcia
td-col-parent = Nadradená
td-root = koreň
td-template-create-heading = Vytvoriť tabuľky z faktúrovej šablóny
td-template-hint = Načíta kontrakt <code>#let komp_ac_fields = (…)</code> z Typst šablóny. Cesta, ktorá zodpovedá existujúcej tabuľke a stĺpcu, sa stane odkazom na ňu; všetko ostatné sa stane stĺpcom TEXT, ktorý neskôr upravíte, a každé <code>[]</code> sa stane podradenou tabuľkou.
td-table-name = Názov tabuľky
td-table-name-hint = Tu premenujte tabuľku. Odkazy a jej definícia budú naďalej odkazovať na tú istú tabuľku.
td-row-display-columns = Stĺpce identifikujúce riadok
td-row-display-hint = Oddeľte čiarkami, platí len pre koreňovú tabuľku.
td-template-source = Zdroj šablóny
td-template-create-button = Vytvoriť zo šablóny
td-history-title = História premenovaní
td-history-heading = História premenovaní stĺpcov
td-history-empty = V { $scope } nebol premenovaný žiadny stĺpec.
td-history-empty-this-profile = V tomto profile nebol premenovaný žiadny stĺpec.
td-col-was = Bol
td-col-is = Je
td-col-when = Kedy

td-columns-added = { $count ->
    [one] { $count } stĺpec pridaný do `{ $table }`.
    [few] { $count } stĺpce pridané do `{ $table }`.
   *[other] { $count } stĺpcov pridaných do `{ $table }`.
}
td-definition-adjusted = Tabuľka `{ $table }` upravená: pridané { $added }, odstránené { $removed }.
td-profile-copied = { $message } — skopírované { $tables ->
    [one] { $tables } tabuľka
    [few] { $tables } tabuľky
   *[other] { $tables } tabuliek
} a { $scripts ->
    [one] { $scripts } skript
    [few] { $scripts } skripty
   *[other] { $scripts } skriptov
}.
td-template-tables-created = { $count ->
    [one] Vytvorená { $count } tabuľka zo šablóny.
    [few] Vytvorené { $count } tabuľky zo šablóny.
   *[other] Vytvorených { $count } tabuliek zo šablóny.
}
td-err-select-table-first = Najprv vyberte tabuľku.
td-err-profile-gone = Profil `{ $missing }` už neexistuje.
td-err-not-a-table = `{ $missing }` nie je tabuľka rozsahu { $scope }.
td-err-describe-column = Pred pridaním popíšte aspoň jeden stĺpec.
td-err-describe-change = Označte stĺpec na odstránenie alebo pripravte aspoň jeden stĺpec na pridanie.
td-err-backend-no-columns = Backend nepridal stĺpce.
td-err-backend-no-adjustment = Backend neupravil definíciu tabuľky.
td-err-populated-append-only = Táto tabuľka obsahuje údaje. Existujúce stĺpce nemožno odstrániť; možno iba pridať nové stĺpce.
td-err-choose-rename = Zadajte nový názov stĺpca.
td-err-unknown-column = Tento stĺpec už do tejto tabuľky nepatrí. Panel nižšie ukazuje tabuľku, aká je teraz.
td-err-backend-no-rename = Backend nepremenoval stĺpec.
td-err-type-name = Na potvrdenie vymazania napíšte presný názov tabuľky.
td-err-backend-no-delete = Backend nevymazal tabuľku.
td-err-name-profile = Zadajte názov profilu, do ktorého sa kopíruje.
td-err-backend-no-copy = Backend neskopíroval profil.
td-err-template-required = Vyžaduje sa názov tabuľky aj zdroj šablóny.
td-err-backend-no-template = Backend nevytvoril tabuľky zo šablóny.
td-err-permission = Vyžaduje sa oprávnenie na správu tabuliek.
td-unavailable-title = Definícia tabuľky nie je dostupná

# --- Referenčné kurzy ECB ---------------------------------------------------
ecb-title = Devízové kurzy
ecb-heading = Referenčné kurzy ECB
ecb-description = Importér načítava zverejnené kurzy ECB raz denne a zaznamenáva každý pokus. Konverzie čítajú len to, čo overil, takže pokrytie rozhoduje o tom, či je možné cudzomenovú sumu zahlasovať vôbec.
ecb-unavailable-title = Devízové kurzy nie sú dostupné
ecb-forbidden = Na otvorenie tejto stránky sa vyžaduje čítanie údajov o devízových kurzoch.
ecb-import-attempts = Pokusy o import
ecb-technical-history = Technická história aktualizácií
ecb-technical-history-hint = Len na riešenie problémov. Staré zlyhania zostávajú v audítorskom zázname aj po úspešnejšej aktualizácii.
ecb-no-attempts-hint = Importér nezaznamenal žiadny pokus. Beží pri štarte a potom denne, takže prázdny záznam znamená, že server od vytvorenia tejto tabuľky nedokončil žiadny beh.
ecb-th-result = Výsledok
ecb-th-started = Spustené
ecb-th-finished = Dokončené
ecb-th-took = Trvalo
ecb-th-window = Obdobie
ecb-th-observations = Pozorovania
ecb-th-verified-through = Overené do
ecb-batch-succeeded = úspešné
ecb-batch-running = prebieha
ecb-batch-failed = zlyhané
ecb-still-running = stále beží
ecb-audit-hint = Pokusy sú audítorský záznam: nemožno ich upravovať ani mazať a dávka, ktorá znovu načítala deň, ktorý už vlastnila staršia, nevloží nič — preto môže byť nový počet nižší ako celkový.
ecb-import-running = práve sa aktualizuje
ecb-postable-lead = Povolené dátumy transakcií
ecb-ordinary-transactions = Bežné transakcie
ecb-statements-title = Výpisy a zostatky k dátumu
ecb-dated-up-to = Do
ecb-ordinary-rate-hint = Prepočítané kurzom zverejneným v pracovný deň pred transakciou.
ecb-statements-rate-hint = Prepočítané kurzom zverejneným v ten deň, alebo v posledný pracovný deň pred ním.
ecb-postable-limit-hint = Cudzomenová suma datovaná po svojom limite sa odmieta priamo, kým importér nedobehne — neprepočítava sa zastaraným kurzom.
ecb-nothing = Nič.
ecb-no-publication-hint = Nikdy nebolo overené žiadne zverejnenie, takže každá cudzomenová suma sa odmieta bez ohľadu na dátum.
ecb-verified-through = Overené do
ecb-never = nikdy
ecb-up-to-date = aktuálne
ecb-behind-count = { $count ->
    [one] { $count } zmeškaný publikačný deň
    [few] { $count } zmeškané publikačné dni
   *[other] { $count } zmeškaných publikačných dní
}
ecb-no-coverage = bez pokrytia
ecb-should-reach = Má dosiahnuť
ecb-last-attempt = Posledný pokus
ecb-none-recorded = žiadny nezaznamenaný
ecb-last-success = Posledná úspešná aktualizácia
ecb-none = žiadny
ecb-next-import = Ďalšia automatická aktualizácia
ecb-ready-currencies = Pripravené meny:
ecb-latest-problem = Posledný problém:
ecb-currencies-on = Meny k { $date }
ecb-the-covered-day = pokrytý deň
ecb-most-recent-failure = Posledné zlyhanie — dávka { $batch }, spustené { $started }:
ecb-no-reason-recorded = nebol zaznamenaný žiadny dôvod.
ecb-headline-current = Účtovanie v cudzej mene je dostupné
ecb-headline-never-ran = Účtovanie v cudzej mene nie je dostupné
ecb-headline-behind = Niektoré cudzomenové záznamy môžu byť zablokované
ecb-explanation-current = Potrebné kurzy sú dostupné. Správca nemusí nič robiť.
ecb-explanation-never-ran = Zatiaľ neuspela žiadna aktualizácia kurzov. Cudzomenové záznamy nemožno zaúčtovať.
ecb-explanation-behind = { $count ->
    [one] Chýba { $count } publikačný deň.
    [few] Chýbajú { $count } publikačné dni.
   *[other] Chýba { $count } publikačných dní.
} Konverzia datovaná do medzery sa odmieta, kým importér nedobehne.
ecb-new-of = { $inserted } nových z { $total }
ecb-in = o { $time }
ecb-ago = pred { $time }
ecb-less-than-1s = <1s

# --- Oprávnenia (roly / používatelia / prístup) ------------------------------
perm-eyebrow = Oprávnenia
perm-tabs-aria = sekcie oprávnení
perm-tab-roles = Roly
perm-tab-roles-sub = Vytváranie rolí a ich dedičnosti
perm-tab-people = Ľudia
perm-tab-people-sub = Priradiť používateľovi rolu
perm-tab-access = Prístup
perm-tab-access-sub = Čo rola môže robiť
perm-unavailable-title = Oprávnenia nie sú dostupné
perm-update-error = Oprávnenia sa nepodarilo aktualizovať
perm-forbidden = Tento účet nespravuje ani roly, ani používateľov.
perm-err-missing-session = Chýbajúca relácia
perm-err-nothing-to-change = Nie je čo meniť: formulár neobsahoval žiadne oprávnenia.
perm-err-bad-pair = '{ $value }' nie je dvojica objekt|akcia.
perm-err-not-editable-role = '{ $role }' nie je rola, ktorú môžete upravovať.
perm-err-neither-grant-nor-revoke = '{ $value }' nie je ani grant, ani zrušenie.
perm-err-grant-failed = Udeľovanie { $action } na { $object } zlyhalo: { $error }
perm-err-revoke-failed = Rušenie { $action } na { $object } zlyhalo: { $error }
perm-err-bad-starter-access = '{ $value }' nie je úroveň štartovacieho prístupu.
perm-role-created-grant-failed = Rola '{ $role }' bola vytvorená, ale udeľovanie { $action } na { $object } zlyhalo: { $error }
perm-role-reason-outranks-you = má vyššiu úroveň ako vy
perm-role-reason-built-in = vstavaná
perm-role-reason-still-assigned = stále priradená

roles-description = Rola je pomenovaná množina oprávnení. Ľuďom sa prideľujú roly; rolam sa prideľuje prístup.
roles-updated-notice = Roly aktualizované. Prihlásené relácie zostávajú platné a zmenu zachytia pri najbližšej požiadavke.
roles-new-heading = Nová rola
roles-new-hint = Dedičnosť z inej roly dá novej role všetko, čo má tá rola, a udržiava ju v súlade, keď sa tá rola zmení. Štartovací prístup je skratka pre dva bežné prípady; čokoľvek užšie je pár klikov na karte Prístup.
roles-name = Názov
roles-inherits-from = Dedi z
roles-inherits-none = Nič — začína prázdna
roles-starter-access = Štartovací prístup
roles-access-none = Žiadny — udeľte ho na karte Prístup
roles-access-read = Čítať všetko
roles-access-full = Čítať a zapisovať všetko
roles-create-button = Vytvoriť rolu
roles-existing = Existujúce roly
roles-th-role = Rola
roles-th-kind = Druh
roles-th-inherits = Dedi z
roles-th-people = Ľudia
roles-th-access = Prístup
roles-th-remove = Odstrániť
roles-built-in = vstavaná
roles-edit-access = Upraviť prístup

users-description = Priraďte používateľovi rolu. Čo rola môže robiť, sa určí raz, na karte Prístup.
users-updated-notice = Aktualizované. Najbližšia požiadavka danej osoby použije novú rolu; nemusí sa znova prihlasovať.
users-heading = Používatelia
users-outrank-hint = Môžete meniť len niekoho, koho rola je nižšia ako vaša — tu { $editable } z { $total }.
users-th-user = Používateľ
users-th-email = E-mail
users-th-role = Rola
users-th-change = Zmeniť rolu
users-th-reset = Obnoviť heslo
users-assign = Priradiť
users-confirm = Potvrdiť
users-reset = Obnoviť

grants-description = Čo rola môže robiť s údajmi. Každý, kto rolu drží, dostane presne toto.
grants-updated-notice = Prístup aktualizovaný. Platí od najbližšej požiadavky každého držiteľa roly.
grants-no-role = Nie je čo upravovať
grants-no-role-hint = Nie je tu žiadna rola s nižšou úrovňou ako vaša. <a href="/permissions/roles">Vytvorte jednu</a> najprv.
grants-role-heading = Rola
grants-editing = Upravujete
grants-inherits-prefix = → dedí
grants-inherits-parent = <strong>{ $role }</strong> dedí všetko, čo má <strong>{ $parent }</strong>. Dedený prístup sa zobrazuje nižšie, ale mení sa na nadradenej role.
grants-inherits-none = <strong>{ $role }</strong> nededí nič, takže všetko, čo vidíte nižšie, je všetko, čo má.
grants-structural-hint = Táto rola navrhuje systém a nikdy nemôže zapisovať riadkové údaje, takže je otvorený len stĺpec na čítanie.
grants-shortcuts = Skratky
grants-shortcuts-hint = Udeľujú zástupné objekty, takže naďalej pokrývajú profily a tabuľky vytvorené neskôr.
grants-full-access-everything = Úplný prístup ku všetkému
grants-remove-all-access = Odstrániť všetok prístup
grants-everything-everywhere = Všetko, všade
grants-profile-prefix = Profil:
grants-read-only = Iba na čítanie
grants-full-access = Úplný prístup
grants-clear = Vyčistiť
grants-th-object = Objekt
grants-th-row = Riadok
grants-cell-unavailable = Pre túto rolu nie je dostupné
grants-cell-direct = Drží priamo — kliknutím zrušíte
grants-cell-inherited = zdedené: pokrýva to nadradená rola alebo širší grant
grants-cell-grant = Kliknutím udelíte
grants-all = Všetko
grants-none = Nič
grants-read-everything-hint = Čítanie na každom profile, denníku a devízovom kurze
grants-full-everything-hint = Každá akcia, ktorú rola môže držať, na každom profile
grants-remove-all-hint = Odvolať každý grant, ktorý táto rola drží priamo
grants-read-only-hint = Čítanie všetkého tu
grants-full-access-hint = Každá akcia, ktorú rola môže držať, na všetkom tu
grants-clear-hint = Odvolať všetko, čo táto rola drží priamo tu
grants-all-hint = Udeliť každú akciu dostupnú na tomto objekte
grants-none-hint = Odvolať priame granty tohto objektu
grants-everything-title = Všetko
grants-label-all-tables = Všetky tabuľky
grants-note-all-tables = Každá tabuľka v každom profile vrátane tých, ktoré pribudnú neskôr.
grants-label-all-journals = Všetky denníky
grants-note-all-journals = Účtovný denník každého profilu.
grants-label-all-rates = Všetky devízové kurzy
grants-note-all-rates = Oficiálne kurzy importuje server, takže ich možno len čítať.
grants-note-profile-tables = Každá tabuľka v tomto profile vrátane tých, ktoré pribudnú neskôr.
grants-label-journal = Denník
grants-note-journal = Účtovný denník tohto profilu.
grants-label-rates = Devízové kurzy
grants-note-rates = Importuje server, takže jediným grantom je čítanie.
grants-note-table = Táto tabuľka a celá jej šablónová rodina.

# --- Analytika ---------------------------------------------------------------
analytics-title = Analytika
analytics-eyebrow = Reportovanie
analytics-description = Dotazujte sa na read-only analytické API a výsledok zobrazte v grafe.
analytics-available-data = Dostupné údaje
analytics-load-hint = Načítajte profil, aby ste videli aliasy tabuliek a stĺpcov, ktoré analytický SQL akceptuje.
analytics-profile = Profil
analytics-loading-profiles = Načítavajú sa profily…
analytics-load-schema = Načítať schému
analytics-no-schema = Nie je načítaná žiadna schéma.
analytics-chart = Graf
analytics-chart-bar = Stĺpcový
analytics-chart-line = Čiarový
analytics-chart-pie = Koláčový
analytics-chart-scatter = Bodový
analytics-chart-table = Tabuľka
analytics-max-rows = Maximálny počet riadkov
analytics-sql = SQL
analytics-sql-placeholder = Načítajte schému a potom vyberte štartovací dotaz alebo napíšte SELECT dotaz
analytics-run-query = Spustiť dotaz
analytics-running = Spúšťa sa…
analytics-no-tables = Tento profil nemá analytické tabuľky.
analytics-tables-available = { $count ->
    [one] k dispozícii { $count } tabuľka
    [few] k dispozícii { $count } tabuľky
   *[other] k dispozícii { $count } tabuliek
}
analytics-use-starter = Použiť štartovací dotaz
analytics-links = Odkazy
analytics-required = povinné
analytics-llm-context = Kontext schémy pre LLM
analytics-llm-hint = Skopírujte celý tento text a zahrňte ho, keď požiadate LLM o napísanie dotazu.
analytics-copy-context = Kopírovať kontext
analytics-copied = Skopírované
analytics-load-error = Profily sa nepodarilo načítať: { $message }
analytics-no-profiles = Nie sú k dispozícii žiadne profily
analytics-choose-profile = Vyberte profil…
analytics-sign-in = Prihláste sa, aby ste videli profily, ktoré môžete čítať.
analytics-err-profile-required = Zadajte názov profilu na načítanie jeho schémy
analytics-err-input-required = Vyžadujú sa názov profilu a SQL
analytics-err-chart-columns = Grafy vyžadujú aspoň dva výsledné stĺpce
analytics-err-chart-type = Neznámy typ grafu
analytics-not-signed-in = Nie ste prihlásený na { $action }.
analytics-action-loading-schema = načítavanie schémy
analytics-action-running-query = spúšťanie dotazu
analytics-result-meta = { $rows ->
    [one] { $rows } riadok za { $elapsed } ms
    [few] { $rows } riadky za { $elapsed } ms
   *[other] { $rows } riadkov za { $elapsed } ms
}
analytics-result-meta-truncated = { $rows ->
    [one] { $rows } riadok za { $elapsed } ms (skrátené)
    [few] { $rows } riadky za { $elapsed } ms (skrátené)
   *[other] { $rows } riadkov za { $elapsed } ms (skrátené)
}

# --- Import / export ---------------------------------------------------------
transfer-eyebrow = Prenos údajov
import-title = Import CSV
import-lead = Import pripravíte v troch krokoch: vyberiete tabuľku a odovzdáte súbor, poviete, odkiaľ berie hodnotu každý stĺpec tabuľky, a výsledok si pozriete skôr, než sa čokoľvek zapíše.
import-scope = Rozsah
import-choose-scope = Vyberte globálne alebo profil
import-target-tables = Cieľová tabuľka
import-choose-table = Vyberte tabuľku
import-csv-file = Súbor CSV
import-date-format = Formát dátumu
import-date-format-yy-mm-dd = YY-MM-DD (26-08-18)
import-date-format-dd-mm-yy = DD-MM-YY (18-08-26)
import-date-format-yyyy-mm-dd = YYYY-MM-DD (2026-08-18)
import-date-format-dd-mm-yyyy = DD-MM-YYYY (18-08-2026)
import-date-format-hint = Používa sa pre stĺpce DATE. Jiff rozvinie hodnoty YY 69–99 na roky 1969–1999 a 00–68 na 2000–2068 a potom každý dátum pred importom normalizuje.
import-csv-data = Údaje CSV
import-csv-format-hint = Prvý riadok sa zvyčajne použije ako názvy stĺpcov súboru. Použite CSV v UTF-8 s oddeľovačom čiarka a každé pole uzavrite do dvojitých úvodzoviek, napríklad: "hl","he","s"
import-continue = Pokračovať
import-carried = Import do tabuľky { $table } v rozsahu { $scope }.
import-error-title = CSV sa nepodarilo importovať
import-import-rows = Importovať
import-failure-no-rows-message = Nič sa neimportovalo. Zlyhal riadok CSV { $row }.
    Backend: { $error }
import-err-bad-date = Riadok CSV { $row }, stĺpec { $column }: „{ $value }“ nie je platný dátum vo formáte { $format }.
import-success-title = Import dokončený
import-success-message = Vložený { $inserted ->
    [one] { $inserted } riadok
   *[other] { $inserted } riadkov
} do tabuľky { $table }, z { $source_rows ->
    [one] { $source_rows } pripraveného riadka
   *[other] { $source_rows } pripravených riadkov
}.

# --- Import počas behu ------------------------------------------------------
import-progress-heading = Importuje sa do { $table }
import-progress-rows = Pripravených { $inserted } z { $total } riadkov
import-progress-label = Priebeh importu
import-progress-elapsed = Uplynulo
import-progress-rate = Rýchlosť
import-progress-remaining = Zostáva
import-progress-rate-value = { $rows } riadkov/s
import-progress-seconds = { $seconds } s
import-progress-minutes = { $minutes } m { $seconds } s
import-progress-unknown-yet = —
import-progress-hint = Import beží na serveri a pokračuje, aj keď túto stránku zavriete. Táto karta sa aktualizuje každú sekundu.
import-progress-gone = Tento import sa už nesleduje. Buď skončil pred viac ako piatimi minútami, alebo bol spustený v inej relácii.
import-progress-done-close = Zavrieť
import-err-already-running = Jeden import už beží. Počkajte, kým skončí, a až potom spustite ďalší.

# --- Krok 2: mapovanie -----------------------------------------------------
import-mapping-heading = Priraďte stĺpce CSV do tabuľky { $table }
import-mapping-hint = Nič sa nenamapuje, kým to nevyberiete. Namapujte celý súbor podľa poradia, alebo vyberte stĺpce CSV a pustite ich na stĺpec tabuľky, ktorým majú začať.
import-mapping-rows = Súbor obsahuje { $rows } riadkov údajov.
import-summary-mapped-short = namapovaných
import-summary-attention-short = stĺpcov tabuľky bez mapovania
import-csv-columns = Nájdené stĺpce CSV
import-csv-columns-hint = Kliknite na stĺpec, Ctrl/Cmd-kliknutím pridajte ďalšie alebo Shift-kliknutím vyberte rozsah; potom kliknite na stĺpec tabuľky, ktorým má výber začať, alebo ho naň potiahnite. Malý text je prvá hodnota údajov.
import-select-all-columns = Vybrať všetky
import-clear-selection = Zrušiť výber
import-map-in-order = Namapovať podľa poradia
import-clear-all-mappings = Zrušiť všetky mapovania
import-table-columns = Pôvodné stĺpce tabuľky
import-table-columns-hint = Zobrazený je každý stĺpec tabuľky. Ak ho zámerne nechcete importovať, ponechajte riadok ako „Nenamapované“.
import-drag-source = Namapovať stĺpec CSV { $column }
import-destination-unmapped = Nenamapované — ponechať prázdne
import-value-from = Berie hodnoty z
import-clear-mapping = Zrušiť
import-th-destination = Stĺpec tabuľky
import-th-required = Povinný
import-th-source = Berie hodnotu z
import-th-example = Ukážka
import-th-status = Stav
import-source-none = Preskočiť tento stĺpec súboru
import-source-column = Stĺpec { $position }
import-required-short = povinný
import-status-mapped = Namapované
import-status-duplicate = Rovnaký názov je použitý dvakrát
import-status-unmapped = Nenamapované
import-status-near = Podobá sa na
import-status-near-match = Podobá sa na { $column }
import-source-option = { $name } — pozícia { $position }
import-source-unnamed = pozícia { $position }
import-back-to-source = Späť na súbor
import-to-preview = Pripraviť a zobraziť

# --- Krok 3: náhľad --------------------------------------------------------
import-preview-heading = Pripravený import pre tabuľku { $table }
import-summary-rows = Riadky zdroja
import-summary-columns-used = Namapované stĺpce tabuľky
import-summary-ignored = Ignorované zdrojové stĺpce
import-summary-empty = Nenamapované stĺpce tabuľky odoslané prázdne
import-summary-missing-required = Tento import ich nevypĺňa a tabuľka ich deklaruje ako NOT NULL: { $columns }. Ak tieto stĺpce nemajú predvolenú hodnotu, server riadky odmietne.
import-preview-more-rows = Ďalších { $rows } riadkov je pripravených a tu sa nezobrazuje.
import-prepared-csv = Pripravené CSV
import-prepared-csv-hint = Toto je súbor, ktorý sa importuje, a ten istý súbor, ktorý odovzdá stiahnutie.
import-download-prepared = Stiahnuť pripravené CSV
import-back-to-mapping = Späť na mapovanie

# --- Odmietnutia -----------------------------------------------------------
import-err-select-profile = Vyberte rozsah.
import-err-tables-required = Vyberte cieľovú tabuľku.
import-err-csv-required = Vyberte súbor CSV alebo vložte údaje CSV.
import-err-unknown-profile = Neznámy rozsah.
import-err-tables-not-in-profile = Cieľová tabuľka nepatrí do vybraného rozsahu.
import-err-missing-structure = Backend vynechal požadovanú štruktúru tabuľky.
import-err-no-importable-columns = Tabuľka '{ $table }' nemá žiadne stĺpce, do ktorých by import mohol zapisovať.
import-err-csv-row = Riadok { $row }: { $error }
import-err-row-width = Každý riadok musí obsahovať toľko hodnôt ako hlavička. Hlavička má { $expected } a neskorší riadok má { $found }.
import-err-no-data-rows = Súbor potrebuje riadok hlavičky a pod ním aspoň jeden riadok údajov.
import-err-mapping-empty = Žiadny stĺpec tabuľky nie je namapovaný, takže nie je čo importovať.
import-err-source-used-twice = Zdrojový stĺpec '{ $name }' na pozícii { $position } sa používa pre dva stĺpce tabuľky. Zdrojový stĺpec môže naplniť len jeden stĺpec tabuľky.
import-err-destination-used-twice = Stĺpec tabuľky '{ $column }' je namapovaný viac ako raz. Stĺpec tabuľky môže prijať len jeden zdrojový stĺpec.
import-err-source-position-missing = Stĺpec '{ $column }' má brať pozíciu { $position }, a súbor má len { $positions }. Pripravte mapovanie znova.
import-err-destination-missing = Namapovaný stĺpec už v tabuľke '{ $table }' neexistuje alebo do neho už import nemôže zapisovať. Pripravte mapovanie znova.
import-err-missing-type = Chýba typ stĺpca '{ $column }'
import-err-permission = Vyžaduje sa oprávnenie na import. Tabuľka navyše potrebuje oprávnenie na vkladanie, aby sa do nej dalo načítať.
import-err-unterminated-quote = CSV obsahuje neuzavretú úvodzovkovú hodnotu.
import-err-strict-csv = Neplatný formát CSV. Každé pole musí byť uzavreté v dvojitých úvodzovkách, polia musia byť oddelené čiarkami a každý záznam musí zostať na jednom riadku.
import-err-empty = CSV je prázdny.
import-err-bad-boolean = Neplatná boolovská hodnota '{ $value }'
import-err-bad-integer = Neplatná celočíselná hodnota '{ $value }'

export-title = Export CSV
export-lead = Súbor sa generuje z živých údajov tabuliek cez gRPC.
export-scope = Rozsah
export-choose-scope = Vyberte globálne alebo profil
export-tables = Tabuľka
export-choose-table = Vyberte tabuľku
export-include-system = Zahrnúť systémové stĺpce
export-include-system-hint = Do súboru pridá id, deleted a row_revision. Import ich ignoruje.
export-error-title = CSV sa nepodarilo exportovať
export-download = Stiahnuť CSV
export-err-select-profile = Vyberte rozsah.
export-err-tables-required = Vyberte tabuľku.
export-err-unknown-profile = Neznámy rozsah.
export-err-tables-not-in-profile = Tabuľka nepatrí do vybraného rozsahu.
export-err-missing-structure = Backend vynechal požadovanú štruktúru tabuľky.
export-err-negative-count = Backend vrátil záporný počet riadkov.
export-err-range = Export presahuje podporovaný rozsah pozícií riadkov.
export-err-permission = Vyžaduje sa oprávnenie na export. Tabuľka navyše potrebuje oprávnenie na čítanie, aby sa dala stiahnuť.

# --- Pridať logiku ------------------------------------------------------------
add-logic-title = Pridať logiku
add-logic-eyebrow = Vypočítaný stĺpec
add-logic-lead = Vytvorte alebo aktualizujte Steel skript cez existujúcu službu skriptov tabuliek.
add-logic-table = Tabuľka
add-logic-choose-table = Vyberte tabuľku
add-logic-name = Názov logiky
add-logic-target-column = Cieľový stĺpec
add-logic-script = Steel výraz
add-logic-description = Popis
add-logic-error-title = Logiku sa nepodarilo uložiť
add-logic-save = Uložiť logiku
add-logic-success-title = Logika uložená
add-logic-saved = Skript #{ $id } bol uložený.
add-logic-saved-warnings = Skript #{ $id } bol uložený. Upozornenia: { $warnings }
add-logic-err-select-table = Vyberte cieľovú tabuľku.
add-logic-err-target-column = Zadajte cieľový stĺpec.
add-logic-err-script = Zadajte Steel výraz.
add-logic-err-script-paren = Steel výraz musí začínať `(`.
add-logic-err-permission = Vyžaduje sa oprávnenie na správu skriptov.

# --- Nástroj na pridávanie tabuľky --------------------------------------------
add-table-title = Pridať tabuľku
add-table-eyebrow = Definícia tabuľky
add-table-lead = Vyberte, či tabuľka patrí jednému profilu alebo je dostupná všetkým profilom, a potom pridajte jej stĺpce. Po vytvorení môžete priradiť počiatočné oprávnenia rolám.
builder-err-title = Tabuľku sa nepodarilo vytvoriť
builder-err-permission = Vyžaduje sa oprávnenie na správu tabuliek.
builder-err-backend-no-create = Backend nevytvoril tabuľku.
builder-could-not-continue = Nedá sa pokračovať
builder-draft-updated = Návrh aktualizovaný
builder-table-details = Podrobnosti tabuľky
builder-scope-question = Kde má byť táto tabuľka dostupná?
builder-scope-profile = Jeden profil
builder-scope-profile-hint = Túto tabuľku môže používať len vybraný profil.
builder-scope-global = Všetky profily
builder-scope-global-hint = Túto zdieľanú tabuľku môže používať každý profil.
builder-which-profile = Ktorý profil?
builder-choose-profile = Vyberte profil
builder-new-profile = Nový profil…
builder-new-profile-name = Názov nového profilu
builder-accounting-currency = Účtovná mena
builder-accounting-currency-hint = Vybraný počiatočný zdroj kurzov musí zverejňovať priamy kurz medzi touto menou a každou počiatočnou cudzou menou. Ďalšie zdroje a meny možno pridať neskôr.
builder-table-name = Názov tabuľky
builder-add-column-heading = Pridať stĺpec
builder-add-column-button = Pridať stĺpec
builder-shared-table-hint = Zdieľaná tabuľka nevedie vlastné účtovníctvo, takže stĺpce ACCOUNTING, ACCOUNTING_TRANSFER a kvantitatívnej evidencie sa tu neponúkajú — každý z nich sa účtuje do denníka jedného profilu.
builder-compound-intro = je definičný riadok, nie vlastný stĺpec. Jeho pridaním tabuľka získa:
builder-inherits-currency-hint = držané v mene a zaokrúhlení zvolených vyššie
builder-account-system-hint = systémový stĺpec — účet, na ktorý sa účtuje každý riadok, zapisovaný ako <code>account</code>
builder-rename-generated-hint = Každému z nich môžete dať vlastný názov v časti <em>Premenovať generované stĺpce</em> hneď po pridaní riadku; prázdne pole ponechá názov zobrazený tu.
builder-reserved-hint = Tieto názvy sú vyhradené: žiadny vlastný stĺpec ich nesmie použiť a tabuľka môže obsahovať len jeden <code>{ $type }</code>. Umiestnia sa na miesto tohto riadku v zozname stĺpcov a dajú sa s ním presúvať.
builder-columns-heading = Stĺpce
builder-no-columns = Zatiaľ žiadne stĺpce. Popíšte jeden vyššie a stlačte
builder-columns-order-hint = Stĺpce sa vytvárajú v tomto poradí. Šípkami môžete jeden presunúť.
builder-th-order = Poradie
builder-th-name = Názov
builder-th-type = Typ
builder-th-indexed = Indexovaný
builder-th-options = Možnosti
builder-move-up = Posunúť { $name } hore
builder-move-down = Posunúť { $name } dole
builder-renamed-to = premenovaný na { $alias }
builder-rename-generated = Premenovať generované stĺpce
builder-rename-generated-hint2 = Tieto stĺpce pochádzajú z definičných riadkov vyššie. Dajte niektorému vlastný názov, alebo ho nechajte prázdny, aby zostal zobrazený názov.
builder-rename-aria = Premenovať { $name }
builder-apply-names = Použiť názvy
builder-row-display = Stĺpce identifikujúce riadok
builder-row-display-hint = Čo používateľom identifikuje riadok, v zvolenom poradí. Výberom <code>id</code> sa zoznam vyprázdni.
builder-preview = Náhľad definície tabuľky
builder-preview-th-column = Stĺpec
builder-preview-th-type = Typ
builder-preview-th-options = Možnosti
builder-preview-th-source = Zdroj
builder-preview-primary-key = primárny kľúč
builder-preview-default-false = predvolene false
builder-preview-not-null-1 = not null, predvolene 1
builder-preview-current-time = aktuálny čas
builder-preview-account-option = not null, → účty, zapisované ako { $field }
builder-option-indexed = indexovaný
builder-create-table = Vytvoriť tabuľku
builder-status-generated-keep = Generované stĺpce si ponechávajú svoje názvy.
builder-status-generated-one = Premenovaný 1 generovaný stĺpec.
builder-status-generated-many = { $count ->
    [one] Premenovaný { $count } generovaný stĺpec
    [few] Premenované { $count } generované stĺpce
   *[other] Premenovaných { $count } generovaných stĺpcov
}.

draft-err-profile-name = Zadajte názov nového profilu.
draft-err-table-conflict-global = Tabuľka s názvom `{ $name }` už existuje. Názov zdieľanej tabuľky musí byť voľný v každom profile.
draft-err-table-conflict = Tabuľka s názvom `{ $name }` už existuje v profile `{ $profile }`, alebo je zdieľaná všetkými profilmi.
draft-err-no-columns = Pred uložením pridajte aspoň jeden stĺpec.
draft-err-ragged-columns = Odoslané údaje o stĺpcoch sú neúplné: odoslaných bolo { $posted } stĺpcov, ale iba { $kept } má všetky polia. Každý stĺpec potrebuje názov, typ, indexovanie, kvantitatívnu evidenciu, povinnosť, zaokrúhľovanie a menu.
draft-err-alias-taken = Alias `{ $alias }` pre generovaný stĺpec `{ $source }` už používa iný stĺpec.
draft-err-accounting-currency = Účtovná mena musí byť trojpísmenový kód ISO-4217

schema-status-column-added = Stĺpec `{ $name }` pridaný.
schema-status-column-removed = Stĺpec `{ $name }` odstránený.
schema-status-column-moved-up = Stĺpec `{ $name }` posunutý hore.
schema-status-column-moved-down = Stĺpec `{ $name }` posunutý dole.

schema-err-both-name-type = Vyžaduje sa názov stĺpca aj typ stĺpca.
schema-err-creation-only = Stĺpec typu { $type } možno vybrať len pri vytváraní tabuľky.
schema-err-column-exists = Stĺpec s názvom `{ $name }` už existuje.
schema-err-generated-exists = `{ $type }` generuje stĺpec s názvom `{ $generated }` a tabuľka ho už má.
schema-err-ql-types = Stĺpce kvantitatívnej evidencie musia používať { $types }
schema-err-column-ql-types = Stĺpec `{ $name }`: stĺpce kvantitatívnej evidencie musia používať { $types }
schema-err-column-prefix = Stĺpec `{ $name }`: { $error }
schema-err-link-not-valid = `link` nie je platný typ stĺpca.
schema-err-link-target-needed = `link` vyžaduje odkazovanú tabuľku.
schema-err-generated-type = `{ $type }` je typ stĺpca, ktorý generuje backend.
schema-err-invalid-type = `{ $type }` nie je platný typ stĺpca.
schema-err-account-link = Vzťah účtu je zabudovaný do ACCOUNTING a nemožno ho deklarovať ako odkaz.
schema-err-link-self = Odkaz `{ $column }` nemôže ukazovať na vytváranú tabuľku.
schema-err-column-gone = Tento stĺpec už neexistuje.
schema-err-link-indexed = Odkaz `{ $name }` je indexovaný automaticky a nemožno ho indexovať znova.
schema-err-definition-indexed = `{ $name }` je definičný riadok, nie stĺpec, takže ho nemožno indexovať.
schema-err-currency-only = Stĺpec `{ $name }`: mena patrí len typu stĺpca, ktorý ju vyžaduje.
schema-err-name-twice = `{ $name }` pomenúva viac ako jeden stĺpec tejto tabuľky.
schema-err-currency-code = Mena musí byť trojpísmenový kód ISO-4217
schema-err-profile-only-type = Zdieľaná tabuľka nemôže používať { $type }: účtuje do denníka jedného profilu a zdieľaná tabuľka patrí každému profilu.
schema-err-shared-ql = Stĺpec `{ $name }`: zdieľaná tabuľka nemôže viesť kvantitatívnu evidenciu, ktorá patrí jednému profilu.
schema-err-profile-reserved = Tento názov profilu je vyhradený PostgreSQL.
schema-err-table-name-too-long = Názov tabuľky nemôže byť dlhší ako { $limit } znakov, pretože indexy jej stĺpcov sú pomenované po nej.
schema-err-table-name-reserved = `{ $name }` je názov tabuľky, ktorú dostane každý profil, takže ho nemožno použiť.

error-identifier-empty = { $label } nemôže byť prázdne.
error-unknown = An unexpected error occurred.
error-identifier-whitespace = { $label } nesmie začínať ani končiť medzerou.
error-identifier-underscore = { $label } nesmie začínať podčiarkovníkom.
error-identifier-number = { $label } nesmie začínať číslom.
error-identifier-too-long = { $label } nesmie byť dlhšie ako { $limit } znakov.
error-identifier-charset = { $label } môže obsahovať len malé písmená, číslice a podčiarkovník.
error-table-name-charset = { $label } môže obsahovať len ASCII písmená, číslice, podčiarkovníky a pomlčky.
error-table-name-boundary = { $label } musí začínať a končiť písmenom alebo číslicou.
error-alias-charset = { $label } musí obsahovať písmeno, číslo, interpunkciu alebo symbol mimo emoji a nesmie obsahovať riadiace znaky.
error-alias-too-long = { $label } nesmie byť dlhšie ako { $limit } bajtov UTF-8.
error-identifier-reserved = { $label } používa vyhradený názov.

# --- Pridať validáciu ----------------------------------------------------------
validation-eyebrow = Validácia
validation-library-eyebrow = Globálna knižnica validácií
validation-field-title = Pridať validáciu poľa
validation-field-lead = Pripojte validáciu k jednému stĺpcu jednej tabuľky.
validation-rule-title = Pridať opakovane použiteľné validačné pravidlo
validation-rule-lead = Pomenované pravidlo, z ktorého môžu validačné sady skladať, nezávislé od akejkoľvek tabuľky.
validation-set-title = Pridať validačnú sadu
validation-set-lead = Zostavte usporiadanú sadu z existujúcich názvov opakovane použiteľných pravidiel.
validation-profile = Profil
validation-table = Tabuľka
validation-column = Stĺpec
validation-apply-set = Namiesto toho použiť pomenovanú validačnú sadu
validation-apply-set-placeholder = Nechajte prázdne, aby sa uložili pravidlá nižšie
validation-error-title = Validáciu sa nepodarilo uložiť
validation-success-title = Validácia uložená
validation-save = Uložiť validáciu
validation-rule-name = Názov pravidla
validation-description = Popis
validation-save-rule = Uložiť pravidlo
validation-set-name = Názov sady
validation-reusable-rules = Opakovane použiteľné pravidlá
validation-reusable-rules-hint = Oddeľte čiarkami a aplikujú sa v tomto poradí.
validation-save-set = Uložiť sadu
validation-position-rules = Pravidlá pozícií
validation-position-rules-hint = Jeden na riadok: pozícia | obmedzenie. Pozície: 0, 0-3, 4+ alebo 1,3,5. Obmedzenia: alphabetic, numeric, alphanumeric, exact=x, one-of=a,b, regex=…
validation-pattern-description = Popis vzoru
validation-min-length = Minimálna dĺžka
validation-max-length = Maximálna dĺžka
validation-warn-at = Hranica upozornenia
validation-count-mode = Režim počítania
validation-count-chars = Znaky
validation-count-bytes = Bajty
validation-count-display-width = Zobrazovaná šírka
validation-allowed-values = Povolené hodnoty
validation-display-mask = Zobrazovacia maska
validation-mask-input-char = Vstupný znak masky
validation-mask-template-char = Šablónový znak masky
validation-required = Povinné
validation-allow-empty = Povoliť prázdne
validation-case-insensitive = Nerozlišovať veľkosť písmen
validation-external = Externá validácia
validation-lock = Zamknúť konfiguráciu
validation-err-at-least-one-rule = Zadajte aspoň jeden názov opakovane použiteľného pravidla.
validation-err-enter = Zadajte { $label }.
validation-err-non-negative = { $label } musí byť nezáporné celé číslo.
validation-err-min-max = Minimum nemôže byť väčšie ako maximum.
validation-err-pattern-line = Riadok vzoru { $line } musí používať `pozícia | obmedzenie`.
validation-err-range-start = Začiatok rozsahu vzoru nemôže presiahnuť jeho koniec.
validation-err-bad-position = Neplatná pozícia vzoru '{ $value }'.
validation-err-bad-constraint = Neznáme obmedzenie znakov '{ $value }'.
validation-err-permission = Vyžaduje sa oprávnenie na správu validácií.

# Pracovisko správy konverzných kurzov
rates-title = Konverzné kurzy
rates-eyebrow = Pracovisko správcu
rates-description = Nastavte meny profilov, skontrolujte auditné dôkazy a sledujte poskytovateľov.
rates-updated = Konverzné kurzy boli aktualizované
rates-could-not-continue = Operáciu sa nepodarilo dokončiť
rates-sections = Časti pracoviska konverzných kurzov
rates-tab-configuration = Konfigurácia
rates-tab-configuration-sub = Meny a poskytovatelia
rates-tab-evidence = Dôkazy
rates-tab-evidence-sub = Kontrola uloženého výsledku
rates-tab-providers = Dostupnosť
rates-tab-providers-sub = Stav a aktualizácie
rates-profile-configuration = Konfigurácia profilu
rates-no-profiles = Nie sú dostupné žiadne účtovné profily.
rates-profile = Profil
rates-accounting-currency = Účtovná mena
rates-immutable = po vytvorení profilu sa nemení
rates-configured-currencies = Cudzie meny
rates-registered-providers = Dostupní poskytovatelia
rates-no-foreign-currencies = Pre tento profil zatiaľ nie je nastavená žiadna cudzia mena.
rates-foreign-currency = Cudzia mena
rates-default-provider = Predvolený poskytovateľ
rates-providers = Poskytovatelia
rates-coverage = Overené pokrytie
rates-ready = Pripravené
rates-importing = Neúplné pokrytie
rates-make-default = Nastaviť ako predvolené
rates-add-binding = Pridať poskytovateľa meny
rates-append-only-hint = Konfigurácia sa iba rozširuje: pridajte ďalšieho poskytovateľa alebo nastavte existujúceho ako predvoleného. Existujúce väzby sa nenahrádzajú.
rates-provider = Poskytovateľ
rates-choose-provider = Vyberte poskytovateľa
rates-make-default-now = Použiť tohto poskytovateľa pre budúce konverzie
rates-reason = Dôvod
rates-rate-date = Použitý dátum kurzu
rates-evidence-lookup = Vyhľadanie dôkazov
rates-evidence-hint = Vyhľadajte presnú históriu konverzií jednej bunky tabuľky a jej revízií.
rates-table = Tabuľka
rates-record-id = ID záznamu
rates-column = Stĺpec
rates-find-evidence = Nájsť dôkazy
rates-no-exchange = Táto bunka neobsahuje konverziu výmenného kurzu.
rates-no-evidence = Bunka podporuje konverziu, ale nebol zaznamenaný žiadny dôkaz.
rates-revision = Revízia riadka
rates-conversion = Konverzia
rates-created = Zaznamenané
rates-more-evidence = Existujú ďalšie dôkazy; spresnite vyhľadávanie alebo pokračujte kurzorom API.
rates-provider-health = Možno účtovať cudzomenové záznamy?
rates-provider-health-hint = Aktuálna dostupnosť a posledná úspešná automatická aktualizácia.
rates-unavailable-title = Konverzné kurzy nie sú dostupné
rates-err-profile-missing = Vybraný profil už neexistuje. Zobrazuje sa prvý dostupný profil.
rates-err-record-id = ID záznamu musí byť kladné celé číslo.
rates-configuration-added = Poskytovateľ { $source } bol pridaný pre menu { $currency }.

# --- React/Tauri client chrome --------------------------------------------
common-back = Späť

common-dismiss = Zavrieť

common-discard = Zahodiť

common-save = Uložiť

common-saving = Ukladá sa…

common-loading = Načítava sa…

common-retry = Skúsiť znova

nav-home = Domov

nav-tables = Tabuľky

nav-record = Záznam

nav-search = Hľadať

nav-documents = Dokumenty

nav-history = História

nav-print = Tlač

nav-design = Návrh

nav-create-table = Vytvoriť tabuľku

nav-table-logic = Logika tabuľky

nav-validations = Validácie

nav-workspace = Pracovný priestor

nav-data-reports = Dáta a zostavy

nav-management = Správa

nav-settings = Nastavenia

nav-sign-out = Odhlásiť sa

nav-signed-in-as = Prihlásený ako { $username }

nav-account-menu = Ponuka účtu { $username }

nav-expand-sidebar = Rozbaliť bočný panel

nav-collapse-sidebar = Zbaliť bočný panel

nav-open = Otvoriť navigáciu

nav-close = Zavrieť navigáciu

nav-item-settings = Nastavenia: { $item }

app-loading = Načítava sa…

app-grants = { $count ->
    [one] { $count } oprávnenie
    [few] { $count } oprávnenia
   *[other] { $count } oprávnení
}

app-access-denied = Do tejto časti nemáte prístup

app-access-denied-help = Požiadajte administrátora o potrebné oprávnenie alebo sa prihláste s rolou, ktorá ho má.

app-role-permissions = Rola: { $role } · oprávnenia: { $count }

app-go-home = Prejsť domov

login-hero-title = Pokojné pracovné prostredie pre skutočné dáta.

login-hero-description = Pripojte sa k serveru, vyberte pracovný priestor a pracujte bez príkazového riadka.

login-welcome = Vitajte späť

login-description = Prihláste sa do pracovného priestoru komp_ac.

login-password-placeholder = Vaše heslo (voliteľné)

login-create-account = Vytvoriť účet

login-signing-in = Prihlasuje sa…

login-backend = Pripojenie k serveru

login-connecting-server = Pripája sa k serveru…

login-server-unreachable = Server zatiaľ nie je dostupný.

login-connecting = Pripája sa…

login-server = Server: { $endpoint } · { $status }

register-description = Nastavte prístup k pracovnému priestoru svojho tímu.

register-button = Vytvoriť účet

register-creating = Vytvára sa…

register-back-login = Späť na prihlásenie

settings-title = Nastavenia

settings-description = Upravte predvoľby a potom ich spolu uložte do config.toml.

settings-tab-appearance = Vzhľad

settings-tab-record = Záznam

settings-tab-connection = Pripojenie

settings-tab-language = Jazyk

settings-tab-account = Účet

settings-save-changes = Uložiť zmeny

settings-loading = Načítava sa konfigurácia…

settings-unavailable = Konfigurácia nie je dostupná.

settings-unsaved = Neuložené zmeny — aktuálne úpravy ešte nie sú zapísané na disk.

settings-saved = Všetky zmeny konfigurácie sú uložené.

settings-language-description = Vyberte jazyk aplikácie, ktorý sa použije po uložení nastavení.

settings-account = Účet

settings-account-description = Prihlásený ako { $username } · { $role }

settings-change-password = Zmeniť heslo

settings-change-password-description = Vyžaduje potvrdenie aktuálnym heslom.

# --- React state, validation, and notification messages -------------------
msg-the-shared-profile = the shared profile
msg-profile-s = profile(s) ·
msg-no-shared-profile-detected = no shared profile detected
msg-tables = tables
msg-select-a-profile = Vyberte profil
msg-no-dependencies = no dependencies
msg-select-a-table = Vyberte tabuľku
msg-choose-a-profile = Vyberte profil
msg-a-chart-needs-at-least-two-columns-category-and-value = Graf potrebuje aspoň dva stĺpce — kategóriu a hodnotu.
msg-failed-to-load-echarts = ECharts sa nepodarilo načítať
msg-loading = Načítava sa…
msg-load-catalog = Načítať katalóg
msg-table-s-available-click-a-column-to-insert-its-quoted-i = table(s) available · click a column to insert its quoted identifier into the SQL box
msg-columns = columns
msg-llm-context = LLM context
msg-running = Prebieha…
msg-run-query = Spustiť dopyt
msg-row-s = row(s) ·
msg-column-s = column(s)
msg-showing-first-500-of = Zobrazuje sa prvých 500 z
msg-rows = riadkov.
msg-column-names-start-with-a-lowercase-letter-and-contain- = Názvy stĺpcov začínajú malým písmenom a obsahujú malé písmená, číslice alebo podčiarkovníky.
msg-choose-another-table-as-the-link-target = Ako cieľ prepojenia vyberte inú tabuľku.
msg-money-and-accounting-columns-require-a-three-letter-cur = Peňažné a účtovné stĺpce vyžadujú trojpísmenový kód meny.
msg-only-money-and-accounting-columns-take-a-currency = Menu možno nastaviť iba peňažným a účtovným stĺpcom.
msg-column-staged = Stĺpec bol pripravený.
msg-invalid-or-reserved-table-name = Neplatný alebo vyhradený názov tabuľky.
msg-choose-or-enter-a-valid-profile-name = Vyberte alebo zadajte platný názov profilu.
msg-add-at-least-one-column = Pridajte aspoň jeden stĺpec.
msg-a-new-profile-requires-a-three-letter-accounting-curren = Nový profil vyžaduje trojpísmenový kód účtovnej meny.
msg-shared-tables-cannot-contain-profile-accounting-column- = Zdieľané tabuľky nemôžu obsahovať účtovné typy stĺpcov viazané na profil.
msg-columns-2 = Columns (
msg-creating = Vytvára sa…
msg-create-table = Vytvoriť tabuľku
msg-current-password-is-required = Aktuálne heslo je povinné
msg-new-password-must-be-at-least-8-characters = Nové heslo musí mať aspoň 8 znakov
msg-passwords-do-not-match = Heslá sa nezhodujú
msg-new-password-must-differ-from-the-current-password = Nové heslo sa musí líšiť od aktuálneho
msg-password-changed = Heslo bolo zmenené
msg-saving = Ukladá sa…
msg-change-password = Zmeniť heslo
msg-column-names-are-lowercase-letter-first-then-letters-di = Column names are lowercase: letter first, then letters, digits, underscores.
msg-a-link-needs-the-name-of-the-table-it-points-at = A link needs the name of the table it points at.
msg-money-columns-need-a-three-letter-iso-4217-currency-cod = MONEY columns need a three-letter ISO-4217 currency code.
msg-only-money-columns-take-a-currency = Only money columns take a currency.
msg-selected-column-for-removal-no-longer-exists-reload-and = Selected column for removal no longer exists — reload and try again.
msg-stage-an-addition-removal-or-table-rename-first = Stage an addition, removal, or table rename first.
msg-system-tables-cannot-be-modified = System tables cannot be modified.
msg-a-table-containing-rows-is-append-only-removals-and-ren = A table containing rows is append-only — removals and renames are not allowed.
msg-the-alias-is-empty-too-long-or-contains-unsupported-cha = The alias is empty, too long, or contains unsupported characters.
msg-this-column-cannot-be-renamed = This column cannot be renamed.
msg-saved = Saved.
msg-order-saved = Order saved.
msg-system-tables-cannot-be-deleted = System tables cannot be deleted.
msg-designing = Designing
msg-contains-rows-append-only = contains rows — append-only
msg-empty-table = empty table
msg-system-table-read-only = · system table (read-only)
msg-staged-additions = Staged additions (
msg-applying = Applying…
msg-apply-structural-changes = Apply structural changes
msg-profile-names-follow-the-same-lowercase-rules = Profile names follow the same lowercase rules.
msg-working = Working…
msg-copy-profile = Copy profile
msg-table-name-required = Table name required
msg-invoice-template-tables-generated = Invoice template tables generated.
msg-the-template-was-refused = The template was refused.
msg-generate = Generate
msg-deleting = Deleting…
msg-delete-this-table = Delete this table
msg-choose-a-workspace-and-table-first-home-tables-open = Choose a workspace and table first (Home → Tables → Open).
msg-item-s = item(s)
msg-load-documents = Load documents
msg-v = v
msg-no-documents-load-to-fetch = No documents. Load to fetch.
msg-no-documents-match-the-filter = No documents match the filter.
msg-snapshot = Snapshot
msg-profile-and-table-are-required-for-preview = Profile and table are required for preview
msg-preview-is-empty-table-has-no-rows = Preview is empty — table has no rows.
msg-profile-and-table-are-required-for-export = Profile and table are required for export
msg-choose-a-directory = Choose a directory
msg-filename-is-required = Filename is required
msg-include-system-columns-id-deleted-row-revision = Include system columns (id, deleted, row_revision)
msg-total-row-s = total row(s)
msg-raw-preview-lines = Raw preview lines (
msg-archived-row-s = archived row(s)
msg-searching = Searching…
msg-search = Search
msg-searching-archived-rows = Searching archived rows…
msg-no-archived-rows-yet = No archived rows yet
msg-no-archived-rows-match-this-query = No archived rows match this query.
msg-archive-a-record-on-the-record-page-to-see-it-here-then = Archive a record on the Record page to see it here, then search to find it.
msg-preview-unavailable = Preview unavailable:
msg-the-exact-record-response-did-not-contain-the-requested = The exact record response did not contain the requested row ID.
msg-the-saved-record-metadata-is-malformed = The saved record metadata is malformed.
msg-profile-s-2 = profile(s)
msg-text-xs-text-destructive = text-xs text-destructive
msg-text-xs-text-muted-foreground = text-xs text-muted-foreground
msg-unavailable-or-stale = Unavailable or stale
msg-current = Current
msg-checking = Checking…
msg-retry = Retry
msg-open = Open
msg-choose-a-csv-file-first = Choose a CSV file first.
msg-preview-is-empty-check-the-csv-and-its-header-rows = Preview is empty — check the CSV and its header rows.
msg-tables-2 = Tables:
msg-table-s-detected = table(s) detected
msg-preview = Preview
msg-importing = Importing…
msg-import-atomically = Import atomically
msg-row-s-shown = row(s) shown
msg-first = · first
msg-data-rows = data rows
msg-choose-a-table = Choose a table.
msg-choose-a-target-column = Choose a target column.
msg-the-selected-table-no-longer-exists = The selected table no longer exists.
msg-existing-scripts = Existing scripts
msg-script-s = script(s)
msg-create-logic = Create logic
msg-loading-columns = Loading columns…
msg-choose-a-target-column-2 = Choose a target column
msg-target-column = Target column
msg-submit-blocked-locally = Submit blocked locally:
msg-save-replacement = Save replacement
msg-save-logic = Save logic
msg-inherited-cannot-toggle-here = inherited – cannot toggle here
msg-click-to-toggle = click to toggle
msg-not-grantable = not grantable
msg-unavailable-cannot-inspect = Unavailable — cannot inspect
msg-create-role = Create role
msg-role-s = role(s)
msg-inherits = inherits
msg-you-do-not-outrank-this-user = You do not outrank this user
msg-reset = Reset
msg-inherits-every-grant-of = Inherits every grant of
msg-role = Role ·
msg-user = User ·
msg-no-role = no role
msg-loading-objects = Loading objects…
msg-no-inspectable-objects = No inspectable objects
msg-object-or-table = Object or table
msg-loading-the-grant-matrix-for = Loading the grant matrix for
msg-the-current-role = the current role
msg-could-not-load-the-grant-matrix = Could not load the grant matrix
msg-choose-a-template-file = Choose a template file
msg-render-a-preview-first = Render a preview first
msg-choose-an-output-path = Choose an output path
msg-rendering = Rendering…
msg-render-preview = Render preview
msg-provider-health = Provider health —
msg-provider-status-has-not-been-loaded-yet = Provider status has not been loaded yet.
msg-last-success = Last success:
msg-covered-currencies = Covered currencies:
msg-verified = · verified
msg-refresh = Refresh
msg-a-currency-is-its-three-letter-iso-4217-code = A currency is its three-letter ISO-4217 code.
msg-choose-a-rate-provider = Choose a rate provider.
msg-enable = Enable
msg-a-record-id-is-a-positive-number = A record id is a positive number.
msg-choose-a-profile-first = Choose a profile first.
msg-find-evidence = Find evidence
msg-the-latest-server-row-did-not-include-a-valid-revision = The latest server row did not include a valid revision.
msg-stale-search-hit = Stale search hit
msg-that-linked-record-is-archived-or-no-longer-available-s = That linked record is archived or no longer available. Search again to select a current record.
msg-the-server-returned-an-invalid-inserted-row-id = The server returned an invalid inserted row ID.
msg-archived-versions-are-read-only-and-cannot-use-record-n = Archived versions are read only and cannot use record navigation.
msg-unsaved-changes-save-or-discard-first = Unsaved changes — save or discard first.
msg-this-row-was-opened-by-id-but-its-ordinal-position-is-u = This row was opened by ID, but its ordinal position is unavailable. Reopen the table normally to use position navigation.
msg-unsaved-changes-save-or-discard-before-changing-the-fil = Unsaved changes — save or discard before changing the filter.
msg-unsaved-changes-save-or-discard-before-clearing-the-fil = Unsaved changes — save or discard before clearing the filter.
msg-unsaved-changes-save-or-discard-before-deleting-this-re = Unsaved changes — save or discard before deleting this record.
msg-cannot-open-the-selected-record = Cannot open the selected record.
msg-cannot-open-a-record-without-a-valid-profile-table-and- = Cannot open a record without a valid profile, table, and row ID.
msg-go-to-definition-unavailable-for-this-field = Go-to-definition unavailable for this field.
msg-no-table-selected = No table selected.
msg-loading-form = Loading form…
msg-no-record-loaded = No record loaded.
msg-filtered = FILTERED ·
msg-first-2-000 = · first 2,000
msg-hide = Hide
msg-more = More
msg-read-only = · read only
msg-discard = Discard
msg-cancel = Cancel
msg-a-locally-saved = A locally saved
msg-draft-is-available = draft is available.
msg-save-or-discard-the-draft-before-viewing-its-committed- = Save or discard the draft before viewing its committed ledger.
msg-save-or-discard-the-draft-before-deleting-this-record = Save or discard the draft before deleting this record.
msg-delete-record = Delete record #
msg-permanently = permanently?
msg-archive-version = Archive version #
msg-no-fields = No fields
msg-locked = · locked
msg-new = New
msg-focus-archived-version-is-read-only = ↑↓ focus · archived version is read only
msg-focus-enter-edit-tab-shift-tab-next-previous-editable-f = ↑↓ focus · Enter edit · Tab/Shift+Tab next/previous editable field · Esc cancel · Ctrl/Cmd+S save — validation, scripts, and Steel computed stay active underneath. Carry is configured on Tables → Settings.
msg-committed-posting-for = Committed posting for
msg-record = record #
msg-unnamed-journal = Unnamed journal
msg-closed = Closed
msg-debit = Debit
msg-no-account = No account
msg-original = Original
msg-opening-another-record-will-replace-the-editor-the-loca = Opening another record will replace the editor. The local draft snapshot will remain available to restore.
msg-username-must-be-at-least-3-characters-letters-digits = Username must be at least 3 characters (letters, digits, _ . -)
msg-enter-a-valid-email-address = Enter a valid email address
msg-password-must-be-at-least-8-characters = Password must be at least 8 characters
msg-timezone-is-required-e-g-europe-bratislava = Timezone is required (e.g. Europe/Bratislava)
msg-choose-a-workspace-first-home-workspace = Choose a workspace first (Home → Workspace).
msg-enter-a-search-query = Enter a search query.
msg-choose-a-table-before-opening-number-positions-and-ids- = Choose a table before opening :number; positions and IDs are table-specific.
msg-the-resolved-record-could-not-be-opened = The resolved record could not be opened.
msg-search-hit-no-longer-matches-the-current-row = Search hit no longer matches the current row.
msg-search-hit-has-no-openable-workspace-target = Search hit has no openable workspace target.
msg-table-s = table(s)
msg-no-query-yet = No query yet
msg-no-results = No results
msg-no-results-yet = No results yet
msg-try-a-broader-query-or-switch-tables = Try a broader query, or switch tables.
msg-enter-a-query-above-and-press-search-use-column-value-f = Enter a query above and press Search. Use %column:value for column constraints.
msg-stale-unavailable = Stale/unavailable
msg-validating = Validating…
msg-refresh-retry = Refresh / retry
msg-unsupported-protocol = Unsupported protocol
msg-enter-a-valid-http-or-https-grpc-endpoint = Enter a valid HTTP or HTTPS gRPC endpoint.
msg-record-navigation-updated = Record navigation updated
msg-table-navigation-updated = Table navigation updated
msg-settings-are-not-saved-to-disk = Settings are not saved to disk
msg-your-draft-is-kept-for-this-session-save-it-to-config-t = Your draft is kept for this session. Save it to config.toml to make it permanent.
msg-save = Save
msg-settings-saved = Settings saved
msg-your-changes-were-written-to-config-toml = Your changes were written to config.toml.
msg-settings-were-not-saved = Settings were not saved
msg-dismiss = Dismiss
msg-changes-discarded = Changes discarded
msg-connection-successful = Connection successful
msg-connection-failed = Connection failed
msg-settings-could-not-be-loaded-so-no-configuration-change = Settings could not be loaded, so no configuration changes are available to save.
msg-showing = Showing
msg-featured = featured
msg-saved-2 = · saved:
msg-no-featured-themes-match = No featured themes match “
msg-hide-all-themes = Hide all themes
msg-font-size = Font size:
msg-px = px
msg-use-default = Use default (
msg-testing = Testing…
msg-test-connection = Test connection
msg-browse-tables-in = Browse tables in
msg-this-profile-has-no-tables-yet = This profile has no tables yet.
msg-some-setup-is-unavailable = Some setup is unavailable.
msg-inherit = Inherit
msg-unavailable-navigation-metadata-was = Unavailable — navigation metadata was
msg-effective-columns = Effective columns ·
msg-type-unavailable = type unavailable
msg-read-only-2 = · read-only
msg-generated = · generated
msg-table-setup = Table setup ·
msg-set-up-how-this-table-behaves-while-working-with-it-car = Set up how this table behaves while working with it. Carry rules control what a new row brings in — same as
msg-in-the-tui-and-the-per-field-carry-on-record-record-sta = in the TUI and the per-field Carry on Record. Record stays as the setup studio.
msg-unset-nothing-copy-last-saved-row-sticky-last-typed-val = unset = nothing · copy = last saved row · sticky = last typed value · +1 = trailing number +1 · today = today’s date · clear = empty even with a default.
msg-save-setup = Save setup
msg-stored-locally-as = Stored locally as
msg-form-nav = form_nav:
msg-same-key-record-reads-changes-apply-next-time-record-op = — same key Record reads. Changes apply next time Record opens that table.
msg-minimum-cannot-exceed-maximum = Minimum cannot exceed maximum.
msg-a-display-mask-needs-exactly-one-input-character = A display mask needs exactly one input character.
msg-a-pattern-range-cannot-end-before-it-starts = A pattern range cannot end before it starts.
msg-enter-a-column = Enter a column.
msg-enter-a-rule-name = Enter a rule name.
msg-enter-a-set-name-and-at-least-one-reusable-rule = Enter a set name and at least one reusable rule.
msg-no-set = (no set)
msg-apply-set = Apply set
msg-save-validation = Save validation
msg-save-reusable-rule = Save reusable rule
msg-available = Available:
msg-save-set = Save set
msg-0-3-alphabetic-4-5-one-of = 0-3 | alphabetic
4,5 | one-of=-,+
msg-home = Home
msg-tables-3 = Tables
msg-record-2 = Record
msg-documents = Documents
msg-history = History
msg-print = Print
msg-settings = Settings
msg-import-csv = Import CSV
msg-export-csv = Export CSV
msg-analytics = Analytics
msg-admin = Admin
msg-permissions = Permissions
msg-design = Design
msg-table-logic = Table logic
msg-validations = Validations
msg-exchange-rates = Exchange rates
msg-error = Error
msg-warning = Warning
msg-info = Info
msg-steel-source = Steel source
msg-complete-with = Complete with
msg-ctrl-space = Ctrl/⌘ Space
msg-steel-code-editor-suggestions-may-appear-while-typing-u = Steel code editor. Suggestions may appear while typing. Use Up and Down Arrow to choose,
        Enter or Tab to insert, and Escape to close suggestions.
msg-steel-get-column-orders-amount-1 = (+ (steel_get_column "orders" "amount") 1)
msg-steel-completions = Steel completions
msg-steel-diagnostics = Steel diagnostics
msg-no-editor-diagnostics = No editor diagnostics.
msg-line = · line
msg-column = , column
msg-workspace-unavailable = Workspace unavailable
msg-choose = Choose
msg-archived-versions-cannot-be-linked-as-current-records = Archived versions cannot be linked as current records.
msg-archived = Archived
msg-select = Select
msg-no-results-2 = No results.

# --- Dynamic React messages -----------------------------------------------
dynamic-sharedprofile-global = { $sharedProfile } (global)
dynamic-shared-sharedprofile = shared: { $sharedProfile }
dynamic-length-table-s-in-selectedprofile = { $length } table(s) in { $selectedProfile }
dynamic-value1 = → { $value1 }
dynamic-display-value1 = · display: { $value1 }
dynamic-length-user-length-2-system = { $length } user · { $length_2 } system
dynamic-length-table-s = { $length } table(s)
dynamic-length-link-s = · { $length } link(s)
dynamic-charttype-chart = · { $chartType } chart
dynamic-column-name-is-already-in-the-draft = Column '{ $name }' is already in the draft.
dynamic-value1-columns-cannot-post-to-the-quantity-ledger = { $value1 } columns cannot post to the quantity ledger.
dynamic-generated-aliases-use-generated-name-display-alias-pair = Generated aliases use generated_name=Display alias: { $pair }
dynamic-table-value1-created-value2 = Table '{ $value1 }' created. { $value2 }
dynamic-table-table-was-not-found-in-profile = Table '{ $table }' was not found in '{ $profile }'.
dynamic-column-name-already-exists-or-is-already-staged = Column '{ $name }' already exists or is already staged.
dynamic-type-table-to-confirm-deletion = Type '{ $table }' to confirm deletion.
dynamic-table-table-deleted = Table '{ $table }' deleted.
dynamic-sql-type = · { $sql_type }
dynamic-copied-into-value1 = Copied into '{ $value1 }'.
dynamic-could-not-read-value1-e = Could not read '{ $value1 }': { $e }
dynamic-document-id = Document #{ $id }
dynamic-table-name = · { $table_name }
dynamic-selectedid-value2 = #{ $selectedId }{ $value2 }
dynamic-length-chars = { $length } chars
dynamic-length-archived-row-s = { $length } archived row(s)
dynamic-v-version = v{ $version }
dynamic-archived-v-version = Archived v{ $version }
dynamic-profile = · { $profile }
dynamic-structuralissue-fix-the-local-structural-error-before-a = { $structuralIssue } Fix the local structural error before asking the server to validate the script.
dynamic-edit-script-editingscriptid = Edit script #{ $editingScriptId }
dynamic-replace-targetcolumn-logic = Replace { $targetColumn } logic
dynamic-for-selectedgrantsrole = for { $selectedGrantsRole }
dynamic-preview-rendered-for-profile-table-value3-template-valu = Preview rendered for { $profile }/{ $table } #{ $value3 } — template: { $value4 }
dynamic-preview-rendered-template-value1 = Preview rendered — template: { $value1 }
dynamic-exported-to-value1 = Exported to { $value1 }
dynamic-rates-verified-through-verifiedthrough-daysbehind-day-s = Rates verified through { $verifiedThrough } · { $daysBehind } day(s) behind
dynamic-finished-at = → { $finished_at }
dynamic-took = · { $took }
dynamic-value1-value2-value3-value4-value5 = #{ $value1 } · { $value2 } { $value3 } → { $value4 } { $value5 }
dynamic-value1-could-not-load-the-latest-server-values-value2 = { $value1 } Could not load the latest server values: { $value2 }
dynamic-choose-mine-or-server-for-value1 = Choose Mine or Server for: { $value1 }
dynamic-invalid-value-for-originaldisplayname-error = Invalid value for '{ $originalDisplayName }': { $error }
dynamic-invalid-value-for-originaldisplayname-message = Invalid value for '{ $originalDisplayName }': { $message }
dynamic-filtered-row-target-is-no-longer-available-refresh-the- = Filtered row { $target } is no longer available. Refresh the filter before navigating again.
dynamic-v-archivedversion = v{ $archivedVersion }
dynamic-row-recordid = row #{ $recordId }
dynamic-sourcerecordid = #{ $sourceRecordId }
dynamic-row-rev-sourcerowrevision = · row rev { $sourceRowRevision }
dynamic-evidence-conversionevidenceid = · evidence #{ $conversionEvidenceId }
dynamic-no-record-resolves-from-navigationnumber-with-the-confi = No record resolves from :{ $navigationNumber } with the configured navigation mode.
dynamic-result-value1-of-length-selected-value3 = Result { $value1 } of { $length } selected: { $value3 }
dynamic-length-value2-hit-s-value3 = { $length }{ $value2 } hit(s){ $value3 }
dynamic-recordpath-now-uses-effective-navigation = { $recordPath } now uses { $effective } navigation.
dynamic-length-more = + { $length } more
dynamic-show-all-themes-length = Show all themes ({ $length })
dynamic-carry-settings-unavailable-because-table-metadata-is-in = Carry settings unavailable because table metadata is incomplete. { $problems }
dynamic-filtered-by-q = · filtered by "{ $q }"
dynamic-no-table-name-contains-q = No table name contains "{ $q }".
dynamic-profile-name = { $profile }/{ $name }
dynamic-label-must-be-a-non-negative-integer = { $label } must be a non-negative integer.
dynamic-pattern-line-value1-needs-position-constraint = Pattern line { $value1 } needs 'position | constraint'.
dynamic-invalid-pattern-constraint-consraw = Invalid pattern constraint '{ $consRaw }'.
dynamic-duplicate-conflict-review-datakey-datakey = Duplicate conflict-review dataKey: { $dataKey }
dynamic-allowed-directly-by-this-role = Allowed directly by this role
dynamic-allowed-through-inherited-role = Allowed through inherited role
dynamic-denied-no-effective-grant = Denied — no effective grant
dynamic-stale-unavailable = Stale/unavailable
dynamic-current = Current
dynamic-ayu-dark = Ayu Dark
dynamic-ayu-light = Ayu Light
dynamic-catppuccin-mocha = Catppuccin Mocha
dynamic-catppuccin-latte = Catppuccin Latte
dynamic-tokyo-night = Tokyo Night
dynamic-gruvbox-dark = Gruvbox Dark
dynamic-gruvbox-light = Gruvbox Light
dynamic-nord = Nord
dynamic-you-have-unsaved-changes-leave-this-record-and-discard- = You have unsaved changes. Leave this record and discard them?

# --- Remaining frontend presentation strings -----------------------------
ui-value1 = "{ $value1 }"
ui-unknown-chart-type-charttype = Unknown chart type "{ $chartType }".
ui-count-rows-in-elapsed-ms-value3 = { $count } rows in { $elapsed } ms{ $value3 }
ui-the-backend-refused-the-table = The backend refused the table.
ui-user-user-system-system = { $user } user · { $system } system
ui-structural-changes-applied = Structural changes applied.
ui-the-structural-change-was-refused = The structural change was refused.
ui-columns-added = Columns added.
ui-add-columns-refused = Add columns refused.
ui-the-rename-was-refused = The rename was refused.
ui-the-reorder-was-refused-the-table-changed-underneath = The reorder was refused — the table changed underneath.
ui-the-delete-was-refused = The delete was refused.
ui-the-copy-was-refused = The copy was refused.
ui-exported-to-path = Exported to { $path }
ui-this-archived-version-returned-no-readable-row-payload = This archived version returned no readable row payload.
ui-the-expression-must-start-with = The expression must start with '('.
ui-value1-column = { $value1 }{ $column }
ui-operation-value2-via-viatable = { $operation }{ $value2 } via { $viaTable }
ui-operation-column = { $operation } { $column }
ui-could-not-load-value1-you-can-still-enter-a-target-colu = Could not load { $value1 }. You can still enter a target column; the server will validate it.
ui-logic-saved-as-script-value1-warnings = Logic saved as script #{ $value1 }. { $warnings }
ui-logic-saved-as-script-value1 = Logic saved as script #{ $value1 }.
ui-no-inheritance = (no inheritance)
ui-loading-server-authoritative-permission-details = Loading server-authoritative permission details…
ui-the-server-did-not-expose-permission-details-for-this-s = The server did not expose permission details for this subject; access cannot be previewed here.
ui-value1-value2-value3-value4-value5-utc = { $value1 }-{ $value2 }-{ $value3 } { $value4 }:{ $value5 } UTC
ui-value1-value2-value3 = { $value1 }:{ $value2 }:{ $value3 }
ui-days-d-hours-h = { $days }d { $hours }h
ui-hours-h-minutes-m = { $hours }h { $minutes }m
ui-minutes-m-value2-s = { $minutes }m { $value2 }s
ui-s-s = { $s }s
ui-in-value1 = in { $value1 }
ui-value1-ago = { $value1 } ago
ui-value1-value2 = { $value1 }{ $value2 }
ui-value1-coverage-from-through = { $value1 } ({ $coverage }, { $from } → { $through })
ui-revision-value1-source-value2-value3-rate-date-value4-r = revision { $value1 } · source { $value2 } · { $value3 } · rate date { $value4 } · recorded { $value5 } · { $value6 }
ui-only-your-draft-changed = Only your draft changed
ui-only-the-server-changed = Only the server changed
ui-same-value-on-both-sides = Same value on both sides
ui-choose-a-value = Choose a value
ui-server-owned-value = Server-owned value
ui-unchanged = Unchanged
ui-draft-saved-locally = Draft saved locally
ui-conflict-reviewed-save-again-to-retry = Conflict reviewed — save again to retry.
ui-server-version-is-current = Server version is current.

record-position-archived-version = #{ $id } · archivované v{ $version }
record-position-archived = #{ $id } · archivované
record-position-unavailable = #{ $id } · pozícia nie je dostupná
record-filter-position = { $position }/{ $count } zhôd
record-filter-new-row = nový riadok · { $count } zhôd
record-filter-not-loaded = aktuálny riadok nie je medzi načítanými zhodami
record-filter-not-match = aktuálny riadok nie je zhoda
record-title-filtered = { $table } [filtrované]
ui-cannot-open-name-malformed-table-metadata-fields = Cannot open { $name }: malformed table metadata — { $fields }.
ui-not-configured = Not configured
ui-unavailable = Unavailable
ui-label-selected-table-was-not-present = { $label }: selected table was not present
ui-label-state = { $label }: { $state }
ui-validation-saved = Validation saved.
ui-the-validation-was-refused = The validation was refused.
ui-reusable-rule-saved = Reusable rule saved.
ui-save-failed = Save failed.
ui-validation-set-saved = Validation set saved.
ui-go = Go
ui-text-muted-foreground-italic = text-muted-foreground italic
ui-text-emerald-700-dark-text-emerald-400 = text-emerald-700 dark:text-emerald-400
ui-text-amber-700-dark-text-amber-400 = text-amber-700 dark:text-amber-400
ui-text-fuchsia-700-dark-text-fuchsia-400-font-semibold = text-fuchsia-700 dark:text-fuchsia-400 font-semibold
ui-text-blue-700-dark-text-blue-400 = text-blue-700 dark:text-blue-400
ui-text-cyan-700-dark-text-cyan-400 = text-cyan-700 dark:text-cyan-400
ui-text-violet-700-dark-text-violet-400 = text-violet-700 dark:text-violet-400
ui-nothing-opt-the-field-out-of-a-rule = nothing — opt the field out of a rule
ui-the-value-from-the-last-saved-row = the value from the last saved row
ui-the-value-you-last-typed-in-this-field-on-any-row = the value you last typed in this field, on any row
ui-the-copied-value-trailing-number-raised-by-one = the copied value, trailing number raised by one
ui-today-s-date-written-the-way-the-field-displays-it = today's date, written the way the field displays it
ui-empty-even-where-a-new-row-installs-a-default = empty, even where a new row installs a default
ui-prefix-next = { $prefix }{ $next }
ui-value1-value2-value3-2 = { $value1 }-{ $value2 }-{ $value3 }
ui-todaydate-t00-00-00 = { $todayDate }T00:00:00
ui-unknown = Unknown
ui-all-data-tables = All data tables
ui-profile-all-tables = { $profile } / All tables
ui-profile-journal = { $profile } / Journal
ui-profile-exchange-rates = { $profile } / Exchange rates
ui-profile-table = { $profile } / { $table }
ui-allowed-directly-by-this-role-through-object = Allowed directly by this role through { $object }.
ui-allowed-through-an-inherited-effective-grant-matching-o = Allowed through an inherited effective grant matching { $object }; the source role is not exposed in this preview.
ui-denied-no-effective-grant-matches-this-object-and-actio = Denied — no effective grant matches this object and action.
ui-this-version-is-already-archived-and-is-read-only = This version is already archived and is read only.
ui-save-or-discard-the-draft-before-archiving-this-record = Save or discard the draft before archiving this record.
ui-decimal-must-contain-between-1-and-128-characters = Decimal must contain between 1 and 128 characters
ui-decimal-must-contain-digits = Decimal must contain digits
ui-decimal-must-use-canonical-base-10-notation = Decimal must use canonical base-10 notation
ui-invalid-email-address = Invalid email address
ui-invalid-iban = Invalid IBAN
ui-invalid-card-number = Invalid card number
ui-invalid-date-yyyy-mm-dd = Invalid date (YYYY-MM-DD)
ui-invalid-time-hh-mm-ss = Invalid time (HH:mm[:ss])
ui-invalid-date-time = Invalid date-time
ui-country = Country
ui-calling-code = Calling code
ui-number-type = Number type
ui-bank = Bank
ui-branch = Branch
ui-domain = Domain
ui-card-type = Card type
ui-format = Format
ui-check-digit = Check digit
ui-corrected-value = Corrected value
ui-weekday = Weekday
ui-day-of-year = Day of year
ui-visa = Visa
ui-mastercard = Mastercard
ui-american-express = American Express
ui-discover = Discover
ui-jcb = JCB
ui-diners-club = Diners Club
ui-maestro = Maestro
ui-body-value2 = { $body }{ $value2 }
ui-gtin-expectedlength-must-be-expectedlength-2-digits = GTIN-{ $expectedLength } must be { $expectedLength_2 } digits
ui-invalid-gtin-expectedlength-check-digit = Invalid GTIN-{ $expectedLength } check digit
ui-bind-a-value-or-function = Bind a value or function
ui-conditional-expression = Conditional expression
ui-multi-branch-conditional = Multi-branch conditional
ui-create-local-bindings = Create local bindings
ui-create-a-function = Create a function
ui-evaluate-expressions-in-sequence = Evaluate expressions in sequence
ui-boolean-conjunction = Boolean conjunction
ui-boolean-disjunction = Boolean disjunction
ui-boolean-negation = Boolean negation
ui-read-an-allowlisted-table-column = Read an allowlisted table column
ui-sum-a-related-column-via-an-anchor = Sum a related column via an anchor
ui-find-the-minimum-related-value-via-an-anchor = Find the minimum related value via an anchor
ui-find-the-maximum-related-value-via-an-anchor = Find the maximum related value via an anchor
ui-count-related-column-values-via-an-anchor = Count related column values via an anchor
ui-count-distinct-related-values-via-an-anchor = Count distinct related values via an anchor
ui-test-whether-any-related-boolean-is-true = Test whether any related boolean is true
ui-test-whether-every-related-boolean-is-true = Test whether every related boolean is true
ui-count-related-rows-via-an-anchor = Count related rows via an anchor
ui-test-whether-related-rows-exist-via-an-anchor = Test whether related rows exist via an anchor
ui-decimal-safe-addition = Decimal-safe addition
ui-decimal-safe-subtraction = Decimal-safe subtraction
ui-decimal-safe-multiplication = Decimal-safe multiplication
ui-decimal-safe-division = Decimal-safe division
ui-raise-to-a-power = Raise to a power
ui-square-root = Square root
ui-greater-than-comparison = Greater-than comparison
ui-less-than-comparison = Less-than comparison
ui-equality-comparison = Equality comparison
ui-greater-than-or-equal-comparison = Greater-than-or-equal comparison
ui-less-than-or-equal-comparison = Less-than-or-equal comparison
ui-minimum-value = Minimum value
ui-maximum-value = Maximum value
ui-absolute-value = Absolute value
ui-round-a-decimal-value = Round a decimal value
ui-natural-logarithm = Natural logarithm
ui-logarithm = Logarithm
ui-base-10-logarithm = Base-10 logarithm
ui-exponential = Exponential
ui-sine = Sine
ui-cosine = Cosine
ui-tangent = Tangent
ui-boolean-true = Boolean true
ui-boolean-false = Boolean false
ui-approaching-limit-count-maxlabel-characters-warning-at- = Approaching limit: { $count }/{ $maxLabel } characters (warning at { $warn_at })
ui-validation-failed-for-column-datakey-value-is-required = Validation failed for column '{ $dataKey }': value is required
ui-validation-failed-for-column-datakey-empty-value-is-not = Validation failed for column '{ $dataKey }': empty value is not allowed
ui-validation-failed-for-column-datakey-value-exceeds-mask = Validation failed for column '{ $dataKey }': value exceeds mask capacity of { $rawSlotCount } raw characters
ui-validation-failed-for-column-datakey-value-contains-mas = Validation failed for column '{ $dataKey }': value contains mask literal '{ $ch }'; submit the raw value without display separators
ui-validation-failed-for-column-datakey-character-value2-a = Validation failed for column '{ $dataKey }': character '{ $value2 }' at position { $index } violates pattern constraint
ui-validation-failed-for-column-datakey-value-is-shorter-t = Validation failed for column '{ $dataKey }': value is shorter than the minimum length { $min }
ui-validation-failed-for-column-datakey-value-exceeds-the- = Validation failed for column '{ $dataKey }': value exceeds the maximum length { $max }
ui-validation-failed-for-column-datakey-value-is-not-one-o = Validation failed for column '{ $dataKey }': value is not one of the allowed options
ui-default-cool-blue-dark = Default · cool blue dark
ui-clean-light = Clean light
ui-warm-dark-pastel-accents = Warm dark · pastel accents
ui-warm-light-same-palette = Warm light · same palette
ui-neon-blues-on-deep-navy = Neon blues on deep navy
ui-warm-amber-on-brown = Warm amber on brown
ui-warm-light-same-amber = Warm light · same amber
ui-muted-arctic-blues = Muted arctic blues
record-view-form = Formulár
record-view-grid = Mriežka
record-fields-heading = Polia
record-inspector-heading = Záznam
record-inspector-position = Pozícia
record-inspector-revision = Revízia
record-inspector-state = Stav
record-state-new = Nový záznam
record-state-read-only = Iba na čítanie
record-state-modified = Upravený
record-state-saved = Uložený
record-validation-heading = Overenie
record-all-fields-valid = ✓ Všetky polia sú platné
record-calculated = Vypočítané
record-related-table = Súvisiaca tabuľka · { $table }
record-unsaved-grid = Neuložené zmeny v mriežke
record-grid-search-placeholder = Hľadať záznamy…
record-grid-search = Hľadať
record-grid-columns = Stĺpce
record-grid-compact = Kompaktné
record-grid-comfortable = Pohodlné
record-grid-new-row = Nový riadok
record-grid-refresh = Obnoviť
record-grid-open-form = Otvoriť vo formulári
record-grid-save-changes = Uložiť zmeny
record-grid-saving = Ukladá sa…
record-grid-modified = Upravené: { $count }
record-grid-records = Záznamy: { $count }
record-grid-loaded-of = Načítané: { $loaded } z { $total }
record-grid-first-limit = prvých { $limit }
record-grid-row-error = Riadok { $row }: { $message }
record-grid-save-errors = Nepodarilo sa uložiť riadky: { $count }. Vyberte označený riadok pre podrobnosti.
record-grid-locked = Zamknuté konfiguráciou overenia
record-read-mode-help = Režim čítania · Ak chcete meniť polia, zvoľte Upraviť
record-edit-mode-help = Režim úprav · Kliknutie vyberie · Enter alebo dvojklik upraví · Escape zruší úpravu poľa
