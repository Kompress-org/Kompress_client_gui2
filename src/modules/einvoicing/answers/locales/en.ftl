answer-checking = Checking the state…
answer-saving = Saving…
answer-comparing = Comparing the account…
answer-test = { $side ->
    [customer] Test account. Nothing goes to the customer.
   *[supplier] Test account. Nothing goes to the supplier.
    }
answer-irreversible = This message cannot be taken back.
answer-tell = { $side ->
    [customer] Tell the customer
   *[supplier] Tell the supplier
    }
answer-explanation = Explanation
answer-only-decision = { $side ->
    [customer] Only your decision can be saved. What you told the customer earlier stays valid.
   *[supplier] Only your decision can be saved. What you told the supplier earlier stays valid.
    }
answer-last-unknown = It is not known whether the last message went out. Until that is clear, only your decision can be saved.
answer-not-offered = { $side ->
    [customer] This postman passes no answers on. Tell the customer another way.
   *[supplier] This postman passes no answers on. Tell the supplier another way.
    }
answer-not-here = This document is not completely here yet, so nobody can be told about it. Only your decision is saved.
answer-gone = { $kind ->
    [credit] iPoštár no longer has this credit note or this key is not allowed to see it. The decision stays saved with you.
   *[invoice] iPoštár no longer has this invoice or this key is not allowed to see it. The decision stays saved with you.
    }
answer-kept-here = Kept only in Kompress
answer-approved-here = Approved in Kompress
answer-rejected-here = Rejected in Kompress

answer-approve-title = { $kind ->
    [credit] Approve credit note { $number }
   *[invoice] Approve invoice { $number }
    }
answer-approve-help = { $side ->
    [customer] Check the customer and the amount. Approving does not pay anything.
   *[supplier] Check the supplier, the amount and the IBAN. Approving does not pay anything.
    }
answer-approve-tell = { $pays ->
    [no] { $side ->
        [customer] Tell the customer that we accept it
       *[supplier] Tell the supplier that we accept it
    }
   *[yes] Tell the supplier that we will pay it when due
    }
answer-approve-anyway = Approve anyway
answer-approve-again = Approve again
answer-approve-open = { $count ->
    [one] { $count } thing is not linked. Approve anyway?
   *[other] { $count } things are not linked. Approve anyway?
    }
answer-new-supplier = First invoice from this supplier. Check that you ordered it and that the IBAN is right.

answer-iban-changed = The supplier’s bank account has changed
answer-iban-before = Until now
answer-iban-source = invoice { $number }, { $date }
answer-iban-now = On this invoice
answer-iban-since = already on invoice { $number }, { $date }
answer-iban-none = No IBAN
answer-iban-not-ours = Our invoices do not hold the earlier account.
answer-iban-help = Call the supplier on a number you already know, not the one on this invoice. A supplier who pays VAT must also have the account in the public list of the tax office.
answer-iban-list = Open the list of accounts
answer-iban-verified = I have verified the new account
answer-iban-checked = I have verified the account
answer-iban-note = New account verified: { $iban }
answer-iban-checked-note = Account verified: { $iban }
answer-iban-seen = The supplier may also read that you have verified the account.

answer-reject-title = { $kind ->
    [credit] Reject credit note { $number }
   *[invoice] Reject invoice { $number }
    }
answer-reject-help = { $kind ->
    [credit] A rejection does not cancel the credit note. The supplier has to issue a corrected document.
   *[invoice] { $side ->
        [customer] A rejection does not cancel the invoice. The customer has to issue a credit note.
       *[supplier] A rejection does not cancel the invoice. The supplier has to issue a credit note.
    }
    }
answer-reason-iban = Incorrect or unverified IBAN
answer-wanted-corrected = Please cancel the invoice with a credit note and send a corrected one.
answer-wanted-credit = Please cancel the invoice with a credit note.
answer-wanted-document = Please send a corrected document.
answer-preview = { $side ->
    [customer] The customer will read
   *[supplier] The supplier will read
    }
answer-reject-silent = { $side ->
    [customer] The reason stays with your decision. The customer will not know, so tell them another way.
   *[supplier] The reason stays with your decision. The supplier will not know, so tell them another way.
    }
answer-reject-accepted = { $side ->
    [customer] You already told the customer that you accept it. Contact them directly.
   *[supplier] { $kind ->
        [credit] You already told the supplier that you accept it. Contact them directly.
       *[invoice] You already told the supplier that you accept it. Contact them directly.
    }
    }

answer-missing-reason = Choose a reason first.
answer-missing-message = Write the explanation first.
answer-missing-verified = Verify the account first.

answer-decision-approved = { $kind ->
    [credit] Approved.
   *[invoice] Approved.
    }
answer-decision-rejected = { $kind ->
    [credit] Rejected.
   *[invoice] Rejected.
    }
answer-end-untold = { $side ->
    [customer] The customer was not told.
   *[supplier] The supplier was not told.
    }
answer-end-going = { $side ->
    [customer] The message to the customer is on its way. You do not have to wait for it.
   *[supplier] The message to the supplier is on its way. You do not have to wait for it.
    }
answer-end-told = { $side ->
    [customer] The customer has been told.
   *[supplier] The supplier has been told.
    }
answer-end-test = { $side ->
    [customer] Test only, nothing went to the customer.
   *[supplier] Test only, nothing went to the supplier.
    }
answer-end-queued = The message is waiting at iPoštár and will be sent by itself.
answer-end-unsupported = { $side ->
    [customer] This customer cannot receive answers through Peppol, so they do not know yet. Contact them another way.
   *[supplier] This supplier cannot receive answers through Peppol, so they do not know yet. Contact them another way.
    }
answer-end-not-peppol = { $side ->
    [customer] This document did not arrive through Peppol. Contact the customer another way.
   *[supplier] This document did not arrive through Peppol. Contact the supplier another way.
    }
answer-end-not-sent = { $side ->
    [customer] The customer was not told, the message did not go out.
   *[supplier] The supplier was not told, the message did not go out.
    }
answer-approved-untold = { $side ->
    [customer] The approval counts, but the customer was not told. { $reason }
   *[supplier] The approval counts, but the supplier was not told. { $reason }
    }
answer-end-unknown = It is not known whether the message went out. Check it on iPoštár’s website.

answer-finished = Your message
answer-copy = Copy the message
answer-copy-short = Copy
answer-copied = Copied
answer-contact = Contact from the invoice
answer-contact-known = Use a contact you already know, not the one on this invoice.
answer-statement-rejected = { $kind ->
    [credit] We reject credit note { $number }.
   *[invoice] We reject invoice { $number }.
    }

answer-change-approved = { $kind ->
    [credit] Change to approved
   *[invoice] Change to approved
    }
answer-change-rejected = { $kind ->
    [credit] Change to rejected
   *[invoice] Change to rejected
    }
answer-section = { $side ->
    [customer] Answers to the customer
   *[supplier] Answers to the supplier
    }
answer-earlier = Earlier decisions
answer-asked-by = { $side ->
    [customer] The customer asks for an answer by { $date }.
   *[supplier] The supplier asks for an answer by { $date }.
    }
