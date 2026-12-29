answer-checking = Állapot ellenőrzése…
answer-saving = Mentés…
answer-comparing = Bankszámla összehasonlítása…
answer-test = { $side ->
    [customer] Tesztfiók. A vevő nem kap semmit.
   *[supplier] Tesztfiók. A szállító nem kap semmit.
    }
answer-irreversible = Ezt az üzenetet nem lehet visszavonni.
answer-tell = { $side ->
    [customer] A vevő értesítése
   *[supplier] A szállító értesítése
    }
answer-explanation = Magyarázat
answer-only-decision = { $side ->
    [customer] Csak a saját döntése menthető. Amit korábban közölt a vevővel, érvényben marad.
   *[supplier] Csak a saját döntése menthető. Amit korábban közölt a szállítóval, érvényben marad.
    }
answer-last-unknown = Nem ismert, hogy az utolsó üzenet elment-e. Amíg ez nem tisztázódik, csak a saját döntése menthető.
answer-not-offered = { $side ->
    [customer] Ez a postás nem továbbít válaszokat. A vevőt más módon értesítse.
   *[supplier] Ez a postás nem továbbít válaszokat. A szállítót más módon értesítse.
    }
answer-not-here = Ez a dokumentum még nincs itt teljesen, ezért egyelőre senkit sem lehet értesíteni róla. Csak a saját döntése mentődik el.
answer-gone = { $kind ->
    [credit] Az iPoštárnál már nincs meg ez a jóváíró számla, vagy ez a kulcs nem láthatja. A döntés Önnél marad elmentve.
   *[invoice] Az iPoštárnál már nincs meg ez a számla, vagy ez a kulcs nem láthatja. A döntés Önnél marad elmentve.
    }
answer-kept-here = Csak a Kompress programban mentve
answer-approved-here = Jóváhagyva a Kompress programban
answer-rejected-here = Elutasítva a Kompress programban

answer-approve-title = { $kind ->
    [credit] { $number } jóváíró számla jóváhagyása
   *[invoice] { $number } számla jóváhagyása
    }
answer-approve-help = { $side ->
    [customer] Ellenőrizze a vevőt és az összeget. A jóváhagyással semmit sem fizet ki.
   *[supplier] Ellenőrizze a szállítót, az összeget és az IBAN számot. A jóváhagyással semmit sem fizet ki.
    }
answer-approve-tell = { $pays ->
    [no] { $side ->
        [customer] Közlöm a vevővel, hogy elfogadjuk
       *[supplier] Közlöm a szállítóval, hogy elfogadjuk
    }
   *[yes] Közlöm a szállítóval, hogy határidőre kifizetjük
    }
answer-approve-anyway = Jóváhagyás így is
answer-approve-again = Jóváhagyás újra
answer-approve-open = { $count ->
   *[other] { $count } dolog nincs csatolva. Így is jóváhagyja?
    }
answer-new-supplier = Ez az első számla ettől a szállítótól. Ellenőrizze, hogy megrendelték, és hogy az IBAN helyes.

answer-iban-changed = A szállító bankszámlája megváltozott
answer-iban-before = Eddig
answer-iban-source = { $number } számla, { $date }
answer-iban-now = Ezen a számlán
answer-iban-since = már a(z) { $number } számlán is, { $date }
answer-iban-none = Nincs IBAN
answer-iban-not-ours = A saját számláinkban nincs meg a korábbi bankszámla.
answer-iban-help = Hívja fel a szállítót egy már ismert számon, ne azon, amelyik ezen a számlán szerepel. Az áfafizető szállító bankszámlájának a szlovák adóhatóság nyilvános listáján is szerepelnie kell.
answer-iban-list = A bankszámlák listájának megnyitása
answer-iban-verified = Az új bankszámlát ellenőriztem
answer-iban-checked = A bankszámlát ellenőriztem
answer-iban-note = Az új bankszámla ellenőrizve: { $iban }
answer-iban-checked-note = A bankszámla ellenőrizve: { $iban }
answer-iban-seen = A szállító azt is olvashatja, hogy a bankszámlát ellenőrizte.

answer-reject-title = { $kind ->
    [credit] { $number } jóváíró számla elutasítása
   *[invoice] { $number } számla elutasítása
    }
answer-reject-help = { $kind ->
    [credit] Az elutasítás nem törli a jóváíró számlát. A szállítónak javított bizonylatot kell kiállítania.
   *[invoice] { $side ->
        [customer] Az elutasítás nem törli a számlát. A vevőnek jóváíró számlát kell kiállítania.
       *[supplier] Az elutasítás nem törli a számlát. A szállítónak jóváíró számlát kell kiállítania.
    }
    }
answer-reason-iban = Hibás vagy nem ellenőrzött IBAN
answer-wanted-corrected = Kérjük, törölje a számlát jóváíró számlával, és küldjön egy javítottat.
answer-wanted-credit = Kérjük, törölje a számlát jóváíró számlával.
answer-wanted-document = Kérjük, küldjön javított bizonylatot.
answer-preview = { $side ->
    [customer] A vevő ezt olvassa majd
   *[supplier] A szállító ezt olvassa majd
    }
answer-reject-silent = { $side ->
    [customer] Az indok a döntése mellett marad. A vevő erről nem fog tudni, ezért értesítse más módon.
   *[supplier] Az indok a döntése mellett marad. A szállító erről nem fog tudni, ezért értesítse más módon.
    }
answer-reject-accepted = { $side ->
    [customer] A vevővel már közölte, hogy elfogadja. Forduljon hozzá közvetlenül.
   *[supplier] { $kind ->
        [credit] A szállítóval már közölte, hogy elfogadja. Forduljon hozzá közvetlenül.
       *[invoice] A szállítóval már közölte, hogy elfogadja. Forduljon hozzá közvetlenül.
    }
    }

answer-missing-reason = Előbb válasszon indokot.
answer-missing-message = Előbb írja meg a magyarázatot.
answer-missing-verified = Előbb ellenőrizze a bankszámlát.

answer-decision-approved = { $kind ->
    [credit] Jóváhagyva.
   *[invoice] Jóváhagyva.
    }
answer-decision-rejected = { $kind ->
    [credit] Elutasítva.
   *[invoice] Elutasítva.
    }
answer-end-untold = { $side ->
    [customer] A vevő nem kapott értesítést.
   *[supplier] A szállító nem kapott értesítést.
    }
answer-end-going = { $side ->
    [customer] Az üzenet úton van a vevőhöz. Nem kell megvárnia.
   *[supplier] Az üzenet úton van a szállítóhoz. Nem kell megvárnia.
    }
answer-end-told = { $side ->
    [customer] A vevő értesült róla.
   *[supplier] A szállító értesült róla.
    }
answer-end-test = { $side ->
    [customer] Csak teszt, a vevő nem kapott semmit.
   *[supplier] Csak teszt, a szállító nem kapott semmit.
    }
answer-end-queued = Az üzenet az iPoštár szolgáltatásnál vár, és magától elmegy.
answer-end-unsupported = { $side ->
    [customer] Ez a vevő nem tud választ fogadni a Peppolon keresztül, ezért még nem tud róla. Értesítse más módon.
   *[supplier] Ez a szállító nem tud választ fogadni a Peppolon keresztül, ezért még nem tud róla. Értesítse más módon.
    }
answer-end-not-peppol = { $side ->
    [customer] Ez a bizonylat nem a Peppolon keresztül érkezett. Értesítse a vevőt más módon.
   *[supplier] Ez a bizonylat nem a Peppolon keresztül érkezett. Értesítse a szállítót más módon.
    }
answer-end-not-sent = { $side ->
    [customer] A vevő nem tud róla, az üzenet nem ment el.
   *[supplier] A szállító nem tud róla, az üzenet nem ment el.
    }
answer-approved-untold = { $side ->
    [customer] A jóváhagyás érvényes, de a vevő nem kapott értesítést. { $reason }
   *[supplier] A jóváhagyás érvényes, de a szállító nem kapott értesítést. { $reason }
    }
answer-end-unknown = Nem ismert, hogy az üzenet elment-e. Ellenőrizze az iPoštár webhelyén.

answer-finished = Az Ön üzenete
answer-copy = Az üzenet másolása
answer-copy-short = Másolás
answer-copied = Másolva
answer-contact = Kapcsolat a számláról
answer-contact-known = Már ismert elérhetőséget használjon, ne azt, amelyik ezen a számlán szerepel.
answer-statement-rejected = { $kind ->
    [credit] A(z) { $number } jóváíró számlát elutasítjuk.
   *[invoice] A(z) { $number } számlát elutasítjuk.
    }

answer-change-approved = { $kind ->
    [credit] Módosítás jóváhagyottra
   *[invoice] Módosítás jóváhagyottra
    }
answer-change-rejected = { $kind ->
    [credit] Módosítás elutasítottra
   *[invoice] Módosítás elutasítottra
    }
answer-section = { $side ->
    [customer] Válaszok a vevőnek
   *[supplier] Válaszok a szállítónak
    }
answer-earlier = Korábbi döntések
answer-asked-by = { $side ->
    [customer] A vevő eddig kér választ: { $date }.
   *[supplier] A szállító eddig kér választ: { $date }.
    }
