answer-checking = Checking the state…
answer-test = { $side ->
    [customer] Test account. Nothing goes to the customer.
   *[supplier] Test account. Nothing goes to the supplier.
    }
answer-irreversible = This message cannot be taken back.
answer-tell = { $side ->
    [customer] Tell the customer
   *[supplier] Tell the supplier
    }
answer-note = Note for us
answer-note-seen = { $side ->
    [customer] Note, the customer may see it too
   *[supplier] Note, the supplier may see it too
    }
answer-message = Message
answer-only-decision = { $side ->
    [customer] Only your decision can be saved. What you told the customer earlier stays valid.
   *[supplier] Only your decision can be saved. What you told the supplier earlier stays valid.
    }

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
answer-new-supplier = First invoice from this supplier. Check that you ordered it and that the IBAN is right.

answer-iban-changed = The supplier’s bank account has changed
answer-iban-before = Until now
answer-iban-source = invoice { $number }, { $date }
answer-iban-now = On this invoice
answer-iban-none = No IBAN
answer-iban-not-ours = Our invoices do not hold the earlier account.
answer-iban-help = Call the supplier on a number you already know, not the one on this invoice. A supplier who pays VAT must also have the account in the public list of the tax office.
answer-iban-list = Open the list of accounts
answer-iban-verified = I have verified the new account
answer-iban-note = New account verified: { $iban }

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
answer-wanted = What you ask for
answer-wanted-corrected = Credit note and a corrected invoice
answer-wanted-corrected-text = Please cancel the invoice with a credit note and send a corrected one.
answer-wanted-credit = Credit note only
answer-wanted-credit-text = Please cancel the invoice with a credit note.
answer-wanted-part = Credit note for a part
answer-wanted-part-text = Please send a credit note for the wrong part.
answer-wanted-refund = Return of the money
answer-wanted-refund-text = Please return the amount we have paid.
answer-wanted-document = Corrected document
answer-wanted-document-text = Please send a corrected document.
answer-wanted-nothing = Nothing
answer-preview = { $side ->
    [customer] The customer will read
   *[supplier] The supplier will read
    }
answer-reject-silent = { $side ->
    [customer] The customer will not know. Tell them another way.
   *[supplier] The supplier will not know. Tell them another way.
    }
answer-reject-accepted = { $side ->
    [customer] You already told the customer that you accept it. Contact them directly.
   *[supplier] You already told the supplier that you accept it. Contact them directly.
    }
answer-record-stays = Your record stays in your tables.

answer-ask = { $side ->
    [customer] Ask the customer
   *[supplier] Ask the supplier
    }
answer-ask-title = { $kind ->
    [credit] Ask about credit note { $number }
   *[invoice] Ask about invoice { $number }
    }
answer-ask-help = { $side ->
    [customer] The invoice waits until the customer explains it. They cannot reply here, so write how to reach you.
   *[supplier] The invoice waits until the supplier explains it. They cannot reply here, so write how to reach you.
    }
answer-ask-about = What it is about
answer-question = Your question
answer-ask-send = Send the question
answer-ask-iban = { $side ->
    [customer] An answer to this does not verify the account. Call the customer.
   *[supplier] An answer to this does not verify the account. Call the supplier.
    }
answer-waiting = { $side ->
    [customer] waiting for the customer
   *[supplier] waiting for the supplier
    }

answer-tell-title = { $kind ->
    [credit] Message about credit note { $number }
   *[invoice] Message about invoice { $number }
    }
answer-tell-received = { $kind ->
    [credit] We have received it
   *[invoice] We have received it
    }
answer-tell-process = { $kind ->
    [credit] We are working on it, the answer will follow
   *[invoice] We are working on it, the answer will follow
    }
answer-tell-accepted = { $pays ->
    [no] { $kind ->
        [credit] We approve it
       *[invoice] We approve it
    }
   *[yes] We approve it and will pay it when due
    }
answer-tell-conditional = { $kind ->
    [credit] We accept it with a condition
   *[invoice] We accept it with a condition
    }
answer-tell-paid = We have ordered the payment
answer-tell-settled = This credit note is settled
answer-tell-partly = We have ordered a part of the payment
answer-tell-bank = Kompress does not pay. Choose this only after you have ordered the payment at your bank.
answer-tell-send = Send
answer-tell-nothing = { $side ->
    [customer] There is nothing more to tell the customer about this invoice.
   *[supplier] There is nothing more to tell the supplier about this invoice.
    }
answer-condition-known = { $side ->
    [customer] The customer knows your condition. The invoice still waits for your approval.
   *[supplier] The supplier knows your condition. The invoice still waits for your approval.
    }

answer-missing-reason = Choose a reason first.
answer-missing-message = Write the message first.
answer-missing-question = Write the question first.
answer-missing-verified = Verify the new account first.

answer-decision-approved = Approved.
answer-decision-rejected = Rejected.
answer-end-untold = { $side ->
    [customer] The customer was not told.
   *[supplier] The supplier was not told.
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
    [customer] This invoice did not arrive through Peppol. Contact the customer another way.
   *[supplier] This invoice did not arrive through Peppol. Contact the supplier another way.
    }
answer-end-not-sent = The message was not sent.
answer-end-unknown = It is not known whether the message went out. Check it on iPoštár’s website.
answer-end-stopped = The postman cannot be reached. Nothing was saved or sent.
answer-end-refused = Nothing was saved or sent.
answer-still-possible = What you typed stays here until you close this window. The invoice can be imported even without a decision.
answer-send-again = Send again

answer-finished = Your message
answer-copy = Copy the message
answer-copy-short = Copy
answer-copied = Copied
answer-contact = Contact from the invoice
answer-contact-known = Use a contact you already know, not the one on this invoice.
answer-statement-accepted = { $pays ->
    [no] We approve { $kind ->
        [credit] credit note { $number }
       *[invoice] invoice { $number }
    }.
   *[yes] We approve invoice { $number } and will pay it when due.
    }
answer-statement-rejected = { $kind ->
    [credit] We reject credit note { $number }.
   *[invoice] We reject invoice { $number }.
    }
answer-statement-asked = { $kind ->
    [credit] We have a question about credit note { $number }.
   *[invoice] We have a question about invoice { $number }.
    }
answer-statement-other = { $kind ->
    [credit] Credit note { $number }: { $text }.
   *[invoice] Invoice { $number }: { $text }.
    }

answer-change-approved = Change to approved
answer-change-rejected = Change to rejected
answer-section = { $side ->
    [customer] Answers to the customer
   *[supplier] Answers to the supplier
    }
answer-section-none = nothing sent yet
answer-recommended-by = Peppol recommends a first answer by { $date }. The law does not require it.
answer-asked-by = { $side ->
    [customer] The customer asks for an answer by { $date }.
   *[supplier] The supplier asks for an answer by { $date }.
    }
