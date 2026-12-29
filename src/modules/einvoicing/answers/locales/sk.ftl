answer-checking = Overuje sa stav…
answer-saving = Ukladá sa…
answer-comparing = Porovnáva sa účet…
answer-test = { $side ->
    [customer] Testovací účet. Odberateľovi sa nič neodošle.
   *[supplier] Testovací účet. Dodávateľovi sa nič neodošle.
    }
answer-irreversible = Túto správu nemožno vziať späť.
answer-tell = { $side ->
    [customer] Oznámiť odberateľovi
   *[supplier] Oznámiť dodávateľovi
    }
answer-explanation = Vysvetlenie
answer-only-decision = { $side ->
    [customer] Uložiť možno iba vaše rozhodnutie. To, čo ste odberateľovi oznámili skôr, zostáva v platnosti.
   *[supplier] Uložiť možno iba vaše rozhodnutie. To, čo ste dodávateľovi oznámili skôr, zostáva v platnosti.
    }
answer-last-unknown = Nie je známe, či sa posledná správa odoslala. Kým sa to nezistí, uložiť možno iba vaše rozhodnutie.
answer-not-offered = { $side ->
    [customer] Tento poštár odpovede neposiela. Odberateľovi dajte vedieť inak.
   *[supplier] Tento poštár odpovede neposiela. Dodávateľovi dajte vedieť inak.
    }
answer-not-here = Tento doklad tu ešte nie je celý, preto sa o ňom zatiaľ nedá nikomu dať vedieť. Uloží sa iba vaše rozhodnutie.
answer-gone = { $kind ->
    [credit] iPoštár tento dobropis už nemá alebo ho tento kľúč nesmie vidieť. Rozhodnutie zostane uložené u vás.
   *[invoice] iPoštár túto faktúru už nemá alebo ju tento kľúč nesmie vidieť. Rozhodnutie zostane uložené u vás.
    }
answer-kept-here = Uložené iba v programe Kompress
answer-approved-here = Schválené v Kompresse
answer-rejected-here = Odmietnuté v Kompresse

answer-approve-title = { $kind ->
    [credit] Schváliť dobropis { $number }
   *[invoice] Schváliť faktúru { $number }
    }
answer-approve-help = { $side ->
    [customer] Skontrolujte odberateľa a sumu. Schválením sa nič neuhradí.
   *[supplier] Skontrolujte dodávateľa, sumu a IBAN. Schválením sa nič neuhradí.
    }
answer-approve-tell = { $pays ->
    [no] { $side ->
        [customer] Oznámiť odberateľovi, že ju prijímame
       *[supplier] Oznámiť dodávateľovi, že ho prijímame
    }
   *[yes] Oznámiť dodávateľovi, že ju uhradíme v lehote splatnosti
    }
answer-approve-anyway = Schváliť aj tak
answer-approve-again = Schváliť znova
answer-approve-open = { $count ->
    [one] { $count } vec nie je pripojená. Schváliť aj tak?
    [few] { $count } veci nie sú pripojené. Schváliť aj tak?
   *[other] { $count } vecí nie je pripojených. Schváliť aj tak?
    }
answer-new-supplier = Prvá faktúra od tohto dodávateľa. Overte, že ste si ju objednali a že IBAN je správny.

answer-iban-changed = Dodávateľ má iný bankový účet
answer-iban-before = Doteraz
answer-iban-source = faktúra { $number }, { $date }
answer-iban-now = Na tejto faktúre
answer-iban-since = už na faktúre { $number }, { $date }
answer-iban-none = Bez IBAN
answer-iban-not-ours = V našich faktúrach predchádzajúci účet nie je.
answer-iban-help = Zavolajte dodávateľovi na číslo, ktoré už poznáte, nie na číslo z tejto faktúry. Dodávateľ, ktorý je platiteľom DPH, musí mať účet aj vo verejnom zozname finančnej správy.
answer-iban-list = Otvoriť zoznam účtov
answer-iban-verified = Potvrdzujem, že nový účet je overený
answer-iban-checked = Potvrdzujem, že účet je overený
answer-iban-note = Nový účet overený: { $iban }
answer-iban-checked-note = Účet overený: { $iban }
answer-iban-seen = Dodávateľ si môže prečítať aj to, že ste účet overili.

answer-reject-title = { $kind ->
    [credit] Odmietnuť dobropis { $number }
   *[invoice] Odmietnuť faktúru { $number }
    }
answer-reject-help = { $kind ->
    [credit] Odmietnutie dobropis neruší. Dodávateľ musí vystaviť opravený doklad.
   *[invoice] { $side ->
        [customer] Odmietnutie faktúru neruší. Odberateľ musí vystaviť dobropis.
       *[supplier] Odmietnutie faktúru neruší. Dodávateľ musí vystaviť dobropis.
    }
    }
answer-reason-iban = Nesprávny alebo neoverený IBAN
answer-wanted-corrected = Prosíme o zrušenie faktúry dobropisom a o novú opravenú faktúru.
answer-wanted-credit = Prosíme o zrušenie faktúry dobropisom.
answer-wanted-document = Prosíme o opravený doklad.
answer-preview = { $side ->
    [customer] Odberateľ si prečíta
   *[supplier] Dodávateľ si prečíta
    }
answer-reject-silent = { $side ->
    [customer] Dôvod zostane pri vašom rozhodnutí. Odberateľ sa to nedozvie, preto mu dajte vedieť inak.
   *[supplier] Dôvod zostane pri vašom rozhodnutí. Dodávateľ sa to nedozvie, preto mu dajte vedieť inak.
    }
answer-reject-accepted = { $side ->
    [customer] Odberateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.
   *[supplier] { $kind ->
        [credit] Dodávateľovi ste už oznámili, že ho prijímate. Kontaktujte ho priamo.
       *[invoice] Dodávateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.
    }
    }

answer-missing-reason = Najprv vyberte dôvod.
answer-missing-message = Najprv napíšte vysvetlenie.
answer-missing-verified = Najprv overte účet.

answer-decision-approved = { $kind ->
    [credit] Schválený.
   *[invoice] Schválená.
    }
answer-decision-rejected = { $kind ->
    [credit] Odmietnutý.
   *[invoice] Odmietnutá.
    }
answer-end-untold = { $side ->
    [customer] Odberateľovi sa nič neodoslalo.
   *[supplier] Dodávateľovi sa nič neodoslalo.
    }
answer-end-going = { $side ->
    [customer] Správa odberateľovi sa odosiela. Nemusíte na ňu čakať.
   *[supplier] Správa dodávateľovi sa odosiela. Nemusíte na ňu čakať.
    }
answer-end-told = { $side ->
    [customer] Odberateľ o tom vie.
   *[supplier] Dodávateľ o tom vie.
    }
answer-end-test = { $side ->
    [customer] Len skúška, odberateľovi sa nič neodoslalo.
   *[supplier] Len skúška, dodávateľovi sa nič neodoslalo.
    }
answer-end-queued = Správa čaká v službe iPoštár a odošle sa sama.
answer-end-unsupported = { $side ->
    [customer] Tento odberateľ nemôže prijímať odpovede cez Peppol, preto o tom ešte nevie. Kontaktujte ho inak.
   *[supplier] Tento dodávateľ nemôže prijímať odpovede cez Peppol, preto o tom ešte nevie. Kontaktujte ho inak.
    }
answer-end-not-peppol = { $side ->
    [customer] Tento doklad neprišiel cez Peppol. Kontaktujte odberateľa inak.
   *[supplier] Tento doklad neprišiel cez Peppol. Kontaktujte dodávateľa inak.
    }
answer-end-not-sent = { $side ->
    [customer] Odberateľ o tom nevie, správa sa neodoslala.
   *[supplier] Dodávateľ o tom nevie, správa sa neodoslala.
    }
answer-approved-untold = { $side ->
    [customer] Schválenie platí, ale odberateľovi sa to neoznámilo. { $reason }
   *[supplier] Schválenie platí, ale dodávateľovi sa to neoznámilo. { $reason }
    }
answer-end-unknown = Nie je známe, či sa správa odoslala. Overte to na webe služby iPoštár.

answer-finished = Vaša správa
answer-copy = Kopírovať správu
answer-copy-short = Kopírovať
answer-copied = Skopírované
answer-contact = Kontakt z faktúry
answer-contact-known = Použite kontakt, ktorý už poznáte, nie ten z tejto faktúry.
answer-statement-rejected = { $kind ->
    [credit] Odmietame dobropis { $number }.
   *[invoice] Odmietame faktúru { $number }.
    }

answer-change-approved = { $kind ->
    [credit] Zmeniť na schválený
   *[invoice] Zmeniť na schválenú
    }
answer-change-rejected = { $kind ->
    [credit] Zmeniť na odmietnutý
   *[invoice] Zmeniť na odmietnutú
    }
answer-section = { $side ->
    [customer] Odpovede odberateľovi
   *[supplier] Odpovede dodávateľovi
    }
answer-earlier = Skoršie rozhodnutia
answer-asked-by = { $side ->
    [customer] Odberateľ žiada odpoveď do { $date }.
   *[supplier] Dodávateľ žiada odpoveď do { $date }.
    }
