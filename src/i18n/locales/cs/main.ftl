# ============================================================================
# Czech (cs) locale. Keys must stay identical to locales/en/main.ftl.
history-row-number = Řádek č. { $id }
role-reason-outranks-you = má vyšší oprávnění než vy
role-reason-built-in = vestavěná
role-reason-still-assigned = stále přiřazená
steel-document-not-open = Dokument není otevřený: { $uri }
steel-full-document-change-required = Je vyžadována změna celého obsahu dokumentu.
steel-language-server-not-initialized = Jazykový server Steel není inicializován.
steel-language-server-shutting-down = Jazykový server Steel se vypíná.
steel-method-not-found = Metoda nebyla nalezena: { $method }
record-archived-read-only = Archivované verze jsou pouze pro čtení.
permission-choose-subject = Vyberte roli nebo uživatele s aktuální rolí, jehož přístup chcete zkontrolovat.
permission-choose-action = Vyberte akci, jejíž přístup chcete zkontrolovat.
permission-unsupported-action-explanation = Náhled oprávnění tuto akci nepodporuje.
permission-unsupported-action = Nedostupné — nepodporovaná akce
permission-incomplete-details = Server neposkytl úplné podrobnosti o oprávněních.
permission-no-objects-explanation = Server pro tento subjekt neposkytl žádné objekty, které lze zkontrolovat.
permission-no-objects = Nedostupné — žádné kontrolovatelné objekty
permission-choose-object = Vyberte objekt, jehož přístup chcete zkontrolovat.
permission-object-unavailable = Tento objekt nelze zkontrolovat ani k němu udělit přístup.
command-palette-title = Paleta příkazů
command-palette-description = Vyhledejte příkaz, který chcete spustit…
theme-preview = Náhled motivu { $theme }
admin-shared-global = Sdílené (globální)
validation-minimum = Minimum
validation-maximum = Maximum
validation-warning-threshold = Hranice upozornění
logic-dependencies-for = Závislosti pro { $column }
recent-record-retry-current = Znovu načíst aktuální záznam { $id } v { $profile } { $table }
recent-record-retry-archived = Znovu načíst archivovanou verzi { $version } záznamu { $id } v { $profile } { $table }
recent-record-open-current = Otevřít aktuální záznam { $id } v { $profile } { $table }
recent-record-open-archived = Otevřít archivovanou verzi { $version } záznamu { $id } v { $profile } { $table }
record-changed-after-load = Tento záznam se po načtení změnil.
record-field-details = Typ: { $type }{ $link }{ $auto }{ $validated }
record-field-auto-suffix = { " [automatické]" }
record-field-validated-suffix = { " · ověřované" }
record-view-label = Zobrazení záznamu
steel-diagnostic-summary = { $errors ->
    [one] Jedna chyba
    [few] { $errors } chyby
   *[other] { $errors } chyb
  }, { $warnings ->
    [one] jedno upozornění
    [few] { $warnings } upozornění
   *[other] { $warnings } upozornění
  }.
design-type-table-to-confirm = Potvrďte zadáním { $table }
table-editable = Upravitelná
table-physical-structure = Fyzická struktura
table-profile-metadata = Metadata profilu
table-actions-for = Akce pro { $table }
table-loading-setup = Načítá se platné nastavení pro { $table }
table-navigation-metadata-state = Metadata navigace: { $state }
rates-never-ran = Ještě neproběhl
rates-behind = Neaktuální
rates-current = Aktuální
rates-current-explanation = Kurzy jsou aktuální.
rates-no-successful-import = Zatím nebyl zaznamenán žádný úspěšný import.
rates-days-behind = { $days ->
    [one] Zpoždění jeden den.
    [few] Zpoždění { $days } dny.
   *[other] Zpoždění { $days } dní.
  }
rates-import-running-next = Import probíhá; další je naplánován na { $time }{ $suffix }
rates-import-idle-next = Import je nečinný; další je naplánován na { $time }{ $suffix }
rates-relative-suffix = { " (" }{ $relative }).
rates-import-running = Import probíhá.
rates-import-idle = Import je nečinný.
rates-postable-through = transakce { $transactions }, výpisy { $statements }
rates-no-conversion = Pro tuto hodnotu není zaznamenán žádný přepočet.
common-roles = role
common-users = uživatelé
common-list-and = { " a " }
permissions-catalog-refresh-failed = Katalog { $catalogues } se nepodařilo obnovit. Nadále se zobrazují dříve načtená data.
common-unknown = Neznámé
import-completed-summary = Importovaných řádků: { $rows } do { $profile }{ $tables }.
steel-validation-notice = Diagnostika editoru je pouze informativní. Pro syntaxi Steel, propojení schématu, typy sloupců, závislosti a uložení je rozhodující server.
steel-table-via-anchor = tabulka přes vazbu
steel-table-column-via-anchor = tabulka.sloupec přes vazbu
steel-aggregate-expects = { $aggregate } očekává { $expected }.
steel-aggregate-requires-anchor = { $aggregate } vyžaduje klauzuli vazby via.
steel-form-needs-operator = Formulář Steel potřebuje za „(“ operátor nebo název formuláře.
steel-first-item-must-be-operator = První položka formuláře Steel musí být operátor nebo název formuláře.
steel-form-expects = { $form } očekává { $expected }.
steel-get-column-arguments = steel_get_column očekává přesně dva textové argumenty: tabulku a sloupec.
steel-arity-condition-branches = podmínku, výraz pro pravdivou větev a výraz pro nepravdivou větev
steel-arity-one-argument = jeden argument
steel-arity-two-arguments = dva argumenty
steel-arity-name-value = název a hodnotu
steel-arity-bindings-expression = vazby nebo parametry následované výrazem
steel-enter-expression = Zadejte výraz Steel.
steel-script-must-start-with-list = Uložený skript Steel musí začínat znakem „(“.
steel-unterminated-comment = Blokový komentář není ukončen znaky |#.
steel-unterminated-string = Textový řetězec není ukončen před koncem řádku.
steel-unexpected-token = Neočekávaný token „{ $token }“.
steel-missing-close-token = Pro „{ $open }“ chybí ukončovací token „{ $close }“.
steel-one-top-level-expression = V každém skriptu použijte jeden výraz nejvyšší úrovně.
steel-current-table-column = Aktuální sloupec tabulky
steel-current-table-column-type = Aktuální sloupec tabulky · { $type }
# Only the values (right of "=") are translated.
# ============================================================================

# --- Společná / sdílená slova ------------------------------------------------
common-cancel = Zrušit
common-no = Ne
common-remove = Odebrat
common-yes = Ano

# --- Chrome stránky (ui/, navbar) --------------------------------------------
ui-back-to-admin = Zpět do administračního panelu
ui-back-to-admin-panel = ← Administrační panel
ui-back-to-form = Zpět do formuláře
ui-close-dialog = Zavřít dialog
ui-err-invalid-redirect = Stránku se nepodařilo znovu načíst. Vraťte se zpět a zkuste to znovu.
ui-dismiss-alert = zavřít upozornění
notice-log-in-first = Nejprve se prosím <a href="/login">přihlaste</a>.
services-cross-site-rejected = Zamítnuto odeslání formuláře z jiné stránky

nav-admin = Administrace
nav-permissions = Oprávnění
nav-analytics = Analytika
nav-rates = Kurzy
nav-import = Import
nav-export = Export
nav-password = Heslo
nav-log-out = Odhlásit se
nav-login = Přihlášení
nav-register = Registrace
nav-main-menu = hlavní menu
nav-toggle-theme = Přepnout tmavý režim
nav-mobile-menu = mobilní menu

# --- Názvy polí používané ve složených zprávách ------------------------------
label-profile = profil
label-table = tabulka
label-column = sloupec
label-set-name = název sady
label-rule-name = název pravidla
label-validation-set-name = název validační sady
label-minimum = Minimum
label-maximum = Maximum
label-warning-threshold = Hranice upozornění
label-column-name = Název sloupce
label-table-name = Název tabulky
label-linked-table = Odkazovaná tabulka
label-column-alias = Alias sloupce
label-profile-name = Název profilu

# --- Odznaky sloupců ----------------------------------------------------------
column-flag-system = systémový
column-flag-primary-key = primární klíč
column-flag-nullable = může být prázdný
column-flag-required = povinný
column-flag-quantity-ledger = kvantitativní evidence
column-flag-half-up = zaokrouhleno nahoru
column-flag-read-only = pouze pro čtení
column-flag-generated = generovaný
column-flag-generated-from = generováno z { $source }

# --- Přihlášení / registrace / změna hesla -----------------------------------
login-title = Přihlášení
login-username-or-email = Uživatelské jméno nebo e-mail
login-password = Heslo
login-optional = (volitelné)
login-button-login = Přihlásit se
login-no-account = Ještě nemáte účet?
login-error-title = Přihlášení se nezdařilo
login-error-identifier-required = Uživatelské jméno nebo e-mail je povinné
login-error-invalid-token = Server vrátil neplatný přístupový token

register-title = Registrace
register-button-register = Registrovat se
register-confirm-password = Potvrdit heslo
register-have-account = Už máte účet?
register-error-title = Registrace se nezdařila
register-success-title = Registrace úspěšná. Nyní se můžete přihlásit.
register-success-message =
    ID uživatele: { $id }
    Uživatelské jméno: { $username }
    E-mail: { $email }
    Role: { $role }
    Časové pásmo: { $timezone }
    Země telefonu: { $phone_country }

field-username = Uživatelské jméno
field-email = E-mail
field-timezone = Časové pásmo
field-phone-country = Země telefonu
field-current-password = Aktuální heslo
field-new-password = Nové heslo
field-confirm-new-password = Potvrdit nové heslo

# --- React-specific static labels -----------------------------------------
gui-roles-users-and-grants-server-is-authoritative-for-ever = Role, uživatelé a oprávnění. Každou operaci rozhodujícím způsobem řídí server.
gui-grants = Oprávnění
gui-no-access = Bez přístupu
gui-read-only = Pouze pro čtení
gui-held-by = Držitel
gui-built-in = vestavěná
gui-no-roles = Žádné role.
gui-no-users = Žádní uživatelé.
gui-start-over = Začít znovu
gui-structural-role-read-is-the-only-thing-it-may-ever-hold = Strukturální role: může mít pouze oprávnění ke čtení.
gui-check-access = Zkontrolovat přístup
gui-read-only-preview-from-server-authoritative-effective-g = Náhled platných oprávnění ze serveru pouze pro čtení. Objekty, které server neposkytuje, zůstávají nedostupné.
gui-subject = Subjekt
gui-object-or-table = Objekt nebo tabulka
gui-action = Akce
gui-no-role-is-available-for-grant-inspection = Pro kontrolu oprávnění není dostupná žádná role.
gui-everything = vše
gui-no-grantable-objects-for-this-role-create-tables-first- = Pro tuto roli nejsou dostupné žádné objekty, ke kterým lze udělit přístup. Nejprve vytvořte tabulky nebo zkontrolujte svá oprávnění.
gui-role-name = Název role
gui-permission-subject = Subjekt oprávnění
gui-role-or-user = Role nebo uživatel
gui-permission-object = Objekt oprávnění
gui-permission-action = Akce oprávnění
gui-global-search-across-the-workspace-same-tantivy-index-a = Globální vyhledávání v pracovním prostoru — používá stejný index Tantivy jako výběr souvisejícího záznamu. Podporuje volný text a
gui-column = %column
gui-data = %data
gui-order-by = %order_by
gui-modifiers-with-a-table-selected = modifikátory. Při vybrané tabulce
gui-number = :number
gui-opens-that-id-or-visible-position-according-to-record-n = otevře dané ID nebo viditelnou pozici podle nastavení navigace záznamů.
gui-query = Dotaz
gui-free-text-search-plus-column-constraints-on-the-server- = Volné textové vyhledávání s podmínkami pro sloupce v indexu serveru. Výběrem tabulky zúžíte rozsah.
gui-choose-a-workspace-on-home-first = Nejprve vyberte pracovní prostor na domovské stránce.
gui-results = Výsledky
gui-prev = Předchozí
gui-more = Více
gui-label = Označení
gui-preview = Náhled
gui-load-more = Načíst další
gui-search-e-g-acme-status-active-or-6 = Hledat… např. ACME, %status:active nebo :6
gui-search-results = Výsledky vyhledávání
gui-admin-console-is-available-to-admin-and-superadmin-role = Konzola správce je dostupná pouze rolím admin a superadmin. Vaše role je
gui-ask-an-admin-to-grant-you-access-or-switch-to-an-admin- = Požádejte správce o přístup nebo přepněte na pracovní prostor správce.
gui-profile-tables-columns-shared-tables-live-in = Profil → tabulky → sloupce. Sdílené tabulky patří do
gui-and-are-visible-from-every-profile = a jsou viditelné z každého profilu.
gui-no-profiles = Žádné profily.
gui-refresh = Obnovit
gui-select-a-profile-to-browse-its-tables = Vyberte profil, jehož tabulky chcete procházet.
gui-global = globální
gui-no-tables-in-this-profile = V tomto profilu nejsou žádné tabulky.
gui-open-record = Otevřít záznam
gui-logic = Logika
gui-no-columns = Žádné sloupce.
gui-user-columns = Uživatelské sloupce
gui-pk = primární klíč
gui-ledger = evidence
gui-system-columns = Systémové sloupce
gui-no-columns-to-display = Žádné sloupce k zobrazení.
gui-actions-respect-the-same-grants-as-web-import-needs = Akce respektují stejná oprávnění jako web — import vyžaduje
gui-insert = insert
gui-export-needs = , export vyžaduje
gui-read = read
gui-rates-needs = , kurzy vyžadují
gui-exchange-rates-read = exchange-rates:read
gui-need-to-change-who-can-do-what = Potřebujete změnit, kdo může co dělat?
gui-permissions-roles-grants = Oprávnění → Role / Oprávnění
gui-is-the-same-matrix-as-web = používá stejnou matici jako web.
gui-open-permissions = Otevřít oprávnění
gui-field-validations-reusable-rules-and-sets-choose-a-tabl = Ověření polí, opakovaně použitelná pravidla a sady. Vyberte tabulku ve tvaru
gui-profile-table = profile.table
gui-field-validation = Ověření pole
gui-reusable-rule = Opakovaně použitelné pravidlo
gui-validation-set = Sada ověření
gui-saving-applies-the-selected-set-to-this-column-the-indi = Uložením se na tento sloupec použije vybraná sada; jednotlivá pole níže budou ignorována.
gui-chars = znaků
gui-bytes = bajtů
gui-display-width = šířka zobrazení
gui-position-rules-0-3-alphabetic-4-5-one-of-6-regex-0-9 = Pravidla pozic: 0-3 | abecední; 4,5 | jeden-z=-,+; 6+ | regulární výraz=[0-9]
gui-lock = Zamknout
gui-apply-set-optional = Použít sadu (volitelné)
gui-reusable-rule-names-comma-separated-and-ordered = Názvy opakovaně použitelných pravidel oddělené čárkami v požadovaném pořadí
gui-warn-at = Upozornit při
gui-allowed-values-comma-separated = Povolené hodnoty oddělené čárkami
gui-display-mask-e-g = Maska zobrazení, např. ####-##-##
gui-input-char = Vstupní znak
gui-template-char = Znak šablony
gui-unsaved = • Neuložené
gui-working = Pracuje se…
gui-next = Další
gui-edit = Upravit
gui-new = Nový
gui-save-next = Uložit a přejít dál
gui-restore-draft = Obnovit koncept?
gui-restore = Obnovit
gui-filter = Filtr
gui-ledger-2 = Účetní evidence
gui-archive = Archivovat
gui-draft-rebased = Koncept byl aktualizován
gui-your-choices-are-ready-against-the-latest-server-versio = Vaše volby jsou připraveny vůči nejnovější verzi na serveru. Až budete připraveni, zkuste uložení znovu.
gui-retry-save = Znovu zkusit uložit
gui-this-cannot-be-undone = Tuto akci nelze vrátit zpět.
gui-keep = Ponechat
gui-existing-refs-keep-this-version = Existující odkazy si ponechají tuto verzi.
gui-auto = [auto]
gui-searching = Vyhledává se…
gui-computed-server-derives-on-save = Vypočítané — server odvodí hodnotu při uložení.
gui-pick = Vybrat…
gui-ledger-preview = Náhled účetní evidence
gui-loading-journal = Načítá se deník…
gui-not-posted = Nezaúčtováno
gui-this-committed-row-has-no-journal = Tento uložený řádek nemá deník.
gui-save-or-discard-changes-before-viewing-the-committed-le = Před zobrazením uložené účetní evidence změny uložte nebo zahoďte.
gui-accounting-date = Datum účtování
gui-source-row = Zdrojový řádek:
gui-no-active-lines = Žádné aktivní řádky.
gui-debit = Má dáti
gui-credit = Dal
gui-balance-cd = Zůstatek (D−MD)
gui-record-diagnostics = Diagnostika záznamu
gui-discard-unsaved-changes = Zahodit neuložené změny?
gui-keep-editing = Pokračovat v úpravách
gui-discard-and-open = Zahodit a otevřít
gui-review-concurrent-changes = Zkontrolovat souběžné změny
gui-this-record-changed-on-the-server-after-you-opened-it-c = Tento záznam se po otevření změnil na serveru. Před uložením vyberte způsob aktualizace konceptu.
gui-no-field-level-differences-were-found-the-latest-server = Nebyly nalezeny žádné rozdíly na úrovni polí. Nejnovější verzi ze serveru lze použít beze změn.
gui-your-draft = Váš koncept
gui-current-server = Aktuální verze na serveru
gui-keep-2 = Ponechat:
gui-mine = Moje
gui-server = Server
gui-this-value-is-server-owned-and-will-be-refreshed-automa = Tuto hodnotu spravuje server a automaticky se obnoví.
gui-use-server-version = Použít verzi ze serveru
gui-apply-choices = Použít volby
gui-archived-version-read-only = Archivovaná verze · pouze pro čtení
gui-back-to-tables = Zpět na tabulky
gui-search-backed-filter = Filtr pomocí vyhledávání…
gui-modified = Upraveno
gui-focused-field-information = Informace o vybraném poli
gui-carry-device-local = přenášení · místní v zařízení
gui-logical-type = Logický typ
gui-physical-sql = Fyzický typ SQL
gui-nullable = Může být prázdné
gui-generated = Generováno
gui-generated-from = Generováno z
gui-link-target = Cíl propojení
gui-carry-rule = Pravidlo přenášení
gui-no-workspace-selected = Není vybrán pracovní prostor
gui-choose-a-profile-on-home-or-create-one-in-design = Vyberte profil na domovské stránce nebo jej vytvořte v Návrhu.
gui-catalog = Katalog
gui-no-tables-match = Žádné tabulky nevyhovují
gui-clear-filter = Vymazat filtr
gui-inspect = Prozkoumat
gui-open = Otevřít
gui-actions = Akce
gui-open-form = Otevřít formulář
gui-effective-table-setup = Platné nastavení tabulky
gui-read-only-summary-for-lookup-scope = Souhrn rozsahu vyhledávání pouze pro čtení
gui-device-carry-rules-are-local-to-this-client-and-are-not = . Pravidla přenášení zařízení jsou místní pro tohoto klienta a nepatří mezi metadata serveru.
gui-table-and-ownership = Tabulka a vlastnictví
gui-actual-owner = Skutečný vlastník
gui-lookup-scope = Rozsah vyhledávání
gui-owner-unavailable-the-lookup-scope-is-not-assumed-to-ow = Vlastník není dostupný; nepředpokládá se, že rozsah vyhledávání vlastní tuto globální tabulku.
gui-row-display = Zobrazení řádku
gui-unavailable-profile-metadata-did-not-supply-a-valid-lis = Nedostupné — metadata profilu neposkytla platný seznam.
gui-no-row-display-columns-configured = Nejsou nastaveny žádné sloupce pro zobrazení řádku.
gui-record-navigation = Navigace záznamů
gui-global-default = Globální výchozí
gui-table-override = Nastavení tabulky
gui-effective = Platné
gui-physical-order-then-logical-only-fields = Fyzické pořadí, poté pouze logická pole
gui-no-valid-column-metadata-is-available-for-this-table = Pro tuto tabulku nejsou dostupná platná metadata sloupců.
gui-compact-column-list = Kompaktní seznam sloupců
gui-effective-setup-is-unavailable-for-the-selected-table = Platné nastavení vybrané tabulky není dostupné.
gui-carry = :carry
gui-no-configurable-fields-for-this-table = Tato tabulka nemá žádná nastavitelná pole.
gui-how-carry-works = Jak funguje přenášení:
gui-auto-not-carried = [automatické · nepřenáší se]
gui-choose-profile = Vybrat profil
gui-filter-tables = Filtrovat tabulky…
gui-configure-how-this-table-behaves-in-record-carry-rules = Nastavte chování této tabulky v Záznamech (pravidla přenášení)
gui-read-only-catalog-and-select-runner-streaming-batches-s = Read-only catalog and SELECT runner. Streaming batches, same status line as the web page. Charts use the same ECharts option as
gui-web-src-pages-analytics-ui-rs = web/src/pages/analytics/ui.rs
gui-links = Links:
gui-optional = volitelné
gui-copy-for-an-external-model = — kopie pro externí model
gui-same-text-as-the-web-catalog-s-llm-context-block-profil = Stejný text jako kontextový blok LLM ve webovém katalogu — profil, pravidla a identifikátory v uvozovkách.
gui-no-tables-in-this-profile-s-analytics-catalog-load-the- = Analytický katalog tohoto profilu neobsahuje žádné tabulky. Načtěte katalog nebo vyberte jiný profil.
gui-single-read-only-select-add-a-limit-unless-the-result-i = Jeden dotaz SELECT pouze pro čtení. Pokud výsledek není přirozeně malý, přidejte LIMIT. U grafů umístěte sloupec kategorie jako první.
gui-chart-option-json-echarts = Nastavení grafu JSON (ECharts)
gui-no-rows-run-a-query = Žádné řádky. Spusťte dotaz.
gui-select = SELECT …
gui-provider-health-profile-currency-configuration-and-conv = Stav poskytovatele, nastavení měn profilu a auditní stopa přepočtů.
gui-no-batches-loaded-click-refresh = Nejsou načteny žádné dávky. Klikněte na Obnovit.
gui-profile-currencies = Měny profilu
gui-accounting-currency = Účetní měna:
gui-no-foreign-currencies-configured-for-this-profile = Pro tento profil nejsou nastaveny žádné cizí měny.
gui-default-source = Výchozí zdroj
gui-sources = Zdroje
gui-enable-a-foreign-currency = Povolit cizí měnu
gui-conversion-audit = Audit přepočtu
gui-look-up-why-a-stored-value-carries-the-rate-it-does = Zjistěte, proč je u uložené hodnoty použit daný kurz.
gui-currency-iso-4217 = Měna (ISO 4217)
gui-record-id = ID záznamu
gui-komp-ac = komp_ac
gui-theme-shadcn = Theme · shadcn
gui-grpc-endpoint = gRPC endpoint
gui-you-example-com = you@example.com
gui-archived-row-search-and-exact-archived-version-opening- = Vyhledávání archivovaných řádků a otevření přesné archivované verze. Rozsah verzí: pouze archivované.
gui-no-table-selected = Není vybrána tabulka
gui-choose-a-workspace-on-home-then-open-a-table-on-tables- = Vyberte pracovní prostor na domovské stránce a poté otevřete tabulku v části Tabulky. Historie je verzována pro každou tabulku zvlášť.
gui-go-to-tables = Přejít na tabulky
gui-archived-row-search-and-exact-archived-version-opening--2 = Vyhledávání archivovaných řádků a otevření přesné archivované verze pro
gui-version-scope-archived-only = · rozsah verzí: pouze archivované.
gui-search-archived-rows = Hledat archivované řádky
gui-same-search-engine-as-search-scoped-to-archived-version = Stejný vyhledávač jako ve Vyhledávání, omezený na archivované verze. Volný text + podmínky sloupců. Otevřením verze se načte přesná revize row_revision.
gui-archived-rows-are-immutable-opening-a-version-shows-tha = Archivované řádky jsou neměnné — otevřením verze se zobrazí daná revize, nikoli nejnovější.
gui-no-archived-rows = Žádné archivované řádky
gui-version = Verze
gui-archived = Archivováno
gui-unavailable-invalid-id-or-version = Nedostupné — neplatné ID nebo verze
gui-open-version = Otevřít verzi
gui-archived-version-preview = Náhled archivované verze
gui-this-is-the-immutable-archived-revision-not-the-current = Toto je neměnná archivovaná revize, nikoli aktuální záznam.
gui-row-id = ID řádku
gui-archived-at = Archivováno dne
gui-no-business-fields-are-present-in-this-archived-payload = Tento archivovaný obsah neobsahuje žádná uživatelská pole.
gui-system-fields = Systémová pole
gui-raw-json-diagnostics = Nezpracovaná diagnostika JSON
gui-go-to-record = Přejít na záznam
gui-search-archived-e-g-inv-001-or-status-archived = Hledat v archivu… např. INV-001 nebo %status:archived
gui-update-your-account-password = Změňte heslo svého účtu.
gui-choose-a-table-on-tables-open-to-edit-its-design = Choose a table on Tables → Open to edit its design.
gui-in = in
gui-system-table-structural-writes-are-refused-by-the-serve = Systémová tabulka — server odmítne strukturální změny.
gui-staged-columns-are-applied-together-removals-expand-to- = Připravené sloupce se použijí společně; odstranění zahrnují také jejich generované doprovodné sloupce.
gui-half-up-rounding = Zaokrouhlování nahoru od poloviny
gui-existing-columns = Existující sloupce
gui-this-table-contains-rows-additions-are-append-only = Tato tabulka obsahuje řádky: nové sloupce lze přidat pouze na konec.
gui-renaming-a-column-and-reordering-columns-are-separate-w = Přejmenování sloupce a změna pořadí jsou samostatné zápisy, takže se navzájem nemohou poškodit.
gui-copies-definitions-into-a-new-profile-leave-the-table-l = Zkopíruje definice do nového profilu. Chcete-li zkopírovat celý profil, nechte seznam tabulek prázdný.
gui-table-from-invoice-template = Tabulka ze šablony faktury
gui-generates-a-table-family-from-a-typst-invoice-template- = Vytvoří skupinu tabulek ze souboru fakturační šablony Typst.
gui-danger-zone = Nebezpečná zóna
gui-reload = Znovu načíst
gui-no-renames-recorded = Nejsou zaznamenána žádná přejmenování.
gui-column-name = column_name
gui-generated-aliases-one-generated-display-alias-per-line = Aliasy generovaných sloupců: jeden pár generovaný=Zobrazovaný alias na řádek
gui-new-table-name-optional = Nový název tabulky (volitelné)
gui-alias = Alias
gui-target-profile-name = Název cílového profilu
gui-tables-comma-separated-optional = Tabulky oddělené čárkami (volitelné)
gui-new-table-name = Nový název tabulky
gui-path-to-template-typ = /path/to/template.typ
gui-row-display-columns-comma-separated = Sloupce zobrazení řádku (oddělené čárkami)
gui-preview-and-atomically-import-csv-into-the-selected-tab = Zobrazte náhled a atomicky importujte CSV do vybrané tabulky. Uloží se buď všechny připravené řádky, nebo žádný — stejný postup jako u webového importu (hlavička profilu → hlavičky tabulek/sloupců → typované řádky).
gui-import-completed-atomically-re-preview-or-choose-anothe = Import byl dokončen atomicky. Chcete-li importovat znovu, obnovte náhled nebo vyberte jiný soubor.
gui-source-file = Zdrojový soubor
gui-atomic-import-either-all-rows-land-or-none-do-the-file- = Atomický import: uloží se buď všechny řádky, nebo žádný. Soubor může začínat řádkem profilu, za ním může být u více tabulek řádek tabulek a poté hlavička sloupců.
gui-csv-path = Cesta k CSV
gui-browse = Procházet…
gui-profile-header = Hlavička profilu:
gui-table-header = Hlavička tabulky:
gui-no-data-rows-in-preview = Náhled neobsahuje žádné datové řádky.
gui-no-preview-yet-click-preview-to-validate-headers-and-se = Zatím není náhled — kliknutím na Náhled ověříte hlavičky a před importem uvidíte první řádky.
gui-path-to-csv-e-g-tmp-export-csv = Cesta k CSV… např. /tmp/export.csv
gui-row-document-listing-exact-snapshot-version-opening-and = Seznam dokumentů řádků, otevření přesné verze snímku a export souboru.
gui-choose-a-workspace-on-home-then-open-a-table-on-tables--2 = Vyberte pracovní prostor na domovské stránce a poté otevřete tabulku v části Tabulky, abyste mohli procházet její dokumenty.
gui-row-document-listing-exact-snapshot-version-opening-and-2 = Seznam dokumentů řádků, otevření přesné verze snímku a export souboru pro
gui-snapshot-versions-are-immutable-opening-a-version-fetch = Verze snímků jsou neměnné — otevřením verze se načte přesná revize řádku.
gui-json = JSON
gui-exact-snapshot-version-json-non-overwriting-file-export = Přesný JSON snímku/verze. Export přes dialog uložení nepřepíše existující soubor. Úpravy se projeví pouze v místním náhledu.
gui-save-snapshot = Uložit snímek…
gui-export = Exportovat…
gui-filter-by-label-or-id = Filtrovat podle označení nebo ID…
gui-open-a-document-to-view-its-exact-snapshot-versioned-ro = Otevřete dokument a zobrazte jeho přesný snímek — verzované řádky se načtou s danou row_revision, nikoli jako nejnovější.
gui-theme = Motiv
gui-select-a-theme-to-preview-it-immediately-it-is-only-per = Vyberte motiv a okamžitě se zobrazí jeho náhled. Trvale se uloží až po uložení stránky nastavení.
gui-previewing = Náhled
gui-save-changes-to-keep-it-or-discard-to-return-to = . Chcete-li jej ponechat, uložte změny; zahozením se vrátíte k
gui-additional-themes-from-your-local-theme-directory = Další motivy z místní složky motivů.
gui-all-themes = Všechny motivy
gui-no-themes-match = Žádné motivy nevyhovují.
gui-live-preview = Živý náhled
gui-typography = Typografie
gui-choose-how-text-is-displayed-throughout-the-application = Vyberte způsob zobrazování textu v celé aplikaci.
gui-font-family = Rodina písma
gui-default = Výchozí
gui-sans-serif = Bezpatkové
gui-serif = Patkové
gui-monospace = Neproporcionální
gui-rendering = Vykreslování
gui-configure-how-the-application-draws-its-interface = Nastavte způsob vykreslování rozhraní aplikace.
gui-gpu-renderer = Vykreslování pomocí GPU
gui-takes-effect-after-restart = Projeví se po restartu
gui-choose-how-the-record-page-numbers-rows-these-settings- = Vyberte způsob číslování řádků na stránce Záznam. Tato nastavení se sdílejí s terminálovým klientem přes form_navigation.toml.
gui-default-for-all-tables = Výchozí pro všechny tabulky
gui-id-stable-row-ids-gaps-remain = ID — stabilní ID řádků, mezery zůstávají
gui-position-contiguous-visible-rows = Pozice — souvislé viditelné řádky
gui-selected-table = Vybraná tabulka
gui-id-stable-row-ids = ID — stabilní ID řádků
gui-effective-mode = Platný režim:
gui-reopen-the-record-page-to-use-the-updated-mode = . Chcete-li použít aktualizovaný režim, znovu otevřete stránku Záznam.
gui-select-a-table-first-then-return-here-to-set-its-overri = Nejprve vyberte tabulku a poté se sem vraťte nastavit její vlastní režim.
gui-change-the-grpc-endpoint-test-the-draft-then-save-it-wi = Změňte koncový bod gRPC, otestujte rozpracované nastavení a poté jej uložte spolu s ostatními nastaveními.
gui-connection-ready = Připojení je připraveno
gui-active-endpoint = Aktivní koncový bod:
gui-english = English
gui-slovencina = Slovenčina
gui-cestina = Čeština
gui-search-themes = Hledat motivy…
gui-http-1-50051 = http://[::1]:50051
gui-choose-a-workspace-to-browse-its-tables-profiles-are-is = Vyberte pracovní prostor a procházejte jeho tabulky. Profily jsou oddělené — tabulky patří do profilu.
gui-profiles-are-isolated-workspaces-tables-live-inside-a-p = Profily jsou oddělené pracovní prostory. Tabulky patří do profilu. Přepnutím profilu zobrazíte jeho katalog.
gui-no-workspaces-available-yet = Zatím nejsou dostupné žádné pracovní prostory
gui-create-a-profile-and-its-first-table-in-design-or-creat = Vytvořte profil a jeho první tabulku v Návrhu nebo přes Vytvořit tabulku. Sdílené tabulky jsou viditelné z každého profilu.
gui-selected = Vybráno:
gui-open-tables = Otevřít tabulky
gui-continue-working = Pokračovat v práci
gui-recently-opened-exact-records-on-this-device = Naposledy otevřené konkrétní záznamy v tomto zařízení.
gui-next-browse = Dále: procházejte
gui-on-tables-then-open-a-record = v části Tabulky a poté otevřete záznam.
gui-choose-a-workspace = Vybrat pracovní prostor
gui-port-of-the-slint-builder-shared-global-new-profile-and = Verze tvůrce ze Slint — sdílené/globální tabulky, nový profil a ověřované sloupce.
gui-shared-globally = Sdílené globálně
gui-create-a-new-profile = Vytvořit nový profil
gui-stage-a-column = Připravit sloupec
gui-add-to-draft = Přidat do konceptu
gui-add-at-least-one-column = Přidejte alespoň jeden sloupec.
gui-generated-column-aliases = Aliasy generovaných sloupců
gui-optional-one-generated-name-display-alias-pair-per-line = Volitelné: jeden pár generovaný_název=Zobrazovaný alias na řádek.
gui-row-label-columns-comma-separated-optional = Sloupce označení řádku oddělené čárkami (volitelné)
gui-rate-source = Zdroj kurzu
gui-initial-foreign-currencies-comma-separated = Počáteční cizí měny oddělené čárkami
gui-tax-point-date-tax-point-date = tax_point_date=Tax point date
gui-create-or-replace-computed-column-steel-scripts-with-ed = Vytvářejte nebo nahrazujte skripty Steel pro vypočítané sloupce s pomocí editoru. Pro zpracování, analýzu závislostí a ověření je rozhodující server.
gui-select-table = Vybrat tabulku
gui-refresh-table = Obnovit tabulku
gui-table-logic-is-per-table-pick-a-non-system-table = Logika se nastavuje pro každou tabulku zvlášť. Vyberte nesystémovou tabulku.
gui-loading = načítá se…
gui-stored-scripts-and-the-dependency-allowlists-derived-by = Uložené skripty a seznamy povolených závislostí odvozené serverem.
gui-loading-scripts = Načítají se skripty…
gui-no-scripts-for-this-table = Pro tuto tabulku nejsou žádné skripty
gui-add-one-below-a-script-targets-a-column-and-is-evaluate = Přidejte skript níže. Skript je určen pro sloupec a vyhodnocuje se s povolenými poli řádku v rozsahu.
gui-editing = upravuje se
gui-no-stored-dependencies = Žádné uložené závislosti.
gui-editor-diagnostics-and-completions-provide-fast-feedbac = Diagnostika a doplňování editoru poskytují rychlou zpětnou vazbu. Při uložení se nezměněný skript odešle serveru k rozhodujícímu ověření.
gui-target-column = Cílový sloupec *
gui-loading-table-columns-and-types = Načítají se sloupce a typy tabulky…
gui-saving-will-replace-the-existing-script-for = Uložením se nahradí existující skript pro
gui-local-diagnostics-catch-editor-level-mistakes-and-can-b = Místní diagnostika zachytí chyby editoru a může zablokovat zjevně neúplný zdroj. Konečné zpracování, kontrolu schématu, analýzu závislostí a uložení provádí server.
gui-optional-purpose-or-maintenance-note = Volitelný účel nebo poznámka k údržbě
gui-text-template-preview-and-export-with-current-linked-an = Náhled a export textové šablony s aktuálním, propojeným a souvisejícím kontextem. Stejný kontext Typst jako v TUI — aktuální řádek, propojené řádky a související agregace.
gui-template = Šablona
gui-typst-template-rendering-backend-hydrates-the-template- = Vykreslení šablony Typst — backend naplní deklarované zdroje šablony z aktuální tabulky, propojených tabulek a souvisejících řádků. Vyberte soubor šablony, případně záznam, a vykreslete jej.
gui-template-file = Soubor šablony
gui-record-optional = Záznam (volitelné)
gui-output-path = Výstupní cesta
gui-choose = Vybrat…
gui-export-output = Exportovat výstup
gui-clear-preview = Vymazat náhled
gui-preview-truncated-to-8-000-chars-export-to-see-the-full = Náhled je zkrácen na 8 000 znaků — celý vykreslený výstup zobrazíte exportem.
gui-the-backend-renders-the-template-with-the-same-steel-co = Backend vykreslí šablonu se stejným kontextem Steel jako TUI: hodnoty aktuálního řádku, naplněné propojené řádky a agregace. Náhled lze před exportem upravit.
gui-template-path-e-g-path-to-invoice-typ = Template path… e.g. /path/to/invoice.typ
gui-record-id-e-g-42 = Record id — e.g. 42
gui-output-path-e-g-tmp-output-pdf = Output path… e.g. /tmp/output.pdf
gui-preview-will-appear-here-after-rendering-edit-locally-b = Po vykreslení se zde zobrazí náhled — v případě potřeby jej před exportem místně upravte…
gui-europe-bratislava = Europe/Bratislava
gui-sk = SK
gui-preview-and-safely-export-the-table-to-a-csv-file-non-o = Zobrazte náhled a bezpečně exportujte tabulku do CSV. Bezpečný export bez přepsání (ochrana create_new, přenosný název souboru). Odpovídá webovému exportu — stejné sloupce a uvozovky write_csv_record.
gui-profile-and-table-comma-separated-for-multi-table-expor = Profil a tabulka (při exportu více tabulek oddělené čárkami). Výchozí je vybraná tabulka pracovního prostoru.
gui-table-s = Tabulky
gui-comma-separated-for-multi-table-export-table-header-row = Při exportu více tabulek je oddělte čárkami — nejprve se zapíše řádek hlavičky tabulek, jak očekává import.
gui-no-rows-in-this-table = Tato tabulka nemá žádné řádky.
gui-destination = Cíl
gui-non-overwriting-safe-export-create-new-guard-and-portab = Bezpečný export bez přepsání — ochrana create_new a kontrola přenosného názvu souboru. Existující soubor se nikdy nepřepíše.
gui-directory = Složka
gui-filename = Název souboru
gui-portable-filename-only-no-path-separators-server-stream = Pouze přenosný název souboru — bez oddělovačů cesty. Server odesílá řádky s uvozovkami write_csv_record.
gui-e-g-default = e.g. default
gui-e-g-invoices-or-a-b = e.g. invoices or a,b
gui-export-directory-empty-downloads-komp-ac-exports = Export directory… (empty = Downloads/komp_ac_exports)
gui-export-csv = export.csv
gui-search-commands = Hledat příkazy…
gui-k = ⌘K
gui-no-results-try-tables-or-settings = Žádné výsledky. Zkuste „tabulky“ nebo „nastavení“.
gui-needs-table = vyžaduje tabulku
gui-open-command-palette = Otevřít paletu příkazů
gui-go-to-tables-import-admin = Přejít na… (tabulky, import, administrace)
gui-saved = Uloženo
gui-foreground = foreground
gui-variantprops = & VariantProps
gui-related-record-picker-type-to-search-supports-column-da = Výběr souvisejícího záznamu — začněte psát. Podporuje %column, %data, %order_by.
gui-select-enter-choose-esc-close = ↑/↓ výběr · Enter potvrdit · Esc zavřít
gui-workspace-search = Vyhledávání v pracovním prostoru
gui-search-across-all-tables-in-the-workspace = Hledat ve všech tabulkách pracovního prostoru.
gui-no-results = Žádné výsledky.
gui-search-related-records = Hledat související záznamy…
gui-search-workspace = Hledat v pracovním prostoru…
gui-k-2 = k
gui-collapsed = : collapsed ?

password-title = Změna hesla
password-button-change = Změnit heslo
password-empty-current-hint = U čerstvě vytvořeného účtu správce nebo super správce nechte aktuální heslo prázdné.
password-error-title = Změnu hesla se nepodařilo provést
password-success-title = Heslo změněno
password-changed-message = Vaše nové heslo je aktivní.

# --- Administrační panel (prohlížeč pracovní plochy) --------------------------
admin-title = Administrační panel
admin-eyebrow-workspace = Pracovní plocha
admin-description = Procházejte profily, tabulky a jejich fyzické sloupce. Vyberte tabulku a zobrazí se možnosti její úpravy.
admin-add-table = Přidat tabulku
admin-add-logic = Přidat logiku
admin-add-validation = Přidat validaci
admin-add-rule = Přidat pravidlo
admin-import = Import
admin-export = Export
admin-exchange-rates = Devizové kurzy
admin-unavailable-title = Administrační panel není dostupný
admin-forbidden = Tento účet nemá oprávnění otevřít administrační panel.

admin-profiles = Profily
admin-global-label = Globální
admin-err-unknown-profile = Neznámý profil '{ $name }'
admin-err-table-not-in-profile = Tabulka '{ $name }' není součástí vybraného profilu
admin-err-backend-no-structure = Backend nevrátil strukturu pro '{ $name }'
admin-no-profiles-available = Nejsou k dispozici žádné profily.
admin-table-count = { $count ->
    [one] { $count } tabulka
    [few] { $count } tabulky
   *[other] { $count } tabulek
}
admin-shared-by-every-profile = sdílená všemi profily
admin-tables-heading = Tabulky
admin-select-profile-first = Vyberte profil, abyste viděli jeho tabulky.
admin-no-global-tables = Neexistují žádné globální tabulky.
admin-no-profile-tables = Tento profil nemá vlastní tabulky.
admin-no-dependencies = Bez závislostí
admin-depends-on-prefix = Závisí na
admin-row-display-prefix = zobrazení:
admin-add-columns = Upravit sloupce
admin-column-presentation = Aliasy sloupců
admin-delete-table = Smazat tabulku
admin-who-may-use-it = Kdo ji může používat
admin-pick-table-hint = Vyberte tabulku, abyste do ní přidali sloupce, smazali ji nebo určili, kdo ji může používat.
admin-new-global-table = Nová globální tabulka
admin-new-table = Nová tabulka
admin-from-template = Ze šablony
admin-copy-profile = Kopírovat profil
admin-rename-history = Historie přejmenování
admin-columns = Sloupce
admin-column-counts = { $user ->
    [one] { $user } uživatel
    [few] { $user } uživatelé
   *[other] { $user } uživatelů
} · { $system ->
    [one] { $system } systém
    [few] { $system } systémy
   *[other] { $system } systémů
}
admin-select-table-inspect = Vyberte tabulku, abyste zobrazili její sloupce.
admin-no-visible-columns = Tato tabulka nemá žádné viditelné sloupce.
admin-system-columns-label = Systémové sloupce · skryté před uživateli

# --- Stránky definice tabulky (přidat sloupce / zobrazení / smazat / kopírovat / šablona / historie)
td-add-columns-title = Přidat sloupce
td-adjust-table-title = Upravit tabulku
td-presentation-title = Zobrazení sloupců
td-add-columns-to = Přidat sloupce do
td-append-hint = Sloupce se přidávají na konec. Nic, co už existuje, se nemění a nové sloupce lze indexovat hned při přidání.
td-adjust-table-of = Upravit tabulku
td-adjust-table-hint = Tato tabulka neobsahuje data, takže můžete přidat nové sloupce nebo označit existující k odebrání. Změna se uloží atomicky.
td-remove-column = Odebrat
td-remove-column-aria = Odebrat { $column }
td-remove-column-confirm = Odebrat sloupec „{ $column }“? Tuto změnu nelze vrátit zpět po uložení.
td-save-definition = Uložit definici tabulky
td-rename-column = Aliasy sloupců
td-rename-hint = Přejmenovává se jen zobrazený název, ne fyzický sloupec pod ním, takže uložená data a skripty zůstávají nedotčené.
td-column-label = Sloupec
td-choose-column = Vyberte sloupec
td-current-alias = Současný alias
td-new-name = Nový název
td-rename-button = Přejmenovat
td-alias-locked = nelze přejmenovat
td-order-heading = Pořadí sloupců
td-order-hint = Přetáhněte sloupce na místo a uložte je, až vám bude pořadí vyhovovat.
td-drag-column = Přetažením změnit pořadí
td-order-clean = Žádné neuložené změny pořadí
td-order-unsaved = Neuložené změny pořadí
td-order-reset = Vrátit změny
td-order-save = Uložit pořadí
td-err-invalid-order = Pořadí sloupců se změnilo nebo není úplné. Načtěte ho znovu a zkuste to znovu.
td-columns-now = Současné sloupce
td-col-column = Sloupec
td-col-type = Typ
td-col-notes = Poznámky
td-scripts = Skripty
td-col-target-column = Cílový sloupec
td-col-description = Popis
td-source = zdroj

td-could-not-add-column = Sloupce se nepodařilo upravit
td-staged = Připraveno
td-link-alias = Alias odkazu
td-column-name = Název sloupce
td-link-alias-hint = Alias je název sloupce, kterým se tento vztah rozlišuje.
td-column-type = Typ sloupce
td-choose-type = Vyberte typ
td-fk-link = FKlink
td-temporal-type = Časový typ
td-choose-temporal-type = Vyberte časový typ
td-gtin-type = Typ GTIN
td-choose-gtin-length = Vyberte délku GTIN
td-referenced-table = Odkazovaná tabulka
td-choose-table = Vyberte tabulku
td-group-global = Globální
td-group-user = Vytvořeno uživatelem
td-group-system = Vytvořeno systémem
td-no-eligible-tables = V tomto rozsahu neexistují žádné vhodné tabulky.
td-currency = Měna
td-rounding = Zaokrouhlování
td-rounding-none = žádné
td-rounding-half-up = zaokrouhlit nahoru
td-indexing = Indexování
td-indexed-automatically = Indexováno automaticky — odkaz je cizí klíč a server indexuje každý z nich.
td-required = Povinný
td-required-hint = Řádek pro něj musí obsahovat hodnotu.
td-quantity-ledger = Kvantitativní evidence
td-ql-only = Jen { $types }.
td-shared-no-quantity-ledger = Sdílená tabulka nevede vlastní účetnictví, takže nemůže obsahovat sloupec kvantitativní evidence.
td-stage-column = Připravit sloupec
td-no-staged-columns = Zatím nejsou připravené žádné sloupce. Popište jeden výše a stiskněte
td-col-name = Název
td-col-indexed = Indexovaný
td-col-options = Možnosti
td-indexed-automatically-tag = indexováno automaticky
td-money-exact = přesně
td-money-half-up = zaokrouhleno nahoru
td-add-columns-button = { $count ->
    [one] Přidat { $count } sloupec do tabulky
    [few] Přidat { $count } sloupce do tabulky
   *[other] Přidat { $count } sloupců do tabulky
}

td-eyebrow-table-definition = Definice tabulky
td-columns-count = { $count ->
    [one] { $count } sloupec
    [few] { $count } sloupce
   *[other] { $count } sloupců
}
td-identified-by = identifikována podle
td-its-id = svého id
td-depends-on-prefix = závisí na
td-acts-on-profile = Vše na této stránce se týká tohoto profilu.
td-global-label = Globální — všechny profily
td-tab-aria = akce s tabulkou
td-tab-add-columns = Přidat sloupce
td-tab-add-columns-sub = Připojit nové sloupce
td-tab-adjust-table = Upravit tabulku
td-tab-adjust-table-sub = Přidat, odebrat nebo nahradit sloupce
td-tab-presentation = Zobrazení
td-tab-presentation-sub = Změnit aliasy a pořadí
td-tab-delete = Smazat
td-tab-delete-sub = Odebrat tuto tabulku
td-tab-access = Přístup
td-tab-access-sub = Které role ji mohou číst a zapisovat
td-tab-copy = Kopírovat profil
td-tab-copy-sub = Duplikovat jeho strukturu
td-tab-template = Ze šablony
td-tab-template-sub = Vytvořit tabulky z Typst faktury
td-tab-history = Historie přejmenování
td-tab-history-sub = Jak sloupce získaly své názvy
td-backend-managed-title = Spravováno backendem
td-backend-managed-hint = Tato tabulka patří backendu. Její definici si můžete prohlédnout v <a href="/admin">administračním panelu</a>, ale měnit se dá jen přes API backendu, takže se na ni nevztahuje žádná z akcí na zápis.

td-could-not-continue = Nelze pokračovat
td-done = Hotovo
td-sql-ran = SQL, které backend provedl
td-delete-title = Smazat tabulku
td-delete-table = Smazat tabulku
td-delete-hint = Odebere tabulku i její definici, a pokud to byla poslední tabulka profilu, i profil. Backend odmítne smazat tabulku, která má stále řádky.
td-links-to = Odkazuje na { $tables }.
td-type-to-confirm = Pro potvrzení napište <code>{ $table }</code>
td-no-table-chosen = Nebyla vybrána žádná tabulka
td-pick-table-delete = Nejprve vyberte tabulku ke smazání v <a href="/admin">administračním panelu</a>.
td-copy-title = Kopírovat profil
td-copy-into = Kopírovat
td-copy-hint = Kopíruje strukturu — tabulky, odkazy a skripty — bez řádků. Pokud nezaškrtnete žádnou tabulku, zkopíruje se celý profil.
td-new-profile-name = Název nového profilu
td-copy-button = Kopírovat profil
td-template-title = Vytvořit ze šablony
td-template-created-tables = Tabulky vytvořené ze šablony
td-col-table = Tabulka
td-col-collection = Kolekce
td-col-parent = Nadřazená
td-root = kořen
td-template-create-heading = Vytvořit tabulky z fakturové šablony
td-template-hint = Načte kontrakt <code>#let komp_ac_fields = (…)</code> z Typst šablony. Cesta, která odpovídá existující tabulce a sloupci, se stane odkazem na ni; vše ostatní se stane sloupcem TEXT, který později upravíte, a každé <code>[]</code> se stane podřízenou tabulkou.
td-table-name = Název tabulky
td-table-name-hint = Zde přejmenujte tabulku. Odkazy a její definice budou nadále odkazovat na stejnou tabulku.
td-row-display-columns = Sloupce identifikující řádek
td-row-display-hint = Oddělte čárkami, platí jen pro kořenovou tabulku.
td-template-source = Zdroj šablony
td-template-create-button = Vytvořit ze šablony
td-history-title = Historie přejmenování
td-history-heading = Historie přejmenování sloupců
td-history-empty = V { $scope } nebyl přejmenován žádný sloupec.
td-history-empty-this-profile = V tomto profilu nebyl přejmenován žádný sloupec.
td-col-was = Byl
td-col-is = Je
td-col-when = Kdy

td-columns-added = { $count ->
    [one] { $count } sloupec přidán do `{ $table }`.
    [few] { $count } sloupce přidány do `{ $table }`.
   *[other] { $count } sloupců přidáno do `{ $table }`.
}
td-definition-adjusted = Tabulka `{ $table }` upravena: přidáno { $added }, odebráno { $removed }.
td-profile-copied = { $message } — zkopírováno { $tables ->
    [one] { $tables } tabulka
    [few] { $tables } tabulky
   *[other] { $tables } tabulek
} a { $scripts ->
    [one] { $scripts } skript
    [few] { $scripts } skripty
   *[other] { $scripts } skriptů
}.
td-template-tables-created = { $count ->
    [one] Vytvořena { $count } tabulka ze šablony.
    [few] Vytvořeny { $count } tabulky ze šablony.
   *[other] Vytvořeno { $count } tabulek ze šablony.
}
td-err-select-table-first = Nejprve vyberte tabulku.
td-err-profile-gone = Profil `{ $missing }` už neexistuje.
td-err-not-a-table = `{ $missing }` není tabulka rozsahu { $scope }.
td-err-describe-column = Před přidáním popište alespoň jeden sloupec.
td-err-describe-change = Označte sloupec k odebrání nebo připravte alespoň jeden sloupec k přidání.
td-err-backend-no-columns = Backend nepřidal sloupce.
td-err-backend-no-adjustment = Backend neupravil definici tabulky.
td-err-populated-append-only = Tato tabulka obsahuje data. Existující sloupce nelze odebrat; lze pouze přidat nové sloupce.
td-err-choose-rename = Zadejte nový název sloupce.
td-err-unknown-column = Tento sloupec už do této tabulky nepatří. Panel níže ukazuje tabulku, jaká je teď.
td-err-backend-no-rename = Backend nepřejmenoval sloupec.
td-err-type-name = Pro potvrzení smazání napište přesný název tabulky.
td-err-backend-no-delete = Backend nesmazal tabulku.
td-err-name-profile = Zadejte název profilu, do kterého se kopíruje.
td-err-backend-no-copy = Backend nezkopíroval profil.
td-err-template-required = Vyžaduje se název tabulky i zdroj šablony.
td-err-backend-no-template = Backend nevytvořil tabulky ze šablony.
td-err-permission = Vyžaduje se oprávnění ke správě tabulek.
td-unavailable-title = Definice tabulky není dostupná

# --- Referenční kurzy ECB ------------------------------------------------------
ecb-title = Devizové kurzy
ecb-heading = Referenční kurzy ECB
ecb-description = Importér načítá zveřejněné kurzy ECB jednou denně a zaznamenává každý pokus. Konverze čtou jen to, co ověřil, takže pokrytí rozhoduje o tom, zda lze cizoměnovou částku zaúčtovat vůbec.
ecb-unavailable-title = Devizové kurzy nejsou dostupné
ecb-forbidden = Pro otevření této stránky se vyžaduje čtení údajů o devizových kurzech.
ecb-import-attempts = Pokusy o import
ecb-technical-history = Technická historie aktualizací
ecb-technical-history-hint = Pouze pro řešení problémů. Stará selhání zůstávají v auditním záznamu i po úspěšnější aktualizaci.
ecb-no-attempts-hint = Importér nezaznamenal žádný pokus. Běží při startu a poté denně, takže prázdný záznam znamená, že server od vytvoření této tabulky nedokončil žádný běh.
ecb-th-result = Výsledek
ecb-th-started = Spuštěno
ecb-th-finished = Dokončeno
ecb-th-took = Trvalo
ecb-th-window = Období
ecb-th-observations = Pozorování
ecb-th-verified-through = Ověřeno do
ecb-batch-succeeded = úspěšné
ecb-batch-running = probíhá
ecb-batch-failed = neúspěšné
ecb-still-running = stále běží
ecb-audit-hint = Pokusy jsou auditní záznam: nelze je upravovat ani mazat a dávka, která znovu načetla den, který už vlastnila starší, nevloží nic — proto může být nový počet nižší než celkový.
ecb-import-running = právě se aktualizuje
ecb-postable-lead = Povolená data transakcí
ecb-ordinary-transactions = Běžné transakce
ecb-statements-title = Výpisy a zůstatky k datu
ecb-dated-up-to = Do
ecb-ordinary-rate-hint = Přepočteno kurzem zveřejněným v pracovní den před transakcí.
ecb-statements-rate-hint = Přepočteno kurzem zveřejněným v ten den, nebo v poslední pracovní den před ním.
ecb-postable-limit-hint = Cizoměnová částka datovaná po svém limitu se odmítá přímo, dokud importér nedoběhne — nepřepočítává se zastaralým kurzem.
ecb-nothing = Nic.
ecb-no-publication-hint = Nikdy nebylo ověřeno žádné zveřejnění, takže každá cizoměnová částka se odmítá bez ohledu na datum.
ecb-verified-through = Ověřeno do
ecb-never = nikdy
ecb-up-to-date = aktuální
ecb-behind-count = { $count ->
    [one] { $count } zmeškaný publikační den
    [few] { $count } zmeškané publikační dny
   *[other] { $count } zmeškaných publikačních dní
}
ecb-no-coverage = bez pokrytí
ecb-should-reach = Má dosáhnout
ecb-last-attempt = Poslední pokus
ecb-none-recorded = žádný nezaznamenán
ecb-last-success = Poslední úspěšná aktualizace
ecb-none = žádný
ecb-next-import = Další automatická aktualizace
ecb-ready-currencies = Připravené měny:
ecb-latest-problem = Poslední problém:
ecb-currencies-on = Měny k { $date }
ecb-the-covered-day = pokrytý den
ecb-most-recent-failure = Poslední neúspěch — dávka { $batch }, spuštěno { $started }:
ecb-no-reason-recorded = nebyl zaznamenán žádný důvod.
ecb-headline-current = Účtování v cizí měně je dostupné
ecb-headline-never-ran = Účtování v cizí měně není dostupné
ecb-headline-behind = Některé cizoměnové záznamy mohou být zablokovány
ecb-explanation-current = Potřebné kurzy jsou dostupné. Správce nemusí nic dělat.
ecb-explanation-never-ran = Zatím neuspěla žádná aktualizace kurzů. Cizoměnové záznamy nelze zaúčtovat.
ecb-explanation-behind = { $count ->
    [one] Chybí { $count } publikační den.
    [few] Chybí { $count } publikační dny.
   *[other] Chybí { $count } publikačních dní.
} Konverze datovaná do mezery se odmítá, dokud importér nedoběhne.
ecb-new-of = { $inserted } nových z { $total }
ecb-in = za { $time }
ecb-ago = před { $time }
ecb-less-than-1s = <1s

# --- Oprávnění (role / uživatelé / přístup) ------------------------------------
perm-eyebrow = Oprávnění
perm-tabs-aria = sekce oprávnění
perm-tab-roles = Role
perm-tab-roles-sub = Vytváření rolí a jejich dědičnosti
perm-tab-people = Lidé
perm-tab-people-sub = Přiřadit uživateli roli
perm-tab-access = Přístup
perm-tab-access-sub = Co role může dělat
perm-unavailable-title = Oprávnění nejsou dostupná
perm-update-error = Oprávnění se nepodařilo aktualizovat
perm-forbidden = Tento účet nespravuje ani role, ani uživatele.
perm-err-missing-session = Chybějící relace
perm-err-nothing-to-change = Není co měnit: formulář neobsahoval žádná oprávnění.
perm-err-bad-pair = '{ $value }' není dvojice objekt|akce.
perm-err-not-editable-role = '{ $role }' není role, kterou můžete upravovat.
perm-err-neither-grant-nor-revoke = '{ $value }' není ani grant, ani zrušení.
perm-err-grant-failed = Udelení { $action } na { $object } se nezdařilo: { $error }
perm-err-revoke-failed = Zrušení { $action } na { $object } se nezdařilo: { $error }
perm-err-bad-starter-access = '{ $value }' není úroveň startovacího přístupu.
perm-role-created-grant-failed = Role '{ $role }' byla vytvořena, ale udelení { $action } na { $object } se nezdařilo: { $error }
perm-role-reason-outranks-you = má vyšší úroveň než vy
perm-role-reason-built-in = vestavěná
perm-role-reason-still-assigned = stále přiřazená

roles-description = Role je pojmenovaná množina oprávnění. Lidem se přiřazují role; rolím se přiřazuje přístup.
roles-updated-notice = Role aktualizovány. Přihlášené relace zůstávají platné a změnu zachytí při nejbližším požadavku.
roles-new-heading = Nová role
roles-new-hint = Dědičnost z jiné role dá nové roli vše, co má tato role, a udržuje ji v souladu, když se tato role změní. Startovací přístup je zkratka pro dva běžné případy; cokoli užšího je pár kliků na kartě Přístup.
roles-name = Název
roles-inherits-from = Dědí z
roles-inherits-none = Nic — začíná prázdná
roles-starter-access = Startovací přístup
roles-access-none = Žádný — udělte ho na kartě Přístup
roles-access-read = Číst vše
roles-access-full = Číst a zapisovat vše
roles-create-button = Vytvořit roli
roles-existing = Existující role
roles-th-role = Role
roles-th-kind = Druh
roles-th-inherits = Dědí z
roles-th-people = Lidé
roles-th-access = Přístup
roles-th-remove = Odebrat
roles-built-in = vestavěná
roles-edit-access = Upravit přístup

users-description = Přiřaďte uživateli roli. Co role může dělat, se určí jednou, na kartě Přístup.
users-updated-notice = Aktualizováno. Nejbližší požadavek dané osoby použije novou roli; nemusí se znovu přihlašovat.
users-heading = Uživatelé
users-outrank-hint = Můžete měnit jen někoho, jehož role je nižší než vaše — zde { $editable } z { $total }.
users-th-user = Uživatel
users-th-email = E-mail
users-th-role = Role
users-th-change = Změnit roli
users-th-reset = Obnovit heslo
users-assign = Přiřadit
users-confirm = Potvrdit
users-reset = Obnovit

grants-description = Co role může dělat s daty. Každý, kdo roli drží, dostane přesně toto.
grants-updated-notice = Přístup aktualizován. Platí od nejbližšího požadavku každého držitele role.
grants-no-role = Není co upravovat
grants-no-role-hint = Není zde žádná role s nižší úrovní než vaše. <a href="/permissions/roles">Vytvořte jednu</a> nejprve.
grants-role-heading = Role
grants-editing = Upravujete
grants-inherits-prefix = → dědí
grants-inherits-parent = <strong>{ $role }</strong> dědí vše, co má <strong>{ $parent }</strong>. Děděný přístup se zobrazuje níže, ale mění se na nadřazené roli.
grants-inherits-none = <strong>{ $role }</strong> nedědí nic, takže vše, co vidíte níže, je vše, co má.
grants-structural-hint = Tato role navrhuje systém a nikdy nemůže zapisovat řádková data, takže je otevřený jen sloupec pro čtení.
grants-shortcuts = Zkratky
grants-shortcuts-hint = Udělují zástupné objekty, takže nadále pokrývají profily a tabulky vytvořené později.
grants-full-access-everything = Plný přístup ke všemu
grants-remove-all-access = Odebrat veškerý přístup
grants-everything-everywhere = Vše, všude
grants-profile-prefix = Profil:
grants-read-only = Pouze pro čtení
grants-full-access = Plný přístup
grants-clear = Vyčistit
grants-th-object = Objekt
grants-th-row = Řádek
grants-cell-unavailable = Pro tuto roli není dostupné
grants-cell-direct = Drží přímo — kliknutím zrušíte
grants-cell-inherited = zděděno: pokrývá to nadřazená role nebo širší grant
grants-cell-grant = Kliknutím udělíte
grants-all = Vše
grants-none = Nic
grants-read-everything-hint = Čtení na každém profilu, deníku a devizovém kurzu
grants-full-everything-hint = Každá akce, kterou role může držet, na každém profilu
grants-remove-all-hint = Odvolat každý grant, který tato role drží přímo
grants-read-only-hint = Čtení všeho zde
grants-full-access-hint = Každá akce, kterou role může držet, na všem zde
grants-clear-hint = Odvolat vše, co tato role drží přímo zde
grants-all-hint = Udělit každou akci dostupnou na tomto objektu
grants-none-hint = Odvolat přímé granty tohoto objektu
grants-everything-title = Vše
grants-label-all-tables = Všechny tabulky
grants-note-all-tables = Každá tabulka v každém profilu včetně těch, které přibudou později.
grants-label-all-journals = Všechny deníky
grants-note-all-journals = Účetní deník každého profilu.
grants-label-all-rates = Všechny devizové kurzy
grants-note-all-rates = Oficiální kurzy importuje server, takže je lze pouze číst.
grants-note-profile-tables = Každá tabulka v tomto profilu včetně těch, které přibudou později.
grants-label-journal = Deník
grants-note-journal = Účetní deník tohoto profilu.
grants-label-rates = Devizové kurzy
grants-note-rates = Importuje server, takže jediným grantem je čtení.
grants-note-table = Tato tabulka a celá její šablonová rodina.

# --- Analytika -----------------------------------------------------------------
analytics-title = Analytika
analytics-eyebrow = Reportování
analytics-description = Dotazujte se na read-only analytické API a výsledek zobrazte v grafu.
analytics-available-data = Dostupná data
analytics-load-hint = Načtěte profil, abyste viděli aliasy tabulek a sloupců, které analytický SQL akceptuje.
analytics-profile = Profil
analytics-loading-profiles = Načítají se profily…
analytics-load-schema = Načíst schéma
analytics-no-schema = Není načteno žádné schéma.
analytics-chart = Graf
analytics-chart-bar = Sloupcový
analytics-chart-line = Čárový
analytics-chart-pie = Koláčový
analytics-chart-scatter = Bodový
analytics-chart-table = Tabulka
analytics-max-rows = Maximální počet řádků
analytics-sql = SQL
analytics-sql-placeholder = Načtěte schéma a poté vyberte startovací dotaz nebo napište SELECT dotaz
analytics-run-query = Spustit dotaz
analytics-running = Spouští se…
analytics-no-tables = Tento profil nemá analytické tabulky.
analytics-tables-available = { $count ->
    [one] k dispozici { $count } tabulka
    [few] k dispozici { $count } tabulky
   *[other] k dispozici { $count } tabulek
}
analytics-use-starter = Použít startovací dotaz
analytics-links = Odkazy
analytics-required = povinné
analytics-llm-context = Kontext schématu pro LLM
analytics-llm-hint = Zkopírujte celý tento text a zahrňte ho, když požádáte LLM o napsání dotazu.
analytics-copy-context = Kopírovat kontext
analytics-copied = Zkopírováno
analytics-load-error = Profily se nepodařilo načíst: { $message }
analytics-no-profiles = Nejsou k dispozici žádné profily
analytics-choose-profile = Vyberte profil…
analytics-sign-in = Přihlaste se, abyste viděli profily, které můžete číst.
analytics-err-profile-required = Zadejte název profilu pro načtení jeho schématu
analytics-err-input-required = Vyžaduje se název profilu a SQL
analytics-err-chart-columns = Grafy vyžadují alespoň dva výsledné sloupce
analytics-err-chart-type = Neznámý typ grafu
analytics-not-signed-in = Nejste přihlášen pro { $action }.
analytics-action-loading-schema = načítání schématu
analytics-action-running-query = spouštění dotazu
analytics-result-meta = { $rows ->
    [one] { $rows } řádek za { $elapsed } ms
    [few] { $rows } řádky za { $elapsed } ms
   *[other] { $rows } řádků za { $elapsed } ms
}
analytics-result-meta-truncated = { $rows ->
    [one] { $rows } řádek za { $elapsed } ms (zkráceno)
    [few] { $rows } řádky za { $elapsed } ms (zkráceno)
   *[other] { $rows } řádků za { $elapsed } ms (zkráceno)
}

# --- Import / export -------------------------------------------------------------
transfer-eyebrow = Přenos dat
import-title = Import CSV
import-lead = Import připravíte ve třech krocích: vyberete tabulku a předáte soubor, řeknete, odkud bere hodnotu každý sloupec tabulky, a výsledek si prohlédnete dřív, než se cokoli zapíše.
import-scope = Rozsah
import-choose-scope = Vyberte globální nebo profil
import-target-tables = Cílová tabulka
import-choose-table = Vyberte tabulku
import-csv-file = Soubor CSV
import-date-format = Formát data
import-date-format-yy-mm-dd = YY-MM-DD (26-08-18)
import-date-format-dd-mm-yy = DD-MM-YY (18-08-26)
import-date-format-yyyy-mm-dd = YYYY-MM-DD (2026-08-18)
import-date-format-dd-mm-yyyy = DD-MM-YYYY (18-08-2026)
import-date-format-hint = Používá se pro sloupce DATE. Jiff rozvine hodnoty YY 69–99 na roky 1969–1999 a 00–68 na 2000–2068 a potom každé datum před importem normalizuje.
import-csv-data = Data CSV
import-csv-format-hint = První řádek se obvykle použije jako názvy sloupců souboru. Použijte CSV v UTF-8 s oddělovačem čárka a každé pole uzavřete do dvojitých uvozovek, například: "hl","he","s"
import-continue = Pokračovat
import-carried = Import do tabulky { $table } v rozsahu { $scope }.
import-error-title = CSV se nepodařilo importovat
import-import-rows = Importovat
import-failure-no-rows-message = Nic se neimportovalo. Selhal řádek CSV { $row }.
    Backend: { $error }
import-err-bad-date = Řádek CSV { $row }, sloupec { $column }: „{ $value }“ není platné datum ve formátu { $format }.
import-success-title = Import dokončen
import-success-message = Vloženo { $inserted ->
    [one] { $inserted } řádek
    [few] { $inserted } řádky
   *[other] { $inserted } řádků
} do tabulky { $table }, z { $source_rows ->
    [one] { $source_rows } připraveného řádku
    [few] { $source_rows } připravených řádků
   *[other] { $source_rows } připravených řádků
}.

# --- Import v průběhu -------------------------------------------------------
import-progress-heading = Importuje se do { $table }
import-progress-rows = Připraveno { $inserted } z { $total } řádků
import-progress-label = Průběh importu
import-progress-elapsed = Uplynulo
import-progress-rate = Rychlost
import-progress-remaining = Zbývá
import-progress-rate-value = { $rows } řádků/s
import-progress-seconds = { $seconds } s
import-progress-minutes = { $minutes } m { $seconds } s
import-progress-unknown-yet = —
import-progress-hint = Import běží na serveru a pokračuje, i když tuto stránku zavřete. Tato karta se aktualizuje každou sekundu.
import-progress-gone = Tento import se už nesleduje. Buď skončil před více než pěti minutami, nebo byl spuštěn v jiné relaci.
import-progress-done-close = Zavřít
import-err-already-running = Jeden import už běží. Počkejte, až skončí, a teprve potom spusťte další.

# --- Krok 2: mapování ------------------------------------------------------
import-mapping-heading = Přiřaďte sloupce CSV do tabulky { $table }
import-mapping-hint = Nic se nenamapuje, dokud to nevyberete. Namapujte celý soubor podle pořadí, nebo vyberte sloupce CSV a pusťte je na sloupec tabulky, kterým mají začít.
import-mapping-rows = Soubor obsahuje { $rows } datových řádků.
import-summary-mapped-short = namapováno
import-summary-attention-short = sloupců tabulky bez mapování
import-csv-columns = Nalezené sloupce CSV
import-csv-columns-hint = Klikněte na sloupec, Ctrl/Cmd-kliknutím přidejte další nebo Shift-kliknutím vyberte rozsah; pak klikněte na sloupec tabulky, kterým má výběr začít, nebo jej na něj přetáhněte. Malý text je první datová hodnota.
import-select-all-columns = Vybrat všechny
import-clear-selection = Zrušit výběr
import-map-in-order = Namapovat podle pořadí
import-clear-all-mappings = Zrušit všechna mapování
import-table-columns = Původní sloupce tabulky
import-table-columns-hint = Zobrazen je každý sloupec tabulky. Pokud jej záměrně nechcete importovat, ponechte řádek jako „Nenamapováno“.
import-drag-source = Namapovat sloupec CSV { $column }
import-destination-unmapped = Nenamapováno — ponechat prázdné
import-value-from = Bere hodnoty z
import-clear-mapping = Zrušit
import-th-destination = Sloupec tabulky
import-th-required = Povinný
import-th-source = Bere hodnotu z
import-th-example = Ukázka
import-th-status = Stav
import-source-none = Přeskočit tento sloupec souboru
import-source-column = Sloupec { $position }
import-required-short = povinný
import-status-mapped = Namapováno
import-status-duplicate = Stejný název je použit dvakrát
import-status-unmapped = Nenamapováno
import-status-near = Podobá se na
import-status-near-match = Podobá se na { $column }
import-source-option = { $name } — pozice { $position }
import-source-unnamed = pozice { $position }
import-back-to-source = Zpět na soubor
import-to-preview = Připravit a zobrazit

# --- Krok 3: náhled --------------------------------------------------------
import-preview-heading = Připravený import pro tabulku { $table }
import-summary-rows = Řádky zdroje
import-summary-columns-used = Namapované sloupce tabulky
import-summary-ignored = Ignorované zdrojové sloupce
import-summary-empty = Nenamapované sloupce tabulky odeslané prázdné
import-summary-missing-required = Tento import je nevyplňuje a tabulka je deklaruje jako NOT NULL: { $columns }. Pokud tyto sloupce nemají výchozí hodnotu, server řádky odmítne.
import-preview-more-rows = Dalších { $rows } řádků je připraveno a zde se nezobrazuje.
import-prepared-csv = Připravené CSV
import-prepared-csv-hint = Toto je soubor, který se importuje, a tentýž soubor, který předá stažení.
import-download-prepared = Stáhnout připravené CSV
import-back-to-mapping = Zpět na mapování

# --- Odmítnutí -------------------------------------------------------------
import-err-select-profile = Vyberte rozsah.
import-err-tables-required = Vyberte cílovou tabulku.
import-err-csv-required = Vyberte soubor CSV nebo vložte data CSV.
import-err-unknown-profile = Neznámý rozsah.
import-err-tables-not-in-profile = Cílová tabulka nepatří do vybraného rozsahu.
import-err-missing-structure = Backend vynechal požadovanou strukturu tabulky.
import-err-no-importable-columns = Tabulka '{ $table }' nemá žádné sloupce, do kterých by import mohl zapisovat.
import-err-csv-row = Řádek { $row }: { $error }
import-err-row-width = Každý řádek musí obsahovat tolik hodnot jako záhlaví. Záhlaví má { $expected } a pozdější řádek má { $found }.
import-err-no-data-rows = Soubor potřebuje řádek záhlaví a pod ním alespoň jeden datový řádek.
import-err-mapping-empty = Žádný sloupec tabulky není namapován, takže není co importovat.
import-err-source-used-twice = Zdrojový sloupec '{ $name }' na pozici { $position } se používá pro dva sloupce tabulky. Zdrojový sloupec může naplnit jen jeden sloupec tabulky.
import-err-destination-used-twice = Sloupec tabulky '{ $column }' je namapován více než jednou. Sloupec tabulky může přijmout jen jeden zdrojový sloupec.
import-err-source-position-missing = Sloupec '{ $column }' má brát pozici { $position }, a soubor má jen { $positions }. Připravte mapování znovu.
import-err-destination-missing = Namapovaný sloupec už v tabulce '{ $table }' neexistuje nebo do něj už import nemůže zapisovat. Připravte mapování znovu.
import-err-missing-type = Chybí typ sloupce '{ $column }'
import-err-permission = Vyžaduje se oprávnění k importu. Tabulka navíc potřebuje oprávnění ke vkládání, aby do ní šlo načítat.
import-err-unterminated-quote = CSV obsahuje neuzavřenou uvozovkovou hodnotu.
import-err-strict-csv = Neplatný formát CSV. Každé pole musí být uzavřeno v dvojitých uvozovkách, pole musí být oddělena čárkami a každý záznam musí zůstat na jednom řádku.
import-err-empty = CSV je prázdné.
import-err-bad-boolean = Neplatná booleovská hodnota '{ $value }'
import-err-bad-integer = Neplatná celočíselná hodnota '{ $value }'

export-title = Export CSV
export-lead = Soubor se generuje z živých dat tabulek přes gRPC.
export-scope = Rozsah
export-choose-scope = Vyberte globální nebo profil
export-tables = Tabulka
export-choose-table = Vyberte tabulku
export-include-system = Zahrnout systémové sloupce
export-include-system-hint = Do souboru přidá id, deleted a row_revision. Import je ignoruje.
export-error-title = CSV se nepodařilo exportovat
export-download = Stáhnout CSV
export-err-select-profile = Vyberte rozsah.
export-err-tables-required = Vyberte tabulku.
export-err-unknown-profile = Neznámý rozsah.
export-err-tables-not-in-profile = Tabulka nepatří do vybraného rozsahu.
export-err-missing-structure = Backend vynechal požadovanou strukturu tabulky.
export-err-negative-count = Backend vrátil záporný počet řádků.
export-err-range = Export přesahuje podporovaný rozsah pozic řádků.
export-err-permission = Vyžaduje se oprávnění k exportu. Tabulka navíc potřebuje oprávnění ke čtení, aby ji šlo stáhnout.

# --- Přidat logiku ----------------------------------------------------------------
add-logic-title = Přidat logiku
add-logic-eyebrow = Vypočítaný sloupec
add-logic-lead = Vytvořte nebo aktualizujte Steel skript přes existující službu skriptů tabulek.
add-logic-table = Tabulka
add-logic-choose-table = Vyberte tabulku
add-logic-name = Název logiky
add-logic-target-column = Cílový sloupec
add-logic-script = Steel výraz
add-logic-description = Popis
add-logic-error-title = Logiku se nepodařilo uložit
add-logic-save = Uložit logiku
add-logic-success-title = Logika uložena
add-logic-saved = Skript #{ $id } byl uložen.
add-logic-saved-warnings = Skript #{ $id } byl uložen. Upozornění: { $warnings }
add-logic-err-select-table = Vyberte cílovou tabulku.
add-logic-err-target-column = Zadejte cílový sloupec.
add-logic-err-script = Zadejte Steel výraz.
add-logic-err-script-paren = Steel výraz musí začínat `(`.
add-logic-err-permission = Vyžaduje se oprávnění ke správě skriptů.

# --- Nástroj pro přidání tabulky ---------------------------------------------------
add-table-title = Přidat tabulku
add-table-eyebrow = Definice tabulky
add-table-lead = Vyberte, zda tabulka patří jednomu profilu, nebo je dostupná všem profilům, a poté přidejte její sloupce. Po vytvoření můžete přiřadit počáteční oprávnění rolím.
builder-err-title = Tabulku se nepodařilo vytvořit
builder-err-permission = Vyžaduje se oprávnění ke správě tabulek.
builder-err-backend-no-create = Backend nevytvořil tabulku.
builder-could-not-continue = Nelze pokračovat
builder-draft-updated = Návrh aktualizován
builder-table-details = Podrobnosti tabulky
builder-scope-question = Kde má být tato tabulka dostupná?
builder-scope-profile = Jeden profil
builder-scope-profile-hint = Tuto tabulku může používat jen vybraný profil.
builder-scope-global = Všechny profily
builder-scope-global-hint = Tuto sdílenou tabulku může používat každý profil.
builder-which-profile = Který profil?
builder-choose-profile = Vyberte profil
builder-new-profile = Nový profil…
builder-new-profile-name = Název nového profilu
builder-accounting-currency = Účetní měna
builder-accounting-currency-hint = Vybraný počáteční zdroj kurzů musí zveřejňovat přímý kurz mezi touto měnou a každou počáteční cizí měnou. Další zdroje a měny lze přidat později.
builder-table-name = Název tabulky
builder-add-column-heading = Přidat sloupec
builder-add-column-button = Přidat sloupec
builder-shared-table-hint = Sdílená tabulka nevede vlastní účetnictví, takže sloupce ACCOUNTING, ACCOUNTING_TRANSFER a kvantitativní evidence se zde nenabízejí — každý z nich se účtuje do deníku jednoho profilu.
builder-compound-intro = je definiční řádek, ne vlastní sloupec. Jeho přidáním tabulka získá:
builder-inherits-currency-hint = drženo v měně a zaokrouhlení zvolených výše
builder-account-system-hint = systémový sloupec — účet, na který se účtuje každý řádek, zapisovaný jako <code>account</code>
builder-rename-generated-hint = Každému z nich můžete dát vlastní název v části <em>Přejmenovat generované sloupce</em> hned po přidání řádku; prázdné pole ponechá název zobrazený zde.
builder-reserved-hint = Tyto názvy jsou vyhrazené: žádný vlastní sloupec je nesmí použít a tabulka může obsahovat jen jeden <code>{ $type }</code>. Umístí se na místo tohoto řádku v seznamu sloupců a lze je s ním přesouvat.
builder-columns-heading = Sloupce
builder-no-columns = Zatím žádné sloupce. Popište jeden výše a stiskněte
builder-columns-order-hint = Sloupce se vytvářejí v tomto pořadí. Šipkami můžete jeden přesunout.
builder-th-order = Pořadí
builder-th-name = Název
builder-th-type = Typ
builder-th-indexed = Indexovaný
builder-th-options = Možnosti
builder-move-up = Posunout { $name } nahoru
builder-move-down = Posunout { $name } dolů
builder-renamed-to = přejmenován na { $alias }
builder-rename-generated = Přejmenovat generované sloupce
builder-rename-generated-hint2 = Tyto sloupce pocházejí z definičních řádků výše. Dejte některému vlastní název, nebo ho nechte prázdný, aby zůstal zobrazený název.
builder-rename-aria = Přejmenovat { $name }
builder-apply-names = Použít názvy
builder-row-display = Sloupce identifikující řádek
builder-row-display-hint = Co uživatelům identifikuje řádek, ve zvoleném pořadí. Výběrem <code>id</code> se seznam vyprázdní.
builder-preview = Náhled definice tabulky
builder-preview-th-column = Sloupec
builder-preview-th-type = Typ
builder-preview-th-options = Možnosti
builder-preview-th-source = Zdroj
builder-preview-primary-key = primární klíč
builder-preview-default-false = výchozí false
builder-preview-not-null-1 = not null, výchozí 1
builder-preview-current-time = aktuální čas
builder-preview-account-option = not null, → účty, zapisováno jako { $field }
builder-option-indexed = indexovaný
builder-create-table = Vytvořit tabulku
builder-status-generated-keep = Generované sloupce si ponechávají své názvy.
builder-status-generated-one = Přejmenován 1 generovaný sloupec.
builder-status-generated-many = { $count ->
    [one] Přejmenován { $count } generovaný sloupec
    [few] Přejmenovány { $count } generované sloupce
   *[other] Přejmenováno { $count } generovaných sloupců
}.

draft-err-profile-name = Zadejte název nového profilu.
draft-err-table-conflict-global = Tabulka s názvem `{ $name }` už existuje. Název sdílené tabulky musí být volný v každém profilu.
draft-err-table-conflict = Tabulka s názvem `{ $name }` už existuje v profilu `{ $profile }`, nebo je sdílená všemi profily.
draft-err-no-columns = Před uložením přidejte alespoň jeden sloupec.
draft-err-ragged-columns = Odeslaná data sloupců jsou neúplná: odesláno bylo { $posted } sloupců, ale jen { $kept } má všechna pole. Každý sloupec potřebuje název, typ, indexování, kvantitativní evidenci, povinnost, zaokrouhlení a měnu.
draft-err-alias-taken = Alias `{ $alias }` pro generovaný sloupec `{ $source }` už používá jiný sloupec.
draft-err-accounting-currency = Účetní měna musí být třímístný kód ISO-4217

schema-status-column-added = Sloupec `{ $name }` přidán.
schema-status-column-removed = Sloupec `{ $name }` odebrán.
schema-status-column-moved-up = Sloupec `{ $name }` posunut nahoru.
schema-status-column-moved-down = Sloupec `{ $name }` posunut dolů.

schema-err-both-name-type = Vyžaduje se název sloupce i typ sloupce.
schema-err-creation-only = Sloupec typu { $type } lze vybrat jen při vytváření tabulky.
schema-err-column-exists = Sloupec s názvem `{ $name }` už existuje.
schema-err-generated-exists = `{ $type }` generuje sloupec s názvem `{ $generated }` a tabulka ho už má.
schema-err-ql-types = Sloupce kvantitativní evidence musí používat { $types }
schema-err-column-ql-types = Sloupec `{ $name }`: sloupce kvantitativní evidence musí používat { $types }
schema-err-column-prefix = Sloupec `{ $name }`: { $error }
schema-err-link-not-valid = `link` není platný typ sloupce.
schema-err-link-target-needed = `link` vyžaduje odkazovanou tabulku.
schema-err-generated-type = `{ $type }` je typ sloupce, který generuje backend.
schema-err-invalid-type = `{ $type }` není platný typ sloupce.
schema-err-account-link = Vztah účtu je zabudovaný do ACCOUNTING a nelze ho deklarovat jako odkaz.
schema-err-link-self = Odkaz `{ $column }` nemůže ukazovat na vytvářenou tabulku.
schema-err-column-gone = Tento sloupec už neexistuje.
schema-err-link-indexed = Odkaz `{ $name }` je indexován automaticky a nelze ho indexovat znovu.
schema-err-definition-indexed = `{ $name }` je definiční řádek, ne sloupec, takže ho nelze indexovat.
schema-err-currency-only = Sloupec `{ $name }`: měna patří jen typu sloupce, který ji vyžaduje.
schema-err-name-twice = `{ $name }` pojmenovává více než jeden sloupec této tabulky.
schema-err-currency-code = Měna musí být třímístný kód ISO-4217
schema-err-profile-only-type = Sdílená tabulka nemůže používat { $type }: účtuje do deníku jednoho profilu a sdílená tabulka patří každému profilu.
schema-err-shared-ql = Sloupec `{ $name }`: sdílená tabulka nemůže vést kvantitativní evidenci, která patří jednomu profilu.
schema-err-profile-reserved = Tento název profilu je vyhrazen PostgreSQL.
schema-err-table-name-too-long = Název tabulky nemůže být delší než { $limit } znaků, protože indexy jejích sloupců jsou pojmenované po ní.
schema-err-table-name-reserved = `{ $name }` je název tabulky, kterou dostane každý profil, takže ho nelze použít.

error-identifier-empty = { $label } nemůže být prázdné.
error-unknown = An unexpected error occurred.
error-identifier-whitespace = { $label } nesmí začínat ani končit mezerou.
error-identifier-underscore = { $label } nesmí začínat podtržítkem.
error-identifier-number = { $label } nesmí začínat číslicí.
error-identifier-too-long = { $label } nesmí být delší než { $limit } znaků.
error-identifier-charset = { $label } může obsahovat jen malá písmena, číslice a podtržítko.
error-table-name-charset = { $label } může obsahovat jen ASCII písmena, číslice, podtržítka a pomlčky.
error-table-name-boundary = { $label } musí začínat a končit písmenem nebo číslicí.
error-alias-charset = { $label } musí obsahovat písmeno, číslo, interpunkci nebo symbol mimo emoji a nesmí obsahovat řídicí znaky.
error-alias-too-long = { $label } nesmí být delší než { $limit } bajtů UTF-8.
error-identifier-reserved = { $label } používá vyhrazený název.

# --- Přidat validaci ----------------------------------------------------------------
validation-eyebrow = Validace
validation-library-eyebrow = Globální knihovna validací
validation-field-title = Přidat validaci pole
validation-field-lead = Připojte validaci k jednomu sloupci jedné tabulky.
validation-rule-title = Přidat opakovaně použitelné validační pravidlo
validation-rule-lead = Pojmenované pravidlo, ze kterého mohou validační sady skládat, nezávislé na jakékoli tabulce.
validation-set-title = Přidat validační sadu
validation-set-lead = Sestavte uspořádanou sadu z existujících názvů opakovaně použitelných pravidel.
validation-profile = Profil
validation-table = Tabulka
validation-column = Sloupec
validation-apply-set = Místo toho použít pojmenovanou validační sadu
validation-apply-set-placeholder = Nechte prázdné, aby se uložila pravidla níže
validation-error-title = Validaci se nepodařilo uložit
validation-success-title = Validace uložena
validation-save = Uložit validaci
validation-rule-name = Název pravidla
validation-description = Popis
validation-save-rule = Uložit pravidlo
validation-set-name = Název sady
validation-reusable-rules = Opakovaně použitelná pravidla
validation-reusable-rules-hint = Oddělte čárkami a aplikují se v tomto pořadí.
validation-save-set = Uložit sadu
validation-position-rules = Pravidla pozic
validation-position-rules-hint = Jeden na řádek: pozice | omezení. Pozice: 0, 0-3, 4+ nebo 1,3,5. Omezení: alphabetic, numeric, alphanumeric, exact=x, one-of=a,b, regex=…
validation-pattern-description = Popis vzoru
validation-min-length = Minimální délka
validation-max-length = Maximální délka
validation-warn-at = Hranice upozornění
validation-count-mode = Režim počítání
validation-count-chars = Znaky
validation-count-bytes = Bajty
validation-count-display-width = Zobrazovaná šířka
validation-allowed-values = Povolené hodnoty
validation-display-mask = Zobrazovací maska
validation-mask-input-char = Vstupní znak masky
validation-mask-template-char = Šablonový znak masky
validation-required = Povinné
validation-allow-empty = Povolit prázdné
validation-case-insensitive = Nerozlišovat velikost písmen
validation-external = Externí validace
validation-lock = Zamknout konfiguraci
validation-err-at-least-one-rule = Zadejte alespoň jeden název opakovaně použitelného pravidla.
validation-err-enter = Zadejte { $label }.
validation-err-non-negative = { $label } musí být nezáporné celé číslo.
validation-err-min-max = Minimum nemůže být větší než maximum.
validation-err-pattern-line = Řádek vzoru { $line } musí používat `pozice | omezení`.
validation-err-range-start = Začátek rozsahu vzoru nemůže přesáhnout jeho konec.
validation-err-bad-position = Neplatná pozice vzoru '{ $value }'.
validation-err-bad-constraint = Neznámé omezení znaků '{ $value }'.
validation-err-permission = Vyžaduje se oprávnění ke správě validací.

# Pracoviště správy konverzních kurzů
rates-title = Konverzní kurzy
rates-eyebrow = Pracoviště správce
rates-description = Nastavte měny profilů, zkontrolujte auditní důkazy a sledujte poskytovatele.
rates-updated = Konverzní kurzy byly aktualizovány
rates-could-not-continue = Operaci se nepodařilo dokončit
rates-sections = Části pracoviště konverzních kurzů
rates-tab-configuration = Konfigurace
rates-tab-configuration-sub = Měny a poskytovatelé
rates-tab-evidence = Důkazy
rates-tab-evidence-sub = Kontrola uloženého výsledku
rates-tab-providers = Dostupnost
rates-tab-providers-sub = Stav a aktualizace
rates-profile-configuration = Konfigurace profilu
rates-no-profiles = Nejsou dostupné žádné účetní profily.
rates-profile = Profil
rates-accounting-currency = Účetní měna
rates-immutable = po vytvoření profilu se nemění
rates-configured-currencies = Cizí měny
rates-registered-providers = Dostupní poskytovatelé
rates-no-foreign-currencies = Pro tento profil zatím není nastavena žádná cizí měna.
rates-foreign-currency = Cizí měna
rates-default-provider = Výchozí poskytovatel
rates-providers = Poskytovatelé
rates-coverage = Ověřené pokrytí
rates-ready = Připraveno
rates-importing = Neúplné pokrytí
rates-make-default = Nastavit jako výchozí
rates-add-binding = Přidat poskytovatele měny
rates-append-only-hint = Konfigurace se pouze rozšiřuje: přidejte dalšího poskytovatele nebo nastavte stávajícího jako výchozího. Existující vazby se nenahrazují.
rates-provider = Poskytovatel
rates-choose-provider = Vyberte poskytovatele
rates-make-default-now = Použít tohoto poskytovatele pro budoucí konverze
rates-reason = Důvod
rates-rate-date = Použité datum kurzu
rates-evidence-lookup = Vyhledání důkazů
rates-evidence-hint = Vyhledejte přesnou historii konverzí jedné buňky tabulky a jejích revizí.
rates-table = Tabulka
rates-record-id = ID záznamu
rates-column = Sloupec
rates-find-evidence = Najít důkazy
rates-no-exchange = Tato buňka neobsahuje konverzi směnného kurzu.
rates-no-evidence = Buňka podporuje konverzi, ale nebyl zaznamenán žádný důkaz.
rates-revision = Revize řádku
rates-conversion = Konverze
rates-created = Zaznamenáno
rates-more-evidence = Existují další důkazy; upřesněte vyhledávání nebo pokračujte kurzorem API.
rates-provider-health = Lze účtovat cizoměnové záznamy?
rates-provider-health-hint = Aktuální dostupnost a poslední úspěšná automatická aktualizace.
rates-unavailable-title = Konverzní kurzy nejsou dostupné
rates-err-profile-missing = Vybraný profil již neexistuje. Zobrazuje se první dostupný profil.
rates-err-record-id = ID záznamu musí být kladné celé číslo.
rates-configuration-added = Poskytovatel { $source } byl přidán pro měnu { $currency }.

# --- React/Tauri client chrome --------------------------------------------
common-back = Zpět

common-dismiss = Zavřít

common-discard = Zahodit

common-save = Uložit

common-saving = Ukládá se…

common-loading = Načítá se…

common-retry = Zkusit znovu

nav-home = Domů

nav-tables = Tabulky

nav-record = Záznam

nav-search = Hledat

nav-documents = Dokumenty

nav-history = Historie

nav-print = Tisk

nav-design = Návrh

nav-create-table = Vytvořit tabulku

nav-table-logic = Logika tabulky

nav-validations = Validace

nav-workspace = Pracovní prostor

nav-data-reports = Data a sestavy

nav-management = Správa

nav-settings = Nastavení

nav-sign-out = Odhlásit se

nav-signed-in-as = Přihlášen jako { $username }

nav-account-menu = Nabídka účtu { $username }

nav-expand-sidebar = Rozbalit postranní panel

nav-collapse-sidebar = Sbalit postranní panel

nav-open = Otevřít navigaci

nav-close = Zavřít navigaci

nav-item-settings = Nastavení: { $item }

app-loading = Načítá se…

app-grants = { $count ->
    [one] { $count } oprávnění
    [few] { $count } oprávnění
   *[other] { $count } oprávnění
}

app-access-denied = Do této sekce nemáte přístup

app-access-denied-help = Požádejte administrátora o potřebné oprávnění nebo se přihlaste s rolí, která ho má.

app-role-permissions = Role: { $role } · oprávnění: { $count }

app-go-home = Přejít domů

login-hero-title = Klidné pracovní prostředí pro skutečná data.

login-hero-description = Připojte se k serveru, vyberte pracovní prostor a pracujte bez příkazového řádku.

login-welcome = Vítejte zpět

login-description = Přihlaste se do pracovního prostoru komp_ac.

login-password-placeholder = Vaše heslo (volitelné)

login-create-account = Vytvořit účet

login-signing-in = Přihlašování…

login-backend = Připojení k serveru

login-connecting-server = Připojování k serveru…

login-server-unreachable = Server zatím není dostupný.

login-connecting = Připojování…

login-server = Server: { $endpoint } · { $status }

register-description = Nastavte přístup k pracovnímu prostoru svého týmu.

register-button = Vytvořit účet

register-creating = Vytváří se…

register-back-login = Zpět na přihlášení

settings-title = Nastavení

settings-description = Upravte předvolby a poté je společně uložte do config.toml.

settings-tab-appearance = Vzhled

settings-tab-record = Záznam

settings-tab-connection = Připojení

settings-tab-language = Jazyk

settings-tab-account = Účet

settings-save-changes = Uložit změny

settings-loading = Načítá se konfigurace…

settings-unavailable = Konfigurace není dostupná.

settings-unsaved = Neuložené změny — aktuální úpravy ještě nejsou zapsány na disk.

settings-saved = Všechny změny konfigurace jsou uloženy.

settings-language-description = Vyberte jazyk aplikace, který se použije po uložení nastavení.

settings-account = Účet

settings-account-description = Přihlášen jako { $username } · { $role }

settings-change-password = Změnit heslo

settings-change-password-description = Vyžaduje potvrzení aktuálním heslem.

# --- React state, validation, and notification messages -------------------
msg-the-shared-profile = the shared profile
msg-profile-s = profile(s) ·
msg-no-shared-profile-detected = no shared profile detected
msg-tables = tables
msg-select-a-profile = Vyberte profil
msg-no-dependencies = no dependencies
msg-select-a-table = Vyberte tabulku
msg-choose-a-profile = Vyberte profil
msg-a-chart-needs-at-least-two-columns-category-and-value = Graf potřebuje alespoň dva sloupce — kategorii a hodnotu.
msg-failed-to-load-echarts = ECharts se nepodařilo načíst
msg-loading = Načítá se…
msg-load-catalog = Načíst katalog
msg-table-s-available-click-a-column-to-insert-its-quoted-i = table(s) available · click a column to insert its quoted identifier into the SQL box
msg-columns = columns
msg-llm-context = LLM context
msg-running = Probíhá…
msg-run-query = Spustit dotaz
msg-row-s = row(s) ·
msg-column-s = column(s)
msg-showing-first-500-of = Zobrazuje se prvních 500 z
msg-rows = řádků.
msg-column-names-start-with-a-lowercase-letter-and-contain- = Názvy sloupců začínají malým písmenem a obsahují malá písmena, číslice nebo podtržítka.
msg-choose-another-table-as-the-link-target = Jako cíl propojení vyberte jinou tabulku.
msg-money-and-accounting-columns-require-a-three-letter-cur = Peněžní a účetní sloupce vyžadují třípísmenný kód měny.
msg-only-money-and-accounting-columns-take-a-currency = Měnu lze nastavit pouze peněžním a účetním sloupcům.
msg-column-staged = Sloupec byl připraven.
msg-invalid-or-reserved-table-name = Neplatný nebo vyhrazený název tabulky.
msg-choose-or-enter-a-valid-profile-name = Vyberte nebo zadejte platný název profilu.
msg-add-at-least-one-column = Přidejte alespoň jeden sloupec.
msg-a-new-profile-requires-a-three-letter-accounting-curren = Nový profil vyžaduje třípísmenný kód účetní měny.
msg-shared-tables-cannot-contain-profile-accounting-column- = Sdílené tabulky nemohou obsahovat účetní typy sloupců vázané na profil.
msg-columns-2 = Columns (
msg-creating = Vytváří se…
msg-create-table = Vytvořit tabulku
msg-current-password-is-required = Aktuální heslo je povinné
msg-new-password-must-be-at-least-8-characters = Nové heslo musí mít alespoň 8 znaků
msg-passwords-do-not-match = Hesla se neshodují
msg-new-password-must-differ-from-the-current-password = Nové heslo se musí lišit od aktuálního
msg-password-changed = Heslo bylo změněno
msg-saving = Ukládá se…
msg-change-password = Změnit heslo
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

record-position-archived-version = #{ $id } · archivováno v{ $version }
record-position-archived = #{ $id } · archivováno
record-position-unavailable = #{ $id } · pozice není dostupná
record-filter-position = { $position }/{ $count } shod
record-filter-new-row = nový řádek · { $count } shod
record-filter-not-loaded = aktuální řádek není mezi načtenými shodami
record-filter-not-match = aktuální řádek není shoda
record-title-filtered = { $table } [filtrováno]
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
record-view-form = Formulář
record-view-grid = Mřížka
record-fields-heading = Pole
record-inspector-heading = Záznam
record-inspector-position = Pozice
record-inspector-revision = Revize
record-inspector-state = Stav
record-state-new = Nový záznam
record-state-read-only = Pouze pro čtení
record-state-modified = Upravený
record-state-saved = Uložený
record-validation-heading = Ověření
record-all-fields-valid = ✓ Všechna pole jsou platná
record-calculated = Vypočítané
record-related-table = Související tabulka · { $table }
record-unsaved-grid = Neuložené změny v mřížce
record-grid-search-placeholder = Hledat záznamy…
record-grid-search = Hledat
record-grid-columns = Sloupce
record-grid-compact = Kompaktní
record-grid-comfortable = Pohodlné
record-grid-new-row = Nový řádek
record-grid-refresh = Obnovit
record-grid-open-form = Otevřít ve formuláři
record-grid-save-changes = Uložit změny
record-grid-saving = Ukládá se…
record-grid-modified = Upraveno: { $count }
record-grid-records = Záznamy: { $count }
record-grid-loaded-of = Načteno: { $loaded } z { $total }
record-grid-first-limit = prvních { $limit }
record-grid-row-error = Řádek { $row }: { $message }
record-grid-save-errors = Nepodařilo se uložit řádky: { $count }. Vyberte označený řádek pro podrobnosti.
record-grid-locked = Zamknuto konfigurací ověření
record-read-mode-help = Režim čtení · Chcete-li měnit pole, zvolte Upravit
record-edit-mode-help = Režim úprav · Kliknutí vybere · Enter nebo dvojklik upraví · Escape zruší úpravu pole
