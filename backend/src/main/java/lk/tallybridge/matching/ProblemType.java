package lk.tallybridge.matching;

/** Everything the matcher can find wrong. */
public enum ProblemType {

	/** The shop has the order, but the provider's report does not. */
	MISSING_IN_REPORT,
	/** The provider reports a payment for an order the shop does not have. */
	UNKNOWN_ORDER,
	/** The same row is twice in one file. It is counted once. */
	DUPLICATE_IN_REPORT,
	/** Two files give different details for the same reference. The newest file is used. */
	CONFLICTING_ROWS,
	/** The shop and the provider have different amounts for the order. */
	WRONG_AMOUNT,
	/** The customer was charged more than once for one order. */
	PAID_TWICE,
	/** The provider's fee is not the agreed fee. */
	FEE_DIFFERENCE,
	/** The money reached the bank, but later than agreed. */
	LATE_PAYOUT,
	/** The provider says it paid, but the bank has no credit. */
	MISSING_BANK_CREDIT,
	/** The bank received a different amount from the one the provider reported. */
	WRONG_BANK_AMOUNT,
	/** The bank has a credit that belongs to no payout. */
	UNKNOWN_BANK_CREDIT

}
