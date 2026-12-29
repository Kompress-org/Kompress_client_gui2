checklist-title = Mi van a számlán, és hol található Önnél
checklist-vat = Áfa { $rate } %
checklist-unnamed = Név nélküli tétel
checklist-state-linked = Az Ön tábláiban
checklist-state-not-needed = Nem kell
checklist-state-open = Még hiányzik

checklist-open-item = nincs az Ön tábláiban
checklist-not-needed = nem kell
checklist-link = Csatolás
checklist-link-record = { $record } csatolása
checklist-create = Létrehozás
checklist-mark-not-needed = Nem kell
checklist-take-back = Mégis kell
checklist-which-table = Melyik tábla?
checklist-more = További lehetőségek · { $item }
checklist-link-more = További rekord csatolása innen
checklist-create-more = További rekord létrehozása itt
checklist-open = Megnyitás · { $record }
checklist-elsewhere = olyan táblában van csatolva, amelyhez nincs hozzáférése
checklist-elsewhere-too = olyan táblában is csatolva van, amelyhez nincs hozzáférése

checklist-together = összesen { $sum } / { $total }
checklist-differs = { $kind ->
    [credit] jóváíró számla { $document }, { $place } { $tables }
   *[invoice] számla { $document }, { $place } { $tables }
    }
checklist-differs-vat = áfa { $document }, { $place } { $tables }
checklist-your-tables = az Ön táblái

checklist-left = { $count ->
   *[other] { $count } dolog még nincs az Ön tábláiban.
    }
checklist-show-open = Az első még hiányzó megjelenítése
checklist-finished = Minden az Ön tábláiban van.
checklist-finished-marked = Minden az Ön tábláiban van, vagy nem kell.
checklist-create-missing = Minden hiányzó létrehozása
checklist-created = Létrehozva: { $tables }.
checklist-linked-only = A megfelelő rekordok csatolva vannak. Nem kellett újat létrehozni.
checklist-created-none = Semmit sem lehetett létrehozni. Az ok a listában olvasható.
checklist-all-lines = Minden hiányzó sor: { $reason }
checklist-link-right = { $account ->
    [admin] A csatoláshoz a rekordok módosításának joga szükséges. A hétköznapi fióknak megvan, a rendszergazdai fióknak nincs.
   *[other] A csatoláshoz a rekordok módosításának joga szükséges. Kérje a rendszergazdától.
    }

checklist-replace = Csatolja inkább ehhez a számlához?
checklist-replace-help = Ez a rekord már máshoz van csatolva: { $linked }. Ez a kapcsolat lecserélődne.
checklist-replace-unnamed = Ez a rekord már máshoz van csatolva. Ez a kapcsolat lecserélődne.
checklist-replace-confirm = Kapcsolat cseréje
checklist-unfinished = A(z) { $table } táblában van egy befejezetlen új rekord
checklist-unfinished-help = Előbb mentse el vagy vesse el. Utána a számláról létrehozhat egy másikat.
checklist-unfinished-open = Megnyitás
checklist-other-year = Ez a rekord a(z) { $year } évben van
checklist-other-year-help = Az egész program átvált erre: { $year }.
checklist-switch-year = Váltás erre: { $year }
