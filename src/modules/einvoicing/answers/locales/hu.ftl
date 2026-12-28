answer-checking = Állapot ellenőrzése…
answer-test = { $side ->
    [customer] Tesztfiók. A vevő nem kap semmit.
   *[supplier] Tesztfiók. A szállító nem kap semmit.
    }
answer-irreversible = Ezt az üzenetet nem lehet visszavonni.
answer-tell = { $side ->
    [customer] A vevő értesítése
   *[supplier] A szállító értesítése
    }
answer-note = Megjegyzés magunknak
answer-note-seen = { $side ->
    [customer] Megjegyzés, a vevő is láthatja
   *[supplier] Megjegyzés, a szállító is láthatja
    }
answer-message = Üzenet
answer-only-decision = { $side ->
    [customer] Csak a saját döntése menthető. Amit korábban közölt a vevővel, érvényben marad.
   *[supplier] Csak a saját döntése menthető. Amit korábban közölt a szállítóval, érvényben marad.
    }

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
answer-new-supplier = Ez az első számla ettől a szállítótól. Ellenőrizze, hogy megrendelték, és hogy az IBAN helyes.

answer-iban-changed = A szállító bankszámlája megváltozott
answer-iban-before = Eddig
answer-iban-source = { $number } számla, { $date }
answer-iban-now = Ezen a számlán
answer-iban-none = Nincs IBAN
answer-iban-not-ours = A saját számláinkban nincs meg a korábbi számla.
answer-iban-help = Hívja fel a szállítót egy már ismert számon, ne azon, amelyik ezen a számlán szerepel. Az áfafizető szállító számlájának a szlovák adóhatóság nyilvános listáján is szerepelnie kell.
answer-iban-list = A számlák listájának megnyitása
answer-iban-verified = Az új számlát ellenőriztem
answer-iban-note = Az új számla ellenőrizve: { $iban }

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
answer-wanted = Mit kér
answer-wanted-corrected = Jóváíró számlát és javított számlát
answer-wanted-corrected-text = Kérjük, törölje a számlát jóváíró számlával, és küldjön egy javítottat.
answer-wanted-credit = Csak jóváíró számlát
answer-wanted-credit-text = Kérjük, törölje a számlát jóváíró számlával.
answer-wanted-part = Jóváíró számlát egy részről
answer-wanted-part-text = Kérünk jóváíró számlát a hibás részről.
answer-wanted-refund = A pénz visszatérítését
answer-wanted-refund-text = Kérjük, térítse vissza a kifizetett összeget.
answer-wanted-document = Javított bizonylatot
answer-wanted-document-text = Kérjük, küldjön javított bizonylatot.
answer-wanted-nothing = Semmit
answer-preview = { $side ->
    [customer] A vevő ezt olvassa majd
   *[supplier] A szállító ezt olvassa majd
    }
answer-reject-silent = { $side ->
    [customer] A vevő erről nem fog tudni. Értesítse más módon.
   *[supplier] A szállító erről nem fog tudni. Értesítse más módon.
    }
answer-reject-accepted = { $side ->
    [customer] A vevővel már közölte, hogy elfogadja. Forduljon hozzá közvetlenül.
   *[supplier] A szállítóval már közölte, hogy elfogadja. Forduljon hozzá közvetlenül.
    }
answer-record-stays = A bejegyzése a tábláiban marad.

answer-ask = { $side ->
    [customer] Kérdés a vevőnek
   *[supplier] Kérdés a szállítónak
    }
answer-ask-title = { $kind ->
    [credit] Kérdés a(z) { $number } jóváíró számláról
   *[invoice] Kérdés a(z) { $number } számláról
    }
answer-ask-help = { $side ->
    [customer] A számla addig vár, amíg a vevő meg nem magyarázza. Itt nem tud válaszolni, ezért írja meg, hogyan érheti el Önt.
   *[supplier] A számla addig vár, amíg a szállító meg nem magyarázza. Itt nem tud válaszolni, ezért írja meg, hogyan érheti el Önt.
    }
answer-ask-about = Mire vonatkozik
answer-question = A kérdése
answer-ask-send = A kérdés elküldése
answer-ask-iban = { $side ->
    [customer] Az erre adott válasz nem igazolja a számlát. Hívja fel a vevőt.
   *[supplier] Az erre adott válasz nem igazolja a számlát. Hívja fel a szállítót.
    }
answer-waiting = { $side ->
    [customer] a vevőre vár
   *[supplier] a szállítóra vár
    }

answer-tell-title = { $kind ->
    [credit] Üzenet a(z) { $number } jóváíró számláról
   *[invoice] Üzenet a(z) { $number } számláról
    }
answer-tell-received = { $kind ->
    [credit] Megkaptuk
   *[invoice] Megkaptuk
    }
answer-tell-process = { $kind ->
    [credit] Dolgozunk rajta, a választ később küldjük
   *[invoice] Dolgozunk rajta, a választ később küldjük
    }
answer-tell-accepted = { $pays ->
    [no] { $kind ->
        [credit] Jóváhagyjuk
       *[invoice] Jóváhagyjuk
    }
   *[yes] Jóváhagyjuk és határidőre kifizetjük
    }
answer-tell-conditional = { $kind ->
    [credit] Feltétellel elfogadjuk
   *[invoice] Feltétellel elfogadjuk
    }
answer-tell-paid = Elindítottuk a kifizetést
answer-tell-settled = Ezt a jóváíró számlát rendeztük
answer-tell-partly = A kifizetés egy részét elindítottuk
answer-tell-bank = A Kompress nem fizet. Csak azután válassza ezt, hogy a bankban elindította a kifizetést.
answer-tell-send = Küldés
answer-tell-nothing = { $side ->
    [customer] Erről a számláról már nem lehet mit közölni a vevővel.
   *[supplier] Erről a számláról már nem lehet mit közölni a szállítóval.
    }
answer-condition-known = { $side ->
    [customer] A vevő ismeri a feltételét. A számla még a jóváhagyására vár.
   *[supplier] A szállító ismeri a feltételét. A számla még a jóváhagyására vár.
    }

answer-missing-reason = Előbb válasszon indokot.
answer-missing-message = Előbb írja meg az üzenetet.
answer-missing-question = Előbb írja meg a kérdést.
answer-missing-verified = Előbb ellenőrizze az új számlát.

answer-decision-approved = Jóváhagyva.
answer-decision-rejected = Elutasítva.
answer-end-untold = { $side ->
    [customer] A vevő nem kapott értesítést.
   *[supplier] A szállító nem kapott értesítést.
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
    [customer] Ez a számla nem a Peppolon keresztül érkezett. Értesítse a vevőt más módon.
   *[supplier] Ez a számla nem a Peppolon keresztül érkezett. Értesítse a szállítót más módon.
    }
answer-end-not-sent = Az üzenet nem ment el.
answer-end-unknown = Nem ismert, hogy az üzenet elment-e. Ellenőrizze az iPoštár webhelyén.
answer-end-stopped = A postás nem érhető el. Semmi sem lett mentve vagy elküldve.
answer-end-refused = Semmi sem lett mentve vagy elküldve.
answer-still-possible = Amit beírt, itt marad, amíg be nem zárja az ablakot. A számla döntés nélkül is importálható.
answer-send-again = Újraküldés

answer-finished = Az Ön üzenete
answer-copy = Az üzenet másolása
answer-copy-short = Másolás
answer-copied = Másolva
answer-contact = Kapcsolat a számláról
answer-contact-known = Már ismert elérhetőséget használjon, ne azt, amelyik ezen a számlán szerepel.
answer-statement-accepted = { $pays ->
    [no] Jóváhagyjuk: { $kind ->
        [credit] { $number } jóváíró számla
       *[invoice] { $number } számla
    }.
   *[yes] A(z) { $number } számlát jóváhagyjuk és határidőre kifizetjük.
    }
answer-statement-rejected = { $kind ->
    [credit] A(z) { $number } jóváíró számlát elutasítjuk.
   *[invoice] A(z) { $number } számlát elutasítjuk.
    }
answer-statement-asked = { $kind ->
    [credit] Kérdésünk van a(z) { $number } jóváíró számláról.
   *[invoice] Kérdésünk van a(z) { $number } számláról.
    }
answer-statement-other = { $kind ->
    [credit] { $number } jóváíró számla: { $text }.
   *[invoice] { $number } számla: { $text }.
    }

answer-change-approved = Módosítás jóváhagyottra
answer-change-rejected = Módosítás elutasítottra
answer-section = { $side ->
    [customer] Válaszok a vevőnek
   *[supplier] Válaszok a szállítónak
    }
answer-section-none = még semmi sem ment el
answer-recommended-by = A Peppol az első választ eddig ajánlja: { $date }. A törvény nem írja elő.
answer-asked-by = { $side ->
    [customer] A vevő eddig kér választ: { $date }.
   *[supplier] A szállító eddig kér választ: { $date }.
    }
