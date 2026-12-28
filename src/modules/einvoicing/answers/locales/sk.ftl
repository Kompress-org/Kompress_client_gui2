answer-checking = Overuje sa stav…
answer-test = { $side ->
    [customer] Testovací účet. Odberateľovi sa nič neodošle.
   *[supplier] Testovací účet. Dodávateľovi sa nič neodošle.
    }
answer-irreversible = Túto správu nemožno vziať späť.
answer-tell = { $side ->
    [customer] Oznámiť odberateľovi
   *[supplier] Oznámiť dodávateľovi
    }
answer-note = Poznámka pre nás
answer-note-seen = { $side ->
    [customer] Poznámka, môže ju vidieť aj odberateľ
   *[supplier] Poznámka, môže ju vidieť aj dodávateľ
    }
answer-message = Správa
answer-only-decision = { $side ->
    [customer] Uložiť možno iba vaše rozhodnutie. To, čo ste odberateľovi oznámili skôr, zostáva v platnosti.
   *[supplier] Uložiť možno iba vaše rozhodnutie. To, čo ste dodávateľovi oznámili skôr, zostáva v platnosti.
    }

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
answer-new-supplier = Prvá faktúra od tohto dodávateľa. Overte, že ste si ju objednali a že IBAN je správny.

answer-iban-changed = Dodávateľ má iný bankový účet
answer-iban-before = Doteraz
answer-iban-source = faktúra { $number }, { $date }
answer-iban-now = Na tejto faktúre
answer-iban-none = Bez IBAN
answer-iban-not-ours = V našich faktúrach predchádzajúci účet nie je.
answer-iban-help = Zavolajte dodávateľovi na číslo, ktoré už poznáte, nie na číslo z tejto faktúry. Dodávateľ, ktorý je platiteľom DPH, musí mať účet aj vo verejnom zozname finančnej správy.
answer-iban-list = Otvoriť zoznam účtov
answer-iban-verified = Nový účet je overený
answer-iban-note = Nový účet overený: { $iban }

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
answer-wanted = Čo žiadate
answer-wanted-corrected = Dobropis a opravenú faktúru
answer-wanted-corrected-text = Prosíme o zrušenie faktúry dobropisom a o novú opravenú faktúru.
answer-wanted-credit = Iba dobropis
answer-wanted-credit-text = Prosíme o zrušenie faktúry dobropisom.
answer-wanted-part = Dobropis na časť
answer-wanted-part-text = Prosíme o dobropis na nesprávnu časť.
answer-wanted-refund = Vrátenie peňazí
answer-wanted-refund-text = Prosíme o vrátenie uhradenej sumy.
answer-wanted-document = Opravený doklad
answer-wanted-document-text = Prosíme o opravený doklad.
answer-wanted-nothing = Nič
answer-preview = { $side ->
    [customer] Odberateľ si prečíta
   *[supplier] Dodávateľ si prečíta
    }
answer-reject-silent = { $side ->
    [customer] Odberateľ sa to nedozvie. Dajte mu vedieť inak.
   *[supplier] Dodávateľ sa to nedozvie. Dajte mu vedieť inak.
    }
answer-reject-accepted = { $side ->
    [customer] Odberateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.
   *[supplier] Dodávateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.
    }
answer-record-stays = Váš záznam v tabuľkách zostane.

answer-ask = { $side ->
    [customer] Opýtať sa odberateľa
   *[supplier] Opýtať sa dodávateľa
    }
answer-ask-title = { $kind ->
    [credit] Opýtať sa na dobropis { $number }
   *[invoice] Opýtať sa na faktúru { $number }
    }
answer-ask-help = { $side ->
    [customer] Faktúra počká, kým ju odberateľ vysvetlí. Odpovedať tu nemôže, preto napíšte, ako vás zastihne.
   *[supplier] Faktúra počká, kým ju dodávateľ vysvetlí. Odpovedať tu nemôže, preto napíšte, ako vás zastihne.
    }
answer-ask-about = Čoho sa to týka
answer-question = Vaša otázka
answer-ask-send = Odoslať otázku
answer-ask-iban = { $side ->
    [customer] Odpoveď na túto otázku účet neoverí. Zavolajte odberateľovi.
   *[supplier] Odpoveď na túto otázku účet neoverí. Zavolajte dodávateľovi.
    }
answer-waiting = { $side ->
    [customer] čaká na odberateľa
   *[supplier] čaká na dodávateľa
    }

answer-tell-title = { $kind ->
    [credit] Správa k dobropisu { $number }
   *[invoice] Správa k faktúre { $number }
    }
answer-tell-received = { $kind ->
    [credit] Prijali sme ho
   *[invoice] Prijali sme ju
    }
answer-tell-process = { $kind ->
    [credit] Spracúvame ho, odpoveď pošleme neskôr
   *[invoice] Spracúvame ju, odpoveď pošleme neskôr
    }
answer-tell-accepted = { $pays ->
    [no] { $kind ->
        [credit] Schvaľujeme ho
       *[invoice] Schvaľujeme ju
    }
   *[yes] Schvaľujeme ju a uhradíme v lehote splatnosti
    }
answer-tell-conditional = { $kind ->
    [credit] Prijímame ho s podmienkou
   *[invoice] Prijímame ju s podmienkou
    }
answer-tell-paid = Zadali sme úhradu
answer-tell-settled = Tento dobropis je vybavený
answer-tell-partly = Zadali sme časť úhrady
answer-tell-bank = Kompress neuhrádza. Vyberte to, až keď zadáte úhradu v banke.
answer-tell-send = Odoslať
answer-tell-nothing = { $side ->
    [customer] K tejto faktúre už odberateľovi nemožno nič oznámiť.
   *[supplier] K tejto faktúre už dodávateľovi nemožno nič oznámiť.
    }
answer-condition-known = { $side ->
    [customer] Odberateľ pozná vašu podmienku. Faktúra ešte čaká na vaše schválenie.
   *[supplier] Dodávateľ pozná vašu podmienku. Faktúra ešte čaká na vaše schválenie.
    }

answer-missing-reason = Najprv vyberte dôvod.
answer-missing-message = Najprv napíšte správu.
answer-missing-question = Najprv napíšte otázku.
answer-missing-verified = Najprv overte nový účet.

answer-decision-approved = Schválená.
answer-decision-rejected = Odmietnutá.
answer-end-untold = { $side ->
    [customer] Odberateľovi sa nič neodoslalo.
   *[supplier] Dodávateľovi sa nič neodoslalo.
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
    [customer] Táto faktúra neprišla cez Peppol. Kontaktujte odberateľa inak.
   *[supplier] Táto faktúra neprišla cez Peppol. Kontaktujte dodávateľa inak.
    }
answer-end-not-sent = Správa sa neodoslala.
answer-end-unknown = Nie je známe, či sa správa odoslala. Overte to na webe služby iPoštár.
answer-end-stopped = Poštár je nedostupný. Nič sa neuložilo ani neodoslalo.
answer-end-refused = Nič sa neuložilo ani neodoslalo.
answer-still-possible = Čo ste napísali, tu zostane, kým okno nezavriete. Importovať faktúru môžete aj bez rozhodnutia.
answer-send-again = Odoslať znova

answer-finished = Vaša správa
answer-copy = Kopírovať správu
answer-copy-short = Kopírovať
answer-copied = Skopírované
answer-contact = Kontakt z faktúry
answer-contact-known = Použite kontakt, ktorý už poznáte, nie ten z tejto faktúry.
answer-statement-accepted = { $pays ->
    [no] Schvaľujeme { $kind ->
        [credit] dobropis { $number }
       *[invoice] faktúru { $number }
    }.
   *[yes] Schvaľujeme faktúru { $number } a uhradíme ju v lehote splatnosti.
    }
answer-statement-rejected = { $kind ->
    [credit] Odmietame dobropis { $number }.
   *[invoice] Odmietame faktúru { $number }.
    }
answer-statement-asked = { $kind ->
    [credit] Máme otázku k dobropisu { $number }.
   *[invoice] Máme otázku k faktúre { $number }.
    }
answer-statement-other = { $kind ->
    [credit] Dobropis { $number }: { $text }.
   *[invoice] Faktúra { $number }: { $text }.
    }

answer-change-approved = Zmeniť na schválenú
answer-change-rejected = Zmeniť na odmietnutú
answer-section = { $side ->
    [customer] Odpovede odberateľovi
   *[supplier] Odpovede dodávateľovi
    }
answer-section-none = zatiaľ sa nič neodoslalo
answer-recommended-by = Peppol odporúča prvú odpoveď do { $date }. Zákon ju nevyžaduje.
answer-asked-by = { $side ->
    [customer] Odberateľ žiada odpoveď do { $date }.
   *[supplier] Dodávateľ žiada odpoveď do { $date }.
    }
