checklist-title = What is on the invoice and where you have it
checklist-vat = VAT { $rate } %
checklist-unnamed = Item without a name
checklist-state-linked = In your tables
checklist-state-not-needed = Not needed
checklist-state-open = Still open

checklist-open-item = not in your tables
checklist-not-needed = not needed
checklist-link = Link
checklist-link-record = Link { $record }
checklist-create = Create
checklist-mark-not-needed = Not needed
checklist-take-back = Needed after all
checklist-which-table = Which table?
checklist-more = More for { $item }
checklist-link-more = Link another record from
checklist-create-more = Create another record in
checklist-open = Open { $record }
checklist-elsewhere = linked in a table you have no access to
checklist-elsewhere-too = also linked in a table you have no access to

checklist-together = together { $sum } of { $total }
checklist-differs = { $kind ->
    [credit] credit note { $document }, { $place } { $tables }
   *[invoice] invoice { $document }, { $place } { $tables }
    }
checklist-differs-vat = VAT { $document }, { $place } { $tables }
checklist-your-tables = your tables

checklist-left = { $count ->
    [one] { $count } thing is not in your tables yet.
   *[other] { $count } things are not in your tables yet.
    }
checklist-show-open = Show the first one that is still open
checklist-finished = Everything is in your tables.
checklist-finished-marked = Everything is in your tables or not needed.
checklist-create-missing = Create everything missing
checklist-created = Created: { $tables }.
checklist-linked-only = The matching records are linked. Nothing new had to be created.
checklist-created-none = Nothing could be created. The reason stands in the list.
checklist-all-lines = All missing lines: { $reason }
checklist-link-right = { $account ->
    [admin] Linking needs the right to change records. An ordinary account has it, an administrator account does not.
   *[other] Linking needs the right to change records. Ask your administrator for it.
    }

checklist-replace = Link it to this invoice instead?
checklist-replace-help = This record is already linked to something else: { $linked }. That link would be replaced.
checklist-replace-unnamed = This record is already linked to something else. That link would be replaced.
checklist-replace-confirm = Replace the link
checklist-unfinished = There is an unfinished new record in { $table }
checklist-unfinished-help = Save it or discard it first. Then you can create another one from the invoice.
checklist-unfinished-open = Open it
checklist-other-year = This record is in { $year }
checklist-other-year-help = The whole program switches to { $year }.
checklist-switch-year = Switch to { $year }
