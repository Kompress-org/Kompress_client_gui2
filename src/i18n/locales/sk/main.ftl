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
record-field-children-suffix = { " [podriadené záznamy]" }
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
table-profile-alias-conflict = profile_name a profileName si odporujú
table-profile-metadata-invalid = metadáta profilu sú neplatné
table-device-local-carry-rules = Lokálne pravidlá prenášania v zariadení
table-setup-state-malformed = poškodené
table-navigation-mode-id = ID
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
permissions-previous-role = Z: { $role }
common-revert = Vrátiť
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
nav-import = Importovať
nav-export = Exportovať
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
column-flag-hidden-from-forms = skrytý vo formulároch
td-hide-from-forms = Skryť vo formulároch
td-show-in-forms = Zobraziť vo formulároch
msg-required-columns-cannot-be-hidden-from-forms = Povinné stĺpce nemožno skryť vo formulároch.
msg-row-display-columns-cannot-be-hidden-from-forms = Stĺpce zobrazujúce riadok nemožno skryť vo formulároch.
ui-the-visibility-change-was-refused = Zmenu viditeľnosti server odmietol.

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
record-ledger-balanced = Vyrovnané
record-ledger-saved = Uložená verzia
record-ledger-after-save = Účtovná evidencia sa zobrazí automaticky po uložení a zaúčtovaní záznamu.
record-ledger-debit-short = MD
record-ledger-credit-short = D
record-ledger-account = Účet
record-ledger-total = Súčet
record-ledger-fullscreen = Otvoriť účtovnú evidenciu na celú obrazovku
record-ledger-exit-fullscreen = Zavrieť zobrazenie účtovnej evidencie na celú obrazovku
record-ledger-search = Hľadať v účtovnej evidencii…
record-ledger-no-search-results = Vyhľadávaniu nezodpovedajú žiadne riadky účtovnej evidencie.
gui-archive = Archivovať
gui-draft-rebased = Koncept bol aktualizovaný
gui-your-choices-are-ready-against-the-latest-server-versio = Vaše voľby sú pripravené voči najnovšej verzii na serveri. Keď budete pripravení, skúste uloženie znova.
gui-retry-save = Znova skúsiť uložiť
gui-this-cannot-be-undone = Túto akciu nemožno vrátiť späť.
gui-keep = Ponechať
gui-existing-refs-keep-this-version = Existujúce odkazy si ponechajú túto verziu.
gui-auto = [automaticky]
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
gui-read-only-catalog-and-select-runner-streaming-batches-s = Katalóg a spúšťač SELECT iba na čítanie. Dávky sa streamujú a stavový riadok je rovnaký ako na webovej stránke. Grafy používajú rovnaké nastavenie ECharts ako
gui-web-src-pages-analytics-ui-rs = web/src/pages/analytics/ui.rs
gui-links = Odkazy:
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
gui-theme-shadcn = Motív · shadcn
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
gui-choose-a-table-on-tables-open-to-edit-its-design = Ak chcete upraviť návrh tabuľky, vyberte ju v Tabuľky → Otvoriť.
gui-in = v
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
gui-english = Angličtina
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
gui-tax-point-date-tax-point-date = tax_point_date=Dátum daňovej povinnosti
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
gui-template-path-e-g-path-to-invoice-typ = Cesta k šablóne… napr. /path/to/invoice.typ
gui-record-id-e-g-42 = ID záznamu — napr. 42
gui-output-path-e-g-tmp-output-pdf = Výstupná cesta… napr. /tmp/output.pdf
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
gui-e-g-default = napr. default
gui-e-g-invoices-or-a-b = napr. invoices alebo a,b
gui-export-directory-empty-downloads-komp-ac-exports = Priečinok exportu… (prázdne = Stiahnuté/komp_ac_exports)
gui-export-csv = export.csv
gui-search-commands = Hľadať príkazy…
gui-k = ⌘K
gui-no-results-try-tables-or-settings = Žiadne výsledky. Skúste „tabuľky“ alebo „nastavenia“.
gui-needs-table = vyžaduje tabuľku
gui-open-command-palette = Otvoriť paletu príkazov
gui-go-to-tables-import-admin = Prejsť na… (tabuľky, import, administrácia)
gui-saved = Uložené
gui-foreground = Popredie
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
admin-import = Importovať
admin-export = Exportovať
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
ecb-coverage-complete = úplné
ecb-coverage-partial = čiastočné
ecb-less-than-one-second = menej než 1 s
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
analytics-llm-prompt-intro = Napíš jeden PostgreSQL dopyt SELECT iba na čítanie pre analytické API komp_ac.
analytics-llm-prompt-profile = Profil: { $profile }
analytics-llm-prompt-rules = Pravidlá:
analytics-llm-prompt-only-sql = - Vráť iba SQL dopyt bez ohraničenia Markdownom a bez vysvetlenia.
analytics-llm-prompt-one-select = - Použi presne jeden príkaz SELECT iba na čítanie.
analytics-llm-prompt-public-aliases = - Použi iba verejné aliasy tabuliek a stĺpcov uvedené nižšie.
analytics-llm-prompt-no-physical-columns = - Fyzické názvy stĺpcov databázy nie sú cez toto API viditeľné.
analytics-llm-prompt-limit = - Pridaj primeraný LIMIT, ak nejde o agregačný dopyt s prirodzene malým výsledkom.
analytics-llm-prompt-chart-order = - Pre graf uveď najprv stĺpec kategórie alebo osi x a za ním číselné stĺpce hodnôt.
analytics-llm-prompt-schema = DOSTUPNÁ ANALYTICKÁ SCHÉMA
analytics-llm-prompt-table = TABUĽKA { $table }
analytics-llm-prompt-columns = Stĺpce:
analytics-llm-prompt-system = systémový
analytics-llm-prompt-rounding = zaokrúhlenie: { $rounding }
analytics-llm-prompt-currency = mena: { $currency }
analytics-llm-prompt-links = Odkazy:
analytics-llm-prompt-reference = { $source } odkazuje na { $target } ({ $requirement })
analytics-column-insert-title = { $details } — kliknutím vložíte { $value }
analytics-column-rounding = zaokrúhlenie { $rounding }
analytics-column-currency = mena { $currency }
logic-unsupported-dependency = nepodporovaná závislosť
print-preview-truncated-suffix = … (náhľad bol skrátený — celý výstup zobrazíte exportom)
search-total-hits = Celkový počet nájdených výsledkov: { $count }
search-hit-count = Nájdené výsledky: { $count }{ $suffix }
permission-action-read = Čítať
permission-action-insert = Vkladať
permission-action-update = Upravovať
permission-action-delete = Odstraňovať
permission-action-export = Exportovať
permission-action-import = Importovať
roles-kind-data = Dátová
roles-kind-structural = Štrukturálna
table-kind-system = Systémová
table-kind-user = Používateľská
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
import-title = Import z CSV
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

export-title = Export do CSV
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
error-unknown = Vyskytla sa neočakávaná chyba.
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
error-not-connected = Nie ste pripojení. Prihláste sa a skúste to znova.
error-not-authenticated = Vaša relácia nie je overená. Prihláste sa znova.
error-session-expired = Platnosť relácie vypršala. Prihláste sa znova.
error-record-id-positive = ID záznamu musí byť väčšie než nula.
error-record-position-positive = Pozícia záznamu musí byť väčšia než nula.
error-record-id-invalid = Neplatné ID záznamu: { $value }
error-record-position-invalid = Neplatná pozícia záznamu: { $value }
error-navigation-mode-unknown = Neznámy režim navigácie záznamov: { $value }
error-navigation-no-record-id = Navigácia nevrátila ID záznamu.
error-navigation-invalid-response = Navigácia vrátila neplatnú odpoveď.
error-data-object-required = Údaje záznamu musia byť objekt.
error-csv-path-required = Najprv vyberte súbor CSV.
error-csv-empty = Súbor CSV je prázdny.
error-csv-unterminated-quote = CSV obsahuje neukončenú hodnotu v úvodzovkách.
error-csv-column-header-missing = V CSV chýba riadok hlavičky stĺpcov.
error-csv-missing-header = Za riadkom profilu v CSV chýba hlavička tabuľky alebo stĺpcov.
error-csv-header-no-match = Hlavička CSV nezodpovedá žiadnemu profilu ani tabuľke. Najprv vyberte cieľ alebo pridajte riadok hlavičky profilu.
error-export-preview-target-required = Pre náhľad exportu vyberte profil a tabuľku.
error-export-target-required = Vyberte profil a tabuľku na export.
error-profile-required = Vyberte profil.
error-filename-required = Zadajte názov súboru.
error-filename-path = Zadajte názov súboru bez cesty k priečinku.
error-username-required = Zadajte používateľské meno.
error-role-required = Vyberte rolu.
error-table-not-found = Tabuľka sa nenašla.
error-journal-id-invalid = ID denníka je neplatné.
error-settings-object-required = Aktualizácia nastavení má neplatný formát.
error-config-directory-unavailable = Priečinok konfigurácie nie je dostupný.
error-navigation-mode-unavailable = Režim navigácie záznamov nie je dostupný.
error-select-table-first = Najprv vyberte tabuľku.
error-navigation-mode-override = Režim navigácie musí byť zdedený, ID alebo pozícia.
error-navigation-mode-default = Režim navigácie musí byť ID alebo pozícia.
error-endpoint-empty = Koncový bod gRPC nesmie byť prázdny.
error-endpoint-http = Zadajte koncový bod gRPC cez HTTP alebo HTTPS.
error-theme-empty = Vyberte motív.
error-profile-unavailable = Profil „{ $profile }“ nie je dostupný.
error-csv-open-failed = Súbor CSV „{ $path }“ sa nepodarilo otvoriť: { $detail }
error-csv-header-ambiguous = Hlavička CSV zodpovedá viacerým cieľom: { $matches }. Pred importom vyberte profil a tabuľku.
error-filename-portable = Názov súboru „{ $filename }“ nie je prenosný.
error-file-exists = Existujúci súbor „{ $path }“ sa neprepíše.
error-export-file-create = Exportný súbor „{ $path }“ sa nepodarilo vytvoriť: { $detail }
error-preview-row-limit = Nemožno zobraziť náhľad { $count } riadkov z tabuľky „{ $table }“; limit je { $limit }.
error-export-row-limit = Nemožno exportovať { $count } riadkov z tabuľky „{ $table }“; pozície riadkov sú obmedzené na { $limit }.
error-row-position-range = Pozícia riadka { $position } prekračuje podporovaný rozsah.
error-shortcut-unknown = Neznáma skratka „{ $shortcut }“.
error-boolean-invalid = Neplatná logická hodnota „{ $value }“. Použite true/yes/1 alebo false/no/0.
error-integer-invalid = Neplatné celé číslo „{ $value }“.
error-decimal-invalid = Neplatné desatinné číslo „{ $value }“: { $detail }
error-auth-required = Vyžaduje sa overenie. Prihláste sa znova.
error-grpc-endpoint-invalid = Koncový bod gRPC je neplatný.
error-grpc-connect = K serveru sa nepodarilo pripojiť.
error-import-descriptor-load = Definíciu importu pre „{ $table }“ sa nepodarilo načítať: { $detail }
error-import-stage = Importnú dávku pre „{ $table }“ sa nepodarilo pripraviť: { $detail }
error-role-grant-partial = Rola „{ $role }“ bola vytvorená, ale oprávnenie { $action } pre { $object } sa nepodarilo udeliť: { $detail }
error-setting-string = Nastavenie „{ $path }“ musí byť text.
error-setting-integer = Nastavenie „{ $path }“ musí byť celé číslo.
error-setting-font-size = Nastavenie „{ $path }“ musí byť celé číslo od 10 do 24.
error-setting-boolean = Nastavenie „{ $path }“ musí byť true alebo false.
error-setting-language = Nastavenie „{ $path }“ musí byť en, sk alebo cs.
error-settings-value-invalid = Nastavenie „{ $path }“ má neplatnú hodnotu.
error-settings-key-unsupported = Nastavenie „{ $path }“ nie je podporované.
error-config-file-operation = So súborom config.toml sa nepodarilo pracovať: { $detail }
error-navigation-config-invalid = Konfigurácia navigácie záznamov je neplatná: { $detail }
error-server-operation-failed = Operácia servera { $operation } zlyhala: { $detail }
logic-diagnostic-location = { $message } (riadok { $line }, stĺpec { $column })
error-setting-detail-invalid = Nastavenie „{ $path }“ je neplatné: { $detail }
error-config-directory-create = Konfiguračný priečinok sa nepodarilo vytvoriť: { $detail }
error-navigation-config-write = Konfiguráciu navigácie záznamov sa nepodarilo uložiť: { $detail }
error-template-read = Šablónu „{ $path }“ sa nepodarilo načítať: { $detail }
error-export-directory-create = Exportný priečinok „{ $path }“ sa nepodarilo vytvoriť: { $detail }
error-export-file-finish = Zápis exportného súboru „{ $path }“ sa nepodarilo dokončiť: { $detail }
error-invalid-server-data = Aplikácia prijala údaje v nepodporovanom formáte.
error-server-invalid-argument = Server odmietol jednu alebo viac zadaných hodnôt.
error-server-failed-precondition = Operáciu nemožno dokončiť v aktuálnom stave.
error-server-not-found = Požadovaná položka sa nenašla.
error-server-already-exists = Položka už existuje.
error-server-permission-denied = Na túto operáciu nemáte oprávnenie.
error-server-unauthenticated = Ak chcete pokračovať, prihláste sa znova.
error-server-conflict = Údaje sa počas operácie zmenili. Obnovte ich a skúste to znova.
error-server-unavailable = Server je dočasne nedostupný.
error-server-timeout = Server neodpovedal včas.
error-server-resource-exhausted = Server pre túto operáciu nedokáže spracovať ďalšie údaje.
error-server-cancelled = Operácia bola zrušená.
error-server-unimplemented = Server túto operáciu nepodporuje.
error-server-out-of-range = Zadaná hodnota je mimo podporovaného rozsahu.
error-server-data-loss = Server oznámil poškodené alebo neúplné údaje.
error-server-internal = Na serveri sa vyskytla interná chyba.
error-server-unknown-status = Server operáciu odmietol.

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
msg-the-shared-profile = zdieľaný profil
msg-profile-s = profilov ·
msg-no-shared-profile-detected = zdieľaný profil nebol rozpoznaný
msg-tables = tabuľky
msg-select-a-profile = Vyberte profil
msg-no-dependencies = žiadne závislosti
msg-select-a-table = Vyberte tabuľku
msg-choose-a-profile = Vyberte profil
msg-a-chart-needs-at-least-two-columns-category-and-value = Graf potrebuje aspoň dva stĺpce — kategóriu a hodnotu.
msg-failed-to-load-echarts = ECharts sa nepodarilo načítať
msg-loading = Načítava sa…
msg-load-catalog = Načítať katalóg
msg-table-s-available-click-a-column-to-insert-its-quoted-i = dostupných tabuliek · kliknutím na stĺpec vložíte jeho identifikátor v úvodzovkách do poľa SQL
msg-columns = stĺpce
msg-llm-context = Kontext LLM
msg-running = Prebieha…
msg-run-query = Spustiť dopyt
msg-row-s = riadkov ·
msg-column-s = stĺpcov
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
msg-columns-2 = Stĺpce (
msg-creating = Vytvára sa…
msg-create-table = Vytvoriť tabuľku
msg-current-password-is-required = Aktuálne heslo je povinné
msg-new-password-must-be-at-least-8-characters = Nové heslo musí mať aspoň 8 znakov
msg-passwords-do-not-match = Heslá sa nezhodujú
msg-new-password-must-differ-from-the-current-password = Nové heslo sa musí líšiť od aktuálneho
msg-password-changed = Heslo bolo zmenené
msg-saving = Ukladá sa…
msg-change-password = Zmeniť heslo
msg-column-names-are-lowercase-letter-first-then-letters-di = Názvy stĺpcov sú malé: najprv písmeno, potom písmená, číslice alebo podčiarkovníky.
msg-a-link-needs-the-name-of-the-table-it-points-at = Prepojenie potrebuje názov cieľovej tabuľky.
msg-money-columns-need-a-three-letter-iso-4217-currency-cod = Stĺpce MONEY potrebujú trojpísmenový kód meny ISO 4217.
msg-only-money-columns-take-a-currency = Menu možno nastaviť iba stĺpcom MONEY.
msg-selected-column-for-removal-no-longer-exists-reload-and = Stĺpec vybraný na odstránenie už neexistuje — načítajte znova a skúste to opäť.
msg-stage-an-addition-removal-or-table-rename-first = Najprv pripravte pridanie, odstránenie alebo premenovanie tabuľky.
msg-system-tables-cannot-be-modified = Systémové tabuľky nemožno upravovať.
msg-a-table-containing-rows-is-append-only-removals-and-ren = Tabuľku s riadkami možno iba rozširovať — odstránenia a premenovania nie sú povolené.
msg-the-alias-is-empty-too-long-or-contains-unsupported-cha = Alias je prázdny, príliš dlhý alebo obsahuje nepodporované znaky.
msg-this-column-cannot-be-renamed = Tento stĺpec nemožno premenovať.
msg-saved = Uložené.
msg-order-saved = Poradie bolo uložené.
msg-system-tables-cannot-be-deleted = Systémové tabuľky nemožno odstrániť.
msg-designing = Návrh
msg-contains-rows-append-only = obsahuje riadky — iba rozširovanie
msg-empty-table = prázdna tabuľka
msg-system-table-read-only = · systémová tabuľka (iba na čítanie)
msg-staged-additions = Pripravené pridania (
msg-applying = Používa sa…
msg-apply-structural-changes = Použiť štrukturálne zmeny
msg-profile-names-follow-the-same-lowercase-rules = Názvy profilov sa riadia rovnakými pravidlami pre malé písmená.
msg-working = Pracuje sa…
msg-copy-profile = Kopírovať profil
msg-table-name-required = Názov tabuľky je povinný
msg-invoice-template-tables-generated = Tabuľky z fakturačnej šablóny boli vytvorené.
msg-the-template-was-refused = Šablóna bola odmietnutá.
msg-generate = Vytvoriť
msg-deleting = Odstraňuje sa…
msg-delete-this-table = Odstrániť túto tabuľku
msg-choose-a-workspace-and-table-first-home-tables-open = Najprv vyberte pracovný priestor a tabuľku (Domov → Tabuľky → Otvoriť).
msg-item-s = položiek
msg-load-documents = Načítať dokumenty
msg-v = v
msg-no-documents-load-to-fetch = Žiadne dokumenty. Načítajte ich.
msg-no-documents-match-the-filter = Filtru nevyhovujú žiadne dokumenty.
msg-snapshot = Snímka
msg-profile-and-table-are-required-for-preview = Náhľad vyžaduje profil a tabuľku
msg-preview-is-empty-table-has-no-rows = Náhľad je prázdny — tabuľka nemá riadky.
msg-profile-and-table-are-required-for-export = Export vyžaduje profil a tabuľku
msg-choose-a-directory = Vyberte priečinok
msg-filename-is-required = Názov súboru je povinný
msg-include-system-columns-id-deleted-row-revision = Zahrnúť systémové stĺpce (id, deleted, row_revision)
msg-total-row-s = riadkov celkom
msg-raw-preview-lines = Nespracované riadky náhľadu (
msg-archived-row-s = archivovaných riadkov
msg-searching = Vyhľadáva sa…
msg-search = Hľadať
msg-searching-archived-rows = Vyhľadávajú sa archivované riadky…
msg-no-archived-rows-yet = Zatiaľ žiadne archivované riadky
msg-no-archived-rows-match-this-query = Tomuto dopytu nevyhovujú žiadne archivované riadky.
msg-archive-a-record-on-the-record-page-to-see-it-here-then = Archivujte záznam na stránke Záznam, aby sa tu zobrazil, a potom ho vyhľadajte.
msg-preview-unavailable = Náhľad nie je dostupný:
msg-the-exact-record-response-did-not-contain-the-requested = Odpoveď s presným záznamom neobsahovala požadované ID riadka.
msg-the-saved-record-metadata-is-malformed = Metadáta uloženého záznamu majú nesprávny formát.
msg-profile-s-2 = profilov
msg-text-xs-text-destructive = text-xs text-destructive
msg-text-xs-text-muted-foreground = text-xs text-muted-foreground
msg-unavailable-or-stale = Nedostupné alebo neaktuálne
msg-current = Aktuálne
msg-checking = Kontroluje sa…
msg-retry = Skúsiť znova
msg-open = Otvoriť
msg-choose-a-csv-file-first = Najprv vyberte súbor CSV.
msg-preview-is-empty-check-the-csv-and-its-header-rows = Náhľad je prázdny — skontrolujte CSV a jeho riadky hlavičky.
msg-tables-2 = Tabuľky:
msg-table-s-detected = rozpoznaných tabuliek
msg-preview = Náhľad
msg-importing = Importuje sa…
msg-import-atomically = Importovať atomicky
msg-row-s-shown = zobrazených riadkov
msg-first = · prvých
msg-data-rows = dátových riadkov
msg-choose-a-table = Vyberte tabuľku.
msg-choose-a-target-column = Vyberte cieľový stĺpec.
msg-the-selected-table-no-longer-exists = Vybraná tabuľka už neexistuje.
msg-existing-scripts = Existujúce skripty
msg-script-s = skriptov
msg-create-logic = Vytvoriť logiku
msg-loading-columns = Načítavajú sa stĺpce…
msg-choose-a-target-column-2 = Vyberte cieľový stĺpec
msg-target-column = Cieľový stĺpec
msg-submit-blocked-locally = Odoslanie bolo miestne zablokované:
msg-save-replacement = Uložiť náhradu
msg-save-logic = Uložiť logiku
msg-inherited-cannot-toggle-here = zdedené – tu sa nedá prepnúť
msg-click-to-toggle = kliknutím prepnete
msg-not-grantable = nemožno udeliť
msg-unavailable-cannot-inspect = Nedostupné — nemožno skontrolovať
msg-create-role = Vytvoriť rolu
msg-role-s = rolí
msg-inherits = dedí
msg-you-do-not-outrank-this-user = Nemáte vyššie oprávnenia než tento používateľ
msg-reset = Obnoviť
msg-inherits-every-grant-of = Dedí všetky oprávnenia roly
msg-role = Rola ·
msg-user = Používateľ ·
msg-no-role = bez roly
msg-loading-objects = Načítavajú sa objekty…
msg-no-inspectable-objects = Žiadne objekty na kontrolu
msg-object-or-table = Objekt alebo tabuľka
msg-loading-the-grant-matrix-for = Načítava sa matica oprávnení pre
msg-the-current-role = aktuálnu rolu
msg-could-not-load-the-grant-matrix = Maticu oprávnení sa nepodarilo načítať
msg-choose-a-template-file = Vyberte súbor šablóny
msg-render-a-preview-first = Najprv vykreslite náhľad
msg-choose-an-output-path = Vyberte výstupnú cestu
msg-rendering = Vykresľuje sa…
msg-render-preview = Vykresliť náhľad
msg-provider-health = Stav poskytovateľa —
msg-provider-status-has-not-been-loaded-yet = Stav poskytovateľa zatiaľ nebol načítaný.
msg-last-success = Posledný úspech:
msg-covered-currencies = Pokryté meny:
msg-verified = · overené
msg-refresh = Obnoviť
msg-a-currency-is-its-three-letter-iso-4217-code = Mena sa zadáva trojpísmenovým kódom ISO 4217.
msg-choose-a-rate-provider = Vyberte poskytovateľa kurzov.
msg-enable = Povoliť
msg-a-record-id-is-a-positive-number = ID záznamu je kladné číslo.
msg-choose-a-profile-first = Najprv vyberte profil.
msg-find-evidence = Nájsť podklady
msg-the-latest-server-row-did-not-include-a-valid-revision = Najnovší riadok zo servera neobsahoval platnú revíziu.
msg-stale-search-hit = Neaktuálny výsledok vyhľadávania
msg-that-linked-record-is-archived-or-no-longer-available-s = Prepojený záznam je archivovaný alebo už nie je dostupný. Znova vyhľadajte a vyberte aktuálny záznam.
msg-the-server-returned-an-invalid-inserted-row-id = Server vrátil neplatné ID vloženého riadka.
msg-archived-versions-are-read-only-and-cannot-use-record-n = Archivované verzie sú iba na čítanie a nemôžu používať navigáciu záznamov.
msg-unsaved-changes-save-or-discard-first = Neuložené zmeny — najprv ich uložte alebo zahoďte.
msg-this-row-was-opened-by-id-but-its-ordinal-position-is-u = Tento riadok bol otvorený podľa ID, ale jeho poradová pozícia nie je dostupná. Ak chcete použiť navigáciu podľa pozície, otvorte tabuľku bežným spôsobom.
msg-unsaved-changes-save-or-discard-before-changing-the-fil = Neuložené zmeny — pred zmenou filtra ich uložte alebo zahoďte.
msg-unsaved-changes-save-or-discard-before-clearing-the-fil = Neuložené zmeny — pred vymazaním filtra ich uložte alebo zahoďte.
msg-unsaved-changes-save-or-discard-before-deleting-this-re = Neuložené zmeny — pred odstránením záznamu ich uložte alebo zahoďte.
msg-cannot-open-the-selected-record = Vybraný záznam nemožno otvoriť.
msg-cannot-open-a-record-without-a-valid-profile-table-and- = Záznam nemožno otvoriť bez platného profilu, tabuľky a ID riadka.
msg-go-to-definition-unavailable-for-this-field = Pre toto pole nie je dostupný prechod na definíciu.
msg-no-table-selected = Nie je vybraná tabuľka.
msg-loading-form = Načítava sa formulár…
msg-no-record-loaded = Nie je načítaný žiadny záznam.
msg-filtered = FILTROVANÉ ·
msg-first-2-000 = · prvých 2 000
msg-hide = Skryť
msg-more = Viac
msg-read-only = · iba na čítanie
msg-discard = Zahodiť
msg-cancel = Zrušiť
msg-a-locally-saved = Miestne uložený
msg-draft-is-available = koncept je dostupný.
msg-save-or-discard-the-draft-before-viewing-its-committed- = Pred zobrazením zaúčtovanej evidencie koncept uložte alebo zahoďte.
msg-save-or-discard-the-draft-before-deleting-this-record = Pred odstránením záznamu koncept uložte alebo zahoďte.
msg-delete-record = Odstrániť záznam č.
msg-permanently = natrvalo?
msg-archive-version = Archivovať verziu č.
msg-no-fields = Žiadne polia
msg-locked = · zamknuté
msg-new = Nový
msg-focus-archived-version-is-read-only = ↑↓ výber · archivovaná verzia je iba na čítanie
msg-focus-enter-edit-tab-shift-tab-next-previous-editable-f = ↑↓ výber · Enter upraviť · Tab/Shift+Tab ďalšie/predchádzajúce upraviteľné pole · Esc zrušiť · Ctrl/Cmd+S uložiť — validácia, skripty a výpočty Steel zostávajú aktívne. Prenášanie nastavíte v Tabuľky → Nastavenia.
msg-committed-posting-for = Uložené zaúčtovanie pre
msg-record = záznam č.
msg-unnamed-journal = Denník bez názvu
msg-closed = Uzavreté
msg-debit = Má dať
msg-no-account = Bez účtu
msg-original = Pôvodné
msg-opening-another-record-will-replace-the-editor-the-loca = Otvorením iného záznamu sa nahradí obsah editora. Miestna snímka konceptu zostane dostupná na obnovenie.
msg-username-must-be-at-least-3-characters-letters-digits = Používateľské meno musí mať aspoň 3 znaky (písmená, číslice, _ . -)
msg-enter-a-valid-email-address = Zadajte platnú e-mailovú adresu
msg-password-must-be-at-least-8-characters = Heslo musí mať aspoň 8 znakov
msg-timezone-is-required-e-g-europe-bratislava = Časové pásmo je povinné (napr. Europe/Bratislava)
msg-choose-a-workspace-first-home-workspace = Najprv vyberte pracovný priestor (Domov → Pracovný priestor).
msg-enter-a-search-query = Zadajte vyhľadávací dopyt.
msg-choose-a-table-before-opening-number-positions-and-ids- = Pred otvorením :number vyberte tabuľku; pozície a ID sú špecifické pre tabuľku.
msg-the-resolved-record-could-not-be-opened = Nájdený záznam sa nepodarilo otvoriť.
msg-search-hit-no-longer-matches-the-current-row = Výsledok vyhľadávania už nezodpovedá aktuálnemu riadku.
msg-search-hit-has-no-openable-workspace-target = Výsledok vyhľadávania nemá otvoriteľný cieľ v pracovnom priestore.
msg-table-s = tabuliek
msg-no-query-yet = Zatiaľ žiadny dopyt
msg-no-results = Žiadne výsledky
msg-no-results-yet = Zatiaľ žiadne výsledky
msg-try-a-broader-query-or-switch-tables = Skúste všeobecnejší dopyt alebo prepnite tabuľku.
msg-enter-a-query-above-and-press-search-use-column-value-f = Zadajte dopyt vyššie a stlačte Hľadať. Pre podmienky stĺpcov použite %column:value.
msg-stale-unavailable = Neaktuálne/nedostupné
msg-validating = Overuje sa…
msg-refresh-retry = Obnoviť / skúsiť znova
msg-unsupported-protocol = Nepodporovaný protokol
msg-enter-a-valid-http-or-https-grpc-endpoint = Zadajte platný koncový bod gRPC cez HTTP alebo HTTPS.
msg-record-navigation-updated = Navigácia záznamov bola aktualizovaná
msg-table-navigation-updated = Navigácia tabuľky bola aktualizovaná
msg-settings-are-not-saved-to-disk = Nastavenia nie sú uložené na disku
msg-your-draft-is-kept-for-this-session-save-it-to-config-t = Koncept zostane zachovaný počas tejto relácie. Ak ho chcete uložiť natrvalo, uložte ho do config.toml.
msg-save = Uložiť
msg-settings-saved = Nastavenia boli uložené
msg-your-changes-were-written-to-config-toml = Zmeny boli zapísané do config.toml.
msg-settings-were-not-saved = Nastavenia neboli uložené
msg-dismiss = Zavrieť
msg-changes-discarded = Zmeny boli zahodené
msg-connection-successful = Pripojenie bolo úspešné
msg-connection-failed = Pripojenie zlyhalo
msg-settings-could-not-be-loaded-so-no-configuration-change = Nastavenia sa nepodarilo načítať, preto nie sú k dispozícii žiadne zmeny konfigurácie na uloženie.
msg-showing = Zobrazuje sa
msg-featured = odporúčané
msg-saved-2 = · uložené:
msg-no-featured-themes-match = Žiadne odporúčané motívy nevyhovujú „
msg-hide-all-themes = Skryť všetky motívy
msg-font-size = Veľkosť písma:
msg-px = px
msg-use-default = Použiť predvolené (
msg-testing = Testuje sa…
msg-test-connection = Otestovať pripojenie
msg-browse-tables-in = Prehliadať tabuľky v
msg-this-profile-has-no-tables-yet = Tento profil zatiaľ nemá žiadne tabuľky.
msg-some-setup-is-unavailable = Časť nastavenia nie je dostupná.
msg-inherit = Zdediť
msg-unavailable-navigation-metadata-was = Nedostupné — metadáta navigácie boli { $state }.
msg-effective-columns = Platné stĺpce ·
msg-type-unavailable = typ nie je dostupný
msg-read-only-2 = · iba na čítanie
msg-generated = · generované
msg-table-setup = Nastavenie tabuľky ·
msg-set-up-how-this-table-behaves-while-working-with-it-car = Nastavte správanie tabuľky počas práce. Pravidlá prenášania určujú, čo prevezme nový riadok — rovnako ako
msg-in-the-tui-and-the-per-field-carry-on-record-record-sta = v TUI a prenášanie jednotlivých polí v Zázname. Záznam zostáva miestom nastavenia.
msg-unset-nothing-copy-last-saved-row-sticky-last-typed-val = nenastavené = nič · kópia = posledný uložený riadok · lepkavé = posledná zadaná hodnota · +1 = koncové číslo +1 · dnes = dnešný dátum · vymazať = prázdne aj s predvolenou hodnotou.
msg-save-setup = Uložiť nastavenie
msg-stored-locally-as = Miestne uložené ako
msg-form-nav = form_nav:
msg-same-key-record-reads-changes-apply-next-time-record-op = — rovnaký kľúč číta Záznam. Zmeny sa prejavia pri ďalšom otvorení tabuľky v Zázname.
msg-minimum-cannot-exceed-maximum = Minimum nemôže byť väčšie než maximum.
msg-a-display-mask-needs-exactly-one-input-character = Maska zobrazenia potrebuje práve jeden vstupný znak.
msg-a-pattern-range-cannot-end-before-it-starts = Rozsah vzoru nemôže končiť pred svojím začiatkom.
msg-enter-a-column = Zadajte stĺpec.
msg-enter-a-rule-name = Zadajte názov pravidla.
msg-enter-a-set-name-and-at-least-one-reusable-rule = Zadajte názov sady a aspoň jedno opakovane použiteľné pravidlo.
msg-no-set = (žiadna sada)
msg-apply-set = Použiť sadu
msg-save-validation = Uložiť validáciu
msg-save-reusable-rule = Uložiť opakovane použiteľné pravidlo
msg-available = Dostupné:
msg-save-set = Uložiť sadu
msg-0-3-alphabetic-4-5-one-of = 0-3 | alphabetic
4,5 | one-of=-,+
msg-home = Domov
msg-tables-3 = Tabuľky
msg-record-2 = Záznam
msg-documents = Dokumenty
msg-history = História
msg-print = Tlač
msg-settings = Nastavenia
msg-import-csv = Importovať CSV
msg-export-csv = Exportovať CSV
msg-analytics = Analytika
msg-admin = Administrácia
msg-permissions = Oprávnenia
msg-design = Návrh
msg-table-logic = Logika tabuľky
msg-validations = Validácie
msg-exchange-rates = Výmenné kurzy
msg-error = Chyba
msg-warning = Upozornenie
msg-info = Informácia
msg-steel-source = Zdroj Steel
msg-complete-with = Doplniť pomocou
msg-ctrl-space = Ctrl/⌘ Space
msg-steel-code-editor-suggestions-may-appear-while-typing-u = Editor kódu Steel. Návrhy sa môžu zobrazovať počas písania. Vyberte ich šípkami nahor a nadol,
        vložte klávesom Enter alebo Tab a zatvorte klávesom Escape.
msg-steel-get-column-orders-amount-1 = (+ (steel_get_column "orders" "amount") 1)
msg-steel-completions = Dopĺňanie Steel
msg-steel-diagnostics = Diagnostika Steel
msg-no-editor-diagnostics = Editor nehlási žiadne problémy.
msg-line = · riadok
msg-column = , stĺpec
msg-workspace-unavailable = Pracovný priestor nie je dostupný
msg-choose = Vybrať
msg-archived-versions-cannot-be-linked-as-current-records = Archivované verzie nemožno prepojiť ako aktuálne záznamy.
msg-archived = Archivované
msg-select = Vybrať
msg-no-results-2 = Žiadne výsledky.

# --- Dynamic React messages -----------------------------------------------
dynamic-sharedprofile-global = { $sharedProfile } (globálne)
dynamic-shared-sharedprofile = zdieľané: { $sharedProfile }
dynamic-length-table-s-in-selectedprofile = { $length } tabuliek v { $selectedProfile }
dynamic-value1 = → { $value1 }
dynamic-display-value1 = · zobrazenie: { $value1 }
dynamic-length-user-length-2-system = { $length } používateľských · { $length_2 } systémových
dynamic-length-table-s = { $length } tabuliek
dynamic-length-link-s = · { $length } prepojení
dynamic-charttype-chart = · graf { $chartType }
dynamic-column-name-is-already-in-the-draft = Stĺpec „{ $name }“ už je v koncepte.
dynamic-value1-columns-cannot-post-to-the-quantity-ledger = Stĺpce { $value1 } nemôžu zapisovať do množstevnej evidencie.
dynamic-generated-aliases-use-generated-name-display-alias-pair = Aliasy generovaných stĺpcov používajú generovaný_názov=Zobrazovaný alias: { $pair }
dynamic-table-value1-created-value2 = Tabuľka „{ $value1 }“ bola vytvorená. { $value2 }
dynamic-table-table-was-not-found-in-profile = Tabuľka „{ $table }“ sa v profile „{ $profile }“ nenašla.
dynamic-column-name-already-exists-or-is-already-staged = Stĺpec „{ $name }“ už existuje alebo je pripravený.
dynamic-type-table-to-confirm-deletion = Odstránenie potvrďte zadaním „{ $table }“.
dynamic-table-table-deleted = Tabuľka „{ $table }“ bola odstránená.
dynamic-sql-type = · { $sql_type }
dynamic-copied-into-value1 = Skopírované do „{ $value1 }“.
dynamic-could-not-read-value1-e = „{ $value1 }“ sa nepodarilo načítať: { $e }
dynamic-document-id = Dokument č. { $id }
dynamic-table-name = · { $table_name }
dynamic-selectedid-value2 = #{ $selectedId }{ $value2 }
dynamic-length-chars = { $length } znakov
dynamic-length-archived-row-s = { $length } archivovaných riadkov
dynamic-v-version = v{ $version }
dynamic-archived-v-version = Archivované v{ $version }
dynamic-profile = · { $profile }
dynamic-structuralissue-fix-the-local-structural-error-before-a = { $structuralIssue } Pred odoslaním skriptu na validáciu serverom opravte miestnu štrukturálnu chybu.
dynamic-edit-script-editingscriptid = Upraviť skript č. { $editingScriptId }
dynamic-replace-targetcolumn-logic = Nahradiť logiku stĺpca { $targetColumn }
dynamic-for-selectedgrantsrole = pre rolu { $selectedGrantsRole }
dynamic-preview-rendered-for-profile-table-value3-template-valu = Náhľad vykreslený pre { $profile }/{ $table } č. { $value3 } — šablóna: { $value4 }
dynamic-preview-rendered-template-value1 = Náhľad vykreslený — šablóna: { $value1 }
dynamic-exported-to-value1 = Exportované do { $value1 }
dynamic-rates-verified-through-verifiedthrough-daysbehind-day-s = Kurzy overené do { $verifiedThrough } · oneskorenie { $daysBehind } dní
dynamic-finished-at = → { $finished_at }
dynamic-took = · { $took }
dynamic-value1-value2-value3-value4-value5 = #{ $value1 } · { $value2 } { $value3 } → { $value4 } { $value5 }
dynamic-value1-could-not-load-the-latest-server-values-value2 = { $value1 } Najnovšie hodnoty zo servera sa nepodarilo načítať: { $value2 }
dynamic-choose-mine-or-server-for-value1 = Vyberte Moje alebo Server pre: { $value1 }
dynamic-invalid-value-for-originaldisplayname-error = Neplatná hodnota pre „{ $originalDisplayName }“: { $error }
dynamic-invalid-value-for-originaldisplayname-message = Neplatná hodnota pre „{ $originalDisplayName }“: { $message }
dynamic-filtered-row-target-is-no-longer-available-refresh-the- = Filtrovaný riadok { $target } už nie je dostupný. Pred ďalšou navigáciou obnovte filter.
dynamic-v-archivedversion = v{ $archivedVersion }
dynamic-row-recordid = riadok č. { $recordId }
dynamic-sourcerecordid = #{ $sourceRecordId }
dynamic-row-rev-sourcerowrevision = · revízia riadka { $sourceRowRevision }
dynamic-evidence-conversionevidenceid = · podklad č. { $conversionEvidenceId }
dynamic-no-record-resolves-from-navigationnumber-with-the-confi = Pre :{ $navigationNumber } sa v nastavenom režime navigácie nenašiel žiadny záznam.
dynamic-result-value1-of-length-selected-value3 = Vybraný výsledok { $value1 } z { $length }: { $value3 }
dynamic-length-value2-hit-s-value3 = { $length }{ $value2 } výsledkov{ $value3 }
dynamic-recordpath-now-uses-effective-navigation = { $recordPath } teraz používa navigáciu { $effective }.
dynamic-length-more = + ďalších { $length }
dynamic-show-all-themes-length = Zobraziť všetky motívy ({ $length })
dynamic-carry-settings-unavailable-because-table-metadata-is-in = Nastavenia prenášania nie sú dostupné, pretože metadáta tabuľky sú neúplné. { $problems }
dynamic-filtered-by-q = · filtrované podľa „{ $q }“
dynamic-no-table-name-contains-q = Žiadny názov tabuľky neobsahuje „{ $q }“.
dynamic-profile-name = { $profile }/{ $name }
dynamic-label-must-be-a-non-negative-integer = { $label } musí byť nezáporné celé číslo.
dynamic-pattern-line-value1-needs-position-constraint = Riadok vzoru { $value1 } potrebuje „pozícia | podmienka“.
dynamic-invalid-pattern-constraint-consraw = Neplatná podmienka vzoru „{ $consRaw }“.
dynamic-duplicate-conflict-review-datakey-datakey = Duplicitný dataKey pri kontrole konfliktu: { $dataKey }
dynamic-allowed-directly-by-this-role = Povolené priamo touto rolou
dynamic-allowed-through-inherited-role = Povolené prostredníctvom zdedenej roly
dynamic-denied-no-effective-grant = Zamietnuté — žiadne platné oprávnenie
dynamic-stale-unavailable = Neaktuálne/nedostupné
dynamic-current = Aktuálne
dynamic-ayu-dark = Ayu Dark
dynamic-ayu-light = Ayu Light
dynamic-catppuccin-mocha = Catppuccin Mocha
dynamic-catppuccin-latte = Catppuccin Latte
dynamic-tokyo-night = Tokyo Night
dynamic-gruvbox-dark = Gruvbox Dark
dynamic-gruvbox-light = Gruvbox Light
dynamic-nord = Nord
dynamic-you-have-unsaved-changes-leave-this-record-and-discard- = Máte neuložené zmeny. Chcete opustiť tento záznam a zahodiť ich?

# --- Remaining frontend presentation strings -----------------------------
ui-value1 = "{ $value1 }"
ui-unknown-chart-type-charttype = Neznámy typ grafu „{ $chartType }“.
ui-count-rows-in-elapsed-ms-value3 = { $count } riadkov za { $elapsed } ms{ $value3 }
ui-the-backend-refused-the-table = Backend odmietol tabuľku.
ui-user-user-system-system = { $user } používateľských · { $system } systémových
ui-structural-changes-applied = Štrukturálne zmeny boli použité.
ui-the-structural-change-was-refused = Štrukturálna zmena bola odmietnutá.
ui-columns-added = Stĺpce boli pridané.
ui-add-columns-refused = Pridanie stĺpcov bolo odmietnuté.
ui-the-rename-was-refused = Premenovanie bolo odmietnuté.
ui-the-reorder-was-refused-the-table-changed-underneath = Zmena poradia bola odmietnutá — tabuľka sa medzitým zmenila.
ui-the-delete-was-refused = Odstránenie bolo odmietnuté.
ui-the-copy-was-refused = Kopírovanie bolo odmietnuté.
ui-exported-to-path = Exportované do { $path }
ui-this-archived-version-returned-no-readable-row-payload = Táto archivovaná verzia nevrátila čitateľný obsah riadka.
ui-the-expression-must-start-with = Výraz musí začínať znakom „(“.
ui-value1-column = { $value1 }{ $column }
ui-operation-value2-via-viatable = { $operation }{ $value2 } cez { $viaTable }
ui-operation-column = { $operation } { $column }
ui-could-not-load-value1-you-can-still-enter-a-target-colu = Nepodarilo sa načítať { $value1 }. Cieľový stĺpec môžete zadať ručne; server ho overí.
ui-logic-saved-as-script-value1-warnings = Logika bola uložená ako skript č. { $value1 }. { $warnings }
ui-logic-saved-as-script-value1 = Logika bola uložená ako skript č. { $value1 }.
ui-no-inheritance = (bez dedenia)
ui-loading-server-authoritative-permission-details = Načítavajú sa rozhodujúce podrobnosti oprávnení zo servera…
ui-the-server-did-not-expose-permission-details-for-this-s = Server neposkytol podrobnosti oprávnení pre tento subjekt; prístup tu nemožno zobraziť.
ui-value1-value2-value3-value4-value5-utc = { $value1 }-{ $value2 }-{ $value3 } { $value4 }:{ $value5 } UTC
ui-value1-value2-value3 = { $value1 }:{ $value2 }:{ $value3 }
ui-days-d-hours-h = { $days }d { $hours }h
ui-hours-h-minutes-m = { $hours }h { $minutes }m
ui-minutes-m-value2-s = { $minutes }m { $value2 }s
ui-s-s = { $s }s
ui-in-value1 = o { $value1 }
ui-value1-ago = pred { $value1 }
ui-value1-value2 = { $value1 }{ $value2 }
ui-value1-coverage-from-through = { $value1 } ({ $coverage }, { $from } → { $through })
ui-revision-value1-source-value2-value3-rate-date-value4-r = revízia { $value1 } · zdroj { $value2 } · { $value3 } · dátum kurzu { $value4 } · zaznamenané { $value5 } · { $value6 }
ui-only-your-draft-changed = Zmenil sa iba váš koncept
ui-only-the-server-changed = Zmenila sa iba verzia na serveri
ui-same-value-on-both-sides = Rovnaká hodnota na oboch stranách
ui-choose-a-value = Vyberte hodnotu
ui-server-owned-value = Hodnota spravovaná serverom
ui-unchanged = Bez zmeny
ui-draft-saved-locally = Koncept bol uložený miestne
ui-conflict-reviewed-save-again-to-retry = Konflikt bol skontrolovaný — opätovným uložením skúste akciu znova.
ui-server-version-is-current = Verzia na serveri je aktuálna.

record-position-archived-version = #{ $id } · archivované v{ $version }
record-position-archived = #{ $id } · archivované
record-position-unavailable = #{ $id } · pozícia nie je dostupná
record-filter-position = { $position }/{ $count } zhôd
record-filter-new-row = nový riadok · { $count } zhôd
record-filter-not-loaded = aktuálny riadok nie je medzi načítanými zhodami
record-filter-not-match = aktuálny riadok nie je zhoda
record-title-filtered = { $table } [filtrované]
ui-cannot-open-name-malformed-table-metadata-fields = { $name } nemožno otvoriť: nesprávne metadáta tabuľky — { $fields }.
ui-not-configured = Nenastavené
ui-unavailable = Nedostupné
ui-label-selected-table-was-not-present = { $label }: vybraná tabuľka nebola dostupná
ui-label-state = { $label }: { $state }
ui-validation-saved = Validácia bola uložená.
ui-the-validation-was-refused = Validácia bola odmietnutá.
ui-reusable-rule-saved = Opakovane použiteľné pravidlo bolo uložené.
ui-save-failed = Uloženie zlyhalo.
ui-validation-set-saved = Validačná sada bola uložená.
ui-go = Prejsť
ui-text-muted-foreground-italic = text-muted-foreground italic
ui-text-emerald-700-dark-text-emerald-400 = text-emerald-700 dark:text-emerald-400
ui-text-amber-700-dark-text-amber-400 = text-amber-700 dark:text-amber-400
ui-text-fuchsia-700-dark-text-fuchsia-400-font-semibold = text-fuchsia-700 dark:text-fuchsia-400 font-semibold
ui-text-blue-700-dark-text-blue-400 = text-blue-700 dark:text-blue-400
ui-text-cyan-700-dark-text-cyan-400 = text-cyan-700 dark:text-cyan-400
ui-text-violet-700-dark-text-violet-400 = text-violet-700 dark:text-violet-400
ui-nothing-opt-the-field-out-of-a-rule = nič — pole sa vynechá z pravidla
ui-the-value-from-the-last-saved-row = hodnota z posledného uloženého riadka
ui-the-value-you-last-typed-in-this-field-on-any-row = hodnota, ktorú ste naposledy zadali do tohto poľa v ľubovoľnom riadku
ui-the-copied-value-trailing-number-raised-by-one = skopírovaná hodnota so zvýšeným koncovým číslom o jeden
ui-today-s-date-written-the-way-the-field-displays-it = dnešný dátum zapísaný vo formáte poľa
ui-empty-even-where-a-new-row-installs-a-default = prázdne, aj keď nový riadok nastavuje predvolenú hodnotu
ui-prefix-next = { $prefix }{ $next }
ui-value1-value2-value3-2 = { $value1 }-{ $value2 }-{ $value3 }
ui-todaydate-t00-00-00 = { $todayDate }T00:00:00
ui-unknown = Neznáme
ui-all-data-tables = Všetky dátové tabuľky
ui-profile-all-tables = { $profile } / Všetky tabuľky
ui-profile-journal = { $profile } / Denník
ui-profile-exchange-rates = { $profile } / Výmenné kurzy
ui-profile-table = { $profile } / { $table }
ui-allowed-directly-by-this-role-through-object = Povolené priamo touto rolou cez { $object }.
ui-allowed-through-an-inherited-effective-grant-matching-o = Povolené cez zdedené platné oprávnenie zodpovedajúce { $object }; zdrojová rola nie je v tomto náhľade dostupná.
ui-denied-no-effective-grant-matches-this-object-and-actio = Zamietnuté — tomuto objektu a akcii nezodpovedá žiadne platné oprávnenie.
ui-this-version-is-already-archived-and-is-read-only = Táto verzia je už archivovaná a je iba na čítanie.
ui-save-or-discard-the-draft-before-archiving-this-record = Pred archivovaním záznamu koncept uložte alebo zahoďte.
ui-decimal-must-contain-between-1-and-128-characters = Desatinné číslo musí mať 1 až 128 znakov
ui-decimal-must-contain-digits = Desatinné číslo musí obsahovať číslice
ui-decimal-must-use-canonical-base-10-notation = Desatinné číslo musí používať kanonický zápis so základom 10
ui-invalid-email-address = Neplatná e-mailová adresa
ui-invalid-iban = Neplatný IBAN
ui-invalid-card-number = Neplatné číslo karty
ui-invalid-date-yyyy-mm-dd = Neplatný dátum (RRRR-MM-DD)
ui-invalid-time-hh-mm-ss = Neplatný čas (HH:mm[:ss])
ui-invalid-date-time = Neplatný dátum a čas
ui-country = Krajina
ui-calling-code = Telefónna predvoľba
ui-number-type = Typ čísla
ui-bank = Banka
ui-branch = Pobočka
ui-domain = Doména
ui-card-type = Typ karty
ui-format = Formát
ui-check-digit = Kontrolná číslica
ui-corrected-value = Opravená hodnota
ui-weekday = Deň v týždni
ui-day-of-year = Deň v roku
ui-visa = Visa
ui-mastercard = Mastercard
ui-american-express = American Express
ui-discover = Discover
ui-jcb = JCB
ui-diners-club = Diners Club
ui-maestro = Maestro
ui-body-value2 = { $body }{ $value2 }
ui-gtin-expectedlength-must-be-expectedlength-2-digits = GTIN-{ $expectedLength } musí mať { $expectedLength_2 } číslic
ui-invalid-gtin-expectedlength-check-digit = Neplatná kontrolná číslica GTIN-{ $expectedLength }
ui-bind-a-value-or-function = Naviazať hodnotu alebo funkciu
ui-conditional-expression = Podmienený výraz
ui-multi-branch-conditional = Viacvetvová podmienka
ui-create-local-bindings = Vytvoriť miestne väzby
ui-create-a-function = Vytvoriť funkciu
ui-evaluate-expressions-in-sequence = Vyhodnotiť výrazy postupne
ui-boolean-conjunction = Logická konjunkcia
ui-boolean-disjunction = Logická disjunkcia
ui-boolean-negation = Logická negácia
ui-read-an-allowlisted-table-column = Načítať povolený stĺpec tabuľky
ui-sum-a-related-column-via-an-anchor = Sčítať súvisiaci stĺpec cez väzbu
ui-find-the-minimum-related-value-via-an-anchor = Nájsť najmenšiu súvisiacu hodnotu cez väzbu
ui-find-the-maximum-related-value-via-an-anchor = Nájsť najväčšiu súvisiacu hodnotu cez väzbu
ui-count-related-column-values-via-an-anchor = Spočítať hodnoty súvisiaceho stĺpca cez väzbu
ui-count-distinct-related-values-via-an-anchor = Spočítať jedinečné súvisiace hodnoty cez väzbu
ui-test-whether-any-related-boolean-is-true = Overiť, či je niektorá súvisiaca logická hodnota pravdivá
ui-test-whether-every-related-boolean-is-true = Overiť, či sú všetky súvisiace logické hodnoty pravdivé
ui-count-related-rows-via-an-anchor = Spočítať súvisiace riadky cez väzbu
ui-test-whether-related-rows-exist-via-an-anchor = Overiť existenciu súvisiacich riadkov cez väzbu
ui-decimal-safe-addition = Bezpečné sčítanie desatinných čísel
ui-decimal-safe-subtraction = Bezpečné odčítanie desatinných čísel
ui-decimal-safe-multiplication = Bezpečné násobenie desatinných čísel
ui-decimal-safe-division = Bezpečné delenie desatinných čísel
ui-raise-to-a-power = Umocniť
ui-square-root = Druhá odmocnina
ui-greater-than-comparison = Porovnanie väčšie než
ui-less-than-comparison = Porovnanie menšie než
ui-equality-comparison = Porovnanie rovnosti
ui-greater-than-or-equal-comparison = Porovnanie väčšie alebo rovné
ui-less-than-or-equal-comparison = Porovnanie menšie alebo rovné
ui-minimum-value = Najmenšia hodnota
ui-maximum-value = Najväčšia hodnota
ui-absolute-value = Absolútna hodnota
ui-round-a-decimal-value = Zaokrúhliť desatinnú hodnotu
ui-natural-logarithm = Prirodzený logaritmus
ui-logarithm = Logaritmus
ui-base-10-logarithm = Logaritmus so základom 10
ui-exponential = Exponenciála
ui-sine = Sínus
ui-cosine = Kosínus
ui-tangent = Tangens
ui-boolean-true = Logická hodnota pravda
ui-boolean-false = Logická hodnota nepravda
ui-approaching-limit-count-maxlabel-characters-warning-at- = Blížite sa k limitu: { $count }/{ $maxLabel } znakov (upozornenie pri { $warn_at })
ui-validation-failed-for-column-datakey-value-is-required = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota je povinná
ui-validation-failed-for-column-datakey-empty-value-is-not = Validácia stĺpca „{ $dataKey }“ zlyhala: prázdna hodnota nie je povolená
ui-validation-failed-for-column-datakey-value-exceeds-mask = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota prekračuje kapacitu masky { $rawSlotCount } nespracovaných znakov
ui-validation-failed-for-column-datakey-value-contains-mas = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota obsahuje literál masky „{ $ch }“; odošlite nespracovanú hodnotu bez oddeľovačov zobrazenia
ui-validation-failed-for-column-datakey-character-value2-a = Validácia stĺpca „{ $dataKey }“ zlyhala: znak „{ $value2 }“ na pozícii { $index } porušuje podmienku vzoru
ui-validation-failed-for-column-datakey-value-is-shorter-t = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota je kratšia než minimálna dĺžka { $min }
ui-validation-failed-for-column-datakey-value-exceeds-the- = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota prekračuje maximálnu dĺžku { $max }
ui-validation-failed-for-column-datakey-value-is-not-one-o = Validácia stĺpca „{ $dataKey }“ zlyhala: hodnota nie je medzi povolenými možnosťami
ui-default-cool-blue-dark = Predvolený · chladný modrý tmavý
ui-clean-light = Čistý svetlý
ui-warm-dark-pastel-accents = Teplý tmavý · pastelové akcenty
ui-warm-light-same-palette = Teplý svetlý · rovnaká paleta
ui-neon-blues-on-deep-navy = Neónové modré na tmavomodrom pozadí
ui-warm-amber-on-brown = Teplá jantárová na hnedom pozadí
ui-warm-light-same-amber = Teplý svetlý · rovnaká jantárová
ui-muted-arctic-blues = Tlmené arktické modré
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
record-buffers-label = Otvorené záznamy
record-buffer-unsaved = Neuložené zmeny
record-buffer-close = Zavrieť { $record }
