package lk.tallybridge.ledger;

/** The places money can be in our books. */
public enum Account {

	/** Money in our bank account. */
	BANK,
	/** Money the payment companies still have to send us in the normal way. */
	PROVIDER_RECEIVABLE,
	/** What we pay the payment companies for their service. */
	PAYMENT_FEES,
	/** Money we must ask a payment company to give back or explain. */
	TO_RECOVER_FROM_PROVIDER,
	/** Money we received, but do not know what for. */
	UNIDENTIFIED_RECEIPTS,
	/** Money we must give back to customers. */
	CUSTOMER_REFUNDS_OWED

}
